// Pure physics of the color-vision 3D scene. Everything the scene draws that carries physics is read from the PhET model:
// photon positions, colours and intensities (photonBeam.photons, red/green/blueBeam.photons), the beam colours (the sim's
// own beam fills) and the perceived colour. The one value the scene computes itself is the brightness of the solid beam
// after the filter, from the filter rule of the PhET model (color-vision 1.3, SingleBulbModel.js perceivedColorProperty and
// SingleBulbPhotonBeam.js): a band-pass filter whose transmission falls linearly from 1 at the filter wavelength to 0 at
// half of GAUSSIAN_WIDTH = 70 nm away. This is the model's filter, not the spectrum of a real colour filter.

/** Full width (nm) of the model filter's pass band (SingleBulbConstants.GAUSSIAN_WIDTH). */
export const FILTER_BAND_NM = 70;

/**
 * Fraction of a monochromatic beam of wavelength `lightNm` that the model's filter set to `filterNm` lets through:
 * T = 1 - |filterNm - lightNm| / (band / 2) inside the band, 0 outside.
 * @param {number} lightNm wavelength of the light, nm
 * @param {number} filterNm wavelength the filter passes best, nm
 * @param {number} [bandNm] full width of the pass band, nm
 * @returns {number} 0..1 (NaN for a non-number input)
 */
export function filterPassFraction( lightNm, filterNm, bandNm = FILTER_BAND_NM ) {
  if ( !Number.isFinite( lightNm ) || !Number.isFinite( filterNm ) || !( bandNm > 0 ) ) { return NaN; }
  const half = bandNm / 2, d = Math.abs( filterNm - lightNm );
  return d > half ? 0 : 1 - d / half;
}
