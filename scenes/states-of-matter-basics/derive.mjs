// Physics helpers of the states-of-matter-basics 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Source: states-of-matter 900e7eef (states-of-matter-basics 1.2.22): StatesScreenView / PhaseChangesScreenView (the model-view
// transform), ParticleImageCanvasNode (how each atom is painted), SOMConstants (layout bounds, VIEW_CONTAINER_WIDTH, atom radii =
// nitroglycerin Element van der Waals radii).
// The scene draws every atom of the model's particle list (MultipleParticleModel.scaledAtoms) where PhET paints it: the position and
// the radius both come from the model; this file only applies PhET's own model-to-view mapping. Units: model picometres (pm),
// layout pixels (px) of the PhET screen (y down, like the 2D layout).

/** PhET's view constants (SOMConstants): layout bounds 834 x 504 px, a 10 000 pm wide container drawn 280 px wide. */
export const VIEW = Object.freeze( {
  layoutWidth: 834, layoutHeight: 504,
  containerWidthPm: 10000, containerWidthPx: 280,
  originFractionX: 0.325, originFractionY: 0.75 // ModelViewTransform2.createSinglePointScaleInvertedYMapping( (0,0) -> (0.325 W, 0.75 H) )
} );

/**
 * PhET's model-view transform of the particle area: model (0, 0) is the lower left inner corner of the container, y up in the model,
 * y down in the view.
 * @returns {{ sx: number, sy: number, ox: number, oy: number }} view = ( ox + sx * x, oy + sy * y )
 */
export function particleTransform() {
  const s = VIEW.containerWidthPx / VIEW.containerWidthPm;
  return { sx: s, sy: -s, ox: VIEW.layoutWidth * VIEW.originFractionX, oy: VIEW.layoutHeight * VIEW.originFractionY };
}

/**
 * Where PhET paints one atom (ParticleImageCanvasNode.renderParticle): centre at the transformed model position, radius = the model
 * radius (the element's van der Waals radius) times the view scale. The 3D sphere uses exactly this centre and radius.
 * @param {{ position: { x: number, y: number }, radius: number }} atom - one MultipleParticleModel.scaledAtoms element (pm)
 * @param {{ sx: number, sy: number, ox: number, oy: number }} [t] - the transform (default: PhET's, particleTransform())
 * @returns {{ x: number, y: number, r: number }} layout px
 */
export function atomView( atom, t = particleTransform() ) {
  return { x: t.ox + t.sx * atom.position.x, y: t.oy + t.sy * atom.position.y, r: Math.abs( t.sx ) * atom.radius };
}
