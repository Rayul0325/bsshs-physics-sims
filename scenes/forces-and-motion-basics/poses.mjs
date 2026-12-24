// Mannequin poses of the forces-and-motion-basics scene as plain data (no three.js): one pose per PhET figure image
// (pullers standing / leaning in three sizes, the pusher's straight-on, push frames 0 / 15 / 30 and fallen pictures, the
// girl and the man standing / sitting / holding). Coordinates are the image's own px: x right, y DOWN, z toward the
// viewer, the image occupying [0, w] x [0, h], so a figure built from a pose lands exactly where PhET draws that image
// (the 3D object follows the image's node). Joint places were read off the PhET pictures (pinned 2.6 images); the body is a
// smooth jointed mannequin (owner decision 2026-11-07: no face, no clothing pattern).
//
// facing: 'right' / 'left' = profile looking along +x / -x (near limbs at +z), 'front' = looking at the viewer (+z).
// size: nominal standing height of the figure family (px), the limb thickness scales with it.

const P = ( x, y, z ) => ( z === undefined ? [ x, y ] : [ x, y, z ] );

/** @typedef {[number, number] | [number, number, number]} Pt */

export const POSES = Object.freeze( {
  // ---- tug-of-war pullers (PullerNode images; the blue team faces right, red images are mirror pictures) --------------
  pullLargeStand: {
    w: 86, h: 233, size: 233, facing: 'right',
    head: { c: P( 43, 22 ), a: 19, b: 14 }, neck: [ P( 42, 55 ), P( 44, 38 ) ],
    chest: { c: P( 39, 82 ), a: 30, s: 23, l: 21 }, waist: P( 39, 116 ), pelvis: { c: P( 40, 127 ), a: 13, s: 17, l: 18 },
    armN: [ P( 42, 64 ), P( 40, 100 ), P( 74, 131 ) ], armF: [ P( 36, 64 ), P( 30, 100 ), P( 60, 127 ) ],
    legN: [ P( 46, 134 ), P( 67, 182 ), P( 60, 219 ), P( 55, 226 ), P( 78, 227 ) ],
    legF: [ P( 34, 134 ), P( 27, 194 ), P( 14, 219 ), P( 9, 226 ), P( 29, 227 ) ]
  },
  pullLargeLean: {
    w: 180, h: 160, size: 233, facing: 'right',
    head: { c: P( 35, 19 ), a: 18, b: 15 }, neck: [ P( 62, 36 ), P( 48, 25 ) ],
    chest: { c: P( 78, 53 ), a: 30, s: 22, l: 21 }, waist: P( 96, 71 ), pelvis: { c: P( 108, 82 ), a: 13, s: 17, l: 18 },
    armN: [ P( 76, 44 ), P( 110, 55 ), P( 139, 57 ) ], armF: [ P( 70, 42 ), P( 104, 52 ), P( 133, 55 ) ],
    legN: [ P( 112, 88 ), P( 157, 108 ), P( 157, 144 ), P( 152, 151 ), P( 174, 152 ) ],
    legF: [ P( 102, 88 ), P( 90, 137 ), P( 50, 145 ), P( 45, 141 ), P( 52, 154 ) ]
  },
  pullSmallStand: {
    w: 61, h: 141, size: 141, facing: 'right',
    head: { c: P( 21, 17 ), a: 15, b: 11 }, neck: [ P( 21, 39 ), P( 21, 29 ) ],
    chest: { c: P( 20, 54 ), a: 18, s: 14, l: 13 }, waist: P( 20, 72 ), pelvis: { c: P( 20, 80 ), a: 9, s: 11, l: 11 },
    armN: [ P( 23, 44 ), P( 31, 58 ), P( 51, 42 ) ], armF: [ P( 18, 44 ), P( 25, 58 ), P( 45, 44 ) ],
    legN: [ P( 24, 86 ), P( 38, 106 ), P( 33, 131 ), P( 30, 136 ), P( 45, 137 ) ],
    legF: [ P( 17, 86 ), P( 14, 110 ), P( 8, 131 ), P( 5, 136 ), P( 18, 137 ) ]
  },
  pullSmallLean: {
    w: 91, h: 117, size: 141, facing: 'right',
    head: { c: P( 17, 14 ), a: 13, b: 11 }, neck: [ P( 33, 29 ), P( 24, 21 ) ],
    chest: { c: P( 42, 41 ), a: 18, s: 13, l: 13 }, waist: P( 51, 56 ), pelvis: { c: P( 56, 63 ), a: 9, s: 11, l: 11 },
    armN: [ P( 42, 32 ), P( 58, 27 ), P( 74, 12 ) ], armF: [ P( 37, 30 ), P( 53, 25 ), P( 69, 14 ) ],
    legN: [ P( 60, 67 ), P( 85, 82 ), P( 85, 108 ), P( 82, 112 ), P( 91, 113 ) ],
    legF: [ P( 52, 67 ), P( 48, 99 ), P( 28, 107 ), P( 25, 103 ), P( 27, 113 ) ]
  },

  // ---- the pusher (PusherNode images, facing right; the left pictures are mirror pictures) ----------------------------
  pushStraight: {
    w: 50, h: 142, size: 147, facing: 'front',
    head: { c: P( 26, 17 ), a: 14, b: 10.5 }, neck: [ P( 26, 37 ), P( 26, 28 ) ],
    chest: { c: P( 26, 53 ), a: 17, s: 11, l: 16 }, waist: P( 26, 70 ), pelvis: { c: P( 26, 80 ), a: 9, s: 10, l: 13 },
    armN: [ P( 42, 43, 0 ), P( 44, 70, 0 ), P( 44, 94, 2 ) ], armF: [ P( 10, 43, 0 ), P( 8, 70, 0 ), P( 8, 94, 2 ) ],
    legN: [ P( 33, 88, 0 ), P( 35, 114, 1 ), P( 35, 134, 0 ), P( 35, 137, -3 ), P( 35, 138, 8 ) ],
    legF: [ P( 19, 88, 0 ), P( 17, 114, 1 ), P( 17, 134, 0 ), P( 17, 137, -3 ), P( 17, 138, 8 ) ]
  },
  push0: {
    w: 56, h: 147, size: 147, facing: 'right',
    head: { c: P( 31, 17 ), a: 15, b: 11 }, neck: [ P( 29, 38 ), P( 30, 29 ) ],
    chest: { c: P( 28, 56 ), a: 16, s: 12.5, l: 13 }, waist: P( 29, 72 ), pelvis: { c: P( 29, 81 ), a: 9, s: 11, l: 11.5 },
    armN: [ P( 27, 42 ), P( 28, 62 ), P( 50, 62 ) ], armF: [ P( 24, 42 ), P( 24, 62 ), P( 47, 60 ) ],
    legN: [ P( 31, 88 ), P( 30, 118 ), P( 27, 139 ), P( 23, 142 ), P( 36, 143 ) ],
    legF: [ P( 24, 88 ), P( 16, 119 ), P( 8, 139 ), P( 4, 142 ), P( 17, 143 ) ]
  },
  push15: {
    w: 100, h: 128, size: 147, facing: 'right',
    head: { c: P( 77, 17 ), a: 15, b: 11 }, neck: [ P( 64, 38 ), P( 70, 29 ) ],
    chest: { c: P( 56, 53 ), a: 16, s: 12.5, l: 13 }, waist: P( 51, 67 ), pelvis: { c: P( 48, 76 ), a: 9, s: 11, l: 11.5 },
    armN: [ P( 60, 40 ), P( 72, 51 ), P( 94, 42 ) ], armF: [ P( 56, 40 ), P( 68, 50 ), P( 91, 40 ) ],
    legN: [ P( 52, 82 ), P( 68, 98 ), P( 63, 120 ), P( 59, 123 ), P( 74, 124 ) ],
    legF: [ P( 44, 82 ), P( 27, 101 ), P( 7, 115 ), P( 4, 113 ), P( 10, 124 ) ]
  },
  push30: {
    w: 120, h: 107, size: 147, facing: 'right',
    head: { c: P( 92, 15 ), a: 15, b: 11 }, neck: [ P( 78, 30 ), P( 85, 22 ) ],
    chest: { c: P( 69, 47 ), a: 16, s: 12.5, l: 13 }, waist: P( 63, 64 ), pelvis: { c: P( 60, 73 ), a: 9, s: 11, l: 11.5 },
    armN: [ P( 74, 34 ), P( 93, 33 ), P( 113, 14 ) ], armF: [ P( 70, 33 ), P( 89, 31 ), P( 109, 16 ) ],
    legN: [ P( 66, 77 ), P( 89, 76 ), P( 88, 98 ), P( 84, 101 ), P( 97, 102 ) ],
    legF: [ P( 55, 78 ), P( 32, 88 ), P( 8, 91 ), P( 5, 89 ), P( 9, 102 ) ]
  },
  pushFallen: {
    w: 152, h: 105, size: 147, facing: 'front',
    head: { c: P( 80, 30 ), a: 16, b: 12 }, neck: [ P( 81, 52 ), P( 81, 44 ) ],
    chest: { c: P( 81, 68 ), a: 16, s: 11, l: 15 }, waist: P( 80, 85 ), pelvis: { c: P( 80, 94 ), a: 9, s: 10, l: 13 },
    armN: [ P( 89, 56, 4 ), P( 102, 33, 8 ), P( 109, 12, 6 ) ], armF: [ P( 74, 56, 4 ), P( 91, 34, 8 ), P( 98, 9, 6 ) ],
    legN: [ P( 88, 98, 2 ), P( 112, 99, 4 ), P( 137, 99, 2 ), P( 139, 101, 0 ), P( 144, 93, 2 ) ],
    legF: [ P( 72, 98, 2 ), P( 44, 99, 4 ), P( 15, 99, 2 ), P( 13, 101, 0 ), P( 8, 93, 2 ) ]
  },

  // ---- the girl and the man of the motion screens (ItemNode images; sitting pictures face left) ------------------------
  girlStand: {
    w: 65, h: 196, size: 196, facing: 'front',
    head: { c: P( 33, 20 ), a: 19, b: 15 }, neck: [ P( 33, 46 ), P( 33, 36 ) ],
    chest: { c: P( 33, 70 ), a: 25, s: 12, l: 17 }, waist: P( 33, 96 ), pelvis: { c: P( 33, 110 ), a: 12, s: 11, l: 15 },
    armN: [ P( 50, 54, 0 ), P( 53, 88, 0 ), P( 52, 118, 2 ) ], armF: [ P( 16, 54, 0 ), P( 13, 88, 0 ), P( 14, 118, 2 ) ],
    legN: [ P( 40, 119, 0 ), P( 41, 157, 1 ), P( 41, 187, 0 ), P( 41, 190, -4 ), P( 41, 191, 8 ) ],
    legF: [ P( 26, 119, 0 ), P( 25, 157, 1 ), P( 25, 187, 0 ), P( 25, 190, -4 ), P( 25, 191, 8 ) ]
  },
  girlSit: {
    w: 88, h: 126, size: 196, facing: 'left',
    head: { c: P( 55, 24 ), a: 19, b: 15 }, neck: [ P( 62, 50 ), P( 59, 40 ) ],
    chest: { c: P( 64, 72 ), a: 23, s: 12, l: 15 }, waist: P( 66, 96 ), pelvis: { c: P( 68, 108 ), a: 11, s: 13, l: 14 },
    armN: [ P( 58, 57, 15 ), P( 40, 62, 18 ), P( 22, 75, 13 ) ], armF: [ P( 58, 57, -15 ), P( 40, 64, -18 ), P( 22, 77, -13 ) ],
    legN: [ P( 64, 110, 8 ), P( 25, 72, 9 ), P( 27, 113, 9 ), P( 32, 119, 9 ), P( 13, 120, 9 ) ],
    legF: [ P( 64, 110, -8 ), P( 27, 74, -9 ), P( 29, 113, -9 ), P( 34, 119, -9 ), P( 15, 120, -9 ) ]
  },
  girlHold: {
    w: 88, h: 126, size: 196, facing: 'left',
    head: { c: P( 55, 24 ), a: 19, b: 15 }, neck: [ P( 62, 50 ), P( 59, 40 ) ],
    chest: { c: P( 64, 72 ), a: 23, s: 12, l: 15 }, waist: P( 66, 96 ), pelvis: { c: P( 68, 108 ), a: 11, s: 13, l: 14 },
    armN: [ P( 58, 57, 15 ), P( 40, 34, 20 ), P( 30, 7, 14 ) ], armF: [ P( 58, 57, -15 ), P( 56, 32, -20 ), P( 52, 7, -14 ) ],
    legN: [ P( 64, 110, 8 ), P( 25, 72, 9 ), P( 27, 113, 9 ), P( 32, 119, 9 ), P( 13, 120, 9 ) ],
    legF: [ P( 64, 110, -8 ), P( 27, 74, -9 ), P( 29, 113, -9 ), P( 34, 119, -9 ), P( 15, 120, -9 ) ]
  },
  manStand: {
    w: 83, h: 280, size: 280, facing: 'front',
    head: { c: P( 41, 22 ), a: 21, b: 15 }, neck: [ P( 41, 52 ), P( 41, 40 ) ],
    chest: { c: P( 41, 89 ), a: 37, s: 16, l: 25 }, waist: P( 41, 128 ), pelvis: { c: P( 41, 146 ), a: 16, s: 15, l: 22 },
    armN: [ P( 66, 63, 0 ), P( 71, 112, 0 ), P( 67, 155, 3 ) ], armF: [ P( 16, 63, 0 ), P( 11, 112, 0 ), P( 15, 155, 3 ) ],
    legN: [ P( 52, 160, 0 ), P( 54, 215, 1 ), P( 56, 266, 0 ), P( 56, 272, -6 ), P( 56, 273, 13 ) ],
    legF: [ P( 30, 160, 0 ), P( 28, 215, 1 ), P( 27, 266, 0 ), P( 27, 272, -6 ), P( 27, 273, 13 ) ]
  },
  manSit: {
    w: 107, h: 161, size: 280, facing: 'left',
    head: { c: P( 70, 34 ), a: 21, b: 15 }, neck: [ P( 77, 66 ), P( 74, 52 ) ],
    chest: { c: P( 80, 96 ), a: 30, s: 16, l: 22 }, waist: P( 82, 124 ), pelvis: { c: P( 84, 140 ), a: 14, s: 18, l: 20 },
    armN: [ P( 74, 75, 21 ), P( 50, 80, 25 ), P( 26, 96, 18 ) ], armF: [ P( 74, 75, -21 ), P( 50, 82, -25 ), P( 26, 98, -18 ) ],
    legN: [ P( 78, 142, 11 ), P( 29, 86, 12 ), P( 35, 145, 12 ), P( 41, 152, 12 ), P( 18, 154, 12 ) ],
    legF: [ P( 78, 142, -11 ), P( 31, 88, -12 ), P( 37, 145, -12 ), P( 43, 152, -12 ), P( 20, 154, -12 ) ]
  },
  manHold: {
    w: 107, h: 161, size: 280, facing: 'left',
    head: { c: P( 70, 34 ), a: 21, b: 15 }, neck: [ P( 77, 66 ), P( 74, 52 ) ],
    chest: { c: P( 80, 96 ), a: 30, s: 16, l: 22 }, waist: P( 82, 124 ), pelvis: { c: P( 84, 140 ), a: 14, s: 18, l: 20 },
    armN: [ P( 74, 75, 21 ), P( 46, 44, 27 ), P( 34, 10, 18 ) ], armF: [ P( 74, 75, -21 ), P( 70, 40, -27 ), P( 66, 10, -18 ) ],
    legN: [ P( 78, 142, 11 ), P( 29, 86, 12 ), P( 35, 145, 12 ), P( 41, 152, 12 ), P( 18, 154, 12 ) ],
    legF: [ P( 78, 142, -11 ), P( 31, 88, -12 ), P( 37, 145, -12 ), P( 43, 152, -12 ), P( 20, 154, -12 ) ]
  }
} );

/** Limb radii as a fraction of the figure's nominal standing height. */
export const LIMB = Object.freeze( { neck: 0.028, upperArm: 0.033, forearm: 0.027, hand: 0.031, thigh: 0.045, shin: 0.034, foot: 0.027 } );

const mapPts = ( pose, f ) => {
  const pt = p => f( p );
  const out = { ...pose };
  out.head = { ...pose.head, c: pt( pose.head.c ) };
  out.neck = pose.neck.map( pt );
  out.chest = { ...pose.chest, c: pt( pose.chest.c ) };
  out.pelvis = { ...pose.pelvis, c: pt( pose.pelvis.c ) };
  out.waist = pt( pose.waist );
  for ( const k of [ 'armN', 'armF', 'legN', 'legF' ] ) { out[ k ] = pose[ k ].map( pt ); }
  return out;
};

/** The same pose drawn at another image size (PhET's medium pullers are the large pictures scaled). */
export function scalePose( pose, w, h ) {
  const sx = w / pose.w, sy = h / pose.h, s = Math.sqrt( sx * sy );
  const out = mapPts( pose, p => ( p.length === 3 ? [ p[ 0 ] * sx, p[ 1 ] * sy, p[ 2 ] * s ] : [ p[ 0 ] * sx, p[ 1 ] * sy ] ) );
  out.w = w; out.h = h; out.size = pose.size * sy;
  for ( const k of [ 'head', 'chest', 'pelvis' ] ) { out[ k ] = { ...out[ k ] }; for ( const r of [ 'a', 'b', 's', 'l' ] ) { if ( r in out[ k ] ) { out[ k ][ r ] *= s; } } }
  return out;
}

/**
 * A push frame between the keyframes 0, 15 and 30 (PhET draws 31 pictures of growing effort). The pictures are anchored at
 * their bottom-right corner (feet on the floor, hands at the load), so joints are blended relative to that corner and put
 * into a w x h picture.
 * @param {number} index 0..30 @param {number} w @param {number} h
 */
export function pushFrame( index, w, h ) {
  const i = Math.max( 0, Math.min( 30, index ) );
  const [ a, b, t ] = i <= 15 ? [ POSES.push0, POSES.push15, i / 15 ] : [ POSES.push15, POSES.push30, ( i - 15 ) / 15 ];
  return blendPoses( a, b, t, w, h );
}

/** Blend two poses anchored at the bottom-right corner, into a w x h picture. */
export function blendPoses( a, b, t, w, h ) {
  const ra = mapPts( a, p => [ p[ 0 ] - a.w, p[ 1 ] - a.h, p[ 2 ] ] ), rb = mapPts( b, p => [ p[ 0 ] - b.w, p[ 1 ] - b.h, p[ 2 ] ] );
  const mix = ( p, q ) => [ p[ 0 ] + ( q[ 0 ] - p[ 0 ] ) * t + w, p[ 1 ] + ( q[ 1 ] - p[ 1 ] ) * t + h, ...( p[ 2 ] === undefined && q[ 2 ] === undefined ? [] : [ ( p[ 2 ] || 0 ) + ( ( q[ 2 ] || 0 ) - ( p[ 2 ] || 0 ) ) * t ] ) ];
  const out = { ...a, w, h };
  out.head = { ...a.head, c: mix( ra.head.c, rb.head.c ) };
  out.neck = ra.neck.map( ( p, k ) => mix( p, rb.neck[ k ] ) );
  out.chest = { ...a.chest, c: mix( ra.chest.c, rb.chest.c ) };
  out.pelvis = { ...a.pelvis, c: mix( ra.pelvis.c, rb.pelvis.c ) };
  out.waist = mix( ra.waist, rb.waist );
  for ( const k of [ 'armN', 'armF', 'legN', 'legF' ] ) { out[ k ] = ra[ k ].map( ( p, j ) => mix( p, rb[ k ][ j ] ) ); }
  return out;
}

/** The pose mirrored left-right inside its picture (PhET's flipped images): x -> w - x, the facing turns. */
export function mirrorPose( pose ) {
  const out = mapPts( pose, p => ( p.length === 3 ? [ pose.w - p[ 0 ], p[ 1 ], p[ 2 ] ] : [ pose.w - p[ 0 ], p[ 1 ] ] ) );
  out.facing = pose.facing === 'right' ? 'left' : pose.facing === 'left' ? 'right' : 'front';
  if ( pose.facing === 'front' ) { [ out.armN, out.armF, out.legN, out.legF ] = [ out.armF, out.armN, out.legF, out.legN ]; }
  return out;
}

/** Puller pose for PhET's size and picture (leaning = the pulling picture). */
export function pullerPose( size, leaning, w, h ) {
  if ( size === 'small' ) { return scalePose( leaning ? POSES.pullSmallLean : POSES.pullSmallStand, w, h ); }
  return scalePose( leaning ? POSES.pullLargeLean : POSES.pullLargeStand, w, h );
}
