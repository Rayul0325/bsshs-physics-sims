// Plain geometry helpers of the geometric-optics scene (no three.js, no browser): reading the lens/mirror outline PhET draws and the
// constants of the framed pictures. Everything here is geometry of PhET's own picture, not physics (physics is in derive.mjs).

/**
 * Points of a closed kite outline: every segment sampled (a Line gives its end point, a Quadratic `steps` points).
 * @param {{ start: {x:number,y:number}, end: {x:number,y:number}, control?: {x:number,y:number}|null }[]} segments
 * @param {number} [steps]
 * @returns {{ x: number, y: number }[]}
 */
export function sampleSegments( segments, steps = 24 ) {
  const out = [];
  for ( const s of segments ) {
    if ( !out.length ) { out.push( { x: s.start.x, y: s.start.y } ); }
    if ( s.control ) {
      for ( let k = 1; k <= steps; k++ ) {
        const t = k / steps, u = 1 - t;
        out.push( { x: u * u * s.start.x + 2 * u * t * s.control.x + t * t * s.end.x, y: u * u * s.start.y + 2 * u * t * s.control.y + t * t * s.end.y } );
      }
    }
    else { out.push( { x: s.end.x, y: s.end.y } ); }
  }
  return out;
}

/**
 * The upper half (screen y up, radius r >= 0 from the optical axis) of a closed outline that is mirror-symmetric about the axis y = 0
 * (outline y runs down). Returned from the point where the outline crosses the axis on its front (left) side, over the rim, to the
 * crossing on its back (right) side: a lathe profile { r, x }. The two crossings are found, the chain between them that lies above the axis is kept.
 * @param {{ x: number, y: number }[]} pts closed polyline (first point not repeated at the end)
 * @returns {{ r: number, x: number }[]}
 */
export function upperProfile( pts ) {
  const n = pts.length;
  // crossings of y = 0: [ edge index, x ]
  const cross = [];
  for ( let i = 0; i < n; i++ ) {
    const a = pts[ i ], b = pts[ ( i + 1 ) % n ];
    if ( ( a.y < 0 && b.y >= 0 ) || ( a.y >= 0 && b.y < 0 ) ) { cross.push( { i, x: a.x + ( b.x - a.x ) * ( 0 - a.y ) / ( b.y - a.y ) } ); }
  }
  if ( cross.length !== 2 ) { throw new Error( `outline crosses the axis ${cross.length} times (expected 2)` ); }
  // chain from crossing A forward to crossing B; keep the chain whose points are above the axis (y < 0 in node coordinates)
  const chain = ( from, to ) => {
    const out = [ { x: from.x, y: 0 } ];
    for ( let k = from.i + 1; ; k++ ) { const p = pts[ k % n ]; out.push( p ); if ( k % n === to.i ) { break; } }
    out.push( { x: to.x, y: 0 } );
    return out;
  };
  let c = chain( cross[ 0 ], cross[ 1 ] );
  if ( c.slice( 1, -1 ).some( p => p.y > 1e-9 ) ) { c = chain( cross[ 1 ], cross[ 0 ] ); }
  if ( c[ 0 ].x > c[ c.length - 1 ].x ) { c.reverse(); }
  return c.map( p => ( { r: -p.y, x: p.x } ) );
}

/** Resamples a lathe profile to at most `max` points keeping corners (long straight runs are cut into pieces). @param {{r:number,x:number}[]} prof */
export function thinProfile( prof, max = 90 ) {
  if ( prof.length <= max ) { return prof; }
  const out = [ prof[ 0 ] ];
  const step = ( prof.length - 1 ) / ( max - 1 );
  for ( let k = 1; k < max - 1; k++ ) { out.push( prof[ Math.round( k * step ) ] ); }
  out.push( prof[ prof.length - 1 ] );
  return out;
}

/** Axial extent { front, back } of a profile at its rim (the largest r): where the glass or dish is cut. @param {{r:number,x:number}[]} prof */
export function rimExtent( prof ) {
  const rmax = Math.max( ...prof.map( p => p.r ) );
  const xs = prof.filter( p => p.r >= rmax - 1e-6 ).map( p => p.x );
  return { r: rmax, front: Math.min( ...xs ), back: Math.max( ...xs ) };
}

// ---- the framed pictures (PhET `FramedObject`: 137 x 418 px PNG, 0.25 cm per px, point of interest 68.5 px from the left and 100 px from the top) ----
export const PX_PER_CM = 2; // PhET model-to-view scale at zoom 1
export const PICTURE = Object.freeze( { w: 137 * 0.25 * PX_PER_CM, h: 418 * 0.25 * PX_PER_CM, tipFromTop: 100 * 0.25 * PX_PER_CM } );
/** Vertical offset (view px, y up) from the point of interest to the picture's centre: the picture hangs below its pencil tip. */
export const PICTURE_CENTER_BELOW_TIP = PICTURE.h / 2 - PICTURE.tipFromTop; // 54.5

/**
 * PhET's pencil inside that 137 x 418 PNG, in PNG pixels (rows from the top, half width about the point of interest): graphite tip from
 * `tip` to `graphite` (half width there `graphiteHalf`), sharpened wood to `cone` (full `halfWidth` from there), bare wood to `wood`,
 * painted body to `body`, metal ferrule to `ferrule`, eraser to `end`. Measured from the PNG's own pixels in the built sim (rows where the
 * centre column changes colour; half width from the widest non-background run), so the 3D pencil has PhET's proportions, not its own.
 */
export const PENCIL = Object.freeze( { tip: 100, graphite: 129, cone: 150, wood: 157, body: 293, ferrule: 308, end: 327, halfWidth: 13, graphiteHalf: 7.5 } );

/** Width of a plate turned by `phi` (radians between its normal and the optical axis) that shows `projected` px from the front. @param {number} projected @param {number} phi */
export const plateWidth = ( projected, phi ) => projected / Math.sin( phi );

// ---- the rail's number tabs (same rule as geometric-optics-basics/geom.mjs since its round 3, copied so each scene stays self-contained):
// a number is hidden only where a ray or something standing in front touches its printed digits INCLUDING the minus sign, and a crossed
// number moves below the ticks when that place is clear --------------------------------------------------------------------------------

/**
 * The rail's numbers: every `everyCm` cm from -spanCm to spanCm, at x = cm · pxPerCm (PhET's 2 view px per cm), each with its printed
 * label; negative labels carry the true minus sign U+2212 (a hyphen reads as a dash on the rail).
 * @param {number} spanCm @param {number} [everyCm] @param {number} [pxPerCm]
 * @returns {{ cm: number, x: number, label: string }[]}
 */
export function railNumbers( spanCm, everyCm = 50, pxPerCm = PX_PER_CM ) {
  if ( !( spanCm > 0 ) || !( everyCm > 0 ) ) { return []; }
  const out = [];
  const n = Math.floor( spanCm / everyCm + 1e-9 );
  for ( let k = -n; k <= n; k++ ) { const cm = k * everyCm; out.push( { cm, x: cm * pxPerCm, label: cm < 0 ? `\u2212${-cm}` : String( cm ) } ); }
  return out;
}

/**
 * The ink box of one cell of a painted label atlas: the smallest pixel rectangle (inclusive, y down) holding every pixel whose colour
 * differs from the cell's background by more than `tol` in any channel (antialiased glyph edges count as ink). Null for an empty cell.
 * Used for the rail's number tabs: only a ray that crosses the printed number hides the tab, not one that crosses its blank plate.
 * @param {ArrayLike<number>} rgba - getImageData(...).data of the cell
 * @param {number} w @param {number} h - cell size in pixels
 * @param {[number, number, number]} bg - background colour, 0..255
 * @param {number} [tol] - per-channel difference that counts as ink
 * @returns {{ x0: number, x1: number, y0: number, y1: number }|null}
 */
export function inkBox( rgba, w, h, bg, tol = 8 ) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for ( let y = 0; y < h; y++ ) {
    for ( let x = 0; x < w; x++ ) {
      const i = 4 * ( y * w + x );
      if ( Math.abs( rgba[ i ] - bg[ 0 ] ) > tol || Math.abs( rgba[ i + 1 ] - bg[ 1 ] ) > tol || Math.abs( rgba[ i + 2 ] - bg[ 2 ] ) > tol ) {
        if ( x < x0 ) { x0 = x; } if ( x > x1 ) { x1 = x; } if ( y < y0 ) { y0 = y; } if ( y > y1 ) { y1 = y; }
      }
    }
  }
  return x0 === Infinity ? null : { x0, x1, y0, y1 };
}

/**
 * A cell's ink box (pixels, y down, inclusive) as a rectangle on its tab plane: the plane is `planeW` x `planeH` units with its
 * origin at the bottom centre and y up, and shows the whole `cellW` x `cellH` cell. Pixel x covers [x, x + 1), so the rectangle runs
 * from the first ink pixel's left edge to the last one's right edge (and likewise in y). Null stays null.
 * @param {{ x0: number, x1: number, y0: number, y1: number }|null} box
 * @param {number} cellW @param {number} cellH @param {number} planeW @param {number} planeH
 * @returns {{ x0: number, x1: number, y0: number, y1: number }|null}
 */
export function inkOnPlane( box, cellW, cellH, planeW, planeH ) {
  if ( !box ) { return null; }
  const sx = planeW / cellW, sy = planeH / cellH;
  return { x0: ( box.x0 - cellW / 2 ) * sx, x1: ( box.x1 + 1 - cellW / 2 ) * sx, y0: planeH - ( box.y1 + 1 ) * sy, y1: planeH - box.y0 * sy };
}

/**
 * Does the segment a-b cross the axis-aligned rectangle [x0, x1] x [y0, y1] (edges inclusive)? Liang–Barsky clipping; a segment that
 * only touches the rectangle's edge counts as crossing. Used for the rail's number tabs: a tab a ray crosses is taken away, not shown cut.
 * @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @param {number} x0 @param {number} x1 @param {number} y0 @param {number} y1
 * @returns {boolean}
 */
export function segmentCrossesRect( ax, ay, bx, by, x0, x1, y0, y1 ) {
  if ( ![ ax, ay, bx, by, x0, x1, y0, y1 ].every( Number.isFinite ) ) { return false; }
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  for ( const [ p, q ] of [ [ -dx, ax - x0 ], [ dx, x1 - ax ], [ -dy, ay - y0 ], [ dy, y1 - ay ] ] ) {
    if ( p === 0 ) { if ( q < 0 ) { return false; } continue; } // parallel to this edge pair: outside it, or stays inside
    const t = q / p;
    if ( p < 0 ) { if ( t > t1 ) { return false; } if ( t > t0 ) { t0 = t; } }
    else { if ( t < t0 ) { return false; } if ( t < t1 ) { t1 = t; } }
  }
  return t0 <= t1;
}

/**
 * Where a rail number tab goes this frame: on its usual place above the axis (`'up'`, bottom edge at `upY`), else on the other side
 * of the axis below the ticks (`'down'`, top edge at `downTop`), else nowhere (null). A place is clear when no cover rectangle
 * (something standing in front: its whole plate counts, `[x0, x1, y0, y1]`, y up) overlaps the tab's plate and no ray segment
 * (`[ax, ay, bx, by]`) comes within `pad` (the drawn ray's radius) of the printed number (`ink`, tab plane units at scale 1, origin at the
 * plate's bottom centre). A ray across the blank part of a plate leaves the number readable, so it does not count.
 * @param {{ x: number, ls: number, ink: { x0: number, x1: number, y0: number, y1: number }, w: number, h: number, upY: number,
 *           downTop: number, pad: number, covers: number[][], segs: number[][] }} o
 * @returns {'up'|'down'|null}
 */
export function placeTab( { x, ls, ink, w, h, upY, downTop, pad, covers, segs } ) {
  const clear = bottom => {
    const x0 = x - w * ls / 2, x1 = x + w * ls / 2, y0 = bottom, y1 = bottom + h * ls;
    if ( covers.some( ( [ a, b, c, d ] ) => x1 > a && x0 < b && y1 > c && y0 < d ) ) { return false; }
    const gx0 = x + ink.x0 * ls - pad, gx1 = x + ink.x1 * ls + pad, gy0 = bottom + ink.y0 * ls - pad, gy1 = bottom + ink.y1 * ls + pad;
    return !segs.some( ( [ ax, ay, bx, by ] ) => segmentCrossesRect( ax, ay, bx, by, gx0, gx1, gy0, gy1 ) );
  };
  if ( clear( upY ) ) { return 'up'; }
  if ( clear( downTop - h * ls ) ) { return 'down'; }
  return null;
}

/** Sideways steps (plate widths) a crossed hundreds number may take on a small display: 4.5 and 9 px for its 30 px plate; the tick stays under the printed number (ink half-width 0.375). */
export const TAB_SHIFTS = Object.freeze( [ 0.15, -0.15, 0.3, -0.3 ] );

/**
 * Where every rail number goes this frame. Large display: each number at its tick (placeTab). Small display (`sparse`): only the
 * every-100 numbers; when 2 or fewer of them would read inside the display (`view`, x range), a crossed one may step sideways
 * (TAB_SHIFTS), and when that still leaves fewer than `minShown`, the every-50 set is used if its plates fit side by side and reads
 * more numbers. A number is never shown where placeTab finds it crossed or stood in front of, nor (`clip`, the 「고정」 view whose
 * edges are `view`) where its plate runs past the display's edge: a 「−250」 cut by the left edge would read 「250」.
 * @param {{ tabs: { x: number, cm: number, ink: { x0: number, x1: number, y0: number, y1: number } }[], ls: number, w: number, h: number,
 *           upY: number, downTop: number, pad: number, covers: number[][], segs: number[][], sparse: boolean, view: [number, number],
 *           clip?: boolean, minShown?: number, shifts?: readonly number[] }} o tabs sorted by x
 * @returns {{ at: 'up'|'down'|null, shift: number }[]} one per tab; the plate's centre sits shift·w·ls right of its tick
 */
export function railPlan( o ) {
  const { tabs, ls, w, sparse, view, clip = false, minShown = 3, shifts = TAB_SHIFTS } = o;
  const base = { ls, w, h: o.h, upY: o.upY, downTop: o.downTop, pad: o.pad, covers: o.covers, segs: o.segs };
  const none = { at: null, shift: 0 };
  const place = ( t, steps ) => {
    for ( const s of [ 0, ...steps ] ) {
      const x = t.x + s * w * ls;
      if ( clip && ( x - w * ls / 2 < view[ 0 ] || x + w * ls / 2 > view[ 1 ] ) ) { continue; }
      const at = placeTab( { ...base, x, ink: t.ink } );
      if ( at ) { return { at, shift: s }; }
    }
    return none;
  };
  const shown = plan => plan.filter( ( p, i ) => { const x = tabs[ i ].x + p.shift * w * ls; return p.at && x >= view[ 0 ] && x <= view[ 1 ]; } ).length;
  if ( !sparse ) { return tabs.map( t => place( t, [] ) ); }
  const hundred = t => t.cm % 100 === 0;
  const plain = tabs.map( t => ( hundred( t ) ? place( t, [] ) : none ) );
  if ( shown( plain ) >= minShown ) { return plain; }
  const stepped = tabs.map( t => ( hundred( t ) ? place( t, shifts ) : none ) );
  if ( shown( stepped ) >= minShown ) { return stepped; }
  let pitch = Infinity;
  for ( let i = 1; i < tabs.length; i++ ) { pitch = Math.min( pitch, tabs[ i ].x - tabs[ i - 1 ].x ); }
  if ( w * ls * 1.1 > pitch ) { return stepped; } // the every-50 plates would touch
  // the every-50 set: a crossed hundreds number may still step sideways when its step cannot reach a neighbour's plate (the
  // neighbours are every-50 numbers, which never step)
  const roomy = w * ls * ( 1.1 + Math.max( 0, ...shifts.map( Math.abs ) ) ) <= pitch;
  const all = tabs.map( t => place( t, roomy && hundred( t ) ? shifts : [] ) );
  return shown( all ) > shown( stepped ) ? all : stepped;
}
