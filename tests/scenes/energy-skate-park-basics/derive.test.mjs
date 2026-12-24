// Independent checks of scenes/energy-skate-park-basics/derive.mjs splineAt (the evaluation of a track spline in numeric.js
// Hermite form): theory of cubic Hermite interpolation and a natural cubic spline solved here from scratch (second-derivative form,
// dense Gaussian elimination), not from PhET's or numeric.js's code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splineAt } from '../../../scenes/energy-skate-park-basics/derive.mjs';

/** Hermite data of a function at knots: values and slopes (left = right for a smooth function). */
const hermite = ( knots, f, df ) => ( { x: knots, yl: knots.map( f ), yr: knots.map( f ), kl: knots.map( df ), kr: knots.map( df ) } );

test( 'cubic Hermite interpolation reproduces every cubic polynomial exactly', () => {
  const p = t => 1.5 - 2 * t + 0.7 * t * t + 3.1 * t * t * t, dp = t => -2 + 1.4 * t + 9.3 * t * t;
  const s = hermite( [ 0, 0.25, 0.4, 0.75, 1 ], p, dp );
  for ( let i = 0; i <= 200; i++ ) { const t = i / 200; assert.ok( Math.abs( splineAt( s, t ) - p( t ) ) < 1e-12, `t=${t}` ); }
} );

test( 'passes through the knot values and keeps the end segment beyond the knots', () => {
  const s = hermite( [ 0, 1 / 3, 2 / 3 ], t => Math.sin( 4 * t ), t => 4 * Math.cos( 4 * t ) );
  s.x.forEach( ( t, i ) => assert.ok( Math.abs( splineAt( s, t ) - s.yl[ i ] ) < 1e-15 ) );
  // beyond the last knot the last segment's cubic continues (numeric.js does the same)
  const c = t => 2 * t * t * t - t, dc = t => 6 * t * t - 1, q = hermite( [ 0, 0.5, 1 ], c, dc );
  assert.ok( Math.abs( splineAt( q, 1.2 ) - c( 1.2 ) ) < 1e-12 );
} );

/** Natural cubic spline through (t_i, y_i), solved in second-derivative form with dense Gaussian elimination. */
function naturalSpline( t, y ) {
  const n = t.length, h = t.slice( 1 ).map( ( v, i ) => v - t[ i ] );
  const A = Array.from( { length: n }, () => new Array( n + 1 ).fill( 0 ) );
  A[ 0 ][ 0 ] = 1; A[ n - 1 ][ n - 1 ] = 1; // M_0 = M_n-1 = 0
  for ( let i = 1; i < n - 1; i++ ) {
    A[ i ][ i - 1 ] = h[ i - 1 ]; A[ i ][ i ] = 2 * ( h[ i - 1 ] + h[ i ] ); A[ i ][ i + 1 ] = h[ i ];
    A[ i ][ n ] = 6 * ( ( y[ i + 1 ] - y[ i ] ) / h[ i ] - ( y[ i ] - y[ i - 1 ] ) / h[ i - 1 ] );
  }
  for ( let c = 0; c < n; c++ ) { // elimination with partial pivoting
    let piv = c; for ( let r = c + 1; r < n; r++ ) { if ( Math.abs( A[ r ][ c ] ) > Math.abs( A[ piv ][ c ] ) ) { piv = r; } }
    [ A[ c ], A[ piv ] ] = [ A[ piv ], A[ c ] ];
    for ( let r = 0; r < n; r++ ) { if ( r !== c ) { const f = A[ r ][ c ] / A[ c ][ c ]; for ( let k = c; k <= n; k++ ) { A[ r ][ k ] -= f * A[ c ][ k ]; } } }
  }
  const M = A.map( ( row, i ) => row[ n ] / row[ i ] );
  const seg = v => { let i = 0; while ( i < n - 2 && v > t[ i + 1 ] ) { i++; } return i; };
  const at = v => { const i = seg( v ), a = t[ i + 1 ] - v, b = v - t[ i ]; return M[ i ] * a ** 3 / ( 6 * h[ i ] ) + M[ i + 1 ] * b ** 3 / ( 6 * h[ i ] ) + ( y[ i ] / h[ i ] - M[ i ] * h[ i ] / 6 ) * a + ( y[ i + 1 ] / h[ i ] - M[ i + 1 ] * h[ i ] / 6 ) * b; };
  const slope = ( v, i ) => { const a = t[ i + 1 ] - v, b = v - t[ i ]; return -M[ i ] * a * a / ( 2 * h[ i ] ) + M[ i + 1 ] * b * b / ( 2 * h[ i ] ) - ( y[ i ] / h[ i ] - M[ i ] * h[ i ] / 6 ) + ( y[ i + 1 ] / h[ i ] - M[ i + 1 ] * h[ i ] / 6 ); };
  const k = t.map( ( v, i ) => slope( v, Math.min( i, n - 2 ) ) );
  return { at, k };
}

test( 'evaluates a natural cubic spline (PhET double-well control points, Track.updateSplines knots i / n) to 1e-12', () => {
  // the energy-skate-park-basics double well: control points (-4,5) (-2,0.017) (0,2) (2,1) (4,5) at u = 0, 0.2, 0.4, 0.6, 0.8
  const u = [ 0, 0.2, 0.4, 0.6, 0.8 ], ys = [ 5, 0.017, 2, 1, 5 ];
  const ref = naturalSpline( u, ys );
  const s = { x: u, yl: ys, yr: ys, kl: ref.k, kr: ref.k };
  for ( let i = 0; i <= 160; i++ ) { const t = 0.8 * i / 160; assert.ok( Math.abs( splineAt( s, t ) - ref.at( t ) ) < 1e-12, `u=${t}` ); }
} );

test( 'parabola track: x(u) is linear (natural spline of evenly spaced -4, 0, 4) and y(u) has its minimum 0 at the middle knot', () => {
  const u = [ 0, 1 / 3, 2 / 3 ];
  const sx = naturalSpline( u, [ -4, 0, 4 ] ), sy = naturalSpline( u, [ 6, 0, 6 ] );
  const X = { x: u, yl: [ -4, 0, 4 ], yr: [ -4, 0, 4 ], kl: sx.k, kr: sx.k }, Y = { x: u, yl: [ 6, 0, 6 ], yr: [ 6, 0, 6 ], kl: sy.k, kr: sy.k };
  assert.ok( Math.abs( splineAt( X, 1 / 6 ) + 2 ) < 1e-12 );
  assert.ok( Math.abs( splineAt( Y, 1 / 3 ) ) < 1e-15 );
  for ( let i = 1; i < 40; i++ ) { const t = 2 / 3 * i / 40; assert.ok( splineAt( Y, t ) >= -1e-12, 'the parabola never dips below its lowest control point' ); }
} );

test( 'characterKind: PhET picture widths (six people 180 or 181 px, cat and dog 240 px) split into people and animals', async () => {
  const { characterKind } = await import( '../../../scenes/energy-skate-park-basics/derive.mjs' );
  for ( const w of [ 180, 181 ] ) { assert.equal( characterKind( w ), 'person' ); }
  assert.equal( characterKind( 240 ), 'animal' );
} );
