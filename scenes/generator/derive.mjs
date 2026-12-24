// Physics helpers of the generator 3D scene (pure functions, no DOM, no model access). Hashed into the physics content hash
// (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Everything the 3D view draws that depends on a
// model quantity maps that quantity through one of these functions; the constants are the PhET constants of the pinned
// faradays-electromagnetic-lab 1.0 source (WaterNode, LightBulbNode / LightRaysNode, ChargedParticle, ConstantDtClock).
// Units: layout px (the sim's model pixels), seconds, radians.

/** PhET WaterNode: the stream is `flow / maxFlow * MAX_WIDTH` px wide (MAX_WIDTH = 60 at 100 %). */
export const WATER = Object.freeze( { maxWidth: 60, maxFlowPercent: 100 } );

/**
 * Width (layout px) of the water stream for a faucet flow rate.
 * @param {number} flowPercent 0..100
 * @returns {number}
 */
export function waterStreamWidth( flowPercent ) {
  const f = Math.max( 0, Math.min( WATER.maxFlowPercent, flowPercent ) );
  return ( f / WATER.maxFlowPercent ) * WATER.maxWidth;
}

/**
 * PhET LightBulbNode (bulbImageScale 0.5 of a 108 px wide image => bulb radius 27) with LightRaysNode as the generator screen
 * configures it (20 rays always, ray length 0..500 px, rays spread over 270 degrees starting at 135 degrees in screen angles).
 * The bulb's glow image is shown above brightness 0 with an opacity that runs linearly from 0.3 to 1.
 */
export const BULB = Object.freeze( { radius: 27, minRays: 20, maxRays: 20, minRayLength: 0, maxRayLength: 500, startAngle: 3 * Math.PI / 4, arcAngle: 3 * Math.PI / 2, glowOpacityMin: 0.3 } );

/**
 * What the bulb shows at a brightness (0..1, the model's lightBulb.brightness).
 * @param {number} brightness
 * @returns {{ rays: number, length: number, angles: number[], onVisible: boolean, onOpacity: number, halfWidth: number }}
 *   angles: screen angles (radians, y down) of the rays; halfWidth: horizontal reach of the rays from the bulb centre (px), the
 *   bulb radius when there are no rays.
 */
export function bulbRays( brightness ) {
  const b = Math.max( 0, Math.min( 1, brightness ) );
  const rays = b === 0 ? 0 : BULB.minRays + Math.round( b * ( BULB.maxRays - BULB.minRays ) );
  const length = BULB.minRayLength + b * ( BULB.maxRayLength - BULB.minRayLength );
  const angles = [];
  const d = rays > 1 ? BULB.arcAngle / ( rays - 1 ) : 0;
  for ( let i = 0; i < rays; i++ ) { angles.push( BULB.startAngle + i * d ); }
  const reach = rays ? Math.max( ...angles.map( a => Math.abs( Math.cos( a ) ) ) ) * ( BULB.radius + length ) : BULB.radius;
  return { rays, length, angles, onVisible: b > 0, onOpacity: b > 0 ? BULB.glowOpacityMin + ( 1 - BULB.glowOpacityMin ) * b : 0, halfWidth: reach };
}

/**
 * PhET ChargedParticle: per clock step (1/25 s) a charge's position parameter changes by `sign * 0.15 * (normalized current, -1..1)`
 * segment lengths (unless |normalized current| <= 0.001), sign = -1 for "electron" flow and +1 for conventional current, and the
 * parameter is 1 at a segment's START point and 0 at its END point. The coil's segments run from the left lead to the right lead,
 * so a positive parameter change moves a charge from the right lead towards the left lead.
 */
export const ELECTRON = Object.freeze( { positionDelta: 0.15, stepsPerSecond: 25, threshold: 0.001 } );

/**
 * Drift of the charges along the wire for a model current.
 * @param {number} normalizedCurrent model value in -1..1
 * @param {string} currentFlow 'electron' or 'conventional' (the sim's current-flow preference)
 * @returns {number} segment lengths per second, positive = from the left lead towards the right lead
 */
export function electronDrift( normalizedCurrent, currentFlow ) {
  if ( !( Math.abs( normalizedCurrent ) > ELECTRON.threshold ) ) { return 0; }
  const sign = currentFlow === 'electron' ? -1 : 1;
  return -sign * ELECTRON.positionDelta * ELECTRON.stepsPerSecond * Math.max( -1, Math.min( 1, normalizedCurrent ) );
}
