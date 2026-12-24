// Physics and drawing rules of the ohms-law 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". The scene reads only the model's voltage
// (V) and resistance (Ω) and computes everything it draws from them here; V13 then compares each drawn part with PhET's own
// 2D node (cell visibility and length, arrow places, dot positions, the size of the letter I).
// PhET constants are those of the pinned ohms-law 1.4 build (OhmsLawConstants, BatteriesView, BatteryView, ResistorNode,
// RightAngleArrow, FormulaNode).

/** OhmsLawConstants: slider ranges, one AA cell, cell slot width, resistor picture size (layout px). */
export const OHM = Object.freeze( {
  vMin: 0.1, vMax: 9, rMin: 10, rMax: 1000,
  cellVolts: 1.5, maxCells: 6,
  wireWidth: 505, wireHeight: 165, batteriesOffset: 30
} );

/**
 * Ohm's law as the model computes it (OhmsLawModel.computeCurrent): I = V / R, in milliamperes.
 * @param {number} volts - V @param {number} ohms - Ω
 * @returns {number} mA
 */
export function currentMilliamps( volts, ohms ) {
  return 1000 * volts / ohms;
}

/**
 * The cells PhET draws for a battery voltage (BatteriesView): cell i carries min(1.5, V - 1.5 i) rounded to 0.1 V and is drawn
 * only when that is above 0, so the cell voltages add up to V (cells in series). A cell below 1.5 V is drawn with a shorter body:
 * BatteryView scales the body length linearly from 0.0001 at 0.1 V to 1 at 1.5 V (clamped).
 * @param {number} volts
 * @returns {{ volts: number, visible: boolean, bodyScale: number }[]} one entry per slot (6)
 */
export function batteryCells( volts ) {
  const out = [];
  for ( let i = 0; i < OHM.maxCells; i++ ) {
    let v = Math.min( OHM.cellVolts, volts - i * OHM.cellVolts );
    v = Math.round( v * 10 ) / 10; // Utils.roundToInterval( v, 10^-1 )
    const visible = v > 0;
    const t = ( v - 0.1 ) / ( OHM.cellVolts - 0.1 );
    const bodyScale = visible ? Math.min( 1, Math.max( 0.0001, 0.0001 + t * ( 1 - 0.0001 ) ) ) : 0;
    out.push( { volts: visible ? v : 0, visible, bodyScale } );
  }
  return out;
}

/** ResistorNode: dot grid of the 237.9 x 60 px resistor picture (one dot per 40 px²), the most dots shown (342) and all dots made (384). */
export const DOTS = ( () => {
  const width = OHM.wireWidth / 2.123, height = OHM.wireHeight / 2.75, area = 40;
  const rows = Math.round( height / Math.sqrt( area ) ), cols = Math.round( width / Math.sqrt( area ) );
  return Object.freeze( { width, height, radius: 2, perspective: 0.3, maxShown: rows * cols, made: Math.ceil( ( width + height * 0.3 ) * height / area ) } );
} )();

/**
 * How many impurity dots PhET shows in the resistor for a resistance: the dot count grows linearly with R from 5 % of the grid
 * at 10 Ω to the full grid at 1000 Ω (ResistorNode RESISTANCE_TO_NUM_DOTS, clamped); dot i is shown when i < that number.
 * @param {number} ohms
 * @returns {number} number of visible dots
 */
export function resistorDotCount( ohms ) {
  const t = Math.min( 1, Math.max( 0, ( ohms - OHM.rMin ) / ( OHM.rMax - OHM.rMin ) ) );
  const n = DOTS.maxShown * 0.05 + t * ( DOTS.maxShown - DOTS.maxShown * 0.05 );
  return Math.min( DOTS.made, Math.ceil( n - 1e-9 ) );
}

/**
 * Scale of PhET's two current arrows (RightAngleArrow): (I / 10 mA)^0.7, so the arrow is drawn 1:1 at 10 mA.
 * @param {number} milliamps
 * @returns {number}
 */
export function arrowScale( milliamps ) {
  return Math.pow( milliamps * 0.1, 0.7 );
}

/**
 * Scale of the letter I in V = I R (FormulaNode): 150 x (normalised current over 0.1 .. 900 mA) + 1. V and R use 16 x + 4.
 * @param {number} milliamps
 * @returns {number}
 */
export function currentLetterScale( milliamps ) {
  const iMin = currentMilliamps( OHM.vMin, OHM.rMax ), iMax = currentMilliamps( OHM.vMax, OHM.rMin );
  return 150 * ( milliamps - iMin ) / ( iMax - iMin ) + 1;
}
