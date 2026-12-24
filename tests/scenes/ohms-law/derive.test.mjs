// Independent checks of scenes/ohms-law/derive.mjs: Ohm's law V = I R, series cells adding up to the battery voltage, and the
// PhET drawing rules (dot count, arrow and letter scale) against hand-computed table values of the pinned build's constants.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentMilliamps, batteryCells, resistorDotCount, arrowScale, currentLetterScale, DOTS } from '../../../scenes/ohms-law/derive.mjs';

const close = ( a, b, tol, msg ) => assert.ok( Math.abs( a - b ) <= tol, `${msg}: ${a} vs ${b}` );

test( 'currentMilliamps follows V = I R (I in mA)', () => {
  // table: 4.5 V across 500 Ω drives 9 mA; the slider corners give 0.1 mA and 900 mA
  close( currentMilliamps( 4.5, 500 ), 9, 1e-12, '4.5 V / 500 Ω' );
  close( currentMilliamps( 0.1, 1000 ), 0.1, 1e-12, '0.1 V / 1000 Ω' );
  close( currentMilliamps( 9, 10 ), 900, 1e-12, '9 V / 10 Ω' );
  // V = I R round trip over the whole slider grid (I converted back to amperes)
  for ( let v = 0.1; v <= 9.0001; v += 0.7 ) {
    for ( const r of [ 10, 47, 100, 330, 560, 1000 ] ) {
      close( currentMilliamps( v, r ) / 1000 * r, v, 1e-12, `V = I R at ${v} V, ${r} Ω` );
    }
  }
  // doubling V doubles I, doubling R halves it
  close( currentMilliamps( 6, 300 ) / currentMilliamps( 3, 300 ), 2, 1e-12, 'I ∝ V' );
  close( currentMilliamps( 6, 600 ) / currentMilliamps( 6, 300 ), 0.5, 1e-12, 'I ∝ 1/R' );
} );

test( 'batteryCells: series cells add up to V, one AA cell is 1.5 V', () => {
  for ( let k = 1; k <= 90; k++ ) {
    const v = k / 10;
    const cells = batteryCells( v );
    assert.equal( cells.length, 6 );
    close( cells.reduce( ( s, c ) => s + c.volts, 0 ), v, 1e-9, `sum of cell voltages at ${v} V` );
    assert.equal( cells.filter( c => c.visible ).length, Math.ceil( v / 1.5 - 1e-9 ), `cell count at ${v} V` );
    cells.forEach( ( c, i ) => { assert.ok( c.volts <= 1.5 + 1e-12, 'no cell above 1.5 V' ); if ( i > 0 && c.visible ) { assert.ok( cells[ i - 1 ].visible && cells[ i - 1 ].volts === 1.5, 'cells fill from the left' ); } } );
  }
  // body length rule: full at 1.5 V, half way at 0.8 V, a sliver at 0.1 V
  close( batteryCells( 1.5 )[ 0 ].bodyScale, 1, 1e-12, 'full cell' );
  close( batteryCells( 0.8 )[ 0 ].bodyScale, 0.0001 + 0.5 * 0.9999, 1e-12, '0.8 V cell' );
  close( batteryCells( 0.1 )[ 0 ].bodyScale, 0.0001, 1e-12, '0.1 V cell' );
  close( batteryCells( 3.8 )[ 2 ].volts, 0.8, 1e-12, 'third cell of 3.8 V' );
} );

test( 'resistorDotCount: linear in R from 5 % to 100 % of the 9 x 38 dot grid', () => {
  assert.equal( DOTS.maxShown, 9 * 38 );
  assert.equal( DOTS.made, 384 );
  assert.equal( resistorDotCount( 10 ), 18 );          // ceil( 17.1 )
  assert.equal( resistorDotCount( 1000 ), 342 );
  assert.equal( resistorDotCount( 505 ), 180 );        // ceil( 17.1 + 0.5 * 324.9 ) = ceil( 179.55 )
  assert.equal( resistorDotCount( 5 ), 18, 'clamped below the range' );
  for ( let r = 10; r < 1000; r += 10 ) { assert.ok( resistorDotCount( r + 10 ) >= resistorDotCount( r ), 'never fewer dots for more resistance' ); }
} );

test( 'arrowScale and currentLetterScale grow with the current', () => {
  close( arrowScale( 10 ), 1, 1e-12, 'arrow 1:1 at 10 mA' );
  close( arrowScale( 900 ), Math.pow( 90, 0.7 ), 1e-12, 'arrow at 900 mA' );
  close( arrowScale( 9 ), 0.9 ** 0.7, 1e-12, 'arrow at 9 mA' );
  close( currentLetterScale( 0.1 ), 1, 1e-12, 'letter at the smallest current' );
  close( currentLetterScale( 900 ), 151, 1e-12, 'letter at the largest current' );
  close( currentLetterScale( 450.05 ), 76, 1e-9, 'letter half way' );
} );
