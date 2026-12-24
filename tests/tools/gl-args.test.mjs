// Which GL the scene checks run on: the Mac's GPU by default, SwiftShader on request or off macOS, SwiftShader always for V16.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { glArgs, GPU_GL_ARGS, SOFTWARE_GL_ARGS } from '../../tools/lib/scene-page.mjs';

test( 'GL1 macOS checks use the GPU through ANGLE Metal', () => {
  assert.equal( glArgs( {}, 'darwin' ), GPU_GL_ARGS );
  assert.ok( GPU_GL_ARGS.includes( '--use-angle=metal' ) );
  assert.ok( !GPU_GL_ARGS.some( a => /swiftshader/.test( a ) ) );
} );

test( 'GL2 BSSHS_GL=software forces SwiftShader on macOS', () => {
  assert.equal( glArgs( { BSSHS_GL: 'software' }, 'darwin' ), SOFTWARE_GL_ARGS );
  assert.ok( SOFTWARE_GL_ARGS.includes( '--use-angle=swiftshader' ) );
} );

test( 'GL3 other operating systems fall back to SwiftShader', () => {
  assert.equal( glArgs( {}, 'linux' ), SOFTWARE_GL_ARGS );
} );

test( 'GL4 the performance check V16 stays on software GL', () => {
  const src = readFileSync( new URL( '../../tools/check-scene-perf.mjs', import.meta.url ), 'utf8' );
  assert.match( src, /args: \[ \.\.\.SOFTWARE_GL_ARGS \]/ );
  assert.doesNotMatch( src, /\.\.\.GL_ARGS\b/ );
} );

test( 'GL5 npm run verify runs the scene checks V13–V16 on software GL (the release gate)', () => {
  const src = readFileSync( new URL( '../../tools/verify.mjs', import.meta.url ), 'utf8' );
  const scene = src.slice( src.indexOf( 'async function runSceneCheck' ), src.indexOf( '// ------', src.indexOf( 'async function runSceneCheck' ) ) );
  const calls = scene.match( /runNode\([^;]*\)/g ) || [];
  assert.equal( calls.length, 1, 'one child-process call for every scene check and V15 part' );
  assert.match( calls[ 0 ], /env: \{ BSSHS_GL: 'software' \}/ );
} );
