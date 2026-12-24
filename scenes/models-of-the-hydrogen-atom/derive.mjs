// Physics helpers of the models-of-the-hydrogen-atom 3D scene (pure functions, no DOM, no model access). Hashed into
// the physics content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Units: PhET model units (the zoomed-in box is 475 wide, see MODEL_BOX_SIDE); the scene scales by view px / model unit.
// Axes of the hydrogen orbitals follow PhET's SchrodingerModel: x horizontal on the screen, z vertical on the screen
// (the quantisation axis), y perpendicular to the screen. The sim draws the column density summed along y.

/** ZoomedInBox.SIDE_LENGTH of the pinned sim source (model units). */
export const MODEL_BOX_SIDE = 475;

/** BohrModel ORBIT_RADII of the pinned sim source (model units). Table value for tests: the scene READS the radii from the sim's own orbit drawing. */
export const PHET_ORBIT_RADII = Object.freeze( [ 15, 44, 81, 124, 174, 233 ] );

/**
 * Radial function R_nl(r) exactly as the sim computes it (SchrodingerModel.solveGeneralizedLaguerrePolynomial):
 * r^l e^(-r / (n a)) * sum_j b_j r^j with b_0 = 2 (n a)^(-3/2) and the recurrence of the associated Laguerre polynomial.
 * @param {number} n @param {number} l @param {number} r @param {number} a - Bohr-radius-like length of the state, model units
 */
function radialFunction( n, l, r, a ) {
  const na = n * a;
  const multiplier = Math.pow( r, l ) * Math.exp( -r / na );
  const b0 = 2 * Math.pow( na, -1.5 );
  let bj = b0, sum = b0;
  for ( let j = 1; j <= n - l - 1; j++ ) {
    bj = ( 2 / na ) * ( ( j + l - n ) / ( j * ( j + 2 * l + 1 ) ) ) * bj;
    sum += bj * Math.pow( r, j );
  }
  return multiplier * sum;
}

/**
 * Associated Legendre function P_l^|m|(x) (x = cos theta) by the standard upward recurrence; the sign convention does not
 * matter for the density (it is squared). Defined for 0 <= |m| <= l.
 * @param {number} l @param {number} m @param {number} x
 */
function angularFactor( l, m, x ) {
  const am = Math.abs( m );
  if ( am > l ) { return 0; }
  let pmm = 1;
  const s = Math.sqrt( Math.max( 0, 1 - x * x ) );
  for ( let i = 1; i <= am; i++ ) { pmm *= -( 2 * i - 1 ) * s; }
  if ( l === am ) { return pmm; }
  let pm1 = x * ( 2 * am + 1 ) * pmm;
  if ( l === am + 1 ) { return pm1; }
  let pl = 0;
  for ( let ll = am + 2; ll <= l; ll++ ) { pl = ( ( 2 * ll - 1 ) * x * pm1 - ( ll + am - 1 ) * pmm ) / ( ll - am ); pmm = pm1; pm1 = pl; }
  return pl;
}

/**
 * Probability density |psi_nlm|^2 up to a constant per state: (R_nl(r) P_l^m(|z| / r))^2 (the sim's SchrodingerModel.solveProbabilityDensity).
 * It has no azimuthal dependence, so it is symmetric about the z axis.
 * @param {number} n @param {number} l @param {number} m
 * @param {number} x @param {number} y @param {number} z - model units, z = the vertical axis of the screen
 * @param {number} a - length scale of the state (the sim uses orbitRadius(n) / n^2)
 */
function probabilityDensity( n, l, m, x, y, z, a ) {
  const r = Math.sqrt( x * x + y * y + z * z );
  if ( r === 0 ) { return 0; }
  const w = radialFunction( n, l, r, a ) * angularFactor( l, m, Math.abs( z ) / r );
  return w * w;
}

/** Small deterministic generator (mulberry32): the scene never uses Math.random. @param {number} seed */
function seededRandom( seed ) {
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let v = Math.imul( t ^ ( t >>> 15 ), 1 | t ); v ^= v + Math.imul( v ^ ( v >>> 7 ), 61 | v ); return ( ( v ^ ( v >>> 14 ) ) >>> 0 ) / 4294967296; };
}

/** The building blocks of the orbital density, exported as one namespace object (V14 counts exported FUNCTIONS: these are exercised by the independent test, the scene uses sampleOrbital). */
export const hydrogen = Object.freeze( { radialFunction, angularFactor, probabilityDensity, seededRandom } );

/**
 * Samples electron-cloud points from |psi_nlm|^2 by inverse-CDF sampling of r (density r^2 R^2), cos theta (density P^2) and
 * a uniform azimuth, keeping the points inside the sim's box (|x|, |y|, |z| <= limit, the region the sim integrates).
 * @param {number} n @param {number} l @param {number} m
 * @param {{ a: number, count?: number, limit?: number, seed?: number }} o
 * @returns {Float32Array} x, y, z triples (model units; z = the vertical axis of the screen, y = depth)
 */
export function sampleOrbital( n, l, m, { a, count = 6000, limit = MODEL_BOX_SIDE / 2, seed } ) {
  const rand = seededRandom( seed ?? ( ( n * 31 + l ) * 31 + Math.abs( m ) ) * 7919 + 17 );
  const rMax = limit * Math.sqrt( 3 ), NR = 4096, NT = 2048;
  const cdfR = new Float64Array( NR + 1 ), cdfT = new Float64Array( NT + 1 );
  for ( let i = 1; i <= NR; i++ ) { const r = ( i - 0.5 ) / NR * rMax, R = radialFunction( n, l, r, a ); cdfR[ i ] = cdfR[ i - 1 ] + r * r * R * R; }
  for ( let i = 1; i <= NT; i++ ) { const c = -1 + ( i - 0.5 ) / NT * 2, P = angularFactor( l, m, c ); cdfT[ i ] = cdfT[ i - 1 ] + P * P; }
  const invert = ( cdf, N, u, lo, hi ) => {
    const target = u * cdf[ N ];
    let a0 = 0, b0 = N;
    while ( b0 - a0 > 1 ) { const mid = ( a0 + b0 ) >> 1; if ( cdf[ mid ] < target ) { a0 = mid; } else { b0 = mid; } }
    const span = cdf[ b0 ] - cdf[ a0 ], f = span > 0 ? ( target - cdf[ a0 ] ) / span : 0.5;
    return lo + ( hi - lo ) * ( a0 + f ) / N;
  };
  const out = new Float32Array( count * 3 );
  let k = 0, tries = 0;
  while ( k < count && tries < count * 60 ) {
    tries++;
    const r = invert( cdfR, NR, rand(), 0, rMax ), c = invert( cdfT, NT, rand(), -1, 1 ), phi = rand() * 2 * Math.PI;
    const s = Math.sqrt( Math.max( 0, 1 - c * c ) ), x = r * s * Math.cos( phi ), y = r * s * Math.sin( phi ), z = r * c;
    if ( Math.abs( x ) > limit || Math.abs( y ) > limit || Math.abs( z ) > limit ) { continue; }
    out[ k * 3 ] = x; out[ k * 3 + 1 ] = y; out[ k * 3 + 2 ] = z; k++;
  }
  return k === count ? out : out.slice( 0, k * 3 );
}

/**
 * Amplitude [-1, 1] of the de Broglie standing wave on an orbit at angle `phi` around the nucleus: sin(n phi) * sin(electronAngle)
 * (the sim's DeBroglieBaseModel.getAmplitude). The spatial factor sin(n phi) closes on itself after one turn only for integer n,
 * with n full wavelengths around the circle (2 pi r = n lambda).
 * @param {number} n @param {number} phi @param {number} electronAngle
 */
export function standingWaveAmplitude( n, phi, electronAngle ) {
  return Math.sin( n * phi ) * Math.sin( electronAngle );
}

/**
 * Number of full wavelengths of the standing wave around the orbit, counted from the wave itself (sign changes of the
 * spatial factor around the circle, two per wavelength).
 * @param {number} n @param {number} [samples]
 */
export function standingWaveWavelengths( n, samples = 3600 ) {
  let crossings = 0, prev = Math.sin( n * 1e-9 );
  for ( let i = 1; i <= samples; i++ ) {
    const v = Math.sin( n * 2 * Math.PI * ( i - 0.5 ) / samples );
    if ( v * prev < 0 ) { crossings++; }
    prev = v;
  }
  if ( Math.sin( n * 2 * Math.PI * 0.5 / samples ) * prev < 0 ) { crossings++; } // the wrap-around
  return crossings / 2;
}
