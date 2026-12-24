// Depth-lane placement of the bending-light scene (pure math, no three.js, no DOM).
//
// A 2D node has a global matrix G (scenery: x right, y down, CSS px). The kit's fixed camera is a pinhole at (0, 0, D) looking
// down -z with D = H / (2 tan(fov / 2)), the world origin at the display centre, x right, y UP. An object built in the node's
// local layout pixels (x right, y down, z toward the viewer) whose 2D-art plane (local z = 0) is moved to world depth zw would
// slide off the art (perspective). Scaling its x and y about the display centre by k = (D - zw) / D cancels that exactly, so the
// art plane projects onto the node at ANY depth, and the object keeps its own depth (its z extent is scaled by k * s, s = the
// node's layout -> px scale).

/**
 * Row-major 4x4 of an object in a node's local pixels placed with its art plane at layout depth `z` (world depth s * z).
 * @param {{ m00: number, m01: number, m02: number, m10: number, m11: number, m12: number }} G - node-local -> global (display px)
 * @param {number} W @param {number} H - display size in CSS px
 * @param {number} fovDeg - vertical field of view of the fixed camera
 * @param {number} z - lane depth in layout px
 * @returns {number[]} 16 numbers, row-major
 */
export function laneElements( G, W, H, fovDeg, z ) {
  const D = H / ( 2 * Math.tan( fovDeg * Math.PI / 360 ) );
  const s = Math.hypot( G.m00, G.m10 ) || 1, zw = z * s, k = ( D - zw ) / D;
  return [
    k * G.m00, k * G.m01, 0, k * ( G.m02 - W / 2 ),
    -k * G.m10, -k * G.m11, 0, -k * ( G.m12 - H / 2 ),
    0, 0, k * s, zw,
    0, 0, 0, 1
  ];
}
