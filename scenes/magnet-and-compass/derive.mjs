// Pure helpers of the magnet-and-compass 3D scene (no DOM, no model access). Hashed into the physics content hash (drawer/hash.mjs).
// Nothing here computes a magnetic field: the needle grid (FieldNode sprite instances = Magnet.getFieldVector), the compass needle
// angle, the magnet's position, rotation and strength are read from the PhET model (see scene.mjs).

/** FELConstants.MAGNET_STRENGTH_RANGE of the bar magnet (G). */
export const STRENGTH_RANGE = Object.freeze( { min: 0, max: 300 } );

/**
 * Shade of the needles drawn inside the bar magnet: PhET's FieldInsideBarMagnetNode sets its opacity to
 * strength / strengthRange.max ("visualize field strength by modulating opacity"), so the field inside is shown stronger
 * for a stronger magnet. Clamped to 0..1.
 * @param {number} strength - BarMagnet.strengthProperty (G)
 * @param {number} [max] - strength range maximum (G)
 * @returns {number} 0 .. 1
 */
export function insideNeedleShare( strength, max = STRENGTH_RANGE.max ) {
  if ( !( max > 0 ) || !Number.isFinite( strength ) ) { return 0; }
  return Math.max( 0, Math.min( 1, strength / max ) );
}
