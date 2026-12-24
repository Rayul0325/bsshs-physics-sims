// Physics helpers of the charges-and-fields 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
// Units are the sim's: charges in nC, positions in m (model coordinates, y up), field in V/m, potential in V.
// Every constant below is read from the pinned charges-and-fields source (ChargesAndFieldsConstants.js,
// ChargesAndFieldsScreenView.js, ElectricFieldCanvasNode.js, ElectricFieldArrowShape.js, ElectricFieldSensorNode.js).

/**
 * Coulomb prefactor of the sim: E = k q / r^2 with q in nC and r in m gives V/m (ChargesAndFieldsConstants.K_CONSTANT).
 * The exact value is 1 / (4 pi eps0) = 8.98755 V m / nC; the sim rounds it to 9 (0.14 % high). The scene uses the sim's 9
 * so that what it draws agrees with the sim's own sensors and readouts.
 */
export const K_CONSTANT = 9;

/** Model (m, y up) to layout px (y down) of the sim's view: x = 512 + 128 x, y = 309 - 128 y (layout 1024 x 618, 8 m wide). */
export const MVT = Object.freeze( { x0: 512, y0: 309, scale: 128 } );

/** Point-charge radius and E-field sensor circle radius in layout px (ChargesAndFieldsConstants). */
export const CHARGE_RADIUS = 12;
export const SENSOR_RADIUS = 7;

/** The arrow grid of ElectricFieldCanvasNode: one arrow per 0.5 m cell centre over the model's enlarged bounds. */
export const FIELD_GRID = Object.freeze( { spacing: 0.5, minX: -6, maxX: 6, minY: -2.5, maxY: 7.5 } );

/**
 * Model positions of the grid arrows, in the order ElectricFieldCanvasNode makes them (rows bottom to top, columns left to right):
 * numHorizontal = ceil(width / spacing), x = minX + (col + 0.5) * width / numHorizontal (same for y).
 */
export const FIELD_GRID_POINTS = Object.freeze( ( () => {
  const g = FIELD_GRID, w = g.maxX - g.minX, h = g.maxY - g.minY;
  const nx = Math.ceil( w / g.spacing ), ny = Math.ceil( h / g.spacing );
  const out = [];
  for ( let row = 0; row < ny; row++ ) {
    for ( let col = 0; col < nx; col++ ) { out.push( Object.freeze( { x: g.minX + ( col + 0.5 ) * w / nx, y: g.minY + ( row + 0.5 ) * h / ny } ) ); }
  }
  return out;
} )() );

/**
 * One grid arrow (ElectricFieldArrowShape, layout px): a 40 px arrow whose pivot (a hole of radius 2) is 2/5 of the length from
 * the tail; head 10 long and 16 wide, shaft 8 wide. Its opacity is |E| / 5 V/m clamped to [0, 1] (EFIELD_COLOR_SAT_MAGNITUDE);
 * in 「방향만」 it is 1 wherever |E| > 1e-9 V/m.
 */
export const FIELD_ARROW = Object.freeze( { length: 40, tailRatio: 0.4, headHeight: 10, headWidth: 16, tailWidth: 8, pivotRadius: 2, saturation: 5, minVisible: 1e-9 } );

/** The E-field sensor's arrow (ElectricFieldSensorNode): 15 px per V/m from the sensor centre, ArrowNode defaults, hidden at 1e6 V/m and above. */
export const SENSOR_ARROW = Object.freeze( { pxPerUnit: 15, headHeight: 10, headWidth: 10, tailWidth: 5, maxMagnitude: 1e6 } );

/** Potential colour map (ChargesAndFieldsScreenView): linear from the zero colour to full saturation at +-40 V. */
export const POTENTIAL_MAP = Object.freeze( { saturation: 40 } );

/** Grid lines (GridNode): major every 0.5 m, five minor lines per major, widths 2 and 1 px, over the enlarged bounds. */
export const GRID_LINES = Object.freeze( { major: 0.5, minorPerMajor: 5, majorWidth: 2, minorWidth: 1 } );

/** Is this list record an active charge (dropped on the board: the sim's activeChargedParticles)? */
const isActive = c => !!c && !!c.positionProperty && c.isActiveProperty === true && typeof c.charge === 'number';

/**
 * Electric field (V/m) at model point (x, y) of the ACTIVE point charges of a detached `chargedParticles` copy (kit.read records:
 * positionProperty {x, y} in m, charge in nC, isActiveProperty). Superposition of E = k q r_hat / r^2 in the plane of the charges;
 * a charge exactly at the point is skipped (the sim's arrow grid does the same).
 * @param {{ positionProperty: { x: number, y: number }, charge: number, isActiveProperty: boolean }[]} charges
 * @param {number} x @param {number} y
 * @returns {{ x: number, y: number }}
 */
export function fieldAt( charges, x, y ) {
  let ex = 0, ey = 0;
  for ( const c of charges || [] ) {
    if ( !isActive( c ) ) { continue; }
    const dx = x - c.positionProperty.x, dy = y - c.positionProperty.y, r2 = dx * dx + dy * dy;
    if ( r2 === 0 ) { continue; }
    const s = K_CONSTANT * c.charge / ( r2 * Math.sqrt( r2 ) );
    ex += s * dx; ey += s * dy;
  }
  return { x: ex, y: ey };
}

/**
 * Electric potential (V) at model point (x, y) of the active charges: V = sum k q / r (zero at infinity). Infinite on a charge.
 * @param {{ positionProperty: { x: number, y: number }, charge: number, isActiveProperty: boolean }[]} charges
 * @param {number} x @param {number} y
 * @returns {number}
 */
export function potentialAt( charges, x, y ) {
  let v = 0;
  for ( const c of charges || [] ) {
    if ( !isActive( c ) ) { continue; }
    v += K_CONSTANT * c.charge / Math.hypot( x - c.positionProperty.x, y - c.positionProperty.y );
  }
  return v;
}
