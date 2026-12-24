// V14 independent reference for scenes/energy-skate-park/derive.mjs. derive.mjs evaluates PhET's numeric.js spline objects
// in their cubic HERMITE form (knot values + knot slopes). This file builds the reference splines another way and only
// compares values:
//   1. any cubic polynomial is reproduced exactly by Hermite interpolation with its own knot values and slopes;
//   2. a NATURAL cubic spline built here from its second-derivative (moment) equations, a tridiagonal solve that shares
//      no formula with the Hermite form, gives the same curve once its knot slopes are handed to splineAt;
//   3. the sampling of trackCenterline: PhET's own count and range (TrackNode: 20 (n - 1) samples from u = 0 to
//      (n - 1) / n), the ends on the first and last control point, and the layout transform of EnergySkateParkScreenView.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splineAt, trackCenterline, trackParameters, toLayout, MVT } from '../../../scenes/energy-skate-park/derive.mjs';

const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

/** numeric.js-shaped spline from knots, values and slopes (continuous: left and right values / slopes equal). */
const hermiteSpline = ( x, y, k ) => ( { x, yl: y, yr: y, kl: k, kr: k } );

/** Natural cubic spline through (x_i, y_i): moments M_i (second derivatives, M_0 = M_n = 0) by the Thomas algorithm. */
function naturalSpline( x, y ) {
  const n = x.length - 1, h = [], M = new Array( n + 1 ).fill( 0 );
  for ( let i = 0; i < n; i++ ) { h.push( x[ i + 1 ] - x[ i ] ); }
  const a = [], b = [], c = [], d = [];
  for ( let i = 1; i < n; i++ ) {
    a.push( h[ i - 1 ] ); b.push( 2 * ( h[ i - 1 ] + h[ i ] ) ); c.push( h[ i ] );
    d.push( 6 * ( ( y[ i + 1 ] - y[ i ] ) / h[ i ] - ( y[ i ] - y[ i - 1 ] ) / h[ i - 1 ] ) );
  }
  const m = b.length;
  for ( let i = 1; i < m; i++ ) { const w = a[ i ] / b[ i - 1 ]; b[ i ] -= w * c[ i - 1 ]; d[ i ] -= w * d[ i - 1 ]; }
  for ( let i = m - 1; i >= 0; i-- ) { M[ i + 1 ] = ( d[ i ] - ( i < m - 1 ? c[ i ] * M[ i + 2 ] : 0 ) ) / b[ i ]; }
  const value = u => {
    let i = 0; while ( i < n - 1 && u > x[ i + 1 ] ) { i++; }
    const A = x[ i + 1 ] - u, B = u - x[ i ], H = h[ i ];
    return M[ i ] * A ** 3 / ( 6 * H ) + M[ i + 1 ] * B ** 3 / ( 6 * H ) + ( y[ i ] / H - M[ i ] * H / 6 ) * A + ( y[ i + 1 ] / H - M[ i + 1 ] * H / 6 ) * B;
  };
  // slopes at the knots (derivative of the moment form, from the right except at the last knot)
  const slope = j => {
    if ( j < n ) { const H = h[ j ]; return -M[ j ] * H / 2 + ( y[ j + 1 ] - y[ j ] ) / H - ( M[ j + 1 ] - M[ j ] ) * H / 6; }
    const H = h[ n - 1 ]; return M[ n ] * H / 2 + ( y[ n ] - y[ n - 1 ] ) / H - ( M[ n ] - M[ n - 1 ] ) * H / 6;
  };
  return { value, slopes: x.map( ( _, j ) => slope( j ) ) };
}

test( 'splineAt reproduces a cubic polynomial exactly (Hermite interpolation is exact for cubics)', () => {
  const f = u => 1.5 - 4 * u + 7 * u * u - 3 * u ** 3, df = u => -4 + 14 * u - 9 * u * u;
  const x = [ 0, 0.2, 0.45, 0.7, 1 ];
  const s = hermiteSpline( x, x.map( f ), x.map( df ) );
  for ( let k = 0; k <= 200; k++ ) { const u = k / 200; close( splineAt( s, u ), f( u ), 1e-12, `u = ${u}` ); }
} );

test( 'splineAt with natural-spline knot slopes equals the natural cubic spline from the moment equations', () => {
  // the parabola track of the sim: control points (-4, 6), (0, 0), (4, 6) at u = 0, 1/3, 2/3 (x and y separately)
  for ( const [ xs, ys ] of [ [ [ 0, 1 / 3, 2 / 3 ], [ -4, 0, 4 ] ], [ [ 0, 1 / 3, 2 / 3 ], [ 6, 0, 6 ] ],
    [ [ 0, 0.2, 0.4, 0.6, 0.8 ], [ 5, 0.02, 2, 1, 5 ] ] ] ) {
    const nat = naturalSpline( xs, ys );
    const s = hermiteSpline( xs, ys, nat.slopes );
    for ( let k = 0; k <= 400; k++ ) {
      const u = xs[ 0 ] + ( xs[ xs.length - 1 ] - xs[ 0 ] ) * k / 400;
      close( splineAt( s, u ), nat.value( u ), 1e-9, `u = ${u.toFixed( 4 )}` );
    }
    // interpolation: the curve passes through every knot value
    xs.forEach( ( u, i ) => close( splineAt( s, u ), ys[ i ], 1e-12, `knot ${i}` ) );
  }
} );

test( 'trackParameters is PhET\'s sample range: 20 (n - 1) values from 0 to (n - 1) / n', () => {
  for ( const n of [ 3, 5, 7 ] ) {
    const us = trackParameters( n );
    assert.equal( us.length, 20 * ( n - 1 ) );
    close( us[ 0 ], 0, 0, 'first' ); close( us[ us.length - 1 ], ( n - 1 ) / n, 1e-15, 'last' );
    for ( let i = 1; i < us.length; i++ ) { assert.ok( us[ i ] > us[ i - 1 ] ); }
  }
} );

test( 'toLayout and trackCenterline: ends on the first and last control point, MVT of the screen view', () => {
  close( toLayout( { x: 0, y: 0 } ).x, 512, 0, 'origin x' ); close( toLayout( { x: 0, y: 0 } ).y, 618 - 86, 0, 'origin y (earth 86 px)' );
  close( toLayout( { x: 1, y: 1 } ).x - 512, MVT.scale, 1e-12, 'scale x' ); close( 532 - toLayout( { x: 1, y: 1 } ).y, 61.4, 1e-12, 'scale y (y up)' );
  // a 5-point track; knots at u = i / 5 (Track.updateSplines), natural splines in x and y
  const px = [ -4, -2, 0, 2, 4 ], py = [ 5, 0.02, 2, 1, 5 ], u = px.map( ( _, i ) => i / px.length );
  const sx = hermiteSpline( u, px, naturalSpline( u, px ).slopes ), sy = hermiteSpline( u, py, naturalSpline( u, py ).slopes );
  const line = trackCenterline( sx, sy );
  assert.equal( line.length, 80 );
  const first = toLayout( { x: px[ 0 ], y: py[ 0 ] } ), last = toLayout( { x: px[ 4 ], y: py[ 4 ] } );
  close( line[ 0 ].x, first.x, 1e-9, 'first x' ); close( line[ 0 ].y, first.y, 1e-9, 'first y' );
  close( line[ 79 ].x, last.x, 1e-9, 'last x' ); close( line[ 79 ].y, last.y, 1e-9, 'last y' );
  // the knot in the middle (u = 2 / 5) is on the line where its u is sampled exactly: u_i = (4 / 5) i / 79 never hits 2 / 5,
  // so check the curve value there directly through splineAt and the transform
  const mid = toLayout( { x: splineAt( sx, 0.4 ), y: splineAt( sy, 0.4 ) } );
  close( mid.x, 512, 1e-9, 'middle knot x' ); close( mid.y, 532 - 2 * 61.4, 1e-9, 'middle knot y' );
} );
