// Independent checks of scenes/geometric-optics-basics/derive.mjs: a table worked by hand from the thin-lens equation, the defining identity
// 1/a + 1/b = 1/f over a grid, the symmetry a <-> b, the limits, and PhET's nearly plane mirror (f = 100000 cm: the image as far behind as the object is in front).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageDistance } from '../../../scenes/geometric-optics-basics/derive.mjs';

const near = ( a, b, tol = 1e-4 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );

test( 'imageDistance reproduces a hand-worked table over the basics focal-length range (40..120 cm)', () => {
  // b = f a / (a - f): f 80, a 170 -> 13600 / 90 = 151.1111 (the sim's start state); f 40, a 120 -> 60; f 120, a 200 -> 300; f 80, a 60 -> -240 (virtual)
  for ( const [ f, a, b ] of [ [ 80, 170, 151.1111 ], [ 40, 120, 60 ], [ 120, 200, 300 ], [ 80, 60, -240 ], [ 50, 100, 100 ] ] ) {
    near( imageDistance( f, a ), b );
  }
} );

test( 'the defining identity 1/a + 1/b = 1/f holds on a grid of real objects', () => {
  for ( const f of [ 40, 60, 80, 100, 120 ] ) {
    for ( let a = 30; a <= 600; a += 37 ) {
      if ( Math.abs( a - f ) < 1e-9 ) { continue; }
      near( 1 / a + 1 / imageDistance( f, a ), 1 / f, 1e-12 );
    }
  }
} );

test( 'object and image are interchangeable (a <-> b) and a distant object images at the focal point', () => {
  near( imageDistance( 80, imageDistance( 80, 200 ) ), 200 );
  near( imageDistance( 80, 1e9 ), 80, 1e-3 );
} );

test( 'object at the focal point has its image at infinity; inside F the image is virtual, outside F real', () => {
  assert.equal( imageDistance( 80, 80 ), Infinity );
  for ( let a = 90; a < 800; a += 40 ) { assert.ok( imageDistance( 80, a ) > 0 ); }
  for ( let a = 10; a < 80; a += 10 ) { assert.ok( imageDistance( 80, a ) < 0 ); }
} );

test( 'a plane mirror (PhET: f = 100000 cm) puts a virtual image as far behind it as the object is in front', () => {
  for ( const a of [ 50, 170, 300 ] ) { near( imageDistance( 100000, a ), -a, a * a / 1e5 * 1.01 ); }
  near( imageDistance( 100000, 170 ), -170.28949, 1e-4 ); // the value the sim reads out at its start state
} );

test( 'a non-finite input gives NaN, not a made-up position', () => {
  assert.ok( Number.isNaN( imageDistance( NaN, 100 ) ) );
  assert.ok( Number.isNaN( imageDistance( 80, Infinity ) ) );
} );
