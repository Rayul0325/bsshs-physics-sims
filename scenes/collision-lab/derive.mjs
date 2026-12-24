// Physics helper of the collision-lab 3D scene (pure function, no DOM, no model access). Hashed into the physics content
// hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Units: SI (kg, m), the sim's model units.

/**
 * PhET's ball radius (collision-lab 1.1 BallUtils.calculateBallRadius with CollisionLabConstants BALL_DEFAULT_DENSITY 35 kg/m^3
 * and BALL_CONSTANT_RADIUS 0.15 m): a ball is a uniform sphere of density 35 kg/m^3, m = rho (4/3) pi r^3, so r = (3 m / (4 pi rho))^(1/3);
 * with 「공 크기 같게」 every ball has the radius 0.15 m whatever its mass. The 3D puck's outer radius is this radius times the
 * screen's metres-to-pixels scale, the same radius PhET gives the 2D circle (its outer edge, stroke included).
 * @param {number} mass - kg (the sim allows 0.1 .. 3)
 * @param {boolean} [constantSize] - ballsConstantSizeProperty
 * @returns {number} radius in m
 */
export function ballRadius( mass, constantSize = false ) {
  if ( constantSize ) { return 0.15; }
  return Math.cbrt( 3 * mass / ( 4 * Math.PI * 35 ) );
}
