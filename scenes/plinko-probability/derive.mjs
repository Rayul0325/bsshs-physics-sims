// Pure functions for the plinko-probability 3D scene. Everything else the scene draws is read from the model (peg and ball
// positions, row count, cylinder sizes); the one value it computes is how far the flat face of each peg is turned.
//
// PhET (plinko-probability 1.1.35, js/common/view/PegsNode.js, Lab screen) draws each peg as a disc with a flat chord on
// top and turns it with the probability p that a ball goes to the right at a peg: the flat face is level at p = 1/2 and
// tilts by up to 45 degrees toward the side the balls are more likely to take (the face slopes down to the right when
// p > 1/2). The Intro screen keeps round pegs (rotatePegs: false).

/** Largest tilt of the flat face (p = 0 or 1), radians. */
export const MAX_FACET_TILT = Math.PI / 4;

/**
 * Rotation of the peg's flat face, radians, measured CLOCKWISE on the screen (canvas convention, y down) from level:
 * 0 at p = 1/2, +45 degrees at p = 1 (face slopes down to the right), -45 degrees at p = 0. Linear in p, as PhET draws it.
 * @param {number} p probability that a ball goes right at a peg, 0..1 (clamped)
 * @returns {number}
 */
export function pegFacetAngle( p ) {
  const q = Math.min( 1, Math.max( 0, Number.isFinite( p ) ? p : 0.5 ) );
  return ( 2 * q - 1 ) * MAX_FACET_TILT;
}
