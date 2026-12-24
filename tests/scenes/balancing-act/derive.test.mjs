// V14 independent reference for scenes/balancing-act/derive.mjs (plankPose). derive.mjs turns the corners about the pivot
// with a rotation matrix. This file rebuilds the same pose the way balancing-act 1.3 Plank.js does it (a polar
// "attachment bar" vector from the pivot to the bottom centre, the surface centre one thickness along the plank normal,
// Plank.updatePlank / getPlankSurfaceCenter) using complex-number rotation, and checks rigid-body facts that need no
// formula from derive.mjs: side lengths and the diagonal are kept, the board's bottom right corner never goes under the
// ground at the model's own maximum tilt asin(0.75 / 2.25) (BalanceModel PLANK_HEIGHT, Plank LENGTH), and the snap points of
// the model (17 marks 0.25 m apart) lie on the turned top surface.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plankPose } from '../../../scenes/balancing-act/derive.mjs';

// balancing-act 1.3: BalanceModel FULCRUM_HEIGHT 0.85, PLANK_HEIGHT 0.75; Plank LENGTH 4.5, THICKNESS 0.05, snap marks 0.25 m apart
const PIVOT = { x: 0, y: 0.85 };
const BOUNDS = { minX: -2.25, minY: 0.75, maxX: 2.25, maxY: 0.8 };
const THICKNESS = 0.05, LENGTH = 4.5, SNAP = 0.25, N_SNAP = Math.floor( LENGTH / SNAP - 1 );
const MAX_TILT = Math.asin( BOUNDS.minY / ( LENGTH / 2 ) );

/** complex multiply (x + iy)(cos t + i sin t) */
const rot = ( p, t ) => ( { x: p.x * Math.cos( t ) - p.y * Math.sin( t ), y: p.x * Math.sin( t ) + p.y * Math.cos( t ) } );
const add = ( a, b ) => ( { x: a.x + b.x, y: a.y + b.y } );
const dist = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );
const near = ( a, b, tol = 1e-12 ) => { assert.ok( dist( a, b ) <= tol, `${JSON.stringify( a )} vs ${JSON.stringify( b )}` ); };
const tilts = [ 0, 0.05, -0.12, 0.2, -MAX_TILT, MAX_TILT ];

test( 'plankPose: bottom and surface centre as Plank.updatePlank / getPlankSurfaceCenter', () => {
  for ( const tilt of tilts ) {
    const p = plankPose( { tilt, pivot: PIVOT, bounds: BOUNDS } );
    const bar = rot( { x: 0, y: BOUNDS.minY - PIVOT.y }, tilt ); // attachment bar: pivot -> bottom centre
    const bottom = add( PIVOT, bar );
    const surface = add( bottom, { x: THICKNESS * Math.cos( tilt + Math.PI / 2 ), y: THICKNESS * Math.sin( tilt + Math.PI / 2 ) } );
    near( p.bottomCenter, bottom );
    near( p.surfaceCenter, surface );
  }
} );

test( 'plankPose: a rigid turn keeps the board (sides, diagonal, top corners around the surface centre)', () => {
  for ( const tilt of tilts ) {
    const [ a, b, c, d ] = plankPose( { tilt, pivot: PIVOT, bounds: BOUNDS } ).corners;
    assert.ok( Math.abs( dist( a, b ) - LENGTH ) < 1e-12 && Math.abs( dist( d, c ) - LENGTH ) < 1e-12 );
    assert.ok( Math.abs( dist( a, d ) - THICKNESS ) < 1e-12 && Math.abs( dist( b, c ) - THICKNESS ) < 1e-12 );
    assert.ok( Math.abs( dist( a, c ) - Math.hypot( LENGTH, THICKNESS ) ) < 1e-12 );
    const p = plankPose( { tilt, pivot: PIVOT, bounds: BOUNDS } );
    near( { x: ( c.x + d.x ) / 2, y: ( c.y + d.y ) / 2 }, p.surfaceCenter );
    near( p.rightTop, c ); near( p.leftTop, d );
  }
} );

test( 'plankPose: tilt sign and the ground at the model maximum tilt', () => {
  const up = plankPose( { tilt: 0.2, pivot: PIVOT, bounds: BOUNDS } );
  assert.ok( up.rightTop.y > BOUNDS.maxY && up.leftTop.y < BOUNDS.maxY, 'positive tilt: the left end goes down (Plank.tiltAngleProperty)' );
  for ( const tilt of [ MAX_TILT, -MAX_TILT ] ) {
    const low = Math.min( ...plankPose( { tilt, pivot: PIVOT, bounds: BOUNDS } ).corners.map( q => q.y ) );
    assert.ok( low >= 0 && low < 0.01, `lowest corner ${low} m: touches but never goes under the ground` );
  }
  // right end top height rises monotonically with tilt (the V14 trend of the scene's plank value)
  let prev = -Infinity;
  for ( let t = -MAX_TILT; t <= MAX_TILT; t += 0.02 ) { const h = plankPose( { tilt: t, pivot: PIVOT, bounds: BOUNDS } ).rightTop.y; assert.ok( h > prev ); prev = h; }
} );

test( 'plankPose: the model snap points (Plank.getSnapToPositions) lie on the turned top surface', () => {
  for ( const tilt of tilts ) {
    const p = plankPose( { tilt, pivot: PIVOT, bounds: BOUNDS } );
    const along = { x: Math.cos( tilt ), y: Math.sin( tilt ) };
    for ( let i = 0; i < N_SNAP; i++ ) {
      const snap = add( PIVOT, rot( { x: BOUNDS.minX + ( i + 1 ) * SNAP - PIVOT.x, y: BOUNDS.maxY - PIVOT.y }, tilt ) );
      const fromLeft = { x: snap.x - p.leftTop.x, y: snap.y - p.leftTop.y };
      assert.ok( Math.abs( fromLeft.x * along.y - fromLeft.y * along.x ) < 1e-12, 'on the top line' );
      assert.ok( Math.abs( fromLeft.x * along.x + fromLeft.y * along.y - ( i + 1 ) * SNAP ) < 1e-12, 'at its distance along the board' );
    }
  }
} );
