// The power supply's voltage readout as a screen-space callout (plain geometry, no three.js). QA round 8b: at 390 px wide in
// 「돌려 보기」 the readout printed on the 3D supply (「전원 장치 3.00 V」) came out about 4 css px tall — the free area of a phone is
// ~190x255 px and cannot frame the bench bigger. On a tall display in 「돌려 보기」, while those digits are under MIN_DIGIT_PX on screen,
// the same text (the supply's own 2D readout, PhET's NumberDisplay of model.voltageProperty: the very string the 3D label prints) goes
// on a plate beside the bench at a readable size, joined to the supply by a thin leader line. Screen css px, y DOWN.

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

/** The on-screen height (css px) the 3D readout digits must reach; below it the callout shows (QA target, as quantum-measurement). */
export const MIN_DIGIT_PX = 12;
/** A tall display (a phone held upright): the kit's own rule (kit3d/truth.mjs isPortrait, height > width x 1.15). */
export const PORTRAIT_RATIO = 1.15;

/**
 * The callout text: the supply readout's text parts (its name and PhET's formatted value, e.g. 「전원 장치」, 「3.00 V」) in order, as
 * the 3D label prints them, on one line. PhET's own strings, never re-formatted here: so the callout always says what the meter says.
 * Bidi marks PhET puts around embedded values are dropped; empty parts are skipped.
 * @param {string[]} parts @returns {string}
 */
export function readoutText( parts ) {
  return parts.map( s => String( s ).replace( /[\u202a-\u202e\u2066-\u2069]/g, '' ).replace( /\s+/g, ' ' ).trim() ).filter( Boolean ).join( ' ' );
}

/**
 * The number in a readout text (the first signed decimal), for checks that compare it with the model or PhET's control readout.
 * Hyphen-minus and the minus sign (U+2212) both count as the sign. Null when there is none.
 * @param {string} text @returns {number|null}
 */
export function readoutNumber( text ) {
  const m = String( text ).replace( /\u2212/g, '-' ).match( /-?\d+(?:\.\d+)?/ );
  return m ? Number( m[ 0 ] ) : null;
}

/**
 * On-screen height (css px) of glyphs `glyphPx` tall in a label canvas `canvasPx` tall drawn on a sprite `worldH` world units tall,
 * seen at `unitsPerPx` world units per css px (perspective: at the sprite's depth).
 * @param {number} glyphPx @param {number} canvasPx @param {number} worldH @param {number} unitsPerPx
 */
export function glyphScreenPx( glyphPx, canvasPx, worldH, unitsPerPx ) {
  if ( !( canvasPx > 0 ) || !( unitsPerPx > 0 ) ) { return 0; }
  return glyphPx / canvasPx * worldH / unitsPerPx;
}

/**
 * Whether the callout shows: 「돌려 보기」, a tall display, the 3D digits under MIN_DIGIT_PX, and a readout to show.
 * @param {{ mode: string, W: number, H: number, digitPx: number, text: string }} s
 */
export function showReadout( s ) {
  if ( s.mode !== 'orbit' ) { return false; }
  if ( !( s.H > s.W * PORTRAIT_RATIO ) ) { return false; }
  if ( !( s.digitPx < MIN_DIGIT_PX ) ) { return false; }
  return s.text !== '';
}

/**
 * The free vertical stretches at x0..x1, top to bottom: the parts of the view's height that no blocked box crossing that x range covers.
 * @param {number} x0 @param {number} x1 @param {Box} view @param {Box[]} blocked
 * @returns {{ y0: number, y1: number }[]}
 */
export function freeSpans( x0, x1, view, blocked ) {
  const cuts = blocked.filter( b => b.x1 > x0 && b.x0 < x1 ).map( b => [ Math.max( view.y0, b.y0 ), Math.min( view.y1, b.y1 ) ] ).filter( ( [ a, c ] ) => c > a ).sort( ( p, q ) => p[ 0 ] - q[ 0 ] );
  const spans = [];
  let top = view.y0;
  for ( const [ a, c ] of cuts ) { if ( a > top ) { spans.push( { y0: top, y1: a } ); } top = Math.max( top, c ); }
  if ( view.y1 > top ) { spans.push( { y0: top, y1: view.y1 } ); }
  return spans;
}

/**
 * Where the plate goes: in the column beside the bench on the anchor's side (the other side when that one has no room), hugging the
 * bench, its centre as near the anchor's height as a free stretch tall enough allows. Clear of every blocked box and of the bench, inside
 * the view. Null when neither side fits (the caller hides the callout; the 3D label stays).
 * @param {{ view: Box, blocked: Box[], bench: Box, anchor: { x: number, y: number }, w: number, h: number, margin?: number, gap?: number }} f
 * @returns {{ x: number, y: number, w: number, h: number, side: 'left'|'right' }|null}
 */
export function placeReadout( f ) {
  const margin = f.margin ?? 4, gap = f.gap ?? 6, { w, h } = f;
  const col = side => {
    const x0 = side === 'left' ? f.view.x0 + margin : f.bench.x1 + gap, x1 = side === 'left' ? f.bench.x0 - gap : f.view.x1 - margin;
    if ( x1 - x0 < w ) { return null; }
    const xa = side === 'left' ? x1 - w : x0; // the plate's left edge, next to the bench
    // of the stretches tall enough for the plate, the one whose nearest plate centre is nearest the anchor's height (short leader)
    let best = null;
    for ( const s of freeSpans( xa, xa + w, f.view, f.blocked ) ) {
      if ( s.y1 - s.y0 - 2 * margin < h ) { continue; }
      const y = Math.min( Math.max( f.anchor.y, s.y0 + margin + h / 2 ), s.y1 - margin - h / 2 );
      if ( !best || Math.abs( y - f.anchor.y ) < Math.abs( best.y - f.anchor.y ) ) { best = { x: xa + w / 2, y, w, h, side }; }
    }
    return best;
  };
  const first = f.anchor.x < ( f.bench.x0 + f.bench.x1 ) / 2 ? 'left' : 'right';
  return col( first ) || col( first === 'left' ? 'right' : 'left' );
}

/**
 * Where the leader ends: the point of the supply's outline (its front face's four corners on screen, in order) nearest the leader's
 * start at the plate's bench-side edge. QA r10: the leader used to end on the supply's printed 3D label (the dot sat on its digits);
 * it now ends at the case's edge. Returns the edge (corner `i` to corner `i + 1`, wrapping) and the share `t` along it (0..1), so the
 * caller can take the same point on the 3D edge; null without a quadrilateral.
 * @param {{ x: number, y: number }} from @param {{ x: number, y: number }[]} quad
 * @returns {{ i: number, t: number, x: number, y: number, d: number }|null}
 */
export function leaderEnd( from, quad ) {
  if ( !quad || quad.length !== 4 ) { return null; }
  let best = null;
  for ( let i = 0; i < 4; i++ ) {
    const a = quad[ i ], b = quad[ ( i + 1 ) % 4 ], ex = b.x - a.x, ey = b.y - a.y, L2 = ex * ex + ey * ey;
    const t = L2 > 0 ? Math.min( 1, Math.max( 0, ( ( from.x - a.x ) * ex + ( from.y - a.y ) * ey ) / L2 ) ) : 0;
    const x = a.x + ex * t, y = a.y + ey * t, d = Math.hypot( from.x - x, from.y - y );
    if ( !best || d < best.d ) { best = { i, t, x, y, d }; }
  }
  return best;
}
