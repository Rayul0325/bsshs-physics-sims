// V14 independent reference for scenes/gravity-force-lab-basics/derive.mjs. Two kinds of evidence that share no code with derive.mjs:
//  1. Newton's law of gravitation from first principles with the CODATA 2022 gravitational constant
//     G = 6.67430(15) x 10^-11 m^3 kg^-1 s^-2 (NIST, physics.nist.gov/cgi-bin/cuu/Value?bg; unchanged from CODATA 2018),
//     hand-worked values in the sim's own units (10^9 kg, km), the inverse-square and product scaling, and the model's own G
//     (6.67408e-11, CODATA 2014, phet-core PhysicalConstants) checked to lie within 2 standard uncertainties of CODATA 2022.
//  2. A table read from the RUNNING PhET sim (pinned gravity-force-lab-basics 1.1.26, built page
//     build/bsshs-theme/gravity-force-lab-basics/gravity-force-lab-basics_ko.html): for each state the model force, the index of
//     the puller effort image PhET shows for each mass (31 pull images, 0 = least effort) and the 2D ArrowNode tipX (layout px) of
//     both masses. Captured 2026-11-08 with a throwaway page that set the model values and stepped the model once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gravityForce, forceArrowTip, gaugeReading, ARROW_UNIT } from '../../../scenes/gravity-force-lab-basics/derive.mjs';

const G_CODATA_2022 = 6.67430e-11, U_CODATA_2022 = 0.00015e-11; // value and standard uncertainty
const G_PHET = 6.67408e-11; // model.forceConstant (phet-core PhysicalConstants.GRAVITATIONAL_CONSTANT)
const B = 1e9; // the sim's mass unit (x 10억 kg)
// model readouts: valueRange 1e9..1e10 kg, track -5000..5000 m, constant radius = radius of 1e9 kg at 1.5 kg/m^3, gap 200 m, snap 100 m
const LIMITS = { G: G_PHET, mMin: 1 * B, mMax: 10 * B, left: -5000, right: 5000, constantRadius: 541.9260701392889, minSeparation: 200, snap: 100 };
const close = ( a, b, rel, msg ) => assert.ok( Math.abs( a - b ) <= rel * Math.max( Math.abs( a ), Math.abs( b ), 1e-300 ), `${msg}: ${a} vs ${b}` );

// [ m1, m2, x1, x2 (m), constant size, F (model, N), image of mass 1, image of mass 2, ArrowNode tipX of mass 1, of mass 2 ]
const TABLE = [
  [ 2e9, 4e9, -2000, 2000, false, 33.3704, 0, 0, 32.21997390570114, -32.21997390570114 ],
  [ 10e9, 10e9, -1100, 1400, false, 1067.8528, 8, 8, 869.0915162741159, -869.0915162741159 ],
  [ 2e9, 4e9, -4500, 4500, false, 6.591683950617284, 0, 0, 10.556632506279813, -10.556632506279813 ],
  [ 1e9, 1e9, -5000, 5000, false, 0.667408, 0, 0, 0.8, -0.8 ],
  [ 6e9, 9e9, -900, 1500, false, 625.695, 5, 5, 511.39642155213215, -511.39642155213215 ],
  [ 10e9, 10e9, -800, 500, true, 3949.1597633136093, 30, 30, 3200, -3200 ],
  [ 3e9, 7e9, -1000, 1000, true, 350.3892000000001, 3, 3, 288.68060785731217, -288.68060785731217 ],
  [ 10e9, 10e9, -2000, 2000, false, 417.13, 3, 3, 342.67232026817754, -342.67232026817754 ],
  [ 10e9, 10e9, -3000, 3000, false, 185.39111111111112, 1, 1, 155.20109661933915, -155.20109661933915 ],
  [ 5e9, 5e9, -1500, 1500, false, 185.39111111111112, 1, 1, 155.20109661933915, -155.20109661933915 ],
  [ 8e9, 3e9, -2500, 3500, false, 44.49386666666667, 0, 0, 41.21859264084539, -41.21859264084539 ],
  [ 1e9, 10e9, -1000, 2000, false, 74.15644444444445, 1, 1, 65.2149092678967, -65.2149092678967 ]
];

test( 'gravityForce: Newton\'s law with the CODATA 2022 G, hand-worked values', () => {
  // 1 kg and 1 kg 1 m apart: F = G
  close( gravityForce( { G: G_CODATA_2022, m1: 1, m2: 1, separation: 1 } ), 6.67430e-11, 1e-12, '1 kg, 1 kg, 1 m' );
  // the sim's start: 2 x 10^9 kg and 4 x 10^9 kg, 4 km apart: 6.6743e-11 x 8e18 / 1.6e7 = 33.3715 N
  close( gravityForce( { G: G_CODATA_2022, m1: 2 * B, m2: 4 * B, separation: 4000 } ), 33.3715, 1e-12, 'start state' );
  // two 10^10 kg spheres 2.5 km apart: 6.6743e-11 x 1e20 / 6.25e6 = 1067.888 N
  close( gravityForce( { G: G_CODATA_2022, m1: 10 * B, m2: 10 * B, separation: 2500 } ), 1067.888, 1e-12, 'heavy, 2.5 km' );
  // Earth's pull on 1 kg at its surface (M = 5.9722e24 kg, R = 6.3710e6 m) is about g = 9.82 N: the law, not a fit
  close( gravityForce( { G: G_CODATA_2022, m1: 5.9722e24, m2: 1, separation: 6.371e6 } ), 9.82, 0.002, 'Earth surface' );
} );

test( 'gravityForce: inverse square in r, proportional to each mass, symmetric', () => {
  const base = gravityForce( { G: G_CODATA_2022, m1: 3 * B, m2: 7 * B, separation: 3200 } );
  close( gravityForce( { G: G_CODATA_2022, m1: 3 * B, m2: 7 * B, separation: 6400 } ), base / 4, 1e-12, 'double r -> 1/4' );
  close( gravityForce( { G: G_CODATA_2022, m1: 3 * B, m2: 7 * B, separation: 1600 } ), base * 4, 1e-12, 'half r -> 4x' );
  close( gravityForce( { G: G_CODATA_2022, m1: 6 * B, m2: 7 * B, separation: 3200 } ), base * 2, 1e-12, 'double m1 -> 2x' );
  close( gravityForce( { G: G_CODATA_2022, m1: 7 * B, m2: 3 * B, separation: 3200 } ), base, 1e-15, 'swap masses (third law)' );
} );

test( 'the model\'s G (CODATA 2014) agrees with CODATA 2022 within 2 standard uncertainties', () => {
  assert.ok( Math.abs( G_PHET - G_CODATA_2022 ) <= 2 * U_CODATA_2022, `${G_PHET} vs ${G_CODATA_2022} +- ${U_CODATA_2022}` );
} );

test( 'gravityForce with the model G reproduces the live model force in every captured state', () => {
  for ( const [ m1, m2, x1, x2, , F ] of TABLE ) {
    close( gravityForce( { G: G_PHET, m1, m2, separation: Math.abs( x2 - x1 ) } ), F, 1e-12, `F(${m1}, ${m2}, ${x1}, ${x2})` );
  }
} );

test( 'forceArrowTip matches PhET\'s ArrowNode tip in every captured state', () => {
  for ( const [ m1, m2, x1, x2, , F, , , tip1, tip2 ] of TABLE ) {
    close( forceArrowTip( { force: F, limits: LIMITS, side: 'left' } ), tip1, 1e-9, `tip 1 (${m1}, ${m2}, ${x1}, ${x2})` );
    close( forceArrowTip( { force: F, limits: LIMITS, side: 'right' } ), tip2, 1e-9, `tip 2 (${m1}, ${m2}, ${x1}, ${x2})` );
  }
} );

test( 'forceArrowTip: mass 1 points right, mass 2 left (attraction); strongest force = 8 x 400 px; weakest = 8 x 0.1 px', () => {
  assert.equal( ARROW_UNIT, 8 );
  // strongest: 10^10 kg twice at 2 x 541.93 m + 200 m = 1283.85 m, snapped to 1300 m; weakest: 10^9 kg twice 10 km apart
  const strongest = G_PHET * 1e20 / ( 1300 * 1300 ), weakest = G_PHET * 1e18 / 1e8;
  close( forceArrowTip( { force: strongest, limits: LIMITS, side: 'left' } ), 3200, 1e-9, 'strongest' );
  close( forceArrowTip( { force: weakest, limits: LIMITS, side: 'right' } ), -0.8, 1e-9, 'weakest' );
  // above the threshold the length grows linearly with F (equal steps in F give equal steps in length)
  const a = forceArrowTip( { force: 100, limits: LIMITS, side: 'left' } ), b = forceArrowTip( { force: 200, limits: LIMITS, side: 'left' } ),
    c = forceArrowTip( { force: 300, limits: LIMITS, side: 'left' } );
  close( c - b, b - a, 1e-9, 'linear above the threshold' );
} );

test( 'gaugeReading matches PhET\'s puller effort image in every captured state', () => {
  for ( const [ m1, m2, x1, x2, , F, img1, img2 ] of TABLE ) {
    assert.equal( img1, img2, 'both pullers show the same image' );
    close( gaugeReading( { force: F, limits: LIMITS } ), img1 / 30, 1e-12, `image (${m1}, ${m2}, ${x1}, ${x2})` );
  }
  assert.equal( gaugeReading( { force: 1e6, limits: LIMITS } ), 1, 'clamped at full scale' );
  assert.equal( gaugeReading( { force: 0, limits: LIMITS } ), 0, 'clamped at zero' );
} );
