// gravity-and-orbits: the quantities the 3D scene draws from the model, as pure functions (no three.js, no DOM).
// Every function here has a truth.json `derived` row: an independent test (tests/scenes/gravity-and-orbits/) and a
// trend against the live model, or a 「개념도」 label.
//
// Model units are SI (metres, kg). A scene's model-view transform is PhET's ModelViewTransform2: an affine Matrix3 whose
// `entries` are column-major [ m00, m10, m20, m01, m11, m21, m02, m12, m22 ] (m00 = px per metre, m11 = -m00: y up in the model).

/**
 * Model point (metres) -> view point (scene-view px, y down), as ModelViewTransform2.modelToViewPosition.
 * @param {ArrayLike<number>} e - Matrix3 entries (column-major)
 * @param {{ x: number, y: number }} p
 * @returns {{ x: number, y: number }}
 */
export function modelToView( e, p ) {
  return { x: e[ 0 ] * p.x + e[ 3 ] * p.y + e[ 6 ], y: e[ 1 ] * p.x + e[ 4 ] * p.y + e[ 7 ] };
}

/**
 * The diameter a body is drawn with in the view (px): the model diameter times the transform's scale, never below 2 px
 * (BodyNode.getViewDiameter: max( modelToViewDeltaX( diameter ), 2 )). On the to-scale screen most bodies sit at that floor.
 * @param {number} diameter - model diameter (m)
 * @param {ArrayLike<number>} e - Matrix3 entries
 */
export function viewDiameter( diameter, e ) {
  return Math.max( Math.abs( e[ 0 ] * diameter ), 2 );
}

/**
 * Opacity of a path point that lies `dist` view px behind the body along the path (PathsCanvasNode: the path is drawn
 * up to the body's maxPathLength converted to view px; the last 15 % of that length fades out linearly; beyond it nothing).
 * @param {number} dist - path length from the body back to the point (view px)
 * @param {number} maxPath - Body.maxPathLength (model metres; PhET's comment says km, the value is used as metres)
 * @param {ArrayLike<number>} e - Matrix3 entries
 */
export function pathFade( dist, maxPath, e ) {
  const L = Math.abs( e[ 0 ] * maxPath ), solid = L * 0.85;
  if ( dist <= solid ) { return 1; }
  if ( dist >= L ) { return 0; }
  return ( L - dist ) / ( L - solid );
}

/**
 * Real diameters (m) that the PhET sim uses on its to-scale screen (SceneFactory: SUN_RADIUS 6.957e8 m, EARTH_RADIUS
 * 6.371e6 m, MOON_RADIUS 1727.4e3 m, SPACE_STATION_RADIUS 45.5 m; diameter = 2 r). The test compares them with reference
 * values (IAU 2015 nominal solar radius, IUGG mean Earth radius, the Moon's mean radius 1737.4 km, ISS span 109 m).
 */
export const REAL_DIAMETER = Object.freeze( { star: 2 * 6.957e8, planet: 2 * 6.371e6, moon: 2 * 1727.4e3, satellite: 2 * 45.5 } );

/**
 * How many times larger than real a body is drawn: model diameter / real diameter. On the model screen (「모형」) PhET
 * enlarges the bodies (Sun 50x, Earth and Moon 800x, Earth-Moon scene 15x, space station 20000x) so that they can be seen
 * next to their orbits; on the to-scale screen the ratio is 1.
 * @param {number} diameter - model diameter (m) @param {'star'|'planet'|'moon'|'satellite'} type
 */
export function sizeExaggeration( diameter, type ) {
  return diameter / REAL_DIAMETER[ type ];
}
