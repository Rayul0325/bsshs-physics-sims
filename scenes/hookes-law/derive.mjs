// hookes-law: the geometry the 3D springs are drawn from. Pure functions, no three.js.
//
// PhET draws every spring with scenery-phet's ParametricSpringNode: a helix of radius `radius * aspectRatio` (40 layout px) seen in an
// oblique projection whose depth shows as an x offset of `radius * cos(...)` (10 px for the 40 px radius, i.e. x2D = x - z / 4).
// HookesLawSpringNode sets the coil length from the MODEL spring length: coilLength = length * unitDisplacementLength - (left + right
// end lengths), xScale = coilLength / (loops * radius). The 3D spring is that same helix in real 3D (circular cross-section of the
// same radius, same number of turns, same pitch), so its length always is the model length and its projection is PhET's picture.

/** ParametricSpringNode / HookesLawSpringNode options used by every spring in hookes-law (HookesLawSpringNode defaults). */
export const PHET_SPRING = Object.freeze( { radius: 10, aspectRatio: 4, leftEndLength: 15, rightEndLength: 25, phase: Math.PI, deltaPhase: Math.PI / 2 } );

/**
 * The 3D helix of one spring, in spring-local layout px: x along the spring from its fixed left end (the model's spring.left),
 * y UP, z toward the viewer.
 * @param {number} lengthPx - model spring length (m) times the view's px per m
 * @param {number} loops - number of turns (PhET: 12 for one spring, 8 for series and parallel springs)
 * @param {typeof PHET_SPRING} [o]
 * @returns {{ R: number, x0: number, x1: number, pitch: number, coilLength: number, length: number, at: ( t: number ) => { x: number, y: number, z: number }, tangent: ( t: number ) => { x: number, y: number, z: number } }}
 *   R coil radius; x0 / x1 x of the first / last coil point; pitch advance per turn; at( t ) the centre line at turn t in [0, loops].
 *   The first and last coil points lie in front (z = R, y = 0), as PhET's (its horizontal end leads start there).
 */
export function helixCoil( lengthPx, loops, o = PHET_SPRING ) {
  const R = o.radius * o.aspectRatio;
  const coilLength = lengthPx - ( o.leftEndLength + o.rightEndLength );
  const pitch = coilLength / loops;
  const x0 = o.leftEndLength + o.radius; // PhET's coil x has the constant (leftEndLength + radius); the cos term is the projected depth
  // PhET angle of point index i: a = 2 pi i / pointsPerLoop + phase; y2D (down) = aspectRatio * radius * cos( a + deltaPhase ),
  // front when ( a + deltaPhase ) mod 2 pi > pi. With phase = pi, deltaPhase = pi / 2 and th = 2 pi t:
  //   y2D = R sin( th ) -> y (up) = -R sin( th );  depth z = R cos( th ) (front where cos > 0);  x2D = x - ( radius / R ) * z.
  const at = t => { const th = 2 * Math.PI * t; return { x: x0 + pitch * t, y: -R * Math.sin( th ), z: R * Math.cos( th ) }; };
  const tangent = t => { const th = 2 * Math.PI * t, w = 2 * Math.PI; const d = { x: pitch, y: -R * w * Math.cos( th ), z: -R * w * Math.sin( th ) }; const n = Math.hypot( d.x, d.y, d.z ); return { x: d.x / n, y: d.y / n, z: d.z / n }; };
  return { R, x0, x1: x0 + coilLength, pitch, coilLength, length: lengthPx, at, tangent };
}

/**
 * Wire diameter of the 3D spring: PhET's stroke width for this spring constant (HookesLawSpringNode: minLineWidth +
 * deltaLineWidth * (k - kmin), read from the 2D node), limited so that neighbouring turns never pass through each other. A
 * close-wound spring cannot be shorter than turns x wire diameter (its solid length); where the model compresses a spring further
 * than that (series springs at k = 200 N/m and -100 N), the wire is drawn thinner so the turns just touch instead of intersecting.
 * @param {number} lineWidth - PhET stroke width (layout px)
 * @param {number} pitch - advance per turn (layout px)
 * @param {number} [gap] - fraction of the pitch the wire may fill (default 0.9)
 */
export function wireDiameter( lineWidth, pitch, gap = 0.9 ) {
  return Math.max( 0, Math.min( lineWidth, gap * Math.abs( pitch ) ) );
}
