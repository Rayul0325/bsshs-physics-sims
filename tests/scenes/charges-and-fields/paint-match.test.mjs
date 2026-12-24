// The colour solve of scenes/charges-and-fields/paint-match.mjs: PhET's paint averaged over a ball's body, and the albedo (plus,
// where needed, emission) whose rendered screen mean — clipped and sRGB-encoded per pixel, as the canvas shows it — equals it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradientMeanSrgb, solveAlbedo, emissionFor, screenMean, bodyMask, discMask, srgbToLinear, linearToSrgb } from '../../../scenes/charges-and-fields/paint-match.mjs';

const NEG = [ { ratio: 0, rgb: [ 79, 207, 255 ] }, { ratio: 0.5, rgb: [ 44, 190, 245 ] }, { ratio: 1, rgb: [ 0, 169, 232 ] } ]; // PhET's -1 nC charge

test( 'srgb transfer round-trips', () => {
  for ( const v of [ 0, 0.002, 0.04, 0.2, 0.5, 0.93, 1 ] ) { assert.ok( Math.abs( linearToSrgb( srgbToLinear( v ) ) - v ) < 1e-9 ); }
} );

test( 'bodyMask: the four diagonal sectors inside 0.85 R (no sign bars, no rim)', () => {
  assert.equal( bodyMask( 0, 0 ), false );        // centre: under the sign
  assert.equal( bodyMask( 0.5, 0.1 ), false );    // the horizontal bar
  assert.equal( bodyMask( 0.1, 0.5 ), false );    // the vertical bar
  assert.equal( bodyMask( 0.65, 0.65 ), false );  // r = 0.92: the rim
  assert.equal( bodyMask( 0.4, -0.4 ), true );
} );

test( 'gradientMeanSrgb: a flat gradient is its colour; PhET\'s charge gradient equals an independent polar integration', () => {
  const flat = gradientMeanSrgb( [ { ratio: 0, rgb: [ 10, 20, 30 ] }, { ratio: 1, rgb: [ 10, 20, 30 ] } ], 2.4, 12, 12 );
  flat.forEach( ( v, k ) => assert.ok( Math.abs( v * 255 - [ 10, 20, 30 ][ k ] ) < 1e-9 ) );
  // independent: polar sampling (r, theta) weighted by r, same mask, colour interpolated by hand
  const col = r => { const t = Math.min( 1, Math.max( 0, ( r - 2.4 ) / 9.6 ) ); const [ a, b, u ] = t < 0.5 ? [ NEG[ 0 ], NEG[ 1 ], t / 0.5 ] : [ NEG[ 1 ], NEG[ 2 ], ( t - 0.5 ) / 0.5 ]; return a.rgb.map( ( v, k ) => v + ( b.rgb[ k ] - v ) * u ); };
  const sum = [ 0, 0, 0 ]; let w = 0;
  for ( let i = 0; i < 600; i++ ) {
    for ( let j = 0; j < 720; j++ ) {
      const r = ( i + 0.5 ) / 600, th = ( j + 0.5 ) / 720 * 2 * Math.PI, x = r * Math.cos( th ), y = r * Math.sin( th );
      if ( !bodyMask( x, y ) ) { continue; }
      const c = col( r * 12 ); for ( let k = 0; k < 3; k++ ) { sum[ k ] += c[ k ] * r; } w += r;
    }
  }
  const mean = gradientMeanSrgb( NEG, 2.4, 12, 12 );
  mean.forEach( ( v, k ) => assert.ok( Math.abs( v * 255 - sum[ k ] / w ) < 0.6, `channel ${k}: ${v * 255} vs ${sum[ k ] / w}` ) );
  // and it lies between the inner and the outer stop
  mean.forEach( ( v, k ) => assert.ok( v * 255 <= NEG[ 0 ].rgb[ k ] + 1e-9 && v * 255 >= NEG[ 2 ].rgb[ k ] - 1e-9 ) );
} );

/** A synthetic lit ball, one channel: pixels with a white-paint response from 0.3 to 1.8 (a highlight that clips) and a small sheen. */
const ball = () => { const S = [], W = []; for ( let i = 0; i < 200; i++ ) { const e = 0.3 + 1.5 * ( i / 199 ) ** 3, s = 0.01 + 0.04 * ( i / 199 ) ** 6; S.push( s ); W.push( s + e ); } return { S, W }; };

test( 'solveAlbedo: the screen mean of the solved albedo hits the target, with the highlight clipped per pixel', () => {
  const { S, W } = ball();
  for ( const t of [ 0.15, 0.5, 0.72 ] ) {
    const r = solveAlbedo( [ t, t, t ], [ S, S, S ], [ W, W, W ] );
    assert.ok( r.error < 0.05, `error ${r.error}` );
    assert.ok( Math.abs( screenMean( r.albedo[ 0 ], S, W ) - t ) * 255 < 0.05 );
  }
  // the clip matters: an unclipped linear mean would pick a darker paint than the screen needs
  const t = 0.72, r = solveAlbedo( [ t, t, t ], [ S, S, S ], [ W, W, W ] );
  const mean = a => S.reduce( ( m, s, i ) => m + linearToSrgb( a * ( W[ i ] - s ) + s ), 0 ) / S.length; // no clamp
  assert.ok( mean( r.albedo[ 0 ] ) - t > 0.01, 'the unclipped mean of the solved paint overshoots: clipping is what the solve accounts for' );
} );

test( 'solveAlbedo: unreachable targets clamp to 0 / 1 and report the error', () => {
  const { S, W } = ball();
  const dark = solveAlbedo( [ 0, 0, 0 ], [ S, S, S ], [ W, W, W ] );
  assert.deepEqual( dark.albedo, [ 0, 0, 0 ] );
  assert.ok( dark.error > 1, 'the sheen alone is brighter than black' );
  const dim = W.map( w => w * 0.3 ), bright = solveAlbedo( [ 1, 1, 1 ], [ S, S, S ], [ dim, dim, dim ] );
  assert.deepEqual( bright.albedo, [ 1, 1, 1 ] );
} );

test( 'emissionFor: only the channels a white paint cannot reach glow, and then just enough', () => {
  const { S, W } = ball(), dim = W.map( w => w * 0.35 );
  const t = [ 1, 0.6, 0 ];
  const e = emissionFor( t, [ S, S, S ], [ dim, W, W ] );
  assert.ok( e[ 0 ] > 0 && e[ 1 ] === 0 && e[ 2 ] === 0 );
  const r = solveAlbedo( t, [ S, S, S ], [ dim, W, W ], e );
  assert.ok( Math.abs( r.out[ 0 ] - 1 ) * 255 < 0.5, `red ${r.out[ 0 ] * 255}` );
  assert.ok( Math.abs( r.out[ 1 ] - 0.6 ) * 255 < 0.05 );
} );

test( 'discMask: the whole disc inside 0.85 R, centre included (a plain ball such as the E-field sensor), no rim', () => {
  assert.equal( discMask( 0, 0 ), true );         // the centre highlight counts
  assert.equal( discMask( 0.5, 0.1 ), true );
  assert.equal( discMask( 0.65, 0.65 ), false );  // r = 0.92: the rim
  for ( const [ x, y ] of [ [ 0.4, -0.4 ], [ -0.3, 0.6 ] ] ) { assert.equal( discMask( x, y ), true ); assert.ok( !bodyMask( x, y ) || discMask( x, y ) ); } // bodyMask is a subset
} );
