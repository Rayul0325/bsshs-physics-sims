// Geometry helpers of the bending-light 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Units: metres (the PhET model's own
// length unit); the scene converts to layout pixels with the screen's modelViewTransform.
//
// What this file is for: the 3D glass prisms must have EXACTLY the outline the model refracts light at. The model keeps each
// prism as a shape relative to the prism's position (polygon vertices, or centre + radius for the round ones), see
// bending-light/js/prisms/model/{Polygon,Circle,SemiCircle,DivergingLens}. `prismOutline` turns one of those into one closed
// polygon: straight prisms are their own vertices, the round sides are sampled as arcs.

/** The six prism types of the Prisms screen toolbox (model `typeName`). */
export const PRISM_TYPES = Object.freeze( [ 'triangle', 'trapezoid', 'square', 'circle', 'semicircle', 'diverging-lens' ] );

const sub = ( a, b ) => ( { x: a.x - b.x, y: a.y - b.y } );
const add = ( a, b ) => ( { x: a.x + b.x, y: a.y + b.y } );
const len = a => Math.hypot( a.x, a.y );

/**
 * Points of a circular arc of `radius` around `c`, from the direction of `from` (a point on the circle) turning
 * `sweep` radians (positive = counterclockwise with y up). Both end points are included.
 * @param {{x:number,y:number}} c @param {{x:number,y:number}} from @param {number} radius @param {number} sweep @param {number} steps
 */
function arc( c, from, radius, sweep, steps ) {
  const a0 = Math.atan2( from.y - c.y, from.x - c.x );
  const out = [];
  for ( let i = 0; i <= steps; i++ ) { const a = a0 + sweep * i / steps; out.push( { x: c.x + radius * Math.cos( a ), y: c.y + radius * Math.sin( a ) } ); }
  return out;
}

/**
 * One prism of the model as a closed polygon in model metres (y up), absolute position included.
 * Input (all numbers are what the model holds, relative to `position`):
 *   type      - one of PRISM_TYPES
 *   points    - polygon vertices (triangle, trapezoid, square, diverging lens: all of them; semicircle: the two ends of the flat edge)
 *   center    - circle and semicircle: centre of the circle; diverging lens: centre of the circle that bites the left side
 *   radius    - circle, semicircle, diverging lens
 *   referencePointIndex - the vertex that carries the rotation knob (-1/undefined for the circle)
 *   position  - the prism's position
 * Shape conventions (from the model and checked against the 2D art): the semicircle bulges to the LEFT of its flat edge
 * (points[0] above points[1]); the diverging lens is its rectangle with a circular bite taken out of the left edge (arc through
 * points[3] -> centre + radius * unit(points[1] - points[0]) -> points[0]). A turned prism has its points rotated, so the same
 * rules give the turned outline.
 * @param {{ type: string, points?: {x:number,y:number}[], center?: {x:number,y:number}, radius?: number, referencePointIndex?: number, position: {x:number,y:number} }} p
 * @param {number} [segments] - arc steps of a full half turn (circle: twice this)
 * @returns {{ points: {x:number,y:number}[], reference: {x:number,y:number}|null, centroid: {x:number,y:number} }}
 */
export function prismOutline( p, segments = 48 ) {
  const at = q => add( q, p.position );
  let pts;
  if ( p.type === 'circle' ) {
    const c = at( p.center ), n = segments * 2;
    pts = arc( c, { x: c.x + p.radius, y: c.y }, p.radius, 2 * Math.PI, n ).slice( 0, n );
  }
  else if ( p.type === 'semicircle' ) {
    const c = at( p.center ), a = at( p.points[ 0 ] ), b = at( p.points[ 1 ] );
    pts = arc( c, a, p.radius, Math.PI, segments );
    pts[ pts.length - 1 ] = b; // land exactly on the model's own vertex
  }
  else if ( p.type === 'diverging-lens' ) {
    const q = p.points.map( at ), c = at( p.center );
    const u = sub( q[ 1 ], q[ 0 ] ), ul = len( u );
    const apex = { x: c.x + p.radius * u.x / ul, y: c.y + p.radius * u.y / ul };
    const lo = sub( q[ 3 ], c );
    const sweep = ( lo.x * ( apex.y - c.y ) - lo.y * ( apex.x - c.x ) ) >= 0 ? Math.PI : -Math.PI; // turn from q[3] through the apex to q[0]
    const bite = arc( c, q[ 3 ], p.radius, sweep, segments );
    pts = [ q[ 0 ], q[ 1 ], q[ 2 ], ...bite.slice( 0, -1 ) ];
  }
  else if ( PRISM_TYPES.includes( p.type ) ) { pts = p.points.map( at ); }
  else { throw new Error( `unknown prism type ${p.type}` ); }
  const ref = Number.isInteger( p.referencePointIndex ) && p.referencePointIndex >= 0 && p.points ? at( p.points[ p.referencePointIndex ] ) : null;
  let cx = 0, cy = 0, area = 0;
  for ( let i = 0; i < pts.length; i++ ) { // area centroid of the polygon (shoelace)
    const a = pts[ i ], b = pts[ ( i + 1 ) % pts.length ], w = a.x * b.y - b.x * a.y;
    area += w; cx += ( a.x + b.x ) * w; cy += ( a.y + b.y ) * w;
  }
  const centroid = Math.abs( area ) < 1e-30 ? at( p.center || { x: 0, y: 0 } ) : { x: cx / ( 3 * area ), y: cy / ( 3 * area ) };
  return { points: pts, reference: ref, centroid };
}
