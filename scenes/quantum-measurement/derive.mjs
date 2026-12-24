// Physics helpers of the quantum-measurement 3D scene (pure functions, no DOM, no model access). Hashed into the
// physics content hash (drawer/hash.mjs). Conventions are PhET's (BlochSphereNode, StateDirection.anglesToVector):
// polar angle theta from +Z, azimuth phi from +X towards +Y, unit vector (sin t cos p, sin t sin p, cos t); the sphere
// is drawn with +Z up, +Y to the right and +X toward the viewer after a yaw of 20 degrees and a pitch of 10 degrees.

/** Offsets of PhET's Bloch-sphere picture (BlochSphereNode: xAxisOffsetAngle 20 deg, equatorInclinationAngle 10 deg). */
export const VIEW = Object.freeze( { yaw: 20 * Math.PI / 180, pitch: 10 * Math.PI / 180 } );

/**
 * Bloch vector of the pure state cos(t/2)|up_z> + e^(i p) sin(t/2)|down_z>.
 * @param {number} polar - radians from +Z @param {number} azimuth - radians from +X towards +Y
 * @returns {{ x: number, y: number, z: number }}
 */
export function blochVector( polar, azimuth ) {
  return { x: Math.sin( polar ) * Math.cos( azimuth ), y: Math.sin( polar ) * Math.sin( azimuth ), z: Math.cos( polar ) };
}

/**
 * Where a model-space direction (x, y, z of the Bloch sphere) points in the view of PhET's Bloch-sphere picture, as an
 * exact rotation: `right` and `up` are the screen axes, `toward` points at the viewer (orthographic).
 * Rows of the rotation: right = (sin a, cos a, 0); up = (-sin b cos a, sin b sin a, cos b); toward = (cos b cos a, -cos b sin a, sin b).
 * @param {{ x: number, y: number, z: number }} v
 * @returns {{ right: number, up: number, toward: number }}
 */
export function blochToView( v ) {
  const a = VIEW.yaw, b = VIEW.pitch;
  return {
    right: v.x * Math.sin( a ) + v.y * Math.cos( a ),
    up: -v.x * Math.sin( b ) * Math.cos( a ) + v.y * Math.sin( b ) * Math.sin( a ) + v.z * Math.cos( b ),
    toward: v.x * Math.cos( b ) * Math.cos( a ) - v.y * Math.cos( b ) * Math.sin( a ) + v.z * Math.sin( b )
  };
}


/**
 * The cross-fade of a quantum coin's two faces: the weight of each face is its Born probability (QuantumCoinNode shows the up
 * face with opacity P(up)). Returned weights sum to 1.
 * @param {number} probabilityUp - the model's upProbability (|alpha|^2) @returns {{ up: number, down: number }}
 */
export function coinBlend( probabilityUp ) {
  const p = Math.min( 1, Math.max( 0, probabilityUp ) );
  return { up: p, down: 1 - p };
}
