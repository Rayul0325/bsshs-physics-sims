// Independent tests of scenes/magnets-and-electromagnets/derive.mjs: closed-form geometry, not the same formulas re-typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coilLoopCenters, electronOnWire, SHEAR } from '../../../scenes/magnets-and-electromagnets/derive.mjs';

test( 'coilLoopCenters: N loops, equal spacing, centred on the origin (PhET Coil: xStart = -spacing (N-1) / 2)', () => {
  for ( const [ n, sp ] of [ [ 1, 24 ], [ 2, 24 ], [ 3, 24 ], [ 4, 16 ], [ 4, 24 ] ] ) {
    const xs = coilLoopCenters( n, sp );
    assert.equal( xs.length, n );
    assert.ok( Math.abs( xs.reduce( ( a, b ) => a + b, 0 ) ) < 1e-9, 'symmetric about the origin' );
    for ( let i = 1; i < n; i++ ) { assert.ok( Math.abs( xs[ i ] - xs[ i - 1 ] - sp ) < 1e-9 ); }
  }
  assert.deepEqual( coilLoopCenters( 1, 24 ), [ 0 ] );
  assert.deepEqual( coilLoopCenters( 4, 16 ), [ -24, -8, 8, 24 ] ); // table: this sim's electromagnet, 4 loops (Coil wireWidth 16 + loopSpacing 0, read from the build)
} );

test( 'electronOnWire: round trip through the picture projection x = X - SHEAR * z, and the point lies on the loop circle', () => {
  const R = 50, centers = coilLoopCenters( 4, 16 ); // the electromagnet: loop radius 50, 4 loops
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
