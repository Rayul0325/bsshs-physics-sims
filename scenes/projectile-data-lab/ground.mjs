// Ground geometry of the projectile-data-lab 3D scene (pure functions, no DOM, no model access). Not physics: this is
// how the 3D field is laid on the ground so that, seen from the kit's 「고정」 camera, it covers EXACTLY the field PhET draws.
//
// PhET draws the field as a perspective trapezoid (FieldNode: front edge wider than the back edge, both sides running to
// one vanishing point). A 3D strip whose long sides are parallel to the direction d = (vanishing point on the z = 0 plane)
// minus (camera) projects onto those side lines, whatever the strip's depth. A point F on the front edge (z = 0) moved by
// t * d lands on the 2D line from F to the vanishing point at the fraction f = t / (1 + t) of the way. So a 2D point of the
// field maps to one ground point, and the per-metre lines, the 10 m lines and the centre dashes of PhET's art stay on the
// metres they mark. All coordinates here are the field node's local ones (x right, y down, z toward the viewer).

/**
 * Vanishing point of PhET's field trapezoid: where the two side edges meet.
 * @param {{x:number,y:number}[]} c corners [top-left, top-right, bottom-right, bottom-left]
 * @returns {{x:number,y:number}}
 */
export function vanishingPoint( c ) {
  const [ tl, tr, br, bl ] = c;
  // left line bl -> tl, right line br -> tr
  const d1 = { x: tl.x - bl.x, y: tl.y - bl.y }, d2 = { x: tr.x - br.x, y: tr.y - br.y };
  const den = d1.x * d2.y - d1.y * d2.x;
  if ( Math.abs( den ) < 1e-12 ) { throw new Error( 'field sides are parallel: no vanishing point' ); }
  const s = ( ( br.x - bl.x ) * d2.y - ( br.y - bl.y ) * d2.x ) / den;
  return { x: bl.x + s * d1.x, y: bl.y + s * d1.y };
}

/** Ground parameter t of the 2D fraction f (0 at the front edge, 1 at the vanishing point). @param {number} f */
export const depthOfFraction = f => f / ( 1 - f );

/** 2D fraction f of the ground parameter t (inverse of depthOfFraction). @param {number} t */
export const fractionOfDepth = t => t / ( 1 + t );

/**
 * The ground point of front-edge position `xFront` moved back by the ground parameter `t`.
 * @param {number} xFront x on the front edge (field-local)
 * @param {number} t ground parameter (0 = front edge; negative = in front of the field)
 * @param {{ vp: {x:number,y:number}, frontY: number, cam: {x:number,y:number}, ds: number }} g vanishing point, front edge y,
 *   camera centre in field-local coordinates and camera distance in field-local units (world distance / node scale)
 * @returns {{x:number,y:number,z:number}}
 */
export function groundPoint( xFront, t, g ) {
  return { x: xFront + t * ( g.vp.x - g.cam.x ), y: g.frontY + t * ( g.vp.y - g.cam.y ), z: -t * g.ds };
}

/**
 * Where a 2D field-local point lies on the ground: its front-edge position and ground parameter.
 * @param {{x:number,y:number}} p
 * @param {{x:number,y:number}} vp
 * @param {number} frontY
 * @returns {{ xFront: number, t: number }}
 */
export function groundOfPoint( p, vp, frontY ) {
  const f = ( frontY - p.y ) / ( frontY - vp.y );
  const xFront = vp.x + ( p.x - vp.x ) * ( frontY - vp.y ) / ( p.y - vp.y );
  return { xFront, t: depthOfFraction( f ) };
}

/**
 * Pinhole projection of a field-local 3D point by a camera on the z axis through `cam` at distance `ds` (the kit's 「고정」
 * camera: z = 0 maps 1:1 onto the layout). Used by the test as the independent reference.
 * @param {{x:number,y:number,z:number}} P @param {{x:number,y:number}} cam @param {number} ds
 */
export function project( P, cam, ds ) {
  const k = ds / ( ds - P.z );
  return { x: cam.x + ( P.x - cam.x ) * k, y: cam.y + ( P.y - cam.y ) * k };
}
