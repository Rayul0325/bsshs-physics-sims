// V15 hitbox: does the place where a press GRABS a draggable scene object match the place where the object is SEEN?
// In 「고정」 the press goes to the sim's own hidden 2D node (the 3D canvas sits behind the transparent display), in
// 「돌려 보기」 it goes through the kit's raycast (`__bsshsKit.decide`). The picture is the id buffer of the kit
// (`__bsshsKit.pickMap`: the nearest visible solid mesh per cell). In 「고정」 the sim's pick shape is the object's own shape and does
// not know what is drawn in front of it (a coil wire over the magnet still lets the press through, as in 2D), so there the picture
// is the object's SILHOUETTE (`pickMap( step, [ id ] )`); in 「돌려 보기」 the raycast is occlusion-aware, so the picture is what is seen.
// The two are compared cell by cell on a grid over
// the canvas, with a small tolerance band so that the pixel-wide edge of a silhouette is not a mismatch.
//
// Pure helpers (`dilate`, `compareMasks`, `summarise`) are unit tested; `probeHitboxes` runs inside the page.

/** Default thresholds; a scene's `operations` row `{ op: "hitbox", tol, maxShare, step }` and tokens `sim.check.hitbox` override them. */
export const HITBOX_DEFAULTS = Object.freeze( { step: 6, tolPx: 4, maxShare: 0.04, minCells: 6 } );

/**
 * Chebyshev dilation of a boolean grid by `r` cells.
 * @param {Uint8Array} m @param {number} cols @param {number} rows @param {number} r
 */
export function dilate( m, cols, rows, r ) {
  if ( r <= 0 ) { return m; }
  const horiz = new Uint8Array( m.length ), out = new Uint8Array( m.length );
  for ( let j = 0; j < rows; j++ ) {
    for ( let i = 0; i < cols; i++ ) {
      if ( !m[ j * cols + i ] ) { continue; }
      for ( let k = Math.max( 0, i - r ); k <= Math.min( cols - 1, i + r ); k++ ) { horiz[ j * cols + k ] = 1; }
    }
  }
  for ( let i = 0; i < cols; i++ ) {
    for ( let j = 0; j < rows; j++ ) {
      if ( !horiz[ j * cols + i ] ) { continue; }
      for ( let k = Math.max( 0, j - r ); k <= Math.min( rows - 1, j + r ); k++ ) { out[ k * cols + i ] = 1; }
    }
  }
  return out;
}

/**
 * @param {{ seen: Uint8Array, grab: Uint8Array, grabTouch?: Uint8Array, cols: number, rows: number, cell: number, tolPx: number, grabMarginPx?: number }} a
 *   seen: the object is seen here (and no control art covers it); grab: a mouse press here grabs it; grabTouch: same for touch;
 *   seenTouch (optional, default seen): the seen cells that count for touch (a cell where another object's node takes a TOUCH press).
 * @returns {{ seenCells: number, grabCells: number, missing: number, extra: number, touchMissing: number, share: number, missingPx: number, extraPx: number }}
 *   missing = seen but not grabbable (farther than tolPx from any grab cell); extra = grabbable but not seen (farther than tolPx from
 *   any seen cell); share = (missing + extra) / cells of seen-or-grab. Touch is forgiving by design: only seen-but-not-touchable counts.
 */
export function compareMasks( { seen, grab, grabTouch, seenTouch, seenRaw, cols, rows, cell, tolPx, grabMarginPx = 0 } ) {
  const r = tolPx > 0 ? Math.max( 1, Math.round( tolPx / cell ) ) : 0; // sampled on a grid: the tolerance is never finer than one cell
  // grabMarginPx: PhET's INTENTIONAL grab margin of this object (truth objects[].grabMargin: a celestial body is grabbed on a circle 10-15 px
  // larger than it is drawn): a grab cell that far beyond the seen object is not "extra". Missing (seen but not grabbable) is unchanged.
  const rm = grabMarginPx > 0 ? Math.ceil( grabMarginPx / cell ) : 0;
  const nearGrab = dilate( grab, cols, rows, r );
  // the margin is measured from the RAW silhouette (`seenRaw`: the object as drawn, before the cells under 2D controls and paint were
  // zeroed): PhET's margin lies around the body wherever a velocity ring or a label happens to cover it, and a body covered everywhere
  // (or smaller than a cell) must not turn its whole margin into "extra". The tolerance band itself still comes from the covered `seen`,
  // so an object without a declared margin is judged as before.
  let nearSeen = dilate( seen, cols, rows, r + rm );
  if ( rm > 0 && seenRaw ) { const raw = dilate( seenRaw, cols, rows, r + rm ); nearSeen = nearSeen.map( ( v, k ) => v | raw[ k ] ); }
  const nearTouch = grabTouch ? dilate( grabTouch, cols, rows, r ) : null;
  let seenCells = 0, grabCells = 0, missing = 0, extra = 0, touchMissing = 0, union = 0;
  for ( let k = 0; k < seen.length; k++ ) {
    if ( seen[ k ] ) { seenCells++; if ( !nearGrab[ k ] ) { missing++; } }
    if ( nearTouch && ( seenTouch || seen )[ k ] && !nearTouch[ k ] ) { touchMissing++; }
    if ( grab[ k ] ) { grabCells++; if ( !nearSeen[ k ] ) { extra++; } }
    if ( seen[ k ] || grab[ k ] ) { union++; }
  }
  return { seenCells, grabCells, missing, extra, touchMissing, share: union ? ( missing + extra ) / union : 0, missingPx: missing * cell * cell, extraPx: extra * cell * cell };
}

/**
 * Pass/fail of one comparison against the thresholds.
 * @param {ReturnType<typeof compareMasks>} c @param {{ maxShare: number, minCells: number }} t
 */
export function verdict( c, t ) {
  if ( c.seenCells < t.minCells && c.grabCells < t.minCells ) { return { ok: true, skipped: true, why: 'object neither seen nor grabbable here' }; }
  if ( c.seenCells < t.minCells || c.grabCells < t.minCells ) { return { ok: c.missing + c.extra === 0 || c.share <= t.maxShare, why: `seen ${c.seenCells} cells, grabbable ${c.grabCells} cells` }; }
  const ok = c.share <= t.maxShare && c.touchMissing <= Math.max( 0, Math.round( t.maxShare * c.seenCells ) );
  return { ok, why: `share ${( c.share * 100 ).toFixed( 1 )}% (missing ${c.missing}, extra ${c.extra}, touch-missing ${c.touchMissing} of ${c.seenCells} seen cells)` };
}

/**
 * Runs in the page. For every object the cells where it is seen, where a mouse press grabs it, where a touch press grabs it.
 * `paths` lists the hidden 2D nodes the object is drawn from (a coil: back and front); a press on any of them grabs it, so the
 * grab mask of the object is the union of theirs. `path` is the one-node spelling. A pool instance comes as `{ id, pool: { list,
 * parent, match? }, index }`: its node is the child of `parent` that holds model list element `index` (found here, by element, not
 * through the kit's own pairing).
 * @param {{ index: number, step: number, objects: { id: string, path?: number[], paths?: number[][], pool?: { list: string, parent: number[], match?: string }, index?: number }[], mode: 'fixed'|'orbit' }} arg
 */
export function probeHitboxes( arg ) {
  const kit = window.__bsshsKit;
  const sim = window.phet.joist.sim;
  const list = sim.simScreens || sim.screens.filter( s => s !== sim.homeScreen );
  const view = list[ arg.index ].view || list[ arg.index ]._view;
  const model = list[ arg.index ].model || list[ arg.index ]._model;
  const walk = path => { let n = view; for ( const i of path ) { n = n && n.children[ i ]; } return n; };
  const field = ( o, p ) => { let v = o; for ( const s of p.replace( /\[(\d+)\]/g, '.$1' ).split( '.' ) ) { v = v === null || v === undefined ? undefined : v[ s ]; } return v; };
  const poolNode = o => {
    const v = field( model, o.pool.list );
    const el = ( Array.isArray( v ) ? v : v && Array.isArray( v._array ) ? v._array : [] )[ o.index ];
    const parent = walk( o.pool.parent );
    const holds = c => ( o.pool.match ? field( c, o.pool.match ) === el : Object.keys( c ).some( k => { const d = Object.getOwnPropertyDescriptor( c, k ); return !!d && 'value' in d && d.value === el; } ) );
    return el && parent ? parent.children.find( holds ) || null : null;
  };
  const display = sim.display, rect = display.domElement.getBoundingClientRect(), V2 = display.rootNode.translation.constructor;
  const map = kit.pickMap( arg.step );
  if ( !map ) { return null; }
  const sil = arg.mode === 'fixed' ? Object.fromEntries( arg.objects.map( o => [ o.id, kit.pickMap( arg.step, [ o.id ] ) ] ) ) : null;
  const n = map.cols * map.rows;
  const nodeLists = arg.objects.map( o => ( o.pool ? [ poolNode( o ) ].filter( Boolean ) : ( o.paths || [ o.path ] ).map( walk ) ) );
  const nodes = nodeLists.flat();
  // a 2D node the kit keeps hidden (opacity 0 under a grabbable object, a layer it hides) is not drawn: it covers nothing. The point is
  // hit-tested again with such a node switched off, so a drawn control that lies below an invisible node is still found.
  const offHidden = [];
  // scenery's hit test: Node.hitTest in newer scenery, the node's picker in the 2016 generation (charges-and-fields: trailUnderPoint)
  const hitTest = ( p, mouse, touch ) => ( display.rootNode.hitTest ? display.rootNode.hitTest( p, mouse, touch ) : display.rootNode._picker.hitTest( p, mouse, touch ) );
  const drawnAt = ( gp, touch = false ) => {
    for ( let t = 0; t < 8; t++ ) {
      const tr = touch ? hitTest( gp, false, true ) : hitTest( gp, true, false );
      if ( !tr ) { return false; }
      const h = tr.nodes.find( nd => kit.isHidden( nd ) );
      if ( !h ) {
        // a target that paints nothing and takes no input covers nothing: joist's root Rectangle of some generations (full width, no fill,
        // no stroke, fill-pickable; gravity-force-lab) and a full-screen scenery.Plane (masses-and-springs) catch every point otherwise
        const tg = tr.lastNode ? tr.lastNode() : tr.nodes[ tr.nodes.length - 1 ];
        const Plane = window.phet.scenery && window.phet.scenery.Plane;
        const paints = !!( tg.fill || tg.stroke || tg._image || 'stringProperty' in tg || '_string' in tg || ( typeof tg._text === 'string' && '_font' in tg ) );
        const listened = tr.nodes.some( nd => ( nd._inputListeners || [] ).length > 0 );
        if ( ( Plane && tg instanceof Plane && !listened ) || ( !paints && !listened ) ) { return false; }
        return true;
      }
      offHidden.push( [ h, h.pickable ] ); h.pickable = false;
    }
    return false;
  };
  const out = { cols: map.cols, rows: map.rows, cw: map.cw, ch: map.ch, objects: {} };
  // covered = some other pickable node of the sim (a control, the navigation bar) lies under the point: it is drawn over the canvas, so the
  // object is not seen there and a press must go to that node. Found by hit-testing with the grabbable nodes themselves switched off.
  // Only what is DRAWN counts (`drawn`): a hidden PhET node under the object is pickable but invisible, so it never covers.
  const covered = new Uint8Array( n );
  // coveredTouch: the same with a TOUCH hit test: another sim node's own touch area takes a finger there (PointingHandNode's +10 px
  // margin around the lid grip), so a finger never reaches the object in 2D either: such a cell does not count as touch-missing
  const coveredTouch = new Uint8Array( n );
  { const was = nodes.map( nd => nd.pickable ); nodes.forEach( nd => { nd.pickable = false; } );
    for ( let j = 0; j < map.rows; j++ ) { for ( let i = 0; i < map.cols; i++ ) { const gp = new V2( map.left + ( i + 0.5 ) * map.cw - rect.left, map.top + ( j + 0.5 ) * map.ch - rect.top ); if ( drawnAt( gp ) ) { covered[ j * map.cols + i ] = 1; } } }
    for ( const [ nd, p ] of offHidden.reverse() ) { nd.pickable = p; }
    offHidden.length = 0;
    if ( arg.mode === 'fixed' ) {
      for ( let j = 0; j < map.rows; j++ ) { for ( let i = 0; i < map.cols; i++ ) { const gp = new V2( map.left + ( i + 0.5 ) * map.cw - rect.left, map.top + ( j + 0.5 ) * map.ch - rect.top ); if ( drawnAt( gp, true ) ) { coveredTouch[ j * map.cols + i ] = 1; } } }
      for ( const [ nd, p ] of offHidden.reverse() ) { nd.pickable = p; }
    }
    nodes.forEach( ( nd, q ) => { nd.pickable = was[ q ]; } ); }
  // paint: opaque filled 2D art that is shown (opacity 1 down the chain, so nothing the kit hides) is drawn over the canvas even when it
  // takes no press (a PhET panel background is pickable:false, so the hit tests above never meet it): the object is not seen there, and a
  // press there goes through to whatever lies below in 2D as well, so such a cell is left out of the comparison (seen, grab and touch).
  // Text is not paint (its box is not its glyphs); the grabbable objects' own nodes are skipped (their art is what the 3D replaces).
  const paint = new Uint8Array( n );
  const alphaOf = c => {
    if ( c === null || c === undefined ) { return 0; }
    if ( typeof c === 'object' && typeof c.link === 'function' && 'value' in c ) { return alphaOf( c.value ); }
    if ( typeof c === 'string' ) {
      const t = c.trim().toLowerCase();
      if ( !t || t === 'transparent' || t === 'none' ) { return 0; }
      const m = /^(?:rgba|hsla)\(([^)]*)\)$/.exec( t );
      if ( m ) { const parts = m[ 1 ].split( /[,\s/]+/ ).filter( Boolean ); return parts.length >= 4 ? parseFloat( parts[ 3 ] ) : 1; }
      if ( /^#[0-9a-f]{8}$/.test( t ) ) { return parseInt( t.slice( 7, 9 ), 16 ) / 255; }
      return 1;
    }
    if ( typeof c === 'object' ) {
      const stops = c.stops || c.colorStops;
      if ( Array.isArray( stops ) ) { return stops.length ? Math.min( ...stops.map( q => alphaOf( q.color ) ) ) : 0; }
      if ( typeof c.a === 'number' ) { return c.a; }
      if ( typeof c.getAlpha === 'function' ) { return c.getAlpha(); }
    }
    return 0;
  };
  const isText = nd => 'stringProperty' in nd || '_string' in nd || ( typeof nd._text === 'string' && '_font' in nd );
  {
    const own = new Set( nodes );
    const walkPaint = ( nd, op, depth ) => {
      if ( !nd || !nd.visible || own.has( nd ) || depth > 60 ) { return; }
      const o = op * ( typeof nd.opacity === 'number' ? nd.opacity : 1 );
      if ( o < 0.99 ) { return; }
      const fill = typeof nd.getFillValue === 'function' ? nd.getFillValue() : nd.fill;
      if ( fill && !isText( nd ) && typeof nd.containsPointSelf === 'function' && alphaOf( fill ) >= 0.99 ) {
        const sb = nd.selfBounds, g = sb && Number.isFinite( sb.minX ) ? nd.localToGlobalBounds( sb ) : null;
        if ( g && g.maxX > g.minX && g.maxY > g.minY ) {
          const i0 = Math.max( 0, Math.floor( ( g.minX + rect.left - map.left ) / map.cw ) ), i1 = Math.min( map.cols - 1, Math.floor( ( g.maxX + rect.left - map.left ) / map.cw ) );
          const j0 = Math.max( 0, Math.floor( ( g.minY + rect.top - map.top ) / map.ch ) ), j1 = Math.min( map.rows - 1, Math.floor( ( g.maxY + rect.top - map.top ) / map.ch ) );
          for ( let j = j0; j <= j1; j++ ) {
            for ( let i = i0; i <= i1; i++ ) {
              const k = j * map.cols + i;
              if ( paint[ k ] ) { continue; }
              const gp = new V2( map.left + ( i + 0.5 ) * map.cw - rect.left, map.top + ( j + 0.5 ) * map.ch - rect.top );
              if ( nd.containsPointSelf( nd.globalToLocalPoint( gp ) ) ) { paint[ k ] = 1; }
            }
          }
        }
      }
      for ( const c of nd.children || [] ) { walkPaint( c, o, depth + 1 ); }
    };
    walkPaint( view, 1, 0 );
  }
  out.paintCells = paint.reduce( ( a, v ) => a + v, 0 );
  // otherMouse / otherTouch: the hidden 2D node of ANOTHER grabbable object is on top here in PhET's own order, so a press goes to that
  // object, in 2D as well (a compass node above a coil): for this object the cell is covered, like a cell under a drawn control
  for ( const o of arg.objects ) { out.objects[ o.id ] = { seen: new Uint8Array( n ), grab: new Uint8Array( n ), grabTouch: new Uint8Array( n ), otherMouse: new Uint8Array( n ), otherTouch: new Uint8Array( n ) }; }
  const idIndex = map.names.map( nm => arg.objects.findIndex( o => o.id === nm ) );
  for ( let j = 0; j < map.rows; j++ ) {
    for ( let i = 0; i < map.cols; i++ ) {
      const k = j * map.cols + i, x = map.left + ( i + 0.5 ) * map.cw, y = map.top + ( j + 0.5 ) * map.ch;
      const gp = new V2( x - rect.left, y - rect.top );
      if ( sil ) { for ( const o of arg.objects ) { if ( sil[ o.id ].ids[ k ] >= 0 ) { out.objects[ o.id ].seen[ k ] = 1; } } }
      else { const seenIdx = map.ids[ k ] >= 0 ? idIndex[ map.ids[ k ] ] : -1; if ( seenIdx >= 0 ) { out.objects[ arg.objects[ seenIdx ].id ].seen[ k ] = 1; } }
      if ( arg.mode === 'fixed' ) {
        const mt = hitTest( gp, true, false ), tt = hitTest( gp, false, true );
        const mHit = nodeLists.map( list => !!mt && list.some( nd => mt.nodes.includes( nd ) ) );
        const tHit = nodeLists.map( list => !!tt && list.some( nd => tt.nodes.includes( nd ) ) );
        nodeLists.forEach( ( list, q ) => {
          const o = out.objects[ arg.objects[ q ].id ];
          if ( mHit[ q ] ) { o.grab[ k ] = 1; } else if ( mHit.some( ( h, p ) => h && p !== q ) ) { o.otherMouse[ k ] = 1; }
          if ( tHit[ q ] ) { o.grabTouch[ k ] = 1; } else if ( tHit.some( ( h, p ) => h && p !== q ) ) { o.otherTouch[ k ] = 1; }
        } );
      }
      else {
        const d = kit.decide( x, y, 'mouse' );
        if ( d.kind === 'object' && out.objects[ d.id ] ) { out.objects[ d.id ].grab[ k ] = 1; out.objects[ d.id ].grabTouch[ k ] = 1; }
      }
    }
  }
  // a body smaller than one cell (a to-scale planet, 2-5 px) may be rasterised into no cell of the id buffer at all, though the kit
  // shows it: in 「고정」 the cell under its reported anchor is seeded as seen, so its (equally small) grab circle is judged against
  // something instead of counting as all "extra". Only a visible object (kit.report) with NO sampled cell is seeded.
  if ( arg.mode === 'fixed' ) {
    const rep = kit.report() || {};
    const where = id => { if ( rep[ id ] && !rep[ id ].pool ) { return rep[ id ]; } for ( const v of Object.values( rep ) ) { if ( v && v.pool ) { const i = ( v.instances || [] ).find( q => q.id === id ); if ( i ) { return i; } } } return null; };
    for ( const o of arg.objects ) {
      const m = out.objects[ o.id ];
      if ( m.seen.some( v => v ) ) { continue; }
      const p = where( o.id );
      if ( !p || !p.visible || !Number.isFinite( p.x ) || !Number.isFinite( p.y ) ) { continue; }
      const i = Math.floor( ( p.x - map.left ) / map.cw ), j = Math.floor( ( p.y - map.top ) / map.ch );
      if ( i >= 0 && i < map.cols && j >= 0 && j < map.rows ) { m.seen[ j * map.cols + i ] = 1; m.seeded = true; }
    }
  }
  // own: in 「고정」 the object's OWN 2D node may be drawn on top of the canvas (a scene that shows PhET's gauge art over a panel, kit.reveal):
  // a cell where that art is painted (opacity 1 down the whole chain, by the real values) AND a press grabs the object is where
  // the student sees the object, whatever covers the 3D below it. Marked per object; added after the covers below.
  const ownDrawn = arg.objects.map( () => new Uint8Array( n ) );
  if ( arg.mode === 'fixed' ) {
    const chain = nd => { let o = 1; const seenUp = new Set(); for ( let a = nd; a && !seenUp.has( a ); a = ( a.parents || a._parents || [] )[ 0 ] ) { seenUp.add( a ); if ( !a.visible ) { return 0; } o *= typeof a.opacity === 'number' ? a.opacity : 1; } return o; };
    // only art the kit's rows take over counts (a node the kit hides whose real values the scene put back, or one it revealed): a node
    // registered with the object that is not its picture (a PhET control) stays judged as before (FIX 5c)
    const takenOver = nd => kit.isHidden( nd ) || ( !!kit.revealed && kit.revealed( nd ) );
    const markOwn = ( nd, op, mask, depth, scope ) => {
      if ( !nd || !nd.visible || depth > 40 ) { return; } // what is drawn, by the real values (a scene may show art the kit hid: kit.reveal, or its own opacity write)
      const o = depth ? op * ( typeof nd.opacity === 'number' ? nd.opacity : 1 ) : op;
      if ( o < 0.99 ) { return; }
      const inScope = scope || takenOver( nd );
      const fill = typeof nd.getFillValue === 'function' ? nd.getFillValue() : nd.fill, stroke = typeof nd.getStrokeValue === 'function' ? nd.getStrokeValue() : nd.stroke;
      const paints = ( !!nd._image && ( typeof nd.imageOpacity === 'number' ? nd.imageOpacity : 1 ) > 0 ) || ( isText( nd ) && ( alphaOf( fill ) > 0 || alphaOf( stroke ) > 0 ) ) || alphaOf( fill ) > 0 || alphaOf( stroke ) > 0;
      const sb = nd.selfBounds;
      if ( inScope && paints && sb && Number.isFinite( sb.minX ) && typeof nd.containsPointSelf === 'function' ) {
        const g = nd.localToGlobalBounds( sb );
        const i0 = Math.max( 0, Math.floor( ( g.minX + rect.left - map.left ) / map.cw ) ), i1 = Math.min( map.cols - 1, Math.floor( ( g.maxX + rect.left - map.left ) / map.cw ) );
        const j0 = Math.max( 0, Math.floor( ( g.minY + rect.top - map.top ) / map.ch ) ), j1 = Math.min( map.rows - 1, Math.floor( ( g.maxY + rect.top - map.top ) / map.ch ) );
        for ( let j = j0; j <= j1; j++ ) {
          for ( let i = i0; i <= i1; i++ ) {
            const k = j * map.cols + i;
            if ( mask[ k ] ) { continue; }
            const gp = new V2( map.left + ( i + 0.5 ) * map.cw - rect.left, map.top + ( j + 0.5 ) * map.ch - rect.top );
            if ( isText( nd ) || nd.containsPointSelf( nd.globalToLocalPoint( gp ) ) ) { mask[ k ] = 1; }
          }
        }
      }
      for ( const c of nd.children || [] ) { markOwn( c, o, mask, depth + 1, inScope ); }
    };
    nodeLists.forEach( ( list, q ) => { for ( const nd of list ) { markOwn( nd, chain( nd ), ownDrawn[ q ], 0, false ); } } );
  }
  // grabArea "phet-bounds" (truth objects[].grabArea { kind, node }, passed as `boxPaths`): a PhET child whose WHOLE box PhET makes
  // grabbable on purpose (keplers-laws CueingArrowsNode: mouseArea = localBounds.dilated( 3 ), the gaps between its arrows included). While it
  // is shown, a grabbed cell inside that box (its own mouse area's box, else its bounds) counts as seen. Fixed mode only (the PhET press).
  const boxCells = arg.objects.map( () => new Uint8Array( n ) );
  if ( arg.mode === 'fixed' ) {
    // shown as the SIM has it (the kit's own hide does not count: the 3D draws that node, PhET still grabs its box)
    const simOpacity = a => ( kit.hiddenOpacity ? kit.hiddenOpacity( a ) : a.opacity );
    const shownUp = nd => { let o = 1; const seenUp = new Set(); for ( let a = nd; a && !seenUp.has( a ); a = ( a.parents || a._parents || [] )[ 0 ] ) { seenUp.add( a ); if ( !( kit.originalVisible ? kit.originalVisible( a ) : a.visible ) ) { return false; } o *= typeof simOpacity( a ) === 'number' ? simOpacity( a ) : 1; } return o > 0; };
    arg.objects.forEach( ( o, q ) => {
      for ( const p of o.boxPaths || [] ) {
        const nd = walk( p );
        if ( !nd || !shownUp( nd ) ) { continue; }
        const a = nd.mouseArea && ( nd.mouseArea.bounds || nd.mouseArea );
        const local = a && Number.isFinite( a.minX ) ? a : nd.localBounds;
        if ( !local || !Number.isFinite( local.minX ) ) { continue; }
        const g = nd.localToGlobalBounds( local );
        for ( let j = 0; j < map.rows; j++ ) {
          for ( let i = 0; i < map.cols; i++ ) {
            const x = map.left + ( i + 0.5 ) * map.cw - rect.left, y = map.top + ( j + 0.5 ) * map.ch - rect.top;
            if ( x >= g.minX && x <= g.maxX && y >= g.minY && y <= g.maxY ) { boxCells[ q ][ j * map.cols + i ] = 1; }
          }
        }
      }
    } );
  }
  // a pixel under a control's art is not "seen" (the sim's control is drawn over the canvas in both views)
  // and a pixel where another grabbable object's node is on top takes the press away from this one (mouse and touch separately)
  arg.objects.forEach( ( o, q ) => {
    const m = out.objects[ o.id ], s = m.seen, st = new Uint8Array( n );
    m.seenRaw = s.slice(); // the silhouette as drawn, before covers: the grab margin (compareMasks) is measured from it
    for ( let k = 0; k < n; k++ ) { if ( covered[ k ] ) { s[ k ] = 0; } st[ k ] = s[ k ] && !m.otherTouch[ k ] && !coveredTouch[ k ] ? 1 : 0; if ( m.otherMouse[ k ] ) { s[ k ] = 0; } }
    // the object's own 2D art on top, where a press grabs it: seen (mouse; touch where a finger grabs it there)
    let own = 0, box = 0;
    for ( let k = 0; k < n; k++ ) { if ( ownDrawn[ q ][ k ] && m.grab[ k ] ) { if ( !s[ k ] ) { own++; } s[ k ] = 1; m.seenRaw[ k ] = 1; if ( m.grabTouch[ k ] ) { st[ k ] = 1; } } }
    // inside a declared PhET grab box, where a press grabs the object: PhET's own design, not a defect of the 3D picture
    for ( let k = 0; k < n; k++ ) { if ( boxCells[ q ][ k ] && m.grab[ k ] ) { if ( !s[ k ] ) { box++; } s[ k ] = 1; m.seenRaw[ k ] = 1; if ( m.grabTouch[ k ] ) { st[ k ] = 1; } } }
    if ( own ) { m.ownArt = own; }
    if ( box ) { m.phetBox = box; }
    for ( let k = 0; k < n; k++ ) { if ( paint[ k ] ) { s[ k ] = 0; st[ k ] = 0; m.grab[ k ] = 0; m.grabTouch[ k ] = 0; } }
    m.seenTouch = st;
    delete m.otherMouse; delete m.otherTouch;
  } );
  // grabMargin "phet-dilation": how far PhET's own mouse / touch area of the object's node(s) reaches past what the node draws (its bounds),
  // in display px: the margin PhET grabs on purpose (BodyNode: a circle of radius r + touchDilation)
  // The margin is measured against what the node DRAWS (the union of its visible painted parts: a fill or stroke with alpha, an image,
  // text, or a part the kit hides to draw it in 3D), not against its localBounds: GAO's BodyNode holds a transparent anti-artifact
  // rectangle 10 px around its label, which widens the bounds past the grab circle and measured the margin as 0.
  const drawnBounds = nd => {
    let u = null;
    const add = g => { if ( !g || !Number.isFinite( g.minX ) || !( g.maxX > g.minX ) || !( g.maxY > g.minY ) ) { return; } u = u ? { minX: Math.min( u.minX, g.minX ), minY: Math.min( u.minY, g.minY ), maxX: Math.max( u.maxX, g.maxX ), maxY: Math.max( u.maxY, g.maxY ) } : { minX: g.minX, minY: g.minY, maxX: g.maxX, maxY: g.maxY }; };
    const walk = ( m, depth ) => {
      if ( !m || depth > 40 || !( kit.originalVisible ? kit.originalVisible( m ) : m.visible ) ) { return; }
      const fill = typeof m.getFillValue === 'function' ? m.getFillValue() : m.fill, stroke = typeof m.getStrokeValue === 'function' ? m.getStrokeValue() : m.stroke;
      if ( !!m._image || isText( m ) || alphaOf( fill ) > 0 || alphaOf( stroke ) > 0 || kit.isHidden( m ) ) { const sb = m.selfBounds; if ( sb && Number.isFinite( sb.minX ) ) { add( m.localToGlobalBounds( sb ) ); } }
      for ( const c of m.children || [] ) { walk( c, depth + 1 ); }
    };
    walk( nd, 0 );
    return u || nd.localToGlobalBounds( nd.localBounds );
  };
  arg.objects.forEach( ( o, q ) => {
    if ( !o.phetMargin ) { return; }
    let m = 0;
    for ( const nd of nodeLists[ q ] ) {
      const b = drawnBounds( nd );
      for ( const a of [ nd.mouseArea, nd.touchArea ] ) {
        const ab = a && ( a.bounds || a );
        if ( !ab || !Number.isFinite( ab.minX ) ) { continue; }
        const g = nd.localToGlobalBounds( ab );
        m = Math.max( m, b.minX - g.minX, g.maxX - b.maxX, b.minY - g.minY, g.maxY - b.maxY );
      }
    }
    out.objects[ o.id ].phetMarginPx = Math.max( 0, Math.min( 60, m ) );
  } );
  for ( const o of arg.objects ) { for ( const key of [ 'seen', 'seenRaw', 'grab', 'grabTouch', 'seenTouch' ] ) { out.objects[ o.id ][ key ] = Array.from( out.objects[ o.id ][ key ] ).join( '' ); } }
  return out;
}

/** Turns the page's '0101' strings back into masks. @param {string} s */
export const maskOf = s => Uint8Array.from( s, c => ( c === '1' ? 1 : 0 ) );
