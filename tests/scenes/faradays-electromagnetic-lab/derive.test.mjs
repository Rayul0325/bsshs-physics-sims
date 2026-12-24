// Independent tests of scenes/faradays-electromagnetic-lab/derive.mjs: closed-form geometry, not the same formulas re-typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coilLoopCenters, electronOnWire, lampGlow, SHEAR } from '../../../scenes/faradays-electromagnetic-lab/derive.mjs';

test( 'coilLoopCenters: N loops, equal spacing, centred on the origin (PhET Coil: xStart = -spacing (N-1) / 2)', () => {
  for ( const [ n, sp ] of [ [ 1, 24 ], [ 2, 24 ], [ 3, 24 ], [ 4, 16 ], [ 4, 24 ] ] ) {
    const xs = coilLoopCenters( n, sp );
    assert.equal( xs.length, n );
    assert.ok( Math.abs( xs.reduce( ( a, b ) => a + b, 0 ) ) < 1e-9, 'symmetric about the origin' );
    for ( let i = 1; i < n; i++ ) { assert.ok( Math.abs( xs[ i ] - xs[ i - 1 ] - sp ) < 1e-9 ); }
  }
  assert.deepEqual( coilLoopCenters( 1, 24 ), [ 0 ] );
  assert.deepEqual( coilLoopCenters( 2, 24 ), [ -12, 12 ] ); // table: two loops of the pickup coil (spacing 16 + 8)
  assert.deepEqual( coilLoopCenters( 4, 16 ), [ -24, -8, 8, 24 ] ); // table: the electromagnet (tight winding, spacing 16)
} );

test( 'electronOnWire: round trip through the picture projection x = X - SHEAR * z, and the point lies on the loop circle', () => {
  const R = 106, centers = coilLoopCenters( 2, 24 );
  for ( const fg of [ true, false ] ) {
    for ( let deg = 5; deg < 180; deg += 10 ) {
      const phi = deg * Math.PI / 180;
      const y = -R * Math.cos( phi ), z = ( fg ? 1 : -1 ) * R * Math.sin( phi ); // independent parametrisation of the circle
      const X = centers[ 1 ];
      const picture = { x: X - SHEAR * z, y }; // what the 2D art draws for that wire point
      const w = electronOnWire( picture, fg, { R, centers } );
      assert.ok( Math.abs( w.y - y ) < 1e-9 );
      assert.ok( Math.abs( w.z - z ) < 1e-9, `depth ${w.z} vs ${z}` );
      assert.ok( Math.abs( Math.hypot( w.y, w.z ) - R ) < 1e-9, 'on the circle' );
      if ( fg ) { assert.ok( Math.abs( w.x - X ) < 1e-9, 'front half: in the plane of its loop' ); }
      assert.ok( Math.abs( Math.hypot( w.ny, w.nz ) - 1 ) < 1e-9, 'unit outward normal' );
    }
  }
  const tail = electronOnWire( { x: 30, y: -R - 20 }, true, { R, centers } );
  assert.deepEqual( [ tail.x, tail.y, tail.z ], [ 30, -R - 20, 0 ], 'wire ends are in the plane z = 0' );
} );

test( 'lampGlow: zero when off, proportional to brightness, clamped', () => {
  assert.deepEqual( lampGlow( 0 ), { emissive: 0, halo: 0, light: 0 } );
  const a = lampGlow( 0.25 ), b = lampGlow( 0.5 ), c = lampGlow( 1 );
  for ( const k of [ 'emissive', 'halo', 'light' ] ) {
    assert.ok( a[ k ] < b[ k ] && b[ k ] < c[ k ] );
    assert.ok( Math.abs( b[ k ] - 2 * a[ k ] ) < 1e-9 && Math.abs( c[ k ] - 2 * b[ k ] ) < 1e-9, 'proportional' );
  }
  assert.deepEqual( lampGlow( 7 ), lampGlow( 1 ) );
  assert.deepEqual( lampGlow( -1 ), lampGlow( 0 ) );
} );
