// Physics helpers of the pendulum-lab 3D scene (pure functions, no DOM, no model access). Hashed into the physics content hash
// (drawer/hash.mjs): a change here puts the sim back to "확인 중".
//
// What the 3D picture draws, and where each number comes from:
//   - where a bob hangs: the model's length L (m) and angle θ (rad, 0 straight down, positive to the right), every frame: bobCentre.
//     The model's own positionProperty is not used: it is a derived value the sim refreshes only while it steps or is dragged
//     (it reads (0, 0) at start and after Reset All), while L and θ are the state the 2D picture is drawn from.
//   - from model metres to the PhET layout: PhET's own transform (PendulumLabConstants.MODEL_VIEW_TRANSFORM of pendulum-lab 1.0.34:
//     the pivot (0, 0) at layout (512, 15), 618 / 1.33 layout px per metre, y inverted): toLayout.
//   - the bob's size: PhET's drawing rule (PendulaNode massToScale), read from the 2D node, not physics: see truth.json notes.

/** PhET's model-view transform of pendulum-lab 1.0.34 (PendulumLabConstants.MODEL_VIEW_TRANSFORM). */
export const MVT = Object.freeze( { originX: 1024 / 2, originY: 15, pxPerMetre: 618 / 1.33 } );

/**
 * Centre of mass of a simple pendulum's bob relative to the pivot, model metres, y up.
 * @param {number} length - pivot to bob centre (m)
 * @param {number} angle - from straight down, positive to the right (rad)
 * @returns {{ x: number, y: number }}
 */
export function bobCentre( length, angle ) {
  return { x: length * Math.sin( angle ), y: -length * Math.cos( angle ) };
}

/**
 * A model point (m, y up, pivot origin) in PhET layout px (y down), through PhET's transform.
 * @param {{ x: number, y: number }} p
 * @returns {{ x: number, y: number }}
 */
export function toLayout( p ) {
  return { x: MVT.originX + MVT.pxPerMetre * p.x, y: MVT.originY - MVT.pxPerMetre * p.y };
}
