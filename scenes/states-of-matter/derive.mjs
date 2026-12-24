// Physics helpers of the states-of-matter 3D scene (pure functions, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Source: states-of-matter 1.2.22 (cd4a291): ParticleImageCanvasNode (how the 상태 / 상변화 screens paint an atom),
// ParticleNode, ParticleForceNode, DimensionalArrowNode and AtomicInteractionsScreenView (the 상호작용 screen).
// Nothing here simulates: atom positions, radii and forces are model readouts (kit.read); these functions only turn them into
// the sizes and arrows PhET itself draws. Units: layout pixels (px) of the PhET screen, model picometres (pm), model force units.

/**
 * ParticleImageCanvasNode paints every atom from a 32 px tile whose disc has radius 16 x 0.95 px, stretched to a square of side
 * 2 x (model radius in view px): the painted disc radius is 0.95 x the model radius in view px.
 */
export const DISC = Object.freeze( { tile: 32, arcFraction: 0.95 } );

/**
 * Radius (px) of the disc PhET paints for one atom on the 상태 / 상변화 screens: model radius (the element's van der Waals radius
 * in pm, ScaledAtom.radius) x the model-view scale (px per pm) x 0.95. The 3D ball has exactly this radius, so a ball covers
 * the same place as PhET's disc.
 * @param {number} radiusPm - ScaledAtom.radius (pm)
 * @param {number} pxPerPm - the particle container's model-view scale (px per pm)
 * @returns {number} px
 */
export function atomDiscRadius( radiusPm, pxPerPm ) {
  const viewRadius = radiusPm * pxPerPm;                         // modelViewTransform.modelToViewDeltaX( radius )
  return viewRadius * ( DISC.tile / 2 * DISC.arcFraction ) / ( DISC.tile / 2 ); // tile disc radius scaled from 16 px to viewRadius
}

/**
 * Depth (px, + toward the viewer) of one atom in the thin sheet of balls. The model is a plane (positions have x, y only), so
 * depth is a drawing choice, shown on screen as 「개념도」. It keeps PhET's painting order: ParticleImageCanvasNode paints the
 * water hydrogens flagged renderBelowOxygen first (behind the oxygen) and every other atom afterwards.
 * @param {{ atomType?: { name?: string }|string, renderBelowOxygen?: boolean }} atom - detached copy of a ScaledAtom
 * @param {number} hydrogenOffset - px a water hydrogen sits behind or in front of its oxygen
 * @returns {number} px
 */
export function atomDepth( atom, hydrogenOffset ) {
  if ( atom.renderBelowOxygen === true ) { return -hydrogenOffset; }
  const type = atom.atomType && typeof atom.atomType === 'object' ? atom.atomType.name : atom.atomType;
  return type === 'HYDROGEN' ? hydrogenOffset : 0;
}

/** 상호작용 screen: PhET view constants, the model-view scale (px per pm) and the enlargement PhET applies so bound atoms overlap. */
export const VIEW = Object.freeze( { pxPerPm: 0.25, overlap: 1.25 } );

/** ParticleForceNode arrow constants: reference length (px) for a reference force, head and tail size (px). */
export const ARROW = Object.freeze( {
  component: Object.freeze( { refLength: 150, refForce: 1e-22 } ),
  total: Object.freeze( { refLength: 200, refForce: 1e-22 } ),
  headHeight: 50, headWidth: 50, tailWidth: 30,
  shortFraction: 0.5 // DimensionalArrowNode: below headHeight / 0.5 the head is half the length and every width shrinks with it
} );

/**
 * 상호작용 screen: radius (px) PhET draws an atom with, the model radius (van der Waals radius, or sigma / 2 for the adjustable
 * atom) x 0.25 px/pm x 1.25 (ParticleNode overlap enlargement). A picture size, not sigma (「개념도」 label on that screen).
 * @param {number} radiusPm - MotionAtom.radiusProperty (pm)
 * @returns {number} px
 */
export function drawnAtomRadius( radiusPm ) {
  return radiusPm * VIEW.pxPerPm * VIEW.overlap;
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
 * 상호작용 screen: the three force arrows PhET can show on one atom, from the model's force magnitudes.
 * AtomicInteractionsScreenView calls setForces( attractive, -repulsive ) on the fixed atom and ( -attractive, +repulsive ) on the
 * movable one; ParticleForceNode scales components by 150 px per 1e-22 and their sum (the total) by 200 px per 1e-22. The movable
 * atom sits at +x from the fixed one, so on it "attractive" points to -x and "repulsive" to +x (Newton's third law on the other).
 * @param {{ attractive: number, repulsive: number, atom: 'fixed'|'movable' }} a - DualAtomModel.attractiveForce / repulsiveForce (>= 0)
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
