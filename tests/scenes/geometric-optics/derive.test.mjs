// Independent checks of scenes/geometric-optics/derive.mjs: the table of adapters/geometric-optics/cases.json (worked by hand there from
// the lensmaker and mirror equations), the defining identity 1/a + 1/b = 1/f over a grid, the symmetry a <-> b, and the limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageDistance } from '../../../scenes/geometric-optics/derive.mjs';

const near = ( a, b, tol = 1e-4 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );

test( 'imageDistance reproduces the hand-worked table (convex/concave lens, concave/convex mirror)', () => {
  // [ f, a, b ] from adapters/geometric-optics/cases.json: f = R / (2 (n - 1)) for lenses, f = R / 2 for mirrors
  for ( const [ f, a, b ] of [ [ 80, 200, 133.3333 ], [ 75, 100, 300 ], [ 80, 40, -80 ], [ -80, 120, -48 ], [ 90, 150, 225 ], [ -90, 150, -56.25 ] ] ) {
    near( imageDistance( f, a ), b );
  }
} );

test( 'the defining identity 1/a + 1/b = 1/f holds on a grid of real objects', () => {
  for ( const f of [ -120, -75, -40, 40, 75, 120 ] ) {
    for ( let a = 40; a <= 600; a += 37 ) {
      if ( Math.abs( a - f ) < 1e-9 ) { continue; }
      const b = imageDistance( f, a );
      near( 1 / a + 1 / b, 1 / f, 1e-12 );
    }
  }
} );

test( 'object and image are interchangeable (a <-> b) and a distant object images at the focal point', () => {
  near( imageDistance( 80, imageDistance( 80, 200 ) ), 200 );
  near( imageDistance( 80, 1e9 ), 80, 1e-3 );
  near( imageDistance( -80, 1e9 ), -80, 1e-3 );
} );

test( 'object at the focal point has its image at infinity; a diverging element never gives a real image', () => {
  assert.equal( imageDistance( 80, 80 ), Infinity );
  for ( let a = 40; a < 800; a += 40 ) { assert.ok( imageDistance( -60, a ) < 0 ); }
  for ( let a = 90; a < 800; a += 40 ) { assert.ok( imageDistance( 80, a ) > 0 ); }
  for ( let a = 10; a < 80; a += 10 ) { assert.ok( imageDistance( 80, a ) < 0 ); }
} );

test( 'a non-finite input gives NaN, not a made-up position', () => {
  assert.ok( Number.isNaN( imageDistance( NaN, 100 ) ) );
  assert.ok( Number.isNaN( imageDistance( 80, Infinity ) ) );
} );
