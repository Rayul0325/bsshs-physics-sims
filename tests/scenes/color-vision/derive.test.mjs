// Independent checks of scenes/color-vision/derive.mjs against the filter rule written out by hand from the PhET source
// (color-vision 1.3, SingleBulbModel.js lines with `alpha = 1 - Math.abs( filterWavelength - flashlightWavelength ) / halfWidth`
// and the `< filterWavelength - halfWidth || > filterWavelength + halfWidth` cut-off, halfWidth = GAUSSIAN_WIDTH / 2 = 35 nm),
// and against a numerical model of the same triangular pass band seen by a narrow spectral line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPassFraction, FILTER_BAND_NM } from '../../../scenes/color-vision/derive.mjs';

test( 'table: the model filter at 570 nm', () => {
  // [light nm, expected fraction] computed by hand: 1 - |570 - λ| / 35, clipped at 0
  const table = [ [ 570, 1 ], [ 580, 1 - 10 / 35 ], [ 560, 1 - 10 / 35 ], [ 590, 1 - 20 / 35 ], [ 600, 1 - 30 / 35 ], [ 605, 0 ], [ 535, 0 ], [ 620, 0 ], [ 400, 0 ] ];
  for ( const [ l, want ] of table ) { assert.ok( Math.abs( filterPassFraction( l, 570 ) - want ) < 1e-12, `${l} nm` ); }
  assert.equal( FILTER_BAND_NM, 70 );
} );

test( 'symmetric, bounded and decreasing away from the filter wavelength', () => {
  for ( const f of [ 380, 450, 570, 700, 780 ] ) {
    let prev = 2;
    for ( let d = 0; d <= 60; d += 0.5 ) {
      const a = filterPassFraction( f + d, f ), b = filterPassFraction( f - d, f );
      assert.ok( Math.abs( a - b ) < 1e-12 );
      assert.ok( a >= 0 && a <= 1 );
      assert.ok( a <= prev + 1e-12 );
      prev = a;
    }
  }
} );

test( 'numerical: a narrow Gaussian line through the triangular pass band gives the same fraction', () => {
  // transmission T(λ) = max(0, 1 - |λ - λf| / 35); a line of width σ = 0.05 nm integrated with the trapezoid rule
  const T = ( l, lf ) => Math.max( 0, 1 - Math.abs( l - lf ) / 35 );
  for ( const [ l0, lf ] of [ [ 600, 570 ], [ 585, 570 ], [ 455, 470 ], [ 700, 650 ] ] ) {
    const s = 0.05, n = 4000, a = l0 - 8 * s, h = 16 * s / n;
    let num = 0, den = 0;
    for ( let i = 0; i <= n; i++ ) {
      const l = a + i * h, w = ( i === 0 || i === n ? 0.5 : 1 ) * Math.exp( -0.5 * ( ( l - l0 ) / s ) ** 2 );
      num += w * T( l, lf ); den += w;
    }
    assert.ok( Math.abs( filterPassFraction( l0, lf ) - num / den ) < 1e-4, `${l0} through ${lf}` );
  }
} );

test( 'bad input gives NaN', () => {
  assert.ok( Number.isNaN( filterPassFraction( NaN, 570 ) ) );
  assert.ok( Number.isNaN( filterPassFraction( 570, 570, 0 ) ) );
} );
