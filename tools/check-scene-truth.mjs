#!/usr/bin/env node
// V13: does the 3D scene show what the PhET 2D nodes show? (docs/verify.md)
//
// Usage: node tools/check-scene-truth.mjs <published sim.html> [--id <sim id>] [--cases <cases.json>] [--quiet]
// Opens the PUBLISHED file, and for every screen of truth.json and every state (a baseline plus `states`: model
// Property assignments or drawer cases) compares what the SCENE reports (kit.report(): each registered object's
// client-pixel position, visibility, value) with the PHET 2D NODE it replaces: the node's own global bounds, opacity,
// size, read by this tool's own child-index walk after the kit switched back to 2D (so hidden nodes are drawn again).
// No expected value is computed from the scene's mapping formula. Pool rows (objects the sim creates while it runs, truth
// screens[].pools) compare every instance with the 2D node of ITS model element, which this tool finds itself (the child of the
// pool's parent that holds the element); `prop: "points"` rows compare sets of places without order. A state with `add` creates
// model elements (a test write) after the screen model's reset(), so states stay independent. List rows (`list`: canvas-painted particles)
// compare the scene's points with the MODEL list mapped to the display by the row's own transform, read in the same moment. Also fails when
//   - a scene object moves with the model but is not registered, or is registered without a truth row;
//   - a row compares nothing (no states, no samples);
//   - a monotone/proportional row has fewer than three varying states.
// Exit 0 = every row holds, 1 = a row fails, 2 = usage/browser error. Last stdout line: one JSON report.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './lib/cli.mjs';
import { unregisteredMovers, comparePointSets } from './lib/scene-core.mjs';
import { pauseClock } from './compare-layout.mjs';
import { GL_ARGS, readScene, openScenePage, goScreen, applyState, probeEntry, summariseRows, compareAnyRowAt, sceneReport, frames } from './lib/scene-page.mjs';
import { REPO_ROOT } from './lib/paths.mjs';

export const SCHEMA_VERSION = 1;

/** @param {string[]} argv */
export function parseTruthArgs( argv ) {
  const o = { target: null, id: null, cases: null, quiet: false };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--id' ) ) { o.id = val(); }
    else if ( a.startsWith( '--cases' ) ) { o.cases = path.resolve( val() ); }
    else if ( a === '--quiet' ) { o.quiet = true; }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.target ) { o.target = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.target ) { throw new Error( 'usage: check-scene-truth.mjs <published sim.html> [--id id] [--cases cases.json]' ); }
  return o;
}

/**
 * @param {ReturnType<typeof parseTruthArgs>} o
 * @returns {Promise<object>} report
 */
/** V13 (round 12): how many times a state's read is taken again while a registered object's visibility changed during it. */
export const VISIBILITY_SETTLE_TRIES = 4;
/**
 * The registered objects (and pool instances) shown in one kit report and not in the other, or in only one of them (ids, empty when none).
 * @param {Record<string, any>} a @param {Record<string, any>} b @returns {string[]}
 */
export function visibilityChanged( a, b ) {
  if ( !a || !b ) { return []; }
  const vis = r => Object.fromEntries( Object.entries( r ).flatMap( ( [ id, v ] ) => ( v && v.pool ? ( v.instances || [] ).map( i => [ i.id, !!i.visible ] ) : [ [ id, !!( v && v.visible ) ] ] ) ) );
  const x = vis( a ), y = vis( b );
  return [ ...new Set( [ ...Object.keys( x ), ...Object.keys( y ) ] ) ].filter( k => x[ k ] !== y[ k ] );
}

/**
 * The position rows (`prop` position or points, and pool rows) whose scene object moved by more than the row's `tol` between two kit
 * reports (ids, empty when none): the sim was still moving while the 2D side was read (wave-on-a-string's string after the wrench, on
 * SwiftShader where the read takes long enough for the wave to travel up to 164 px, 2026-11-12).
 * @param {Record<string, any>} a @param {Record<string, any>} b @param {any[]} rows - truth screen objects @returns {string[]}
 */
export function positionChanged( a, b, rows ) {
  if ( !a || !b ) { return []; }
  const far = ( p, q, tol ) => !!p && !!q && Number.isFinite( p.x ) && Number.isFinite( q.x ) && Math.hypot( p.x - q.x, p.y - q.y ) > tol;
  const out = [];
  for ( const row of rows || [] ) {
    const prop = row.prop || 'position', tol = Number.isFinite( row.tol ) ? row.tol : 0;
    if ( row.pool ) {
      const x = a[ row.pool ], y = b[ row.pool ];
      const at = new Map( ( ( y && y.instances ) || [] ).map( i => [ i.id, i ] ) );
      if ( ( ( x && x.instances ) || [] ).some( i => far( i, at.get( i.id ), tol ) ) ) { out.push( row.id ); }
      continue;
    }
    const x = a[ row.id ], y = b[ row.id ];
    if ( !x || !y ) { continue; }
    if ( prop === 'points' && Array.isArray( x.points ) && Array.isArray( y.points ) ) { if ( !comparePointSets( x.points, y.points, tol ).ok ) { out.push( row.id ); } }
    else if ( prop === 'position' && far( x, y, tol ) ) { out.push( row.id ); }
  }
  return out;
}

export async function checkSceneTruth( o ) {
  const { data } = readScene( o.target );
  const { truth, simId } = data;
  const id = o.id || simId;
  const casesFile = o.cases || path.join( REPO_ROOT, 'adapters', id, 'cases.json' );
  const cases = existsSync( casesFile ) ? JSON.parse( readFileSync( casesFile, 'utf8' ) ) : [];
  const allStates = truth.states || [];
  // a state with `screen` belongs to that screen only; one without applies to every screen
  const statesFor = index => [ { name: 'start' }, ...allStates.filter( st => !( 'screen' in st ) || st.screen === index ) ];
  const problems = [];
  const rowReports = [];
  const settleRetries = []; // "screen N state S: ids" for every read taken again (reported)
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
  try {
    for ( const entry of truth.screens ) {
      const states = statesFor( entry.index );
      const { page, errors, context } = await openScenePage( browser, o.target );
      const byRow = new Map( ( entry.objects || [] ).map( r => [ r.id, [] ] ) );
      const snapshots = [];
      if ( states.length < 3 && ( entry.objects || [] ).some( r => [ 'monotone', 'proportional' ].includes( r.relation ) ) ) { problems.push( `screen ${entry.index}: a monotone/proportional row needs at least two states besides "start"` ); }
      if ( states.length < 2 && ( entry.objects || [] ).length ) { problems.push( `screen ${entry.index}: truth.json has no states, so nothing is driven (a scene that never moves compares only with itself)` ); }
      try {
        await goScreen( page, entry.index );
        for ( const st of states ) {
          if ( st.name !== 'start' ) { await applyState( page, entry.index, st, { cases, nodes: entry.nodes } ); }
          // round 12: the scene side and the 2D side are read a few hundred ms apart, so a state still changing then (geometric-optics at
          // the start: PhET shows the framed object's image only when its light rays have arrived, ~0.9 s after the screen opens; on the
          // GPU the report came first, scene 0 vs node 1; on SwiftShader the page was slow enough to be past it) compared two moments.
          // The cycle is taken again (at most VISIBILITY_SETTLE_TRIES times) while a registered object's visibility differs between the
          // report before and the one after reading the 2D side
          // 2026-11-12: likewise while a registered object MOVED by more than its row's tol between the two reports (a sim still running:
          // wave-on-a-string's string after the wrench, up to 164 px on SwiftShader); that retake runs with the sim clock stopped
          // (joist activeProperty, as V9's --pause-clock; the kit keeps drawing) so both sides are read at one model moment, then it runs on
          let rep = null, lists = null, snap = null, probe = null, paused = false;
          try {
          for ( let k = 0; k < VISIBILITY_SETTLE_TRIES; k++ ) {
            // list rows (canvas-painted particles): the model list is read in the same moment as the report (it moves every step)
            ( { rep, lists } = await sceneReport( page, entry ) );
            snap = await page.evaluate( () => window.__bsshsKit.snapshot() );
            if ( !rep || !snap ) { break; }
            // the 2D nodes are read with the scene switched off: hidden nodes are restored, so their own bounds and opacity are real
            await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) );
            await frames( page ); await page.waitForTimeout( 150 ); await frames( page );
            // pool rows: the checker finds each model element's 2D node itself (probePools), the kit's own pairing is what is under test
            probe = { ...( await probeEntry( page, entry ) ), lists };
            await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) );
            await frames( page ); await page.waitForTimeout( 150 );
            const after = ( await sceneReport( page, entry ) ).rep;
            const moved = visibilityChanged( rep, after );
            const shifted = positionChanged( rep, after, entry.objects );
            if ( !moved.length && !shifted.length ) { break; }
            if ( shifted.length && !paused ) { paused = await page.evaluate( pauseClock ); }
            settleRetries.push( `screen ${entry.index} state ${st.name}: ${moved.join( ', ' )}${shifted.length ? `${moved.length ? '; ' : ''}moved ${shifted.join( ', ' )}${paused ? ' (sim clock stopped for the retake)' : ''}` : ''}` );
          }
          }
          finally { if ( paused ) { await page.evaluate( () => { window.phet.joist.sim.activeProperty.value = true; } ); } }
          if ( !rep || !snap ) { problems.push( `screen ${entry.index} state ${st.name}: the kit shows no scene (fell back to 2D?)` ); break; }
          snapshots.push( snap );
          for ( const row of entry.objects || [] ) {
            const r = compareAnyRowAt( row, rep, probe );
            byRow.get( row.id ).push( { ...r, state: st.name } );
          }
          const known = new Set( ( entry.objects || [] ).flatMap( r => [ r.id, r.pool ].filter( Boolean ) ) );
          for ( const k of Object.keys( rep ) ) { if ( !known.has( k ) && !problems.includes( `screen ${entry.index}: scene object "${k}" has no truth row` ) ) { problems.push( `screen ${entry.index}: scene object "${k}" has no truth row` ); } }
        }
        for ( const m of unregisteredMovers( snapshots, ( entry.objects || [] ).flatMap( r => [ r.id, r.pool ].filter( Boolean ) ) ) ) { problems.push( `screen ${entry.index}: object ${m.path} ${m.reason}` ); }
        rowReports.push( ...summariseRows( entry.objects || [], byRow ).map( r => ( { screen: entry.index, ...r } ) ) );
        for ( const e of errors ) { problems.push( `page error: ${e}` ); }
      }
      finally { await context.close(); }
    }
  }
  finally { await browser.close(); }
  const rows = rowReports.length;
  if ( !rows ) { problems.push( 'truth.json has no objects: nothing was compared (nothing checked is not a pass)' ); }
  const failed = rowReports.filter( r => !r.ok );
  return { tool: 'check-scene-truth', schemaVersion: SCHEMA_VERSION, target: o.target, id, rows: rowReports, rowsChecked: rows, states: 1 + allStates.length, settleRetries,
           failed: failed.length, problems, ok: failed.length === 0 && problems.length === 0 && rows > 0 };
}

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parseTruthArgs( argv ); } catch ( e ) { console.error( e.message ); return 2; }
  let r;
  try { r = await checkSceneTruth( o ); }
  catch ( e ) { console.log( JSON.stringify( { tool: 'check-scene-truth', schemaVersion: SCHEMA_VERSION, target: o.target, ok: false, fatal: String( e.message || e ) } ) ); return 2; }
  if ( !o.quiet ) { console.log( `${r.ok ? '통과' : '실패'}  V13 ${r.id}  행 ${r.rowsChecked}개, 상태 ${r.states}개, 틀린 행 ${r.failed}개, 문제 ${r.problems.length}건` ); }
  console.log( JSON.stringify( r ) );
  return r.ok ? 0 : 1;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
