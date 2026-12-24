// Physics helpers of the bsshs-photoelectric 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs): a change here puts the sim back to "확인 중".
//
// What the 3D picture draws, and where each number comes from:
//   - photon colour, K_max, stopping voltage V0, photocurrent: the sim's own model readout (kit.read), never recomputed here.
//   - how many photons are DRAWN per second: photonDrawRate (proportional to the model's photon rate, scaled down: see CONCEPT in truth.json).
//   - when a landing photon frees an electron and with which kinetic energy: the sim's rule (hf > W; K spread evenly from 0 to K_max,
//     the spread the model's I(V) assumes), realised by a low-discrepancy sequence so that any batch of electrons matches the model's
//     fractions without random noise: emittedElectron.
//   - how an electron moves between the plates: Newton in the uniform field of the plates (energy conservation K(x) = K0 + e V x / d,
//     V = anode minus cathode), in slow motion. The electron turns back exactly when K0 < e|V| (V < 0), i.e. the fastest one (K0 = K_max)
//     is stopped exactly at V = -K_max / e, the stopping voltage of the model (eV0 = hf - W): electronFate, electronStep.
// Units: eV for energies, V for voltages, px (layout pixels) and s (slow-motion seconds) for the picture.

/** Photon rate (per second) at 100 % in the model (PhotoelectricConstants.MAX_PHOTON_RATE); a test reads the model source and compares. */
export const MODEL_MAX_PHOTON_RATE = 1.0e13;
/** Photons drawn per second when the model's photon rate is at its maximum (the picture shows far fewer than the real count). */
export const PHOTON_DRAW_MAX = 30;
/** Model constants the electron picture mirrors (PhotoelectricConstants.ts): fraction aimed at the anode at 0 V, gathering voltage scale (V), electrons per photon. */
export const COLLECTION = Object.freeze( { atZero: 0.7, voltageScale: 0.6, quantumYield: 1 } );
/** Slow motion of the electrons: px per second for a 1 eV electron (v = SPEED_PER_SQRT_EV * sqrt(K[eV])). */
export const SPEED_PER_SQRT_EV = 240;
/** Electrons in one batch of the headless ensemble that predicts how many reach the anode. */
export const ENSEMBLE = 1024;

/** Radical inverse of n (>= 1) in `base`: the van der Corput / Halton sequence in [0, 1). @param {number} n @param {number} base */
function radicalInverse( n, base ) {
  let f = 1, r = 0;
  for ( let i = n; i > 0; i = Math.floor( i / base ) ) { f /= base; r += f * ( i % base ); }
  return r;
}

/**
 * Photons drawn per second for a model photon rate (photons per second at the cathode; 0 while the light is off).
 * @param {number} photonRate
 */
export function photonDrawRate( photonRate ) {
  return Math.max( 0, PHOTON_DRAW_MAX * photonRate / MODEL_MAX_PHOTON_RATE );
}

/**
 * Fraction of the emitted electrons that start towards the anode (the rest leave at an angle and are lost on the glass).
 * Same rule as the model's aimedFraction: 1 - (1 - a0) exp(-V / Vc) for V >= 0, a0 for V < 0.
 * @param {number} volts anode minus cathode
 */
export function aimedFraction( volts ) {
  const { atZero, voltageScale } = COLLECTION;
  return volts >= 0 ? 1 - ( 1 - atZero ) * Math.exp( -volts / voltageScale ) : atZero;
}

/**
 * The n-th photoelectron (n = 0, 1, 2, ...): its kinetic energy leaving the metal (eV, spread evenly over (0, K_max)) and whether it
 * starts towards the anode. Two low-discrepancy coordinates (bases 2 and 3), so the first N electrons hit the target fractions to ~1/N.
 * @param {number} n @param {number} kMax eV (> 0) @param {number} aimed probability of starting towards the anode, 0..1
 * @returns {{ energy: number, aimed: boolean }}
 */
export function emittedElectron( n, kMax, aimed ) {
  return { energy: kMax * radicalInverse( n + 1, 2 ), aimed: radicalInverse( n + 1, 3 ) < aimed };
}

/**
 * Where an electron that leaves the cathode with kinetic energy `energy` (eV) ends, with a constant voltage between the plates, in closed
 * form. Along the axis: x(t) = v0 t + a t^2 / 2 with v0 = c sqrt(K0), a = c^2 V / (2 d) (c = SPEED_PER_SQRT_EV, d = gap), which is
 * v^2 = c^2 (K0 + V x / d): the energy balance K + (-e V x / d) = K0. It reaches the anode (x = d) iff K0 > -V (strictly: K0 = -V stops
 * exactly at the anode and falls back); otherwise it turns at x = d K0 / (-V) and returns to the cathode. An electron not aimed at the anode
 * leaves at an angle and ends on the glass (the model counts it as not collected).
 * @param {number} energy eV >= 0 @param {boolean} aimed @param {number} volts @param {number} gap px
 * @returns {{ fate: 'anode'|'cathode'|'glass'|'stalled', time: number }} time in slow-motion seconds (Infinity for glass / stalled)
 */
export function electronFate( energy, aimed, volts, gap ) {
  if ( !aimed ) { return { fate: 'glass', time: Infinity }; }
  const c = SPEED_PER_SQRT_EV, v0 = c * Math.sqrt( Math.max( 0, energy ) ), a = c * c * volts / ( 2 * gap );
  const margin = energy + volts; // eV left at the anode: K0 + V (it must be strictly positive; the epsilon keeps K0 = -V exactly on the "falls back" side)
  const disc = c * c * Math.max( margin, 0 ); // = v0^2 + 2 a d
  if ( a === 0 ) { return v0 > 0 ? { fate: 'anode', time: gap / v0 } : { fate: 'stalled', time: Infinity }; }
  if ( margin > 1e-12 * Math.max( Math.abs( energy ), Math.abs( volts ) ) ) { return { fate: 'anode', time: ( -v0 + Math.sqrt( disc ) ) / a }; }
  return { fate: 'cathode', time: -2 * v0 / a }; // a < 0 here: turns at t = -v0 / a and is back at x = 0 at twice that
}

/**
 * Advances an electron on the axis by dt (s) under a constant voltage: exact motion of constant acceleration (the voltage may change
 * from step to step). `x` is the distance from the cathode surface, `v` the speed towards the anode (negative = going back).
 * @param {{ x: number, v: number }} state @param {number} volts @param {number} dt @param {number} gap px
 * @returns {{ x: number, v: number, fate: null|'anode'|'cathode' }}
 */
export function electronStep( state, volts, dt, gap ) {
  const a = SPEED_PER_SQRT_EV * SPEED_PER_SQRT_EV * volts / ( 2 * gap );
  const x = state.x + state.v * dt + 0.5 * a * dt * dt, v = state.v + a * dt;
  if ( x >= gap ) { return { x: gap, v, fate: 'anode' }; }
  if ( x <= 0 && v < 0 ) { return { x: 0, v, fate: 'cathode' }; }
  return { x, v, fate: null };
}

/**
 * Share of the emitted electrons that reach the anode, from a batch of ENSEMBLE electrons run through electronFate with the model's
 * K_max and the voltage. It is what the model's I(V) says in the model's own terms: I / I_sat = anodeShare.
 * @param {number|null} kMax eV, null below the threshold (nothing is emitted) @param {number} volts @param {number} gap px
 */
export function anodeShare( kMax, volts, gap ) {
  if ( kMax === null || !( kMax > 0 ) ) { return 0; }
  const p = aimedFraction( volts );
  let hit = 0;
  for ( let n = 0; n < ENSEMBLE; n++ ) {
    const e = emittedElectron( n, kMax, p );
    if ( electronFate( e.energy, e.aimed, volts, gap ).fate === 'anode' ) { hit++; }
  }
  return hit / ENSEMBLE;
}

/**
 * Pointer angle (rad, 0 = middle of the scale) of a dial for `value` between `min` and `max` over a total sweep (rad): linear, clamped.
 * Used for the ammeter needle (model photocurrent, 0..2 uA like the sim's own readout range) and the voltage knob.
 * @param {number} value @param {number} min @param {number} max @param {number} sweep
 */
export function gaugeAngle( value, min, max, sweep ) {
  const f = Math.max( 0, Math.min( 1, ( value - min ) / ( max - min ) ) );
  return ( f - 0.5 ) * sweep;
}
