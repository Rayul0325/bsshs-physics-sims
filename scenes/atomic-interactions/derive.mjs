// Physics helpers of the atomic-interactions 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Source: states-of-matter 2a232569 (atomic-interactions 1.2.20): ParticleNode (atom size), ParticleForceNode (force arrows),
// DimensionalArrowNode (short-arrow scaling), AtomicInteractionsScreenView (which force goes on which atom, with which sign).
// The forces themselves are NOT computed here: the scene reads the model's attractiveForce / repulsiveForce (DualAtomModel,
// Lennard-Jones: attractive 24 eps sigma^6 / r^7, repulsive 48 eps sigma^12 / r^13 in the model's units) and only turns them into
// arrows the way PhET does. Units: layout pixels (px) of the PhET screen, model picometres (pm), model force units.

/**
 * PhET view constants: the model-view scale (px per pm), the enlargement PhET's ParticleNode draws atoms with (so bound atoms
 * overlap in the 2D picture), and PhET's drag limit: the movable atom cannot be dragged closer than 0.9 sigma
 * (AtomicInteractionsScreenView.updateMinimumXForMovableAtom: minXInModel = sigma * 0.9).
 */
export const VIEW = Object.freeze( { pxPerPm: 0.25, overlap: 1.25, dragLimit: 0.9 } );

/** ParticleForceNode arrow constants: reference length (px) for a reference force, head and tail size (px). */
export const ARROW = Object.freeze( {
  component: Object.freeze( { refLength: 150, refForce: 1e-22 } ),
  total: Object.freeze( { refLength: 200, refForce: 1e-22 } ),
  headHeight: 50, headWidth: 50, tailWidth: 30,
  shortFraction: 0.5 // DimensionalArrowNode: below headHeight / 0.5 the head is half the length and every width shrinks with it
} );

/**
 * Radius (px) the 3D ball of one atom is drawn with. NOT PhET's 2D size (PhET draws model radius x 0.25 px/pm x 1.25, so its two
 * circles overlap even at the potential minimum): the 3D balls keep the ratio of the two model radii (van der Waals radius of the
 * element, sigma / 2 for the adjustable atom) and are scaled so that at PhET's drag limit (0.9 sigma, the closest the atoms can be
 * dragged; released there, the motion turns back at that distance) the two balls just touch, never larger than the model radius
 * itself. So the balls never pass into each other at any reachable separation, and at the minimum r = 2^(1/6) sigma there is a gap.
 * The size is a picture choice (「개념도」 label): atoms are not hard balls.
 * @param {number} radiusPm - MotionAtom.radiusProperty of this atom (pm)
 * @param {{ sigma: number, sumPm: number }} pair - LjPotentialCalculator sigma of the pair (pm) and the sum of both model radii (pm)
 * @returns {number} px
 */
export function drawnAtomRadius( radiusPm, { sigma, sumPm } ) {
  const fit = sigma > 0 && sumPm > 0 ? VIEW.dragLimit * sigma / sumPm : 1;
  return radiusPm * VIEW.pxPerPm * Math.min( 1, fit );
}

/**
 * One PhET force arrow (tail at the atom centre, along x).
 * @param {number} tip - signed tip position (px, + = right)
 * @returns {{ tip: number, length: number, headHeight: number, headWidth: number, tailWidth: number }|null} null for a zero-length arrow (PhET draws nothing)
 */
function arrowShape( tip ) {
  const length = Math.abs( tip );
  if ( !( length > 0 ) ) { return null; }
  let { headHeight, headWidth, tailWidth } = ARROW;
  if ( length < ARROW.headHeight / ARROW.shortFraction ) {
    headHeight = length * ARROW.shortFraction;
    tailWidth = ARROW.tailWidth * headHeight / ARROW.headHeight;
    headWidth = ARROW.headWidth * headHeight / ARROW.headHeight;
  }
  return { tip, length, headHeight, headWidth, tailWidth };
}

/**
 * The three force arrows PhET can show on one atom, from the model's force magnitudes. AtomicInteractionsScreenView gives the
 * fixed atom (attractive, -repulsive) and the movable atom (-attractive, +repulsive); ParticleForceNode scales components by
 * 150 px per 1e-22 and their sum (the total) by 200 px per 1e-22. The movable atom sits at +x from the fixed one, so on it
 * "attractive" points to -x (toward the fixed atom) and "repulsive" to +x; the fixed atom gets the opposite (Newton's third law).
 * @param {{ attractive: number, repulsive: number, atom: 'fixed'|'movable' }} a - DualAtomModel.attractiveForce / repulsiveForce (>= 0)
 * @returns {{ attractive: ReturnType<typeof arrowShape>, repulsive: ReturnType<typeof arrowShape>, total: ReturnType<typeof arrowShape> }}
 */
export function forceArrows( { attractive, repulsive, atom } ) {
  const s = atom === 'fixed' ? 1 : -1;
  const a = s * attractive, r = -s * repulsive; // the signed values ParticleForceNode.setForces receives
  return {
    attractive: arrowShape( a * ARROW.component.refLength / ARROW.component.refForce ),
    repulsive: arrowShape( r * ARROW.component.refLength / ARROW.component.refForce ),
    total: arrowShape( ( a + r ) * ARROW.total.refLength / ARROW.total.refForce )
  };
}
