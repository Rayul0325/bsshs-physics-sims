// The closed 수업 서랍 open button against what the student uses or reads in the sim (tools/check-drawer-button.mjs, docs/drawer.md).
// QA round 17/18 found the button over PhET controls on short phones held sideways (bending-light's index-of-refraction slider panel at
// 568x320, generator's pickup-coil indicator choice at 667x375, faradays-electromagnetic-lab's compass legend at 568). The in-page probe
// collects the same targets V15 no-cover measures the 3D kit's boxes against (tools/check-scene-ops.mjs uiCovers): a CONTROL (a visible,
// pickable node with an input listener, no larger than `maxShare` of the display) or a shown TEXT (a Text/RichText with a string and a
// fill or stroke); nodes the 3D kit hides are left out, a node below a clipArea counts with its part inside the clip. The kit's own boxes
// (toggle, back button, caption, concept labels) are targets too: the button must not sit on them either.

/**
 * The display sizes [ width, height ] the button is measured at: the short phones held sideways QA found covers at, the upright
 * phone, and the small desktop window (round 18: models-of-the-hydrogen-atom's 「정규 속도」 radio button under the tab at 1024x768).
 */
export const BUTTON_SIZES = Object.freeze( [ [ 568, 320 ], [ 667, 375 ], [ 740, 360 ], [ 844, 390 ], [ 390, 844 ], [ 1024, 768 ] ].map( s => Object.freeze( s ) ) );
/** A phone size (opened as a phone: touch, DPR 3) is narrower or lower than this; the others are opened as a desktop window. */
export const PHONE_MAX_PX = 600;
/** @param {number[]} size - [ width, height ] */
export const isPhoneSize = ( [ w, h ] ) => w < PHONE_MAX_PX || h < PHONE_MAX_PX;
/** The least overlap (css px, both ways) that counts as covering (bounds touch at subpixels), as V15 no-cover's COVER_MIN_PX. */
export const BUTTON_MIN_PX = 2;
/** A node with an input listener larger than this share of the display is a background (a play-area drag), as V15's COVER_MAX_CONTROL_SHARE. */
export const BUTTON_MAX_SHARE = 0.25;

/**
 * Do two client rects ({ left, top, right, bottom }) overlap by at least `minPx` in both directions?
 * @param {{ left: number, top: number, right: number, bottom: number }} a @param {{ left: number, top: number, right: number, bottom: number }} b
 * @param {number} [minPx]
 */
export function overlaps( a, b, minPx = BUTTON_MIN_PX ) {
  return Math.min( a.right, b.right ) - Math.max( a.left, b.left ) >= minPx && Math.min( a.bottom, b.bottom ) - Math.max( a.top, b.top ) >= minPx;
}

/**
 * The targets the button lies over.
 * @param {{ left: number, top: number, right: number, bottom: number }|null} button
 * @param {{ kind: string, label: string, r: { left: number, top: number, right: number, bottom: number } }[]} targets
 * @param {number} [minPx]
 */
export function coverHits( button, targets, minPx = BUTTON_MIN_PX ) {
  if ( !button || !( button.right > button.left ) || !( button.bottom > button.top ) ) { return []; }
  return targets.filter( t => overlaps( button, t.r, minPx ) );
}

/** @param {{ left: number, top: number, right: number, bottom: number }} r */
export const rectText = r => `[${[ r.left, r.top, r.right, r.bottom ].map( Math.round ).join( ',' )}]`;

/**
 * In-page (serialised into the page, no outer references): the closed drawer button's client rect and the targets it must not cover.
 * `button` is null when the drawer is not mounted, is open, or the button is not shown.
 * @param {{ maxShare?: number }} [o]
 * @returns {{ button: { left: number, top: number, right: number, bottom: number }|null, display: { width: number, height: number }, targets: { kind: string, label: string, r: { left: number, top: number, right: number, bottom: number } }[] }}
 */
export function buttonProbe( o = {} ) {
  const maxShare = o.maxShare ?? 0.25;
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect(), kit = window.__bsshsKit;
  let button = null;
  const host = document.getElementById( 'bsshs-drawer-host' ), btn = host && host.shadowRoot && host.shadowRoot.querySelector( '.open-btn' );
  if ( btn && window.bsshsDrawer && window.bsshsDrawer.mounted && !window.bsshsDrawer.isOpen() && btn.getClientRects().length && getComputedStyle( btn ).visibility !== 'hidden' ) {
    const q = btn.getBoundingClientRect();
    if ( q.width > 0 && q.height > 0 ) { button = { left: q.left, top: q.top, right: q.right, bottom: q.bottom }; }
  }
  const targets = [];
  const textOf = n => ( typeof n.string === 'string' ? n.string : typeof n.html === 'string' ? n.html : typeof n.text === 'string' && !n.children.length ? n.text : null );
  const firstText = n => { const t = textOf( n ); if ( t !== null && t.trim() ) { return t; } for ( const c of n.children ) { const u = firstText( c ); if ( u ) { return u; } } return null; };
  const clean = t => String( t ).replace( /[‪-‮⁦-⁩]/g, '' ).replace( /<[^>]*>/g, '' ).trim().slice( 0, 30 );
  const holdsHidden = n => !!( kit && kit.isHidden ) && ( kit.isHidden( n ) || n.children.some( holdsHidden ) );
  const listens = n => ( n._inputListeners || n.inputListeners || [] ).length > 0;
  const holdsListener = n => n.children.some( c => c.visible && c.pickable !== false && c.inputEnabled !== false && ( listens( c ) || holdsListener( c ) ) );
  const OFF_PX = 1, area = d.width * d.height;
  const offDisplay = b => !!b && Number.isFinite( b.minX ) && ( b.minX < -OFF_PX || b.minY < -OFF_PX || b.maxX > d.width + OFF_PX || b.maxY > d.height + OFF_PX );
  const display = { minX: 0, minY: 0, maxX: d.width, maxY: d.height };
  const meet = ( a, b ) => ( { minX: Math.max( a.minX, b.minX ), minY: Math.max( a.minY, b.minY ), maxX: Math.min( a.maxX, b.maxX ), maxY: Math.min( a.maxY, b.maxY ) } );
  // the box along the walked trail (a node with two parents has one globalBounds, through its FIRST parent)
  const boxOf = ( n, g ) => ( g && n.localBounds && n.localBounds.transformed ? n.localBounds.transformed( g ) : n.globalBounds );
  const add = ( kind, label, n, clip, g ) => {
    const b = boxOf( n, g );
    if ( !b || !Number.isFinite( b.minX ) || !( b.maxX > b.minX ) || !( b.maxY > b.minY ) ) { return; }
    if ( kind === 'control' && ( b.maxX - b.minX ) * ( b.maxY - b.minY ) > maxShare * area ) { return; }
    const c = clip ? meet( b, clip ) : b;
    if ( !( c.maxX > c.minX ) || !( c.maxY > c.minY ) ) { return; }
    targets.push( { kind, label, r: { left: d.left + c.minX, top: d.top + c.minY, right: d.left + c.maxX, bottom: d.top + c.maxY } } );
  };
  const walk = ( n, op, pick, clip, pg ) => {
    if ( !n.visible ) { return; }
    const nm = n.matrix || ( n.getMatrix && n.getMatrix() ), g = nm ? ( pg ? pg.timesMatrix( nm ) : nm ) : null;
    const a = op * ( typeof n.opacity === 'number' ? n.opacity : 1 );
    if ( a <= 0.02 ) { return; }
    if ( kit && kit.isHidden && kit.isHidden( n ) ) { return; }
    if ( n.clipArea && n.clipArea.bounds && Number.isFinite( n.clipArea.bounds.minX ) ) {
      const cg = g && n.clipArea.bounds.transformed ? n.clipArea.bounds.transformed( g ) : n.localToGlobalBounds( n.clipArea.bounds );
      const cb = { minX: cg.minX, minY: cg.minY, maxX: cg.maxX, maxY: cg.maxY };
      clip = clip ? meet( cb, clip ) : cb;
    }
    const p = pick && n.pickable !== false && n.inputEnabled !== false;
    const t = textOf( n );
    if ( t !== null ) { if ( t.trim() && ( n.fill != null || n.stroke != null ) ) { add( 'text', clean( t ), n, clip, g ); } return; }
    if ( p && listens( n ) ) {
      // a listener node holding a kit-hidden node is a scene object drawn in 3D (it moves; V15 hitbox owns it), unless it is a background
      if ( holdsHidden( n ) ) {
        const b = boxOf( n, g );
        const on = b && Number.isFinite( b.minX ) ? Math.max( 0, Math.min( b.maxX, d.width ) - Math.max( b.minX, 0 ) ) * Math.max( 0, Math.min( b.maxY, d.height ) - Math.max( b.minY, 0 ) ) : 0;
        if ( on <= maxShare * area ) { return; }
      }
      // a control reaching off the display counts by the parts that take input (added by the walk below), else by its part on the display
      else if ( !( offDisplay( boxOf( n, g ) ) && holdsListener( n ) ) ) { add( 'control', clean( firstText( n ) || ( n.tandem && n.tandem.name ) || n.constructor.name ), n, clip ? meet( clip, display ) : display, g ); }
    }
    for ( const c of n.children ) { walk( c, a, p, clip, g ); }
  };
  walk( sim.display.rootNode, 1, true, null );
  // the 3D kit's own boxes (a kit box under the button loses its press to the button)
  const ui = document.querySelector( '#bsshs-kit-ui' );
  if ( ui && !ui.hidden ) {
    for ( const x of ui.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ) {
      if ( x.hidden || !x.getClientRects().length || getComputedStyle( x ).visibility === 'hidden' ) { continue; }
      const q = x.getBoundingClientRect();
      if ( q.width > 0 && q.height > 0 ) { targets.push( { kind: 'kit', label: String( x.className ).split( ' ' )[ 0 ], r: { left: q.left, top: q.top, right: q.right, bottom: q.bottom } } ); }
    }
  }
  return { button, display: { width: d.width, height: d.height }, targets };
}

/**
 * A button that moves by more than this (css px) between the states of one screen and size has hopped. A smaller shift is the
 * button stepping off a text that grew or a node the 3D kit draws that moved (bsshs-polarization 390x844 screen 1: 3 px after the
 * angle slider was dragged), not a hop a student notices (round 19 QA: 48 to 381 px).
 */
export const HOP_PX = 8;

/**
 * In-page: the dragged control (a node with a drag listener: a slider thumb, a draggable tool) whose travel box (its parent's box, as
 * the drawer's runtime counts it) lies nearest the button, as client rects of the control and its travel; null when there is none.
 * @param {{ left: number, top: number, right: number, bottom: number }} button
 */
export function nearestDrag( button ) {
  const sim = window.phet.joist.sim, d = sim.display.domElement.getBoundingClientRect();
  const drags = n => ( n._inputListeners || n.inputListeners || [] ).some( l => !!l && ( !!l.isDraggingProperty || !!l.dragListener ||
    l._dragBoundsProperty !== undefined || l.dragBoundsProperty !== undefined || typeof l.dragging === 'boolean' ) );
  const rect = b => ( { left: d.left + b.minX, top: d.top + b.minY, right: d.left + b.maxX, bottom: d.top + b.maxY } );
  const ok = b => b && [ b.minX, b.minY, b.maxX, b.maxY ].every( Number.isFinite ) && b.maxX > b.minX && b.maxY > b.minY;
  const gap = r => Math.hypot( Math.max( 0, r.left - button.right, button.left - r.right ), Math.max( 0, r.top - button.bottom, button.top - r.bottom ) );
  let best = null;
  const walk = ( n, parent ) => {
    if ( !n.visible || n.pickable === false || n.inputEnabled === false || ( typeof n.opacity === 'number' && n.opacity <= 0.02 ) ) { return; }
    if ( parent && drags( n ) && ok( n.globalBounds ) && ok( parent.globalBounds ) ) {
      const pb = parent.globalBounds, area = d.width * d.height;
      if ( ( pb.maxX - pb.minX ) * ( pb.maxY - pb.minY ) <= 0.25 * area ) {
        const c = { control: rect( n.globalBounds ), travel: rect( pb ) };
        c.gap = gap( c.travel );
        if ( !best || c.gap < best.gap ) { best = c; }
      }
    }
    for ( const k of n.children ) { walk( k, n ); }
  };
  walk( sim.display.rootNode, null );
  return best;
}
