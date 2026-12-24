// Physics helpers of the coulombs-law 3D scene (pure functions, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Every input is a model readout (truth.json readPaths):
// the force F (N, signed: F < 0 attracts), Coulomb's constant k, the charge range, the sphere radius and the minimum gap.
// The mappings are the ones of the pinned PhET source (inverse-square-law-common 180e1bb, coulombs-law 1.0.31):
//   ISLCModel.getMaxForce, ISLCForceArrowNode.redrawArrow (ARROW_LENGTH = 8), ChargeNode pullForceRange, ISLCPullerNode.setPull.

/** PhET's arrow unit (ISLCForceArrowNode ARROW_LENGTH): the arrow is 8 x maxArrowWidth px long at the largest force. */
export const ARROW_UNIT = 8;

/**
 * The largest force the sim can show: both charges at the range maximum, centres as close as the model allows
 * (two radii plus the minimum separation). This is the full scale of the force arrow (ISLCModel.getMaxForce).
 * @param {{ k: number, qMax: number, radius: number, minSeparation: number }} a - N m^2 / C^2, C, m, m
 * @returns {number} N
 */
export function maxArrowForce( { k, qMax, radius, minSeparation } ) {
  const d = 2 * radius + minSeparation;
  return k * qMax * qMax / ( d * d );
}

/**
 * The force arrow drawn above a charge: tail on the charge's marker line, tip `x` layout px to the right (negative = left).
 * Length is proportional to |F| (8 x maxArrowWidth x |F| / Fmax, not clamped); it points toward the other charge when they
 * attract (F < 0) and away from it when they repel. `side` is where the charge sits: 'left' = charge 1, 'right' = charge 2.
 * @param {{ force: number, maxForce: number, maxArrowWidth: number, side: 'left'|'right' }} a
 * @returns {number} tip x in layout px
 */
export function forceArrowTip( { force, maxForce, maxArrowWidth, side } ) {
  const length = ARROW_UNIT * maxArrowWidth * Math.abs( force ) / maxForce;
  const away = force > 0 ? 1 : force < 0 ? -1 : 0; // +1 repel, -1 attract
  return ( side === 'left' ? -away : away ) * length;
}

/**
 * Reading of the push-pull force gauge that holds a charge in place (it stands where PhET draws the puller figure and moves
 * its needle exactly as PhET switches the figure's effort images). The gauge pulls the charge away from the other one when
 * they attract and pushes it when they repel, so its reading is -F. PhET maps -F linearly onto `images` effort images over
 * +- pullMax (clamped) with pullMax = k qMax^2 / (2 radius)^2 x pullRangeMultiplier, rounds to an image, and never shows the
 * zero image for a non-zero force. Returns that image as a fraction of full scale: -1 full push, 0 none, +1 full pull.
 * @param {{ force: number, k: number, qMax: number, radius: number, pullRangeMultiplier: number, images?: number }} a
 * @returns {number}
 */
export function gaugeReading( { force, k, qMax, radius, pullRangeMultiplier, images = 63 } ) {
  const pullMax = k * qMax * qMax / ( ( 2 * radius ) ** 2 ) * pullRangeMultiplier;
  const zero = ( images - 1 ) / 2;
  const hold = -force;
  const t = Math.min( 1, Math.max( 0, ( hold + pullMax ) / ( 2 * pullMax ) ) );
  let index = roundSymmetric( t * ( images - 1 ) );
  if ( hold !== 0 && index === zero ) { index += hold > 0 ? 1 : -1; }
  return ( index - zero ) / zero;
}

/** dot Util.roundSymmetric: halves round away from zero. @param {number} v */
function roundSymmetric( v ) { return Math.sign( v ) * Math.round( Math.abs( v ) ); }
