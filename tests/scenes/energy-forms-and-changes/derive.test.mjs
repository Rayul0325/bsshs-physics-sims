// Independent checks for scenes/energy-forms-and-changes/derive.mjs. legPose is a two-segment linkage: the knee must lie at
// distance `a` from the hip and the foot at distance `b` from the knee (law of cosines, computed here independently through
// the angle at the hip), on the requested side, straight when out of reach. chunkLayout is the sim's inverted-y single-point
// mapping, checked against node positions read from the built sim (energy-forms-and-changes 1.5, EFACIntroScreenView and
// SystemsScreenView: block_0 at x = -0.241 m is drawn at x = 102.3 px, the biker at x = -0.15 m at 182 px, layout 1024 x 618).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { legPose, chunkLayout, EFAC } from '../../../scenes/energy-forms-and-changes/derive.mjs';

const close = ( a, b, tol = 1e-9 ) => Math.abs( a - b ) <= tol;

test( 'legPose keeps both segment lengths and reaches the foot when it can', () => {
  const hip = { x: 40, y: 86 };
  for ( let i = 0; i < 36; i++ ) {
    const ang = i / 36 * Math.PI * 2;
    const foot = { x: 12.8 + 17 * Math.cos( ang ), y: -13.2 + 17 * Math.sin( ang ) };
    const r = legPose( hip, foot, 62, 61, -1 );
    assert.ok( close( Math.hypot( r.knee.x - hip.x, r.knee.y - hip.y ), 62, 1e-6 ), 'thigh length' );
    assert.ok( close( Math.hypot( r.foot.x - r.knee.x, r.foot.y - r.knee.y ), 61, 1e-6 ), 'shin length' );
    assert.ok( close( r.foot.x, foot.x, 1e-6 ) && close( r.foot.y, foot.y, 1e-6 ), 'the pedal is in reach on the whole crank circle' );
    // independent: the hip angle from the law of cosines, cos(alpha) = (a^2 + d^2 - b^2) / (2 a d)
    const d = Math.hypot( foot.x - hip.x, foot.y - hip.y );
    const alpha = Math.acos( ( 62 * 62 + d * d - 61 * 61 ) / ( 2 * 62 * d ) );
    const toFoot = Math.atan2( foot.y - hip.y, foot.x - hip.x ), toKnee = Math.atan2( r.knee.y - hip.y, r.knee.x - hip.x );
    let diff = toKnee - toFoot; while ( diff > Math.PI ) { diff -= 2 * Math.PI; } while ( diff < -Math.PI ) { diff += 2 * Math.PI; }
    assert.ok( close( Math.abs( diff ), alpha, 1e-6 ), `hip angle ${diff} vs ${alpha}` );
    assert.ok( r.knee.x < hip.x, 'bend -1 puts the knee forward (toward -x, the front of the bicycle)' );
  }
} );

test( 'legPose straightens toward an unreachable foot and folds no further than the segments allow', () => {
  const far = legPose( { x: 0, y: 0 }, { x: 0, y: -500 }, 62, 61, 1 );
  assert.ok( close( far.knee.x, 0, 1e-9 ) && close( far.knee.y, -62, 1e-6 ) && close( far.foot.y, -123, 1e-6 ) );
  const near = legPose( { x: 0, y: 0 }, { x: 0, y: -0.2 }, 62, 61, 1 );
  assert.ok( close( Math.hypot( near.foot.x, near.foot.y ), 1, 1e-6 ), 'closest reach is |a - b|' );
  const left = legPose( { x: 0, y: 0 }, { x: 0, y: -100 }, 62, 61, 1 ), right = legPose( { x: 0, y: 0 }, { x: 0, y: -100 }, 62, 61, -1 );
  assert.ok( left.knee.x > 0 && right.knee.x < 0 && close( left.knee.x, -right.knee.x, 1e-9 ), 'the two bend sides mirror each other' );
} );

test( 'chunkLayout is the sim mapping: scale px per m, y inverted, origin where the model origin is drawn', () => {
  const intro = { x: 512, y: Math.round( 618 * 0.85 ) }; // ModelViewTransform2.createSinglePointScaleInvertedYMapping( 0, (width/2, round(0.85 height)) )
  assert.ok( close( chunkLayout( { x: -0.241, y: 0 }, intro, EFAC.introScale ).x, 102.3, 1e-9 ) );
  assert.equal( chunkLayout( { x: 0, y: 0.045 }, intro, EFAC.introScale ).y, 525 - 76.5 ); // the top of a 4.5 cm block
  const systems = { x: 512, y: 294 };
  assert.ok( close( chunkLayout( { x: -0.15, y: 0 }, systems, EFAC.systemsScale ).x, 182, 1e-9 ) );
  assert.ok( close( chunkLayout( { x: -0.025, y: 0.03 }, systems, EFAC.systemsScale ).y, 228, 1e-9 ), 'generator wheel centre (Generator.WHEEL_CENTER_OFFSET 0.03 m)' );
} );
