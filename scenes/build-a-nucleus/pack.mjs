// Depth (z) for spheres whose screen places are fixed by the PhET model. The fixed 「고정」 view is orthographic, so z never moves a
// sphere on screen; it only decides which sphere is in front and keeps them apart in 3D. Pure geometry, no physics: the screen
// places (x, y) come from the model, z is chosen so that no two spheres overlap and the 2D drawing order is kept (the sphere PhET
// draws on top is the nearer one wherever two discs overlap on screen). Same method as the build-an-atom scene (written there first).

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
 * The first `n` sites of a face-centred cubic packing of spheres of radius `r` (nearest neighbours 2r + gap apart: no two spheres
 * touch), nearest the centre first: a round ball of n spheres, as tight as equal spheres pack (74 % of the volume). The 「돌려 보기」
 * view stacks the nucleus this way, because PhET's flat on-screen spiral would make a large nucleus far deeper than wide.
 * @param {number} n @param {number} r @param {number} [gap]
 * @returns {{ x: number, y: number, z: number }[]}
 */
export function ballSites( n, r, gap = 0.4 ) {
  if ( !( n > 0 ) ) { return []; }
  const a = ( 2 * r + gap ) / Math.SQRT2; // cube edge / 2: the sites are a (i, j, k) with i + j + k even
  const m = Math.ceil( Math.cbrt( n ) ) + 2;
  const sites = [];
  for ( let i = -m; i <= m; i++ ) for ( let j = -m; j <= m; j++ ) for ( let k = -m; k <= m; k++ ) {
    if ( ( ( i + j + k ) % 2 + 2 ) % 2 === 0 ) { sites.push( { x: a * i, y: a * j, z: a * k } ); }
  }
  const key = p => Math.round( ( p.x * p.x + p.y * p.y + p.z * p.z ) * 1e6 );
  sites.sort( ( p, q ) => ( key( p ) - key( q ) ) || ( p.z - q.z ) || ( p.y - q.y ) || ( p.x - q.x ) );
  return sites.slice( 0, n );
}
