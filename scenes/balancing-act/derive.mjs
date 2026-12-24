// Physics helpers of the balancing-act 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Units: metres and radians of the
// sim's model (y up, x to the right, the pivot above the plank), the same frame as balancing-act 1.3 Plank.js.

/**
 * Pose of the rigid plank turned by `tilt` about the pivot, from the model's unrotated plank rectangle (Plank.unrotatedShape:
 * a 4.5 m x 0.05 m board whose bottom edge hangs 0.10 m below the pivot). Positive tilt turns counter-clockwise (the left end
 * goes down, Plank.tiltAngleProperty). Returns the four corners, the centre of the bottom edge and of the top surface (the
 * points Plank.updatePlank / getPlankSurfaceCenter keep), and the top corner at the right end, all in model metres.
 * @param {{ tilt: number, pivot: { x: number, y: number }, bounds: { minX: number, minY: number, maxX: number, maxY: number } }} p
 * @returns {{ corners: { x: number, y: number }[], bottomCenter: { x: number, y: number }, surfaceCenter: { x: number, y: number }, rightTop: { x: number, y: number }, leftTop: { x: number, y: number } }}
 */
export function plankPose( { tilt, pivot, bounds } ) {
  const c = Math.cos( tilt ), s = Math.sin( tilt );
  const turn = ( x, y ) => { const dx = x - pivot.x, dy = y - pivot.y; return { x: pivot.x + c * dx - s * dy, y: pivot.y + s * dx + c * dy }; };
  const midX = ( bounds.minX + bounds.maxX ) / 2;
  const corners = [ turn( bounds.minX, bounds.minY ), turn( bounds.maxX, bounds.minY ), turn( bounds.maxX, bounds.maxY ), turn( bounds.minX, bounds.maxY ) ];
  return {
    corners,
    bottomCenter: turn( midX, bounds.minY ),
    surfaceCenter: turn( midX, bounds.maxY ),
    rightTop: corners[ 2 ],
    leftTop: corners[ 3 ]
  };
}
