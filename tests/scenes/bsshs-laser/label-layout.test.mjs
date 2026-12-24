// The orbit name labels: every line and the whole box stay inside the canvas for any number of lines (a 3-line label used to clip:
// the canvas was fixed at 128 px while the box grew by 42.6 px per extra line).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelLayout } from '../../../scenes/bsshs-laser/label-layout.mjs';

const SIZE = 22, FONT = 2 * SIZE; // the scene's label size and its canvas font height

for ( const n of [ 1, 2, 3, 5 ] ) {
  test( `${n}-line label fits its canvas`, () => {
    const L = labelLayout( n, SIZE );
    assert.equal( L.lineY.length, n );
    assert.ok( L.boxTop >= 0 && L.boxTop + L.boxH <= L.height, 'box inside the canvas' );
    for ( const y of L.lineY ) {
      assert.ok( y - FONT / 2 >= L.boxTop && y + FONT / 2 <= L.boxTop + L.boxH, `line at ${y} inside the box` );
    }
    for ( let i = 1; i < n; i++ ) { assert.ok( L.lineY[ i ] - L.lineY[ i - 1 ] >= FONT * 0.8, 'lines do not overlap' ); }
  } );
}

test( 'one line keeps the original 512 × 128 label (box 28..100, text centre 66)', () => {
  assert.deepEqual( labelLayout( 1, SIZE ), { width: 512, height: 128, boxTop: 28, boxH: 72, lineY: [ 66 ] } );
} );

test( 'the canvas grows with the line count', () => {
  assert.ok( labelLayout( 3, SIZE ).height > labelLayout( 2, SIZE ).height );
  assert.ok( labelLayout( 2, SIZE ).height > 128 );
} );
