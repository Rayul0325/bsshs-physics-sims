// Table values for the display conventions of scenes/wave-interference/shading.mjs, worked out by hand from the PhET
// view code (LatticeCanvasNode, LightScreenNode, WaveInterferenceUtils.getWaterSideY, WaveInterferenceConstants).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latticeShade, screenBrightness, screenSmooth, cellCentre, WATER_RELIEF_PER_AMPLITUDE, PHET_SIDE_VIEW_PER_AMPLITUDE, MAX_AMPLITUDE_TO_PLOT_ON_RIGHT } from '../../../scenes/wave-interference/shading.mjs';

const near = ( a, b, tol = 1e-9 ) => assert.ok( Math.abs( a - b ) <= tol, `${a} vs ${b}` );

test( 'latticeShade: rest = 0.4, crest value 2 = 1 (clamped above), -1.5 = 0.03 (clamped below)', () => {
  near( latticeShade( 0 ), 0.4 ); near( latticeShade( 2 ), 1 ); near( latticeShade( 7 ), 1 ); near( latticeShade( -1.5 ), 0.03 ); near( latticeShade( -9 ), 0.03 );
  near( latticeShade( 1 ), 0.7 ); // halfway between 0.4 and 1
  near( latticeShade( -0.75 ), 0.215 ); // halfway between 0.03 and 0.4
} );

test( 'screenBrightness linear: 5 * I / 2.14 clamped to [0,1]', () => {
  near( MAX_AMPLITUDE_TO_PLOT_ON_RIGHT, 2.14 );
  near( screenBrightness( 0, false ), 0 ); near( screenBrightness( 0.214, false ), 0.5 ); near( screenBrightness( 0.428, false ), 1 ); near( screenBrightness( 5, false ), 1 );
} );

test( 'screenBrightness piecewise: table knots of PhET', () => {
  near( screenBrightness( 0, true ), 0 ); near( screenBrightness( 0.002237089269640335, true ), 0.4 ); near( screenBrightness( 0.05372277438413573, true ), 0.64 );
  near( screenBrightness( 0.2096934692889395, true ), 0.8 ); near( screenBrightness( 1, true ), 1 );
  near( screenBrightness( 0.00558, true ), ( 0.4 + 0.5 ) / 2, 5e-4 ); // between the first two knots
} );

test( 'screenSmooth: window of 3 averages the sample and 2 neighbours each side, clipped at the ends', () => {
  const v = [ 0, 3, 6, 9, 12 ];
  near( screenSmooth( v, 2, 3 ), 6 ); near( screenSmooth( v, 0, 3 ), ( 0 + 3 + 6 ) / 3 ); near( screenSmooth( v, 4, 3 ), ( 12 + 9 + 6 ) / 3 );
  near( screenSmooth( v, 2, 1 ), 6 );
} );

test( 'cellCentre: 111 cells over 500 units, centres half a cell in from each side and symmetric', () => {
  near( cellCentre( 0, 111, 500 ), 500 / 222 ); near( cellCentre( 55, 111, 500 ), 250 ); near( cellCentre( 110, 111, 500 ), 500 - 500 / 222 );
  near( cellCentre( 3, 111, 500 ) + cellCentre( 107, 111, 500 ), 500 );
} );

test( 'water relief: linear, and gentler than PhET side view (amplitude 5 rises 47 units there)', () => {
  near( PHET_SIDE_VIEW_PER_AMPLITUDE * 5, 47 ); near( PHET_SIDE_VIEW_PER_AMPLITUDE, 9.4 );
  assert.ok( WATER_RELIEF_PER_AMPLITUDE > 0 && WATER_RELIEF_PER_AMPLITUDE < PHET_SIDE_VIEW_PER_AMPLITUDE );
  near( WATER_RELIEF_PER_AMPLITUDE * 2.5 - WATER_RELIEF_PER_AMPLITUDE * 1.5, WATER_RELIEF_PER_AMPLITUDE ); // linear
} );
