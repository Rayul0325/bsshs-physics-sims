// Tests of the depth lanes (scenes/faradays-electromagnetic-lab/lanes.mjs) and of the coil wire (coil.mjs) against PhET's strokes.
// Geometry is checked from first principles (circle, Bezier, distances), not by re-running the scene's own formulas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeDepth, rectFootprint, blockedByWire, placeWire, placeCoil, wirePoints, suppliedCoilLift, slabDepth } from '../../../scenes/faradays-electromagnetic-lab/lanes.mjs';
import { coilChains } from '../../../scenes/faradays-electromagnetic-lab/coil.mjs';
import { SHEAR } from '../../../scenes/faradays-electromagnetic-lab/derive.mjs';

test( 'freeDepth: keeps the lane when free, else the nearest free edge inside [lo, hi], ties toward the viewer', () => {
  assert.equal( freeDepth( 0, [], -10 ), 0 );
  assert.equal( freeDepth( 0, [ [ 5, 9 ] ] ), 0 );
  assert.equal( freeDepth( 0, [ [ -3, 10 ] ], -Infinity, Infinity, 0 ), -3 );
  assert.equal( freeDepth( 0, [ [ -10, 10 ] ], -Infinity, Infinity, 0 ), 10, 'tie goes toward the viewer' );
  assert.equal( freeDepth( 0, [ [ -3, 10 ] ], -2, Infinity, 0 ), 10, 'the nearer edge is below the floor' );
  assert.equal( freeDepth( 0, [ [ -3, 4 ], [ 3, 20 ] ], -Infinity, Infinity, 1 ), -4, 'overlapping intervals merge, gap kept' );
  assert.equal( freeDepth( 7, [ [ -50, 50 ] ], 0, 40 ), 7, 'nothing free in [lo, hi]: the lane is kept' );
} );

test( 'coil wire: the 「고정」 picture (x - SHEAR z) lies on PhET\'s Bezier strokes, and every loop point is on the circle y^2 + z^2 = R^2', () => {
  const R = 106, sp = 24, N = 2, ch = coilChains( N, R, sp, 36, 0 );
  // PhET Coil.createCoilSegments, loop 1 (x = 12): lower back segment from (0.25R + x, 0) via (0.35R + x, 1.2R) to (x, R), y down
  const x = 12, bez = t => [ ( 1 - t ) ** 2 * ( 0.25 * R + x ) + 2 * t * ( 1 - t ) * ( 0.35 * R + x ) + t * t * x, 2 * t * ( 1 - t ) * 1.2 * R + t * t * R ];
  const strokes = []; for ( let i = 0; i <= 400; i++ ) { strokes.push( bez( i / 400 ) ); }
  for ( const p of ch.back[ 1 ] ) {
    if ( -p.y < 0 ) { continue; } // the lower half of loop 1's back
    if ( Math.abs( p.y ) <= R ) { assert.ok( Math.abs( Math.hypot( p.y, p.z ) - R ) < 1e-6, 'on the circle' ); }
    const px = p.x - SHEAR * p.z, py = -p.y, d = Math.min( ...strokes.map( s => Math.hypot( s[ 0 ] - px, s[ 1 ] - py ) ) );
    assert.ok( d < 0.6, `picture point off PhET's stroke by ${d.toFixed( 2 )} px` );
  }
  for ( const c of ch.front ) { for ( const p of c ) { assert.ok( p.z >= -1e-9, 'front half toward the viewer' ); } }
  for ( const c of ch.back ) { for ( const p of c ) { assert.ok( p.z <= 1e-9, 'back half away from the viewer' ); } }
  assert.equal( ch.leads.length, 2 );
} );

test( 'coil wire ends lean to the device but keep PhET\'s picture x (they live in an unsheared holder)', () => {
  const R = 106, ch = coilChains( 2, R, 24, 36, 50 );
  const end = ch.leads[ 1 ][ ch.leads[ 1 ].length - 1 ];
  assert.ok( Math.abs( end.z - 50 ) < 1e-9, 'free end at the device depth' );
  assert.ok( Math.abs( end.x - ( 12 + 15 ) ) < 1e-9 && Math.abs( end.y - ( R + 40 ) ) < 1e-9, 'free end where PhET draws it (x + 15, 40 px above the loop)' );
  const start = ch.leads[ 1 ][ 0 ];
  assert.ok( Math.abs( start.z ) < 1e-9 && Math.abs( start.y - R ) < 1e-9, 'joins the loop top at z = 0' );
} );

test( 'a magnet across a coil\'s rim leaves the plane and then touches no wire point; inside the loop it stays in its lane', () => {
  const R = 106, W = 7.6, ch = coilChains( 2, R, 24, 36, 0 );
  const pts = placeCoil( { loop: wirePoints( [ ...ch.back, ...ch.front ] ), leads: wirePoints( ch.leads ) }, { x: 0, y: 0 }, 0, 0 );
  const clearance = ( fp, z, hd ) => { let worst = Infinity; for ( let i = 0; i < pts.length; i += 3 ) { if ( fp.near( pts[ i ], pts[ i + 1 ], 0 ) ) { worst = Math.min( worst, Math.abs( pts[ i + 2 ] - z ) - hd ); } } return worst; };
  const inside = rectFootprint( 0, 0, 125, 25 ), zi = slabDepth( inside, 25, [ pts ], W, [], 0, -150 );
  assert.equal( zi, 0, 'through the middle of the loop: no lift' );
  const rim = rectFootprint( 0, R, 125, 25 ), zr = slabDepth( rim, 25, [ pts ], W, [], 0, -150 );
  assert.ok( Math.abs( zr ) > R, `across the rim the magnet moves past the whole loop (|z| ${Math.abs( zr ).toFixed( 1 )} > R)` );
  assert.ok( clearance( rim, zr, 25 ) >= W, 'and no wire point is within the wire radius of its slab' );
  assert.ok( blockedByWire( rim, 25, pts, W ).length > 0, 'the plane z = 0 is blocked there' );
} );

test( 'placeWire: a lifted coil keeps its 「고정」 picture (x - SHEAR k z is independent of the lift at k = 1)', () => {
  const local = Float32Array.from( [ 10, 20, 30, -5, 0, -40 ] );
  for ( const lift of [ 0, 80, -60 ] ) {
    const w = placeWire( local, { x: 100, y: 50 }, lift, 1 );
    // the coil group is moved by +SHEAR * lift in x, so the stage's shear of the lift cancels: picture = pos.x + x_local - SHEAR * z_local
    assert.ok( Math.abs( w[ 0 ] - ( 100 + 10 - SHEAR * 30 ) ) < 1e-5 && Math.abs( w[ 3 ] - ( 100 - 5 + SHEAR * 40 ) ) < 1e-5 );
    assert.equal( w[ 2 ], lift + 30 );
  }
} );

test( 'suppliedCoilLift answers from the pose alone (the same answer every frame) and its result clears the fixed wire', () => {
  const Rp = 129.9, W = 7.6, cp = coilChains( 2, Rp, 24, 36, 50 );
  const pickup = placeCoil( { loop: wirePoints( [ ...cp.back, ...cp.front ] ), leads: wirePoints( cp.leads ) }, { x: 500, y: 375 }, 0, 0 );
  const pointsFor = t => { const c = coilChains( 4, 50, 16, 36, t ); return { loop: wirePoints( [ ...c.back, ...c.front ] ), leads: wirePoints( c.leads ) }; };
  const battery = pos => [ { x1: pos.x - 60, x2: pos.x + 60, y1: -pos.y + 100, y2: -pos.y + 160, z1: -23, z2: 23 } ];
  for ( const pos of [ { x: 480, y: 375 }, { x: 500, y: 375 }, { x: 420, y: 340 }, { x: 540, y: 460 } ] ) {
    const o = { pointsFor, pos, k: 0, supply: battery( pos ), wire: pickup, solids: [], r: W, lo: -118, supplyLo: -153 };
    const a = suppliedCoilLift( o ), b = suppliedCoilLift( o );
    assert.deepEqual( a, b );
    const em = placeCoil( pointsFor( a.tail ), pos, a.lift, 0 );
    let worst = Infinity; for ( let i = 0; i < em.length; i += 3 ) { for ( let j = 0; j < pickup.length; j += 3 ) { worst = Math.min( worst, Math.hypot( em[ i ] - pickup[ j ], em[ i + 1 ] - pickup[ j + 1 ], em[ i + 2 ] - pickup[ j + 2 ] ) ); } }
    assert.ok( worst >= 2 * W - 1e-6, `wire centre lines ${worst.toFixed( 1 )} px apart at ${JSON.stringify( pos )}` );
  }
  // centred in the pickup coil the electromagnet stays inside the ring (lift 0) and only its battery leaves the ring's depth
  const c = suppliedCoilLift( { pointsFor, pos: { x: 500, y: 375 }, k: 0, supply: battery( { x: 500, y: 375 } ), wire: pickup, solids: [], r: W, lo: -118, supplyLo: -153 } );
  assert.equal( c.lift, 0 ); assert.ok( Math.abs( c.tail ) > Rp * 0.5, `battery moved by ${c.tail}` );
} );
