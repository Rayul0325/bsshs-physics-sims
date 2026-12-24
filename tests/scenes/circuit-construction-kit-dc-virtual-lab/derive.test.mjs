// Independent check of the bulb brightness the 3D scene draws (scenes/circuit-construction-kit-dc-virtual-lab/derive.mjs bulbBrightness):
// written from the PhET source formula with P = I^2 R (not the scene's |I dV|), plus fixed reference points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bulbBrightness } from '../../../scenes/circuit-construction-kit-dc-virtual-lab/derive.mjs';

// LightBulb.computeBrightness of circuit-construction-kit-common (pinned build): constants 0.35 and 2000 W
const reference = ( I, R ) => {
  const P = I * I * R;
  return Math.min( 1, Math.max( 0, Math.log1p( 0.35 * P ) / Math.log1p( 0.35 * 2000 ) ) );
};

test( 'bulbBrightness( I, I R ) equals the PhET formula written with I^2 R', () => {
  for ( const R of [ 0.5, 10, 47, 150, 1e4 ] ) {
    for ( const I of [ -3, -0.9, -0.01, 0.02, 0.3, 0.9, 4.5, 40 ] ) {
      const want = reference( I, R );
      assert.ok( Math.abs( bulbBrightness( I, I * R ) - ( want < 1e-6 ? 0 : want ) ) < 1e-12, `I=${I} R=${R}` );
    }
  }
} );

test( 'reference points: dark at 0 W, half at (sqrt(701) - 1) / 0.35 W, full at 2000 W and above', () => {
  assert.equal( bulbBrightness( 0, 9 ), 0 );
  const halfPower = ( Math.sqrt( 701 ) - 1 ) / 0.35; // ln(1 + 0.35 P) = ln(701) / 2
  assert.ok( Math.abs( bulbBrightness( 1, halfPower ) - 0.5 ) < 1e-12 );
  assert.equal( bulbBrightness( 10, 200 ), 1 );
  assert.equal( bulbBrightness( 100, 2000 ), 1 );
} );

test( 'the 9 V battery and 10 ohm bulb of the default circuit: 8.1 W', () => {
  // series loop of an ideal 9 V battery and the default 10 ohm bulb (wires ~0 ohm): I = 0.9 A, P = 8.1 W
  const b = bulbBrightness( -0.9, -9 );
  assert.ok( Math.abs( b - Math.log( 1 + 0.35 * 8.1 ) / Math.log( 701 ) ) < 1e-12 );
  assert.ok( b > 0.2 && b < 0.22 );
} );

test( 'brightness rises with power and never leaves [0, 1]', () => {
  let prev = -1;
  for ( let P = 0; P < 5000; P += 7.3 ) {
    const b = bulbBrightness( 1, P );
    assert.ok( b >= 0 && b <= 1 );
    assert.ok( b >= prev );
    prev = b;
  }
  assert.equal( bulbBrightness( NaN, 3 ), 0 );
} );
