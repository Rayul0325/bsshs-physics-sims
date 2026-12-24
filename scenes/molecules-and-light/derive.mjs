// Copyright 2026, bsshs-physics-sims contributors
// SPDX-License-Identifier: GPL-3.0-only
// molecules-and-light: pure functions behind what the 3D scene draws. Atom positions, bonds, vibration, rotation,
// excitation and photon positions are model readouts (scene.mjs reads them every frame); this file only holds
//   - the photon energy of a wavelength (E = hc/λ, exact 2019 SI constants), used to order the photon drawings;
//   - the look of a photon drawing (a diagram: drawn wavelength and colour follow the energy order, not the real scale);
//   - the front/back depth of methane's hydrogens, which the planar model does not have (a diagram).

/** Exact 2019 SI defining constants (CODATA 2022 lists the same values). */
export const SI = Object.freeze( { h: 6.62607015e-34, c: 299792458, e: 1.602176634e-19 } );

/**
 * Photon energy in electronvolts for a vacuum wavelength in metres: E = hc / (λ e).
 * @param {number} lambdaM - wavelength in m (> 0)
 * @returns {number} energy in eV, or NaN for a wavelength that is not a positive number
 */
export function photonEnergyEV( lambdaM ) {
  if ( !( typeof lambdaM === 'number' && lambdaM > 0 && Number.isFinite( lambdaM ) ) ) { return NaN; }
  return SI.h * SI.c / ( lambdaM * SI.e );
}

/** RGB (0..1) of a visible wavelength in nm, piecewise linear over the spectrum with the usual fall-off at both ends. */
function spectrumRgb( nm ) {
  let r = 0, g = 0, b = 0;
  if ( nm >= 380 && nm < 440 ) { r = ( 440 - nm ) / 60; b = 1; }
  else if ( nm < 490 ) { g = ( nm - 440 ) / 50; b = 1; }
  else if ( nm < 510 ) { g = 1; b = ( 510 - nm ) / 20; }
  else if ( nm < 580 ) { r = ( nm - 510 ) / 70; g = 1; }
  else if ( nm < 645 ) { r = 1; g = ( 645 - nm ) / 65; }
  else if ( nm <= 780 ) { r = 1; }
  const edge = nm < 420 ? 0.3 + 0.7 * ( nm - 380 ) / 40 : nm > 700 ? 0.3 + 0.7 * ( 780 - nm ) / 80 : 1;
  return [ r * edge, g * edge, b * edge ];
}

/** Energy of the infrared photon of the sim (850 nm), the reference of the drawn wavelength scale. */
const E_REF = photonEnergyEV( 850e-9 );

/**
 * How a photon is DRAWN (a diagram, not a scale drawing: the real wavelengths run from 0.2 m to 100 nm while a molecule is
 * a few hundred pm). The drawn wavelength falls with the photon energy on a log scale, so a more energetic photon always
 * shows more, shorter waves; the colour is the spectrum colour for visible light, the violet end for ultraviolet, the red
 * end for infrared, and null (a neutral metal grey in the scene) for microwaves.
 * @param {number} lambdaM - wavelength in m
 * @returns {{ energyEV: number, drawnWavelength: number, length: number, amplitude: number, rgb: number[]|null }}
 *   drawnWavelength, length, amplitude in observation-window units (1 unit = 10 pm of the model)
 */
export function packetLook( lambdaM ) {
  const energyEV = photonEnergyEV( lambdaM );
  const drawnWavelength = Math.min( 16, Math.max( 3.5, 8 - 4 * Math.log10( energyEV / E_REF ) ) );
  const nm = lambdaM * 1e9;
  const rgb = nm > 1e5 ? null : spectrumRgb( Math.min( 700, Math.max( 400, nm ) ) );
  return { energyEV, drawnWavelength, length: 24, amplitude: 5.5, rgb };
}

/**
 * Front/back depth (pm) of the atoms of methane drawn as a 3D model. The model is planar: it stores 2D offsets from the
 * carbon and marks two hydrogens as drawn in front (`top`). Each hydrogen gets the depth that makes its 3D distance to the
 * carbon equal to `bond` (the model's resting C-H distance, 155 pm), in front when marked, behind otherwise; its 2D
 * offset (what the 2D picture and the model show) is kept. The angles are NOT the real tetrahedral 109.5 degrees.
 * @param {{ x: number, y: number, top?: boolean }[]} offsets - hydrogen offsets from the carbon in pm (2D model values)
 * @param {number} bond - 3D C-H distance in pm
 * @returns {number[]} depth in pm for each offset (positive = toward the viewer)
 */
export function methaneDepth( offsets, bond ) {
  return offsets.map( o => {
    const r2 = o.x * o.x + o.y * o.y;
    const d = r2 >= bond * bond ? 0 : Math.sqrt( bond * bond - r2 );
    return o.top ? d : -d;
  } );
}
