// Pure geometry the gases-intro scene draws from model values (no three.js, no DOM). Units: model lengths in picometres (pm),
// view lengths in layout pixels; `pxPerPm` is the model-view scale the sim itself uses (its ModelViewTransform2: 0.04 px per pm,
// read at run time from modelViewTransform.matrix.entries[0]).

/**
 * The container as the 3D box the scene draws. The model keeps the container as a box of width x height x depth (pm) whose inner
 * faces are the bounds the particles bounce off; the walls are `wallPm` thick and lie OUTSIDE those bounds (PhET strokes the wall
 * path on the bounds dilated by half a wall). The depth is the model's own `container.depth`: no particle moves along it, but it
 * enters the volume and so the pressure (P = N k T / V).
 * @param {{ widthPm: number, heightPm: number, depthPm: number, wallPm: number, pxPerPm: number }} a
 * @returns {{ innerW: number, innerH: number, depth: number, wall: number, outerW: number, outerH: number, volumePm3: number }}
 *   innerW/innerH/depth/wall in px; outerW/outerH include both walls; volumePm3 = width x height x depth.
 */
export function containerBox( { widthPm, heightPm, depthPm, wallPm, pxPerPm } ) {
  const innerW = widthPm * pxPerPm, innerH = heightPm * pxPerPm, depth = depthPm * pxPerPm, wall = wallPm * pxPerPm;
  return { innerW, innerH, depth, wall, outerW: innerW + 2 * wall, outerH: innerH + 2 * wall, volumePm3: widthPm * heightPm * depthPm };
}

/**
 * Drawn radius (px) of one particle: the model radius (pm) through the sim's model-view scale, the size PhET's own canvas
 * particles have. No magnification.
 * @param {number} radiusPm @param {number} pxPerPm
 */
export function particleViewRadius( radiusPm, pxPerPm ) {
  return radiusPm * pxPerPm;
}

/**
 * Mean drawn radius (px) over the particle lists the scene draws, or null when there are none. With the two species of the sim
 * (heavy 125 pm, light 62.5 pm) it falls as light particles are added: the scene reports it so V14 can check that the spheres
 * follow the model's mix.
 * @param {Array<Array<{ _radius: number }>|null>} lists @param {number} pxPerPm
 * @returns {number|null}
 */
export function meanParticleViewRadius( lists, pxPerPm ) {
  let n = 0, sum = 0;
  for ( const list of lists ) {
    if ( !list ) { continue; }
    for ( const rec of list ) { if ( rec && typeof rec._radius === 'number' ) { sum += particleViewRadius( rec._radius, pxPerPm ); n++; } }
  }
  return n ? sum / n : null;
}

/**
 * Depth (z, px, negative = away from the viewer behind the container's front face) of the one layer the particles are drawn in:
 * half the container depth. A DIAGRAM choice: the model is two-dimensional, so no depth comes out of it.
 * @param {number} depthPx container depth in px
 */
export function particleLayerZ( depthPx ) {
  return -depthPx / 2;
}
