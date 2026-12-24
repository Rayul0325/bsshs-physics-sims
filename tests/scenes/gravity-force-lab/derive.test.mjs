// V14 independent reference for scenes/gravity-force-lab/derive.mjs. Two kinds of evidence that share no code with derive.mjs:
//  1. Newton's law of gravitation from first principles with the CODATA 2018 gravitational constant
//     G = 6.67430(15) x 10^-11 m^3 kg^-1 s^-2 (NIST, physics.nist.gov/cgi-bin/cuu/Value?bg), hand-worked values, the
//     inverse-square and product scaling, and the model's own G (6.67408e-11, CODATA 2014, phet-core PhysicalConstants)
//     checked to lie within 2 standard uncertainties of CODATA 2018.
//  2. A table read from the RUNNING PhET sim (pinned gravity-force-lab 2.2.24, built page
//     build/bsshs-theme/gravity-force-lab/gravity-force-lab_ko.html): for each state the model force, the index of the puller
//     effort image PhET shows for each mass (31 pull images, 0 = least effort) and the 2D ArrowNode tip x (layout px) of both
//     masses. Captured 2026-11-08 with a throwaway page that set the model values and stepped the model once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gravityForce, forceArrowTip, gaugeReading, ARROW_UNIT } from '../../../scenes/gravity-force-lab/derive.mjs';

const G_CODATA_2018 = 6.67430e-11, U_CODATA_2018 = 0.00015e-11; // value and standard uncertainty
const G_PHET = 6.67408e-11; // model.forceConstant (phet-core PhysicalConstants.GRAVITATIONAL_CONSTANT)
const LIMITS = { G: G_PHET, mMin: 10, mMax: 1000, left: -5, right: 5, constantRadius: 0.5, minSeparation: 0.1, snap: 0.1 };
const close = ( a, b, rel, msg ) => assert.ok( Math.abs( a - b ) <= rel * Math.max( Math.abs( a ), Math.abs( b ), 1e-300 ), `${msg}: ${a} vs ${b}` );

// [ m1, m2, x1, x2, constant radius, F (model), image of mass 1, image of mass 2, ArrowNode tip of mass 1, of mass 2 ]
const TABLE = [
  [ 100, 400, -3, 1, false, 1.6685200000000002e-7, 0, 0, 24.016896843450464, -24.016896843450464 ],
  [ 1000, 1000, -1.1, 1.3, false, 0.000011586944444444441, 6, 6, 1181.9961077811943, -1181.9961077811943 ],
  [ 100, 400, -4.5, 4.5, false, 3.2958419753086426e-8, 0, 0, 10.440300755616164, -10.440300755616164 ],
  [ 10, 10, -5, 5, false, 6.67408e-11, 0, 0, 0.8, -0.8 ],
  [ 600, 900, -0.9, 1.5, false, 0.00000625695, 3, 3, 641.5431481308675, -641.5431481308675 ],
  [ 1000, 1000, -0.6, 0.5, true, 0.00005515768595041322, 30, 30, 5600, -5600 ],
  [ 300, 700, -1, 1, true, 0.0000035038920000000007, 2, 2, 362.38744549409, -362.38744549409 ],
  [ 1000, 1000, -2, 2, false, 0.0000041713, 2, 2, 430.0615552242178, -430.0615552242178 ],
  [ 1000, 1000, -3, 3, false, 0.0000018539111111111112, 1, 1, 195.08200755016264, -195.08200755016264 ]
];

test( 'gravityForce: Newton\'s law with the CODATA 2018 G, hand-worked values', () => {
  // 1 kg and 1 kg 1 m apart: F = G
  close( gravityForce( { G: G_CODATA_2018, m1: 1, m2: 1, separation: 1 } ), 6.67430e-11, 1e-12, '1 kg, 1 kg, 1 m' );
  // the sim's start: 100 kg and 400 kg, 4 m apart: 6.6743e-11 x 4e4 / 16 = 1.668575e-7 N
  close( gravityForce( { G: G_CODATA_2018, m1: 100, m2: 400, separation: 4 } ), 1.668575e-7, 1e-12, 'start state' );
  // two 1000 kg spheres 2.4 m apart: 6.6743e-11 x 1e6 / 5.76 = 1.158732639e-5 N
  close( gravityForce( { G: G_CODATA_2018, m1: 1000, m2: 1000, separation: 2.4 } ), 1.1587326388888889e-5, 1e-12, 'heavy, closest' );
  // Earth's pull on 1 kg at its surface (M = 5.9722e24 kg, R = 6.3710e6 m) is about g = 9.82 N: the law, not a fit
  close( gravityForce( { G: G_CODATA_2018, m1: 5.9722e24, m2: 1, separation: 6.371e6 } ), 9.82, 0.002, 'Earth surface' );
} );

test( 'gravityForce: inverse square in r, proportional to each mass, symmetric', () => {
  const base = gravityForce( { G: G_CODATA_2018, m1: 250, m2: 640, separation: 3.2 } );
  close( gravityForce( { G: G_CODATA_2018, m1: 250, m2: 640, separation: 6.4 } ), base / 4, 1e-12, 'double r -> 1/4' );
  close( gravityForce( { G: G_CODATA_2018, m1: 250, m2: 640, separation: 1.6 } ), base * 4, 1e-12, 'half r -> 4x' );
  close( gravityForce( { G: G_CODATA_2018, m1: 500, m2: 640, separation: 3.2 } ), base * 2, 1e-12, 'double m1 -> 2x' );
  close( gravityForce( { G: G_CODATA_2018, m1: 640, m2: 250, separation: 3.2 } ), base, 1e-15, 'swap masses (third law)' );
} );

test( 'the model\'s G (CODATA 2014) agrees with CODATA 2018 within 2 standard uncertainties', () => {
  assert.ok( Math.abs( G_PHET - G_CODATA_2018 ) <= 2 * U_CODATA_2018, `${G_PHET} vs ${G_CODATA_2018} +- ${U_CODATA_2018}` );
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

test( 'forceArrowTip: mass 1 points right, mass 2 left (attraction); strongest force = 8 x 700 px; weakest = 8 x 0.1 px', () => {
  assert.equal( ARROW_UNIT, 8 );
  const strongest = 6.67408e-11 * 1e6 / ( 1.1 * 1.1 ), weakest = 6.67408e-11 * 100 / 100;
  close( forceArrowTip( { force: strongest, limits: LIMITS, side: 'left' } ), 5600, 1e-9, 'strongest' );
  close( forceArrowTip( { force: weakest, limits: LIMITS, side: 'right' } ), -0.8, 1e-9, 'weakest' );
  // above the threshold the length grows linearly with F (equal steps in F give equal steps in length)
  const a = forceArrowTip( { force: 1e-6, limits: LIMITS, side: 'left' } ), b = forceArrowTip( { force: 2e-6, limits: LIMITS, side: 'left' } ),
    c = forceArrowTip( { force: 3e-6, limits: LIMITS, side: 'left' } );
  close( c - b, b - a, 1e-9, 'linear above the threshold' );
} );

test( 'gaugeReading matches PhET\'s puller effort image in every captured state', () => {
  for ( const [ m1, m2, x1, x2, , F, img1, img2 ] of TABLE ) {
    assert.equal( img1, img2, 'both pullers show the same image' );
    close( gaugeReading( { force: F, limits: LIMITS } ), img1 / 30, 1e-12, `image (${m1}, ${m2}, ${x1}, ${x2})` );
  }
  assert.equal( gaugeReading( { force: 1, limits: LIMITS } ), 1, 'clamped at full scale' );
  assert.equal( gaugeReading( { force: 0, limits: LIMITS } ), 0, 'clamped at zero' );
} );
