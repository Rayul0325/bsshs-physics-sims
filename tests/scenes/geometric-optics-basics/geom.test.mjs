// Geometry helpers of the geometric-optics-basics scene against shapes whose answer is known without them (a parabola, a rectangle),
// PhET's picture constants, and the image scale of a solid object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleSegments, upperProfile, rimExtent, PICTURE, PICTURE_CENTER_BELOW_TIP, imageScale } from '../../../scenes/geometric-optics-basics/geom.mjs';

const v = ( x, y ) => ( { x, y } );
const convex = ( w, h ) => [ { start: v( 0, -h ), control: v( -2 * w, 0 ), end: v( 0, h ) }, { start: v( 0, h ), control: v( 2 * w, 0 ), end: v( 0, -h ) } ];

test( 'a quadratic with its control point at -2w is the parabola x = -w (1 - (y/h)^2)', () => {
  for ( const p of sampleSegments( [ convex( 5, 40 )[ 0 ] ], 40 ) ) { assert.ok( Math.abs( p.x - -5 * ( 1 - ( p.y / 40 ) ** 2 ) ) < 1e-9 ); }
} );

test( 'upperProfile of a convex lens runs front centre -> rim -> back centre with radius >= 0', () => {
  const prof = upperProfile( sampleSegments( convex( 5, 40 ), 32 ).slice( 0, -1 ) );
  assert.ok( prof.every( p => p.r >= -1e-9 ) );
  assert.ok( Math.abs( prof[ 0 ].x - -5 ) < 1e-6 && Math.abs( prof[ 0 ].r ) < 1e-9 );
  const last = prof[ prof.length - 1 ];
  assert.ok( Math.abs( last.x - 5 ) < 1e-6 && Math.abs( last.r ) < 1e-9 );
  assert.ok( Math.abs( Math.max( ...prof.map( p => p.r ) ) - 40 ) < 1e-9 );
} );

test( 'the plane mirror backing (PhET: a 10 px deep rectangle behind x = 0) becomes a disc of the mirror diameter', () => {
  const prof = upperProfile( [ v( 0, -80 ), v( 10, -80 ), v( 10, 80 ), v( 0, 80 ) ] );
  const rim = rimExtent( prof );
  assert.equal( rim.r, 80 ); assert.equal( rim.front, 0 ); assert.equal( rim.back, 10 );
  assert.ok( prof[ 0 ].x === 0 && Math.abs( prof[ 0 ].r ) === 0 );
} );

test( 'an outline that does not cross the axis twice is refused', () => {
  assert.throws( () => upperProfile( [ v( 0, -5 ), v( 4, -5 ), v( 4, -1 ) ] ) );
} );

test( 'the picture constants follow PhET (137 x 418 px at 0.25 cm per px, 2 px per cm, point of interest 100 px from the top)', () => {
  assert.equal( PICTURE.w, 68.5 ); assert.equal( PICTURE.h, 209 ); assert.equal( PICTURE.tipFromTop, 50 ); assert.equal( PICTURE_CENTER_BELOW_TIP, 54.5 );
} );

test( 'image scale: upright and inverted lens images, the plane-mirror image', () => {
  assert.deepEqual( imageScale( 2, false ), [ 2, 2, 2 ] );
  // inverted (m < 0): y and z flip together = half a turn about the axis, determinant > 0 (no left-right mirror)
  const s = imageScale( -0.5, false ); assert.deepEqual( s, [ 0.5, -0.5, -0.5 ] ); assert.ok( s[ 0 ] * s[ 1 ] * s[ 2 ] > 0 );
  // plane mirror (m = 1): front and back swap, determinant < 0 (a mirror image)
  const r = imageScale( 1, true ); assert.deepEqual( r, [ -1, 1, 1 ] ); assert.ok( r[ 0 ] * r[ 1 ] * r[ 2 ] < 0 );
  assert.ok( imageScale( 0, false ).every( q => Math.abs( q ) >= 1e-3 ), 'never a zero scale' );
} );
