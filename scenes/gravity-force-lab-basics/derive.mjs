// Physics helpers of the gravity-force-lab-basics 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Every input is a model readout (truth.json
// readPaths): the gravitational constant G the model uses, both masses (kg, the sim shows them in units of 10^9 kg), both
// positions (m, shown in km), the mass range, the track span, the constant radius, the minimum gap and the position snap.
// The mappings are the ones of the pinned PhET source (gravity-force-lab-basics 1.1.26 103317f, gravity-force-lab 1c41979,
// inverse-square-law-common c1fbb54): ISLCModel.calculateForce / getMinForceMagnitude / getMaxForce / snapToGrid,
// ISLCForceArrowNode.redrawArrow with the two-function width mapping and GFLBMassNode's arrow options, and
// ISLCPullerNode.setPull (31 pull images, no push images).

/** PhET's arrow unit (ISLCForceArrowNode ARROW_LENGTH): the tip is 8 x (mapped arrow width) layout px from the tail. */
export const ARROW_UNIT = 8;

// GFLBMassNode arrowNodeOptions (maxArrowWidth 400, forceThresholdPercent 7e-4) over MassNode's (minArrowWidth 0.1,
// mapArrowWidthWithTwoFunctions true) and ISLCForceArrowNode's default thresholdArrowWidth 1.
const ARROW = { min: 0.1, max: 400, threshold: 1, thresholdPercent: 7e-4 };

/**
 * Newton's law of universal gravitation: the size of the force each mass exerts on the other, F = G m1 m2 / r^2, with r the
 * centre-to-centre separation (both are uniform spheres, so the shell theorem makes this exact outside the spheres).
 * @param {{ G: number, m1: number, m2: number, separation: number }} a - m^3 kg^-1 s^-2, kg, kg, m (r > 0)
 * @returns {number} N (always >= 0: gravity only attracts)
 */
export function gravityForce( { G, m1, m2, separation } ) {
  return G * m1 * m2 / ( separation * separation );
}

/** dot Utils.roundSymmetric: halves round away from zero. @param {number} v */
function roundSymmetric( v ) { return Math.sign( v ) * Math.round( Math.abs( v ) ); }

/** ISLCModel.snapToGrid: nearest multiple of `snap` (symmetric rounding, decimals of `snap`), clamped to the track. */
function snapToGrid( position, { snap, left, right } ) {
  const decimals = ( String( snap ).split( '.' )[ 1 ] || '' ).length;
  const v = Number( ( roundSymmetric( position / snap ) * snap ).toFixed( decimals ) );
  return Math.max( left, Math.min( right, v ) );
}

/**
 * The force range PhET maps its arrows and puller figures over (ISLCModel.getMinForceMagnitude / getMaxForce): the weakest
 * force is two lightest masses at the two track ends; the strongest is two heaviest masses at the constant-radius closest
 * approach (2 x constant radius + minimum gap, snapped), whatever the checkbox says.
 * @param {{ G: number, mMin: number, mMax: number, left: number, right: number, constantRadius: number, minSeparation: number, snap: number }} L
 * @returns {{ min: number, max: number }} N
 */
function forceRange( L ) {
  const lightest = Math.max( 0, L.mMin );
  const min = gravityForce( { G: L.G, m1: lightest, m2: lightest, separation: Math.abs( L.right - L.left ) } );
  const max = gravityForce( { G: L.G, m1: L.mMax, m2: L.mMax, separation: snapToGrid( 2 * L.constantRadius + L.minSeparation, L ) } );
  return { min, max };
}

/**
 * The force arrow drawn above a mass: tail on the mass's marker line, tip `x` layout px to the right (negative = left). The
 * arrow always points at the other mass (gravity attracts): mass 1 (`side` 'left') to the right, mass 2 ('right') to the left.
 * PhET maps |F| linearly onto an arrow width with two pieces: from the weakest force to a threshold 0.07 % of the range up it
 * goes 0.1 -> 1, from there to the strongest force 1 -> 400 (not clamped), and the tip is 8 x that width from the tail.
 * @param {{ force: number, limits: object, side: 'left'|'right' }} a - limits: see forceRange
 * @returns {number} tip x in layout px
 */
export function forceArrowTip( { force, limits, side } ) {
  const { min, max } = forceRange( limits );
  const threshold = min + ( max - min ) * ARROW.thresholdPercent;
  const f = Math.abs( force );
  const width = f < threshold
    ? ARROW.min + ( f - min ) * ( ARROW.threshold - ARROW.min ) / ( threshold - min )
    : ARROW.threshold + ( f - threshold ) * ( ARROW.max - ARROW.threshold ) / ( max - threshold );
  return ( side === 'left' ? 1 : -1 ) * ARROW_UNIT * width;
}

/**
 * Reading of the pull gauge that holds a mass in place (it stands where PhET draws the puller figure and moves its needle
 * exactly as PhET switches the figure's effort images). Gravity only attracts, so the gauge only pulls (away from the other
 * mass) with the force F. PhET maps F linearly onto `images` effort images over [weakest, strongest] force (clamped) and
 * rounds to an image. Returns that image as a fraction of full scale: 0 = least effort image, 1 = most.
 * @param {{ force: number, limits: object, images?: number }} a - limits: see forceRange
 * @returns {number}
 */
export function gaugeReading( { force, limits, images = 31 } ) {
  const { min, max } = forceRange( limits );
  const t = Math.min( 1, Math.max( 0, ( Math.abs( force ) - min ) / ( max - min ) ) );
  return roundSymmetric( t * ( images - 1 ) ) / ( images - 1 );
}
