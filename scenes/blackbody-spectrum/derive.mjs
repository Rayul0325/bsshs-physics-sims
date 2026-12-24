// Pure helpers of the blackbody-spectrum 3D scene (no DOM, no model access). Hashed into the physics content hash
// (drawer/hash.mjs): a change here puts the sim back to "확인 중".
//
// What the 3D picture draws, and where each number comes from:
//   - the glowing ball's colour, its halo radius and halo opacity: PhET's own readout (BGRAndStarDisplay's star fill and halo
//     circle, computed by BlackbodyBodyModel from the Planck law), read from the 2D nodes every frame, never recomputed here.
//   - the liquid column of the glass thermometer: thermometerColumn below, PhET's ThermometerNode scale (scenery-phet
//     c32465c, with the options of BlackbodySpectrumThermometer in blackbody-spectrum 1.0), from the model temperature.
//     V13 compares the drawn column with the hidden 2D fluid node in every state (equal within 1 px), V14 tests the scale
//     against the label marks the sim prints (지구 250 K, 전구 3000 K, 태양 5800 K, 시리우스 A 9950 K).
//   - the tick marks on the glass: the sim's own outline path (its tick sub-paths), read from the 2D node.
// Units: thermometer-node layout px (y down, origin at the bulb centre), K.

/** BlackbodySpectrumThermometer options (blackbody-spectrum 1.0) and ThermometerNode's FLUID_OVERLAP. */
export const THERMOMETER = Object.freeze( {
  minTemperature: 200, maxTemperature: 11000, bulbDiameter: 35, tubeWidth: 20, tubeHeight: 400, lineWidth: 3, glassThickness: 3, fluidOverlap: 1
} );

/**
 * The thermometer's geometry and its liquid column at temperature T, as ThermometerNode builds them (zeroLevel 'bulbTop':
 * the column starts at the flat top of the bulb liquid at the minimum temperature and fills the bore up to its rounded top at the
 * maximum, linearly in between). All y values are node px, y DOWN, origin at the bulb centre.
 * @param {number} T - temperature (K)
 * @param {typeof THERMOMETER} [o]
 * @returns {{ top: number, unclampedTop: number, fluidBottom: number, visibleBottom: number, boreRadius: number, bulbFluidRadius: number,
 *   straightTop: number, domeTop: number, glassOuterTube: number, glassInnerTube: number, glassOuterBulb: number, glassInnerBulb: number, outlineTop: number }}
 *   top: where the liquid ends (clamped to the bore's rounded top, as PhET's clip area does); visibleBottom: where the tube liquid's clip ends at
 *   the bulb, so the 2D fluid node's height is visibleBottom - top.
 */
export function thermometerColumn( T, o = THERMOMETER ) {
  const boreRadius = ( o.tubeWidth - o.lineWidth - o.glassThickness ) / 2;           // tube liquid half width
  const bulbFluidRadius = ( o.bulbDiameter - o.lineWidth - o.glassThickness ) / 2;   // bulb liquid radius
  const fluidBottom = -Math.sqrt( bulbFluidRadius * bulbFluidRadius - boreRadius * boreRadius ); // where the bore meets the bulb liquid (its flat top)
  const straightTop = -( o.bulbDiameter / 2 ) - ( o.tubeHeight - o.tubeWidth / 2 );  // top of the straight part of the tube (centre of its rounded top)
  const domeTop = straightTop - boreRadius;                                          // top of the bore's rounded end
  const visibleBottom = fluidBottom + o.fluidOverlap;
  const maxFluidHeight = visibleBottom - domeTop;                                    // height of the bore's clip shape
  const minFluidHeight = -fluidBottom;                                               // zeroLevel 'bulbTop'
  const t = ( T - o.minTemperature ) / ( o.maxTemperature - o.minTemperature );
  const height = minFluidHeight + t * maxFluidHeight;                                // PhET's temperatureToYPos (not clamped)
  const unclampedTop = -height;
  const top = Math.max( unclampedTop, domeTop );
  return {
    top, unclampedTop, fluidBottom, visibleBottom, boreRadius, bulbFluidRadius, straightTop, domeTop,
    // glass: the outline stroke (centre line at the tube / bulb edge, lineWidth wide) is the glass wall
    glassOuterTube: o.tubeWidth / 2 + o.lineWidth / 2, glassInnerTube: o.tubeWidth / 2 - o.lineWidth / 2,
    glassOuterBulb: o.bulbDiameter / 2 + o.lineWidth / 2, glassInnerBulb: o.bulbDiameter / 2 - o.lineWidth / 2,
    outlineTop: straightTop - o.tubeWidth / 2
  };
}
