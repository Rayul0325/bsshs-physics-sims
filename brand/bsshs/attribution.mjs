// The bsshs brand's human-readable attribution. These exact strings are required by the spec
// (section 3.2) and are shown in every rebuilt sim's About dialog. Keep the repo link in REPO_URL only.

/** Source repository of this adaptation (default name; change it here and nowhere else). */
export const REPO_URL = 'https://github.com/Rayul0325/bsshs-physics-sims';

/** The navbar wordmark: text only, no emblem, no PhET logo. */
export const WORDMARK = '부산과학고';

/** Brand id of this adaptation (source dir brand/bsshs, CLI `--brand bsshs`). */
export const BRAND_ID = 'bsshs';

/** The six required attribution items, verbatim. */
export const ATTRIBUTION = Object.freeze( {
  phetCredit: 'Simulation by PhET Interactive Simulations, University of Colorado Boulder (https://phet.colorado.edu)',
  originalKo: '원작: PhET Interactive Simulations, University of Colorado Boulder',
  modifiedBy: '부산과학고 학생이 수정함',
  licenses: '소스 라이선스: GPL-3.0 · 원본 배포본: CC BY-NC 4.0 또는 CC BY 4.0',
  sourceRepo: REPO_URL,
  notOfficial: '부산과학고 학생 제작 · 학교 공식 자료 아님'
} );

/**
 * Extra About line of the sims that carry the 3D kit (data/scene-done.json): three.js is bundled into their file
 * (MIT, so the notice must travel with it). Sims without a 3D scene do not get the line.
 */
export const THREE_NOTICE = '3D 그래픽: three.js (MIT License, © 2010-2026 three.js authors)';

/**
 * Two more About/footer lines, added to the six fixed strings (which stay verbatim):
 * - PhET's source-code page asks simulations developed from its code base to use an "Adapted from PhET" label
 *   (https://phet.colorado.edu/en/about/source-code, read 2026-12-25);
 * - GPL-3.0 section 5(a) asks for a notice that the work was modified, with a relevant date.
 */
export const ADAPTED_NOTICE = 'Adapted from PhET Interactive Simulations';
export const MODIFIED_NOTICE = '고친 때: 2026년 11월부터 · 바꾼 내용: 소스 저장소의 MODIFICATIONS.md';

/**
 * The simulations of sims/ were not made by PhET, only with its libraries, so their About dialog carries this line
 * in the place of `phetCredit` (decided 2026-12-25).
 */
export const NEW_SIM_CREDIT = 'PhET 부품으로 만듦: PhET Interactive Simulations, University of Colorado Boulder (https://phet.colorado.edu)';

/** Strings a checker must find in the About dialog (in this order of importance). */
export const REQUIRED_ABOUT_STRINGS = Object.freeze( [
  ATTRIBUTION.phetCredit,
  ATTRIBUTION.originalKo,
  ATTRIBUTION.modifiedBy,
  ATTRIBUTION.licenses,
  ATTRIBUTION.sourceRepo,
  ATTRIBUTION.notOfficial
] );

/** The same list for a simulation of sims/: its own credit line instead of `phetCredit`. */
export const NEW_SIM_ABOUT_STRINGS = Object.freeze( REQUIRED_ABOUT_STRINGS.map( s => ( s === ATTRIBUTION.phetCredit ? NEW_SIM_CREDIT : s ) ) );

/**
 * Values for the PhET Brand object fields that joist's AboutDialog renders in every pinned version
 * (name, copyright, license / licenseWithoutLinks; all 63 AboutDialog variants read these).
 * license is RichText; lines are separated with <br> and contain no links, so it reads the same
 * with or without ?allowLinks.
 * @param {{ three?: boolean, newSim?: boolean }} [opts] - three: the sim carries the 3D kit, so the three.js MIT notice is added;
 *   newSim: a simulation of sims/ (NEW_SIM_CREDIT instead of phetCredit)
 * @returns {{ name: string, copyright: string, license: string, licenseWithoutLinks: string }}
 */
export function brandFields( opts = {} ) {
  const license = [
    ADAPTED_NOTICE,
    opts.newSim ? NEW_SIM_CREDIT : ATTRIBUTION.phetCredit,
    ATTRIBUTION.licenses,
    MODIFIED_NOTICE,
    `소스 코드: ${ATTRIBUTION.sourceRepo}`,
    ...( opts.three ? [ THREE_NOTICE ] : [] ),
    ATTRIBUTION.notOfficial
  ].join( '<br>' );
  return {
    name: ATTRIBUTION.modifiedBy,
    copyright: ATTRIBUTION.originalKo,
    license,
    licenseWithoutLinks: license
  };
}
