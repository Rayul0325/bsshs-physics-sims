// Geometry helpers of the geometric-optics scene against shapes whose answer is known without them (a parabola, a rectangle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleSegments, upperProfile, rimExtent, plateWidth, PICTURE, PICTURE_CENTER_BELOW_TIP, PENCIL } from '../../../scenes/geometric-optics/geom.mjs';

const v = ( x, y ) => ( { x, y } );
/** PhET's convex lens outline: top -> quadratic (control -2w) -> bottom -> quadratic (control +2w) -> top. */
const convex = ( w, h ) => [ { start: v( 0, -h ), control: v( -2 * w, 0 ), end: v( 0, h ) }, { start: v( 0, h ), control: v( 2 * w, 0 ), end: v( 0, -h ) } ];

test( 'a quadratic with its control point at -2w is the parabola x = -w (1 - (y/h)^2)', () => {
  const pts = sampleSegments( [ convex( 5, 40 )[ 0 ] ], 40 );
  for ( const p of pts ) { assert.ok( Math.abs( p.x - -5 * ( 1 - ( p.y / 40 ) ** 2 ) ) < 1e-9, `${p.x},${p.y}` ); }
} );

test( 'upperProfile of a convex lens runs front centre -> rim -> back centre with radius >= 0', () => {
  const prof = upperProfile( sampleSegments( convex( 5, 40 ), 32 ).slice( 0, -1 ) );
  assert.ok( prof.every( p => p.r >= -1e-9 ) );
  assert.ok( Math.abs( prof[ 0 ].x - -5 ) < 1e-6 && Math.abs( prof[ 0 ].r ) < 1e-9, 'starts on the axis at the front vertex (-w)' );
  const last = prof[ prof.length - 1 ];
  assert.ok( Math.abs( last.x - 5 ) < 1e-6 && Math.abs( last.r ) < 1e-9, 'ends on the axis at the back vertex (+w)' );
  assert.ok( Math.abs( Math.max( ...prof.map( p => p.r ) ) - 40 ) < 1e-9 );
} );

test( 'upperProfile of a rectangle with a curved rim keeps the rim as the top flat piece', () => {
  // a concave-lens-like outline: top edge straight, sides dished
  const outline = [ v( -8, -30 ), v( 8, -30 ), v( 2, 0 ), v( 8, 30 ), v( -8, 30 ), v( -2, 0 ) ];
  const prof = upperProfile( outline );
  const rim = rimExtent( prof );
  assert.equal( rim.r, 30 );
  assert.equal( rim.front, -8 );
  assert.equal( rim.back, 8 );
  assert.ok( Math.abs( prof[ 0 ].x - -2 ) < 1e-9 && Math.abs( prof[ prof.length - 1 ].x - 2 ) < 1e-9 );
} );

test( 'an outline that does not cross the axis twice is refused', () => {
  assert.throws( () => upperProfile( [ v( 0, -5 ), v( 4, -5 ), v( 4, -1 ) ] ) );
} );

test( 'plate width and the picture constants follow PhET (137 x 418 px at 0.25 cm per px, 2 px per cm)', () => {
  assert.equal( PICTURE.w, 68.5 );
  assert.equal( PICTURE.h, 209 );
  assert.equal( PICTURE.tipFromTop, 50 );
  assert.equal( PICTURE_CENTER_BELOW_TIP, 54.5 );
  assert.ok( Math.abs( plateWidth( 68.5, Math.PI / 6 ) - 137 ) < 1e-9 );
} );

test( "the pencil's rows are PhET's PNG: tip on the point of interest, sections in order, inside the 137 x 418 picture", () => {
  assert.equal( PENCIL.tip, PICTURE.tipFromTop / ( 0.25 * 2 ) ); // the tip is the picture's point of interest (100 PNG rows from the top)
  const rows = [ PENCIL.tip, PENCIL.graphite, PENCIL.cone, PENCIL.wood, PENCIL.body, PENCIL.ferrule, PENCIL.end ];
  for ( let i = 1; i < rows.length; i++ ) { assert.ok( rows[ i ] > rows[ i - 1 ], `section ${i} after section ${i - 1}` ); }
  assert.ok( PENCIL.end < 418 );
  assert.ok( PENCIL.graphiteHalf < PENCIL.halfWidth && PENCIL.halfWidth * 2 < 137 );
  // 227 PNG rows at 0.5 view px each: the pencil is 113.5 view px long (135 px at the 1.19 display scale of a 1280 window, the size measured in PhET's own 2D view)
  assert.equal( ( PENCIL.end - PENCIL.tip ) * 0.5, 113.5 );
} );
