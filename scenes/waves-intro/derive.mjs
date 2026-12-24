// waves-intro: the one quantity the 3D view makes up itself is the height of the water surface.
// The model's lattice value has no length unit (PhET draws its own side view at 47 view units for amplitude 5, centre
// row only). The 3D water surface rises WATER_RELIEF_PER_AMPLITUDE view units per lattice unit: strictly linear, so
// crests and troughs stay where the model puts them, but the scale is chosen to fit the tank. truth.json declares it a
// 「개념도」 on the Water screen, so the page says the height is an enlarged display scale, not a measured height.
// Everything else the 3D view shows is read from the model (field.mjs) or is lab furniture with no physics claim.

/** View units of water surface height per unit of lattice amplitude (display scale). */
export const WATER_RELIEF_PER_AMPLITUDE = 3.5;

/**
 * Height of the water surface above its rest level, in view units of the 500-unit wave area.
 * @param {number} latticeValue - Lattice.getInterpolatedValue at the cell
 * @returns {number}
 */
export function waterRelief( latticeValue ) {
  return WATER_RELIEF_PER_AMPLITUDE * latticeValue;
}
