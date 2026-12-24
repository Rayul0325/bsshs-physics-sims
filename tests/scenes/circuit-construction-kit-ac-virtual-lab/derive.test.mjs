// Independent checks of what the circuit-construction-kit-ac-virtual-lab 3D scene draws from the model (scenes/circuit-construction-kit-ac-virtual-lab/
// derive.mjs): bulb glow (written from the PhET source formula with P = I^2 R, not the scene's |I dV|) and the capacitor plate
// charge marks (PhET's constants, plus the physics that the plate at the higher potential carries the positive charge, Q = C dV).
import test from 'node:test';
import assert from 'node:assert/strict';
import { bulbBrightness, plateChargeCount } from '../../../scenes/circuit-construction-kit-ac-virtual-lab/derive.mjs';

// CCKCLightBulbNode toBrightness of circuit-construction-kit-common (pinned build): constants 0.35 and 2000 W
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

test( 'bulb reference points: dark at 0 W, half at (sqrt(701) - 1) / 0.35 W, full at 2000 W and above', () => {
  assert.equal( bulbBrightness( 0, 9 ), 0 );
  const halfPower = ( Math.sqrt( 701 ) - 1 ) / 0.35; // ln(1 + 0.35 P) = ln(701) / 2
  assert.ok( Math.abs( bulbBrightness( 1, halfPower ) - 0.5 ) < 1e-12 );
  assert.equal( bulbBrightness( 10, 200 ), 1 );
  assert.equal( bulbBrightness( NaN, 3 ), 0 );
} );

test( 'a 9 V battery and the default 10 ohm bulb: 8.1 W', () => {
  const b = bulbBrightness( -0.9, -9 );
  assert.ok( Math.abs( b - Math.log( 1 + 0.35 * 8.1 ) / Math.log( 701 ) ) < 1e-12 );
} );

test( 'plate charge marks: the plate at the higher potential is positive (Q = C dV), both plates carry the same count', () => {
  // start vertex at the higher potential: dV = V_end - V_start < 0, so the start-side plate is positive (+n)
  assert.ok( plateChargeCount( 0.1, -9 ) > 0 );
  assert.ok( plateChargeCount( 0.1, 9 ) < 0 );
  assert.equal( plateChargeCount( 0.1, 9 ), -plateChargeCount( 0.1, -9 ) );
  assert.equal( plateChargeCount( 0.1, 0 ), 0 );
  assert.equal( plateChargeCount( 0, 9 ), 0 );
} );

test( 'plate charge marks: PhET reference values (q = 2e-13 C V, 625 marks at 2.6562e-12)', () => {
  // the default 0.1 F capacitor at 9 V: q = 1.8e-13, 625 * q / 2.6562e-12 = 42.35 -> 42 marks
  assert.equal( Math.abs( plateChargeCount( 0.1, 9 ) ), 42 );
  // the drawn charge is proportional to Q = C V: doubling C or V doubles it (up to the rounding of one mark)
  const n1 = Math.abs( plateChargeCount( 0.05, 6 ) ), n2 = Math.abs( plateChargeCount( 0.1, 6 ) ), n4 = Math.abs( plateChargeCount( 0.1, 12 ) );
  assert.ok( Math.abs( n2 - 2 * n1 ) <= 1 && Math.abs( n4 - 2 * n2 ) <= 1, `${n1} ${n2} ${n4}` );
  // any charge shows at least one mark, the picture saturates at 625
  assert.equal( Math.abs( plateChargeCount( 0.05, 1e-4 ) ), 1 );
  assert.equal( Math.abs( plateChargeCount( 0.2, 120 ) ), 625 );
  // below 1e-18 C PhET draws nothing
  assert.equal( plateChargeCount( 0.05, 1e-7 ), 0 );
} );

test( 'plate charge marks rise monotonically with the charge Q = C |dV|', () => {
  let prev = -1;
  for ( let Q = 0; Q < 30; Q += 0.37 ) {
    const n = Math.abs( plateChargeCount( 0.1, -Q / 0.1 ) );
    assert.ok( n >= prev, `Q=${Q}` );
    prev = n;
  }
} );
