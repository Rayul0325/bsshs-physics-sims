// build-an-atom: the one quantity the 3D view computes itself. Everything else it draws (particle places, the nucleus packing order,
// the electron positions on the two shells, the shell radii, the bucket slots) is read from the PhET model every frame.

/** shred ShredConstants.MAX_ELECTRONS (pinned source fa857e5): the electron count at which the cloud reaches the outer shell. */
export const MAX_ELECTRONS = 10;

/**
 * Radius of the electron cloud of the 「구름」 model, in screen (layout) px, the rule of shred ElectronCloudView (pinned fa857e5):
 * r = r_min + (r_max - r_min) / MAX_ELECTRONS * n, with r_min = half the inner shell radius and r_max = the outer shell radius
 * (the screen's model-view transform has scale 1, so model and layout lengths agree). No electron: no cloud (PhET sets 1e-5).
 * It is a drawing rule of the simulation, not a physical size: the 3D view labels the cloud 「개념도」.
 * @param {number} n - electrons in the atom
 * @param {number} innerShellRadius - ParticleAtom.innerElectronShellRadius
 * @param {number} outerShellRadius - ParticleAtom.outerElectronShellRadius
 * @returns {number}
 */
export function cloudRadius( n, innerShellRadius, outerShellRadius ) {
  if ( !( n > 0 ) ) { return 0; }
  const rMin = innerShellRadius * 0.5;
  return rMin + ( outerShellRadius - rMin ) / MAX_ELECTRONS * n;
}
