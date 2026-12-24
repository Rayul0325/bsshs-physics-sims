#!/usr/bin/env node
// Does the CLOSED 수업 서랍 open button lie over a PhET control or text (or a 3D kit box)? (docs/drawer.md, tools/lib/drawer-button.mjs)
//
// Usage: node tools/check-drawer-button.mjs <page.html>... [--sizes 568x320,667x375,740x360,844x390,390x844,1024x768] [--min-px 2]
//          [--settle 600] [--timeout 90000] [--dump <file.json>]
// Each page (a built sim with the drawer injected, with or without a 3D scene) is opened as a phone (touch, DPR 3) for the phone sizes and
// as a desktop window for the others (isPhoneSize), at each size, and on
// every screen (home included) and, on a page with the 3D kit, in each of the kit's views (「고정」, 「돌려 보기」 where the screen allows it,
// 「2D」) the button's box is tested against the sim's controls and shown texts (the same targets V15 no-cover uses) and the kit's boxes,
// with the kit's 「설명」 block folded, then unfolded (each paged 「개념도」 label), then with the 「보기」 choices open (drawer round 18b:
// the unfolded labels lay over the button on faradays-electromagnetic-lab screen 4).
// `--dump` writes every measurement (button, display, targets) to a JSON file (for finding a free place).
// Output: one JSON line per page ({ type: "page", file, ok, passes, hits: [ "<size> screen <n> <view>: covers PhET control \"…\" [l,t,r,b]" ] })
// and a last { type: "summary", ok, pages, failed } line. Exit 0 = no cover anywhere, 1 = a cover (or a page that did not open), 2 = usage.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './lib/cli.mjs';
import { openSim, listScreens, selectScreen, frames } from './lib/page-control.mjs';
import { GL_ARGS } from './lib/scene-page.mjs';
import { uiInfoOpen, uiPickOpen, uiConceptNext } from './check-scene-ops.mjs';
import { BUTTON_SIZES, BUTTON_MIN_PX, BUTTON_MAX_SHARE, buttonProbe, coverHits, rectText, isPhoneSize, HOP_PX, nearestDrag } from './lib/drawer-button.mjs';
import '../drawer/core.js';

const USAGE = 'usage: check-drawer-button.mjs <page.html>... [--sizes WxH,…] [--min-px 2] [--settle 600] [--timeout 90000] [--dump file.json]';
/** How long after the student opens 「설명」 or 「보기」 the button is measured (as V15 no-cover measures the opened boxes: 150 ms + frames). */
export const OPEN_SETTLE_MS = 150;
/** The 3D kit's views, measured in this order (a screen without 「돌려 보기」 falls back to 「고정」, measured once). */
export const KIT_VIEWS = Object.freeze( [ 'fixed', 'orbit', 'flat' ] );

/** @param {string[]} argv */
export function parseButtonArgs( argv ) {
  const o = { files: [], sizes: BUTTON_SIZES.map( s => [ ...s ] ), minPx: BUTTON_MIN_PX, settle: 600, timeout: 90000, dump: null };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--sizes' ) ) {
      const v = String( val() );
      o.sizes = v.split( ',' ).map( s => {
        const m = /^(\d+)x(\d+)$/.exec( s.trim() );
        if ( !m ) { throw new Error( `--sizes: "${s}" is not WxH` ); }
        return [ Number( m[ 1 ] ), Number( m[ 2 ] ) ];
      } );
    }
    else if ( a.startsWith( '--min-px' ) ) { o.minPx = Number( val() ); if ( !( o.minPx > 0 ) ) { throw new Error( '--min-px must be a positive number' ); } }
    else if ( a.startsWith( '--settle' ) ) { o.settle = Number( val() ); }
    else if ( a.startsWith( '--timeout' ) ) { o.timeout = Number( val() ); }
    else if ( a.startsWith( '--dump' ) ) { o.dump = val(); }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else { o.files.push( a ); }
  }
  if ( !o.files.length ) { throw new Error( USAGE ); }
  return o;
}

/**
 * Measures one page at every size, screen and kit view.
 * @param {import('playwright').Browser} browser @param {string} file
 * @param {{ sizes: number[][], minPx: number, settle: number, timeout: number }} o
 * @returns {Promise<{ file: string, ok: boolean, passes: number, hits: string[], noButton: string[], records: any[], error?: string }>}
 */
export async function checkPage( browser, file, o ) {
  const out = { file, ok: false, passes: 0, hits: [], noButton: [], hops: [], hopNotes: [], drags: 0, records: [] };
  const kitPage = readFileSync( file, 'utf8' ).includes( 'bsshs-scene-kit' );
  // one page per kind of device: the phone sizes on a phone page, the others on a desktop page
  for ( const mobile of [ true, false ] ) {
    const sizes = o.sizes.filter( s => isPhoneSize( s ) === mobile );
    if ( sizes.length ) { await checkSizes( browser, file, o, sizes, mobile, kitPage, out ); }
    if ( out.error ) { return out; }
  }
  out.ok = !out.error && out.hits.length === 0 && out.noButton.length === 0 && out.hops.length === 0;
  return out;
}

/**
 * Round 19 (the hop): the button's places over the states of one screen and size (each kit view, 「설명」 and 「보기」 open, after the
 * slider drags). Moving by more than HOP_PX while one place (the drawer's own search, core placeButton, from its first place) is free of
 * every target of every one of those states is a hop (a failure); without such a place it is a note.
 * @param {any[]} recs - the records of one screen and size @param {number} w @param {number} h
 * @returns {{ hop: string|null, note: string|null }}
 */
export function hopOf( recs, w, h ) {
  const at = recs.filter( r => r.button );
  if ( at.length < 2 ) { return { hop: null, note: null }; }
  const xs = at.map( r => r.button.left ), ys = at.map( r => r.button.top );
  const moved = Math.max( Math.max( ...xs ) - Math.min( ...xs ), Math.max( ...ys ) - Math.min( ...ys ) );
  if ( moved <= HOP_PX ) { return { hop: null, note: null }; }
  const b = at[ 0 ].button, all = at.flatMap( r => r.targets.map( t => t.r ) );
  const mode = w <= 600 && h > w ? 'sheet' : 'side';
  const spot = globalThis.BsshsDrawerCore.placeButton( { width: w, height: h, mode, box: { x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top }, obstacles: all } );
  const path = at.map( r => `${r.view || '-'}/${r.state}@${Math.round( r.button.left )},${Math.round( r.button.top )}` ).join( ' → ' );
  const what = `screen ${at[ 0 ].screen} ${w}x${h}: the button moves ${Math.round( moved )} px (${path})`;
  return spot ? { hop: `${what} although ${spot.x},${spot.y} is free in every state`, note: null } : { hop: null, note: `${what}; no place is free in every state` };
}

/** @returns {Promise<void>} adds to `out` */
async function checkSizes( browser, file, o, sizes, mobile, kitPage, out ) {
  const [ w0, h0 ] = sizes[ 0 ];
  // real time (not the frozen clock of check-sim): joist lays the sim out for a new window size in its next step
  const s = await openSim( browser, file, { width: w0, height: h0, mobile, deterministic: false, settle: 300, timeout: o.timeout } );
  try {
    if ( kitPage ) { await s.page.waitForFunction( () => window.__bsshsKit && window.__bsshsKit.ready, null, { timeout: o.timeout, polling: 100 } ); }
    const mounted = await s.page.evaluate( () => !!( window.bsshsDrawer && window.bsshsDrawer.mounted ) );
    if ( !mounted ) { out.error = 'the page has no mounted 수업 서랍'; return; }
    const screens = await s.page.evaluate( listScreens );
    for ( const [ w, h ] of sizes ) {
      const size = `${w}x${h}`;
      await s.page.setViewportSize( { width: w, height: h } );
      await s.page.waitForTimeout( 400 ); await frames( s.page );
      for ( const sc of screens ) {
        await s.page.evaluate( selectScreen, sc.index );
        await frames( s.page ); await s.page.waitForTimeout( o.settle ); await frames( s.page );
        const views = kitPage ? KIT_VIEWS : [ null ];
        const seen = new Set();
        for ( const v of views ) {
          if ( v ) {
            await s.page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), v );
            // the drawer re-places its button on its own refresh (drawer.liveRefresh): measure what the student sees after it
            await s.page.waitForTimeout( o.settle ); await frames( s.page );
            const got = await s.page.evaluate( () => window.__bsshsKit.mode );
            if ( seen.has( got ) ) { continue; }
            seen.add( got );
          }
          const view = v ? [ ...seen ].pop() : null;
          const base = `${size} screen ${sc.index}${v ? ` ${view}` : ''}`;
          /** One measurement of the button against the targets now; false when the page is unusable (out.error set). */
          const measure = async ( where, state ) => {
            const m = await s.page.evaluate( buttonProbe, { maxShare: BUTTON_MAX_SHARE } );
            // a display that did not follow the window size measures another layout (a false green)
            if ( Math.abs( m.display.width - w ) > 1 || Math.abs( m.display.height - h ) > 1 ) { out.error = `${size}: the sim display is ${Math.round( m.display.width )}x${Math.round( m.display.height )}, not the window size`; return false; }
            out.passes++;
            out.records.push( { size, screen: sc.index, view, state, ...m } );
            if ( !m.button ) { out.noButton.push( where ); return true; }
            for ( const t of coverHits( m.button, m.targets, o.minPx ) ) {
              out.hits.push( `${where}: button ${rectText( m.button )} covers ${t.kind === 'kit' ? '3D kit box' : 'PhET'} ${t.kind} "${t.label}" ${rectText( t.r )}` );
            }
            return true;
          };
          if ( !await measure( base, 'closed' ) ) { return; }
          if ( v ) {
            // the kit's folded boxes opened as the student opens them, measured as soon as V15 no-cover measures them (OPEN_SETTLE_MS)
            const opened = async ( where, state ) => { await s.page.waitForTimeout( OPEN_SETTLE_MS ); await frames( s.page ); return measure( where, state ); };
            if ( await s.page.evaluate( uiInfoOpen, true ) ) {
              if ( !await opened( `${base} (설명 open)`, 'info' ) ) { return; }
              for ( let guard = 0; guard < 16; guard++ ) { // paged 「개념도」 labels: each one where it opens
                const pg = await s.page.evaluate( uiConceptNext );
                if ( !pg || pg.k === 1 ) { break; }
                if ( !await opened( `${base} (설명 open, 개념도 ${pg.k}/${pg.n})`, `info ${pg.k}/${pg.n}` ) ) { return; }
              }
              await s.page.evaluate( uiInfoOpen, false );
              await s.page.waitForTimeout( o.settle ); await frames( s.page );
            }
            if ( await s.page.evaluate( uiPickOpen, true ) ) {
              if ( !await opened( `${base} (보기 open)`, 'pick' ) ) { return; }
              await s.page.evaluate( uiPickOpen, false );
              await s.page.waitForTimeout( o.settle ); await frames( s.page );
            }
          }
        }
        if ( kitPage ) { await s.page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) ); await s.page.waitForTimeout( o.settle ); await frames( s.page ); }
        // the dragged control nearest the button, dragged both ways along its travel and released (round 19: blackbody-spectrum's tab
        // moved after each release of the temperature thumb)
        const now = await s.page.evaluate( buttonProbe, { maxShare: BUTTON_MAX_SHARE } );
        const dc = now.button ? await s.page.evaluate( nearestDrag, now.button ) : null;
        if ( dc ) {
          const cx = ( dc.control.left + dc.control.right ) / 2, cy = ( dc.control.top + dc.control.bottom ) / 2;
          const along = dc.travel.bottom - dc.travel.top > dc.travel.right - dc.travel.left ? 'y' : 'x';
          const span = along === 'y' ? dc.travel.bottom - dc.travel.top : dc.travel.right - dc.travel.left;
          let x = cx, y = cy, k = 0;
          for ( const dir of [ 1, -1 ] ) {
            const step = dir * span / 3;
            await s.page.mouse.move( x, y ); await s.page.mouse.down();
            for ( let i = 1; i <= 6; i++ ) { await s.page.mouse.move( along === 'x' ? x + step * i / 6 : x, along === 'y' ? y + step * i / 6 : y ); }
            if ( along === 'x' ) { x += step; } else { y += step; }
            await s.page.mouse.up();
            await s.page.waitForTimeout( o.settle ); await frames( s.page );
            out.drags++;
            if ( !await measure2( s, out, o, size, w, h, sc.index, kitPage ? 'fixed' : null, `drag ${++k}`, `${size} screen ${sc.index} (after drag ${k})` ) ) { return; }
          }
        }
        const { hop, note } = hopOf( out.records.filter( r => r.size === size && r.screen === sc.index ), w, h );
        if ( hop ) { out.hops.push( hop ); }
        if ( note ) { out.hopNotes.push( note ); }
      }
    }
    if ( s.errors.length ) { out.error = `page errors: ${s.errors.join( ' | ' )}`; }
  }
  finally { await s.context.close(); }
}

/** One measurement outside the view loop (the same as `measure` there). @returns {Promise<boolean>} false when the page is unusable */
async function measure2( s, out, o, size, w, h, screen, view, state, where ) {
  const m = await s.page.evaluate( buttonProbe, { maxShare: BUTTON_MAX_SHARE } );
  if ( Math.abs( m.display.width - w ) > 1 || Math.abs( m.display.height - h ) > 1 ) { out.error = `${size}: the sim display is ${Math.round( m.display.width )}x${Math.round( m.display.height )}, not the window size`; return false; }
  out.passes++;
  out.records.push( { size, screen, view, state, ...m } );
  if ( !m.button ) { out.noButton.push( where ); return true; }
  for ( const t of coverHits( m.button, m.targets, o.minPx ) ) {
    out.hits.push( `${where}: button ${rectText( m.button )} covers ${t.kind === 'kit' ? '3D kit box' : 'PhET'} ${t.kind} "${t.label}" ${rectText( t.r )}` );
  }
  return true;
}

async function main( argv ) {
  let o;
  try { o = parseButtonArgs( argv ); }
  catch ( e ) { console.error( e.message ); return 2; }
  const missing = o.files.filter( f => !existsSync( f ) );
  if ( missing.length ) { console.error( `no such file: ${missing.join( ', ' )}` ); return 2; }
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
  const dump = [];
  let failed = 0;
  try {
    for ( const f of o.files ) {
      let r;
      try { r = await checkPage( browser, path.resolve( f ), o ); }
      catch ( e ) { r = { file: path.resolve( f ), ok: false, passes: 0, hits: [], noButton: [], records: [], error: String( e && e.message || e ).slice( 0, 400 ) }; }
      if ( !r.ok ) { failed++; }
      dump.push( { file: r.file, records: r.records } );
      const { records, ...line } = r;
      console.log( JSON.stringify( { type: 'page', ...line } ) );
    }
  }
  finally { await browser.close(); }
  if ( o.dump ) { writeFileSync( o.dump, JSON.stringify( dump ) ); }
  console.log( JSON.stringify( { type: 'summary', ok: failed === 0, pages: o.files.length, failed } ) );
  return failed ? 1 : 0;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
