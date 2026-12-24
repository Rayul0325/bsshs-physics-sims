// The viewer of the color-vision scene: a smooth mannequin bust in profile (owner decision 2026-11-07: simple mannequin, no
// face detail beyond the shape) and, for the sim's 「inside」 head mode, a brain with the visual pathway. Units are cm of an
// adult head, x forward (the way the face looks), y up, z toward the viewer; the origin is on the mid-line at eye height.
import { ellipsoid, capsule, field, surfaceNets } from './sdf.mjs';

/** Eye on the viewer's side: centre and radius (cm). Light enters here. */
export const EYE = { x: 7.0, y: 0, z: 3.2, r: 1.2 };
/** Lowest point of the bust (cm): the cut through the chest is closed and rounded. */
export const BUST_BOTTOM = -33;

const mirror = ( make ) => [ make( 1 ), make( -1 ) ];

function bustField() {
  const parts = [
    { shape: ellipsoid( [ -1.0, 3.2, 0 ], [ 9.5, 9.3, 7.5 ] ) },                                  // cranium
    { shape: ellipsoid( [ 7.6, 1.2, 0 ], [ 1.5, 1.2, 5.5 ] ), k: 1.0 },                          // brow ridge
    { shape: ellipsoid( [ 5.2, -3.0, 0 ], [ 4.2, 4.6, 5.6 ] ), k: 2.0 },                         // mid-face
    ...mirror( s => ( { shape: ellipsoid( [ 6.0, -1.6, 3.6 * s ], [ 2.0, 1.5, 2.0 ] ), k: 1.3 } ) ), // cheekbones
    { shape: capsule( [ 8.9, 0.6, 0 ], [ 11.0, -3.1, 0 ], 0.7, 1.0 ), k: 0.8 },                  // nose ridge
    { shape: ellipsoid( [ 10.0, -3.9, 0 ], [ 1.0, 0.8, 1.5 ] ), k: 0.8 },                        // nose wings
    { shape: ellipsoid( [ 8.5, -5.9, 0 ], [ 1.4, 1.3, 2.4 ] ), k: 1.0 },                         // mouth
    { shape: ellipsoid( [ 8.0, -9.4, 0 ], [ 1.7, 1.7, 2.6 ] ), k: 1.5 },                         // chin
    ...mirror( s => ( { shape: capsule( [ 7.2, -9.6, 1.9 * s ], [ -0.5, -7.2, 5.4 * s ], 1.5 ), k: 2.0 } ) ), // jaw
    // eye sockets: one shallow, wide hollow under the brow with a soft closed lid over the eye (blend radii larger than two grid
    // cells, so the mesher never sees a crease thinner than a cell: no torn or jagged eye area)
    ...mirror( s => ( { shape: ellipsoid( [ 8.9, 0.25, ( EYE.z + 0.2 ) * s ], [ 1.5, 1.2, 1.6 ] ), k: 1.6, op: 'sub' } ) ),
    ...mirror( s => ( { shape: ellipsoid( [ EYE.x + 0.15, EYE.y, EYE.z * s ], [ EYE.r, EYE.r * 0.9, EYE.r * 1.05 ] ), k: 1.3 } ) ), // closed lids
    // ears: a thick, rounded shell (at least three cells through) blended softly into the head: no cracked look
    ...mirror( s => ( { shape: ellipsoid( [ -1.5, -0.8, 6.55 * s ], [ 1.3, 2.4, 0.95 ] ), k: 1.1 } ) ),
    { shape: capsule( [ 0.5, -6, 0 ], [ -0.6, -17.5, 0 ], 5.8, 6.2 ), k: 3.0 },                 // neck
    ...mirror( s => ( { shape: capsule( [ -1.4, -17.5, 4.5 * s ], [ -1.6, -19.8, 16.5 * s ], 4.6 ), k: 3.5 } ) ), // shoulders
    { shape: ellipsoid( [ -0.5, -26.5, 0 ], [ 10.8, 9.5, 17.5 ] ), k: 3.5 },                     // chest
    { shape: { f: ( x, y ) => BUST_BOTTOM - y, bound: { c: [ 0, 0, 0 ], R: 0 } }, k: 2.2, op: 'cut' } // closed bottom of the bust
  ];
  return field( parts );
}

function brainField() {
  const parts = [
    ...mirror( s => ( { shape: ellipsoid( [ -1.1, 3.7, 2.75 * s ], [ 8.0, 5.9, 3.45 ] ), k: 0.5 } ) ), // hemispheres (the soft seam is the fissure)
    ...mirror( s => ( { shape: ellipsoid( [ 1.6, -0.4, 3.7 * s ], [ 3.5, 2.3, 2.2 ] ), k: 1.1 } ) ),  // temporal lobes
    { shape: ellipsoid( [ -6.0, -2.0, 0 ], [ 2.9, 1.9, 4.4 ] ), k: 0.8 },                          // cerebellum
    { shape: capsule( [ -1.6, -0.8, 0 ], [ -2.0, -6.2, 0 ], 1.3, 1.0 ), k: 0.8 }                 // brain stem
  ];
  // folds: a small displacement on the cerebrum only (above the brain stem), not a map of real gyri
  const folds = ( x, y, z ) => ( y > -1.5 ? 0.16 * Math.sin( 2.3 * x + 1.1 * z ) * Math.sin( 2.1 * y - 0.7 * x ) * Math.cos( 1.7 * z + 0.6 * y ) : 0 );
  return field( parts, folds );
}

/**
 * Visual pathway on the viewer's side, cm: back of the eye -> optic nerve -> chiasm -> optic tract -> lateral geniculate body ->
 * optic radiation -> primary visual cortex at the back of the brain (the occipital lobe). A schematic course, not a dissection.
 */
export const PATHWAY = [
  [ EYE.x - EYE.r * 0.9, EYE.y, EYE.z ], [ 4.6, -0.6, 2.2 ], [ 2.6, -1.1, 0.4 ], [ 0.8, -1.0, 1.4 ], [ -0.8, -0.6, 2.4 ],
  [ -3.6, 0.3, 2.9 ], [ -6.4, 1.4, 2.2 ], [ -8.0, 2.0, 1.2 ]
];

const cache = new Map();
/**
 * Mesh buffers, cached per grid size (every screen of the sim builds the same bust).
 * @param {'bust'|'brain'} which @param {number} cell grid spacing, cm
 */
export function meshOf( which, cell ) {
  const key = `${which}:${cell}`;
  if ( !cache.has( key ) ) {
    cache.set( key, which === 'bust' ?
      surfaceNets( bustField(), { min: [ -12.5, BUST_BOTTOM - 1.5, -23 ], max: [ 13, 14, 23 ] }, cell ) :
      surfaceNets( brainField(), { min: [ -9.8, -7.5, -7.5 ], max: [ 7.6, 10.4, 7.5 ] }, cell ) );
  }
  return cache.get( key );
}

let bustF = null;
/** Signed distance (cm, negative inside) to the bust surface: used by the QA sweeps to test other objects against it. */
export function bustDistance( x, y, z ) { bustF = bustF || bustField(); return bustF( x, y, z ); }

/**
 * Where light coming from +x first meets the bust: for a grid over (z, y) in head cm, the largest x on the surface (the face
 * seen from the flashlights). The solid beam is drawn only in front of this surface, so it ends on the skin (and in the eye on
 * its axis) instead of passing through the nose and lips. x is searched from X1 down to X0; a column that never meets the bust
 * holds X0 (the beam, which ends at the eye near x = 8, is never cut there). Cached.
 * @returns {{ data: Uint8Array, nz: number, ny: number, z0: number, y0: number, zs: number, ys: number, x0: number, x1: number }}
 */
let frontCache = null;
export function faceFront() {
  if ( frontCache ) { return frontCache; }
  const f = bustDistance, step = 0.25, z0 = -8, z1 = 14, y0 = -12, y1 = 8, X0 = 0, X1 = 14;
  const nz = Math.round( ( z1 - z0 ) / step ) + 1, ny = Math.round( ( y1 - y0 ) / step ) + 1;
  const data = new Uint8Array( nz * ny * 4 );
  for ( let j = 0; j < ny; j++ ) {
    const y = y0 + j * step;
    for ( let i = 0; i < nz; i++ ) {
      const z = z0 + i * step;
      let front = X0;
      let xa = X1;
      if ( f( xa, y, z ) < 0 ) { front = X1; }
      else {
        for ( let x = X1 - 0.25; x >= 2; x -= 0.25 ) {
          if ( f( x, y, z ) < 0 ) { let lo = x, hi = xa; for ( let b = 0; b < 7; b++ ) { const m = ( lo + hi ) / 2; if ( f( m, y, z ) < 0 ) { lo = m; } else { hi = m; } } front = lo; break; }
          xa = x;
        }
      }
      const v = Math.round( 255 * ( front - X0 ) / ( X1 - X0 ) );
      const k = ( j * nz + i ) * 4;
      data[ k ] = v; data[ k + 1 ] = v; data[ k + 2 ] = v; data[ k + 3 ] = 255;
    }
  }
  // texel i covers z0 + (i +- 0.5) step: the texture's [0, 1] runs from half a step before the first sample to half a step after the last
  frontCache = { data, nz, ny, z0: z0 - step / 2, y0: y0 - step / 2, zs: nz * step, ys: ny * step, x0: X0, x1: X1 };
  return frontCache;
}
