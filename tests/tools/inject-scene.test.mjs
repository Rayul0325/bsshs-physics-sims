// tools/inject-scene.mjs never rewrites its input (kit round 8, fx-r11 incident: run without --out it rewrote the plain themed build in
// place, and the next inject stacked a second scene on it). Each refusal has its own test (mutation check: drop that guard and exactly
// that test fails).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, symlinkSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
const CLI = path.join( ROOT, 'tools', 'inject-scene.mjs' );
const SCENES = path.join( ROOT, 'tests', 'kit3d', 'fixtures', 'scenes' );
const ID = 'faradays-law';
const PLAIN = '<!DOCTYPE html><html><head><title>t</title></head><body><p>plain build</p></body></html>\n';

const run = ( ...args ) => spawnSync( process.execPath, [ CLI, ...args ], { encoding: 'utf8' } );
const sha = f => createHash( 'sha256' ).update( readFileSync( f ) ).digest( 'hex' );
/** A fresh folder with a plain page. */
function plainPage() {
  const dir = mkdtempSync( path.join( os.tmpdir(), 'bsshs-inject-scene-' ) );
  const file = path.join( dir, `${ID}_ko.html` );
  writeFileSync( file, PLAIN );
  return { dir, file };
}

test( 'inject-scene: without --out it refuses (exit 2, says --out is required) and leaves the input as it was', () => {
  const { file } = plainPage(), before = sha( file );
  const r = run( file, ID, '--scenes-dir', SCENES );
  assert.equal( r.status, 2, r.stderr );
  assert.match( r.stderr, /--out <file> is required/ );
  assert.equal( sha( file ), before, 'the input is untouched' );
} );

test( 'inject-scene: --out naming the input itself (same path, another spelling, a symlink to it) is refused with exit 2', () => {
  const { dir, file } = plainPage(), before = sha( file );
  const link = path.join( dir, 'link.html' );
  symlinkSync( file, link );
  const upper = path.join( dir, path.basename( file ).toUpperCase() ); // the same file on a case-insensitive disk (macOS default)
  for ( const out of [ file, path.join( dir, '.', path.basename( file ) ), link, ...( existsSync( upper ) ? [ upper ] : [] ) ] ) {
    const r = run( file, ID, '--out', out, '--scenes-dir', SCENES );
    assert.equal( r.status, 2, `${out}: ${r.stderr}` );
    assert.match( r.stderr, /is the input itself/, out );
  }
  assert.equal( sha( file ), before, 'the input is untouched' );
} );

test( 'inject-scene: an input that already carries a scene (#bsshs-scene-kit) is refused with exit 2 and nothing is written', () => {
  const { dir, file } = plainPage();
  const page = path.join( dir, 'scene.html' );
  const first = run( file, ID, '--out', page, '--scenes-dir', SCENES );
  assert.equal( first.status, 0, first.stderr );
  const out = path.join( dir, 'stacked.html' );
  const r = run( page, ID, '--out', out, '--scenes-dir', SCENES );
  assert.equal( r.status, 2, r.stderr );
  assert.match( r.stderr, /already carries a scene \(#bsshs-scene-kit\)/ );
  assert.equal( existsSync( out ), false, 'no stacked page written' );
  // the kit script alone (a block whose markers were edited away) is enough to refuse
  const bare = path.join( dir, 'bare.html' );
  writeFileSync( bare, PLAIN.replace( '</body>', '<script id="bsshs-scene-kit">0</script></body>' ) );
  assert.equal( run( bare, ID, '--out', out, '--scenes-dir', SCENES ).status, 2 );
} );

test( 'inject-scene: with --out another file it writes one scene block there and the input keeps its bytes', () => {
  const { dir, file } = plainPage(), before = sha( file );
  const out = path.join( dir, 'out.html' );
  const r = run( file, ID, '--out', out, '--scenes-dir', SCENES );
  assert.equal( r.status, 0, r.stderr );
  assert.equal( JSON.parse( r.stdout ).file, out );
  assert.equal( sha( file ), before );
  assert.equal( readFileSync( out, 'utf8' ).match( /id="bsshs-scene-kit"/g ).length, 1 );
} );
