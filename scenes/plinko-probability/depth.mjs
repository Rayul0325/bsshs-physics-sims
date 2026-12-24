// Depth of the marbles in the plinko 3D scene (layout px, z toward the viewer). The model places balls in the board's
// plane only and never makes them collide: two balls may overlap in the plane (by ~1 px in the Intro stacks, more in
// flight). A 3D ball is a solid sphere, so balls that overlap in the plane are kept apart in depth. Older balls (earlier in
// the model list) have the right of way: a ball only makes room for the balls created before it. It keeps its depth while
// that depth is free of them, moves to the nearest free depth when one reaches it (continuously: the occupied interval
// grows from zero width as two balls start to overlap), and otherwise drifts back toward its rest depth (z = 0) only through
// free depth, so no ball ever passes through another. The in-plane position
// stays the model's. Pure functions (no three.js), so the QA sweep runs exactly this code outside the page.

/**
 * Allowed depth range for a ball at layout (x, y) with radius r:
 *   - inside a round Intro tube once the ball is below its rim: [-lim, lim] (the tube's inner radius);
 *   - inside the funnel (the ball reaches above the mouth): [zLo, zHi] (the funnel is a deep trough; default [-zLim, zLim].
 *     The scene uses [0, 2 zLim]: the trough lies in front of the ball plane, so its back wall stays shallow and the oblique
 *     view does not lift the funnel's back rim above PhET's hopper);
 *   - between the funnel and the first pin row: the lower bound rises linearly from zLo to 0 (when zLo < 0), so a ball that
 *     left the funnel behind the ball plane comes forward before it reaches the pins;
 *   - on the board: [0, far] (in front of the pin tips).
 * @param {{ tubes?: { centres: number[], rIn: number, rimY: number } | null, hopper?: { mouthY: number, zLim?: number, zLo?: number, zHi?: number } | null, pinTopY?: number }} g
 * @returns {( x: number, y: number, r: number ) => [ number, number ]}
 */
export function depthRangeFor( g ) {
  const tubes = g.tubes || null, hopper = g.hopper || null;
  return ( x, y, r ) => {
    if ( tubes && y + r > tubes.rimY ) {
      let best = null;
      for ( const cx of tubes.centres ) { const dx = Math.abs( x - cx ); if ( dx <= tubes.rIn ) { best = dx; break; } }
      if ( best !== null ) { const lim = Math.sqrt( Math.max( 0, ( tubes.rIn - r ) ** 2 - best * best ) ); return [ -lim, lim ]; }
    }
    const far = 8 * r + 40;
    if ( hopper ) {
      const zLo = hopper.zLo ?? -hopper.zLim, zHi = hopper.zHi ?? hopper.zLim;
      if ( y - r < hopper.mouthY ) { return [ zLo, zHi ]; }
      const y0 = hopper.mouthY + r, y1 = ( g.pinTopY ?? y0 ) - r;
      if ( zLo < 0 && y < y1 && y1 > y0 ) { return [ zLo * ( y1 - y ) / ( y1 - y0 ), far ]; }
    }
    return [ 0, far ];
  };
}

/**
 * Updates `b.z` of every ball in `list` ({ x, y, r, z }, z = last frame's depth or 0 for a new ball), oldest first: every
 * pair (i, j) with j < i is separated by ball i, so one pass leaves no two balls overlapping (unless a ball's allowed range
 * has no free depth at all, which the QA sweep counts).
 * @param {{ x: number, y: number, r: number, z: number }[]} list
 * @param {number} dt seconds since the last frame (drift speed 60 px/s)
 * @param {( x: number, y: number, r: number ) => [ number, number ]} range
 */
export function solveDepth( list, dt, range ) {
  const n = list.length;
  const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
  {
    for ( let i = 0; i < n; i++ ) {
      const b = list[ i ];
      const [ lo, hi ] = range( b.x, b.y, b.r );
      const iv = [];
      for ( let j = 0; j < i; j++ ) {
        const o = list[ j ], d = Math.hypot( o.x - b.x, o.y - b.y ), rr = b.r + o.r;
        if ( d < rr ) { const s = Math.sqrt( rr * rr - d * d ) + 0.05; iv.push( [ o.z - s, o.z + s ] ); }
      }
      const free = z => z >= lo - 1e-6 && z <= hi + 1e-6 && iv.every( ( [ a, c ] ) => z <= a + 1e-6 || z >= c - 1e-6 );
      let z = clamp( b.z, lo, hi );
      if ( free( z ) ) {
        { // drift toward the rest depth without entering an occupied interval
          const rest = clamp( 0, lo, hi ), step = 60 * dt;
          if ( z > rest ) { let t = Math.max( rest, z - step ); for ( const [ , c ] of iv ) { if ( c <= z + 1e-6 && c > t ) { t = c; } } z = t; }
          else if ( z < rest ) { let t = Math.min( rest, z + step ); for ( const [ a ] of iv ) { if ( a >= z - 1e-6 && a < t ) { t = a; } } z = t; }
        }
      }
      else {
        const cands = [ lo, hi, ...iv.flat() ].filter( c => c >= lo - 1e-6 && c <= hi + 1e-6 && free( c ) );
        if ( cands.length ) { z = cands.reduce( ( a, c ) => ( Math.abs( c - z ) < Math.abs( a - z ) ? c : a ) ); }
      }
      b.z = z;
    }
  }
  // a ball with no free depth in its own range (a narrow tube) leaves an overlap with an older ball: then the older one moves
  // to its nearest free depth (all other balls considered)
  for ( let i = 0; i < n; i++ ) {
    const b = list[ i ];
    for ( let j = 0; j < i; j++ ) {
      const o = list[ j ], d = Math.hypot( o.x - b.x, o.y - b.y ), rr = b.r + o.r;
      if ( d >= rr || Math.abs( o.z - b.z ) >= Math.sqrt( rr * rr - d * d ) ) { continue; }
      const [ lo, hi ] = range( o.x, o.y, o.r );
      const iv = [];
      for ( let k = 0; k < n; k++ ) {
        if ( k === j ) { continue; }
        const q = list[ k ], dk = Math.hypot( q.x - o.x, q.y - o.y ), rk = o.r + q.r;
        if ( dk < rk ) { const s = Math.sqrt( rk * rk - dk * dk ) + 0.05; iv.push( [ q.z - s, q.z + s ] ); }
      }
      const free = z => z >= lo - 1e-6 && z <= hi + 1e-6 && iv.every( ( [ a, c ] ) => z <= a + 1e-6 || z >= c - 1e-6 );
      const cands = [ lo, hi, ...iv.flat() ].filter( c => c >= lo - 1e-6 && c <= hi + 1e-6 && free( c ) );
      if ( cands.length ) { o.z = cands.reduce( ( a, c ) => ( Math.abs( c - o.z ) < Math.abs( a - o.z ) ? c : a ) ); }
    }
  }
}
