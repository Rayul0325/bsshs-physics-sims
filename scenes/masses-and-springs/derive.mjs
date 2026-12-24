// Copyright 2026, bsshs-physics-sims contributors
// SPDX-License-Identifier: GPL-3.0-only
// masses-and-springs: pure functions behind what the 3D scene draws. Every physical value (spring length, natural length, wire
// thickness, mass position, mass radius and cylinder height) is read from the model every frame (scene.mjs); this file only holds
// how PhET turns those values into a coiled spring, so that the 3D coil is the solid whose 「고정」 picture is PhET's own 2D spring:
//   - coilLoops: the number of turns PhET draws for a natural length (OscillatingSpringNode MAP_NUMBER_OF_LOOPS);
//   - coilPoint: a point on the centreline of a round helix of PhET's coil radius whose oblique projection (depth shifts the
//     picture down by a quarter of itself, PhET's 1 : 4 loop aspect ratio) is PhET's ParametricSpringNode curve point by point.

/**
 * PhET's spring drawing constants (masses-and-springs 1.0 OscillatingSpringNode options and SpringScreenView):
 * radius 6.5 px with aspect ratio 4 (a round coil of 26 px radius seen obliquely), 15 px straight ends at both ends of the
 * coil, 40 points per loop, 397 view px per model metre, hook height 0.037 m (the spring's end hangs at the hook centre).
 */
export const PHET_SPRING = Object.freeze( { radius: 6.5, aspectRatio: 4, endLength: 15, pointsPerLoop: 40, pxPerM: 397, hookHeight: 0.037, hookCenter: 0.0185 } );

/**
 * Number of coil turns PhET draws for a spring of natural length `naturalLength` (m): linear from 2 turns at 0.1 m to 12 turns
 * at 0.5 m, rounded half away from zero (dot Util.roundSymmetric), as OscillatingSpringNode.MAP_NUMBER_OF_LOOPS.
 * @param {number} naturalLength
 * @returns {number}
 */
export function coilLoops( naturalLength ) {
  const v = 2 + ( naturalLength - 0.1 ) * ( 12 - 2 ) / ( 0.5 - 0.1 );
  return Math.sign( v ) * Math.round( Math.abs( v ) );
}

/**
 * Point `i` (0 .. loops * pointsPerLoop) on the centreline of the 3D coil, in the spring's own frame: origin at the spring's
 * bottom end on its axis, y up along the axis (layout px), x to the right, z toward the viewer. The coil is round with radius
 * R = radius * aspectRatio and `loops` turns; its axis runs over lengthPx - 2 endLength, from endLength - radius above the bottom;
 * turn angle 0 is at the back (z = -R), so both coil ends are at the back and their pictures sit `endLength` from the spring's ends.
 * Seen with depth shifting the picture down by z / aspectRatio (the 「고정」 oblique view) the point lands on PhET's 2D spring curve.
 * @param {number} i
 * @param {number} loops
 * @param {number} lengthPx
 * @param {number} [pointsPerLoop]
 * @returns {{ x: number, y: number, z: number }}
 */
export function coilPoint( i, loops, lengthPx, pointsPerLoop = PHET_SPRING.pointsPerLoop ) {
  const r = PHET_SPRING.radius, R = r * PHET_SPRING.aspectRatio, e = PHET_SPRING.endLength;
  const t = i / ( loops * pointsPerLoop ), th = 2 * Math.PI * i / pointsPerLoop;
  return { x: R * Math.sin( th ), y: e - r + ( lengthPx - 2 * e ) * t, z: -R * Math.cos( th ) };
}
