#!/usr/bin/env node
// Post-build step: inline the 3D scene of one sim into a COPY of its built HTML (kit3d/README.md).
//
// Usage: node tools/inject-scene.mjs <built.html> <sim id> --out <file> [--scenes-dir <dir>]
// The input is never rewritten: `--out` is required and must name another file, and an input that already carries a scene
// (`#bsshs-scene-kit`, an injected page) is refused, so a scene is never stacked on a scene. The callers (site/build-site.mjs,
// tools/verify.mjs) run it for the ids of data/scene-done.json on the plain themed build, BEFORE inject-drawer.
// Exit 0 = written, 1 = missing or invalid scene files (all problems listed), 2 = usage or a refused input / output.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './lib/cli.mjs';
import { injectScene, extractSceneData, hasScene } from '../kit3d/inject.mjs';

const USAGE = 'usage: inject-scene.mjs <built.html> <sim id> --out <file> [--scenes-dir dir]';

/** @param {string[]} argv */
export function parseSceneArgs( argv ) {
  const o = { html: null, id: null, out: null, scenesDir: null };
  for ( let i = 0; i < argv.length; i++ ) {
    const a = argv[ i ];
    const val = () => ( a.includes( '=' ) ? a.slice( a.indexOf( '=' ) + 1 ) : argv[ ++i ] );
    if ( a.startsWith( '--out' ) ) { o.out = val(); }
    else if ( a.startsWith( '--scenes-dir' ) ) { o.scenesDir = val(); }
    else if ( a.startsWith( '-' ) ) { throw new Error( `unknown option ${a}` ); }
    else if ( !o.html ) { o.html = a; }
    else if ( !o.id ) { o.id = a; }
    else { throw new Error( `unexpected argument ${a}` ); }
  }
  if ( !o.html || !o.id ) { throw new Error( USAGE ); }
  // the plain build is the input of every later inject (the next run, verify, the site): writing the scene into it in place made
  // the next inject stack a second scene on the first (fx-r11)
  if ( !o.out ) { throw new Error( `inject-scene: --out <file> is required (the input ${o.html} is never rewritten)\n${USAGE}` ); }
  if ( sameFile( o.html, o.out ) ) { throw new Error( `inject-scene: --out ${o.out} is the input itself (the input is never rewritten; write the scene page to another file)` ); }
  return o;
}

/**
 * True when `a` and `b` name one file: the same resolved path, or (when both exist) the same inode, which also catches a symlink and
 * another spelling of the path on a case-insensitive disk (macOS).
 * @param {string} a @param {string} b
 */
export function sameFile( a, b ) {
  if ( path.resolve( a ) === path.resolve( b ) ) { return true; }
  let sa, sb;
  try { sa = statSync( a ); sb = statSync( b ); } catch { return false; }
  return sa.dev === sb.dev && sa.ino === sb.ino;
}

/** True when the html already carries a scene (its kit script or its scene block). @param {string} html */
export const carriesScene = html => /id=["']bsshs-scene-kit["']/.test( html ) || hasScene( html );

/** @param {string[]} argv @returns {Promise<number>} */
export async function main( argv ) {
  let o;
  try { o = parseSceneArgs( argv ); }
  catch ( e ) { console.error( e.message ); return 2; }
  const html = readFileSync( o.html, 'utf8' );
  if ( carriesScene( html ) ) {
    console.error( `inject-scene: ${o.html} already carries a scene (#bsshs-scene-kit): inject into the plain themed build (build/bsshs-theme/<id>/<id>_ko.html), never into an injected page` );
    return 2;
  }
  let out;
  try { out = await injectScene( html, { id: o.id, scenesDir: o.scenesDir ? path.resolve( o.scenesDir ) : undefined } ); }
  catch ( e ) { console.error( e.message ); return 1; }
  writeFileSync( o.out, out );
  const d = extractSceneData( out );
  console.log( JSON.stringify( { tool: 'inject-scene', file: o.out, simId: d.simId, screens: d.truth.screens.length, bytes: Buffer.byteLength( out ) } ) );
  return 0;
}

if ( isMain( import.meta.url ) ) { main( process.argv.slice( 2 ) ).then( c => { process.exitCode = c; } ); }
