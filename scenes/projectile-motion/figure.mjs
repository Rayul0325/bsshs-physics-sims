// Mannequin figures of the projectile-motion scene as plain geometry (no three.js): tapered capsules ("prims", the convex hull of
// two spheres) in metres, x right, y up, z toward the viewer, feet on y = 0. Owner rule for people in mechanics sims: a jointed
// smooth figure, no face, no clothing pattern. Three poses: standing (PhET's 2 m size reference beside the range and the landed
// "human" projectile) and flying (the human projectile in the air, head along +x, belly down, arms reaching forward).

const cap = ( id, a, b, ra, rb, part = 'body' ) => ( { id, a, b, ra, rb, part } );
const ball = ( id, c, r ) => cap( id, c, c, r, r, 'joint' );

/** Height (m) of the standing figure built below, from the soles to the top of the head. */
export const STAND_HEIGHT = 1.78;

/** Standing figure (relaxed, arms down), 1.78 m. @param {{ armsUp?: boolean }} [o] armsUp: arms straight over the head (flying) */
export function standingPrims( o = {} ) {
  const out = [];
  for ( const s of [ -1, 1 ] ) {
    const x = 0.1 * s, L = s < 0 ? 'L' : 'R';
    out.push( cap( `foot${L}`, [ x, 0.045, -0.04 ], [ x, 0.045, 0.15 ], 0.045, 0.042 ) );
    out.push( ball( `ankle${L}`, [ x, 0.09, 0 ], 0.048 ) );
    out.push( cap( `shin${L}`, [ x, 0.09, 0 ], [ x, 0.5, 0.01 ], 0.05, 0.06 ) );
    out.push( ball( `knee${L}`, [ x, 0.5, 0.01 ], 0.062 ) );
    out.push( cap( `thigh${L}`, [ x, 0.5, 0.01 ], [ x * 1.05, 0.9, 0 ], 0.064, 0.085 ) );
    out.push( ball( `hip${L}`, [ x * 1.05, 0.92, 0 ], 0.085 ) );
    const sh = [ 0.2 * s, 1.4, 0 ];
    out.push( ball( `shoulder${L}`, sh, 0.06 ) );
    if ( o.armsUp ) {
      const el = [ 0.19 * s, 1.68, 0.02 ], wr = [ 0.17 * s, 1.95, 0.03 ], hd = [ 0.165 * s, 2.06, 0.03 ];
      out.push( cap( `upperArm${L}`, sh, el, 0.05, 0.042 ), ball( `elbow${L}`, el, 0.042 ), cap( `forearm${L}`, el, wr, 0.042, 0.032 ), ball( `wrist${L}`, wr, 0.033 ), cap( `hand${L}`, wr, hd, 0.035, 0.028 ) );
    }
    else {
      const el = [ 0.25 * s, 1.12, -0.01 ], wr = [ 0.27 * s, 0.87, 0.02 ], hd = [ 0.275 * s, 0.77, 0.025 ];
      out.push( cap( `upperArm${L}`, sh, el, 0.05, 0.042 ), ball( `elbow${L}`, el, 0.042 ), cap( `forearm${L}`, el, wr, 0.042, 0.032 ), ball( `wrist${L}`, wr, 0.033 ), cap( `hand${L}`, wr, hd, 0.035, 0.028 ) );
    }
  }
  out.push( cap( 'pelvis', [ -0.1, 0.96, 0 ], [ 0.1, 0.96, 0 ], 0.115, 0.115 ) );
  out.push( cap( 'waist', [ 0, 1.02, 0 ], [ 0, 1.16, 0 ], 0.115, 0.12 ) );
  out.push( cap( 'chest', [ 0, 1.18, 0.005 ], [ 0, 1.33, 0.01 ], 0.13, 0.15 ) );
  out.push( cap( 'shoulders', [ -0.19, 1.4, 0 ], [ 0.19, 1.4, 0 ], 0.065, 0.065 ) );
  out.push( cap( 'neck', [ 0, 1.44, 0 ], [ 0, 1.54, 0 ], 0.05, 0.047 ) );
  out.push( cap( 'head', [ 0, 1.6, 0.005 ], [ 0, 1.68, 0 ], 0.092, 0.1 ) );
  return out;
}

/**
 * Bounds of a prim list (m): { minX, maxX, minY, maxY, minZ, maxZ }.
 * @param {ReturnType<typeof standingPrims>} prims
 */
export function primBounds( prims ) {
  const b = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for ( const p of prims ) {
    for ( const [ q, r ] of [ [ p.a, p.ra ], [ p.b, p.rb ] ] ) {
      b.minX = Math.min( b.minX, q[ 0 ] - r ); b.maxX = Math.max( b.maxX, q[ 0 ] + r );
      b.minY = Math.min( b.minY, q[ 1 ] - r ); b.maxY = Math.max( b.maxY, q[ 1 ] + r );
      b.minZ = Math.min( b.minZ, q[ 2 ] - r ); b.maxZ = Math.max( b.maxZ, q[ 2 ] + r );
    }
  }
  return b;
}

/**
 * Flying figure: the arms-up standing figure turned so that the head points along +x and the belly faces down (-y); the viewer
 * sees its side. Centred on the middle of its length (x), on its body axis (y, z).
 */
export function flyingPrims() {
  const src = standingPrims( { armsUp: true } );
  const b = primBounds( src ), yc = ( b.minY + b.maxY ) / 2;
  // (x, y, z) -> (y - yc, -z, -x): head (+y) to +x, front (+z) to -y (belly down), the figure's right (+x) away from the viewer
  const map = q => [ q[ 1 ] - yc, -q[ 2 ], -q[ 0 ] ];
  return src.map( p => ( { ...p, a: map( p.a ), b: map( p.b ) } ) );
}
