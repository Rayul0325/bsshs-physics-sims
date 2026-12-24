// V14 independent reference for scenes/coulombs-law/derive.mjs. Two kinds of evidence that share no code with derive.mjs:
//  1. Coulomb's law from first principles: F = q1 q2 / (4 pi eps0 d^2) with the CODATA 2018 vacuum permittivity, and the
//     inverse-square scaling the arrow must follow (halve d -> 4x length, double one charge -> 2x length).
//  2. A table read from the RUNNING PhET sim (pinned coulombs-law 1.0.31, built page build/bsshs-theme/coulombs-law): for each
//     state the model force, the 2D ArrowNode tip x (layout px) of both charges and the index of the puller effort image PhET
//     shows (63 images, 31 = no effort). Captured 2026-11-07 with a throwaway page that set the four model values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxArrowForce, forceArrowTip, gaugeReading, ARROW_UNIT } from '../../../scenes/coulombs-law/derive.mjs';

const EPS0 = 8.8541878128e-12; // F/m, CODATA 2018
const K_SI = 1 / ( 4 * Math.PI * EPS0 );
const K_PHET = 8.987551E9; // model.forceConstant (ISLCConstants.k)
const E = 1.6021766208e-19; // ISLCConstants.coulombsPerAtomicUnit (C)

const SCREENS = {
  macro: { qMax: 1e-5, radius: 6.75e-3, minSeparation: 1e-3, maxArrowWidth: 50, pullRangeMultiplier: 1 },
  atomic: { qMax: 10 * E, radius: 9.5e-13, minSeparation: 1e-13, maxArrowWidth: 10000, pullRangeMultiplier: 1 / 50 }
};

// [ q1, q2, x1, x2, F (model), image of charge 1, image of charge 2, ArrowNode tip of charge 1, of charge 2 ] from the live sim
const TABLE = {
  macro: [
    [ -4e-6, 8e-6, -0.01, 0.02, -319.5573688888889, 33, 33, 29.902222222222214, -29.902222222222214 ],
    [ -4e-6, 2e-6, -0.01, 0.02, -79.88934222222223, 32, 32, 7.4755555555555535, -7.4755555555555535 ],
    [ 6e-6, 8e-6, -0.01, 0.02, 479.3360533333333, 28, 28, -44.85333333333332, 44.85333333333332 ],
    [ 1e-5, 1e-5, -0.00725, 0.00725, 4274.697265160524, 4, 4, -399.99999999999994, 399.99999999999994 ],
    [ -1e-5, 1e-5, -0.00725, 0.00725, -4274.697265160524, 58, 58, 399.99999999999994, -399.99999999999994 ],
    [ 1e-6, -1e-6, -0.05, 0.05, -0.8987550999999998, 32, 32, 0.08409999999999995, -0.08409999999999995 ],
    [ -3e-6, 7e-6, -0.03, 0.04, -38.518075714285715, 32, 32, 3.604285714285713, -3.604285714285713 ],
    [ 9e-6, -2e-6, 0, 0.015, -719.0040799999999, 36, 36, 67.27999999999997, -67.27999999999997 ],
    [ 1e-6, 1e-6, -0.05, 0.05, 0.8987550999999998, 30, 30, -0.08409999999999995, 0.08409999999999995 ]
  ],
  atomic: [
    [ -2 * E, 4 * E, -2e-11, 2e-11, -0.0000011535386554778064, 32, 32, 16.000000000000004, -16.000000000000004 ],
    [ -10 * E, 10 * E, -5e-12, 5e-12, -0.00023070773109556126, 62, 62, 3200.0000000000005, -3200.0000000000005 ],
    [ 3 * E, 5 * E, -1e-11, 3e-11, 0.0000021628849790208865, 30, 30, -30, 30 ],
    [ -E, E, -5e-11, 5e-11, -2.3070773109556124e-8, 32, 32, 0.32, -0.32 ],
    [ 7 * E, -6 * E, -1e-11, 1e-11, -0.000024224311765033932, 37, 37, 336.00000000000006, -336.00000000000006 ],
    [ 10 * E, 10 * E, -5e-12, 5e-12, 0.00023070773109556126, 0, 0, -3200.0000000000005, 3200.0000000000005 ],
    [ E, E, -5e-11, 5e-11, 2.3070773109556124e-8, 30, 30, -0.32, 0.32 ]
  ]
};

const coulomb = ( q1, q2, d, k = K_SI ) => k * q1 * q2 / ( d * d );
const rel = ( a, b ) => Math.abs( a - b ) / Math.max( Math.abs( b ), 1e-300 );

test( 'maxArrowForce is Coulomb\'s law (CODATA eps0) at the closest approach of two full charges, and equals the live model', () => {
  for ( const [ name, s ] of Object.entries( SCREENS ) ) {
    const d = 2 * s.radius + s.minSeparation;
    const f = maxArrowForce( { k: K_PHET, qMax: s.qMax, radius: s.radius, minSeparation: s.minSeparation } );
    assert.ok( rel( f, coulomb( s.qMax, s.qMax, d ) ) < 1e-6, `${name}: ${f} vs CODATA ${coulomb( s.qMax, s.qMax, d )}` );
  }
  // ISLCModel.getMaxForce() read from the running sim
  assert.ok( rel( maxArrowForce( { k: K_PHET, ...SCREENS.macro } ), 4274.697265160525 ) < 1e-12 );
  assert.ok( rel( maxArrowForce( { k: K_PHET, ...SCREENS.atomic } ), 0.005767693277389031 ) < 1e-12 );
} );

test( 'the live model force in the table is Coulomb\'s law (sign: negative attracts)', () => {
  for ( const rows of Object.values( TABLE ) ) {
    for ( const [ q1, q2, x1, x2, F ] of rows ) { assert.ok( rel( F, coulomb( q1, q2, x2 - x1 ) ) < 1e-6, `${F} vs ${coulomb( q1, q2, x2 - x1 )}` ); }
  }
} );

test( 'forceArrowTip equals the 2D ArrowNode tip of both charges in every captured state', () => {
  for ( const [ name, rows ] of Object.entries( TABLE ) ) {
    const s = SCREENS[ name ], maxForce = maxArrowForce( { k: K_PHET, ...s } );
    for ( const [ , , , , F, , , tip1, tip2 ] of rows ) {
      const a = forceArrowTip( { force: F, maxForce, maxArrowWidth: s.maxArrowWidth, side: 'left' } );
      const b = forceArrowTip( { force: F, maxForce, maxArrowWidth: s.maxArrowWidth, side: 'right' } );
      assert.ok( Math.abs( a - tip1 ) < 1e-9 * Math.max( 1, Math.abs( tip1 ) ), `${name} F=${F}: charge 1 tip ${a} vs PhET ${tip1}` );
      assert.ok( Math.abs( b - tip2 ) < 1e-9 * Math.max( 1, Math.abs( tip2 ) ), `${name} F=${F}: charge 2 tip ${b} vs PhET ${tip2}` );
    }
  }
} );

test( 'forceArrowTip follows the inverse-square law and points toward / away from the other charge', () => {
  const s = SCREENS.macro, maxForce = maxArrowForce( { k: K_PHET, ...s } );
  const tip = ( q1, q2, d, side ) => forceArrowTip( { force: coulomb( q1, q2, d ), maxForce, maxArrowWidth: s.maxArrowWidth, side } );
  assert.ok( rel( tip( -4e-6, 8e-6, 0.015, 'left' ), 4 * tip( -4e-6, 8e-6, 0.03, 'left' ) ) < 1e-12, 'halving the distance quadruples the arrow' );
  assert.ok( rel( tip( -8e-6, 8e-6, 0.03, 'right' ), 2 * tip( -4e-6, 8e-6, 0.03, 'right' ) ) < 1e-12, 'doubling a charge doubles the arrow' );
  assert.ok( tip( -4e-6, 8e-6, 0.03, 'left' ) > 0 && tip( -4e-6, 8e-6, 0.03, 'right' ) < 0, 'unlike charges: both arrows point at the other charge' );
  assert.ok( tip( 4e-6, 8e-6, 0.03, 'left' ) < 0 && tip( 4e-6, 8e-6, 0.03, 'right' ) > 0, 'like charges: both arrows point away' );
  assert.ok( rel( Math.abs( tip( 1e-5, 1e-5, 2 * s.radius + s.minSeparation, 'left' ) ), ARROW_UNIT * s.maxArrowWidth ) < 1e-6, 'full scale is 8 x maxArrowWidth (CODATA k vs the model k: 1e-7)' );
  assert.ok( Object.is( Math.abs( forceArrowTip( { force: 0, maxForce, maxArrowWidth: 50, side: 'left' } ) ), 0 ), 'no force, no arrow' );
} );

test( 'gaugeReading equals the effort image PhET shows (63 images, 31 = none) in every captured state, both screens', () => {
  for ( const [ name, rows ] of Object.entries( TABLE ) ) {
    const s = SCREENS[ name ];
    for ( const [ , , , , F, img1, img2 ] of rows ) {
      const r = gaugeReading( { force: F, k: K_PHET, qMax: s.qMax, radius: s.radius, pullRangeMultiplier: s.pullRangeMultiplier } );
      assert.equal( img1, img2 );
      assert.ok( Math.abs( r - ( img1 - 31 ) / 31 ) < 1e-12, `${name} F=${F}: reading ${r} vs image ${img1}` );
    }
  }
} );

test( 'gaugeReading: pulls (positive) when the charges attract, pushes when they repel, saturates at full scale', () => {
  const s = SCREENS.macro, base = { k: K_PHET, qMax: s.qMax, radius: s.radius, pullRangeMultiplier: 1 };
  const pullMax = coulomb( s.qMax, s.qMax, 2 * s.radius, K_PHET );
  assert.ok( gaugeReading( { ...base, force: -0.5 * pullMax } ) > 0 );
  assert.ok( gaugeReading( { ...base, force: 0.5 * pullMax } ) < 0 );
  assert.equal( gaugeReading( { ...base, force: -10 * pullMax } ), 1 );
  assert.equal( gaugeReading( { ...base, force: 10 * pullMax } ), -1 );
  assert.equal( gaugeReading( { ...base, force: 0 } ), 0 );
  // a tiny force never shows "no effort": one image toward its sign (PhET's zero-index rule)
  assert.equal( gaugeReading( { ...base, force: -1e-9 } ), 1 / 31 );
  assert.equal( gaugeReading( { ...base, force: 1e-9 } ), -1 / 31 );
  // inside the range the reading grows linearly with |F| (up to one image of rounding)
  for ( const f of [ 0.1, 0.3, 0.6, 0.9 ] ) { assert.ok( Math.abs( gaugeReading( { ...base, force: -f * pullMax } ) - f ) <= 1 / 31 + 1e-12, `f=${f}` ); }
} );
