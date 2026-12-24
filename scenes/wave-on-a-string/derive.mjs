// wave-on-a-string: the scene draws no physics of its own. Every bead height, the wrench, the oscillator wheel and the
// loose-end ring are read from the model every frame (yDraw, nextLeftYProperty, angleProperty). The one thing the scene
// computes is WHERE a model value lands on the PhET layout: PhET's own ModelViewTransform2 (single point scale mapping,
// WOASConstants: origin (150, 265), 1.25 view units per model unit, 10 model units per bead gap, 80 model units per cm).
// tests/scenes/wave-on-a-string/derive.test.mjs pins it against those constants and against the sim's ruler
// (10 cm = 1000 view units), and V14 checks that the scene's left bead follows the model's left end.

/** PhET WOASConstants (wave-on-a-string 1.2). */
export const VIEW_ORIGIN = Object.freeze( { x: 150, y: 265 } );
export const VIEW_PER_MODEL = 1.25;
export const MODEL_UNITS_PER_GAP = 10;
export const MODEL_UNITS_PER_CM = 80;
export const NUMBER_OF_BEADS = 61;

/**
 * Layout position (PhET view units, y down) of bead `i` whose model height is `yModel` (model units, positive down,
 * as in WOASModel.yDraw).
 * @param {number} i - bead index 0..60
 * @param {number} yModel
 * @returns {{ x: number, y: number }}
 */
export function beadLayout( i, yModel ) {
  return { x: VIEW_ORIGIN.x + VIEW_PER_MODEL * MODEL_UNITS_PER_GAP * i, y: VIEW_ORIGIN.y + VIEW_PER_MODEL * yModel };
}
