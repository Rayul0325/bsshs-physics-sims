// Pure physics helpers of the circuit-construction-kit-dc-virtual-lab scene. The scene never writes the model: it reads the element
// currents and the vertex voltages (kit.read / pool records) and computes what it draws from them here.

/**
 * PhET's light-bulb brightness (circuit-construction-kit-common LightBulb.computeBrightness, pinned 1.5 build a8baf63a: identical tree to the DC build's 88aa838d):
 * power P = |I^2 R|, brightness = ln(1 + 0.35 P) / ln(1 + 0.35 * 2000), clamped to [0, 1].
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
