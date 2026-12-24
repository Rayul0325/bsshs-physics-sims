// Physics helpers of the keplers-laws 3D scene (pure functions, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
//
// The 3D view draws only the sun and the planet as spheres. Their positions are the model positions (the scene follows PhET's
// own BodyNodes) and their radius is the radius PhET draws. That size is a display size, not the real ratio of a star to a
// planet to an orbit, so the scene marks it 「개념도」 (truth.json derived row). The orbit ellipse, foci, axes, swept areas,
// period timer, graphs and vectors stay PhET's own drawings (truth.json screens, hide rows), so nothing here computes them.

/**
 * Radius in view (layout) px that PhET's BodyNode draws for a body: BodyNode sets `radius = modelViewTransform.modelToViewDeltaX(
 * body.radiusProperty )` (solar-system-common BodyNode), and the keplers-laws transform is a uniform scale (zoomScaleProperty
 * px per AU, y flipped), so the view radius is the model radius times that scale.
 * @param {number} modelRadius - body.radiusProperty (AU)
 * @param {number} zoomScale - model.zoomScaleProperty (view px per AU, positive)
 * @returns {number} view px
 */
export function bodyViewRadius( modelRadius, zoomScale ) {
  if ( !Number.isFinite( modelRadius ) || !Number.isFinite( zoomScale ) ) { return 0; }
  return Math.abs( modelRadius ) * Math.abs( zoomScale );
}

/**
 * Area of a triangle list given as flat x, y pairs (three vertices per triangle), each triangle counted by its absolute area.
 * The scene uses it on the triangles it draws for PhET's swept-area sectors (mirror.mjs), so the drawn area can be compared with the
 * model's equal sector area (engine.segmentArea = total ellipse area / period divisions, Kepler's second law).
 * @param {ArrayLike<number>} xy
 * @returns {number} area in the square of the coordinates' unit
 */
export function trianglesArea( xy ) {
  let s = 0;
  for ( let i = 0; i + 5 < xy.length; i += 6 ) {
    s += Math.abs( ( xy[ i + 2 ] - xy[ i ] ) * ( xy[ i + 5 ] - xy[ i + 1 ] ) - ( xy[ i + 4 ] - xy[ i ] ) * ( xy[ i + 3 ] - xy[ i + 1 ] ) ) / 2;
  }
  return s;
}
