// Pure geometry the gas-properties scene draws from model values (no three.js, no DOM). Units: model lengths in picometres (pm),
// view lengths in layout pixels; `pxPerPm` is the model-view scale the sim itself uses (ModelViewTransform2: 0.04 px per pm).

/**
 * The container as the 3D box the scene draws. The model keeps the container as a box of width x height x depth (pm) whose
 * inner faces are the bounds the particles bounce off; walls are `wallPm` thick and lie OUTSIDE the inner bounds (PhET strokes
 * the walls on the bounds dilated by half a wall). The depth is the model's own `container.depth` (it enters the volume, and
 * through it the pressure, but no particle moves along it).
 * @param {{ widthPm: number, heightPm: number, depthPm: number, wallPm: number, pxPerPm: number }} a
 * @returns {{ innerW: number, innerH: number, depth: number, wall: number, outerW: number, outerH: number, volumePm3: number }}
 *   innerW/innerH/depth/wall in px; outerW/outerH include both walls (the 2D wall path's stroked width/height); volumePm3 = w h d.
 */
export function containerBox( { widthPm, heightPm, depthPm, wallPm, pxPerPm } ) {
  const innerW = widthPm * pxPerPm, innerH = heightPm * pxPerPm, depth = depthPm * pxPerPm, wall = wallPm * pxPerPm;
  return { innerW, innerH, depth, wall, outerW: innerW + 2 * wall, outerH: innerH + 2 * wall, volumePm3: widthPm * heightPm * depthPm };
}

/**
 * Drawn radius (px) of one particle: the model radius (pm) through the sim's model-view scale. The spheres are drawn at the size
 * PhET's own particle images have (radius in pm x 0.04 px per pm); no extra magnification.
 * @param {number} radiusPm @param {number} pxPerPm
 */
export function particleViewRadius( radiusPm, pxPerPm ) {
  return radiusPm * pxPerPm;
}

/**
 * Depth (z, px, negative = away from the viewer behind the container's front face) of the one layer the particles are drawn in:
 * `frontClearPx` behind the front face (room for what stands inside the chamber near its front glass: the thermometer bulb and the
 * largest particle), never deeper than half the chamber. A DIAGRAM choice: the model is two-dimensional, so no depth comes out of
 * it. Kept shallow on purpose: in the 「고정」 view the chamber ceiling hides a band of the layer as tall as SHEAR x depth.
 * @param {number} depthPx container depth in px
 * @param {number} frontClearPx free depth needed in front of the layer, px
 */
export function particleLayerZ( depthPx, frontClearPx ) {
  return -Math.min( depthPx / 2, frontClearPx );
}
