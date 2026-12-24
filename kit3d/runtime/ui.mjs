// The view toggle (「고정」 「돌려 보기」 「2D」), the back-to-fixed button and the planar-calculation caption.
// Placed by truth.json (`toggle.corner`, dx, dy; a screen entry may have its own `toggle`; `portrait` on a tall display, `landscape` on a
// phone held sideways, `orbit` while
// 「돌려 보기」 is active) relative to the PhET display rectangle (not the window): when the class drawer or the phone sheet takes part of
// the window the sim display shrinks, and the toggle stays in the display's corner instead of sitting on the drawer. It never covers the
// sim's own controls; the sim's nodes are never moved.
// The 「돌려 보기」 button is shown only on screens whose turn-around mode (`orbit`, per screen) is not none.
// Joist retargets pointers to <body> after pointerdown, so a `click` never reaches these buttons:
// they act on pointerdown (mouse, touch, pen) and on click only for keyboard activation (detail 0).
import { anyOrbit, screenOrbit, screenToggle, placeForm } from '../truth.mjs';
/**
 * The kit boxes that stack (or sit in a row) by the toggle: the 「개념도」 labels only while they have no place of their own (`toggle.concepts`),
 * the 「고정 시점으로」 / 「설명」 buttons only while their row has none (`toggle.back`, round 12) and 「설명」 is not in the toggle's own row
 * (`info: "toggle"`, round 12).
 */
const BY_TOGGLE = '.caption:not([data-own]), .bar:not([data-own]) > button, .concepts:not([data-own]) .concept';
/** The gap (css px) between the boxes of the toggle's stack (the CSS `gap` of #bsshs-kit-ui): also what a stacked box keeps off a kit box with a place of its own. */
const STACK_GAP = 6;
/** The overlap (css px, both ways) of two kit boxes the layout does not accept (subpixel touching is no overlap). */
const OVERLAP_PX = 1;

export const CAPTION_TEXT = '이 시뮬레이션의 계산은 평면 기준입니다';
/** Shown beside every quantity that is a concept diagram, not a computed value. */
export const CONCEPT_LABEL = '개념도';
export const LABELS = Object.freeze( { fixed: '고정', orbit: '돌려 보기', flat: '2D', back: '↺ 고정 시점으로', info: '설명', next: '다음 ›', pick: '보기' } );
/** The spoken name of the one 「보기」 button of a collapsed toggle (`collapse`, round 13): it opens the three choices. */
export const PICK_ARIA = '보기 방식 고르기';
/** The spoken end of a paged 「개념도」 label (`concepts.page`, round 13): the label is a button that shows the next one. */
export const NEXT_ARIA = '누르면 다음 개념도';
/** The spoken name of the caption as the first page of the paged labels (`caption.page`, round 14). */
export const CAPTION_PAGE_ARIA = '안내 글';
/** The spoken name of the 「설명」 button of a compact place (`compact: true`): it shows or hides the folded caption and labels. */
export const INFO_ARIA = '안내 글과 개념도 표시 보기';
/** Widest caption / concept label / back button (css px), narrower when the room beside the toggle is smaller. */
const EXTRA_MAX_WIDTH = 230;
/**
 * The gap (css px) a `concepts` box kept off the navigation bar leaves above the bar's top edge (round 10): flush on the edge, the phone
 * page's device-pixel snapping put its bottom a fraction into the bar and V15 counted the touch as an overlap (dy 0-4 all failed).
 */
export const NAV_GAP = 1;

/**
 * CSS for the kit: every value is a token (passed in `t`, the `sim` token group). Only the buttons take presses: the box itself, the
 * gaps between its parts, the caption and the concept labels let a press through to the sim (a label over a PhET control never
 * blocks it). The caption and the 「개념도」 labels wrap Korean between words only (round 11: `word-break: keep-all`; a narrow
 * `maxWidth` broke 「평면 기 / 준입니다」), and a single word longer than the box still breaks (`overflow-wrap: anywhere`, the fallback).
 * @param {any} t
 */
export function kitCss( t ) {
  const V = t.scene.view;
  return `[data-bsshs3d]{background-color:transparent !important}
#bsshs-kit-ui{position:fixed;z-index:${V.zIndex};display:flex;flex-direction:column;gap:${STACK_GAP}px;touch-action:manipulation;font:600 14px/1 ${t.fontStack};align-items:flex-start;pointer-events:none}
#bsshs-kit-ui .seg,#bsshs-kit-ui button{pointer-events:auto}
#bsshs-kit-ui[data-corner$=right]{align-items:flex-end}
#bsshs-kit-ui[data-corner^=bottom]{flex-direction:column-reverse}
#bsshs-kit-ui .seg{display:flex;background:${t.surface};border:1px solid ${t.line};border-radius:12px;padding:3px}
#bsshs-kit-ui button{min-height:${V.toggleSize}px;min-width:${V.toggleSize}px;padding:0 12px;border:0;border-radius:9px;background:transparent;color:${t.text};font:inherit;cursor:pointer}
#bsshs-kit-ui .seg button[aria-pressed=true]{background:${t.controlActive};color:${t.surface}}
#bsshs-kit-ui .back,#bsshs-kit-ui .info,#bsshs-kit-ui .pick{background:${t.surface};border:1px solid ${t.line};border-radius:12px}
#bsshs-kit-ui .pick{box-sizing:border-box;width:${V.toggleSize}px;padding:0 2px}
#bsshs-kit-ui .pick[aria-expanded=true]{background:${t.controlActive};color:${t.surface}}
#bsshs-kit-ui[data-collapse] .seg{position:fixed}
#bsshs-kit-ui[data-pick-open] .back,#bsshs-kit-ui[data-pick-open] .info{visibility:hidden}
#bsshs-kit-ui .bar{display:flex;gap:6px;align-items:inherit}
#bsshs-kit-ui[data-corner$=right] .bar{flex-direction:row-reverse}
#bsshs-kit-ui .head{display:flex;gap:6px;align-items:center}
#bsshs-kit-ui[data-corner$=right] .head{flex-direction:row-reverse}
#bsshs-kit-ui .bar[data-own]{position:fixed}
#bsshs-kit-ui .caption[data-own]{position:fixed}
#bsshs-kit-ui .bar[data-own][data-corner$=left]{flex-direction:row}
#bsshs-kit-ui .bar[data-own][data-corner$=right]{flex-direction:row-reverse}
#bsshs-kit-ui .info[aria-expanded=true]{background:${t.controlActive};color:${t.surface}}
#bsshs-kit-ui .concept{background:${t.surface};color:${t.text};border:1px solid ${t.line};font-weight:500;font-size:12.5px;line-height:1.35;padding:4px 9px;border-radius:9px;max-width:230px;word-break:keep-all;overflow-wrap:anywhere}
#bsshs-kit-ui .caption{background:${t.surface};color:${t.text};border:1px solid ${t.line};font-weight:500;font-size:12.5px;line-height:1.35;padding:6px 9px;border-radius:9px;max-width:230px;word-break:keep-all;overflow-wrap:anywhere}
#bsshs-kit-ui[data-size=small] .seg{padding:2px;border-radius:10px}
#bsshs-kit-ui[data-size=small] .seg button{width:${V.toggleSize}px;padding:0 2px;font-size:12px;line-height:1.1;white-space:normal;word-break:keep-all}
#bsshs-kit-ui button:focus-visible{outline:3px solid ${t.controlActive};outline-offset:2px}
#bsshs-kit-ui[data-extras=beside] .concepts{display:flex;gap:6px;align-items:inherit}
#bsshs-kit-ui[data-extras=beside] .concepts:empty{display:none}
#bsshs-kit-ui .concepts[data-own]{position:fixed;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
#bsshs-kit-ui .concepts[data-own][data-corner$=right]{align-items:flex-end}
#bsshs-kit-ui .concepts[data-own]:empty{display:none}
#bsshs-kit-ui .concept[data-page]{display:block;text-align:left;cursor:pointer}
#bsshs-kit-ui .concept .next{display:block;margin-top:2px;font-weight:600;color:${t.controlActive}}
#bsshs-kit-ui[hidden],#bsshs-kit-ui [hidden]{display:none !important}
`;
}

/**
 * `note( msg )` (round 13): a truth problem the kit worked around while placing its boxes (a toggle place that puts the toggle outside the
 * display, kept inside); boot passes its once-only note (console warning and `__bsshsKit.notes`, reported by V15 no-cover).
 * @param {{ truth: any, tokens: any, getMode: () => string, setMode: (m: string) => void, resetView: () => void, note?: (msg: string) => void }} o
 */
export function createUi( { truth, tokens, getMode: modeInForce, setMode, resetView, note = () => {} } ) {
  // the mode the UI lays itself out for: the one in force, or (everyState, a measurement) the one being tried
  let modeTried = null;
  const getMode = () => modeTried || modeInForce();
  const style = document.createElement( 'style' );
  style.id = 'bsshs-kit-css';
  style.textContent = kitCss( tokens );
  document.head.appendChild( style );

  const el = document.createElement( 'div' );
  el.id = 'bsshs-kit-ui';
  el.setAttribute( 'data-bsshs-kit', 'ui' );
  const modes = [ 'fixed', ...( anyOrbit( truth ) ? [ 'orbit' ] : [] ), 'flat' ];
  // .head (round 12): the toggle's own row (the toggle, and 「설명」 when the place says `info: "toggle"`)
  el.innerHTML = `<div class="head"><button type="button" class="pick" data-pick aria-haspopup="true" aria-expanded="false" hidden>${LABELS.pick}</button><div class="seg" role="group" aria-label="보기 방식">${modes.map( k => `<button type="button" data-m="${k}">${LABELS[ k ]}</button>` ).join( '' )}</div></div>` +
    `<div class="bar" hidden><button type="button" class="back" data-back hidden>${LABELS.back}</button><button type="button" class="info" data-info aria-label="${INFO_ARIA}" aria-expanded="false" hidden>${LABELS.info}</button></div>` +
    `<div class="caption" role="status" hidden>${CAPTION_TEXT}</div>` +
    `<div class="concepts"></div>`;
  document.body.appendChild( el );

  // the screen entry the toggle is for: decides the 「돌려 보기」 button and the corner (`toggle.portrait` on a tall display, `toggle.landscape`
  // on a phone held sideways)
  let tg = screenToggle( truth, null );
  const cbox = el.querySelector( '.concepts' ), head = el.querySelector( '.head' ), bar = el.querySelector( '.bar' ), info = el.querySelector( '.info' ), capEl = el.querySelector( '.caption' );
  const pick = el.querySelector( '.pick' ), seg = el.querySelector( '.seg' );
  // `collapse` (round 13, a phone place): the toggle is one 「보기」 button; a press opens the three choices (the `.seg` group) beside it or at
  // the place `collapse` names, and a choice, a tap outside the kit or Escape closes them
  let pickOpen = false;
  const applyPick = () => {
    const col = !!tg.collapse;
    if ( !col ) { pickOpen = false; }
    el.toggleAttribute( 'data-collapse', col );
    // round 14: while the choices are open the 「고정 시점으로」 / 「설명」 buttons give way (hidden, keeping their room so that no other kit box
    // moves): the choices may open in their place (bsshs-laser 568x320: the choices above the row covered the 측정 panel's status text)
    el.toggleAttribute( 'data-pick-open', col && pickOpen );
    pick.hidden = !col;
    seg.hidden = col && !pickOpen;
    if ( !col || !pickOpen ) { Object.assign( seg.style, { top: '', bottom: '', left: '', right: '' } ); }
    pick.setAttribute( 'aria-expanded', String( col && pickOpen ) );
    pick.setAttribute( 'aria-label', `${PICK_ARIA}: 지금 ${LABELS[ getMode() ] || ''}` );
  };
  const closePick = refocus => { if ( !pickOpen ) { return; } pickOpen = false; applyPick(); placed = ''; if ( refocus ) { pick.focus(); } };
  // `compact: true` (a portrait or landscape place): the caption and the stacked 「개념도」 labels are folded behind the 「설명」 button; a press opens them
  let infoOpen = false;
  // `concepts.page` (round 13): the folded labels shown one at a time (page = the one shown)
  let conceptList = [], page = 0, paged = false, rendered = '';
  const pagePlace = () => !!( tg.concepts && tg.concepts.page && tg.concepts.fold && tg.compact );
  // `caption.page` (round 14): in 「돌려 보기」 the caption is the first page of the paged labels (no box of its own); in 「고정」 (no
  // caption) the pages are the labels only
  const capPaged = () => pagePlace() && !!( tg.caption && tg.caption.page === true ) && getMode() === 'orbit' && !truth.genuine3d;
  const pagedHere = () => pagePlace() && conceptList.length + ( capPaged() ? 1 : 0 ) > 1;
  const pagesKey = () => `${capPaged()}|${pagedHere()}`;
  /**
   * The 「개념도」 labels (and, `caption.page`, the caption first) as elements: divs, or (paged) buttons whose last line reads
   * 「다음 › k/n」 and only the one of `page` shown.
   */
  const renderConcepts = () => {
    paged = pagedHere(); rendered = pagesKey();
    const items = [ ...( capPaged() ? [ { cap: true, text: CAPTION_TEXT } ] : [] ), ...conceptList.map( t => ( { cap: false, t, text: `${CONCEPT_LABEL} · ${t}` } ) ) ];
    const n = items.length;
    cbox.replaceChildren( ...items.map( ( it, k ) => {
      const { text, t } = it, cls = it.cap ? 'concept caption-page' : 'concept';
      if ( !paged ) { const d = document.createElement( 'div' ); d.className = cls; d.textContent = text; return d; }
      const b = document.createElement( 'button' );
      b.type = 'button'; b.className = cls; b.setAttribute( 'data-page', String( k ) );
      b.setAttribute( 'aria-label', it.cap ? `${CAPTION_PAGE_ARIA} ${k + 1}/${n}: ${text}. ${NEXT_ARIA}` : `${CONCEPT_LABEL} ${k + 1}/${n}: ${t}. ${NEXT_ARIA}` );
      b.append( text );
      const nx = document.createElement( 'span' ); nx.className = 'next'; nx.setAttribute( 'aria-hidden', 'true' ); nx.textContent = `${LABELS.next} ${k + 1}/${n}`;
      b.appendChild( nx );
      b.hidden = k !== page;
      return b;
    } ) );
  };
  const showPage = () => { for ( const b of cbox.children ) { if ( b.hasAttribute( 'data-page' ) ) { b.hidden = Number( b.getAttribute( 'data-page' ) ) !== page; } } };
  const fold = () => {
    // the pages follow the mode and the place (`caption.page`: the caption page comes and goes with 「돌려 보기」): again from the first
    if ( pagesKey() !== rendered ) { page = 0; renderConcepts(); }
    const mode = getMode(), back = el.querySelector( '.back' ), cap = el.querySelector( '.caption' );
    // the labels 「설명」 folds: those stacked by the toggle, and (round 12, `concepts.fold: true`) those in their own place
    const capOn = mode === 'orbit' && !truth.genuine3d, foldable = cbox.children.length > 0 && ( !tg.concepts || !!tg.concepts.fold );
    const folding = !!tg.compact && ( capOn || foldable );
    if ( !folding ) { infoOpen = false; }
    back.hidden = mode !== 'orbit';
    info.hidden = !folding;
    info.setAttribute( 'aria-expanded', String( infoOpen ) );
    cap.hidden = !capOn || capPaged() || ( folding && !infoOpen );
    cbox.hidden = folding && foldable && !infoOpen;
    bar.hidden = back.hidden && ( info.hidden || info.parentElement !== bar );
  };
  /** The caption's own place (`caption` with a corner), null when it stacks by the toggle or is a page (`caption.page`, round 14). */
  const capPlace = () => ( tg.caption && tg.caption.page !== true ? tg.caption : null );
  let orbitHere = truth.orbit !== 'none';
  let placed = '';
  let lastPlace = null; // the arguments of the last place() (everyState lays the UI out again with them)
  let form = 'wide'; // the display form the place is chosen for (placeForm: portrait, landscape, landscape-small, wide)
  let current = null;
  let placeMode = null; // the mode the place was chosen for (`toggle.orbit` is the place while 「돌려 보기」 is active)
  const applyScreen = entry => {
    current = entry;
    placeMode = getMode();
    tg = screenToggle( truth, entry, form, placeMode );
    orbitHere = entry ? screenOrbit( truth, entry ) !== 'none' : anyOrbit( truth );
    el.setAttribute( 'data-corner', tg.corner );
    // `size: "small"` (round 10): the toggle's three buttons each a toggleSize square (the 44 px touch target kept), 「돌려 보기」 on two
    // lines: 138 x 50 css px instead of 176 x 52, for a phone held sideways with no free spot of the full size
    el.setAttribute( 'data-size', tg.size === 'small' ? 'small' : 'normal' );
    // `concepts` (in the place in force): the 「개념도」 labels leave the toggle's stack for a fixed box of their own
    if ( tg.concepts ) { cbox.setAttribute( 'data-own', '' ); cbox.setAttribute( 'data-corner', tg.concepts.corner ); }
    else { cbox.removeAttribute( 'data-own' ); cbox.removeAttribute( 'data-corner' ); Object.assign( cbox.style, { top: '', bottom: '', left: '', right: '' } ); }
    // `info: "toggle"` (round 12, a compact place): 「설명」 sits in the toggle's own row, not a row further from it beside 「고정 시점으로」
    ( tg.info === 'toggle' ? head : bar ).appendChild( info );
    // `back` (round 12): the 「고정 시점으로」 / 「설명」 row leaves the toggle's stack for a fixed place of its own (like `concepts`)
    if ( tg.back ) { bar.setAttribute( 'data-own', '' ); bar.setAttribute( 'data-corner', tg.back.corner ); }
    else { bar.removeAttribute( 'data-own' ); bar.removeAttribute( 'data-corner' ); Object.assign( bar.style, { top: '', bottom: '', left: '', right: '' } ); }
    // `caption` (round 13): the 「돌려 보기」 caption leaves the toggle's stack for a fixed place of its own (like `back`)
    if ( capPlace() ) { capEl.setAttribute( 'data-own', '' ); capEl.setAttribute( 'data-corner', tg.caption.corner ); }
    else { capEl.removeAttribute( 'data-own' ); capEl.removeAttribute( 'data-corner' ); Object.assign( capEl.style, { top: '', bottom: '', left: '', right: '' } ); }
    applyPick();
    for ( const b of [ ...bar.children, info ] ) { b.style.maxWidth = ''; }
    bar.style.marginLeft = bar.style.marginRight = bar.style.marginBottom = '';
    fold();
    const ob = el.querySelector( '[data-m="orbit"]' );
    if ( ob ) { ob.hidden = !orbitHere; }
    placed = '';
  };
  applyScreen( null );
  let shownEntry = null; // the entry applyScreen last ran for (setScreen is called every frame and must do nothing when it did not change)

  /** The content-box room of a kit box: its padding and border widths (css px). @param {HTMLElement} x */
  const sideOf = x => { const cs = getComputedStyle( x ); return [ 'paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth' ].reduce( ( a, k ) => a + ( parseFloat( cs[ k ] ) || 0 ), 0 ); };
  /**
   * Where a place ({ corner, dx, dy, fraction?, anchor? }) puts a box in the display rectangle `rect` (client px): the CSS top / bottom /
   * left / right (null = auto). `size()` gives the box's [ width, height ] to keep an anchored place inside the display (null: not kept).
   */
  const spot = ( g, rect, boxOf, m, size ) => {
    const de = document.documentElement, [ vert, horiz ] = g.corner.split( '-' );
    const dx = g.dx || 0, dy = g.dy || 0, W = rect.right - rect.left, H = rect.bottom - rect.top;
    let top = vert === 'top' ? rect.top + m + dy : null, bottom = vert === 'bottom' ? de.clientHeight - rect.bottom + m + dy : null;
    let left = horiz === 'left' ? rect.left + m + dx : null, right = horiz === 'right' ? de.clientWidth - rect.right + m + dx : null;
    // `fraction: { x, y }`: the corner point sits at that fraction of the display (plus dx/dy), not in the display's corner
    if ( g.fraction ) {
      const px = rect.left + g.fraction.x * W, py = rect.top + g.fraction.y * H;
      top = vert === 'top' ? py + dy : null; bottom = vert === 'bottom' ? de.clientHeight - py + dy : null;
      left = horiz === 'left' ? px + dx : null; right = horiz === 'right' ? de.clientWidth - px + dx : null;
    }
    // `anchor: { node, place, gap }` (a screen's toggle): next to that node's box as the layout has it now (phone layouts move controls);
    // the corner's sides say which edge of the box the toggle aligns with. The box comes from the caller (`boxOf( nodeId )`, client px);
    // without one (the node is not there) the corner place above stands
    // `anchor: { nav: screens|brand|phet|home, place: left|right, gap }` (any toggle): only the horizontal place comes from that navigation-bar
    // part (the brand text, the screen icons), the vertical stays the corner's (fixed CSS px drift between 1024 and 1920 wide)
    const a = g.anchor && boxOf ? boxOf( g.anchor.nav ? { nav: g.anchor.nav } : g.anchor.node ) : null;
    if ( a ) {
      const gap = g.anchor.gap ?? m, p = g.anchor.place, navOnly = !!g.anchor.nav;
      if ( p === 'above' ) { top = null; bottom = de.clientHeight - a.top + gap + dy; } else if ( p === 'below' ) { bottom = null; top = a.bottom + gap + dy; }
      if ( p === 'left' ) { left = null; right = de.clientWidth - a.left + gap + dx; } else if ( p === 'right' ) { right = null; left = a.right + gap + dx; }
      if ( p === 'above' || p === 'below' ) { if ( horiz === 'left' ) { left = a.left + dx; right = null; } else { right = de.clientWidth - a.right + dx; left = null; } }
      else if ( !navOnly ) { if ( vert === 'top' ) { top = a.top + dy; bottom = null; } else { bottom = de.clientHeight - a.bottom + dy; top = null; } }
    }
    // an anchored place stays inside the display (the box may sit at its edge)
    if ( a && size ) {
      const [ w, h ] = size();
      if ( left !== null ) { left = Math.min( Math.max( left, rect.left ), rect.right - w ); } if ( right !== null ) { right = Math.min( Math.max( right, de.clientWidth - rect.right ), de.clientWidth - rect.left - w ); }
      if ( top !== null ) { top = Math.min( Math.max( top, rect.top ), rect.bottom - h ); } if ( bottom !== null ) { bottom = Math.min( Math.max( bottom, de.clientHeight - rect.bottom ), de.clientHeight - rect.top - h ); }
    }
    return { top, bottom, left, right, anchored: !!a };
  };
  const px = v => ( v === null ? 'auto' : `${v}px` );
  /**
   * The 「개념도」 labels in their own place (`concepts`): each as wide as `maxWidth` (the whole label, default the stacked labels' width)
   * and the room from its corner point to the far side of the display allow, the box kept inside the display and off the navigation bar.
   */
  const placeConcepts = ( cp, c0, rect, nav, m ) => {
    const de = document.documentElement;
    const room = c0.left !== null ? rect.right - c0.left - m : ( de.clientWidth - c0.right ) - rect.left - m;
    for ( const x of cbox.children ) { const side = sideOf( x ); x.style.maxWidth = `${Math.max( 0, Math.min( cp.maxWidth ?? EXTRA_MAX_WIDTH + side, room ) - side )}px`; x.style.marginLeft = x.style.marginRight = x.style.marginBottom = ''; }
    keepIn( cbox, c0, rect, nav );
  };
  /**
   * A box with a place of its own (the 「개념도」 labels' `concepts`, the back row's `back`) at its corner point `c0`, kept inside the display
   * and off the navigation bar (NAV_GAP above its top).
   */
  const keepIn = ( box, c0, rect, nav ) => {
    const de = document.documentElement, w = box.offsetWidth, h = box.offsetHeight;
    let { top, bottom, left, right } = c0;
    if ( left !== null ) { left = Math.min( Math.max( left, rect.left ), rect.right - w ); } if ( right !== null ) { right = Math.min( Math.max( right, de.clientWidth - rect.right ), de.clientWidth - rect.left - w ); }
    // the bottom edge the box may reach: the display's, or NAV_GAP above the navigation bar's top
    const floor = nav ? Math.min( rect.bottom, nav.top - NAV_GAP ) : rect.bottom;
    if ( top !== null ) { top = Math.min( Math.max( top, rect.top ), floor - h ); } if ( bottom !== null ) { bottom = Math.min( Math.max( bottom, de.clientHeight - floor ), de.clientHeight - rect.top - h ); }
    Object.assign( box.style, { top: px( top ), bottom: px( bottom ), left: px( left ), right: px( right ) } );
  };
  /**
   * The caption in its own place (`caption`, round 13): as wide as its `maxWidth` (whole box, default the stacked caption's width) and the
   * room from its corner point to the far side of the display allow (it wraps), kept inside the display and off the navigation bar.
   */
  const placeCaption = ( kp, k0, rect, nav, m ) => {
    const de = document.documentElement, side = sideOf( capEl );
    const room = k0.left !== null ? rect.right - k0.left - m : ( de.clientWidth - k0.right ) - rect.left - m;
    capEl.style.maxWidth = `${Math.max( 0, Math.min( kp.maxWidth ?? EXTRA_MAX_WIDTH + side, room ) - side )}px`;
    capEl.style.marginLeft = capEl.style.marginRight = capEl.style.marginBottom = capEl.style.marginTop = '';
    keepIn( capEl, k0, rect, nav );
  };
  /**
   * The toggle's place (CSS top / bottom / left / right, null = auto) with the toggle's own row (`.head`) inside the display rectangle
   * (round 13). A place that puts it past an edge by more than half a pixel is moved in, and noted once (V15 no-cover fails on the note
   * so that the scene author fixes the place).
   */
  const keepToggleIn = ( q, rect ) => {
    // the row's own size, not the one the viewport edge squeezes it to: a fixed box shrinks to the room left of it (energy-skate-park
    // 375x667: a place 12 px from the right edge measured 163 px wide, or 176 after another size, and the place depended on the size before)
    const was = { left: el.style.left, top: el.style.top, right: el.style.right, bottom: el.style.bottom };
    Object.assign( el.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto' } );
    const de = document.documentElement, w = head.offsetWidth, h = head.offsetHeight;
    Object.assign( el.style, was ); // place() sets the new place only when it changed
    if ( !w || !h ) { return q; }
    const past = [];
    const lim = ( v, lo, hi, sLo, sHi ) => {
      if ( v === null ) { return v; }
      if ( v > hi + 0.5 ) { past.push( [ sHi, v - hi ] ); v = hi; }
      if ( v < lo - 0.5 ) { past.push( [ sLo, lo - v ] ); v = lo; }
      return v;
    };
    const out = {
      left: lim( q.left, rect.left, rect.right - w, 'left', 'right' ), right: lim( q.right, de.clientWidth - rect.right, de.clientWidth - rect.left - w, 'right', 'left' ),
      top: lim( q.top, rect.top, rect.bottom - h, 'top', 'bottom' ), bottom: lim( q.bottom, de.clientHeight - rect.bottom, de.clientHeight - rect.top - h, 'bottom', 'top' )
    };
    const size = `${Math.round( rect.right - rect.left )}x${Math.round( rect.bottom - rect.top )}`;
    for ( const [ edge, by ] of past ) {
      note( `toggle place of screen ${current ? current.index : '-'} (${form}${placeMode === 'orbit' ? ', 돌려 보기' : ''}) puts the toggle ${Math.round( by )} px past the display's ${edge} edge at ${size}: kept inside (fix the place)` );
    }
    return out;
  };
  /** True for a kit box that is shown (a box with a place of its own is position: fixed, so it has no offsetParent). @param {HTMLElement} x */
  const isShown = x => !x.hidden && x.getClientRects().length > 0 && x.getBoundingClientRect().width > 0;
  const overlap = ( a, b ) => Math.min( a.right, b.right ) - Math.max( a.left, b.left ) > OVERLAP_PX && Math.min( a.bottom, b.bottom ) - Math.max( a.top, b.top ) > OVERLAP_PX;
  /**
   * Round 13: the boxes stacked by the toggle (the caption, the stacked 「개념도」 labels, a back row without a place) never run under a kit
   * box with a place of its own (`back`, `concepts`, `caption`): a stacked box that would overlap one moves on, away from the toggle, to
   * STACK_GAP past it, and the boxes after it with it (bsshs-laser 568x320 「돌려 보기」 with 「설명」 open: the caption above the toggle ran
   * under the 「고정 시점으로」 row placed beside it and half of it was hidden). Overlaps between the toggle and own places, or between own
   * places, are the place's to fix (V15 no-cover reports them).
   */
  /**
   * The open choices of a collapsed toggle, right beside the 「보기」 button (round 14: never at a place of their own, a menu that opened
   * 150 px away was not read as the button's). Each side (left, right, up, down; `collapse.side` picks one) puts the choices STACK_GAP off
   * the button, edge-aligned with it (the corner's edges) and slid along that edge to stay inside the display. Without a side the first
   * that lies inside the display, above the navigation bar and off the other kit boxes shown is used, in the order: toward the display's
   * inside, the other way, then vertically inside / outside (the 「고정 시점으로」 / 「설명」 buttons give way while the choices are open);
   * none fits: the first, kept inside the display.
   */
  const placePick = ( rect, nav ) => {
    if ( !tg.collapse || !pickOpen ) { return; }
    const pr = pick.getBoundingClientRect(), w = seg.offsetWidth, h = seg.offsetHeight, G = STACK_GAP, [ vert, horiz ] = tg.corner.split( '-' );
    const floor = nav ? Math.min( rect.bottom, nav.top - NAV_GAP ) : rect.bottom;
    const clamp = ( v, lo, hi ) => Math.min( Math.max( v, lo ), Math.max( lo, hi ) );
    const yAl = clamp( vert === 'top' ? pr.top : pr.bottom - h, rect.top, floor - h ), xAl = clamp( horiz === 'left' ? pr.left : pr.right - w, rect.left, rect.right - w );
    const at = { right: { left: pr.right + G, top: yAl }, left: { left: pr.left - G - w, top: yAl }, down: { left: xAl, top: pr.bottom + G }, up: { left: xAl, top: pr.top - G - h } };
    const inX = horiz === 'left' ? 'right' : 'left', inY = vert === 'top' ? 'down' : 'up';
    const order = typeof tg.collapse === 'object' && tg.collapse.side ? [ tg.collapse.side ] : [ inX, inX === 'left' ? 'right' : 'left', inY, inY === 'up' ? 'down' : 'up' ];
    const others = [ ...el.querySelectorAll( '.caption, .concept' ) ].filter( isShown ).map( x => x.getBoundingClientRect() );
    const fits = q => q.left >= rect.left - 0.5 && q.left + w <= rect.right + 0.5 && q.top >= rect.top - 0.5 && q.top + h <= floor + 0.5 &&
      !others.some( r => overlap( r, { left: q.left, top: q.top, right: q.left + w, bottom: q.top + h } ) );
    const q = at[ order.find( k => fits( at[ k ] ) ) || order[ 0 ] ];
    keepIn( seg, { top: q.top, bottom: null, left: q.left, right: null }, rect, nav );
    seg.setAttribute( 'data-side', order.find( k => at[ k ] === q ) );
  };
  const clearOwnBoxes = () => {
    const own = [ bar, cbox, capEl ].filter( b => b.hasAttribute( 'data-own' ) && isShown( b ) );
    if ( !own.length ) { return; }
    const down = getComputedStyle( el ).flexDirection === 'column', k = down ? 'marginTop' : 'marginBottom';
    for ( const it of [ ...el.children ].filter( c => c !== head && !c.hasAttribute( 'data-own' ) && isShown( c ) ) ) {
      for ( let i = 0; i <= own.length; i++ ) {
        const r = it.getBoundingClientRect(), hit = own.map( b => b.getBoundingClientRect() ).find( q => overlap( r, q ) );
        if ( !hit ) { break; }
        const by = down ? hit.bottom + STACK_GAP - r.top : r.bottom - ( hit.top - STACK_GAP );
        it.style[ k ] = `${( parseFloat( it.style[ k ] ) || 0 ) + Math.ceil( by )}px`;
      }
    }
  };

  let lastConcepts = '';
  const act = e => {
    const b = e.target.closest && e.target.closest( 'button' );
    if ( !b ) { return; }
    if ( b.hasAttribute( 'data-back' ) ) { resetView(); }
    else if ( b.hasAttribute( 'data-info' ) ) { infoOpen = !infoOpen; if ( infoOpen ) { page = 0; showPage(); } fold(); placed = ''; }
    else if ( b.hasAttribute( 'data-page' ) ) {
      const had = document.activeElement === b; // hiding the label drops its focus: the keyboard's focus goes on to the label shown
      page = ( page + 1 ) % Math.max( 1, cbox.children.length ); showPage(); placed = ''; // round 14: the pages may hold the caption too
      if ( had ) { cbox.children[ page ].focus( { preventScroll: true } ); }
    }
    else if ( b.hasAttribute( 'data-pick' ) ) {
      pickOpen = !pickOpen; applyPick(); placed = '';
      if ( pickOpen ) { const on = seg.querySelector( 'button[aria-pressed=true]' ) || seg.querySelector( 'button' ); if ( on ) { on.focus( { preventScroll: true } ); } }
    }
    else if ( b.dataset.m ) { const inSeg = seg.contains( document.activeElement ); setMode( b.dataset.m ); closePick( inSeg ); }
  };
  el.addEventListener( 'pointerdown', e => { act( e ); e.preventDefault(); e.stopPropagation(); } );
  el.addEventListener( 'click', e => { if ( e.detail === 0 ) { act( e ); } } );
  // round 14: the Escape that closes the choices goes no further (the 돌려 보기 Escape of input.mjs, on window, left 「돌려 보기」 as well)
  el.addEventListener( 'keydown', e => { if ( e.key === 'Escape' && pickOpen ) { e.stopPropagation(); closePick( true ); } } );
  // a tap outside the kit closes the open choices (the press itself goes on to the sim: not stopped)
  // (round 15: in 「돌려 보기」 the orbit input stops a press it takes on window, before this listener: it closes them through closeOutside)
  const outside = e => { if ( pickOpen && !el.contains( e.target ) ) { closePick( false ); return true; } return false; };
  document.addEventListener( 'pointerdown', outside, true );

  return {
    el,
    /** Which screen entry (a truth.screens row, or null) the toggle is for: its 「돌려 보기」 button and corner. @param {any} entry */
    setScreen( entry ) { if ( entry !== shownEntry ) { shownEntry = entry; applyScreen( entry ); } },
    /** True when the 「돌려 보기」 button is offered on the current screen. */
    get orbitOffered() { return orbitHere; },
    /** Round 15: a press outside the kit closes the open 「보기」 choices; true when it did (the orbit input then swallows the press). @param {Event} e */
    closeOutside: e => outside( e ),
    /**
     * Puts the toggle in its corner of the PhET display rectangle (client pixels), margin and `toggle.dx`/`dy` inward.
     * Without a drawer the display is the whole window, which gives the same place as a window-anchored toggle.
     * @param {{ left: number, top: number, right: number, bottom: number }} rect
     */
    place( rect, nav = null, boxOf = null ) {
      lastPlace = [ rect, nav, boxOf ];
      const f = placeForm( { width: rect.right - rect.left, height: rect.bottom - rect.top } );
      if ( f !== form ) { form = f; applyScreen( current ); }
      const m = tokens.scene.view.toggleMargin, de = document.documentElement;
      let { top, bottom, left, right, anchored } = spot( tg, rect, boxOf, m, () => [ el.offsetWidth || 0, el.offsetHeight || 0 ] );
      // round 13: a corner / fraction place that puts the TOGGLE (its own row) past an edge of the display is kept inside it and noted
      // (energy-skate-park screen 2 568x320 「돌려 보기」: fraction x 0 with dx -6, the toggle 6 px off the left edge). An anchored place is
      // kept inside by spot() (the anchor node may lie at the edge: no note)
      if ( !anchored ) { ( { top, bottom, left, right } = keepToggleIn( { top, bottom, left, right }, rect ) ); }
      // the 「개념도」 labels' own place (`concepts`): its corner point before the box is measured (the key below follows it)
      const cp = tg.concepts || null, c0 = cp ? spot( cp, rect, boxOf, m, null ) : null;
      // the back row's own place (`back`, round 12): its corner point likewise
      const bp = tg.back || null, b0 = bp ? spot( bp, rect, boxOf, m, null ) : null;
      // the caption's own place (`caption`, round 13): its corner point likewise
      const kp = capPlace(), k0 = kp ? spot( kp, rect, boxOf, m, null ) : null;
      // the caption, the back button and the concept labels stay inside the display and off the navigation bar: they are as wide as the
      // room beside the toggle allows, and (CSS) they stack on the side of the toggle that points into the display
      // a toggle placed partly outside the display (negative dx) keeps its extras inside it: they are inset by the overhang (round 13: the
      // toggle itself is kept inside now, keepToggleIn, so the overhang is 0 unless the display is narrower than the toggle row)
      const onLeft = left !== null;
      const inset = onLeft ? Math.max( 0, rect.left - left ) : Math.max( 0, ( de.clientWidth - right ) - rect.right );
      const roomX = Math.max( 0, onLeft ? rect.right - left - inset - m : de.clientWidth - right - inset - rect.left - m );
      const beside = tg.extras === 'beside';
      const key = [ top, bottom, left, right, roomX, nav ? Math.round( nav.top ) : '', beside ? 'b' : 's', ...( c0 ? [ c0.top, c0.bottom, c0.left, c0.right ] : [] ), ...( b0 ? [ 'k', b0.top, b0.bottom, b0.left, b0.right ] : [] ), ...( k0 ? [ 'c', k0.top, k0.bottom, k0.left, k0.right ] : [] ) ].map( v => ( typeof v === 'number' ? Math.round( v ) : v ) ).join( ',' );
      if ( key === placed ) { return; }
      placed = key;
      Object.assign( el.style, { top: px( top ), bottom: px( bottom ), left: px( left ), right: px( right ) } );
      if ( cp ) { placeConcepts( cp, c0, rect, nav, m ); }
      if ( bp ) { keepIn( bar, b0, rect, nav ); }
      if ( kp ) { placeCaption( kp, k0, rect, nav, m ); }
      // `extras: "beside"`: the caption, back button and concept labels sit in a row beside the toggle (into the display), not stacked
      // over it (a toggle just above the navigation bar whose stack would cover controls)
      el.setAttribute( 'data-extras', beside ? 'beside' : 'stacked' );
      // max-width is the content box (as the CSS has it): the room left over is for content, padding and border together. In a row an
      // extra may take the whole room: one too wide to sit beside the toggle wraps onto a line of its own (not into two short lines)
      // `maxWidth` of the place (round 10): the widest the caption and the stacked 「개념도」 labels may be (whole box, css px); they wrap
      // onto more lines (the open 「설명」 block of a compact place included). The back and 「설명」 buttons keep their width
      const cap = tg.maxWidth ?? null;
      for ( const x of el.querySelectorAll( BY_TOGGLE ) ) {
        const side = sideOf( x ), wraps = cap !== null && ( x.classList.contains( 'caption' ) || x.classList.contains( 'concept' ) );
        x.style.maxWidth = `${Math.max( 0, Math.min( wraps ? cap - side : EXTRA_MAX_WIDTH, roomX - side ) )}px`;
        // the inset goes on the box in the stack (the back / 설명 row as a whole)
        const box = x.parentElement.classList.contains( 'bar' ) ? x.parentElement : x;
        box.style.marginLeft = onLeft && inset && !beside ? `${inset}px` : ''; box.style.marginRight = !onLeft && inset && !beside ? `${inset}px` : '';
        x.style.marginBottom = '';
      }
      for ( const c of el.children ) { c.style.marginBottom = ''; if ( c !== head ) { c.style.marginTop = ''; } } // the flex items' lift (beside, below; round 13: clear of an own box)
      head.style.marginTop = '';
      if ( beside ) {
        // the row runs into the display from the toggle's side and wraps away from the toggle's edge (up for a bottom toggle) within the
        // room; an extra of the toggle's line at the bottom edge lifts clear of the navigation bar
        el.style.flexDirection = onLeft ? 'row' : 'row-reverse';
        el.style.flexWrap = bottom !== null ? 'wrap-reverse' : 'wrap';
        el.style.maxWidth = `${roomX + inset}px`;
        // the items line up on the toggle's edge: flex-start is the cross START, which wrap-reverse makes the BOTTOM of the line (round 11:
        // flex-end put a bottom toggle's caption at the TOP of its line, and the lift below then pushed the toggle itself up, 34 px on
        // bsshs-semiconductor at 1280x720, while the caption stayed)
        el.style.alignItems = 'flex-start';
        if ( nav ) {
          // the lift goes on the FLEX ITEM (the back / 설명 row as a whole, the stacked labels' box), not on a button inside it (round 11: a
          // margin on .back inside .bar lifted nothing); the toggle keeps its place
          const items = [ ...new Set( [ ...el.querySelectorAll( BY_TOGGLE ) ].filter( x => !x.hidden && x.offsetParent !== null ).map( x => {
            let it = x;
            while ( it.parentElement && it.parentElement !== el ) { it = it.parentElement; }
            return it;
          } ) ) ];
          const over = items.map( it => it.getBoundingClientRect().bottom - nav.top );
          items.forEach( ( it, i ) => { if ( over[ i ] > 0 ) { it.style.marginBottom = `${Math.ceil( over[ i ] )}px`; } } );
        }
        placePick( rect, nav );
        return;
      }
      el.style.alignItems = ''; el.style.flexWrap = ''; el.style.maxWidth = '';
      // a top-corner toggle near the bottom (or a bottom one near the top) would push its extras out of the display: flip the stacking side
      const floor = nav ? Math.min( rect.bottom, nav.top ) : rect.bottom;
      const below = top !== null ? floor - ( top + el.offsetHeight ) : null, above = bottom !== null ? ( de.clientHeight - bottom - el.offsetHeight ) - rect.top : null;
      const flip = ( below !== null && below < 0 ) ? 'column-reverse' : ( above !== null && above < 0 ) ? 'column' : '';
      el.style.flexDirection = flip;
      // round 12: the flip keeps the TOGGLE where its place puts it and only the stack changes side. The box is anchored at the toggle's
      // edge instead of the place's: kept at its bottom, a bottom-corner box flipped to 'column' grew upward from that bottom and pushed
      // the toggle off the display (quantum-measurement screen 1 568x320 「돌려 보기」: seg top -34); a top-corner one pushed it down
      if ( flip ) {
        const rowH = head.offsetHeight; // the toggle's row
        if ( flip === 'column' ) { el.style.top = px( de.clientHeight - bottom - rowH ); el.style.bottom = 'auto'; }
        else { el.style.bottom = px( de.clientHeight - top - rowH ); el.style.top = 'auto'; }
      }
      // a bottom-corner toggle that sits on the navigation bar (dy below its height): its extras stack above the bar, not on it
      if ( nav && getComputedStyle( el ).flexDirection === 'column-reverse' ) {
        const low = Math.max( -Infinity, ...[ ...el.querySelectorAll( BY_TOGGLE ) ].filter( x => !x.hidden && x.offsetParent !== null ).map( x => x.getBoundingClientRect().bottom ) );
        if ( low > nav.top ) { head.style.marginTop = `${Math.ceil( low - nav.top )}px`; }
      }
      clearOwnBoxes();
      placePick( rect, nav );
    },
    /**
     * Round 19 (for the 수업 서랍's open button, which keeps one place per screen and size): the client boxes the kit's own boxes take in
     * EVERY state of this screen and size, measured by laying the UI out for each and putting it back, all within this call (nothing is
     * painted in between): each mode offered here (「고정」, 「돌려 보기」, 「2D」) with 「설명」 folded and unfolded (each page of the paged
     * labels) and the 「보기」 choices closed and open. The kit's real state is unchanged afterwards (its DOM attributes did change and
     * change back: a MutationObserver sees records). [] when the toggle is not shown or not placed yet.
     * @returns {{ left: number, top: number, right: number, bottom: number }[]}
     */
    everyState() {
      if ( el.hidden || !lastPlace ) { return []; }
      const save = { infoOpen, pickOpen, page };
      const out = [], seen = new Set();
      const take = () => {
        for ( const x of el.querySelectorAll( '.seg, .pick, .back, .info, .caption, .concept' ) ) {
          if ( x.hidden || !x.getClientRects().length ) { continue; }
          const q = x.getBoundingClientRect();
          const k = [ q.left, q.top, q.right, q.bottom ].map( Math.round ).join( ',' );
          if ( q.width > 0 && q.height > 0 && !seen.has( k ) ) { seen.add( k ); out.push( { left: q.left, top: q.top, right: q.right, bottom: q.bottom } ); }
        }
      };
      const lay = () => { placed = ''; this.place( ...lastPlace ); };
      try {
        for ( const m of [ 'fixed', ...( orbitHere ? [ 'orbit' ] : [] ), 'flat' ] ) {
          modeTried = m;
          for ( const open of [ false, true ] ) {
            for ( const pk of [ false, true ] ) {
              infoOpen = open; pickOpen = pk; page = 0;
              applyScreen( current ); // the mode's own place (toggle.orbit), the pick state, the fold
              if ( open && !infoOpen ) { continue; } // nothing to unfold here
              if ( pk && !pickOpen ) { continue; } // no 「보기」 button here
              showPage(); lay(); take();
              for ( let k = 1; open && paged && k < cbox.children.length; k++ ) { page = k; showPage(); lay(); take(); }
            }
          }
        }
      }
      finally {
        modeTried = null;
        ( { infoOpen, pickOpen, page } = save );
        applyScreen( current ); showPage(); lay();
      }
      return out;
    },
    sync() {
      const mode = getMode();
      el.querySelectorAll( '.seg button' ).forEach( b => b.setAttribute( 'aria-pressed', String( b.dataset.m === mode ) ) );
      applyPick();
      if ( mode !== 'orbit' ) { infoOpen = false; } // a folded caption opens again only by a press, in 「돌려 보기」
      if ( ( mode === 'orbit' ) !== ( placeMode === 'orbit' ) ) { applyScreen( current ); } else { fold(); } // 「돌려 보기」 has its own place (`toggle.orbit`)
      placed = ''; // the box changed height: fit it again on the next place()
    },
    /** The 「개념도」 labels of the quantities a scene draws as a concept diagram on this screen (truth.json derived[].concept, derived[].screen). @param {string[]} list */
    setConcepts( list ) {
      const key = list.join( '|' );
      if ( key === lastConcepts ) { return; }
      lastConcepts = key;
      conceptList = list.slice();
      if ( page >= conceptList.length ) { page = 0; }
      renderConcepts();
      fold();
      placed = '';
    },
    /** Hide the toggle (home screen, a screen without a scene, no WebGL). @param {boolean} on */
    show( on ) { el.hidden = !on; },
    dispose() { document.removeEventListener( 'pointerdown', outside, true ); el.remove(); style.remove(); }
  };
}
