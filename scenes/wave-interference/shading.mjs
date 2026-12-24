// wave-interference display conventions, copied from the PhET view code so the 3D picture reads like the 2D one.
// They are drawing rules, not physics: the values they map (lattice amplitude, screen intensity) come from the model.

/** LatticeCanvasNode.paintCanvas: wave value -> shade 0.03 .. 1 (0.4 = the undisturbed level). */
export const CUTOFF = 0.4;
export const MIN_SHADE = 0.03;
const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const linear = ( a1, a2, b1, b2, x ) => b1 + ( b2 - b1 ) * ( x - a1 ) / ( a2 - a1 );

/** @param {number} v lattice value @returns {number} shade in [0.03, 1] */
export function latticeShade( v ) {
  return v > 0 ? clamp( linear( 0, 2, CUTOFF, 1, v ), CUTOFF, 1 ) : clamp( linear( -1.5, 0, MIN_SHADE, CUTOFF, v ), MIN_SHADE, CUTOFF );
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

/**
 * Water relief: view units of surface height per unit of lattice amplitude. A display choice: PhET's own side view
 * (WaveInterferenceUtils.getWaterSideY) draws the centre row only and rises 47 units for amplitude 5; with the whole surface in
 * view that scale puts crests near the source at 90 to 110 units, taller than any tank wall, so the 3D surface uses a gentler,
 * still strictly linear scale. Peaks stay where the model puts them (no smoothing).
 */
export const WATER_RELIEF_PER_AMPLITUDE = 3.5;
/** PhET's side-view scale, kept for the comparison of the centre-row profile (see tests). */
export const PHET_SIDE_VIEW_PER_AMPLITUDE = 47 / 5;
