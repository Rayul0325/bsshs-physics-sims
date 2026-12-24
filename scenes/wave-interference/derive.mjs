// wave-interference: the one physics-carrying shape the scene computes itself, the barrier of the Slits screen.
// Everything else the 3D view shows is read from the model each frame (the lattice values, the intensity samples,
// the sound particles, the water drops) or is a display convention (see shading.mjs).
//
// barrierGeometry turns the model's barrier numbers (scene units: nm for light, cm for water and sound) into view
// units of the 500 x 500 wave area, with the same rules PhET's BarriersNode uses for its rectangles:
//   - the lattice has 111 visible cells across the area (lattice columns 20 .. 131), so the barrier's left edge is
//     at (column - 20) cells and it is CALIBRATION_SCALE cells thick;
//   - one slit is centred on the area, two slits are centred symmetrically about it;
//   - a model length L becomes L / waveAreaWidth * size view units.
export const LATTICE_DAMP = 20;
export const LATTICE_VISIBLE_CELLS = 111;
export const CALIBRATION_SCALE = 1.819672131147541; // WaveInterferenceConstants.CALIBRATION_SCALE: barrier thickness in lattice cells

/**
 * @param {{ type: 'NO_BARRIER'|'ONE_SLIT'|'TWO_SLITS', slitWidth: number, slitSeparation: number, waveAreaWidth: number, latticeX: number, size?: number }} a
 * @returns {{ x: number, width: number, segments: { y0: number, y1: number }[], gap: number, separation: number }}
 *   x/width: left edge and thickness of the barrier (view units from the area's left edge); segments: the solid
 *   pieces from the top of the area down (view units); gap: width of one slit; separation: centre-to-centre distance of the two slits.
 */
export function barrierGeometry( { type, slitWidth, slitSeparation, waveAreaWidth, latticeX, size = 500 } ) {
  const cell = size / LATTICE_VISIBLE_CELLS;
  const x = ( latticeX - LATTICE_DAMP ) * cell;
  const width = CALIBRATION_SCALE * cell;
  if ( type === 'NO_BARRIER' ) { return { x, width, segments: [], gap: 0, separation: 0 }; }
  const k = size / waveAreaWidth;
  const w = slitWidth * k, d = slitSeparation * k, c = size / 2;
  if ( type === 'ONE_SLIT' ) {
    return { x, width, segments: [ { y0: 0, y1: c - w / 2 }, { y0: c + w / 2, y1: size } ], gap: w, separation: 0 };
  }
  if ( type === 'TWO_SLITS' ) {
    const top = c - d / 2 - w / 2, mid0 = c - d / 2 + w / 2, mid1 = c + d / 2 - w / 2, bottom = c + d / 2 + w / 2;
    const segments = [ { y0: 0, y1: Math.max( 0, top ) }, { y0: mid0, y1: Math.max( mid0, mid1 ) }, { y0: bottom, y1: size } ];
    return { x, width, segments, gap: w, separation: d };
  }
  throw new Error( `barrierGeometry: unknown barrier type ${type}` );
}
