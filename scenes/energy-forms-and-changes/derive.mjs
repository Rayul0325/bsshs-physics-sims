// Copyright 2026, bsshs-physics-sims contributors
// SPDX-License-Identifier: GPL-3.0-only
// energy-forms-and-changes: pure functions behind what the 3D scene draws. Positions, temperatures, fluid levels, heat levels,
// wheel and crank angles, the light output of the bulbs and every energy chunk come from the model every frame (scene.mjs);
// this file only holds
//   - where an energy chunk (the 「E」 token) is drawn: the sim's own model-to-view mapping (a diagram: the chunks are a picture of
//     how much energy is where and where it goes, not particles);
//   - the leg pose of the bicycle rider: a two-segment leg from the hip to the pedal the model's crank angle puts there (a diagram:
//     the rider is a plain jointed figure, only the crank angle is a model value).

/** PhET's mapping constants (energy-forms-and-changes 1.5 EFACConstants: INTRO_MVT_SCALE_FACTOR, SYSTEMS_MVT_SCALE_FACTOR, view px per m). */
export const EFAC = Object.freeze( { introScale: 1700, systemsScale: 2200, zToX: -0.25, zToY: -0.25, chunkWidth: 19 } );

/**
 * Layout position of a model point (m, y up) under the sim's single-point, inverted-y mapping: x = ox + s px, y = oy - s py
 * (layout px, y down). `origin` is where the model origin is drawn, `scale` the px per m of the screen.
 * @param {{ x: number, y: number }} p
 * @param {{ x: number, y: number }} origin
 * @param {number} scale
 * @returns {{ x: number, y: number }}
 */
export function chunkLayout( p, origin, scale ) {
  return { x: origin.x + scale * p.x, y: origin.y - scale * p.y };
}

/**
 * Knee of a two-segment leg (thigh `a`, shin `b`) from `hip` to `foot` (any 2D frame), bending toward the side `bend` points to
 * (+1: the knee lies to the left of the hip-to-foot line, -1: to the right). When the foot is out of reach the leg is straight
 * toward it; when it is too close the knee folds as far as the segment lengths allow.
 * @param {{ x: number, y: number }} hip
 * @param {{ x: number, y: number }} foot
 * @param {number} a - thigh length
 * @param {number} b - shin length
 * @param {number} [bend]
 * @returns {{ knee: { x: number, y: number }, foot: { x: number, y: number }, reach: number }} foot: where the shin ends (the pedal when in reach)
 */
export function legPose( hip, foot, a, b, bend = 1 ) {
  const dx = foot.x - hip.x, dy = foot.y - hip.y;
  const d0 = Math.hypot( dx, dy );
  const d = Math.min( Math.max( d0, Math.abs( a - b ) + 1e-9 ), a + b );
  const ux = d0 > 1e-12 ? dx / d0 : 0, uy = d0 > 1e-12 ? dy / d0 : -1;
  const along = ( a * a - b * b + d * d ) / ( 2 * d );
  const h = Math.sqrt( Math.max( 0, a * a - along * along ) );
  const knee = { x: hip.x + ux * along - uy * h * bend, y: hip.y + uy * along + ux * h * bend };
  return { knee, foot: { x: hip.x + ux * d, y: hip.y + uy * d }, reach: d0 };
}
