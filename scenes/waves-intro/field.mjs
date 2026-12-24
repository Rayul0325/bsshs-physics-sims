// waves-intro: reading the model's wave lattice and PhET's own drawing rules for it.
// The lattice values are the model's (three Float64 matrices, the current and the previous step blended by the
// model's interpolation ratio, masked by its allowed-cell matrix): `interpolatedValue` is Lattice.getInterpolatedValue
// written out over the copies kit.read hands out. The other functions are drawing rules copied from the PhET view
// code (LatticeCanvasNode, LightScreenNode, IntensitySample) so the 3D picture reads like the 2D one.

/** dot/Matrix( width, height ) stores row-major with `height` columns: entry ( i, j ) is at i * height + j. */
export const latticeIndex = ( i, j, height ) => i * height + j;

/**
 * Lattice.getInterpolatedValue over detached copies.
 * @param {ArrayLike<number>} cur - matrices[ currentMatrixIndex ].entries
 * @param {ArrayLike<number>} last - matrices[ ( currentMatrixIndex + 1 ) % 3 ].entries
 * @param {ArrayLike<number>} mask - allowedMask.entries
 * @param {number} ratio - interpolationRatio
 * @param {number} k - latticeIndex( i, j, height )
 */
export function interpolatedValue( cur, last, mask, ratio, k ) {
  return mask[ k ] === 1 ? cur[ k ] * ratio + last[ k ] * ( 1 - ratio ) : 0;
}

/** Lattice.hasCellBeenVisited over detached copies. */
export const cellVisited = ( visited, mask, k ) => visited[ k ] === 1 && mask[ k ] === 1;

/** The matrix that is "last" for a given currentMatrixIndex (the model keeps three). */
export const lastMatrixIndex = idx => ( idx + 1 ) % 3;

/** LatticeCanvasNode.paintCanvas: wave value -> shade 0.03 .. 1 (0.4 = the undisturbed level). */
export const CUTOFF = 0.4;
export const MIN_SHADE = 0.03;
const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const linear = ( a1, a2, b1, b2, x ) => b1 + ( b2 - b1 ) * ( x - a1 ) / ( a2 - a1 );

/** @param {number} v lattice value @returns {number} shade in [0.03, 1] */
export function latticeShade( v ) {
  return v > 0 ? clamp( linear( 0, 2, CUTOFF, 1, v ), CUTOFF, 1 ) : clamp( linear( -1.5, 0, MIN_SHADE, CUTOFF, v ), MIN_SHADE, CUTOFF );
}

/**
 * IntensitySample.getIntensityValues over a copy of its `history` (the last up-to-90 output columns of the lattice):
 * the time average of the squared wave value, row by row.
 * @param {number[][]} history @returns {number[]}
 */
export function intensityFromHistory( history ) {
  if ( !history || !history.length ) { return []; }
  const n = history[ 0 ].length, out = new Array( n );
  for ( let i = 0; i < n; i++ ) {
    let sum = 0;
    for ( let k = 0; k < history.length; k++ ) { sum += history[ k ][ i ] * history[ k ][ i ]; }
    out[ i ] = sum / history.length;
  }
  return out;
}

/** WaveInterferenceConstants.MAX_AMPLITUDE_TO_PLOT_ON_RIGHT and LightScreenNode's brightness rules. */
export const MAX_AMPLITUDE_TO_PLOT_ON_RIGHT = 2.14;
export const BRIGHTNESS_SCALE_FACTOR = 5;
const PIECEWISE = [ 0, 0, 0.002237089269640335, 0.4, 0.008937089269640335, 0.5, 0.05372277438413573, 0.64, 0.13422634397144692, 0.74, 0.2096934692889395, 0.8, 1, 1 ];

/** @param {number} intensity @param {boolean} piecewise @returns {number} brightness in [0, 1] */
export function screenBrightness( intensity, piecewise ) {
  if ( piecewise ) {
    let b = 1;
    if ( intensity <= 0 ) { b = 0; }
    else if ( intensity >= 1 ) { b = 1; }
    else { for ( let i = 0; i < PIECEWISE.length - 2; i += 2 ) { if ( intensity <= PIECEWISE[ i + 2 ] ) { b = linear( PIECEWISE[ i ], PIECEWISE[ i + 2 ], PIECEWISE[ i + 1 ], PIECEWISE[ i + 3 ], intensity ); break; } } }
    return clamp( b, 0, 1 );
  }
  return clamp( linear( 0, MAX_AMPLITUDE_TO_PLOT_ON_RIGHT, 0, 1, intensity ) * BRIGHTNESS_SCALE_FACTOR, 0, 1 );
}

/** LightScreenNode averaging: mean of the sample and its neighbours within `radius - 1` rows (clipped at the ends). */
export function screenSmooth( values, k, radius ) {
  let sum = values[ k ], count = 1;
  for ( let i = 1; i < radius; i++ ) {
    if ( k + i < values.length ) { sum += values[ k + i ]; count++; }
    if ( k - i >= 0 ) { sum += values[ k - i ]; count++; }
  }
  return sum / count;
}

/** Centre of lattice cell i of n across `size` view units (the 2D canvas paints cell i over [i, i+1] * size / n). */
export const cellCentre = ( i, n, size ) => ( i + 0.5 ) * size / n;
