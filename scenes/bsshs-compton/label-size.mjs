// 「돌려 보기」 labels keep a readable size. A label is a sprite in the stage's units; on a phone the stage is scaled down by the
// layout (about 0.4 at 390 px wide) and the portrait camera stands back, so the authored size came out 4-5 px tall (QA round 4).
// Each frame the scene asks how many CSS px one world unit covers at the label (camera, depth, canvas height) and grows the sprite
// just enough that the type's em is at least MIN_EM_PX; where the label is already large enough nothing changes. Pure maths (tested).

/** Smallest on-screen em of a label's type (CSS px). Hangul glyphs fill about 0.85-0.9 em, so this keeps them >= 10 px tall. */
export const MIN_EM_PX = 12;

/**
 * World units per CSS px at a point `depth` world units in front of the camera.
 * @param {{ isPerspectiveCamera?: boolean, isOrthographicCamera?: boolean, fov?: number, top?: number, bottom?: number, zoom?: number }} cam
 * @param {number} depth - distance along the view direction (perspective only)
 * @param {number} heightPx - canvas height in CSS px
 * @returns {number}
 */
export function unitsPerPx( cam, depth, heightPx ) {
  if ( !( heightPx > 0 ) ) { return 0; }
  if ( cam.isOrthographicCamera ) { return ( cam.top - cam.bottom ) / ( cam.zoom || 1 ) / heightPx; }
  return 2 * Math.max( 0, depth ) * Math.tan( ( cam.fov || 0 ) * Math.PI / 360 ) / heightPx;
}

/**
 * Factor (>= 1) by which to grow a label whose em is `emWorld` world units so that it covers at least `minPx` CSS px.
 * @param {number} emWorld - the type's em in world units at the label's authored size (parent scale included)
 * @param {number} upp - world units per CSS px at the label (unitsPerPx)
 * @param {number} [minPx]
 * @returns {number}
 */
export function labelGrow( emWorld, upp, minPx = MIN_EM_PX ) {
  if ( !( emWorld > 0 ) || !( upp > 0 ) || !Number.isFinite( upp ) ) { return 1; }
  return Math.max( 1, minPx * upp / emWorld );
}

/**
 * Where to centre a screen-aligned label plate so that it sits just beyond an arrow's tip and never covers the arrow (QA round 5:
 * the grown 「반동 전자」 plate, centred a fixed distance beyond the tip, grew back over the head). Screen px, any y direction.
 * The plate's near edge along the arrow's screen direction lies `gap` px beyond the tip: every point of the plate has a projection
 * on `dir` at least `tip·dir + gap`, while the whole arrow (tail to tip) projects at most `tip·dir`.
 * @param {{x:number,y:number}} tip - the arrow tip on screen
 * @param {{x:number,y:number}} dir - the arrow's screen direction (tail -> tip, any length; a zero vector falls back to +x)
 * @param {number} halfW - the plate's half width (px)
 * @param {number} halfH - the plate's half height (px)
 * @param {number} [gap] - px between the tip and the plate's near edge
 * @returns {{x:number,y:number}}
 */
export function beyondTip( tip, dir, halfW, halfH, gap = 4 ) {
  const n = Math.hypot( dir.x, dir.y );
  const ux = n > 1e-9 ? dir.x / n : 1, uy = n > 1e-9 ? dir.y / n : 0;
  const reach = gap + Math.abs( ux ) * Math.max( 0, halfW ) + Math.abs( uy ) * Math.max( 0, halfH );
  return { x: tip.x + ux * reach, y: tip.y + uy * reach };
}
