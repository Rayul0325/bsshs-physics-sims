// Physics helpers of the bsshs-compton 3D scene (pure functions, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs): a change here puts the sim back to "확인 중".
//
// What the 3D picture draws that carries physics, and where each number comes from:
//   - the incident and the scattered X-ray wave: drawn with a crest spacing PROPORTIONAL to the wavelength (the sim's own scale,
//     1.1 stage units per pm, ScatteringStageNode.ts WAVE_UNITS_PER_PM), the wavelengths being the model readout λ and λ′
//     (incidentWavelengthProperty, scatteredWavelengthProperty): waveCurve. So the visible difference of the two spacings is
//     1.1 x Δλ = 1.1 x (h / mₑc)(1 − cos θ) stage units. The animation phase is the 2D picture's (view state, no physics).
//   - the scattered wave's direction and the detector arm: the model's θ (scatteringAngleProperty), no computation.
//   - the recoil electron's momentum arrow: direction φ (recoilAngleProperty) and length proportional to |pₑ| / |p|
//     (electronMomentumProperty / incidentMomentumProperty), with the sim's scale (64 units for |pₑ| = |p|, tail 12 units off
//     the target): recoilArrow.
// Units: stage units (the sim's ScatteringStageNode local coordinates, y DOWN, the target electron at CENTER), pm, keV/c, degrees.

/** Stage constants mirrored from sims/bsshs-compton/js/view/ScatteringStageNode.ts (a test reads that source and compares). */
export const STAGE = Object.freeze( {
  width: 560, height: 312, centerX: 318, centerY: 186, detectorRadius: 160, sourceRight: 82,
  waveUnitsPerPm: 1.1, waveAmplitude: 9, waveTaper: 12, arrowUnits: 64, arrowTail: 12,
  incidentGap: 14, scatteredStart: 14, scatteredEndGap: 18
} );

/** Drawn crest spacing (stage units) of a photon of wavelength `lambdaPm` (pm): the sim's scale. @param {number} lambdaPm */
function drawnWavelength( lambdaPm ) {
  return STAGE.waveUnitsPerPm * lambdaPm;
}

/**
 * Samples of the drawn wave, the sim's waveShape: a sine along +x from x0 to x1 (local units of the wave's frame, y DOWN) with
 * spacing drawnWavelength(lambdaPm), amplitude 9 and 12-unit tapers at both ends; `phase` moves the crests (animation only).
 * @param {number} x0 @param {number} x1 @param {number} lambdaPm @param {number} phase @param {number} n - number of segments (n + 1 samples)
 * @returns {{ x: Float64Array, y: Float64Array, spacing: number }}
 */
export function waveCurve( x0, x1, lambdaPm, phase, n ) {
  const spacing = drawnWavelength( lambdaPm );
  const x = new Float64Array( n + 1 ), y = new Float64Array( n + 1 );
  for ( let i = 0; i <= n; i++ ) {
    const xi = x0 + ( x1 - x0 ) * i / n;
    const taper = Math.max( 0, Math.min( 1, ( xi - x0 ) / STAGE.waveTaper, ( x1 - xi ) / STAGE.waveTaper ) );
    x[ i ] = xi;
    y[ i ] = -STAGE.waveAmplitude * taper * Math.sin( 2 * Math.PI * ( xi - x0 ) / spacing - phase );
  }
  return { x, y, spacing };
}

/**
 * The recoil electron's momentum arrow in stage units (y DOWN: below the axis is +y), as the sim draws it: from 12 units off the
 * target along φ, length 64 |pₑ| / |p|; not drawn when shorter than 2 units (θ near 0, nothing transferred).
 * @param {number} phiDeg - recoil angle φ below the incident axis, degrees (model readout)
 * @param {number} pe - electron momentum |pₑ| (model readout, keV/c)
 * @param {number} p - incident photon momentum |p| (model readout, keV/c)
 * @returns {{ tail: { x: number, y: number }, tip: { x: number, y: number }, length: number, angle: number, visible: boolean }}
 */
export function recoilArrow( phiDeg, pe, p ) {
  const phi = phiDeg * Math.PI / 180;
  const length = p > 0 ? STAGE.arrowUnits * pe / p : 0;
  const c = Math.cos( phi ), s = Math.sin( phi );
  const cx = STAGE.centerX, cy = STAGE.centerY, t = STAGE.arrowTail;
  return {
    tail: { x: cx + t * c, y: cy + t * s },
    tip: { x: cx + ( t + length ) * c, y: cy + ( t + length ) * s },
    length, angle: phiDeg, visible: length > 2
  };
}
