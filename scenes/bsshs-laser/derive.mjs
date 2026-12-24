// Physics helpers of the bsshs-laser 3D scene (pure functions, no DOM, no model access). Hashed into the physics content hash
// (drawer/hash.mjs): a change here puts the sim back to "확인 중".
//
// What the 3D picture draws, and where each number comes from:
//   - populations, gain, threshold, output power, wavelength, light colours: the sim's own model readout (kit.read) and the
//     sim's VisibleColor fills, never recomputed here.
//   - which atom is in E₂, every photon's position, direction, phase and whether it is coherent or has left the cavity: the
//     model's photonSystem (LaserPhotonSystem.ts, kit.read copies), drawn one to one.
//   - the output mirror's see-through look: its transmittance T = 1 − R (a lossless coating: reflected + transmitted = incident),
//     drawn as a coating whose alpha is R, so the background shows through it with weight exactly T: mirrorTransmittance.
//   - the pump lamp's glow: the pump rate per atom W = σ_p·Φ_p is proportional to the pump photon flux Φ_p, so the glow is
//     W / W_max (linear, 0 when the pump is off): pumpFlux.
//   - the output beam's opacity: the sim's own 2D rule (CavityNode.ts) applied to the model's output power: beamOpacity.
//   - the wave packet of one photon: the sim's own drawing rule (CavityNode.ts paintCanvas): a sine across the direction of flight,
//     drawn wavelength λ/60 px per nm, axial photons phased by their cavity position so that stimulated twins (same direction and
//     phase) lie crest on crest: packetPoints.
// Units: % for R, /s for W, W for power, nm for wavelengths, layout px of the cavity node for positions.

/** Cavity drawing of the sim (CavityNode.ts): medium left edge and length (px), the medium's length / height (LaserPhotonSystem.ASPECT). */
export const CAVITY = Object.freeze( { mediumLeft: 40, mediumLength: 340, mediumTop: 74, aspect: 4.6 } );
/** Photon drawing of the sim (CavityNode.ts): packet length and amplitude (px), samples per packet, px of drawn wavelength per nm. */
export const PACKET = Object.freeze( { length: 22, amplitude: 4, samples: 17, nmPerPx: 60 } );
/** Largest pump rate of the model (LaserModel.PUMP_RATE_RANGE.max, /s). */
export const PUMP_RATE_MAX = 5000;
/** The 2D beam rule of CavityNode.ts: opacity = BASE + SPAN · P / (P + HALF) for P > 0, else 0 (P in W). */
export const BEAM_RULE = Object.freeze( { base: 0.25, span: 0.75, half: 0.6 } );

/**
 * Transmittance of the output mirror for a reflectivity in percent (model mirrorReflectivityProperty), lossless coating: T = 1 − R.
 * @param {number} reflectivityPercent
 * @returns {number} 0..1
 */
export function mirrorTransmittance( reflectivityPercent ) {
  const r = Math.min( 100, Math.max( 0, reflectivityPercent ) ) / 100;
  return 1 - r;
}

/**
 * Pump photon flux relative to the largest pump of the model: W / W_max (W = σ_p Φ_p, so the flux is proportional to the rate).
 * @param {number} pumpRate - W in /s
 * @param {number} [maxRate]
 * @returns {number} 0..1
 */
export function pumpFlux( pumpRate, maxRate = PUMP_RATE_MAX ) {
  if ( !( pumpRate > 0 ) || !( maxRate > 0 ) ) { return 0; }
  return Math.min( 1, pumpRate / maxRate );
}

/**
 * Opacity of the output beam for the model's output power (the sim's own 2D rule, so the 3D beam matches the 2D beam exactly).
 * @param {number} outputPower - W
 * @returns {number} 0..1
 */
export function beamOpacity( outputPower ) {
  if ( !( outputPower > 0 ) ) { return 0; }
  return BEAM_RULE.base + BEAM_RULE.span * outputPower / ( outputPower + BEAM_RULE.half );
}

/**
 * Points of one photon's wave packet in the cavity node's layout coordinates (px, y down), the sim's own drawing rule:
 * centre (viewX(x), viewY(y)), unit direction u = (cos d, sin d); sample s from −L/2 to L/2 along u, displaced across u by
 * A sin(φ) with φ = k (cx + u_x s) − phase for an axial photon (phase tied to the cavity position) and φ = k s − phase otherwise,
 * k = 2π / (λ / 60).
 * @param {{ x: number, y: number, direction: number, phase: number, axial: boolean }} photon - model photon (cavity units)
 * @param {number} wavelengthNm - model wavelength
 * @param {number} [samples]
 * @returns {number[][]} [ [x, y], ... ] samples along the packet
 */
export function packetPoints( photon, wavelengthNm, samples = PACKET.samples ) {
  const height = CAVITY.mediumLength / CAVITY.aspect;
  const cx = CAVITY.mediumLeft + photon.x * CAVITY.mediumLength;
  const cy = CAVITY.mediumTop + photon.y * height;
  const ux = Math.cos( photon.direction ), uy = Math.sin( photon.direction );
  const k = 2 * Math.PI / ( wavelengthNm / PACKET.nmPerPx );
  const out = [];
  for ( let i = 0; i < samples; i++ ) {
    const s = ( i / ( samples - 1 ) - 0.5 ) * PACKET.length;
    const arg = photon.axial ? k * ( cx + ux * s ) - photon.phase : k * s - photon.phase;
    const a = PACKET.amplitude * Math.sin( arg );
    out.push( [ cx + ux * s - uy * a, cy + uy * s + ux * a ] );
  }
  return out;
}
