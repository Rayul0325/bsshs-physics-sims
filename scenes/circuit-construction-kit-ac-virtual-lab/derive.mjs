// Pure physics helpers of the circuit-construction-kit-ac-virtual-lab scene. The scene never writes the model: it reads the element
// currents, capacitances and the vertex voltages (kit.read / pool records) and computes what it draws from them here.

/**
 * PhET's light-bulb brightness (circuit-construction-kit-common CCKCLightBulbNode toBrightness, pinned 1.0.22 build):
 * power P = |I^2 R|, brightness = ln(1 + 0.35 P) / ln(1 + 0.35 * 2000), clamped to [0, 1], below 1e-6 dark.
 */
export const BRIGHTNESS = Object.freeze( { multiplier: 0.35, maxPower: 2000 } );

/**
 * Brightness of a bulb from the model's own readouts: its current I (A) and the potential difference between its two
 * vertices dV (V). For a resistive element dV = I R (the circuit solver's Ohm's law), so |I dV| is the dissipated power I^2 R.
 * @param {number} current - A
 * @param {number} voltageDrop - V (start vertex minus end vertex, sign does not matter)
 * @returns {number} 0..1
 */
export function bulbBrightness( current, voltageDrop ) {
  const power = Math.abs( current * voltageDrop );
  if ( !Number.isFinite( power ) ) { return 0; }
  const b = Math.log( 1 + power * BRIGHTNESS.multiplier ) / Math.log( 1 + BRIGHTNESS.maxPower * BRIGHTNESS.multiplier );
  const c = Math.min( 1, Math.max( 0, b ) );
  return c < 1e-6 ? 0 : c; // PhET shows a bulb below 1e-6 as dark
}

/**
 * PhET's plate-charge picture of a circuit capacitor (pinned build): CapacitorCircuitElementNode sets the drawn plate charge
 * q = 2e-13 * C * V (C in F, V = end-vertex minus start-vertex voltage, |q| < 1e-18 counts as 0) and plate charge = -q;
 * scenery-phet PlateChargeNode draws round(625 |q| / 2.6562e-12) marks, at least 1 for any charge and at most 625, and the
 * top plate (positive polarity), which is the start-side plate of the circuit element, shows + when the plate charge is >= 0.
 */
export const PLATE_CHARGE = Object.freeze( { scale: 2e-13, maxPlateCharge: 2.6562e-12, maxMarks: 625, minMarks: 1, zero: 1e-18 } );

/**
 * Number of charge marks PhET draws on each capacitor plate, signed by which plate is positive.
 * @param {number} capacitance - F
 * @param {number} voltageDifference - V, end vertex minus start vertex (CircuitElement.voltageDifferenceProperty)
 * @returns {number} +n: the start-side plate shows n + marks (the end-side plate n - marks); -n: the reverse; 0: uncharged
 */
export function plateChargeCount( capacitance, voltageDifference ) {
  let q = PLATE_CHARGE.scale * capacitance * voltageDifference;
  if ( !Number.isFinite( q ) || Math.abs( q ) < PLATE_CHARGE.zero ) { q = 0; }
  const plateCharge = q === 0 ? 0 : -q;
  const abs = Math.abs( plateCharge );
  let n = Math.round( PLATE_CHARGE.maxMarks * ( abs / PLATE_CHARGE.maxPlateCharge ) );
  if ( abs > 0 && n < PLATE_CHARGE.minMarks ) { n = PLATE_CHARGE.minMarks; }
  n = Math.min( PLATE_CHARGE.maxMarks, n );
  return plateCharge >= 0 ? n : -n;
}
