#!/usr/bin/env node
// V15: does the 3D page still operate like the 2D page? (docs/verify.md)
//
// Usage: node tools/check-scene-ops.mjs <published sim.html> --plain <2D sim.html> [--id <sim id>] [--only drag,hitbox] [--quiet]
//          [--objects] [--phones all|portrait|landscape] [--wide all|1280] [--screen <n>]
// Runs the operation table of truth.json (`operations`, every kind of REQUIRED_OPS must be there; an operation that
// does not apply is listed with `na: "<reason>"`). The PLAIN file is the same sim without a scene (the 2D page):
//   drag / click / keyboard   same input on both pages, model values read through the truth readPaths must be equal;
//   touch                     the same with CDP touch events on a 390 px phone page;
//   pinch                     two fingers in 「돌려 보기」 zoom the camera (sims with orbit none list it as na);
//   tab-order                 the Tab sequence (names) equals the 2D page's, the kit's own buttons and the drawer left out;
//   focus-highlight           each Tab stop's focused node has the same bounds as in 2D and nothing of the kit covers it;
//   home-back                 on the home screen the display is opaque with its own colour and the canvas is off; going back brings the scene;
//   screens                   every screen: transparent only where the scene runs, the sim's own colour elsewhere;
//   reset-all                 after the Reset All control the scene still runs and the display is still transparent;
//   pause                     while the sim clock is stopped the scene keeps drawing and its rows still hold;
//   zoom / resize             rows still hold after the zoom control / a new window size, canvas matches the display;
//   view-switch               「고정」「돌려 보기」「2D」, the caption, and the choice is remembered across a reload;
//   no-cover                  the centre of every control is not covered by the canvas or the kit's own toggle, and none of the kit's
//                             boxes (toggle, back button, caption, concept labels) lies over a sim control or text, at 1280x800 (round 11:
//                             and 1024x768 / 1366x768 / 1280x720 / 1440x900 / 1280x800 with the 수업 서랍 open, `--wide 1280` skips them) and
//                             390x844 / 390x740 / 375x667 and on a phone held sideways (844x390 / 740x360 / 667x375 / 568x320, round 11:
//                             the two smaller ones and 375x667 added), in 「고정」 and 「돌려 보기」,
//                             at the start, in the row's `poses` and in the truth states named by its `states` (round 11)
//                             (`--phones portrait|landscape` runs one phone set only);
//                             a compact place is measured with its 「설명」 block open too (round 10: controls and texts as well);
//   hitbox                    for every grabbable scene object: where a press grabs it equals where it is seen, in 「고정」 (the sim's
//                             hidden 2D node) and in 「돌려 보기」 (the kit's raycast), at several model poses and camera angles
//                             (tools/lib/scene-hitbox.mjs). Runs for every scene with a grabbable object, listed or not.
// `--screen <n>` (round 10, a narrowing for fixing one screen, not a verify run): the operations that go over every scene screen (no-cover,
// hitbox, reset-all, pause, zoom, resize) run on scene screen n only, and a row pinned to another screen (`screen`) is skipped.
// Exit 0 = every operation holds, 1 = one fails, 2 = usage/browser error. Last stdout line: one JSON report.
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { REPO_ROOT } from './lib/paths.mjs';
import { isMain } from './lib/cli.mjs';
import { openSim } from './lib/page-control.mjs';
import { CAPTION_TEXT } from '../kit3d/runtime/ui.mjs';
import { REQUIRED_OPS, OTHER_OPS, screenOrbit } from '../kit3d/truth.mjs';
import { TRANSPARENT_BG } from './lib/scene-core.mjs';
import { GL_ARGS, readScene, openScenePage, goScreen, kitState, probeNodes, readModel, applyModelSet, applyWrites, applyState, probePools, poolArg, rowsNow, frames, listScreens, selectScreen, holdKitQuality } from './lib/scene-page.mjs';
import { pauseClock } from './compare-layout.mjs';

import { HITBOX_DEFAULTS, probeHitboxes, maskOf, compareMasks, verdict } from './lib/scene-hitbox.mjs';

/** How long a page load may take before the check gives up (not a pass criterion). */
const PAGE_LOAD_MS = 240000;

export const SCHEMA_VERSION = 1;

/** @param {string[]} argv */
export function parseOpsArgs( argv ) {
  const o = { target: null, plain: null, id: null, quiet: false, only: null, objects: false, phones: 'all', screen: null, wide: 'all' };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--plain' ) ) { o.plain = path.resolve( val() ); }
    else if ( a.startsWith( '--id' ) ) { o.id = val(); }
    else if ( a === '--quiet' ) { o.quiet = true; }
    else if ( a === '--objects' ) { o.objects = true; } // no-cover: also the kit's boxes against the scene's registered 3D objects
    else if ( a.startsWith( '--only' ) ) { o.only = val().split( ',' ).filter( Boolean ); }
    else if ( a.startsWith( '--phones' ) ) { // no-cover: which phone sizes (the 390-wide page held upright, held sideways, or both)
      o.phones = val();
      if ( !PHONE_SETS.includes( o.phones ) ) { throw new Error( `--phones expects one of ${PHONE_SETS.join( ', ' )}` ); }
    }
    else if ( a.startsWith( '--wide' ) ) { // no-cover: the wide displays (all = WIDE_SIZES and the open drawer too; 1280 = 1280x800 only)
      o.wide = val();
      if ( !WIDE_SETS.includes( o.wide ) ) { throw new Error( `--wide expects one of ${WIDE_SETS.join( ', ' )}` ); }
    }
    else if ( a.startsWith( '--screen' ) ) { // one scene screen only (the screen-wide operations; rows pinned to another screen are skipped)
      const v = val();
      o.screen = /^\d+$/.test( String( v ) ) ? Number( v ) : NaN;
      if ( !Number.isInteger( o.screen ) ) { throw new Error( '--screen expects a screen index (an integer >= 0)' ); }
    }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.target ) { o.target = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.target || !o.plain ) { throw new Error( 'usage: check-scene-ops.mjs <published sim.html> --plain <2D sim.html> [--id id]' ); }
  return o;
}

const ok = ( detail = '' ) => ( { ok: true, detail } );
const fail = detail => ( { ok: false, detail } );
const close = ( a, b, tol = 1e-6 ) => Math.abs( a - b ) <= tol * Math.max( 1, Math.abs( a ), Math.abs( b ) );

/** Equal model snapshots? Returns the differing names. */
function modelDiff( a, b ) {
  const bad = [];
  for ( const k of Object.keys( a ) ) {
    const x = a[ k ], y = b[ k ];
    const same = x && typeof x === 'object' ? close( x.x, y.x ) && close( x.y, y.y ) : typeof x === 'number' ? close( x, y ) : x === y;
    if ( !same ) { bad.push( `${k}: 3D ${JSON.stringify( x )} vs 2D ${JSON.stringify( y )}` ); }
  }
  return bad;
}

const centre = b => ( { x: ( b.minX + b.maxX ) / 2, y: ( b.minY + b.maxY ) / 2 } );

/** `op.set` of a drag / click / touch row: the same model state on the 3D and the 2D page before the input (e.g. the clock paused). */
async function presetBoth( page, entry, op ) {
  if ( !op.set ) { return; }
  await page.evaluate( applyModelSet, { index: entry.index, set: op.set } );
  await page.waitForTimeout( 300 ); await frames( page );
}

/**
 * Chrome flags of the input ops (drag, click, touch, keyboard): the scene checks' GL flags without the two that lift the frame limit.
 * Those two are for V16 (a 60 fps cap tells nothing about speed), but with them headless Chrome runs about 88 frames a second in
 * pairs about 1 ms apart, and PhET's wave-on-a-string limits each frame's dt to 30 % of the last one, so its dt shrinks toward the
 * short frames, its 50 Hz model step runs in fewer frames, and every frame without a step writes nextLeftY = yNow[0] over the
 * wrench's target. Measured 2026-12-12 (docs/engineering-notes.md 「V15 입력 조작은 프레임 제한을 켠 크롬으로」): the 2D page alone,
 * 75 of 177 frames under 5 ms with the flags and 0 of 119 without; the V15 drag 8 times, the 2D page stopped at -67.1 and -50.3 in
 * 2 of 8 with the flags (once at 0, V15 2026-12-12) and both pages reached -104 in 8 of 8 without. A student's browser draws on the
 * display's refresh, so the capped run is the honest one. Both pages of an op open in this one browser, so the comparison and its
 * tolerances are unchanged; the other parts (no-cover, hitbox, screens ...) keep GL_ARGS.
 */
export const UNCAPPED_FRAME_ARGS = Object.freeze( [ '--disable-gpu-vsync', '--disable-frame-rate-limit' ] );
export const inputGlArgs = ( args = GL_ARGS ) => Object.freeze( args.filter( a => !UNCAPPED_FRAME_ARGS.includes( a ) ) );

/** Pause between the moves of a drag (ms; `op.stepMs` overrides): a sim that steps its drag in its own frame ignores a thumb that jumps. */
export const DRAG_STEP_MS = 30;

/**
 * Waits for one animation frame of the page after an input event. Chrome hands pointer moves to the page at the start of the next frame
 * (before its requestAnimationFrame callbacks), so after this the event has been handled, and each move of a drag gets a frame of its
 * own. Without it a page that stalls under load gets several moves coalesced into one frame, and a sim whose model takes the input only
 * in some frames loses them all at once: wave-on-a-string steps a 50 Hz model in the 60 Hz loop and, in a frame without a model step,
 * writes nextLeftY = yNow[0] over the wrench's target, so the V15 drag lost its last five moves (verify 2026-11-17: 3D -104 vs 2D
 * -83.9). With one move per frame at most one move in a row was lost (30 runs at load 200+, the clamped end kept 30 of 30).
 */
export const inputFrame = page => page.evaluate( () => new Promise( r => requestAnimationFrame( () => r() ) ) );

export async function mouseDrag( page, from, to, stepMs = DRAG_STEP_MS ) {
  await page.mouse.move( from.x, from.y );
  await page.mouse.down(); await inputFrame( page );
  for ( let i = 1; i <= 10; i++ ) {
    await page.mouse.move( from.x + ( to.x - from.x ) * i / 10, from.y + ( to.y - from.y ) * i / 10 ); await inputFrame( page );
    if ( stepMs ) { await page.waitForTimeout( stepMs ); }
  }
  await page.mouse.up(); await inputFrame( page );
  await page.waitForTimeout( 500 );
}

export async function touchDrag( page, from, to, stepMs = DRAG_STEP_MS ) {
  const cdp = await page.context().newCDPSession( page );
  const send = ( type, pts ) => cdp.send( 'Input.dispatchTouchEvent', { type, touchPoints: pts.map( ( p, id ) => ( { x: p.x, y: p.y, id } ) ) } );
  await send( 'touchStart', [ from ] ); await inputFrame( page );
  for ( let i = 1; i <= 10; i++ ) {
    await send( 'touchMove', [ { x: from.x + ( to.x - from.x ) * i / 10, y: from.y + ( to.y - from.y ) * i / 10 } ] ); await inputFrame( page );
    if ( stepMs ) { await page.waitForTimeout( stepMs ); }
  }
  await send( 'touchEnd', [] ); await inputFrame( page );
  await page.waitForTimeout( 500 );
}

/** Tab stops (names, focus-node bounds) of the page, kit and drawer elements left out. */
async function tabStops( page, max = 40 ) {
  await page.evaluate( () => { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } );
  const out = [];
  for ( let i = 0; i < max; i++ ) {
    await page.keyboard.press( 'Tab' );
    const s = await page.evaluate( () => {
      const a = document.activeElement;
      if ( !a || a === document.body ) { return { end: true }; }
      const own = !!a.closest( '[data-bsshs-kit]' ) || a.id === 'bsshs-drawer-host' || !!a.closest( '#bsshs-drawer-host' );
      // the scenery node whose PDOM element has the focus (found by walking the tree: works across scenery generations)
      let n = null;
      const walk = node => {
        for ( const pi of node._pdomInstances || node._accessibleInstances || [] ) { const peer = pi.peer; if ( peer && ( peer.primarySibling === a || peer._primarySibling === a ) ) { n = node; } }
        node.children.forEach( walk );
      };
      walk( window.phet.joist.sim.display.rootNode );
      const b = n && n.globalBounds;
      return { own, label: `${a.tagName}|${( a.getAttribute( 'aria-label' ) || a.textContent || '' ).trim().slice( 0, 40 )}`, bounds: b && Number.isFinite( b.minX ) ? [ b.minX, b.minY, b.maxX, b.maxY ].map( v => Math.round( v ) ) : null };
    } );
    if ( s.end || ( out.length && s.label === out[ 0 ].label && !s.own ) ) { break; }
    if ( !s.own ) { out.push( s ); }
  }
  return out;
}

const covering = ( page, points ) => page.evaluate( pts => {
  const ui = document.querySelector( '#bsshs-kit-ui' );
  const r = ui && !ui.hidden ? ui.getBoundingClientRect() : null;
  return pts.filter( p => {
    const top = document.elementFromPoint( p.x, p.y );
    const covered = !!top && !!top.closest( '[data-bsshs-kit]' );
    const underUi = !!r && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
    return covered || underUi;
  } );
}, points );

/**
 * In-page: the kit's caption, back button and concept labels that are shown must lie inside the PhET display rectangle and off the
 * navigation bar (its brand text and buttons). Round 13: the toggle (`.seg`) must lie inside the display too (energy-skate-park screen 2
 * 568x320: 6 px off the left edge passed), and no two kit boxes (toggle, back, 「설명」, caption, 「개념도」 labels) may overlap each other
 * by `overlapPx` css px both ways (bsshs-laser 568x320 with 「설명」 open: the caption under the 「고정 시점으로」 row passed). A box with
 * a place of its own is position: fixed (no offsetParent): shown means a layout box (getClientRects). Returns the problems.
 * @param {{ overlapPx?: number }} [o]
 */
export function uiExtrasFit( o = {} ) {
  const overlapPx = ( o && o.overlapPx ) ?? 2;
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
  const nb = sim.navigationBar && sim.navigationBar.visible !== false ? sim.navigationBar.globalBounds : null;
  const nav = nb && Number.isFinite( nb.minY ) ? { left: d.left + nb.minX, top: d.top + nb.minY, right: d.left + nb.maxX, bottom: d.top + nb.maxY } : null;
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( !ui || ui.hidden ) { return []; }
  const bad = [], at = r => `[${[ r.left, r.top, r.right, r.bottom ].map( Math.round ).join( ',' )}]`;
  const NAV_TOUCH_PX = 0.5; // a toggle edge on the bar's top edge (subpixel layout) is not a dip
  // round 14: a button hidden by `visibility` (the back row while the 「보기」 choices are open) is no kit box
  const shownBox = x => ( x.hidden || !x.getClientRects().length || getComputedStyle( x ).visibility === 'hidden' ? null : ( r => ( r.width ? r : null ) )( x.getBoundingClientRect() ) );
  for ( const x of ui.querySelectorAll( '.caption, .back, .info, .concept, .pick' ) ) {
    const r = shownBox( x );
    if ( !r ) { continue; }
    if ( r.left < d.left - 0.5 || r.right > d.right + 0.5 || r.top < d.top - 0.5 || r.bottom > d.bottom + 0.5 ) { bad.push( `${x.className} ${at( r )} leaves the display ${at( d )}` ); }
    if ( nav && r.right > nav.left && r.left < nav.right && r.bottom > nav.top && r.top < nav.bottom ) { bad.push( `${x.className} ${at( r )} overlaps the navigation bar ${at( nav )}` ); }
  }
  const sb = shownBox( ui.querySelector( '.seg' ) );
  if ( sb && ( sb.left < d.left - 0.5 || sb.right > d.right + 0.5 || sb.top < d.top - 0.5 || sb.bottom > d.bottom + 0.5 ) ) { bad.push( `seg ${at( sb )} leaves the display ${at( d )}` ); }
  // kit box over kit box (round 13)
  const kits = [ ...ui.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ].map( x => ( { cls: x.className, r: shownBox( x ) } ) ).filter( k => k.r );
  for ( let i = 0; i < kits.length; i++ ) {
    for ( let j = i + 1; j < kits.length; j++ ) {
      const a = kits[ i ].r, b = kits[ j ].r;
      if ( Math.min( a.right, b.right ) - Math.max( a.left, b.left ) >= overlapPx && Math.min( a.bottom, b.bottom ) - Math.max( a.top, b.top ) >= overlapPx ) {
        bad.push( `${kits[ i ].cls} ${at( a )} overlaps kit box ${kits[ j ].cls} ${at( b )}` );
      }
    }
  }
  // the toggle itself (round 10): it may sit ON the navigation bar on purpose (collision-lab, projectile-motion, bsshs-laser: its bottom edge
  // past the bar's middle; the bar's buttons and text are uiCovers' business), but a toggle above the bar must not dip into its upper half
  // (molecules-and-light 740x360: ~5 px)
  const s = sb;
  if ( nav && s && s.width && s.right > nav.left && s.left < nav.right && s.bottom > nav.top + NAV_TOUCH_PX && s.top < nav.top && s.bottom < ( nav.top + nav.bottom ) / 2 ) {
    bad.push( `seg ${at( s )} dips ${Math.round( ( s.bottom - nav.top ) * 10 ) / 10} px into the navigation bar ${at( nav )} (sit clear of it or on it)` );
  }
  return bad;
}

/** V15 no-cover: the least overlap (css px, both ways) of a kit box and a PhET box that counts as covering (bounds touch at subpixels). */
export const COVER_MIN_PX = 2;
/** V15 no-cover: a node with an input listener larger than this share of the display is a background (a play-area drag), not a control. */
export const COVER_MAX_CONTROL_SHARE = 0.25;
/** V15 no-cover: the phone display heights the 390-wide page is measured at (a tall and a short phone held upright). */
export const PHONE_HEIGHTS = Object.freeze( [ 844, 740 ] );
/**
 * V15 no-cover (round 11): the other phones held upright measured by default after the 390-wide page, [ width, height ]: a 375x667 phone is
 * tall (the kit's portrait rule, height > 1.15 x width) and narrower than 390, and no pass measured it. A row's `phones` replaces the
 * upright set (390 wide at those heights) as before.
 */
export const PORTRAIT_PHONES = Object.freeze( [ Object.freeze( [ 375, 667 ] ) ] );
/**
 * V15 no-cover: the display sizes [ width, height ] of a phone held SIDEWAYS (round 11: 667x375 and 568x320 too, the smaller phones the
 * kit's isLandscapePhone already treats as held sideways; QA round 15 found real covers there that 844x390 / 740x360 did not show:
 * energy-forms-and-changes, molecules-and-light). (Round 9: QA found the bsshs-compton kit block at 844x390
 * with its caption over PhET's 입사 에너지 slider and 「2D」 under the 수업 서랍 button, and no pass measured that). The wide toggle place is
 * in force there (the display is not tall), on a short display, next to the drawer button at the right edge.
 */
export const LANDSCAPE_PHONES = Object.freeze( [ Object.freeze( [ 844, 390 ] ), Object.freeze( [ 740, 360 ] ), Object.freeze( [ 667, 375 ] ), Object.freeze( [ 568, 320 ] ) ] );
/**
 * V15 no-cover (round 11): the wide displays measured besides 1280x800 [ width, height ] (QA round 15 found covers at all of them that
 * 1280x800 did not show: bsshs-semiconductor's 「돌려 보기」 row over Reset All at 1024x768, 1280x720, 1366x768; wave-interference's
 * caption over 「느림」 at 1024x768 and its toggle 5 px into the navigation bar at 1440x900). Each is measured like a phone size: inside
 * the display and off the navigation bar too.
 */
export const WIDE_SIZES = Object.freeze( [ Object.freeze( [ 1024, 768 ] ), Object.freeze( [ 1366, 768 ] ), Object.freeze( [ 1280, 720 ] ), Object.freeze( [ 1440, 900 ] ) ] );
/** `--wide`: 'all' (default: 1280x800, WIDE_SIZES and 1280x800 with the 수업 서랍 open) or '1280' (1280x800 only, as before round 11). */
export const WIDE_SETS = Object.freeze( [ 'all', '1280' ] );
/**
 * The wide sizes V15 no-cover measures on the 1280 page, in order: 1280x800 (its fit checks run before, with the control centres), then
 * for `all` WIDE_SIZES and, on a page with the 수업 서랍 (exam ids), 1280x800 with the drawer open (the sim display shrinks beside it).
 * @param {string} [which] - all | 1280 @param {boolean} [drawer] - the page has the drawer
 * @returns {{ label: string, width?: number, height?: number, fit?: boolean, drawer?: boolean }[]}
 */
export function wideSizes( which = 'all', drawer = false ) {
  if ( which !== 'all' ) { return [ { label: '1280x800' } ]; }
  return [ { label: '1280x800', width: 1280, height: 800, fit: false }, ...WIDE_SIZES.map( ( [ w, h ] ) => ( { label: `${w}x${h}`, width: w, height: h, fit: true } ) ),
    ...( drawer ? [ { label: '1280x800+drawer', width: 1280, height: 800, fit: true, drawer: true } ] : [] ) ];
}
/** `--phones`: the phone sets V15 no-cover runs (default all). */
export const PHONE_SETS = Object.freeze( [ 'all', 'portrait', 'landscape' ] );
/**
 * The phone sizes V15 no-cover measures, in order, on one phone page (touch, DPR 3, resized between them): the 390-wide page at the row's
 * `phones` heights (default PHONE_HEIGHTS, then PORTRAIT_PHONES), then the sideways sizes of the row's `landscape` (default LANDSCAPE_PHONES). `which` picks one set.
 * @param {{ phones?: number[], landscape?: number[][] }} [op] @param {string} [which] - all | portrait | landscape
 * @returns {{ label: string, width: number, height: number }[]}
 */
export function phoneSizes( op = {}, which = 'all' ) {
  const upright = op.phones ? op.phones.map( h => ( { label: `390x${h}`, width: 390, height: h } ) )
    : [ ...PHONE_HEIGHTS.map( h => [ 390, h ] ), ...PORTRAIT_PHONES ].map( ( [ w, h ] ) => ( { label: `${w}x${h}`, width: w, height: h } ) );
  const sideways = ( op.landscape || LANDSCAPE_PHONES ).map( ( [ w, h ] ) => ( { label: `${w}x${h}`, width: w, height: h } ) );
  return which === 'portrait' ? upright : which === 'landscape' ? sideways : [ ...upright, ...sideways ];
}

/**
 * In-page: the kit's own shown boxes (the toggle, the back button, the caption, the 「개념도」 labels) that lie over what the student
 * uses or reads in the sim: a CONTROL (a visible, pickable node with an input listener, smaller than `maxShare` of the display) or a
 * shown TEXT (a Text/RichText with a string and a fill or stroke). Nodes the kit hides (and everything below them), nodes drawn
 * with opacity 0, and a listener node holding a kit-hidden node (a scene object: the magnet with its N/S letters) are what the 3D
 * scene replaces or what moves, and are left out. A node below a `clipArea` counts only with the part of its box inside the clip (the
 * items a carousel scrolled out of view are not there). The 수업 서랍 open button (the drawer's, when it is shown) is a control too.
 * Returns the problems, at most `perBox` for each kit box.
 * @param {{ minPx?: number, maxShare?: number, perBox?: number }} [o]
 */
export function uiCovers( o = {} ) {
  const minPx = o.minPx ?? 2, maxShare = o.maxShare ?? 0.25, perBox = o.perBox ?? 3;
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), kit = window.__bsshsKit;
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( !ui || ui.hidden ) { return []; }
  const mine = [ ...ui.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ].filter( x => !x.hidden && x.getClientRects().length > 0 ) // round 13: an own-place box is position: fixed (no offsetParent)
    .map( x => ( { cls: x.className, r: x.getBoundingClientRect() } ) ).filter( m => m.r.width > 0 && m.r.height > 0 );
  if ( !mine.length ) { return []; }
  const textOf = n => ( typeof n.string === 'string' ? n.string : typeof n.html === 'string' ? n.html : typeof n.text === 'string' && !n.children.length ? n.text : null );
  const firstText = n => { const t = textOf( n ); if ( t !== null && t.trim() ) { return t; } for ( const c of n.children ) { const u = firstText( c ); if ( u ) { return u; } } return null; };
  const clean = t => String( t ).replace( /[\u202a-\u202e\u2066-\u2069]/g, '' ).replace( /<[^>]*>/g, '' ).trim().slice( 0, 30 );
  const holdsHidden = n => !!( kit && kit.isHidden ) && ( kit.isHidden( n ) || n.children.some( holdsHidden ) );
  // round 12: a visible descendant with an input listener (a control's own pressable part), and a box that reaches off the display
  const listens = n => ( n._inputListeners || n.inputListeners || [] ).length > 0;
  const holdsListener = n => n.children.some( c => c.visible && c.pickable !== false && c.inputEnabled !== false && ( listens( c ) || holdsListener( c ) ) );
  const OFF_PX = 1;
  const offDisplay = b => !!b && Number.isFinite( b.minX ) && ( b.minX < -OFF_PX || b.minY < -OFF_PX || b.maxX > d.width + OFF_PX || b.maxY > d.height + OFF_PX );
  const display = { minX: 0, minY: 0, maxX: d.width, maxY: d.height };
  const meet = ( a, b ) => ( { minX: Math.max( a.minX, b.minX ), minY: Math.max( a.minY, b.minY ), maxX: Math.min( a.maxX, b.maxX ), maxY: Math.min( a.maxY, b.maxY ) } );
  const targets = [], area = d.width * d.height;
  // The global box of a node along the trail walked (round 11): a node with two parents (masses-and-springs: a combo box item shown in
  // the button and in the hidden list) has one `globalBounds`, through its FIRST parent; walking into big holders reached the shown trail
  // of such an item and measured it at the hidden list's place (「지구」 under the toggle at the display's top-left). `g` is the walked
  // trail's global matrix (null where a node has no matrix: then its own globalBounds).
  const boxOf = ( n, g ) => ( g && n.localBounds && n.localBounds.transformed ? n.localBounds.transformed( g ) : n.globalBounds );
  // clip: the global box the ancestors' clipAreas leave (null = none)
  const add = ( kind, label, n, clip, g ) => {
    const b = boxOf( n, g );
    if ( !b || !Number.isFinite( b.minX ) || !( b.maxX > b.minX ) || !( b.maxY > b.minY ) ) { return; }
    if ( kind === 'control' && ( b.maxX - b.minX ) * ( b.maxY - b.minY ) > maxShare * area ) { return; }
    // the part inside the clip; a node clipped away has an empty (inverted) box that overlaps nothing
    const c = clip ? { minX: Math.max( b.minX, clip.minX ), minY: Math.max( b.minY, clip.minY ), maxX: Math.min( b.maxX, clip.maxX ), maxY: Math.min( b.maxY, clip.maxY ) } : b;
    targets.push( { kind, label, r: { left: d.left + c.minX, top: d.top + c.minY, right: d.left + c.maxX, bottom: d.top + c.maxY } } );
  };
  const walk = ( n, op, pick, clip, pg ) => {
    if ( !n.visible ) { return; }
    const nm = n.matrix || ( n.getMatrix && n.getMatrix() ), g = nm ? ( pg ? pg.timesMatrix( nm ) : nm ) : null;
    const a = op * ( typeof n.opacity === 'number' ? n.opacity : 1 );
    if ( a <= 0.02 ) { return; }
    if ( kit && kit.isHidden && kit.isHidden( n ) ) { return; }
    // a clipArea (in the node's own frame) limits what is drawn of the node and everything below it
    if ( n.clipArea && n.clipArea.bounds && Number.isFinite( n.clipArea.bounds.minX ) ) {
      const cg = g && n.clipArea.bounds.transformed ? n.clipArea.bounds.transformed( g ) : n.localToGlobalBounds( n.clipArea.bounds );
      clip = clip ? { minX: Math.max( cg.minX, clip.minX ), minY: Math.max( cg.minY, clip.minY ), maxX: Math.min( cg.maxX, clip.maxX ), maxY: Math.min( cg.maxY, clip.maxY ) } : { minX: cg.minX, minY: cg.minY, maxX: cg.maxX, maxY: cg.maxY };
    }
    const p = pick && n.pickable !== false && n.inputEnabled !== false;
    const t = textOf( n );
    if ( t !== null ) { if ( t.trim() && ( n.fill != null || n.stroke != null ) ) { add( 'text', clean( t ), n, clip, g ); } return; }
    if ( p && ( n._inputListeners || n.inputListeners || [] ).length ) {
      // a listener node with a kit-hidden node inside is a scene object (drawn in 3D, dragged through PhET's hidden node, labels and
      // all): it moves, and V15 hitbox owns where it can be grabbed. Round 11: only a node no larger than `maxShare` of the display is
      // such an object; a bigger one is a background layer (molecules-and-light: a play-area drag holding the hidden photon emitter
      // as the tree's 2nd node) and ending the walk there left every PhET control and text below it unmeasured (a false green). It is
      // walked into, not counted as a control (add() leaves a control that big out anyway). The share is of the part ON the display: a
      // scene object whose box runs far off the display (generator's water wheel group) is still an object
      if ( holdsHidden( n ) ) {
        const b = boxOf( n, g );
        const on = b && Number.isFinite( b.minX ) ? Math.max( 0, Math.min( b.maxX, d.width ) - Math.max( b.minX, 0 ) ) * Math.max( 0, Math.min( b.maxY, d.height ) - Math.max( b.minY, 0 ) ) : 0;
        if ( on <= maxShare * area ) { return; }
      }
      // round 12: a control whose box reaches off the display (energy-forms-and-changes' faucet: x -484, its pipe runs off the left edge)
      // is measured by the part that takes input: its descendants with an input listener when it has any (the faucet's shooter knob;
      // the walk below adds them), else by its part on the display. A label over the pipe is a label over art, not over the control
      else if ( !( offDisplay( boxOf( n, g ) ) && holdsListener( n ) ) ) { add( 'control', clean( firstText( n ) || ( n.tandem && n.tandem.name ) || n.constructor.name ), n, clip ? meet( clip, display ) : display, g ); }
    }
    for ( const c of n.children ) { walk( c, a, p, clip, g ); }
  };
  walk( sim.display.rootNode, 1, true, null );
  // the 수업 서랍 open button (the drawer's shadow root): a kit box over it takes its press
  const host = document.getElementById( 'bsshs-drawer-host' ), open = host && host.shadowRoot && host.shadowRoot.querySelector( '.open-btn' );
  if ( open && !open.hidden && open.getClientRects().length && getComputedStyle( open ).visibility !== 'hidden' ) { // in a shadow root: no offsetParent
    const q = open.getBoundingClientRect();
    if ( q.width > 0 && q.height > 0 ) { targets.push( { kind: 'drawer', label: '수업 서랍', r: { left: q.left, top: q.top, right: q.right, bottom: q.bottom } } ); }
  }
  const bad = [], at = r => `[${[ r.left, r.top, r.right, r.bottom ].map( Math.round ).join( ',' )}]`;
  for ( const m of mine ) {
    const hits = targets.filter( q => Math.min( m.r.right, q.r.right ) - Math.max( m.r.left, q.r.left ) >= minPx && Math.min( m.r.bottom, q.r.bottom ) - Math.max( m.r.top, q.r.top ) >= minPx );
    for ( const q of hits.slice( 0, perBox ) ) { bad.push( `${m.cls} ${at( m.r )} covers ${q.kind === 'drawer' ? 'the drawer\'s open button' : `PhET ${q.kind}`} "${q.label}" ${at( q.r )}` ); }
    if ( hits.length > perBox ) { bad.push( `${m.cls}: ${hits.length - perBox} more` ); }
  }
  return bad;
}

/**
 * V15 no-cover with `objects`: an object counts as covered when at least `minCells` cells of `step` css px of it (the AREA, minCells x step²
 * = 64 px²) lie inside one kit box. Round 8: the area is measured on a 1 css px id map of the box's window, and the pixels the box edge
 * cuts count with the share inside (a box or an object edge moving by a fraction of a cell moves the area by about that much, it no longer
 * flips a whole 4 px column of cell centres), and the 「돌려 보기」 camera is settled first (a still easing camera moved the objects between
 * runs: polarization screen 1 at 740 reported once and passed once).
 */
export const OBJECT_COVER = Object.freeze( { step: 4, minCells: 4, sample: 1, settleFrames: 240 } );
/**
 * In-page (V15 no-cover with `--objects` or the row's `objects: true`): the kit's shown boxes that lie over a REGISTERED 3D object of the
 * scene (kit.register ids and pool instances, as the kit's own id map sees them now: what is in front wins; unregistered parts such as a
 * bench or a backdrop are not counted) with at least `minCells` x `step`² css px² of it inside the box. The area is summed on a `sample`
 * css px id map of the box's window, edge pixels with the share inside the box. The orbit camera is settled first (kit frames painted now,
 * at most `settleFrames`). `raw: true` returns the measurement { settled, frames, boxes: [ { cls, r, areas: { id: px² } } ] } instead.
 * `coverOk` (round 12): ids a kit box may cover (truth `objects[].coverOk: true`: a background such as projectile-data-lab's field and
 * apron): a registered id, or a pool id for all its instances (`<pool>#<n>`). Left out of the findings, still in `raw`.
 * `minCover` (round 15): { id: px² } of the truth rows with `objects[].minCover` (a registered id, or a pool id for all its instances): that
 * object is covered from this area instead of minCells x step² (a 3-5 px planet: gravity-and-orbits b01 under the opened 「설명」 labels).
 * @param {{ step?: number, minCells?: number, sample?: number, settleFrames?: number, raw?: boolean, coverOk?: string[], minCover?: Record<string, number> }} [o]
 */
export function uiOverObjects( o = {} ) {
  const step = o.step ?? 4, minCells = o.minCells ?? 4, sample = o.sample ?? 1, settleFrames = o.settleFrames ?? 240, kit = window.__bsshsKit;
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( !ui || ui.hidden || !kit || !kit.pickMap || kit.mode === 'flat' ) { return o.raw ? { settled: true, frames: 0, boxes: [] } : []; }
  // the camera eases toward its target over many frames: measure the view the student ends up with, not a frame of the ease
  const still = () => !kit.cur || !kit.target || [ 'yaw', 'pitch', 'zoom' ].every( k => Math.abs( kit.cur[ k ] - kit.target[ k ] ) < 1e-4 );
  let n = 0;
  if ( kit.frameNow ) { kit.frameNow(); while ( !still() && n < settleFrames ) { kit.frameNow(); n++; } }
  const mine = [ ...ui.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ].filter( x => !x.hidden && x.getClientRects().length > 0 ) // round 13: an own-place box is position: fixed (no offsetParent)
    .map( x => ( { cls: x.className, r: x.getBoundingClientRect() } ) ).filter( m => m.r.width > 0 && m.r.height > 0 );
  const boxes = [];
  for ( const m of mine ) {
    const r = { left: m.r.left, top: m.r.top, right: m.r.right, bottom: m.r.bottom };
    const map = kit.pickMap( sample, undefined, r ); // a kit without the window gives the whole canvas: the same cells
    const areas = {};
    if ( map ) {
      const j0 = Math.max( 0, Math.floor( ( r.top - map.top ) / map.ch ) ), j1 = Math.min( map.rows, Math.ceil( ( r.bottom - map.top ) / map.ch ) );
      const i0 = Math.max( 0, Math.floor( ( r.left - map.left ) / map.cw ) ), i1 = Math.min( map.cols, Math.ceil( ( r.right - map.left ) / map.cw ) );
      for ( let j = j0; j < j1; j++ ) {
        const y0 = map.top + j * map.ch, wy = Math.min( r.bottom, y0 + map.ch ) - Math.max( r.top, y0 );
        if ( wy <= 0 ) { continue; }
        for ( let i = i0; i < i1; i++ ) {
          const id = map.ids[ j * map.cols + i ];
          if ( id < 1 ) { continue; }
          const x0 = map.left + i * map.cw, wx = Math.min( r.right, x0 + map.cw ) - Math.max( r.left, x0 );
          if ( wx > 0 ) { const name = map.names[ id ]; areas[ name ] = ( areas[ name ] || 0 ) + wx * wy; }
        }
      }
    }
    boxes.push( { cls: m.cls, r, areas } );
  }
  if ( o.raw ) { return { settled: still(), frames: n, boxes }; }
  const min = minCells * step * step, bad = [], at = q => `[${[ q.left, q.top, q.right, q.bottom ].map( Math.round ).join( ',' )}]`;
  const ok = new Set( o.coverOk || [] ), mayCover = id => ok.has( id ) || ok.has( id.replace( /#\d+$/, '' ) );
  const own = new Map( Object.entries( o.minCover || {} ) ), ownMin = id => ( own.has( id ) ? own.get( id ) : own.get( id.replace( /#\d+$/, '' ) ) );
  for ( const b of boxes ) {
    for ( const [ id, a ] of Object.entries( b.areas ) ) {
      if ( mayCover( id ) ) { continue; }
      const m = ownMin( id );
      if ( m !== undefined && a >= m && a < min ) { bad.push( `${b.cls} ${at( b.r )} covers 3D object "${id}" (${a.toFixed( 1 )} px², minCover ${m})` ); }
      else if ( a >= min ) { bad.push( `${b.cls} ${at( b.r )} covers 3D object "${id}" (${Math.floor( a / ( step * step ) )} cells of ${step} px)` ); }
    }
  }
  return bad;
}

/** In-page (round 11): the client boxes of the kit's shown boxes, by class and order ({ "seg#0": [ l, t, r, b ], … }). */
export function uiBoxes() {
  const ui = document.querySelector( '#bsshs-kit-ui' ), out = {}, n = {};
  if ( !ui || ui.hidden ) { return out; }
  for ( const x of ui.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ) {
    const r = x.getBoundingClientRect();
    if ( x.hidden || !r.width || !r.height ) { continue; }
    const k = x.className.split( ' ' )[ 0 ];
    n[ k ] = ( n[ k ] || 0 ) + 1;
    out[ `${k}#${n[ k ] - 1}` ] = [ r.left, r.top, r.right, r.bottom ];
  }
  return out;
}
/** V15 no-cover (round 11): how far (css px) a kit box may land elsewhere when the same size is reached from another size. */
export const ORDER_TOL_PX = 1;
/**
 * The difference of two uiBoxes results (null when every box is there in both and lies within `tol` px), as one line.
 * @param {Record<string, number[]>} a @param {Record<string, number[]>} b @param {number} [tol]
 */
export function boxesDiff( a, b, tol = ORDER_TOL_PX ) {
  const at = r => ( r ? `[${r.map( Math.round ).join( ',' )}]` : 'none' );
  const bad = [ ...new Set( [ ...Object.keys( a ), ...Object.keys( b ) ] ) ].filter( k => !a[ k ] || !b[ k ] || a[ k ].some( ( v, i ) => Math.abs( v - b[ k ][ i ] ) > tol ) );
  return bad.length ? bad.map( k => `${k.replace( /#\d+$/, '' )} ${at( a[ k ] )} vs ${at( b[ k ] )}` ).join( ', ' ) : null;
}

/**
 * In-page: open (true) or fold (false) the 「설명」 block of a compact place when its button is shown; returns whether it is open now
 * (null: no 「설명」 button shown). The press is the button's own (click with detail 0, as the keyboard gives).
 * @param {boolean} open
 */
export function uiInfoOpen( open ) {
  const info = document.querySelector( '#bsshs-kit-ui .info' );
  if ( !info || info.hidden || !info.getClientRects().length ) { return null; }
  if ( ( info.getAttribute( 'aria-expanded' ) === 'true' ) !== open ) { info.click(); }
  return info.getAttribute( 'aria-expanded' ) === 'true';
}

/**
 * In-page (round 13): open (true) or close (false) the choices of a collapsed toggle (`collapse`: the one 「보기」 button) when that button is
 * shown; returns whether they are open now (null: no 「보기」 button shown). The press is the button's own (click with detail 0).
 * @param {boolean} open
 */
export function uiPickOpen( open ) {
  const b = document.querySelector( '#bsshs-kit-ui .pick' );
  if ( !b || b.hidden || !b.getClientRects().length ) { return null; }
  if ( ( b.getAttribute( 'aria-expanded' ) === 'true' ) !== open ) { b.click(); }
  return b.getAttribute( 'aria-expanded' ) === 'true';
}

/**
 * In-page (round 13): the paged 「개념도」 labels of an open 「설명」 block (`concepts.page`): presses the one shown (its own press, a click
 * with detail 0 as the keyboard gives) and returns { k, n } for the label shown now (1-based), or null when no paged label is shown.
 */
export function uiConceptNext() {
  const all = [ ...document.querySelectorAll( '#bsshs-kit-ui .concept[data-page]' ) ];
  const on = all.find( x => !x.hidden && x.getClientRects().length > 0 );
  if ( !on ) { return null; }
  on.click();
  const now = all.findIndex( x => !x.hidden );
  return { k: now + 1, n: all.length };
}

/** In-page: centre (client px) of the PhET menu button (the right-most pressable node of the navigation bar), or null. */
export function phetMenuButton() {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), nb = sim.navigationBar;
  if ( !nb ) { return null; }
  let best = null;
  const walk = n => {
    if ( !n.visible ) { return; }
    const b = n.globalBounds;
    if ( ( n._inputListeners || [] ).length && Number.isFinite( b.maxX ) && ( !best || b.maxX > best.maxX ) ) { best = b; }
    n.children.forEach( walk );
  };
  walk( nb );
  return best ? { x: d.left + ( best.minX + best.maxX ) / 2, y: d.top + ( best.minY + best.maxY ) / 2 } : null;
}

/** In-page: is a PhET popup open, is the kit's toggle shown, and does it overlap the popup (the PhET menu, a dialog)? */
export function popupState() {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
  const kids = ( sim.topLayer && sim.topLayer.children || [] ).filter( c => c.visible && c !== sim.barrierRectangle );
  const boxes = kids.map( c => c.globalBounds ).filter( b => Number.isFinite( b.minX ) ).map( b => ( { left: d.left + b.minX, top: d.top + b.minY, right: d.left + b.maxX, bottom: d.top + b.maxY } ) );
  const ui = document.querySelector( '#bsshs-kit-ui' );
  const r = ui && !ui.hidden ? ui.getBoundingClientRect() : null;
  const seg = ui && ui.querySelector( '.seg' );
  const shown = !!r && r.width > 0 && getComputedStyle( ui ).visibility !== 'hidden' && !!seg && getComputedStyle( seg ).pointerEvents !== 'none'; // the box lets presses through, its buttons take them
  return { popups: boxes.length, kitPopup: window.__bsshsKit.popup === true, shown, overlap: shown && boxes.some( q => r.right > q.left && r.left < q.right && r.bottom > q.top && r.top < q.bottom ) };
}

/** @param {ReturnType<typeof parseOpsArgs>} o */
export async function checkSceneOps( o ) {
  const { data } = readScene( o.target );
  const { truth, simId } = data;
  const id = o.id || simId;
  const entry0 = truth.screens[ 0 ];
  // `--screen n`: the scene screens the screen-wide operations go over
  const scoped = o.screen === null || o.screen === undefined ? truth.screens : truth.screens.filter( s => s.index === o.screen );
  if ( !scoped.length ) { throw new Error( `--screen ${o.screen}: no such scene screen in truth.json (${truth.screens.map( s => s.index ).join( ', ' )})` ); }
  const rows = [];
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
  const open3 = ( width ) => openScenePage( browser, o.target, { width, timeout: PAGE_LOAD_MS } ); // opened after the 2D page: same generous limit
  // Page loads only bound how long a check may wait; they are not pass criteria. Under heavy machine load a PhET page in 2D can take
  // 50-145 s to load (measured 2026-11-07 with 12 builders), so the limit is generous.
  const open2 = ( width ) => openSim( browser, o.plain, { width: width || 1280, deterministic: false, settle: 300, timeout: PAGE_LOAD_MS } );
  // the input ops' own browser (inputGlArgs), started on first use: both pages of a drag, click, touch or keyboard op open in it
  let inputBrowser = null;
  const inputPages = async ( width ) => {
    inputBrowser = inputBrowser || await chromium.launch( { channel: 'chrome', headless: true, args: [ ...inputGlArgs() ] } );
    const B = await openSim( inputBrowser, o.plain, { width: width || 1280, deterministic: false, settle: 300, timeout: PAGE_LOAD_MS } );
    const A = await openScenePage( inputBrowser, o.target, { width, timeout: PAGE_LOAD_MS } ); // the 2D page first (see drag)
    return { A, B };
  };
  const entryOf = op => truth.screens.find( s => s.index === ( op.screen ?? entry0.index ) ) || entry0;
  // screen-wide operations run on every scene screen, or only on `op.screen` when the row names one
  const entriesFor = op => ( op && op.screen !== undefined ? [ entryOf( op ) ].filter( e => scoped.includes( e ) ) : scoped );
  const readNames = ( entry, op ) => Object.fromEntries( ( op.read || Object.keys( entry.readPaths ) ).map( n => [ n, entry.readPaths[ n ] ] ) );
  const handlers = {
    async drag( op ) {
      const entry = entryOf( op );
      const { A, B } = await inputPages(); // the 2D page first: a heavy one may never get ready next to a running kit loop
      try {
        await A.page.evaluate( holdKitQuality ); // model values only: no quality step-down stalls during the input (scene-page holdKitQuality)
        for ( const pg of [ A.page, B.page ] ) { await goScreen( pg, entry.index ); await presetBoth( pg, entry, op ); }
        const n = await B.page.evaluate( probeNodes, { index: entry.index, specs: { n: entry.nodes[ op.node ] } } );
        const c = centre( n.n );
        const to = { x: c.x + ( op.dx || 0 ), y: c.y + ( op.dy || 0 ) };
        for ( const pg of [ A.page, B.page ] ) { await mouseDrag( pg, c, to, op.stepMs ?? DRAG_STEP_MS ); }
        const paths = readNames( entry, op );
        const bad = modelDiff( await A.page.evaluate( readModel, { index: entry.index, paths } ), await B.page.evaluate( readModel, { index: entry.index, paths } ) );
        const moved = JSON.stringify( await B.page.evaluate( readModel, { index: entry.index, paths } ) );
        return bad.length ? fail( bad.join( '; ' ) ) : ok( `end state equals 2D (${moved.slice( 0, 80 )})` );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async click( op ) { return handlers.drag( { ...op, dx: 0, dy: 0 } ); },
    async keyboard( op ) {
      const entry = entryOf( op );
      const { A, B } = await inputPages(); // the 2D page first: a heavy one may never get ready next to a running kit loop
      try {
        await A.page.evaluate( holdKitQuality ); // model values only (see drag)
        for ( const pg of [ A.page, B.page ] ) {
          await goScreen( pg, entry.index );
          await pg.keyboard.press( 'Tab' );
          for ( const k of op.keys || [] ) { await pg.keyboard.press( k ); }
          await pg.waitForTimeout( 400 );
        }
        const paths = readNames( entry, op );
        const bad = modelDiff( await A.page.evaluate( readModel, { index: entry.index, paths } ), await B.page.evaluate( readModel, { index: entry.index, paths } ) );
        return bad.length ? fail( bad.join( '; ' ) ) : ok( `keys ${( op.keys || [] ).join( ' ' )} give the 2D state` );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async touch( op ) {
      const entry = entryOf( op );
      if ( !op.node ) { return fail( 'touch needs a "node" to drag' ); }
      const { A, B } = await inputPages( 390 ); // the 2D page first (see drag)
      try {
        await A.page.evaluate( holdKitQuality ); // model values only (see drag)
        for ( const pg of [ A.page, B.page ] ) { await goScreen( pg, entry.index ); await presetBoth( pg, entry, op ); }
        const n = await B.page.evaluate( probeNodes, { index: entry.index, specs: { n: entry.nodes[ op.node ] } } );
        const c = centre( n.n );
        const to = { x: c.x + ( op.dx || 0 ), y: c.y + ( op.dy || 0 ) };
        for ( const pg of [ A.page, B.page ] ) { await touchDrag( pg, c, to, op.stepMs ?? DRAG_STEP_MS ); }
        const paths = readNames( entry, op );
        const bad = modelDiff( await A.page.evaluate( readModel, { index: entry.index, paths } ), await B.page.evaluate( readModel, { index: entry.index, paths } ) );
        return bad.length ? fail( bad.join( '; ' ) ) : ok( 'touch drag end state equals 2D at 390 px' );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async pinch() {
      // 「돌려 보기」 is per screen (screens[].orbit): the pinch is tried on the first screen that offers it
      const pinchEntry = truth.screens.find( e => screenOrbit( truth, e ) !== 'none' );
      if ( !pinchEntry ) { return fail( 'orbit is none on every screen: list pinch with na' ); }
      const A = await open3( 390 );
      try {
        await goScreen( A.page, pinchEntry.index );
        await A.page.evaluate( () => window.__bsshsKit.setMode( 'orbit', { persist: false } ) );
        await frames( A.page ); await A.page.waitForTimeout( 300 );
        const z0 = await A.page.evaluate( () => window.__bsshsKit.target.zoom );
        const cdp = await A.context.newCDPSession( A.page );
        const send = ( type, pts ) => cdp.send( 'Input.dispatchTouchEvent', { type, touchPoints: pts.map( ( p, i ) => ( { x: p.x, y: p.y, id: i } ) ) } );
        const cx = 195, cy = 500;
        await send( 'touchStart', [ { x: cx - 30, y: cy }, { x: cx + 30, y: cy } ] );
        for ( let i = 1; i <= 8; i++ ) { await send( 'touchMove', [ { x: cx - 30 - i * 10, y: cy }, { x: cx + 30 + i * 10, y: cy } ] ); }
        await send( 'touchEnd', [] );
        await A.page.waitForTimeout( 300 );
        const z1 = await A.page.evaluate( () => window.__bsshsKit.target.zoom );
        return z1 < z0 ? ok( `pinch out: camera zoom ${z0.toFixed( 2 )} -> ${z1.toFixed( 2 )}` ) : fail( `two-finger pinch did not zoom the camera (${z0} -> ${z1})` );
      }
      finally { await A.context.close(); }
    },
    async 'tab-order'() {
      const B = await open2(), A = await open3(); // the 2D page first: a heavy one may never get ready next to a running kit loop
      try {
        await goScreen( A.page, entry0.index ); await goScreen( B.page, entry0.index );
        const a = ( await tabStops( A.page ) ).map( s => s.label ), b = ( await tabStops( B.page ) ).map( s => s.label );
        return JSON.stringify( a ) === JSON.stringify( b ) && a.length > 0 ? ok( `${a.length} Tab stops, same order as 2D` ) : fail( `Tab order differs from 2D: 3D ${JSON.stringify( a ).slice( 0, 200 )} vs 2D ${JSON.stringify( b ).slice( 0, 200 )}` );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async 'focus-highlight'() {
      const B = await open2(), A = await open3(); // the 2D page first: a heavy one may never get ready next to a running kit loop
      try {
        await goScreen( A.page, entry0.index ); await goScreen( B.page, entry0.index );
        const a = await tabStops( A.page ), b = await tabStops( B.page );
        const bad = [];
        a.forEach( ( s, i ) => {
          const t = b[ i ];
          if ( !t || !s.bounds || !t.bounds || s.bounds.some( ( v, k ) => Math.abs( v - t.bounds[ k ] ) > 1 ) ) { bad.push( `${s.label} highlight ${JSON.stringify( s.bounds )} vs 2D ${JSON.stringify( t && t.bounds )}` ); }
        } );
        const pts = a.filter( s => s.bounds ).map( s => ( { x: ( s.bounds[ 0 ] + s.bounds[ 2 ] ) / 2, y: ( s.bounds[ 1 ] + s.bounds[ 3 ] ) / 2 } ) );
        const cov = await covering( A.page, pts );
        if ( cov.length ) { bad.push( `${cov.length} focus highlight(s) covered by the canvas or the kit toggle` ); }
        return bad.length || !a.length ? fail( bad.join( '; ' ) || 'no Tab stop with a focus highlight' ) : ok( `${a.length} highlights placed like 2D, none covered` );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async 'home-back'() {
      const B = await open2(); const A = await open3(); // the 2D page first (see drag)
      try {
        const hasHome = await A.page.evaluate( () => !!window.phet.joist.sim.homeScreen );
        if ( !hasHome ) { return ok( 'single-screen sim: no home screen' ); }
        await goScreen( B.page, -1 );
        const bg2d = await B.page.evaluate( () => getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor );
        await goScreen( A.page, entry0.index );
        const on = await A.page.evaluate( () => ( { attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor } ) );
        await goScreen( A.page, -1 );
        const home = await A.page.evaluate( () => ( { attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor, canvas: getComputedStyle( document.querySelector( '[data-bsshs-kit="canvas"]' ) ).display, ui: document.querySelector( '#bsshs-kit-ui' ).hidden } ) );
        await goScreen( A.page, entry0.index );
        const back = await A.page.evaluate( () => ( { attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor, canvas: getComputedStyle( document.querySelector( '[data-bsshs-kit="canvas"]' ) ).display } ) );
        const bad = [];
        if ( !on.attr || on.bg !== TRANSPARENT_BG ) { bad.push( `sim screen not transparent (${on.bg})` ); }
        if ( home.attr || home.bg !== bg2d || home.canvas !== 'none' || !home.ui ) { bad.push( `home screen: bg ${home.bg} (2D ${bg2d}), canvas ${home.canvas}, toggle hidden ${home.ui}` ); }
        if ( !back.attr || back.bg !== TRANSPARENT_BG || back.canvas !== 'block' ) { bad.push( `back on the sim screen: bg ${back.bg}, canvas ${back.canvas}` ); }
        return bad.length ? fail( bad.join( '; ' ) ) : ok( `home keeps ${home.bg}, sim screen transparent again after returning` );
      }
      finally { await A.context.close(); await B.context.close(); }
    },
    async screens() {
      const A = await open3();
      try {
        const list = await A.page.evaluate( listScreens );
        const bad = [];
        for ( const s of list ) {
          await goScreen( A.page, s.index );
          const st = await A.page.evaluate( () => ( { k: window.__bsshsKit.state(), attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor } ) );
          const scene = truth.screens.some( e => e.index === s.index );
          if ( scene && !( st.k.active && st.attr && st.bg === TRANSPARENT_BG ) ) { bad.push( `screen ${s.index} ${s.name}: scene not running or display opaque (${st.bg})` ); }
          if ( !scene && ( st.k.active || st.attr || st.bg === TRANSPARENT_BG ) ) { bad.push( `screen ${s.index} ${s.name}: no scene here but the display is transparent or the scene runs` ); }
        }
        return bad.length ? fail( bad.join( '; ' ) ) : ok( `${list.length} screens (incl. home) switch cleanly` );
      }
      finally { await A.context.close(); }
    },
    async 'reset-all'( op ) {
      const bad = [];
      for ( const entry of entriesFor( op ) ) {
      const A = await open3();
      try {
        const name = ( entry.controls || {} ).resetAll;
        if ( !name ) { bad.push( `screen ${entry.index}: truth.json controls.resetAll is missing` ); continue; }
        await goScreen( A.page, entry.index );
        const n = await A.page.evaluate( probeNodes, { index: entry.index, specs: { n: entry.nodes[ name ] } } );
        const c = centre( n.n );
        await A.page.mouse.click( c.x, c.y );
        await A.page.waitForTimeout( 700 );
        for ( const t of [ 'OK', '확인', '예' ] ) { const b = A.page.getByRole( 'button', { name: t } ); if ( await b.count() ) { await b.first().click().catch( () => {} ); } }
        await A.page.waitForTimeout( 500 );
        const st = await A.page.evaluate( () => ( { k: window.__bsshsKit.state(), bg: getComputedStyle( window.phet.joist.sim.display.domElement ).backgroundColor } ) );
        const r = await rowsNow( A.page, entry, 'after reset' );
        bad.push( ...( st.k.active && st.bg === TRANSPARENT_BG ? [] : [ `screen ${entry.index}: after Reset All: active ${st.k.active}, bg ${st.bg}` ] ), ...r.filter( x => !x.ok ).map( x => `screen ${entry.index} ${x.id}: ${x.detail}` ) );
      }
      finally { await A.context.close(); }
      }
      return bad.length ? fail( bad.join( '; ' ) ) : ok( `scene runs, display still transparent, rows hold after Reset All on ${entriesFor( op ).length} screen(s)` );
    },
    async pause( op ) {
      const bad = [];
      for ( const entry of entriesFor( op ) ) {
      const A = await open3();
      try {
        await goScreen( A.page, entry.index );
        const paused = await A.page.evaluate( pauseClock );
        if ( !paused ) { bad.push( `screen ${entry.index}: the sim has no clock to pause (activeProperty)` ); continue; }
        const f0 = ( await kitState( A.page ) ) && await A.page.evaluate( () => window.__bsshsKit.frames );
        await A.page.waitForTimeout( 400 );
        const f1 = await A.page.evaluate( () => window.__bsshsKit.frames );
        const r = await rowsNow( A.page, entry, 'paused' );
        bad.push( ...( f1 > f0 ? [] : [ `screen ${entry.index}: the scene stopped drawing while the sim clock is paused` ] ), ...r.filter( x => !x.ok ).map( x => `screen ${entry.index} ${x.id}: ${x.detail}` ) );
      }
      finally { await A.context.close(); }
      }
      return bad.length ? fail( bad.join( '; ' ) ) : ok( `scene keeps drawing and rows hold while paused on ${entriesFor( op ).length} screen(s)` );
    },
    async zoom( op ) {
      const bad = [];
      const withZoom = entriesFor( op ).filter( e => ( e.controls || {} ).zoomIn || ( op.node && e.nodes[ op.node ] ) );
      if ( !withZoom.length ) { return fail( 'zoom needs controls.zoomIn (or "node") in truth.json' ); }
      for ( const entry of withZoom ) {
      const A = await open3();
      try {
        const name = ( entry.controls || {} ).zoomIn || op.node;
        await goScreen( A.page, entry.index );
        const n = await A.page.evaluate( probeNodes, { index: entry.index, specs: { n: entry.nodes[ name ] } } );
        const c = centre( n.n );
        for ( let i = 0; i < ( op.times || 2 ); i++ ) { await A.page.mouse.click( c.x, c.y ); await A.page.waitForTimeout( 500 ); }
        const r = await rowsNow( A.page, entry, 'zoomed' );
        bad.push( ...r.filter( x => !x.ok ).map( x => `screen ${entry.index} ${x.id}: ${x.detail}` ) );
      }
      finally { await A.context.close(); }
      }
      return bad.length ? fail( bad.join( '; ' ) ) : ok( `rows hold after zooming on ${withZoom.length} screen(s)` );
    },
    async resize( op ) {
      const bad = [];
      for ( const entry of entriesFor( op ) ) {
      const A = await open3();
      try {
        await goScreen( A.page, entry.index );
        for ( const [ w, h ] of [ [ 900, 600 ], [ 600, 800 ], [ 1280, 800 ] ] ) {
          await A.page.setViewportSize( { width: w, height: h } );
          await A.page.waitForTimeout( 700 ); await frames( A.page );
          const m = await A.page.evaluate( () => { const d = window.phet.joist.sim.display.domElement.getBoundingClientRect(); const c = document.querySelector( '[data-bsshs-kit="canvas"]' ).getBoundingClientRect(); return { d: [ d.width, d.height ], c: [ c.width, c.height ] }; } );
          if ( Math.abs( m.d[ 0 ] - m.c[ 0 ] ) > 1 || Math.abs( m.d[ 1 ] - m.c[ 1 ] ) > 1 ) { bad.push( `screen ${entry.index} ${w}x${h}: canvas ${m.c} vs display ${m.d}` ); }
          const r = await rowsNow( A.page, entry, `${w}x${h}` );
          for ( const x of r.filter( y => !y.ok ) ) { bad.push( `screen ${entry.index} ${w}x${h} ${x.id}: ${x.detail}` ); }
        }
      }
      finally { await A.context.close(); }
      }
      return bad.length ? fail( bad.join( '; ' ) ) : ok( `canvas follows the display and rows hold at 3 window sizes on ${entriesFor( op ).length} screen(s)` );
    },
    async 'view-switch'() {
      const A = await open3();
      try {
        await goScreen( A.page, entry0.index );
        const bad = [];
        const click = async label => { const b = A.page.locator( '#bsshs-kit-ui .seg button', { hasText: label } ); if ( !( await b.count() ) ) { return false; } await b.first().click(); await A.page.waitForTimeout( 400 ); return true; };
        const info = () => A.page.evaluate( () => ( { mode: window.__bsshsKit.mode, hidden: window.__bsshsKit.hidden(), attr: window.phet.joist.sim.display.domElement.hasAttribute( 'data-bsshs3d' ),
          caption: !document.querySelector( '#bsshs-kit-ui .caption' ).hidden, stored: localStorage.getItem( `bsshs:3d-view:${window.__bsshsKit.simId}` ) } ) );
        // the orbit mode of the screen being tried (screens[].orbit, else the top-level orbit): without it no 돌려 보기 button is SHOWN
        const orbitHere = screenOrbit( truth, entry0 ) !== 'none';
        const orbitShown = await A.page.locator( '#bsshs-kit-ui .seg button[data-m="orbit"]' ).isVisible().catch( () => false );
        if ( orbitShown !== orbitHere ) { bad.push( `orbit is ${screenOrbit( truth, entry0 )} on screen ${entry0.index} but the 돌려 보기 button is ${orbitShown ? 'shown' : 'not shown'}` ); }
        if ( !orbitHere ) { if ( await A.page.evaluate( () => { window.__bsshsKit.setMode( 'orbit', { persist: false } ); return window.__bsshsKit.mode; } ) === 'orbit' ) { bad.push( 'orbit is none here but the kit enters 돌려 보기' ); } }
        else {
          await click( '돌려 보기' ); let s = await info();
          if ( s.mode !== 'orbit' || s.stored !== 'orbit' ) { bad.push( `돌려 보기 -> mode ${s.mode}, stored ${s.stored}` ); }
          if ( s.caption !== !truth.genuine3d ) { bad.push( `caption ${CAPTION_TEXT} shown=${s.caption}, expected ${!truth.genuine3d}` ); }
          const capText = await A.page.evaluate( () => document.querySelector( '#bsshs-kit-ui .caption' ).textContent );
          if ( capText !== CAPTION_TEXT ) { bad.push( 'caption text differs' ); }
        }
        await click( '2D' ); let s = await info();
        if ( s.mode !== 'flat' || s.hidden !== 0 || s.attr || s.stored !== 'flat' ) { bad.push( `2D -> mode ${s.mode}, hidden ${s.hidden}, transparent ${s.attr}` ); }
        await A.page.reload( { waitUntil: 'load', timeout: PAGE_LOAD_MS } );
        await A.page.waitForFunction( () => window.__bsshsKit && window.__bsshsKit.ready, null, { timeout: PAGE_LOAD_MS } );
        await goScreen( A.page, entry0.index );
        s = await info();
        if ( s.mode !== 'flat' ) { bad.push( `the 2D choice was not remembered after a reload (mode ${s.mode})` ); }
        await click( '고정' ); s = await info();
        if ( s.mode !== 'fixed' || !s.attr || s.hidden === 0 ) { bad.push( `고정 -> mode ${s.mode}, hidden ${s.hidden}, transparent ${s.attr}` ); }
        return bad.length ? fail( bad.join( '; ' ) ) : ok( '고정/돌려 보기/2D switch, caption, memory across reload' );
      }
      finally { await A.context.close(); }
    },
    async hitbox( op ) {
      const step = op.step || HITBOX_DEFAULTS.step, tolPx = op.tolPx || HITBOX_DEFAULTS.tolPx, maxShare = op.maxShare || HITBOX_DEFAULTS.maxShare;
      // a rotating view grabs nothing unless the screen's orbit (screens[].orbit, else truth.orbit) is interactive
      const viewsFor = entry => ( op.views || [ { mode: 'fixed' }, { mode: 'orbit' } ] ).filter( v => v.mode === 'fixed' || screenOrbit( truth, entry ) === 'interactive' );
      const poses = op.poses || [ { name: 'start' } ];
      const bad = [], seen = [];
      let worst = { share: 0, where: '' }, probes = 0, objects = 0;
      // every scene screen (or op.screen); a pose with `screen` is tried only there
      for ( const entry of entriesFor( op ) ) for ( const pose of poses.filter( p => p.screen === undefined || p.screen === entry.index ) ) {
        const A = await open3();
        try {
          await goScreen( A.page, entry.index );
          // the pose first: an `add` pose creates the objects (pool instances) whose grab areas are tried (reset, add, call, set, viewSet)
          if ( await applyWrites( A.page, entry.index, pose ) ) { await A.page.waitForTimeout( 500 ); await frames( A.page ); }
          const drag = await A.page.evaluate( () => window.__bsshsKit.draggables() );
          if ( !drag.length ) { continue; }
          objects += drag.length;
          // a pool instance's 2D node is found by THIS check's own pairing (probePools: parent lists, depth, matchMap, matchField, matchNear)
          const poolIds = [ ...new Set( drag.filter( d => d.pool ).map( d => d.pool ) ) ];
          const found = poolIds.length ? ( await A.page.evaluate( probePools, { index: entry.index, pools: poolIds.map( id => poolArg( entry, ( entry.pools || [] ).find( x => x.id === id ) ) ) } ) ).pools : {};
          // grabMargin: a truth object row (same id, or the pool row of an instance) may declare PhET's intentional grab margin
          const marginOf = d => { const row = ( entry.objects || [] ).find( r => r.grabMargin !== undefined && ( d.pool ? r.pool === d.pool : r.id === d.id ) ); return row ? row.grabMargin : undefined; };
          const objs = drag.map( d => ( d.pool ? { id: d.id, paths: [ ( ( found[ d.pool ] || [] )[ d.index ] || {} ).path ].filter( Boolean ) } : { id: d.id, paths: ( d.nodeIds || [ d.nodeId ] ).map( n => entry.nodes[ n ].path ) } ) )
            .map( ( o, q ) => { const gm = marginOf( drag[ q ] ); return gm === undefined ? o : { ...o, grabMargin: gm, ...( gm === 'phet-dilation' ? { phetMargin: true } : {} ) }; } )
            // grabArea { kind: "phet-bounds", node }: that PhET child's whole box is grabbable by design (judged as seen where grabbed)
            .map( ( o, q ) => { const d = drag[ q ], row = ( entry.objects || [] ).find( r => r.grabArea && ( d.pool ? r.pool === d.pool : r.id === d.id ) ); return row ? { ...o, boxPaths: [ entry.nodes[ row.grabArea.node ].path ], boxNode: row.grabArea.node } : o; } );
          const views = viewsFor( entry );
          for ( const v of views ) {
            await A.page.evaluate( ( { v } ) => {
              const k = window.__bsshsKit; k.setMode( v.mode, { persist: false } );
              if ( v.mode === 'orbit' ) { for ( const key of [ 'yaw', 'pitch', 'zoom' ] ) { if ( v[ key ] !== undefined ) { k.target[ key ] = v[ key ]; k.cur[ key ] = v[ key ]; } } }
            }, { v } );
            await A.page.waitForTimeout( 1300 ); await frames( A.page );
            const r = await A.page.evaluate( probeHitboxes, { index: entry.index, step, objects: objs, mode: v.mode } );
            probes++;
            for ( const od of objs ) {
              const m = r.objects[ od.id ];
              const marginPx = od.grabMargin === undefined ? 0 : od.grabMargin === 'phet-dilation' ? ( m.phetMarginPx || 0 ) : od.grabMargin;
              // seenRaw: the silhouette before the cover pass (the declared grab margin is measured from it); seeded: a sub-cell body whose
              // anchor cell was taken as seen (named in the output so that a loosening never goes unnoticed)
              const c = compareMasks( { seen: maskOf( m.seen ), grab: maskOf( m.grab ), grabTouch: v.mode === 'fixed' ? maskOf( m.grabTouch ) : undefined, seenTouch: m.seenTouch ? maskOf( m.seenTouch ) : undefined, seenRaw: m.seenRaw ? maskOf( m.seenRaw ) : undefined, cols: r.cols, rows: r.rows, cell: r.cw, tolPx, grabMarginPx: marginPx } );
              const verd = verdict( c, { maxShare, minCells: HITBOX_DEFAULTS.minCells } );
              const where = `screen ${entry.index} ${od.id} ${v.mode}${v.yaw !== undefined ? `(${v.yaw},${v.pitch},${v.zoom})` : ''} @${pose.name}${marginPx ? ` [PhET grab margin ${marginPx.toFixed( 1 )} px]` : ''}${m.seeded ? ' [sub-cell body: anchor cell seeded]' : ''}${m.ownArt ? ` [own 2D art on top: ${m.ownArt} cells seen]` : ''}${m.phetBox ? ` [PhET grab box ${od.boxNode}: ${m.phetBox} cells seen]` : ''}`;
              seen.push( { where, ...c, ok: verd.ok, ...( m.seeded ? { seeded: true } : {} ), ...( od.grabMargin !== undefined ? { grabMargin: od.grabMargin, grabMarginPx: marginPx } : {} ) } );
              if ( !verd.skipped && c.share > worst.share ) { worst = { share: c.share, where }; }
              if ( !verd.ok ) { bad.push( `${where}: ${verd.why}` ); }
            }
          }
        }
        finally { await A.context.close(); }
      }
      if ( !probes ) { return ok( 'no grabbable scene object on any scene screen' ); }
      const sum = `${objects} object-pose(s), ${probes} probes (pose x view), tolerance ${tolPx} px, limit ${( maxShare * 100 ).toFixed( 1 )}%, worst ${( worst.share * 100 ).toFixed( 2 )}% (${worst.where || 'none'})`;
      return { ...( bad.length ? fail( `${bad.slice( 0, 6 ).join( '; ' )} | ${sum}` ) : ok( sum ) ), rows: seen };
    },
    async 'no-cover'( op ) {
      const bad = [], popupNote = [], pickNotes = []; // pickNotes (round 14): what the open 「보기」 choices cover, reported, not failed
      const infoNotes = []; // round 15: what the opened 「설명」 block covers of the 3D scene, reported, not failed
      // objects: the kit's boxes against the scene's registered 3D objects too (`--objects`, or the row's `objects: true`)
      const objects = !!( o.objects || op.objects );
      const modesOf = entry => [ 'fixed', ...( screenOrbit( truth, entry ) === 'none' ? [] : [ 'orbit' ] ) ];
      // `states` (round 11): truth `states` names. PhET content a state shows (an energy legend, a readout that grows a row, a body moved
      // along its path) was never measured from the start state. After the start and the poses, each named state that applies to the
      // screen (a state with `screen` belongs to that screen only) is driven as V13 drives it (applyState: reset when it adds or says
      // `reset: true`, add, call, set, viewSet, click, a drawer `case`), in the listed order on the same page, and every size and view is
      // measured again ("@state <name>")
      const named = ( op.states || [] ).map( n => ( truth.states || [] ).find( st => st.name === n ) || n );
      const unknown = named.filter( st => typeof st === 'string' );
      if ( unknown.length ) { return fail( `states ${unknown.map( n => JSON.stringify( n ) ).join( ', ' )} not in truth.json "states"` ); }
      const casesFile = path.join( REPO_ROOT, 'adapters', id, 'cases.json' );
      const cases = named.some( st => st.case ) && existsSync( casesFile ) ? JSON.parse( readFileSync( casesFile, 'utf8' ) ) : [];
      let covers = 0, infoPasses = 0, statePasses = 0, orderPasses = 0;
      // round 12: truth object rows with `coverOk: true` (a background a kit box may lie on: projectile-data-lab's field with its apron and
      // wall) are left out of the 3D-object findings; named in the pass line so that the opt-out is never silent
      const kitNotes = new Set();
      const coverOkOf = entry => ( entry.objects || [] ).filter( r => r.coverOk === true ).map( r => r.pool || r.id );
      const coverOkNote = objects ? [ ...new Set( scoped.flatMap( e => coverOkOf( e ).map( id => `screen ${e.index} ${id}` ) ) ) ] : [];
      // round 15: truth object rows with `minCover` (css px²): that object counts as covered from this area (a 3-5 px planet), named in the pass line
      const minCoverOf = entry => Object.fromEntries( ( entry.objects || [] ).filter( r => typeof r.minCover === 'number' ).map( r => [ r.pool || r.id, r.minCover ] ) );
      const minCoverNote = objects ? [ ...new Set( scoped.flatMap( e => Object.entries( minCoverOf( e ) ).map( ( [ id, m ] ) => `screen ${e.index} ${id} from ${m} px²` ) ) ) ] : [];
      const measured = new Set(); // the scene screens measured (all of them, or the one of --screen)
      // the start state, then each pose of this screen in order (cumulative on the same page: a pose with `reset: true` starts over);
      // a pose drives the model / view (set, add, call, viewSet) or clicks a truth node (`click`, e.g. a 「추가 데이터」 checkbox)
      const coverPass = async ( page, entry, sizes, fitAll = false ) => {
        measured.add( entry.index );
        const poses = [ { name: 'start' }, ...( op.poses || [] ).filter( p => p.screen === undefined || p.screen === entry.index ),
          ...named.filter( st => st.screen === undefined || st.screen === entry.index ).map( st => ( { ...st, name: `state ${st.name}`, isState: true } ) ) ];
        // a size with `drawer` (round 11): the 수업 서랍 open beside the sim, whose display shrinks (opened through the drawer's own API)
        const enter = async size => {
          if ( size.width ) { await page.setViewportSize( { width: size.width, height: size.height } ); await page.waitForTimeout( 400 ); await frames( page ); }
          if ( size.drawer ) { await page.evaluate( () => window.bsshsDrawer.open() ); await page.waitForTimeout( 800 ); await frames( page ); }
        };
        const leave = async size => { if ( size.drawer ) { await page.evaluate( () => window.bsshsDrawer.close() ); await page.waitForTimeout( 800 ); await frames( page ); } };
        const setMode = async mode => { await page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), mode ); await page.waitForTimeout( 500 ); await frames( page ); };
        // the order check (round 11: bsshs-semiconductor's 740x360 place was reported 12-14 px up-left after a 390 portrait size): in the start
        // state each size is visited again in the REVERSE order and the kit's boxes must land where they did the first time (within
        // ORDER_TOL_PX); a difference means a size's result depends on the size before it, and each size's lines are in doubt
        const first = new Map();
        for ( const pose of poses ) {
          if ( pose.name !== 'start' ) { await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) ); await applyState( page, entry.index, pose, { nodes: entry.nodes, cases } ); }
          if ( pose.isState ) { statePasses++; }
          let before = 'the page as opened';
          for ( const size of sizes ) {
            await enter( size );
            const fit = size.fit ?? fitAll;
            for ( const mode of modesOf( entry ) ) {
              await setMode( mode );
              if ( pose.name === 'start' && sizes.length > 1 ) { first.set( `${size.label} ${mode}`, { before, boxes: await page.evaluate( uiBoxes ) } ); }
              covers++;
              const coverArg = { minPx: op.minPx || COVER_MIN_PX, maxShare: COVER_MAX_CONTROL_SHARE };
              const objArg = { ...OBJECT_COVER, coverOk: coverOkOf( entry ), minCover: minCoverOf( entry ) };
              // the folded block's findings; the open pass below reports only what unfolding adds (the toggle's own lines are not repeated)
              const folded = [ ...( fit ? await page.evaluate( uiExtrasFit ) : [] ), ...await page.evaluate( uiCovers, coverArg ), ...( objects ? await page.evaluate( uiOverObjects, objArg ) : [] ) ];
              for ( const f of folded ) { bad.push( `screen ${entry.index} ${mode} ${size.label} @${pose.name}: ${f}` ); }
              // a compact place: the block the student opens with 「설명」 (caption and labels unfolded) is measured like the folded one (round
              // 10: inside the display and off the navigation bar, over no PhET control, text or drawer button; with objects, over no 3D object)
              if ( await page.evaluate( uiInfoOpen, true ) ) {
                await page.waitForTimeout( 150 ); await frames( page );
                infoPasses++;
                const seen = new Set( folded );
                // round 15: the opened block is the student's own (a press opens it, a press folds it): what it covers of the 3D SCENE
                // (registered objects and pool instances, uiOverObjects) is a NOTE (`notes`), like the open 「보기」 choices (coulombs-law
                // screen 1 at 740/667/568: no object-free spot for the opened label). Its kit layout (uiExtrasFit) and what it covers of
                // PhET controls, PhET text and the drawer button (uiCovers) stay failures; the folded block stays strict for all of them
                const openedNow = async () => ( { strict: [ ...( fit ? await page.evaluate( uiExtrasFit ) : [] ), ...await page.evaluate( uiCovers, coverArg ) ], scene: objects ? await page.evaluate( uiOverObjects, objArg ) : [] } );
                const report = ( o, where ) => {
                  for ( const f of o.strict.filter( x => !seen.has( x ) ) ) { bad.push( `${where}: ${f}` ); }
                  for ( const f of o.scene.filter( x => !seen.has( x ) ) ) { infoNotes.push( `${where}: ${f}` ); }
                };
                const opened = await openedNow();
                report( opened, `screen ${entry.index} ${mode} ${size.label} @${pose.name} (설명 open)` );
                // round 13: paged labels (`concepts.page`): each further label is measured where it opens (the student presses through them)
                for ( const s0 of [ ...opened.strict, ...opened.scene ] ) { seen.add( s0 ); }
                for ( let guard = 0; guard < 16; guard++ ) {
                  const pg = await page.evaluate( uiConceptNext );
                  if ( !pg || pg.k === 1 ) { break; }
                  await page.waitForTimeout( 150 ); await frames( page );
                  report( await openedNow(), `screen ${entry.index} ${mode} ${size.label} @${pose.name} (설명 open, 개념도 ${pg.k}/${pg.n})` );
                  infoPasses++;
                }
                await page.evaluate( uiInfoOpen, false ); await frames( page );
              }
              // round 13: a collapsed toggle (`collapse`): its open choices are measured like the open 「설명」 block (what opening adds).
              // Round 14: they open right beside the button and close on a choice, a tap outside or Escape (a dropdown menu), so what they
              // cover (PhET controls, texts, 3D objects) is a NOTE of the report (`notes`), not a failure; the kit layout of the open block
              // (uiExtrasFit: inside the display, off the bar, over no other kit box) still fails
              if ( await page.evaluate( uiPickOpen, true ) ) {
                await page.waitForTimeout( 150 ); await frames( page );
                infoPasses++;
                const seen = new Set( folded ), where = `screen ${entry.index} ${mode} ${size.label} @${pose.name} (보기 open)`;
                for ( const f of ( fit ? await page.evaluate( uiExtrasFit ) : [] ).filter( x => !seen.has( x ) ) ) { bad.push( `${where}: ${f}` ); }
                const covered = [ ...await page.evaluate( uiCovers, coverArg ), ...( objects ? await page.evaluate( uiOverObjects, objArg ) : [] ) ];
                for ( const f of covered.filter( x => !seen.has( x ) ) ) { pickNotes.push( `${where}: ${f}` ); }
                await page.evaluate( uiPickOpen, false ); await frames( page );
              }
            }
            await leave( size );
            before = size.label;
          }
          if ( pose.name === 'start' && sizes.length > 1 ) {
            for ( const size of [ ...sizes ].reverse() ) {
              await enter( size );
              for ( const mode of modesOf( entry ) ) {
                await setMode( mode );
                const was = first.get( `${size.label} ${mode}` ), diff = was && boxesDiff( was.boxes, await page.evaluate( uiBoxes ) );
                orderPasses++;
                if ( diff ) { bad.push( `screen ${entry.index} ${mode} ${size.label} @start: the kit's boxes depend on the size visited before (after ${was.before} vs after ${before}): ${diff}` ); }
              }
              await leave( size );
              before = size.label;
            }
          }
        }
        await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) );
        // round 12: what the kit noted about the truth while placing its boxes (a toggle `anchor { nav }` naming a navigation-bar part this
        // joist does not have: the corner place was used, silently before)
        for ( const n of await page.evaluate( () => ( window.__bsshsKit.notes || [] ).slice() ) ) { kitNotes.add( n ); }
      };
      const A = await open3();
      const wide = o.wide || 'all';
      const hasDrawer = await A.page.evaluate( () => !!( window.bsshsDrawer && typeof window.bsshsDrawer.open === 'function' && document.getElementById( 'bsshs-drawer-host' ) ) );
      try {
        for ( const entry of scoped ) {
          await goScreen( A.page, entry.index );
          const ids = Object.values( entry.controls || {} );
          const specs = Object.fromEntries( [ ...new Set( ids ) ].map( n => [ n, entry.nodes[ n ] ] ) );
          for ( const mode of [ 'fixed', ...( screenOrbit( truth, entry ) === 'none' ? [] : [ 'orbit' ] ) ] ) {
            await A.page.evaluate( m => window.__bsshsKit.setMode( m, { persist: false } ), mode );
            await A.page.waitForTimeout( 500 ); await frames( A.page );
            const nodes = await A.page.evaluate( probeNodes, { index: entry.index, specs } );
            const pts = Object.entries( nodes ).filter( ( [ , b ] ) => b ).map( ( [ k, b ] ) => ( { k, ...centre( b ) } ) );
            const stops = ( await tabStops( A.page ) ).filter( s => s.bounds ).map( s => ( { k: s.label, x: ( s.bounds[ 0 ] + s.bounds[ 2 ] ) / 2, y: ( s.bounds[ 1 ] + s.bounds[ 3 ] ) / 2 } ) );
            const cov = await covering( A.page, [ ...pts, ...stops ] );
            const picked = await A.page.evaluate( p => p.map( q => { const d = window.phet.joist.sim.display; const V = d.rootNode.translation.constructor; const r = d.domElement.getBoundingClientRect(); const at = new V( q.x - r.left, q.y - r.top ); return !!( d.rootNode.hitTest ? d.rootNode.hitTest( at, true, false ) : d.rootNode._picker.hitTest( at, true, false ) ); } ), pts ); // 2016 scenery: picker only
            for ( const c of cov ) { bad.push( `${mode}: control at ${Math.round( c.x )},${Math.round( c.y )} (${c.k}) is covered` ); }
            pts.forEach( ( p, i ) => { if ( !picked[ i ] ) { bad.push( `${mode}: nothing of the sim is picked at the centre of ${p.k}` ); } } );
            for ( const f of await A.page.evaluate( uiExtrasFit ) ) { bad.push( `screen ${entry.index} ${mode} 1280: ${f}` ); }
          }
          // the kit's toggle, back button, caption and concept labels against the sim's controls and texts, at the start and in every pose
          // round 11: and (`--wide all`, the default) the other wide displays and 1280x800 with the 수업 서랍 open (a page with the drawer)
          await coverPass( A.page, entry, wideSizes( wide, hasDrawer ) );
          if ( wide === 'all' ) { await A.page.setViewportSize( { width: 1280, height: 800 } ); await A.page.waitForTimeout( 400 ); await frames( A.page ); }
          await A.page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) );
          // a PhET popup (the PhET menu) is drawn over everything: the kit's toggle must not sit on it and take a menu item's press
          const btn = await A.page.evaluate( phetMenuButton );
          if ( btn ) {
            await A.page.mouse.click( btn.x, btn.y ); await A.page.waitForTimeout( 600 ); await frames( A.page );
            const open = await A.page.evaluate( popupState );
            if ( open.popups && open.overlap ) { bad.push( `screen ${entry.index}: the kit toggle overlaps the open PhET menu` ); }
            if ( open.popups && !open.kitPopup ) { bad.push( `screen ${entry.index}: the kit did not notice the open PhET menu` ); }
            await A.page.keyboard.press( 'Escape' ); await A.page.waitForTimeout( 400 ); await frames( A.page );
            if ( ( await A.page.evaluate( popupState ) ).popups ) { await A.page.mouse.click( btn.x - 300, btn.y - 300 ); await A.page.waitForTimeout( 400 ); await frames( A.page ); } // older joist: the barrier closes it
            const shut = await A.page.evaluate( popupState );
            if ( open.popups && !shut.popups && !shut.shown ) { bad.push( `screen ${entry.index}: the kit toggle did not come back after the PhET menu closed` ); }
            popupNote.push( `screen ${entry.index} menu ${open.popups ? `open (toggle ${open.shown ? 'shown' : 'hidden'})` : 'not opened'}` );
          }
        }
      }
      finally { await A.context.close(); }
      // phones, held upright (390 wide) and sideways (844x390, 740x360): the caption, back button and concept labels still stay inside the
      // display and off the navigation bar, and none of the kit's boxes covers a control or a text of the sim or the drawer's button
      // one phone page (touch, DPR 3 at every size), resized between the sizes inside each pose (a page per size doubled the time on heavy sims)
      const sizes = phoneSizes( op, o.phones || 'all' );
      const P = await openScenePage( browser, o.target, { width: sizes[ 0 ].width, height: sizes[ 0 ].height, mobile: true, timeout: PAGE_LOAD_MS } );
      let phone = null; // what the phone page is (reported: a phone held sideways is a touch phone too, not a short desktop window)
      try {
        phone = { sizes: sizes.map( z => z.label ), ...await P.page.evaluate( () => ( { dpr: window.devicePixelRatio, touch: navigator.maxTouchPoints > 0 } ) ) };
        for ( const entry of scoped ) {
          await goScreen( P.page, entry.index );
          await coverPass( P.page, entry, sizes, true );
        }
      }
      finally { await P.context.close(); }
      for ( const n of kitNotes ) { bad.push( `kit: ${n}` ); }
      return { ...( bad.length ? fail( bad.join( '; ' ) ) : ok( `no control centre or focus highlight covered, every centre picks a sim node, kit captions inside the display at 1280 and ${sizes.map( z => z.label ).join( ' / ' )}, the kit's boxes over no sim control or text${objects ? ` or registered 3D object${coverOkNote.length ? ` (may cover: ${coverOkNote.join( ', ' )})` : ''}${minCoverNote.length ? ` (small objects counted: ${minCoverNote.join( ', ' )})` : ''}` : ''} (${infoPasses} with 「설명」 open${infoNotes.length ? `, ${infoNotes.length} cover note(s) of the opened 「설명」 block` : ''}${pickNotes.length ? `, ${pickNotes.length} cover note(s) of the open 「보기」 choices` : ''}) (${covers} screen x pose x mode x size passes, ${orderPasses} order re-checks${named.length ? `, ${statePasses} screen x state passes in ${named.length} named state(s)` : ''}), ${popupNote.join( ', ' ) || 'no PhET menu button found'}` ) ), phone, wide: wideSizes( wide, hasDrawer ).map( z => z.label ), screens: [ ...measured ].sort( ( a, b ) => a - b ), ...( infoNotes.length || pickNotes.length ? { notes: [ ...infoNotes, ...pickNotes ] } : {} ) };
    }
  };
  const results = [];
  try {
    const table = truth.operations.some( x => x.op === 'hitbox' ) ? truth.operations : [ ...truth.operations, { op: 'hitbox' } ]; // runs for every scene with a grabbable object
    for ( const op of table ) {
      if ( o.only && !o.only.includes( op.op ) ) { continue; }
      if ( scoped !== truth.screens && op.screen !== undefined && op.screen !== o.screen ) { continue; } // --screen: a row pinned to another screen
      if ( op.na ) { results.push( { op: op.op, ok: true, na: op.na, detail: `not applicable: ${op.na}` } ); continue; }
      const t0 = Date.now();
      let r;
      try { r = await handlers[ op.op ]( op ); }
      catch ( e ) { r = fail( `threw: ${String( e.message || e ).split( '\n' )[ 0 ].slice( 0, 200 )}` ); if ( process.env.BSSHS_OPS_STACK ) { process.stderr.write( `${e.stack}\n` ); } }
      results.push( { op: op.op, ...r, ms: Date.now() - t0 } );
      process.stderr.write( `  [V15] ${op.op}: ${r.ok ? 'ok' : 'FAIL'} (${Date.now() - t0} ms) ${String( r.detail || '' ).slice( 0, 160 )}\n` );
    }
  }
  finally { await browser.close(); if ( inputBrowser ) { await inputBrowser.close(); } }
  const present = new Set( truth.operations.map( x => x.op ) );
  const problems = REQUIRED_OPS.filter( k => !present.has( k ) ).map( k => `operation "${k}" is not in truth.json (list it with na: "<reason>")` );
  const failed = results.filter( r => !r.ok );
  const done = results.filter( r => !r.na ).length;
  return { tool: 'check-scene-ops', schemaVersion: SCHEMA_VERSION, target: o.target, plain: o.plain, id, ...( scoped !== truth.screens ? { screen: o.screen } : {} ), operations: results, performed: done, na: results.length - done, failed: failed.length, problems, ok: failed.length === 0 && problems.length === 0 && results.length > 0 };
}

export { OTHER_OPS };

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parseOpsArgs( argv ); } catch ( e ) { console.error( e.message ); return 2; }
  let r;
  try { r = await checkSceneOps( o ); }
  catch ( e ) { console.log( JSON.stringify( { tool: 'check-scene-ops', schemaVersion: SCHEMA_VERSION, target: o.target, ok: false, fatal: String( e.message || e ) } ) ); return 2; }
  if ( !o.quiet ) { console.log( `${r.ok ? '통과' : '실패'}  V15 ${r.id}  조작 ${r.performed}개 실행, 해당 없음 ${r.na}개, 실패 ${r.failed}개, 문제 ${r.problems.length}건` ); }
  console.log( JSON.stringify( r ) );
  return r.ok ? 0 : 1;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
