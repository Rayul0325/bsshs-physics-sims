// Independent checks of scenes/masses-and-springs-basics/derive.mjs springCoil (the 3D spring's centre line over the model
// spring's length). Reference facts, computed here without the function's own formulas:
//  - a circular helix of radius R, height H and n turns has length sqrt( (2 pi R n)^2 + H^2 ) (unrolled onto a cylinder it is the
//    hypotenuse of a right triangle), so the polyline's length must approach it from below;
//  - the turns are counted from the unwrapped azimuth atan2(x, z) of the points, the radius from their distance to the axis;
//  - the coil sits where PhET's 2D path puts it (read from the built sim at the default 198.5 px length: the coil's first point
//    (-10, 0) and last point (-183.5, 0) are back crossings of loops drawn with half-height 26 / 4 = 6.5 px, so the helix centre
//    runs from 3.5 px above the bottom end to 21.5 px under the top end); PhET's path fitted here as x(a) = -3.5 - 6.5 cos a - k a
//    through (-10, 0) and (-7.1, -26) gives k = 3.6 / (pi / 2), a pitch of 2 pi k = 14.4 px, the helix's 173.5 / 12 = 14.46 px;
//  - two turns of a wire of radius w never cross when the pitch is at least 2w (the closest points of adjacent turns are one
//    pitch apart along the axis), and PhET's 12 loops are kept whenever they fit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { springCoil, PHET_SPRING } from '../../../scenes/masses-and-springs-basics/derive.mjs';

const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );
const polyLength = pts => pts.slice( 1 ).reduce( ( s, p, i ) => s + Math.hypot( p.x - pts[ i ].x, p.y - pts[ i ].y, p.z - pts[ i ].z ), 0 );
const turns = pts => {
  let total = 0, prev = Math.atan2( pts[ 0 ].x, pts[ 0 ].z );
  for ( const p of pts.slice( 1 ) ) { const a = Math.atan2( p.x, p.z ); let d = a - prev; while ( d > Math.PI ) { d -= 2 * Math.PI; } while ( d < -Math.PI ) { d += 2 * Math.PI; } total += d; prev = a; }
  return total / ( 2 * Math.PI );
};

test( 'PhET default spring (198.5 px, wire 1.5 px): 12 turns of radius 26 where PhET draws them', () => {
  const c = springCoil( { length: 198.5, radius: 26, wire: 1.5 } );
  assert.equal( c.loops, 12 );
  close( turns( c.points ), 12, 1e-9, 'turns' );
  for ( const p of c.points ) { close( Math.hypot( p.x, p.z ), 26, 1e-9, 'radius' ); }
  close( c.points[ 0 ].y, 3.5, 1e-12, 'first back crossing: drawn at 3.5 + 6.5 = 10 px above the bottom end' );
  close( c.points[ c.points.length - 1 ].y, 198.5 - 21.5, 1e-12, 'last back crossing: drawn 21.5 - 6.5 = 15 px under the top end' );
  close( c.pitch, 2 * Math.PI * 3.6 / ( Math.PI / 2 ), 0.1, 'pitch of PhET\'s fitted path' );
  assert.ok( c.points.every( ( p, i ) => i === 0 || p.y > c.points[ i - 1 ].y ), 'the coil climbs monotonically' );
} );

test( 'length of the polyline approaches the helix length sqrt((2 pi R n)^2 + H^2)', () => {
  for ( const [ L, R, w ] of [ [ 198.5, 26, 1.5 ], [ 420, 26, 3 ], [ 120, 20, 0.5 ] ] ) {
    const c = springCoil( { length: L, radius: R, wire: w, segments: 400 } );
    const H = c.y1 - c.y0, exact = Math.hypot( 2 * Math.PI * R * c.loops, H ), got = polyLength( c.points );
    assert.ok( got <= exact + 1e-9, 'a chord is never longer than its arc' );
    close( got / exact, 1, 2e-5, `length L=${L}` );
  }
} );

test( 'stretching changes the pitch, never the number of turns or the radius', () => {
  const rest = springCoil( { length: 198.5, radius: 26, wire: 1.5, restLength: 198.5 } );
  const long = springCoil( { length: 486, radius: 26, wire: 1.5, restLength: 198.5 } );
  assert.equal( long.loops, rest.loops );
  close( long.pitch / rest.pitch, ( 486 - 25 ) / ( 198.5 - 25 ), 1e-12, 'pitch scales with the coil height' );
  close( turns( long.points ), rest.loops, 1e-9, 'turns' );
} );

test( 'a thick wire (stiff spring) gives a closed coil at the natural length: adjacent turns touch, never cross', () => {
  for ( const thickness of [ 1.5, 3, 10, 15, 22.5, 30 ] ) { // PhET thickness = k / 2 for k = 3 .. 60 N/m
    const w = thickness / 2, c = springCoil( { length: 198.5, radius: 26, wire: w, restLength: 198.5 } );
    assert.ok( c.pitch >= 2 * w - 1e-9, `pitch ${c.pitch} >= wire diameter ${2 * w}` );
    assert.ok( c.loops <= PHET_SPRING.loops && c.loops >= 2 );
    const span = 198.5 - 21.5 - 3.5;
    if ( 2 * w * PHET_SPRING.loops <= span ) { assert.equal( c.loops, PHET_SPRING.loops, 'PhET loops kept when they fit' ); }
    else { assert.ok( ( c.loops + 1 ) * 2 * w > span, 'no further loop would fit' ); }
  }
} );
