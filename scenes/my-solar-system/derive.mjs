// Physics helpers of the my-solar-system 3D scene (pure functions, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Model units (my-solar-system 1.3 Body.ts): position in AU, velocity in km/s, mass N meaning N x 10^28 kg.
// The model-view transform is PhET's ModelViewTransform2 (SolarSystemCommonScreenView: createSinglePointScaleInvertedYMapping
// of the model origin onto a fixed layout point, scale = the model's zoomScaleProperty in view px per AU, y up in the model).

/** Kilometres in one astronomical unit (IAU 2012 resolution B2, exact). */
export const AU_KM = 149597870.7;

/**
 * Model point (AU) -> view point (screen-view px, y down), as ModelViewTransform2.modelToViewPosition.
 * @param {ArrayLike<number>} e - the transform's Matrix3 entries, column-major [ m00, m10, m20, m01, m11, m21, m02, m12, m22 ]
 * @param {{ x: number, y: number }} p
 * @returns {{ x: number, y: number }}
 */
export function modelToView( e, p ) {
  return { x: e[ 0 ] * p.x + e[ 3 ] * p.y + e[ 6 ], y: e[ 1 ] * p.x + e[ 4 ] * p.y + e[ 7 ] };
}

/**
 * The radius PhET gives a body of mass `mass` (Body.massToRadius): 0.023 AU times the cube root of the mass number, never below
 * 0.03 AU. A display size, not a physical one (see sizeExaggeration); BodyNode draws it as modelToViewDeltaX( radius ).
 * @param {number} mass - mass number N (N x 10^28 kg; the sim allows 1e-6 .. 300)
 * @returns {number} radius in AU
 */
export function bodyRadius( mass ) {
  return Math.max( 0.03, 0.023 * Math.cbrt( Math.max( 0, mass ) ) );
}

/**
 * Opacity of a path point that lies `dist` view px behind the body along its path (PathsCanvasNode.paintCanvas): PhET draws the
 * path back to maxPathLength = modelToViewDeltaX( MAX_PATH_DISTANCE * 3 / 5 ) with MAX_PATH_DISTANCE = 20 AU, solid for the first
 * 85 % of that length, then fading linearly to 0 over the last 15 %; nothing beyond it.
 * @param {number} dist - path length from the body back to the point (view px)
 * @param {number} scale - view px per AU (the transform's m00, = zoomScaleProperty)
 * @returns {number} alpha 0..1
 */
export function pathFade( dist, scale ) {
  const L = Math.abs( scale ) * 20 * 3 / 5, solid = L * 0.85;
  if ( dist < solid ) { return 1; }
  if ( dist >= L ) { return 0; }
  return 1 - ( dist - solid ) / ( L - solid );
}

/**
 * How many times larger than a real body the sim draws it: PhET's display radius (bodyRadius, in km) divided by the real radius
 * `realRadiusKm` of a body with that mass (e.g. the Sun 695 700 km, the Earth 6371.0 km). Positions and paths are model values;
 * only the drawn size is enlarged (shown on screen as a 「개념도」 label).
 * @param {number} mass - mass number N (N x 10^28 kg) @param {number} realRadiusKm
 */
export function sizeExaggeration( mass, realRadiusKm ) {
  return bodyRadius( mass ) * AU_KM / realRadiusKm;
}
