// Table values for scenes/waves-intro/field.mjs, worked out by hand from the PhET code (dot Matrix, Lattice,
// IntensitySample, LatticeCanvasNode, LightScreenNode, WaveInterferenceConstants) and from theory (the time average of
// sin^2 over whole periods is 1/2). The in-browser identity against the live model's own methods is a QA script in
// scene-work (lattice-identity.mjs), since tests do not load the sim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latticeIndex, interpolatedValue, cellVisited, lastMatrixIndex, latticeShade, intensityFromHistory, screenBrightness, screenSmooth, cellCentre, MAX_AMPLITUDE_TO_PLOT_ON_RIGHT } from '../../../scenes/waves-intro/field.mjs';

const near = ( a, b, tol = 1e-9 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );

test( 'latticeIndex: dot Matrix( width, height ) is row-major with `height` columns', () => {
  assert.equal( latticeIndex( 0, 0, 151 ), 0 ); assert.equal( latticeIndex( 0, 5, 151 ), 5 ); assert.equal( latticeIndex( 2, 3, 151 ), 2 * 151 + 3 );
  assert.equal( latticeIndex( 150, 150, 151 ), 151 * 151 - 1 );
} );

test( 'interpolatedValue: current * r + last * (1 - r), 0 where the mask is not 1', () => {
  const cur = [ 2, 4 ], last = [ 0, 8 ], mask = [ 1, 0 ];
  near( interpolatedValue( cur, last, mask, 0.25, 0 ), 0.5 );
  near( interpolatedValue( cur, last, mask, 1, 0 ), 2 ); near( interpolatedValue( cur, last, mask, 0, 0 ), 0 );
  near( interpolatedValue( cur, last, mask, 0.25, 1 ), 0 );
  assert.equal( lastMatrixIndex( 0 ), 1 ); assert.equal( lastMatrixIndex( 2 ), 0 );
  assert.equal( cellVisited( [ 1, 1, 0 ], [ 1, 0, 1 ], 0 ), true ); assert.equal( cellVisited( [ 1, 1, 0 ], [ 1, 0, 1 ], 1 ), false ); assert.equal( cellVisited( [ 1, 1, 0 ], [ 1, 0, 1 ], 2 ), false );
} );

test( 'latticeShade: rest = 0.4, value 2 = 1 (clamped above), -1.5 = 0.03 (clamped below)', () => {
  near( latticeShade( 0 ), 0.4 ); near( latticeShade( 2 ), 1 ); near( latticeShade( 7 ), 1 ); near( latticeShade( -1.5 ), 0.03 ); near( latticeShade( -9 ), 0.03 );
  near( latticeShade( 1 ), 0.7 ); near( latticeShade( -0.75 ), 0.215 );
} );

test( 'intensityFromHistory: mean square per row; a sine sampled over whole periods gives A^2 / 2', () => {
  const A = 3, steps = 90, periods = 5, history = [];
  for ( let k = 0; k < steps; k++ ) { const s = A * Math.sin( 2 * Math.PI * periods * k / steps + 0.3 ); history.push( [ s, 2, 0 ] ); }
  const I = intensityFromHistory( history );
  near( I[ 0 ], A * A / 2, 1e-12 ); near( I[ 1 ], 4 ); near( I[ 2 ], 0 );
  // proportional to the square of the amplitude
  const I2 = intensityFromHistory( history.map( r => r.map( v => 2 * v ) ) );
  near( I2[ 0 ] / I[ 0 ], 4, 1e-12 );
  assert.deepEqual( intensityFromHistory( [] ), [] );
} );

test( 'screenBrightness linear: 5 * I / 2.14 clamped to [0,1]', () => {
  near( MAX_AMPLITUDE_TO_PLOT_ON_RIGHT, 2.14 );
  near( screenBrightness( 0, false ), 0 ); near( screenBrightness( 0.214, false ), 0.5 ); near( screenBrightness( 0.428, false ), 1 ); near( screenBrightness( 5, false ), 1 );
} );

test( 'screenBrightness piecewise: table knots of PhET', () => {
  near( screenBrightness( 0, true ), 0 ); near( screenBrightness( 0.002237089269640335, true ), 0.4 ); near( screenBrightness( 0.05372277438413573, true ), 0.64 );
  near( screenBrightness( 0.2096934692889395, true ), 0.8 ); near( screenBrightness( 1, true ), 1 );
} );

test( 'screenSmooth: window radius r averages the sample and r-1 neighbours each side, clipped at the ends', () => {
  const v = [ 0, 3, 6, 9, 12 ];
  near( screenSmooth( v, 2, 3 ), 6 ); near( screenSmooth( v, 0, 3 ), 3 ); near( screenSmooth( v, 4, 3 ), 9 ); near( screenSmooth( v, 2, 1 ), 6 );
} );

test( 'cellCentre: 111 cells over 500 units, symmetric', () => {
  near( cellCentre( 0, 111, 500 ), 500 / 222 ); near( cellCentre( 55, 111, 500 ), 250 ); near( cellCentre( 3, 111, 500 ) + cellCentre( 107, 111, 500 ), 500 );
} );
