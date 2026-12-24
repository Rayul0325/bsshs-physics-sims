// V14 independent reference for scenes/projectile-data-lab/derive.mjs. barrelElevationDeg reads the elevation of the 3D barrel
// axis; the reference is a rotation built from the angle's sine and cosine, and the launcher orientations of the PhET model
// (projectile-data-lab LauncherOrientation: angle30, angle45, angle60 and angle0Raised, mean launch angle 30 / 45 / 60 / 0
// degrees, read in the browser from meanLaunchAngleProperty on 2026-11-08).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barrelElevationDeg } from '../../../scenes/projectile-data-lab/derive.mjs';

test( 'barrelElevationDeg returns the angle of a rotated unit axis', () => {
  for ( const deg of [ 0, 15, 30, 45, 60, 75, 89.5, -10 ] ) {
    const r = deg * Math.PI / 180;
    for ( const scale of [ 1, 0.38, 2.4 ] ) { // the node scale (window size) must not change the angle
      assert.ok( Math.abs( barrelElevationDeg( scale * Math.cos( r ), scale * Math.sin( r ) ) - deg ) < 1e-9, `${deg} deg at scale ${scale}` );
    }
  }
} );

test( 'the four launcher orientations of the model give their mean launch angles', () => {
  const ORIENTATIONS = { angle30: 30, angle45: 45, angle60: 60, angle0Raised: 0 };
  for ( const [ name, deg ] of Object.entries( ORIENTATIONS ) ) {
    const r = deg * Math.PI / 180;
    // barrel axis as PhET's node matrix gives it (y down: the first column is (cos, -sin)), turned to y up
    const m00 = Math.cos( r ), m10 = -Math.sin( r );
    assert.ok( Math.abs( barrelElevationDeg( m00, -m10 ) - deg ) < 1e-9, name );
  }
} );

test( 'a degenerate axis is not an angle', () => {
  assert.ok( Number.isNaN( barrelElevationDeg( 0, 0 ) ) );
} );
