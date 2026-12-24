// V14 independent reference for scenes/models-of-the-hydrogen-atom/derive.mjs. derive.mjs reproduces the sim's recurrence for the radial
// function and a recurrence for the Legendre function. This file compares them with the TEXTBOOK closed forms of the hydrogen atom
// (explicit R_nl and Y_lm formulas, written out by hand below), checks node positions, normalisation and the sampled cloud's
// radial / angular / projected distributions against those closed forms, and the de Broglie standing wave against 2 pi r = n lambda.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hydrogen, sampleOrbital, standingWaveAmplitude, standingWaveWavelengths, PHET_ORBIT_RADII, MODEL_BOX_SIDE } from '../../../scenes/models-of-the-hydrogen-atom/derive.mjs';

/** Textbook radial functions R_nl(r) (normalised, a0 = a), n <= 4. */
const TEXTBOOK = {
  '1,0': ( r, a ) => 2 * a ** -1.5 * Math.exp( -r / a ),
  '2,0': ( r, a ) => ( 1 / ( 2 * Math.SQRT2 ) ) * a ** -1.5 * ( 2 - r / a ) * Math.exp( -r / ( 2 * a ) ),
  '2,1': ( r, a ) => ( 1 / ( 2 * Math.sqrt( 6 ) ) ) * a ** -1.5 * ( r / a ) * Math.exp( -r / ( 2 * a ) ),
  '3,0': ( r, a ) => ( 2 / ( 81 * Math.sqrt( 3 ) ) ) * a ** -1.5 * ( 27 - 18 * r / a + 2 * ( r / a ) ** 2 ) * Math.exp( -r / ( 3 * a ) ),
  '3,1': ( r, a ) => ( 8 / ( 27 * Math.sqrt( 6 ) ) ) * a ** -1.5 * ( 1 - r / ( 6 * a ) ) * ( r / a ) * Math.exp( -r / ( 3 * a ) ),
  '3,2': ( r, a ) => ( 4 / ( 81 * Math.sqrt( 30 ) ) ) * a ** -1.5 * ( r / a ) ** 2 * Math.exp( -r / ( 3 * a ) ),
  '4,0': ( r, a ) => ( 1 / 4 ) * a ** -1.5 * ( 1 - 3 * r / ( 4 * a ) + ( r / a ) ** 2 / 8 - ( r / a ) ** 3 / 192 ) * Math.exp( -r / ( 4 * a ) ),
  '4,1': ( r, a ) => ( Math.sqrt( 5 ) / ( 16 * Math.sqrt( 3 ) ) ) * a ** -1.5 * ( r / a ) * ( 1 - r / ( 4 * a ) + ( r / a ) ** 2 / 80 ) * Math.exp( -r / ( 4 * a ) ),
  '4,2': ( r, a ) => ( 1 / ( 64 * Math.sqrt( 5 ) ) ) * a ** -1.5 * ( r / a ) ** 2 * ( 1 - r / ( 12 * a ) ) * Math.exp( -r / ( 4 * a ) )
};
/** Textbook |Y_lm|^2 (normalised over the sphere), l <= 2. */
const YSQ = {
  '0,0': () => 1 / ( 4 * Math.PI ),
  '1,0': c => 3 / ( 4 * Math.PI ) * c * c,
  '1,1': c => 3 / ( 8 * Math.PI ) * ( 1 - c * c ),
  '2,0': c => 5 / ( 16 * Math.PI ) * ( 3 * c * c - 1 ) ** 2,
  '2,1': c => 15 / ( 8 * Math.PI ) * ( 1 - c * c ) * c * c,
  '2,2': c => 15 / ( 32 * Math.PI ) * ( 1 - c * c ) ** 2
};
const { radialFunction, angularFactor, probabilityDensity } = hydrogen;
const integrate = ( f, a, b, n = 20000 ) => { const h = ( b - a ) / n; let s = f( a ) + f( b ); for ( let i = 1; i < n; i++ ) { s += f( a + i * h ) * ( i % 2 ? 4 : 2 ); } return s * h / 3; };

test( 'radialFunction has the textbook shape for every (n, l) up to n = 4: the ratio to the closed form does not depend on r', () => {
  const a = 7.5;
  for ( const key of Object.keys( TEXTBOOK ) ) {
    const [ n, l ] = key.split( ',' ).map( Number );
    let lo = Infinity, hi = -Infinity;
    for ( let r = 0.5; r < 25 * a * n / 2; r += 1.7 ) {
      const t = TEXTBOOK[ key ]( r, a );
      if ( Math.abs( t ) < 1e-12 * a ** -1.5 ) { continue; } // at a node the ratio is 0/0
      const q = radialFunction( n, l, r, a ) / t;
      lo = Math.min( lo, q ); hi = Math.max( hi, q );
    }
    assert.ok( ( hi - lo ) / Math.abs( hi ) < 1e-9, `${key}: ratio varies from ${lo} to ${hi}` );
    if ( l === 0 ) { assert.ok( Math.abs( hi - 1 ) < 1e-9, `${key}: s states are normalised exactly like the textbook, ratio ${hi}` ); }
  }
} );

test( 'textbook radial functions are normalised (sanity of the reference): integral of R^2 r^2 dr = 1', () => {
  for ( const key of Object.keys( TEXTBOOK ) ) {
    const [ n ] = key.split( ',' ).map( Number );
    const v = integrate( r => TEXTBOOK[ key ]( r, 1 ) ** 2 * r * r, 0, 60 * n, 60000 );
    assert.ok( Math.abs( v - 1 ) < 1e-6, `${key}: ${v}` );
  }
} );

test( 'radialFunction: n - l - 1 radial nodes, at the textbook positions (2s at 2a, 3s at (9 +- 3 sqrt 3) a / 2, 3p at 6a)', () => {
  const a = 11;
  const nodes = ( n, l ) => { const out = []; let prev = radialFunction( n, l, 0.01 * a, a ); for ( let r = 0.02 * a; r < 60 * a; r += 0.01 * a ) { const v = radialFunction( n, l, r, a ); if ( v * prev < 0 ) { out.push( r / a ); } prev = v; } return out; };
  for ( const [ n, l ] of [ [ 1, 0 ], [ 2, 0 ], [ 2, 1 ], [ 3, 0 ], [ 3, 1 ], [ 3, 2 ], [ 4, 0 ], [ 4, 1 ], [ 5, 0 ], [ 6, 0 ], [ 6, 2 ] ] ) { assert.equal( nodes( n, l ).length, n - l - 1, `(${n},${l})` ); }
  assert.ok( Math.abs( nodes( 2, 0 )[ 0 ] - 2 ) < 0.02 );
  const n30 = nodes( 3, 0 );
  assert.ok( Math.abs( n30[ 0 ] - ( 9 - 3 * Math.sqrt( 3 ) ) / 2 ) < 0.02 && Math.abs( n30[ 1 ] - ( 9 + 3 * Math.sqrt( 3 ) ) / 2 ) < 0.02, `3s nodes ${n30}` );
  assert.ok( Math.abs( nodes( 3, 1 )[ 0 ] - 6 ) < 0.02 );
} );

test( 'angularFactor squared has the textbook |Y_lm|^2 shape (constant ratio over all angles) for l <= 2', () => {
  for ( const key of Object.keys( YSQ ) ) {
    const [ l, m ] = key.split( ',' ).map( Number );
    let lo = Infinity, hi = -Infinity;
    for ( let c = -0.99; c <= 0.99; c += 0.011 ) {
      const t = YSQ[ key ]( c );
      if ( t < 1e-9 ) { continue; }
      const q = angularFactor( l, m, c ) ** 2 / t;
      lo = Math.min( lo, q ); hi = Math.max( hi, q );
    }
    assert.ok( ( hi - lo ) / hi < 1e-9, `${key}: ${lo}..${hi}` );
  }
  assert.equal( angularFactor( 1, -1, 0.3 ), angularFactor( 1, 1, 0.3 ), 'the sim uses |m|: (n,l,+m) and (n,l,-m) draw the same cloud' );
  assert.equal( angularFactor( 1, 2, 0.3 ), 0, '|m| > l is no state' );
} );

test( 'probabilityDensity is symmetric about the z axis and under reflection in the xy plane, and vanishes on the nodal cone of 2p(0) / 3d(0)', () => {
  const a = 9;
  for ( const [ n, l, m ] of [ [ 2, 1, 0 ], [ 3, 2, 1 ], [ 4, 2, 0 ] ] ) {
    const p1 = probabilityDensity( n, l, m, 30, 40, 20, a ), p2 = probabilityDensity( n, l, m, 50, 0, 20, a ), p3 = probabilityDensity( n, l, m, 30, 40, -20, a );
    assert.ok( Math.abs( p1 - p2 ) / p1 < 1e-12 && Math.abs( p1 - p3 ) / p1 < 1e-12, `(${n},${l},${m})` );
  }
  assert.ok( probabilityDensity( 2, 1, 0, 40, 25, 0, a ) < 1e-20, '2p(m=0) has a nodal plane z = 0' );
  const c = 1 / Math.sqrt( 3 ); // cos theta of the nodal cones of d(m=0): 3 cos^2 - 1 = 0
  assert.ok( probabilityDensity( 3, 2, 0, 20 * Math.sqrt( 1 - c * c ), 0, 20 * c, a ) < 1e-20 * probabilityDensity( 3, 2, 0, 0, 0, 20, a ) );
} );

/** Kolmogorov-Smirnov distance between sample values and an analytic CDF given on a grid. */
function ks( values, grid, cdf ) {
  const s = [ ...values ].sort( ( p, q ) => p - q ); let worst = 0, j = 0;
  for ( let i = 0; i < s.length; i++ ) { while ( j + 1 < grid.length && grid[ j + 1 ] < s[ i ] ) { j++; } worst = Math.max( worst, Math.abs( cdf[ j ] - ( i + 0.5 ) / s.length ) ); }
  return worst;
}

test( 'sampleOrbital: sampled radii follow r^2 R^2 of the textbook function (KS distance < 0.02), azimuth is uniform, angles follow |Y|^2', () => {
  for ( const [ n, l, m, a ] of [ [ 2, 1, 0, 6 ], [ 3, 1, 1, 5 ], [ 3, 2, 0, 5 ], [ 2, 0, 0, 7 ] ] ) {
    const pts = sampleOrbital( n, l, m, { a, count: 30000 } );
    assert.equal( pts.length, 30000 * 3 );
    const radii = [], cos = [], az = [];
    for ( let i = 0; i < pts.length; i += 3 ) { const r = Math.hypot( pts[ i ], pts[ i + 1 ], pts[ i + 2 ] ); radii.push( r ); cos.push( Math.abs( pts[ i + 2 ] ) / r ); az.push( ( Math.atan2( pts[ i + 1 ], pts[ i ] ) + Math.PI ) / ( 2 * Math.PI ) ); }
    // analytic radial CDF (the box cut removes < 0.1 % for these a)
    const NR = 4000, rMax = 237.5 * Math.sqrt( 3 ), grid = [], cdf = []; let acc = 0;
    for ( let i = 0; i <= NR; i++ ) { const r = i / NR * rMax; grid.push( r ); acc += TEXTBOOK[ `${n},${l}` ]( r, a ) ** 2 * r * r; cdf.push( acc ); }
    for ( let i = 0; i < cdf.length; i++ ) { cdf[ i ] /= acc; }
    assert.ok( ks( radii, grid, cdf ) < 0.02, `(${n},${l},${m}) radial KS ${ks( radii, grid, cdf )}` );
    const NC = 2000, gc = [], cc = []; let ac = 0;
    for ( let i = 0; i <= NC; i++ ) { const c = i / NC; gc.push( c ); ac += YSQ[ `${l},${Math.abs( m )}` ]( c ); cc.push( ac ); }
    for ( let i = 0; i < cc.length; i++ ) { cc[ i ] /= ac; }
    assert.ok( ks( cos, gc, cc ) < 0.02, `(${n},${l},${m}) angular KS ${ks( cos, gc, cc )}` );
    const flat = az, grid2 = Array.from( { length: 101 }, ( _, i ) => i / 100 );
    assert.ok( ks( flat, grid2, grid2 ) < 0.02, `(${n},${l},${m}) azimuth KS ${ks( flat, grid2, grid2 )}` );
  }
} );

test( 'sampleOrbital: the cloud seen along y (what the sim draws) equals the textbook density integrated along y', () => {
  const side = MODEL_BOX_SIDE, h = side / 2, bins = 24;
  for ( const [ n, l, m, a ] of [ [ 3, 1, 0, 6 ], [ 3, 2, 1, 6 ], [ 2, 1, 1, 7 ] ] ) {
    const pts = sampleOrbital( n, l, m, { a, count: 160000 } );
    const hist = new Float64Array( bins * bins );
    for ( let i = 0; i < pts.length; i += 3 ) { const bx = Math.min( bins - 1, Math.floor( ( pts[ i ] + h ) / side * bins ) ), bz = Math.min( bins - 1, Math.floor( ( pts[ i + 2 ] + h ) / side * bins ) ); hist[ bz * bins + bx ]++; }
    const ref = new Float64Array( bins * bins ), R = TEXTBOOK[ `${n},${l}` ], Y = YSQ[ `${l},${Math.abs( m )}` ];
    const sub = 3, ny = 60;
    for ( let bz = 0; bz < bins; bz++ ) for ( let bx = 0; bx < bins; bx++ ) {
      let s = 0;
      for ( let sx = 0; sx < sub; sx++ ) for ( let sz = 0; sz < sub; sz++ ) {
        const x = -h + ( bx + ( sx + 0.5 ) / sub ) * side / bins, z = -h + ( bz + ( sz + 0.5 ) / sub ) * side / bins;
        for ( let k = 0; k < ny; k++ ) { const y = -h + ( k + 0.5 ) / ny * side, r = Math.hypot( x, y, z ); if ( r > 0 ) { s += R( r, a ) ** 2 * Y( Math.abs( z ) / r ); } }
      }
      ref[ bz * bins + bx ] = s;
    }
    const mean = v => v.reduce( ( p, q ) => p + q, 0 ) / v.length, mh = mean( hist ), mr = mean( ref );
    let num = 0, dh = 0, dr = 0;
    for ( let i = 0; i < hist.length; i++ ) { num += ( hist[ i ] - mh ) * ( ref[ i ] - mr ); dh += ( hist[ i ] - mh ) ** 2; dr += ( ref[ i ] - mr ) ** 2; }
    const corr = num / Math.sqrt( dh * dr );
    assert.ok( corr > 0.985, `(${n},${l},${m}) correlation of the projected cloud with the integrated textbook density: ${corr}` );
  }
} );

test( 'sampleOrbital stays inside the box and is reproducible (no Math.random)', () => {
  const p = sampleOrbital( 6, 2, 1, { a: PHET_ORBIT_RADII[ 5 ] / 36, count: 3000 } ), q = sampleOrbital( 6, 2, 1, { a: PHET_ORBIT_RADII[ 5 ] / 36, count: 3000 } );
  assert.deepEqual( Array.from( p ), Array.from( q ) );
  assert.ok( p.every( v => Math.abs( v ) <= MODEL_BOX_SIDE / 2 ) );
} );

test( 'standingWaveAmplitude: n full wavelengths around the orbit (2 pi r = n lambda), 2n nodes, bounded by 1, period 2 pi / n', () => {
  for ( let n = 1; n <= 6; n++ ) {
    assert.equal( standingWaveWavelengths( n ), n, `wavelengths for n = ${n}` );
    const lambdaAngle = 2 * Math.PI / n; // one wavelength = 2 pi r / n of arc
    for ( const phi of [ 0.3, 1.1, 2.9, 4.4 ] ) {
      assert.ok( Math.abs( standingWaveAmplitude( n, phi + lambdaAngle, 0.7 ) - standingWaveAmplitude( n, phi, 0.7 ) ) < 1e-12, 'repeats after one wavelength' );
      assert.ok( Math.abs( standingWaveAmplitude( n, phi, 1.3 ) ) <= 1 );
    }
    for ( let k = 0; k < 2 * n; k++ ) { assert.ok( Math.abs( standingWaveAmplitude( n, k * Math.PI / n, 1.0 ) ) < 1e-12, `node ${k}` ); }
    assert.ok( standingWaveAmplitude( n, Math.PI / ( 2 * n ), 1.0 ) * standingWaveAmplitude( n, 3 * Math.PI / ( 2 * n ), 1.0 ) < 0, 'neighbouring loops are opposite in sign' );
  }
  assert.ok( Math.abs( standingWaveAmplitude( 3, 0.4, 0 ) ) < 1e-15 && Math.abs( standingWaveAmplitude( 3, 0.4, Math.PI ) ) < 1e-12, 'the whole wave passes through zero twice per electron turn' );
} );
