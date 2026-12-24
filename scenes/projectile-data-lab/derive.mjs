// Values of the projectile-data-lab 3D scene that carry physics (pure functions, no DOM, no model access). Hashed into the
// physics content hash (drawer/hash.mjs).
//
// The 3D launcher barrel is not computed: it takes the matrix of PhET's own barrel node (which PhET turns to the model's launch
// angle). What the scene reports is the elevation of the 3D barrel's axis, so V14 can tie the drawn barrel to the model's mean
// launch angle (launcher orientation 30 / 45 / 60 degrees, or 0 for the raised launcher).

/**
 * Elevation angle in degrees (up positive, 0 = horizontal toward +x) of a barrel whose axis is the direction (ax, ay), y up.
 * @param {number} ax @param {number} ay
 * @returns {number}
 */
export function barrelElevationDeg( ax, ay ) {
  if ( !( Math.hypot( ax, ay ) > 0 ) ) { return NaN; }
  return Math.atan2( ay, ax ) * 180 / Math.PI;
}
