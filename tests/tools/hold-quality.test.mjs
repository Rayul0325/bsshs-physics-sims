// V15 input ops hold the kit's quality level (tools/lib/scene-page.mjs holdKitQuality): on software GL the step-down stalls made the
// bsshs-laser drag take 316-1352 s (2026-11-16) while the op judges only model values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { holdKitQuality } from '../../tools/lib/scene-page.mjs';

const withWindow = ( win, fn ) => {
  const had = 'window' in globalThis, old = globalThis.window;
  globalThis.window = win;
  try { return fn(); }
  finally { if ( had ) { globalThis.window = old; } else { delete globalThis.window; } }
};

/** A world whose noteFrame steps the level down after every slow frame, like kit3d/runtime/world.mjs with slowFramesToDegrade 1. */
const fakeWorld = () => {
  const w = { quality: { level: 0 } };
  w.noteFrame = dt => { if ( dt > 24 && w.quality.level < 4 ) { w.quality.level++; return true; } return false; };
  return w;
};

test( 'HQ1 a held kit no longer steps its quality down, however slow the frames', () => {
  const world = fakeWorld();
  assert.equal( withWindow( { __bsshsKit: { world } }, holdKitQuality ), true );
  for ( let i = 0; i < 50; i++ ) { assert.equal( world.noteFrame( 5000 ), false ); }
  assert.equal( world.quality.level, 0 );
} );

test( 'HQ2 without a kit world (no kit, the 2D fallback) there is nothing to hold', () => {
  assert.equal( withWindow( {}, holdKitQuality ), false );
  assert.equal( withWindow( { __bsshsKit: { world: null } }, holdKitQuality ), false );
} );

test( 'HQ3 drag (and click through it), keyboard and touch hold the 3D page before their input', () => {
  const src = readFileSync( new URL( '../../tools/check-scene-ops.mjs', import.meta.url ), 'utf8' );
  for ( const op of [ 'drag', 'keyboard', 'touch' ] ) {
    const start = src.indexOf( `    async ${op}( op ) {` );
    assert.ok( start > 0, `handler ${op} not found` );
    const body = src.slice( start, src.indexOf( '\n    },', start ) );
    const hold = body.indexOf( 'A.page.evaluate( holdKitQuality )' );
    assert.ok( hold > 0, `${op} does not hold the kit quality` );
    const input = Math.min( ...[ 'mouseDrag', 'touchDrag', 'keyboard.press' ].map( k => body.indexOf( k ) ).filter( i => i > 0 ) );
    assert.ok( hold < input, `${op} holds the quality only after its input` );
  }
  assert.match( src, /async click\( op \) \{ return handlers\.drag\(/ );
} );
