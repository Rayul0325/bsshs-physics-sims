// Depth (z) for spheres whose screen places are fixed by the PhET model. The fixed 「고정」 view is orthographic, so z never moves a
// sphere on screen; it only decides which sphere is in front and keeps them apart in 3D. Pure geometry, no physics:
// the screen places (x, y) come from the model, z is chosen so that no two spheres overlap and the 2D drawing order is kept
// (the sphere PhET draws on top is the one in front wherever the two discs overlap on screen).

/** Smallest z distance two spheres need so that they do not overlap: 0 when their discs are apart on screen. */
export function separation( a, b, gap = 0 ) {
  const s = a.r + b.r + gap, d2 = ( a.x - b.x ) ** 2 + ( a.y - b.y ) ** 2;
  return d2 < s * s ? Math.sqrt( s * s - d2 ) : 0;
}

/**
 * Stacks spheres toward the viewer: `items` in back-to-front drawing order, each { x, y, r, base }. Item i gets
 * z = max( base, z_j + separation ) over every earlier item j and every `fixed` sphere ({ x, y, r, z }) whose disc it overlaps,
 * so it is in front of all of them where they overlap and touches none of them.
 * @param {{ x: number, y: number, r: number, base?: number }[]} items
 * @param {{ x: number, y: number, r: number, z: number }[]} [fixed]
 * @param {number} [gap] - extra clearance (px)
 * @returns {number[]} z per item
 */
export function stackForward( items, fixed = [], gap = 0.2 ) {
  const z = [];
  for ( let i = 0; i < items.length; i++ ) {
    const a = items[ i ];
    let zi = a.base || 0;
    for ( const f of fixed ) { const s = separation( a, f, gap ); if ( s > 0 ) { zi = Math.max( zi, f.z + s ); } }
    for ( let j = 0; j < i; j++ ) { const s = separation( a, items[ j ], gap ); if ( s > 0 ) { zi = Math.max( zi, z[ j ] + s ); } }
    z.push( zi );
  }
  return z;
}

/**
 * One sphere behind the `fixed` ones it overlaps on screen: z = min( base, z_f - separation ).
 * @param {{ x: number, y: number, r: number, base?: number }} a @param {{ x: number, y: number, r: number, z: number }[]} fixed
 * @param {number} [gap]
 */
export function behind( a, fixed, gap = 0.2 ) {
  let z = a.base || 0;
  for ( const f of fixed ) { const s = separation( a, f, gap ); if ( s > 0 ) { z = Math.min( z, f.z - s ); } }
  return z;
}

/**
 * The nucleus: nucleons at their model places, PhET's z-layers (1 = front) kept. Back-to-front order is layer descending, then
 * farther from the centre first; the packed nucleus is centred on z = 0 (half in front of the atom plane, half behind).
 * @param {{ x: number, y: number, r: number, layer: number }[]} nucleons
 * @param {{ x: number, y: number }} centre
 * @returns {number[]} z per nucleon (same order as given)
 */
export function packNucleus( nucleons, centre ) {
  if ( !nucleons.length ) { return []; }
  const order = nucleons.map( ( n, i ) => i ).sort( ( i, j ) => ( nucleons[ j ].layer - nucleons[ i ].layer ) ||
    ( Math.hypot( nucleons[ j ].x - centre.x, nucleons[ j ].y - centre.y ) - Math.hypot( nucleons[ i ].x - centre.x, nucleons[ i ].y - centre.y ) ) || ( i - j ) );
  const zs = stackForward( order.map( i => ( { ...nucleons[ i ], base: 0 } ) ) );
  const lo = Math.min( ...zs ), hi = Math.max( ...zs ), mid = ( lo + hi ) / 2;
  const out = new Array( nucleons.length );
  order.forEach( ( i, k ) => { out[ i ] = zs[ k ] - mid; } );
  return out;
}
