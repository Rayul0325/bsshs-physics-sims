// Test fixture: the electric field of point charges (Coulomb), the value the fixture's E-field sensor instances report.
/** Coulomb constant in V*m/nC (charges in nC, distances in m, field in V/m). */
export const K_E = 8.9875517923;

/**
 * Field at (x, y) of the active charges of a detached `charges` list copy (kit.read: records with positionProperty, charge, isActiveProperty).
 * @param {{ positionProperty: { x: number, y: number }, charge: number, isActiveProperty?: boolean }[]} charges
 * @param {number} x @param {number} y
 * @returns {{ x: number, y: number }}
 */
export function fieldAt( charges, x, y ) {
  let ex = 0, ey = 0;
  for ( const c of charges || [] ) {
    if ( !c || !c.positionProperty || c.isActiveProperty === false ) { continue; }
    const dx = x - c.positionProperty.x, dy = y - c.positionProperty.y, r2 = dx * dx + dy * dy;
    if ( r2 < 1e-12 ) { continue; }
    const s = K_E * c.charge / ( r2 * Math.sqrt( r2 ) );
    ex += s * dx; ey += s * dy;
  }
  return { x: ex, y: ey };
}
