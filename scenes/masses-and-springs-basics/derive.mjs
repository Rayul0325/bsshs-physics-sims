// The one computation of the masses-and-springs-basics scene with model meaning (truth.json `derived` row): the centre line of
// a 3D coil spring stretched between the model spring's two ends. The model gives the spring's length (Spring.lengthProperty,
// drawn by PhET's 2D node from the hanger to spring.bottomProperty) and its wire thickness (Spring.thicknessProperty, which
// PhET derives from the spring constant); this function lays a circular helix of constant pitch over that length, placed where
// PhET's own picture puts the coil (ParametricSpringNode in OscillatingSpringNode: 12 loops of radius 26 px drawn with ellipse
// height 26 / 4, the first back crossing drawn 10 px above the bottom end, the last 15 px under the top end; so the helix's
// centre starts 10 - 6.5 = 3.5 px above the bottom end and ends 15 + 6.5 px under the top). A real wire cannot be wound tighter
// than its own diameter: when the model's thickness exceeds the pitch PhET's 12 loops would give at the model's natural length,
// the coil gets as many loops as fit closed at that length (shape only; no value is read from it).

/** PhET's 2D spring (masses-and-springs OscillatingSpringNode / ParametricSpringNode, read from the built sim's path). */
export const PHET_SPRING = Object.freeze( { loops: 12, radius: 26, aspectRatio: 4, firstCrossing: 10, topLeg: 15 } );

/**
 * Centre line of the coil, in the spring's own frame: y up from the bottom end (y = 0) to the top end (y = length), axis x = z = 0.
 * @param {{ length: number, radius: number, wire: number, restLength?: number, start?: number, endGap?: number, loops?: number,
 *           segments?: number, phase?: number }} o
 *   length: spring length now (px, top end to bottom end); radius: coil radius (px, to the wire centre); wire: wire radius (px);
 *   restLength: the length at the model's natural length (px), which decides the number of loops (default: length);
 *   start: height of the coil's first point above the bottom end (default PhET's 10 - radius / 4);
 *   endGap: depth of the coil's last point under the top end (default PhET's 15 + radius / 4);
 *   loops: the most loops (default PhET's 12); segments: points per loop; phase: angle of the first point (rad, 0 = toward +z).
 * @returns {{ loops: number, y0: number, y1: number, pitch: number, points: { x: number, y: number, z: number }[] }}
 */
export function springCoil( o ) {
  const R = o.radius, w = Math.max( 0, o.wire );
  const lift = R / PHET_SPRING.aspectRatio;
  const y0 = o.start ?? PHET_SPRING.firstCrossing - lift, gap = o.endGap ?? PHET_SPRING.topLeg + lift;
  const maxLoops = o.loops ?? PHET_SPRING.loops, seg = o.segments ?? 28, phase = o.phase ?? 0;
  const restSpan = ( o.restLength ?? o.length ) - gap - y0;
  // closed coil at the natural length: pitch >= wire diameter (adjacent turns touch, never cross)
  const fit = w > 0 ? Math.floor( restSpan / ( 2 * w ) ) : maxLoops;
  const loops = Math.max( 2, Math.min( maxLoops, fit ) );
  const y1 = Math.max( y0, o.length - gap );
  const n = loops * seg, points = [];
  for ( let i = 0; i <= n; i++ ) {
    const t = i / n, a = phase + t * loops * 2 * Math.PI;
    points.push( { x: R * Math.sin( a ), y: y0 + ( y1 - y0 ) * t, z: R * Math.cos( a ) } );
  }
  return { loops, y0, y1, pitch: ( y1 - y0 ) / loops, points };
}
