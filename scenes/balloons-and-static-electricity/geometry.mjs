// Shapes and depth lanes of the balloons-and-static-electricity 3D scene (pure functions, no three.js). Not physics: where the
// rubber balloon's skin is, how far two balloons must sit apart in depth so they never pass through each other, and where a
// balloon's string runs. Coordinates: a balloon's own layout px (origin = the model position, the top-left of PhET's
// balloon image, x right, y down), z toward the viewer.

/**
 * The balloon body: PhET's pick shape is an ellipse (BalloonNode: centre (w/2, 0.91 h/2), radii 0.51 w and 0.465 h of the
 * 134 x 223 image) plus a nub rectangle under it (x 60.3..73.7, y 200.7..223). The 3D body is a body of revolution about
 * the vertical axis through that centre, as wide as the image (67, so a balloon at the wall's drag limit touches it), slightly
 * egg-shaped (at most 3 px narrower than the ellipse in its lower half), with a neck and a tied knot inside the nub rectangle.
 */
export const BALLOON = Object.freeze( { cx: 67, cy: 101.465, rx: 67, ry: 103.695, neckR: 4.2, knotY: 209, knotR: 6.2, knotBottom: 215, tie: Object.freeze( { x: 69, y: 211 } ) } );

/** Radius of the body's horizontal cross-section at local y (0 above the top or below the knot). @param {number} y */
export function bodyRadius( y ) {
  const B = BALLOON;
  const u = ( y - B.cy ) / B.ry;
  if ( u < -1 ) { return 0; }
  let r = u < 1 ? B.rx * Math.sqrt( 1 - u * u ) * ( 1 - 0.12 * Math.max( 0, u ) ** 2 ) : 0;
  if ( y > B.cy + 0.9 * B.ry ) { // neck and knot: a rubber ring rolled at the mouth, tied (all inside PhET's nub rectangle)
    if ( y <= B.knotY - B.knotR + 1 ) { r = Math.max( r, B.neckR ); }
    else if ( y <= B.knotBottom ) { const k = ( y - B.knotY ) / ( B.knotBottom - B.knotY + 1.2 ); r = Math.max( r, B.knotR * Math.sqrt( Math.max( 0, 1 - k * k ) ), y < B.knotY ? B.neckR : 0 ); }
    else { r = 0; }
  }
  return r;
}

/** Lathe profile of the whole balloon from top to the knot: [ [ r, y ], ... ] (local px, y down). @param {number} [n] */
export function balloonProfile( n = 72 ) {
  const B = BALLOON, out = [ [ 0, B.cy - B.ry ] ];
  for ( let i = 1; i < n; i++ ) { const a = Math.PI * i / n, y = B.cy - B.ry * Math.cos( a ); out.push( [ bodyRadius( y ), y ] ); }
  for ( let y = B.cy + B.ry * Math.cos( Math.PI / n ); y <= B.knotBottom; y += 0.5 ) { if ( y > out[ out.length - 1 ][ 1 ] + 0.25 ) { out.push( [ bodyRadius( y ), y ] ); } }
  out.push( [ 0, B.knotBottom + 0.01 ] );
  return out;
}

/** Height of the skin above the body's mid plane (z) at local ( x, y ), 0 outside the silhouette. @param {number} x @param {number} y */
export function frontDepth( x, y ) {
  const r = bodyRadius( y ), dx = x - BALLOON.cx;
  return r > Math.abs( dx ) ? Math.sqrt( r * r - dx * dx ) : 0;
}

/**
 * Smallest depth difference between the centres of two identical balloons whose positions differ by ( dx, dy ) so that neither
 * passes through the other. Both bodies (with the knot and the charge symbols on the front) lie inside the ellipsoid of
 * semi-axes ( rx + m, ry + m, rx + m ); two equal ellipsoids are apart exactly when, scaled to unit spheres, their centres are
 * at least 2 apart. 0 when they do not overlap at all.
 * @param {number} dx @param {number} dy @param {number} m - margin (px) for the charge symbols on the skin
 */
export function laneSeparation( dx, dy, m ) {
  const a = BALLOON.rx + m, b = BALLOON.ry + m;
  const q = 4 - ( dx / a ) ** 2 - ( dy / b ) ** 2;
  return q > 0 ? a * Math.sqrt( q ) : 0;
}

/**
 * PhET's tether (TetherNode): a quadratic curve from the anchor to the balloon's tie point, control point straight below the tie
 * point at half height. Points from the anchor (t = 0) to the tie point (t = 1), layout px.
 * @param {{x:number,y:number}} anchor @param {{x:number,y:number}} tie @param {number} n
 */
export function tetherPoints( anchor, tie, n ) {
  const cx = tie.x, cy = ( anchor.y + tie.y ) / 2, out = [];
  for ( let i = 0; i <= n; i++ ) {
    const t = i / n, a = ( 1 - t ) * ( 1 - t ), b = 2 * ( 1 - t ) * t, c = t * t;
    out.push( { x: a * anchor.x + b * cx + c * tie.x, y: a * anchor.y + b * cy + c * tie.y, t } );
  }
  return out;
}

/**
 * Depths along a string so that it never passes through the other balloon: a string whose balloon is in front runs in front of
 * the other balloon's skin (and its charge symbols), the string of the balloon behind runs behind it. `base` is the free depth
 * (anchor at 0, tie point at its balloon's lane); `lo` is a floor every depth keeps (the sweater's charge symbols lie below it).
 * The bound is first widened (min/max filter) and then blurred over the same window, so the string bends smoothly and still
 * keeps the bound; a last clamp makes that exact.
 * @param {{x:number,y:number,t:number}[]} pts - tetherPoints
 * @param {number[]} base
 * @param {{ pos: {x:number,y:number}, z: number, front: boolean, margin: number, charges: number } | null} other - the other
 *   balloon (position, lane depth), whether THIS string's balloon is the front one, clearance and charge-symbol height (px)
 * @param {number} lo
 * @param {number} [w] - smoothing half window (samples)
 */
export function stringDepths( pts, base, other, lo, w = 4 ) {
  const n = pts.length;
  const z = base.slice();
  if ( other ) {
    const bound = pts.map( p => {
      const lx = p.x - other.pos.x, ly = p.y - other.pos.y;
      const r = bodyRadius( ly ) + other.margin, dx = lx - BALLOON.cx;
      if ( r <= other.margin || Math.abs( dx ) >= r ) { return other.front ? -Infinity : Infinity; }
      const d = Math.sqrt( r * r - dx * dx );
      return other.front ? other.z + d + other.charges : other.z - d;
    } );
    const fil = bound.map( ( _, i ) => { let v = other.front ? -Infinity : Infinity; for ( let k = Math.max( 0, i - w ); k <= Math.min( n - 1, i + w ); k++ ) { v = other.front ? Math.max( v, bound[ k ] ) : Math.min( v, bound[ k ] ); } return v; } );
    const want = z.map( ( v, i ) => ( other.front ? Math.max( v, fil[ i ] ) : Math.min( v, fil[ i ] ) ) );
    for ( let i = 0; i < n; i++ ) {
      let s = 0, c = 0;
      for ( let k = Math.max( 0, i - w ); k <= Math.min( n - 1, i + w ); k++ ) { s += want[ k ]; c++; }
      z[ i ] = s / c;
    }
    for ( let i = 0; i < n; i++ ) { z[ i ] = other.front ? Math.max( z[ i ], bound[ i ] ) : Math.min( z[ i ], bound[ i ] ); }
    z[ n - 1 ] = base[ n - 1 ]; // the tie point stays in the knot
  }
  return z.map( v => Math.max( v, lo ) );
}
