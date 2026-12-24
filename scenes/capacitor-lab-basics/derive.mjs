// Physics helpers of the capacitor-lab-basics 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". SI units (m, V, C, V/m, A) unless noted.
// Every number below is read from the pinned PhET source, capacitor-lab-basics 1.6.38 (de183d7):
//   CLBConstants.js (EPSILON_0, NUMBER_OF_PLATE_CHARGES, NEGATIVE_CHARGE_SIZE, MIN_PLATE_CHARGE, MVT_SCALE, LIGHT_BULB_RESISTANCE),
//   PlateChargeNode.js + IGridSizeStrategy.js (how many charge symbols and where), EFieldNode.js (field-line spacing),
//   Capacitor.js (getEffectiveEField), BulbNode.js (halo scale). The scene draws exactly what the 2D sim draws, in 3D.

/** PhET constants used here (CLBConstants.js, BulbNode.js, EFieldNode.js). */
export const CLB = Object.freeze( {
  epsilon0: 8.854e-12,             // F/m
  maxChargeSymbols: 625,           // NUMBER_OF_PLATE_CHARGES.max
  minChargeSymbols: 1,             // NUMBER_OF_PLATE_CHARGES.min
  minPlateCharge: 0.01e-12,        // C: below this the plates count as uncharged
  chargeSymbolPx: 7,               // NEGATIVE_CHARGE_SIZE.width (view px)
  mvtScale: 12000,                 // view px per metre (CLBModelViewTransform3D)
  fieldSpacingConstant: 0.0258,    // EFieldNode SPACING_CONSTANT: line spacing (m) = 0.0258 / sqrt(|E| in V/m)
  bulbResistance: 5e12,            // ohm, LIGHT_BULB_RESISTANCE (artificially large: slow discharge)
  haloCurrentMax: 5e-13,           // A, BulbNode LinearFunction( 0, 5e-13, 0, 300, clamp )
  haloScaleMax: 300,
  haloHideBelow: 0.1,              // the halo is hidden below this scale
  haloBaseRadiusPx: 5              // outermost halo circle radius (px) at scale 1
} );

/** Rounding of dot Util.roundSymmetric: halves away from zero. @param {number} v */
const roundSymmetric = v => ( v < 0 ? -1 : 1 ) * Math.round( Math.abs( v ) );

/**
 * The field the sim draws between the plates (Capacitor.getEffectiveEField): V / d, or 0 when the plate charge is below
 * MIN_PLATE_CHARGE. Uniform field of an ideal parallel-plate capacitor (no fringing), positive = from the top plate down.
 * @param {number} plateVoltage - V, top plate relative to bottom @param {number} plateCharge - C on the top plate @param {number} separation - m
 */
export function effectiveField( plateVoltage, plateCharge, separation ) {
  if ( Math.abs( plateCharge ) < CLB.minPlateCharge || !( separation > 0 ) ) { return 0; }
  return plateVoltage / separation;
}

/**
 * Number of charge symbols the sim draws on EACH plate (PlateChargeNode.getNumberOfCharges): proportional to |Q|,
 * 625 at the largest charge the sim can hold, at least 1 while there is any charge.
 * @param {number} plateCharge - C @param {number} maxPlateCharge - C (CLBModel.getMaxPlateCharge = eps0 * A_max * V_max / d_min)
 */
export function plateChargeCount( plateCharge, maxPlateCharge ) {
  const q = Math.abs( plateCharge );
  let n = Number( ( CLB.maxChargeSymbols * ( q / maxPlateCharge ) ).toFixed( 0 ) ); // Util.toFixedNumber( x, 0 )
  if ( q > 0 && n < CLB.minChargeSymbols ) { n = CLB.minChargeSymbols; }
  return n;
}

/**
 * Columns x rows of the charge grid (IGridSizeStrategy CCKStrategyWithRounding): as square as the plate allows.
 * @param {number} count @param {number} width @param {number} depth
 * @returns {{ columns: number, rows: number }}
 */
export function chargeGridSize( count, width, depth ) {
  let columns = 0, rows = 0;
  if ( count > 0 ) {
    const alpha = Math.sqrt( count / width / depth );
    columns = roundSymmetric( width * alpha );
    const rows1 = roundSymmetric( depth * alpha ), rows2 = roundSymmetric( count / columns );
    if ( rows1 !== rows2 ) { rows = Math.abs( count - rows1 * columns ) < Math.abs( count - rows2 * columns ) ? rows1 : rows2; }
    else { rows = rows1; }
    if ( columns === 0 ) { columns = 1; rows = count; }
    else if ( rows === 0 ) { rows = 1; columns = count; }
  }
  return { columns, rows };
}

/**
 * Where the sim puts the charge symbols on a plate of width = depth `plateWidth` (PlateChargeNode.paintCanvas), in metres
 * relative to the centre of the plate face: x across, z in depth (model z, positive away from the viewer).
 * @param {number} count - plateChargeCount @param {number} plateWidth - m
 * @param {number} [zMargin] - m, the sim's margin: one symbol width in model units (7 px / 12000 px per m)
 * @returns {{ x: number, z: number }[]}
 */
export function chargeGrid( count, plateWidth, zMargin = CLB.chargeSymbolPx / CLB.mvtScale ) {
  if ( !( count > 0 ) ) { return []; }
  const gridWidth = plateWidth, gridDepth = plateWidth - 2 * zMargin;
  const { columns, rows } = chargeGridSize( count, gridWidth, gridDepth );
  const dx = gridWidth / columns, dz = gridDepth / rows;
  const out = [];
  for ( let r = 0; r < rows; r++ ) {
    for ( let c = 0; c < columns; c++ ) {
      let z = -gridDepth / 2 + zMargin / 2 + dz / 2 + r * dz;
      if ( count === 1 ) { z -= dz / 6; } // PhET issue 2935: a single charge is not hidden by the wire at the plate centre
      out.push( { x: -plateWidth / 2 + dx / 2 + c * dx, z } );
    }
  }
  return out;
}

/**
 * Spacing (m) of the field lines the sim draws (EFieldNode.getLineSpacing): 0.0258 / sqrt(|E|), so the number of lines per
 * unit plate area, 1 / spacing^2, is proportional to |E| (the field-line density rule). 0 = no lines.
 * @param {number} field - V/m
 */
export function fieldLineSpacing( field ) {
  return field === 0 ? 0 : CLB.fieldSpacingConstant / Math.sqrt( Math.abs( field ) );
}

/**
 * Positions (m, relative to the plate centre) of the field lines (EFieldNode.paintCanvas): a square grid of the spacing,
 * mirrored into the four quadrants, inside the plate.
 * @param {number} field - V/m @param {number} plateWidth - m
 * @returns {{ x: number, z: number }[]}
 */
export function fieldLineGrid( field, plateWidth ) {
  const s = fieldLineSpacing( field );
  if ( !( s > 0 ) ) { return []; }
  const out = [];
  for ( let x = s / 2; x <= plateWidth / 2; x += s ) {
    for ( let z = s / 2; z <= plateWidth / 2; z += s ) {
      out.push( { x, z }, { x: -x, z }, { x, z: -z }, { x: -x, z: -z } );
    }
  }
  return out;
}

/**
 * Scale of the bulb's glow (BulbNode): 300 * |I| / 5e-13 A, clamped to [0, 300], with I = V / R the current the capacitor
 * drives through the bulb. The sim hides the glow below 0.1 and whenever the bulb is not connected.
 * @param {number} plateVoltage - V @param {number} [resistance] - ohm
 * @returns {{ current: number, scale: number, visible: boolean, diameterPx: number }} diameterPx: of the outermost halo circle, in layout px
 */
export function bulbHalo( plateVoltage, resistance = CLB.bulbResistance ) {
  const current = plateVoltage / resistance;
  const scale = Math.min( CLB.haloScaleMax, Math.max( 0, CLB.haloScaleMax * Math.abs( current ) / CLB.haloCurrentMax ) );
  return { current, scale, visible: scale >= CLB.haloHideBelow, diameterPx: 2 * CLB.haloBaseRadiusPx * scale };
}
