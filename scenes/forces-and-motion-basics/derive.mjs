// Physics helpers of the forces-and-motion-basics 3D scene (pure functions, no DOM, no model access). Hashed into the
// physics content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".

/**
 * Turn of a wheel that rolls without slipping: the wheel's centre moves `distance` along the ground, the material point
 * that touches the ground is at rest, so the wheel turns by distance / radius (radians; positive = clockwise when the
 * wheel moves to the right, seen from the front). Same length unit for both arguments.
 * Used for the cart wheels (net force screen, cart position in layout px) and the skateboard wheels (motion screen,
 * PhET's 10 layout px per metre).
 * @param {number} distance @param {number} radius @returns {number}
 */
export function rollAngle( distance, radius ) {
  if ( !( radius > 0 ) ) { throw new Error( 'rollAngle: radius must be positive' ); }
  return distance / radius;
}

/**
 * The water surface of PhET's bucket (WaterBucketNode) as a line across the bucket: PhET draws the surface from the left
 * wall at fraction (0.5 + delta) of the wall's height (0 = rim, 1 = bottom) to the right wall at (0.5 - delta), with
 * delta = -(mean of the last 7 accelerations in m/s^2) / 50. The scene reads PhET's own polygon from the hidden 2D node and
 * only turns its two surface corners into a tilt angle here. This is PhET's picture rule, NOT the physical surface of
 * an accelerated liquid (tan(theta) = a / g): shown as 「개념도」.
 * @param {{x:number,y:number}} left - surface point on the left wall @param {{x:number,y:number}} right - on the right wall
 * @returns {{ angle: number, midY: number }} angle in radians (positive = left side higher, y down), mean surface height
 */
export function surfaceTilt( left, right ) {
  return { angle: Math.atan2( right.y - left.y, right.x - left.x ), midY: ( left.y + right.y ) / 2 };
}
