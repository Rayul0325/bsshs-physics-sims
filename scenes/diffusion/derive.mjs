// Pure values the diffusion scene draws from model values (no three.js, no DOM). Units: model lengths in picometres (pm), view
// lengths in layout pixels; `pxPerPm` is the model-view scale the sim itself uses (its ModelViewTransform2: 0.04 px per pm, read at
// run time from modelViewTransform.matrix.entries[0]). Everything else the scene draws (box inner faces, wall and divider thickness,
// box depth) is a model length times that same scale, read directly.

/**
 * Drawn radius (px) of one particle: the model radius (pm, the particle's own `_radius`, which follows the radius spinner of its
 * species) through the sim's model-view scale. This is the size of PhET's own canvas particles; no magnification.
 * @param {number} radiusPm @param {number} pxPerPm
 * @returns {number}
 */
export function particleViewRadius( radiusPm, pxPerPm ) {
  return radiusPm * pxPerPm;
}

/**
 * Depth (z, px, negative = away from the viewer behind the box's front face) of particle number `index`: a fixed depth per particle,
 * spread over the box depth by the golden-ratio sequence, between the front and back guide channels with room for the largest
 * particle the radius spinner allows. A DIAGRAM choice: the model is two-dimensional, so no depth comes out of it; the spread only
 * keeps the spheres from sitting in one sheet (where any two that PhET lets overlap would cut into each other). The depth of a
 * particle never changes while it exists, so nothing moves on screen that PhET did not move.
 * @param {number} index particle number (species 2 continues after an offset, see the scene)
 * @param {number} depthPx box depth in px
 * @param {number} rMaxPx largest particle radius the sim allows, px
 * @param {number} [frontClearPx] how far in from the front glass the front guide channel reaches (px)
 * @param {number} [backClearPx] how far out from the back panel the back guide channel reaches (px)
 * @returns {number}
 */
export function particleDepth( index, depthPx, rMaxPx, frontClearPx = 6.6, backClearPx = 6 ) {
  const near = -frontClearPx - rMaxPx - 0.5, far = -depthPx + backClearPx + rMaxPx + 0.5;
  const f = ( ( index + 1 ) * 0.6180339887498949 ) % 1;
  return near + ( far - near ) * f;
}
