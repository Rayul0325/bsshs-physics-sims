// The depth-lane placement of scenes/bending-light/lane.mjs, checked against a hand-written pinhole camera (the kit's fixed
// camera: at (0, 0, D) looking down -z, D = H / (2 tan(fov/2)), 1 world unit per CSS px on the z = 0 plane, world y up).
// Claim: the art plane (local z = 0) of an object placed at ANY lane projects exactly onto the 2D node, for any node matrix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laneElements } from '../../../scenes/bending-light/lane.mjs';

const apply = ( m, [ x, y, z ] ) => [ m[ 0 ] * x + m[ 1 ] * y + m[ 2 ] * z + m[ 3 ], m[ 4 ] * x + m[ 5 ] * y + m[ 6 ] * z + m[ 7 ], m[ 8 ] * x + m[ 9 ] * y + m[ 10 ] * z + m[ 11 ] ];
/** Pinhole projection of a world point to display px (origin top-left, y down). */
const project = ( [ x, y, z ], W, H, fovDeg ) => { const D = H / ( 2 * Math.tan( fovDeg * Math.PI / 360 ) ); return [ W / 2 + x * D / ( D - z ), H / 2 - y * D / ( D - z ) ]; };
const rand = ( () => { let a = 12345; return () => { a = ( a * 1664525 + 1013904223 ) % 4294967296; return a / 4294967296; }; } )();

test( 'the art plane of a laned object lands on the 2D node: random node matrices, window sizes and lanes', () => {
  for ( let i = 0; i < 400; i++ ) {
    const W = 300 + rand() * 1500, H = 300 + rand() * 1000, s = 0.4 + rand() * 2, a = ( rand() - 0.5 ) * 6.28;
    const G = { m00: s * Math.cos( a ), m01: -s * Math.sin( a ), m02: rand() * W, m10: s * Math.sin( a ), m11: s * Math.cos( a ), m12: rand() * H };
    const lane = -300 + rand() * 330, fov = 24;
    const m = laneElements( G, W, H, fov, lane );
    const u = ( rand() - 0.5 ) * 800, v = ( rand() - 0.5 ) * 800;
    const [ sx, sy ] = project( apply( m, [ u, v, 0 ] ), W, H, fov );
    const want = [ G.m00 * u + G.m01 * v + G.m02, G.m10 * u + G.m11 * v + G.m12 ];
    assert.ok( Math.hypot( sx - want[ 0 ], sy - want[ 1 ] ) < 1e-6, `lane ${lane}: (${sx}, ${sy}) vs ${want}` );
  }
} );

test( 'a lane is a real depth: world z of the art plane is s * lane and the thickness scales with k * s', () => {
  const G = { m00: 1.46, m01: 0, m02: 30, m10: 0, m11: 1.46, m12: 0 }, W = 1280, H = 800, fov = 24;
  const D = H / ( 2 * Math.tan( fov * Math.PI / 360 ) );
  const m = laneElements( G, W, H, fov, -40 );
  assert.ok( Math.abs( apply( m, [ 0, 0, 0 ] )[ 2 ] - 1.46 * -40 ) < 1e-9 );
  const k = ( D + 1.46 * 40 ) / D;
  assert.ok( Math.abs( apply( m, [ 0, 0, -10 ] )[ 2 ] - ( 1.46 * -40 - 10 * k * 1.46 ) ) < 1e-9 );
} );

test( 'two lanes never touch when their layout-px gap is larger than the thickness (any node scale)', () => {
  for ( const s of [ 0.5, 1, 1.46, 2.1 ] ) {
    const G = { m00: s, m01: 0, m02: 640, m10: 0, m11: s, m12: 400 };
    const front = laneElements( G, 1280, 800, 24, -20 ), back = laneElements( G, 1280, 800, 24, -20 - 18 );
    const zBackFront = apply( back, [ 0, 0, 0 ] )[ 2 ], thickness = 16; // layout px of the object behind: its front face is at z = 0 locally, it extends -16
    const frontOfBack = zBackFront, rearOfFront = apply( front, [ 0, 0, -thickness ] )[ 2 ];
    assert.ok( rearOfFront > frontOfBack, `s ${s}: the rear of the front lane (${rearOfFront}) must lie in front of the back lane's art plane (${frontOfBack})` );
  }
} );
