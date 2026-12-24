#!/usr/bin/env node
// V14: is every value a scene computes tied to an independent reference? (docs/verify.md)
//
// Usage: node tools/check-scene-derive.mjs <published sim.html> [--id <sim id>] [--scenes-dir <dir>] [--cases <file>] [--quiet]
// For every function exported by scenes/<id>/derive.mjs, truth.json `derived` must have a row that is either
//   - an independent test (`test`: a node:test file that imports derive.mjs and names the export, run here, and it
//     must pass: numerical integration, a table value, ...) AND a `trend` (kit value against a model value across the
//     truth states must move the way the row says), or
//   - a `concept` label: the page then shows 「개념도 · <label>」 (checked in the live page), meaning the value is a
//     diagram, not a computed quantity.
// A derive export with neither fails. Exit 0 / 1 / 2 as the other checks; last stdout line is a JSON report.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from './lib/cli.mjs';
import { trendHolds } from './lib/scene-core.mjs';
import { GL_ARGS, readScene, openScenePage, goScreen, applyState, readModel, frames } from './lib/scene-page.mjs';
import { REPO_ROOT } from './lib/paths.mjs';
import { SCENES_DIR } from '../kit3d/scene-list.mjs';
import { whenHolds } from '../kit3d/truth.mjs';

export const SCHEMA_VERSION = 1;

/** @param {string[]} argv */
export function parseDeriveArgs( argv ) {
  const o = { target: null, id: null, scenesDir: SCENES_DIR, cases: null, quiet: false };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--id' ) ) { o.id = val(); }
    else if ( a.startsWith( '--scenes-dir' ) ) { o.scenesDir = path.resolve( val() ); }
    else if ( a.startsWith( '--cases' ) ) { o.cases = path.resolve( val() ); }
    else if ( a === '--quiet' ) { o.quiet = true; }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.target ) { o.target = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.target ) { throw new Error( 'usage: check-scene-derive.mjs <published sim.html> [--id id]' ); }
  return o;
}

/**
 * Static part: derive exports against truth.derived rows, test files, and their independence.
 * @param {{ truth: any, id: string, scenesDir: string, repoRoot?: string }} a
 * @returns {Promise<{ rows: { export: string, ok: boolean, detail: string }[], exports: string[] }>}
 */
export async function staticDerive( { truth, id, scenesDir, repoRoot = REPO_ROOT } ) {
  const mod = await import( `${pathToFileURL( path.join( scenesDir, id, 'derive.mjs' ) ).href}?t=${Date.now()}` );
  const exports = Object.entries( mod ).filter( ( [ , v ] ) => typeof v === 'function' ).map( ( [ k ] ) => k );
  const rows = [];
  for ( const name of exports ) {
    const d = ( truth.derived || [] ).find( x => x.export === name );
    if ( !d ) { rows.push( { export: name, ok: false, detail: 'derive export has neither an independent test with a trend nor a 「개념도」 label (no truth.json derived row)' } ); continue; }
    const hasCheck = typeof d.test === 'string' && d.test && d.trend;
    const hasConcept = typeof d.concept === 'string' && d.concept.trim();
    if ( !hasCheck && !hasConcept ) { rows.push( { export: name, ok: false, detail: 'row needs "test" AND "trend", or "concept"' } ); continue; }
    if ( hasConcept && !hasCheck ) { rows.push( { export: name, ok: true, detail: `concept diagram: ${d.concept}`, concept: d.concept } ); continue; }
    const testFile = path.join( repoRoot, d.test );
    if ( !existsSync( testFile ) ) { rows.push( { export: name, ok: false, detail: `test file ${d.test} does not exist` } ); continue; }
    const src = readFileSync( testFile, 'utf8' );
    if ( !/derive\.mjs/.test( src ) || !new RegExp( `\\b${name}\\b` ).test( src ) ) { rows.push( { export: name, ok: false, detail: `${d.test} does not import derive.mjs and call ${name}` } ); continue; }
    const r = spawnSync( process.execPath, [ '--test', testFile ], { encoding: 'utf8', cwd: repoRoot, timeout: 120000 } );
    rows.push( { export: name, ok: r.status === 0, detail: r.status === 0 ? `independent test ${d.test} passes` : `independent test ${d.test} fails: ${String( r.stdout || r.stderr ).split( '\n' ).filter( l => /not ok|fail|Error/.test( l ) ).slice( 0, 2 ).join( ' | ' ).slice( 0, 200 )}` } );
  }
  return { rows, exports };
}

/**
 * The scene value a trend reads: a registered object's `value`, or `<pool>[<i>]`, the value of the pool instance that stands for
 * model list element i (`kit.pool( id, { value } )`). Null when there is none.
 * @param {Record<string, any>|null} rep - kit report @param {string} name
 */
export function sceneValueOf( rep, name ) {
  if ( !rep ) { return null; }
  const m = /^(.+)\[(\d+)\]$/.exec( name );
  if ( m && rep[ m[ 1 ] ] && rep[ m[ 1 ] ].pool ) { const i = rep[ m[ 1 ] ].instances.find( x => x.index === Number( m[ 2 ] ) ); return i ? i.value : null; }
  return rep[ name ] ? rep[ name ].value : null;
}

/** @param {ReturnType<typeof parseDeriveArgs>} o */
export async function checkSceneDerive( o ) {
  const { data } = readScene( o.target );
  const { truth, simId } = data;
  const id = o.id || simId;
  const st = await staticDerive( { truth, id, scenesDir: o.scenesDir } );
  const problems = [];
  const rows = st.rows.map( r => ( { ...r } ) );
  const casesFile = o.cases || path.join( REPO_ROOT, 'adapters', id, 'cases.json' );
  const cases = existsSync( casesFile ) ? JSON.parse( readFileSync( casesFile, 'utf8' ) ) : [];
  const { chromium } = await import( 'playwright' );
  const browser = await chromium.launch( { channel: 'chrome', headless: true, args: [ ...GL_ARGS ] } );
  try {
    // each derived row is checked on its own screen (`screen`, default the first screen entry);
    // states with `screen` apply only there, states without it everywhere
    const first = truth.screens[ 0 ].index;
    const screenOf = d => ( 'screen' in d ? d.screen : first );
    const wanted = [ ...new Set( [ first, ...( truth.derived || [] ).map( screenOf ) ] ) ];
    for ( const index of wanted ) {
      const entry = truth.screens.find( s => s.index === index );
      const here = ( truth.derived || [] ).filter( d => screenOf( d ) === index );
      if ( !entry ) { for ( const d of here ) { const r = rows.find( x => x.export === d.export ); if ( r ) { r.ok = false; r.detail = `${r.detail}; screen ${index} is not in truth.screens`; } } continue; }
      const states = [ { name: 'start' }, ...( truth.states || [] ).filter( s => !( 'screen' in s ) || s.screen === index ) ];
      const { page, context } = await openScenePage( browser, o.target );
      try {
        await goScreen( page, entry.index );
        // concept labels must really be on screen: a plain row always (in 「고정」), a `when` row exactly while its model / view value equals
        // `equals` (read here with this check's own reader, at the start and after every state), and none at all in 2D
        const labelsNow = () => page.evaluate( () => [ ...document.querySelectorAll( '#bsshs-kit-ui .concept' ) ].filter( e => e.offsetParent !== null ).map( e => e.textContent ) );
        const conceptRows = here.filter( d => d.concept && rows.find( x => x.export === d.export ) );
        const checkConcepts = async stateName => {
          const labels = await labelsNow();
          for ( const d of conceptRows ) {
            const r = rows.find( x => x.export === d.export );
            const shown = labels.some( l => l.includes( '개념도' ) && l.includes( d.concept ) );
            let want = true, cond = '';
            if ( d.when ) {
              const name = d.when.read || d.when.viewPath;
              const p = d.when.read ? ( entry.readPaths || {} )[ name ] : ( entry.viewPaths || {} )[ name ];
              const v = p ? ( await page.evaluate( readModel, { index: entry.index, paths: { v: p }, root: d.when.read ? undefined : 'view' } ) ).v : undefined;
              want = whenHolds( d.when, () => v );
              cond = ` (when ${name} = ${JSON.stringify( v )} ${want ? 'equals' : 'differs from'} ${JSON.stringify( d.when.equals )})`;
            }
            if ( shown !== want ) { r.ok = false; r.detail = `${r.detail}; the 「개념도」 label is ${shown ? 'visible' : 'not visible'} on screen ${index} at ${stateName} but should ${want ? '' : 'not '}be${cond}`; }
            else if ( d.when ) { r.detail = `${r.detail}; at ${stateName} label ${shown ? 'shown' : 'hidden'}${cond}`; }
          }
        };
        await checkConcepts( 'start' );
        if ( conceptRows.some( d => d.when ) ) {
          for ( const s of states.filter( x => x.name !== 'start' ) ) { await applyState( page, entry.index, s, { cases, nodes: entry.nodes } ); await checkConcepts( s.name ); }
        }
        if ( conceptRows.length ) {
          await page.evaluate( () => window.__bsshsKit.setMode( 'flat', { persist: false } ) );
          await frames( page ); await page.waitForTimeout( 300 ); await frames( page );
          const flat = await labelsNow();
          for ( const d of conceptRows ) {
            const r = rows.find( x => x.export === d.export );
            if ( flat.some( l => l.includes( d.concept ) ) ) { r.ok = false; r.detail = `${r.detail}; the 「개념도」 label stays visible in 2D on screen ${index}`; }
          }
          await page.evaluate( () => window.__bsshsKit.setMode( 'fixed', { persist: false } ) );
          await frames( page ); await page.waitForTimeout( 300 ); await frames( page );
        }
        // trends: scene value against a model value across the states
        for ( const d of here.filter( x => x.trend ) ) {
          const xs = [], ys = [];
          for ( const s of states ) {
            if ( s.name !== 'start' ) { await applyState( page, entry.index, s, { cases, nodes: entry.nodes } ); }
            const m = await page.evaluate( readModel, { index: entry.index, paths: { v: entry.readPaths[ d.trend.read ] } } );
            const rep = await page.evaluate( () => window.__bsshsKit.report() );
            const sv = sceneValueOf( rep, d.trend.scene );
            const mv = m.v && typeof m.v === 'object' ? m.v.x : m.v;
            if ( typeof sv === 'number' && typeof mv === 'number' ) { xs.push( mv ); ys.push( sv ); }
          }
          const tr = trendHolds( d.trend.relation, xs, ys );
          const r = rows.find( x => x.export === d.export );
          if ( r && !tr.ok ) { r.ok = false; r.detail = `${r.detail}; trend against the model fails: ${tr.detail}`; }
          else if ( r ) { r.detail = `${r.detail}; trend ${tr.detail}`; }
        }
        await frames( page );
      }
      finally { await context.close(); }
    }
  }
  finally { await browser.close(); }
  if ( !st.exports.length && !( truth.derived || [] ).length ) { problems.push( 'derive.mjs exports nothing and truth.json declares nothing: nothing checked is not a pass' ); }
  const failed = rows.filter( r => !r.ok );
  return { tool: 'check-scene-derive', schemaVersion: SCHEMA_VERSION, target: o.target, id, rows, exports: st.exports, failed: failed.length, problems, ok: failed.length === 0 && problems.length === 0 && rows.length > 0 };
}

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parseDeriveArgs( argv ); } catch ( e ) { console.error( e.message ); return 2; }
  let r;
  try { r = await checkSceneDerive( o ); }
  catch ( e ) { console.log( JSON.stringify( { tool: 'check-scene-derive', schemaVersion: SCHEMA_VERSION, target: o.target, ok: false, fatal: String( e.message || e ) } ) ); return 2; }
  if ( !o.quiet ) { console.log( `${r.ok ? '통과' : '실패'}  V14 ${r.id}  derive ${r.exports.length}개, 실패 ${r.failed}개` ); }
  console.log( JSON.stringify( r ) );
  return r.ok ? 0 : 1;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
