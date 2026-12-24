// Class drawer runtime, inlined into a built sim by drawer/inject.mjs (classic script, after core.js).
// Reads its data from <script type="application/json" id="bsshs-drawer-data"> and exposes
// window.bsshsDrawer (register + a small test API). The UI lives in an open shadow root on a
// zero-size fixed host, so with the drawer closed the sim's layout and pixels are untouched except
// for the open button. Pointer/key events inside the drawer never reach the sim.
// Every design value is a --bsshs-* CSS variable (theme/tokens.json); canvas colors are read from them.
( function() {
  'use strict';
  const C = window.BsshsDrawerCore;
  const dataEl = document.getElementById( 'bsshs-drawer-data' );
  if ( !C || !dataEl ) { return; }
  const DATA = JSON.parse( dataEl.textContent );
  const SIM = DATA.simId;
  const DEF = DATA.drawer;
  const M = DEF.measurements;
  const VERSION = DEF.schemaVersion;
  const KEY = C.storageKey( SIM, VERSION );
  const LAYOUT = DATA.layout;
  const G = LAYOUT.graph;
  const COLS = C.columnsFor( M );
  const TABS = [ [ 'log', '측정' ], [ 'graphs', '그래프' ], [ 'lessons', '공식' ] ];
  /** Portrait phones get the bottom sheet; landscape phones and everything wider get the side panel. */
  const SHEET_QUERY = `(max-width: ${LAYOUT.sheetMaxWidthPx}px) and (orientation: portrait)`;

  // ------------------------------------------------------------------ storage
  const mem = new Map();
  const persistent = ( () => {
    try { const k = 'bsshs:probe'; localStorage.setItem( k, '1' ); localStorage.removeItem( k ); return true; }
    catch ( e ) { return false; }
  } )();
  const store = {
    get: k => ( persistent ? localStorage.getItem( k ) : ( mem.has( k ) ? mem.get( k ) : null ) ),
    set: ( k, v ) => { if ( persistent ) { try { localStorage.setItem( k, v ); return; } catch ( e ) { /* quota: keep in memory */ } } mem.set( k, v ); },
    remove: k => { if ( persistent ) { localStorage.removeItem( k ); } mem.delete( k ); },
    keys: () => ( persistent ? Object.keys( localStorage ) : [ ...mem.keys() ] )
  };

  /** @param {string} key @returns {{ version: number, measurements: object[], rows: object[] }|null} */
  function readLog( key ) {
    try {
      const v = JSON.parse( store.get( key ) || 'null' );
      return v && Array.isArray( v.rows ) ? v : null;
    }
    catch ( e ) { return null; }
  }
  const log = readLog( KEY ) || { simId: SIM, version: VERSION, measurements: M, rows: [] };
  log.measurements = M;
  const saveLog = () => {
    if ( log.rows.length ) { store.set( KEY, JSON.stringify( { simId: SIM, version: VERSION, measurements: M, rows: log.rows } ) ); }
    else { store.remove( KEY ); }
  };

  /** Logs of this sim stored under another definition version (never mixed into the current table). */
  function legacyLogs() {
    const out = [];
    for ( const k of store.keys() ) {
      const p = C.parseStorageKey( k );
      if ( !p || p.simId !== SIM || p.version === VERSION ) { continue; }
      const l = readLog( k );
      if ( !l || !l.rows.length ) { store.remove( k ); continue; }
      out.push( { key: k, version: p.version, log: l } );
    }
    return out.sort( ( a, b ) => a.version - b.version );
  }

  // ------------------------------------------------------------------ sim helpers (for adapters)
  /** A string, or the value of a Property holding one. */
  const textOf = n => ( n && typeof n === 'object' && 'value' in n ? n.value : n );
  const helpers = {
    sim: () => ( window.phet && window.phet.joist && window.phet.joist.sim ) || null,
    /**
     * The selected screen (the home screen included) on every joist generation of the 68 builds:
     * selectedScreenProperty (newer), screenProperty (2019-2021), or screenIndexProperty +
     * showHomeScreenProperty (older; there the home screen is not in sim.screens).
     */
    screen() {
      const s = helpers.sim();
      if ( !s ) { return null; }
      if ( s.selectedScreenProperty ) { return s.selectedScreenProperty.value || null; }
      if ( s.screenProperty ) { return s.screenProperty.value || null; }
      if ( s.screenIndexProperty && s.screens ) {
        if ( s.homeScreen && s.showHomeScreenProperty && s.showHomeScreenProperty.value ) { return s.homeScreen; }
        return s.screens[ s.screenIndexProperty.value ] || null;
      }
      return null;
    },
    model() { const sc = helpers.screen(); return ( sc && ( sc.model || sc._model ) ) || null; },
    isHomeScreen() { const s = helpers.sim(); return !!( s && s.homeScreen && helpers.screen() === s.homeScreen ); },
    /** Korean name of the selected screen, bidi marks removed; a screen without a name of its own (single-screen sims) is called by the sim's name. */
    screenName() {
      const sc = helpers.screen();
      if ( !sc ) { return ''; }
      if ( helpers.isHomeScreen() ) { return '홈 화면'; }
      const own = C.cleanName( textOf( sc.nameProperty !== undefined ? sc.nameProperty : sc.name ) );
      if ( own ) { return own; }
      const s = helpers.sim();
      return C.cleanName( textOf( s.simNameProperty !== undefined ? s.simNameProperty : s.name ) );
    },
    cleanName: C.cleanName
  };

  // ------------------------------------------------------------------ state
  let adapter = null;
  let host = null;
  let shadow = null;
  let ui = null;
  let isOpen = false;
  let tab = 'log';
  let liveTimer = null;
  const free = { x: M[ 0 ] ? M[ 0 ].key : '', y: M[ 1 ] ? M[ 1 ].key : ( M[ 0 ] ? M[ 0 ].key : '' ), fit: true };

  /** The units the sim shows its quantities in now ({ key: unit }), from the adapter's optional displayUnits(); {} without one. */
  function unitsNow() {
    if ( !adapter || typeof adapter.displayUnits !== 'function' ) { return {}; }
    try { const u = adapter.displayUnits(); return u && typeof u === 'object' ? u : {}; }
    catch ( e ) { return {}; }
  }
  let shownUnits = {};

  function readNow() {
    if ( !adapter ) { return C.sanitizeValues( M, null ); }
    try { return C.sanitizeValues( M, adapter.read() ); }
    catch ( e ) { console.warn( 'bsshsDrawer: adapter.read() failed', e ); return C.sanitizeValues( M, null ); }
  }
  function screenNow() {
    try { return C.cleanName( adapter && adapter.screenName ? adapter.screenName() : helpers.screenName() ); }
    catch ( e ) { return ''; }
  }

  // ------------------------------------------------------------------ DOM helpers
  /**
   * @param {string} tag
   * @param {Record<string, any>|null} [attrs]
   * @param {...any} kids
   */
  function h( tag, attrs, ...kids ) {
    const el = document.createElement( tag );
    for ( const [ k, v ] of Object.entries( attrs || {} ) ) {
      if ( v === null || v === undefined || v === false ) { continue; }
      if ( k === 'class' ) { el.className = v; }
      else if ( k === 'text' ) { el.textContent = v; }
      else if ( k.startsWith( 'on' ) ) { el.addEventListener( k.slice( 2 ), v ); }
      else if ( k.startsWith( 'data-' ) || k.startsWith( 'aria-' ) || k === 'role' || k === 'type' || k === 'hidden' || k === 'value' || k === 'for' || k === 'id' ) { el.setAttribute( k, v === true ? '' : v ); }
      else { el[ k ] = v; }
    }
    for ( const kid of kids.flat( Infinity ) ) {
      if ( kid === null || kid === undefined || kid === false ) { continue; }
      el.appendChild( typeof kid === 'string' ? document.createTextNode( kid ) : kid );
    }
    return el;
  }
  const cssVar = name => ( host ? getComputedStyle( host ).getPropertyValue( name ).trim() : '' );
  const withUnit = ( v, unit ) => ( unit ? `${C.displayNumber( v )} ${unit}` : C.displayNumber( v ) );

  function download( name, blob ) {
    const a = h( 'a', { download: name, href: URL.createObjectURL( blob ) } );
    shadow.appendChild( a );
    a.click();
    setTimeout( () => { URL.revokeObjectURL( a.href ); a.remove(); }, 1000 );
  }
  const csvBlob = text => new Blob( [ text ], { type: 'text/csv;charset=utf-8' } );

  // ------------------------------------------------------------------ graphs
  function graphSpec( id ) {
    if ( id === 'free' ) {
      const x = COLS.find( c => c.id === free.x ) || COLS[ 0 ];
      const y = COLS.find( c => c.id === free.y ) || COLS[ 0 ];
      return { id: 'free', title: '자유 그래프', x, ys: [ y ], fit: free.fit };
    }
    const g = DEF.graphs.find( q => q.id === id );
    if ( !g ) { return null; }
    const col = key => COLS.find( c => c.id === key );
    return { id: g.id, title: g.title, x: col( g.x ), ys: ( Array.isArray( g.y ) ? g.y : [ g.y ] ).map( col ), fit: g.fit === 'linear' };
  }

  function computeSeries( spec, screen ) {
    return spec.ys.map( y => {
      const pts = C.seriesPoints( log.rows, spec.x, y, M, screen || null );
      return { col: y, points: pts, fit: spec.fit ? C.linearFit( pts ) : null };
    } );
  }

  const slopeUnit = C.slopeUnit;
  function fitLines( spec, series ) {
    return series.filter( s => s.fit ).map( s =>
      `${s.col.label}: 기울기 = ${withUnit( s.fit.slope, slopeUnit( s.col.unit, spec.x.unit ) )}, 절편 = ${withUnit( s.fit.intercept, s.col.unit )}` +
      ( s.fit.r2 === null ? '' : `, R² = ${s.fit.r2.toFixed( 4 )}` ) );
  }

  // @canvas:begin  (no numeric design constant here: sizes and ratios come from theme/tokens.json drawer.graph)
  /**
   * Graph text sizes in CSS px. The floor is font.sizes.graphMin, or font.sizes.largeScreenBody from
   * breakpoint.large up, so every canvas label stays readable on whiteboards.
   * @param {number} w - canvas CSS width
   */
  function graphFonts( w ) {
    const wide = window.matchMedia( `(min-width: ${LAYOUT.wideMinWidthPx}px)` ).matches;
    const floor = Number.parseFloat( cssVar( wide ? '--bsshs-font-size-large-screen-body' : '--bsshs-font-size-graph-min' ) ) || 0;
    const fs = Math.max( floor, w * G.textPerWidth );
    const at = scale => Math.max( floor, fs * scale );
    return { fs, title: at( G.titleScale ), tick: at( G.tickScale ), label: at( G.labelScale ) };
  }

  /**
   * Splits `text` into lines no wider than `width` at the current ctx.font (at spaces, or inside a word
   * that alone is too wide). With `maxLines`, the last kept line ends in an ellipsis when text is cut.
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} text
   * @param {number} width
   * @param {number} [maxLines]
   * @returns {string[]}
   */
  function wrapText( ctx, text, width, maxLines ) {
    const fits = s => ctx.measureText( s ).width <= width;
    const lines = [];
    let cur = '';
    for ( const word of String( text ).split( /(?<=\s)/ ) ) {
      if ( fits( ( cur + word ).trimEnd() ) ) { cur += word; continue; }
      if ( cur.trim() ) { lines.push( cur.trimEnd() ); }
      cur = '';
      if ( fits( word.trimEnd() ) ) { cur = word; continue; }
      for ( const ch of word ) {
        if ( cur && !fits( cur + ch ) ) { lines.push( cur ); cur = ''; }
        cur += ch;
      }
    }
    if ( cur.trim() ) { lines.push( cur.trimEnd() ); }
    if ( maxLines && lines.length > maxLines ) {
      lines.length = maxLines;
      let last = lines[ maxLines - 1 ];
      while ( last && !fits( `${last}…` ) ) { last = last.slice( 0, -1 ); }
      lines[ maxLines - 1 ] = `${last}…`;
    }
    return lines.length ? lines : [ '' ];
  }

  /** @param {{x0:number,y0:number,x1:number,y1:number}} a @param {{x0:number,y0:number,x1:number,y1:number}} b */
  const boxesMeet = ( a, b ) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

  /**
   * Draws one graph into a canvas (CSS size w × h, device pixel ratio dpr). Every text is measured and laid
   * out so that nothing is clipped by the canvas or overlaps another text: the axis titles stay horizontal (the y
   * title above the plot's left edge, the x title under the tick labels) and wrap to drawer.graph.labelMaxLines
   * lines, the margins grow to hold them, and tick labels that would collide are skipped. Without data the empty
   * plot is drawn with a hint in its middle. With `grow`, the canvas gets taller when the plot would get smaller
   * than half its usual height; `title: false` leaves the title out (the page shows it as a heading).
   * Returns the CSS height used.
   * @param {HTMLCanvasElement} canvas
   * @param {object} spec
   * @param {object[]} series
   * @param {{ w: number, h: number, dpr: number, grow?: boolean, title?: boolean }} size
   * @returns {number}
   */
  function drawGraph( canvas, spec, series, size ) {
    const { w, dpr } = size;
    const ctx = canvas.getContext( '2d' );
    const col = {
      bg: cssVar( '--bsshs-color-surface' ), text: cssVar( '--bsshs-color-text' ), muted: cssVar( '--bsshs-color-text-muted' ),
      grid: cssVar( '--bsshs-color-border' ), axis: cssVar( '--bsshs-color-border-strong' )
    };
    const palette = [ '--bsshs-color-accent', '--bsshs-color-warning', '--bsshs-color-success', '--bsshs-color-danger', '--bsshs-color-accent-soft-text' ].map( cssVar );
    const fam = cssVar( '--bsshs-font-sans' );
    const F = graphFonts( w );
    const fs = F.fs;
    const font = ( px, bold ) => `${bold ? 'bold ' : ''}${px}px ${fam}`;
    const lineH = px => px * G.lineGap;
    const gap = fs * G.gap;
    const inset = fs * G.inset;
    const maxW = w - inset * 2;

    // ---- measure first (measureText does not depend on the canvas size)
    ctx.font = font( F.title, true );
    const titleLines = size.title === false ? [] : wrapText( ctx, spec.title, maxW );
    const titleBottom = titleLines.length ? gap + titleLines.length * lineH( F.title ) : 0;
    ctx.font = font( F.tick );
    const fitLines0 = fitLines( spec, series ).flatMap( t => wrapText( ctx, t, maxW ) );
    const row = lineH( F.tick );
    ctx.font = font( F.label );
    const xLines = wrapText( ctx, spec.x.label, maxW, G.labelMaxLines );
    const yText = series.length === 1 ? series[ 0 ].col.label : series.map( s => s.col.label ).join( ' · ' );
    const yLines = wrapText( ctx, yText, maxW, G.labelMaxLines );
    const yTop = titleBottom + gap;
    const yBottom = yTop + yLines.length * lineH( F.label );
    const pad = {
      t: Math.max( fs * G.padTop, yBottom + gap + F.tick / 2 ),
      r: fs * G.padRight,
      b: Math.max( fs * G.padBottom, fs * G.axisLabelGap + xLines.length * lineH( F.label ) + gap ) + fitLines0.length * row
    };
    const minPlot = w * G.aspect / 2;
    const ht = size.grow ? Math.max( size.h, pad.t + pad.b + minPlot ) : size.h;
    const ph = ht - pad.t - pad.b;
    const all = series.flatMap( s => s.points );

    canvas.width = Math.round( w * dpr );
    canvas.height = Math.round( ht * dpr );
    ctx.setTransform( dpr, 0, 0, dpr, 0, 0 );
    ctx.fillStyle = col.bg;
    ctx.fillRect( 0, 0, w, ht );
    ctx.fillStyle = col.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font( F.title, true );
    titleLines.forEach( ( t, i ) => ctx.fillText( t, inset, gap + i * lineH( F.title ) ) );
    /** Boxes of the texts drawn so far (tick labels that would meet one of them are skipped). */
    const placed = titleLines.length ? [ { x0: inset, y0: gap, x1: w - inset, y1: titleBottom } ] : [];
    if ( ph <= 0 ) { return ht; }

    const range = vals => {
      let lo = Math.min( ...vals ), hi = Math.max( ...vals );
      if ( lo === hi ) { const d = Math.abs( lo ) || 1; lo -= d / 2; hi += d / 2; }
      const m = ( hi - lo ) * G.rangePad;
      return [ lo - m, hi + m ];
    };
    const [ x0, x1 ] = all.length ? range( all.map( p => p.x ) ) : [ 0, 1 ];
    const [ y0, y1 ] = all.length ? range( all.map( p => p.y ) ) : [ 0, 1 ];

    // y title (horizontal, above the plot's left edge) and y tick labels decide the left margin.
    ctx.font = font( F.label );
    ctx.fillStyle = col.text;
    yLines.forEach( ( t, i ) => ctx.fillText( t, inset, yTop + i * lineH( F.label ) ) );
    placed.push( { x0: inset, y0: yTop, x1: w - inset, y1: yBottom } );
    ctx.font = font( F.tick );
    const yTicks = C.niceTicks( y0, y1, G.tickCount ).map( t => ( { t, s: C.formatNumber( t ), wd: ctx.measureText( C.formatNumber( t ) ).width } ) );
    const tickW = Math.max( 0, ...yTicks.map( y => y.wd ) );
    pad.l = Math.max( fs * G.padLeft, inset + tickW + gap * 2 );
    const pw = w - pad.l - pad.r;
    const X = v => pad.l + ( v - x0 ) / ( x1 - x0 ) * pw;
    const Y = v => pad.t + ph - ( v - y0 ) / ( y1 - y0 ) * ph;

    ctx.lineWidth = G.gridLineWidth;
    ctx.fillStyle = col.muted;
    for ( const y of yTicks ) {
      ctx.strokeStyle = col.grid; ctx.beginPath(); ctx.moveTo( pad.l, Y( y.t ) ); ctx.lineTo( pad.l + pw, Y( y.t ) ); ctx.stroke();
      const box = { x0: pad.l - gap - y.wd, y0: Y( y.t ) - F.tick / 2, x1: pad.l - gap, y1: Y( y.t ) + F.tick / 2 };
      if ( placed.some( b => boxesMeet( b, box ) ) ) { continue; }
      placed.push( box );
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText( y.s, pad.l - gap, Y( y.t ) );
    }
    for ( const t of C.niceTicks( x0, x1, G.tickCount ) ) {
      ctx.strokeStyle = col.grid; ctx.beginPath(); ctx.moveTo( X( t ), pad.t ); ctx.lineTo( X( t ), pad.t + ph ); ctx.stroke();
      const s = C.formatNumber( t );
      const wd = ctx.measureText( s ).width;
      const box = { x0: X( t ) - wd / 2 - gap / 2, y0: pad.t + ph + gap, x1: X( t ) + wd / 2 + gap / 2, y1: pad.t + ph + gap + F.tick };
      if ( box.x0 < 0 || box.x1 > w || placed.some( b => boxesMeet( b, box ) ) ) { continue; }
      placed.push( box );
      ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText( s, X( t ), pad.t + ph + gap );
    }
    // the two axes (no box around the plot)
    ctx.strokeStyle = col.axis;
    ctx.beginPath(); ctx.moveTo( pad.l, pad.t ); ctx.lineTo( pad.l, pad.t + ph ); ctx.lineTo( pad.l + pw, pad.t + ph ); ctx.stroke();

    // x title under the tick labels, each line centred on the plot but kept inside the canvas.
    ctx.fillStyle = col.text;
    ctx.font = font( F.label );
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xLines.forEach( ( t, i ) => {
      const half = ctx.measureText( t ).width / 2;
      const cx = Math.min( w - inset - half, Math.max( inset + half, pad.l + pw / 2 ) );
      ctx.fillText( t, cx, pad.t + ph + fs * G.axisLabelGap + i * lineH( F.label ) );
    } );

    ctx.save();
    ctx.beginPath(); ctx.rect( pad.l, pad.t, pw, ph ); ctx.clip();
    series.forEach( ( s, i ) => {
      const c = palette[ i % palette.length ];
      ctx.fillStyle = c;
      ctx.strokeStyle = c;
      if ( s.fit ) {
        ctx.setLineDash( G.dash.map( d => d * fs ) ); ctx.lineWidth = G.lineWidth;
        ctx.beginPath(); ctx.moveTo( X( x0 ), Y( s.fit.slope * x0 + s.fit.intercept ) ); ctx.lineTo( X( x1 ), Y( s.fit.slope * x1 + s.fit.intercept ) ); ctx.stroke();
        ctx.setLineDash( [] ); ctx.lineWidth = G.gridLineWidth;
      }
      // points: a filled dot with a ring in the card colour, so close points stay apart
      ctx.lineWidth = G.lineWidth;
      for ( const p of s.points ) {
        ctx.beginPath(); ctx.arc( X( p.x ), Y( p.y ), fs * G.markerScale, 0, Math.PI * 2 );
        ctx.fillStyle = c; ctx.fill();
        ctx.strokeStyle = col.bg; ctx.stroke();
      }
      ctx.lineWidth = G.gridLineWidth;
    } );
    ctx.restore();
    if ( !all.length ) {
      ctx.fillStyle = col.muted;
      ctx.font = font( F.label );
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const msg = wrapText( ctx, '기록을 남기면 여기에 점이 찍혀요.', pw - inset * 2 );
      const top = pad.t + ( ph - msg.length * lineH( F.label ) ) / 2;
      msg.forEach( ( t, i ) => ctx.fillText( t, pad.l + pw / 2, top + i * lineH( F.label ) ) );
    }
    if ( series.length > 1 ) {
      ctx.font = font( F.tick ); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      const sw = fs * G.legendSwatch;
      const swX = pad.l + pw - sw - gap;
      series.forEach( ( s, i ) => {
        const yy = pad.t + inset + i * F.tick * G.legendRow;
        if ( yy + F.tick / 2 > pad.t + ph ) { return; }
        ctx.fillStyle = palette[ i % palette.length ];
        ctx.fillRect( swX, yy - sw / 2, sw, sw );
        ctx.fillStyle = col.text;
        ctx.fillText( wrapText( ctx, s.col.label, Math.max( 0, swX - gap * 2 - pad.l ), 1 )[ 0 ], swX - gap, yy );
      } );
    }
    ctx.font = font( F.tick ); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = col.text;
    fitLines0.forEach( ( t, i ) => ctx.fillText( t, inset, ht - ( fitLines0.length - i ) * row ) );
    return ht;
  }
  // @canvas:end

  // ------------------------------------------------------------------ UI
  /** What a presentation `kind` is called on screen, and the honest one-line explanation. */
  const KINDS = {
    model: [ '모델 값', '시뮬레이션이 안에서 계산한 상대값이라 단위가 없습니다.' ],
    screen: [ '화면 좌표', '실험 화면의 픽셀 기준 값이라 실제 길이 단위가 아닙니다.' ]
  };
  const SPLIT = C.splitMeasurements( M, DEF.groups );
  /** How long the record button keeps its confirmation (drawer.recordFlash). */
  const FLASH_MS = LAYOUT.recordFlashMs;
  const cardName = m => m.short || m.name;
  const hasValue = v => v !== null && v !== undefined;

  /** Card for one 「지금 측정」 item; returns the element and the parts the live refresh updates. */
  function makeCard( m ) {
    const num = h( 'span', { class: 'num' } );
    const unit = h( 'span', { class: 'unit' } );
    const alt = h( 'div', { class: 'mcard-alt' } );
    const el = h( 'div', { class: 'mcard', 'data-key': m.key },
      h( 'div', { class: 'mcard-head' }, h( 'span', null, cardName( m ) ), m.kind ? h( 'span', { class: 'chip', title: KINDS[ m.kind ][ 1 ] }, KINDS[ m.kind ][ 0 ] ) : null ),
      h( 'div', { class: 'mcard-value' }, num, unit ), alt,
      m.hint ? h( 'p', { class: 'mcard-hint' }, m.hint ) : null );
    return { el, num, unit, alt };
  }

  function updateCard( c, m, v ) {
    const d = C.displayValue( m, v, shownUnits[ m.key ] );
    c.num.textContent = d.text;
    c.unit.textContent = d.unit;
    c.unit.hidden = !d.unit;
    c.alt.textContent = d.classText === null ? '' : `= ${d.classText} ${d.classUnit}`;
    c.alt.hidden = d.classText === null;
    c.el.toggleAttribute( 'data-empty', !hasValue( v ) );
    c.el.toggleAttribute( 'data-wide', d.text.length >= LAYOUT.cardWideChars );
  }

  function buildUi() {
    const st = DATA.status;
    const panelId = 'bsshs-drawer-panel';
    const openBtn = h( 'button', { class: 'open-btn', type: 'button', 'data-act': 'open', 'aria-expanded': 'false', 'aria-controls': panelId, 'aria-label': '수업 서랍 열기', onclick: openByButton }, '수업 서랍' );
    const tabButtons = TABS.map( ( [ id, label ] ) => h( 'button', {
      type: 'button', role: 'tab', id: `bsshs-tab-${id}`, 'aria-controls': `bsshs-panel-${id}`, 'data-tab': id, 'aria-selected': 'false', tabIndex: -1, onclick: () => api.open( id ),
      onkeydown: e => tabKey( e, id )
    }, label ) );
    const panels = {};

    // ---- measure tab
    const confirm = h( 'div', { class: 'confirm', hidden: true, role: 'alertdialog', 'aria-label': '새 실험 시작 확인' },
      h( 'p', { class: 'confirm-text' } ),
      h( 'div', { class: 'actions' },
        h( 'button', { type: 'button', class: 'danger', 'data-act': 'confirm-clear', onclick: () => { api.clear(); confirm.hidden = true; } }, '지우고 새로 시작' ),
        h( 'button', { type: 'button', 'data-act': 'cancel-clear', onclick: () => { confirm.hidden = true; } }, '취소' ) ) );
    const legacy = h( 'div', { class: 'legacy', hidden: true },
      h( 'p', { class: 'legacy-text' } ),
      h( 'div', { class: 'actions' },
        h( 'button', { type: 'button', class: 'primary', 'data-act': 'legacy-download', onclick: () => resolveLegacy( true ) }, '이전 기록 CSV 내려받기' ),
        h( 'button', { type: 'button', 'data-act': 'legacy-discard', onclick: () => resolveLegacy( false ) }, '받지 않고 지우기' ) ) );
    const screenPill = h( 'span', { class: 'screen-pill', 'aria-live': 'polite' } );
    const live = h( 'div', { class: 'live', role: 'group', 'aria-label': '지금 측정값' } );
    const emptyNote = h( 'p', { class: 'empty-note', hidden: true } );
    const moreBody = h( 'div', { class: 'more-body' } );
    const moreCount = h( 'span', { class: 'chip' } );
    const more = h( 'details', { class: 'more', hidden: true }, h( 'summary', null, '자세히 보기', moreCount ), moreBody );
    const feedback = h( 'p', { class: 'sr', role: 'status', 'aria-live': 'polite' } );
    const recordBtn = h( 'button', { type: 'button', class: 'primary record-btn', 'data-act': 'record', onclick: () => api.record() }, '기록' );
    const table = h( 'table', { class: 'log-table' }, h( 'thead' ), h( 'tbody' ) );
    // scrollable region: focusable, so the arrow keys scroll it for keyboard users
    const tableWrap = h( 'div', { class: 'table-wrap', role: 'region', 'aria-label': '측정 기록 표', tabIndex: 0 }, table );
    const emptyRows = h( 'div', { class: 'empty-state' }, h( 'strong', null, '아직 기록이 없어요' ), '값을 바꿔 가며 「기록」을 눌러 보세요. 기록은 이 브라우저에 저장됩니다.' );
    panels.log = h( 'div', { class: 'tabpanel', role: 'tabpanel', id: 'bsshs-panel-log', 'aria-labelledby': 'bsshs-tab-log', 'data-panel': 'log' },
      h( 'div', { class: 'toolbar' },
        h( 'button', { type: 'button', class: 'accent-outline', 'data-act': 'new-experiment', onclick: askClear }, '새 실험 시작' ), screenPill ),
      confirm,
      legacy,
      persistent ? null : h( 'p', { class: 'notice' }, '이 브라우저에서는 기록을 저장할 수 없어, 새로 고치면 기록이 사라집니다. CSV로 받아 두세요.' ),
      adapter ? null : h( 'p', { class: 'notice no-adapter' }, '이 시뮬레이션은 아직 측정 항목이 연결되지 않았습니다.' ),
      h( 'section', { class: 'card now' },
        h( 'h3', { class: 'card-title' }, '지금 측정' ),
        emptyNote, live, more ),
      h( 'div', { class: 'record-bar' },
        recordBtn, feedback ),
      h( 'section', { class: 'card rows' },
        h( 'div', { class: 'card-head' },
          h( 'h3', { class: 'card-title log-count' } ),
          h( 'button', { type: 'button', 'data-act': 'csv', onclick: () => download( `${SIM}-측정기록.csv`, csvBlob( api.exportCsv() ) ) }, 'CSV 내려받기' ) ),
        emptyRows, tableWrap ) );

    // ---- graphs tab
    const graphSel = h( 'select', { 'data-ctl': 'graph', 'aria-label': '그래프 고르기', onchange: renderGraph },
      DEF.graphs.map( g => h( 'option', { value: g.id }, g.title ) ),
      h( 'option', { value: 'free' }, '자유 그래프 (x·y 고르기)' ) );
    const screenSel = h( 'select', { 'data-ctl': 'screen', 'aria-label': '화면 고르기', onchange: renderGraph } );
    const colOptions = sel => COLS.map( c => h( 'option', { value: c.id, selected: c.id === sel }, c.label ) );
    const freeBox = h( 'div', { class: 'controls free', hidden: true },
      h( 'select', { 'data-ctl': 'x', 'aria-label': '가로축(x)', onchange: e => { free.x = e.target.value; renderGraph(); } }, colOptions( free.x ) ),
      h( 'select', { 'data-ctl': 'y', 'aria-label': '세로축(y)', onchange: e => { free.y = e.target.value; renderGraph(); } }, colOptions( free.y ) ),
      h( 'label', { class: 'check' }, h( 'input', { type: 'checkbox', 'data-ctl': 'fit', checked: free.fit, onchange: e => { free.fit = e.target.checked; renderGraph(); } } ), '추세선(직선)' ) );
    const canvas = h( 'canvas', { role: 'img', 'aria-label': '그래프' } );
    panels.graphs = h( 'div', { class: 'tabpanel', role: 'tabpanel', id: 'bsshs-panel-graphs', 'aria-labelledby': 'bsshs-tab-graphs', 'data-panel': 'graphs', hidden: true },
      h( 'section', { class: 'card' },
        h( 'div', { class: 'controls' }, graphSel, screenSel ),
        freeBox,
        canvas,
        h( 'p', { class: 'fit-info sr' } ),
        h( 'p', { class: 'fit-hint' } ),
        h( 'div', { class: 'actions' }, h( 'button', { type: 'button', 'data-act': 'png', onclick: async () => download( `${SIM}-${graphSel.value}.png`, await api.exportPng( graphSel.value ) ) }, 'PNG 내려받기' ) ) ) );

    panels.lessons = h( 'div', { class: 'tabpanel', role: 'tabpanel', id: 'bsshs-panel-lessons', 'aria-labelledby': 'bsshs-tab-lessons', 'data-panel': 'lessons', hidden: true }, lessonsView() );

    const sizeBtn = h( 'button', { type: 'button', 'data-act': 'size', 'aria-label': '시트 키우기', onclick: () => setSnap( ui.panel.dataset.snap === 'full' ? 'half' : 'full' ) } );
    const head = h( 'div', { class: 'head' },
      h( 'span', { class: 'head-grip', 'aria-hidden': 'true' } ),
      h( 'h2', { class: 'title' }, '수업 서랍' ),
      h( 'span', { class: 'status', 'data-state': st.state, 'data-date': st.date || null, title: st.date ? `이 시뮬레이션의 내용 확인 상태 · ${st.date}` : '이 시뮬레이션의 내용 확인 상태' }, st.label ),
      h( 'span', { class: 'head-gap' } ),
      sizeBtn,
      h( 'button', { type: 'button', 'data-act': 'close', 'aria-label': '서랍 닫기', onclick: () => api.close() }, '×' ) );
    const panel = h( 'section', { class: 'panel', id: panelId, role: 'dialog', 'aria-label': '수업 서랍', 'data-mode': 'side', 'data-snap': 'half' },
      head,
      h( 'div', { class: 'tabs-wrap' }, h( 'div', { class: 'tabs', role: 'tablist', 'aria-label': '서랍 탭' }, tabButtons ) ),
      h( 'div', { class: 'body' }, panels.log, panels.graphs, panels.lessons ) );
    panel.addEventListener( 'keydown', e => { if ( e.key === 'Escape' ) { api.close(); openBtn.focus(); } } );
    wireDrag( head );

    const probe = h( 'div', { class: 'probe', 'aria-hidden': 'true' } );
    const root = h( 'div', { class: 'root' }, openBtn, panel, probe );
    shadow.appendChild( h( 'style', null, DATA.css ) );
    shadow.appendChild( root );
    return { root, openBtn, panel, head, sizeBtn, probe, recordBtn, tabButtons, panels, confirm, legacy, live, emptyNote, more, moreBody, moreCount, screenPill, feedback,
             table, tableWrap, emptyRows, graphSel, screenSel, freeBox, canvas, cards: new Map(), cardSig: null, detailSig: null };
  }

  /** The open button: opens, and puts the keyboard focus on the current tab (a pointer user sees no focus ring; API calls never move focus). */
  function openByButton() {
    api.open();
    const on = ui.tabButtons.find( x => x.getAttribute( 'aria-selected' ) === 'true' );
    if ( on ) { on.focus( { preventScroll: true } ); }
  }

  /** Arrow keys, Home and End move between the tabs (roving tabindex). */
  function tabKey( e, id ) {
    const at = TABS.findIndex( t => t[ 0 ] === id );
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[ e.key ];
    if ( to === undefined ) { return; }
    e.preventDefault();
    const next = TABS[ ( to + TABS.length ) % TABS.length ][ 0 ];
    api.open( next );
    ui.tabButtons.find( b => b.dataset.tab === next ).focus();
  }

  // ---- typeset formulas (core.js typeset tree -> DOM)
  /** @param {object[]} nodes @returns {Node[]} */
  function mathNodes( nodes ) {
    return nodes.map( n => {
      switch ( n.k ) {
        case 'v': return h( 'i', { class: n.upright ? 'mv up' : 'mv' }, n.s );
        case 'n': return h( 'span', { class: n.rel ? 'mrel' : null }, n.s );
        case 'op': return h( 'span', { class: 'mo' }, n.s, h( 'span', { class: 'sp-thin' } ) );
        case 'text': return h( 'span', { class: 'mtxt' }, n.s );
        case 'sp': return h( 'span', { class: `sp-${n.w}` } );
        case 'delim': return h( 'span', { class: 'mdelim' }, n.s );
        case 'grp': return h( 'span', null, mathNodes( n.c ) );
        case 'frac': return h( 'span', { class: 'mfrac' }, h( 'span', { class: 'mnum' }, mathNodes( n.n ) ), h( 'span', { class: 'mden' }, mathNodes( n.d ) ) );
        case 'sqrt': return h( 'span', { class: 'msqrt' }, h( 'span', { class: 'mrad' }, '√' ), h( 'span', { class: 'mrad-body' }, mathNodes( n.c ) ) );
        case 'ss': {
          const base = mathNodes( [ n.base ] );
          if ( n.sub && n.sup ) { return h( 'span', null, base, h( 'span', { class: 'mss' }, h( 'span', null, mathNodes( n.sup ) ), h( 'span', null, mathNodes( n.sub ) ) ) ); }
          return h( 'span', null, base, n.sup ? h( 'sup', null, mathNodes( n.sup ) ) : h( 'sub', null, mathNodes( n.sub ) ) );
        }
        case 'cases': return h( 'span', { class: 'mcases' }, h( 'span', { class: 'mrows' }, n.rows.map( r => h( 'span', { class: 'mrow' }, r.map( c => h( 'span', null, mathNodes( c ) ) ) ) ) ) );
        default: return document.createTextNode( '' );
      }
    } );
  }

  /** A variable symbol such as "θ_r" or "V_D" typeset (plain text when it is not understood). @param {string} sym */
  function symbolNode( sym ) {
    try { return h( 'span', null, mathNodes( C.typeset( sym ) ) ); }
    catch ( e ) { return h( 'span', null, sym ); }
  }

  /** The formula as a typeset block; the plain `expr` stays for readers and search, and is the fallback when the TeX is not understood. */
  function exprBlock( f ) {
    let tree = null;
    try { tree = f.tex ? C.typeset( f.tex ) : null; }
    catch ( e ) { console.warn( `bsshsDrawer: formula ${f.key} shown as plain text (${e.message})` ); }
    return h( 'div', { class: 'expr' },
      h( 'span', { class: 'sr' }, f.expr ),
      tree ? h( 'span', { 'aria-hidden': 'true' }, mathNodes( tree ) ) : h( 'span', null, f.expr ) );
  }

  function lessonsView() {
    const L = DATA.lessons;
    const st = DATA.status;
    if ( !L ) { return [ h( 'p', { class: 'notice' }, '이 시뮬레이션의 수업 공식·용어는 아직 준비되지 않았습니다.' ) ]; }
    const badges = x => ( x.emphasis || x.outOfScope ? h( 'div', { class: 'badges' },
      x.emphasis ? h( 'span', { class: 'badge emph' }, '수업 강조' ) : null,
      x.outOfScope ? h( 'span', { class: 'badge oos' }, '참고 · 시험 범위 아님' ) : null ) : null );
    const formulas = ( L.formulas || [] ).map( f => h( 'article', { class: 'card formula', 'data-formula': f.key },
      badges( f ),
      h( 'h3', null, f.name ),
      exprBlock( f ),
      C.substitution( f, M, {} ) ? h( 'div', { class: 'subst', 'data-subst': f.key } ) : null,
      ( f.variables || [] ).length ? h( 'dl', { class: 'vars' }, ( f.variables || [] ).flatMap( v => [
        h( 'dt', null, symbolNode( v.symbol ) ),
        h( 'dd', null, `${v.name}${v.unit ? ` (${v.unit})` : ''}${'constant' in v ? ` = ${withUnit( v.constant, v.unit )}` : ''}` ) ] ) ) : null,
      f.note ? h( 'p', { class: 'note' }, /^참고/.test( f.note ) ? f.note : `참고: ${f.note}` ) : null ) );
    const conv = ( L.classUnits || [] ).length ? h( 'section', { class: 'card' },
      h( 'h3', { class: 'card-title' }, '시뮬레이션 단위와 수업 단위' ),
      h( 'ul', { class: 'conv' }, L.classUnits.map( u => h( 'li', null, h( 'span', null, `${u.phetUnit} → ${u.classUnit}` ), h( 'span', null, `× ${C.formatNumber( u.factor )}` ) ) ) ) ) : null;
    return [
      h( 'h3', { class: 'lesson-title' }, L.title ),
      formulas,
      conv,
      h( 'section', { class: 'card' },
        h( 'h3', { class: 'card-title' }, '용어' ),
        h( 'dl', { class: 'terms' }, ( L.terms || [] ).map( t => h( 'div', null,
          h( 'dt', null, t.term ), badges( t ), h( 'dd', null, t.definition ) ) ) ) ),
      h( 'p', { class: 'status-note' }, st.date ? `${st.label} · ${st.date}` : st.label ) ];
  }

  function askClear() {
    ui.confirm.querySelector( '.confirm-text' ).textContent =
      `이 시뮬레이션의 측정 기록 ${log.rows.length}줄을 모두 지우고 새 실험을 시작할까요? 지운 기록은 되돌릴 수 없으니 필요하면 먼저 CSV로 받아 두세요.`;
    ui.confirm.hidden = false;
  }

  function renderLegacy() {
    const list = legacyLogs();
    ui.legacy.hidden = !list.length;
    if ( list.length ) {
      ui.legacy.querySelector( '.legacy-text' ).textContent =
        `측정 항목이 바뀌어서 이전 기록 ${list[ 0 ].log.rows.length}줄은 새 표와 섞지 않습니다. CSV로 내려받으면 이 브라우저에서는 지워집니다.`;
    }
  }
  function resolveLegacy( keep ) {
    const list = legacyLogs();
    if ( !list.length ) { return; }
    const first = list[ 0 ];
    if ( keep ) {
      download( `${SIM}-측정기록-v${first.version}.csv`, csvBlob( C.toCsv( { measurements: first.log.measurements || [], rows: first.log.rows } ) ) );
    }
    store.remove( first.key );
    renderLegacy();
  }

  /** 「지금 측정」: the cards of the items that have a value on this screen (all of them, dimmed, while none has). */
  function renderCards( values ) {
    const home = helpers.isHomeScreen();
    const withValue = SPLIT.primary.filter( m => hasValue( values[ m.key ] ) );
    const list = home ? [] : ( withValue.length ? withValue : SPLIT.primary );
    const sig = `${list.map( m => m.key ).join( ',' )}${withValue.length ? '' : '!'}`;
    if ( sig !== ui.cardSig ) {
      ui.cardSig = sig;
      ui.cards = new Map( list.map( m => [ m.key, makeCard( m ) ] ) );
      ui.live.replaceChildren( ...[ ...ui.cards.values() ].map( c => c.el ) );
    }
    for ( const m of list ) { updateCard( ui.cards.get( m.key ), m, values[ m.key ] ); }
    ui.emptyNote.hidden = ( withValue.length > 0 && !home ) || !adapter;
    ui.emptyNote.textContent = home ? '지금은 시뮬레이션 홈 화면입니다. 실험 화면을 고르면 측정값이 나타납니다.' : '이 화면에서는 읽을 수 있는 값이 아직 없습니다. 실험을 조작하면 값이 나타납니다.';
  }

  /** 「자세히」: every other item that has a value, by group, labelled when it is a model value or screen units. */
  function renderDetails( values ) {
    const groups = SPLIT.groups.map( g => ( { ...g, items: g.items.filter( m => hasValue( values[ m.key ] ) ) } ) ).filter( g => g.items.length );
    const count = groups.reduce( ( n, g ) => n + g.items.length, 0 );
    ui.more.hidden = !count;
    ui.moreCount.textContent = `${count}개`;
    const sig = groups.map( g => `${g.id}:${g.items.map( m => m.key ).join( '.' )}` ).join( '|' );
    if ( sig !== ui.detailSig ) {
      ui.detailSig = sig;
      const kinds = [ ...new Set( groups.flatMap( g => g.items ).map( m => m.kind ).filter( Boolean ) ) ];
      ui.detailRows = new Map();
      ui.moreBody.replaceChildren(
        ...[ ...groups.flatMap( g => [
          h( 'div', { class: 'more-group' }, g.name ),
          ...g.items.map( m => {
            const val = h( 'div', { class: 'drow-val' } );
            ui.detailRows.set( m.key, val );
            return h( 'div', { class: 'drow' },
              h( 'span', { class: 'drow-name' }, m.name, m.kind ? [ ' ', h( 'span', { class: 'chip', title: KINDS[ m.kind ][ 1 ] }, KINDS[ m.kind ][ 0 ] ) ] : null ), val );
          } ) ] ),
        kinds.length ? h( 'p', { class: 'more-note' }, kinds.map( k => `「${KINDS[ k ][ 0 ]}」: ${KINDS[ k ][ 1 ]}` ).join( ' ' ) ) : null ].filter( Boolean ) );
    }
    for ( const g of groups ) {
      for ( const m of g.items ) {
        const d = C.displayValue( m, values[ m.key ], shownUnits[ m.key ] );
        ui.detailRows.get( m.key ).replaceChildren( ...[ `${d.text}${d.unit ? ` ${d.unit}` : ''}`, d.classText === null ? null : h( 'small', null, `= ${d.classText} ${d.classUnit}` ) ].filter( Boolean ) );
      }
    }
  }

  function renderLive() {
    if ( !ui ) { return; }
    const values = readNow();
    shownUnits = unitsNow();
    renderCards( values );
    renderDetails( values );
    const screen = screenNow();
    ui.screenPill.textContent = screen ? `지금 화면: ${screen}` : '';
    ui.screenPill.hidden = !screen;
    for ( const f of ( DATA.lessons && DATA.lessons.formulas ) || [] ) {
      const box = shadow.querySelector( `[data-subst="${f.key}"]` );
      const s = box && C.substitution( f, M, values );
      if ( s ) {
        box.replaceChildren( h( 'span', { class: 'subst-label' }, '지금 값 대입' ), ...s.flatMap( x => [
          h( 'span', { class: 'sv' }, h( 'span', { class: 'sym' }, symbolNode( x.symbol ) ), ' = ', h( 'b', null, C.displayNumber( x.value ) ), x.unit ? ` ${x.unit}` : '', x.constant ? [ ' ', h( 'small', null, '상수' ) ] : null ), ' ' ] ) );
      }
    }
  }

  let flashTimer = null;
  /** After a record the button says so for a moment, so the student sees it even when the table is out of view. @param {number} n */
  function flashRecord( n ) {
    ui.feedback.textContent = `${n}번째 기록을 남겼습니다.`;
    ui.recordBtn.textContent = `${n}번째 기록했어요`;
    clearTimeout( flashTimer );
    flashTimer = setTimeout( () => { ui.recordBtn.textContent = '기록'; }, FLASH_MS );
  }

  function renderTable( fresh ) {
    if ( !ui ) { return; }
    const [ thead, tbody ] = ui.table.children;
    thead.replaceChildren( h( 'tr', null, h( 'th', null, '#' ), h( 'th', null, '시각' ), h( 'th', null, '화면' ), COLS.map( c => h( 'th', null, c.label ) ) ) );
    tbody.replaceChildren( ...log.rows.map( ( r, i ) => h( 'tr', { class: fresh && i === log.rows.length - 1 ? 'fresh' : null },
      h( 'td', null, String( i + 1 ) ), h( 'td', null, C.formatTime( r.time ).slice( 11 ) ), h( 'td', null, r.screen || '' ),
      COLS.map( c => h( 'td', null, withUnit( C.cellValue( r, c, M ), '' ) ) ) ) ) );
    ui.tableWrap.hidden = !log.rows.length;
    ui.emptyRows.hidden = log.rows.length > 0;
    shadow.querySelector( '.log-count' ).textContent = `기록 ${log.rows.length}줄`;
    if ( fresh ) { ui.tableWrap.scrollTop = ui.tableWrap.scrollHeight; }
    const screens = [ ...new Set( log.rows.map( r => r.screen ).filter( Boolean ) ) ];
    const cur = ui.screenSel.value;
    ui.screenSel.replaceChildren( h( 'option', { value: '' }, '모든 화면' ), ...screens.map( s => h( 'option', { value: s, selected: s === cur }, s ) ) );
    ui.screenSel.hidden = screens.length < 2;
  }

  function renderGraph() {
    if ( !ui || !isOpen || tab !== 'graphs' ) { return; }
    const id = ui.graphSel.value;
    ui.freeBox.hidden = id !== 'free';
    const spec = graphSpec( id );
    const series = computeSeries( spec, ui.screenSel.value );
    // @canvas:begin
    const w = ui.canvas.clientWidth || G.fallbackWidth;
    const h = drawGraph( ui.canvas, spec, series, { w, h: Math.round( w * G.aspect ), dpr: window.devicePixelRatio || 1, grow: true, title: false } );
    ui.canvas.style.height = `${h}px`;
    // @canvas:end
    ui.canvas.setAttribute( 'aria-label', `${spec.title} 그래프` );
    const lines = fitLines( spec, series );
    // the fit numbers are drawn into the canvas; the same text is kept for screen readers
    shadow.querySelector( '.fit-info' ).textContent = lines.join( ' / ' );
    shadow.querySelector( '.fit-hint' ).textContent = lines.length || !spec.fit ? '' : '추세선은 서로 다른 x 값의 기록이 2줄 이상일 때 그려집니다.';
  }

  function showTab( id ) {
    tab = id;
    for ( const b of ui.tabButtons ) {
      const on = b.dataset.tab === id;
      b.setAttribute( 'aria-selected', String( on ) );
      b.tabIndex = on ? 0 : -1;
    }
    for ( const [ k, p ] of Object.entries( ui.panels ) ) { p.hidden = k !== id; }
    renderLive();
    renderGraph();
  }

  // ------------------------------------------------------------------ layout: the sim gives way to the drawer
  /** Pixel height of a CSS length (vh, px) through a hidden probe in the drawer. @param {string} len */
  function lengthPx( len ) {
    ui.probe.style.height = len;
    return ui.probe.offsetHeight;
  }

  /**
   * The space the sim gets while the drawer is open: the window minus the side panel, or (sheet) the window minus
   * the half-height sheet (the sheet may be dragged taller; the sim keeps the half layout, the sheet then covers it
   * on purpose).
   * @returns {{ w: number, h: number }}
   */
  function simArea() {
    if ( api.layout().mode === 'sheet' ) { return { w: window.innerWidth, h: Math.max( 1, window.innerHeight - lengthPx( LAYOUT.sheetHeight ) ) }; }
    return { w: Math.max( 1, window.innerWidth - ui.panel.offsetWidth ), h: window.innerHeight };
  }

  /** The sim's own descriptor of an own `resizeToWindow` (none on every PhET joist: it lives on the prototype). */
  let layoutPatch = null;

  /**
   * Opens: the sim is laid out in simArea() through its own resize path. Every joist generation of the 68 builds has
   * sim.resize(width, height) (what resizeToWindow calls with the window size) and calls this.resizeToWindow() on
   * each window resize, so one instance-level resizeToWindow keeps the sim in the space that is left, also when the
   * window changes size. The physics, the model and the ScreenViews are not touched; scenery and the 3D kit follow the display like
   * on any resize. Closes: the instance override is removed and resizeToWindow() runs the original, so the sim is back at the
   * window size exactly as if the drawer had never been opened. Without sim.resize (fixtures) nothing happens.
   */
  function applyLayout() {
    const sim = helpers.sim();
    if ( !sim || typeof sim.resize !== 'function' || typeof sim.resizeToWindow !== 'function' ) { return; }
    if ( isOpen ) {
      if ( !layoutPatch ) {
        layoutPatch = { own: Object.getOwnPropertyDescriptor( sim, 'resizeToWindow' ) || null };
        sim.resizeToWindow = function() {
          this.resizePending = false;
          const a = simArea();
          this.resize( a.w, a.h );
        };
      }
      sim.resizeToWindow();
    }
    else if ( layoutPatch ) {
      if ( layoutPatch.own ) { Object.defineProperty( sim, 'resizeToWindow', layoutPatch.own ); }
      else { delete sim.resizeToWindow; }
      layoutPatch = null;
      sim.resizeToWindow();
    }
  }

  let layoutTimer = null;
  /** Lays the sim out now, or when the drawer has finished sliding in (so no uncovered strip shows while it moves). @param {boolean} afterMotion */
  function scheduleLayout( afterMotion ) {
    clearTimeout( layoutTimer );
    const still = !LAYOUT.motionMs || window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
    if ( afterMotion && !still ) { layoutTimer = setTimeout( applyLayout, LAYOUT.motionMs ); }
    else { applyLayout(); }
  }

  /** Sheet height steps: the half-height sheet, or the tall one. @param {'half'|'full'} next */
  function setSnap( next ) {
    ui.panel.dataset.snap = next;
    ui.sizeBtn.textContent = next === 'full' ? '▼' : '▲';
    ui.sizeBtn.setAttribute( 'aria-label', next === 'full' ? '시트 줄이기' : '시트 키우기' );
    renderGraph();
  }

  /** Dragging the header (sheet mode) follows the finger, then snaps to half, tall or closed. @param {HTMLElement} head */
  function wireDrag( head ) {
    let drag = null;
    head.addEventListener( 'pointerdown', e => {
      if ( api.layout().mode !== 'sheet' || e.target.closest( 'button' ) ) { return; }
      drag = { id: e.pointerId, y0: e.clientY, h0: ui.panel.offsetHeight, h: ui.panel.offsetHeight, moved: false };
      head.setPointerCapture( e.pointerId );
      ui.panel.classList.add( 'dragging' );
    } );
    head.addEventListener( 'pointermove', e => {
      if ( !drag || e.pointerId !== drag.id ) { return; }
      const dy = e.clientY - drag.y0;
      if ( Math.abs( dy ) > LAYOUT.dragSlop ) { drag.moved = true; }
      if ( !drag.moved ) { return; }
      drag.h = Math.min( lengthPx( LAYOUT.sheetFullHeight ), Math.max( 0, drag.h0 - dy ) );
      ui.panel.style.height = `${drag.h}px`;
    } );
    const end = e => {
      if ( !drag || e.pointerId !== drag.id ) { return; }
      const d = drag;
      drag = null;
      ui.panel.classList.remove( 'dragging' );
      ui.panel.style.removeProperty( 'height' );
      if ( !d.moved ) { return; }
      const half = lengthPx( LAYOUT.sheetHeight );
      const tall = lengthPx( LAYOUT.sheetFullHeight );
      if ( d.h < lengthPx( LAYOUT.sheetMinHeight ) ) { api.close(); return; }
      setSnap( Math.abs( d.h - tall ) < Math.abs( d.h - half ) ? 'full' : 'half' );
    };
    head.addEventListener( 'pointerup', end );
    head.addEventListener( 'pointercancel', end );
  }

  function updateMode() {
    if ( ui ) { ui.panel.dataset.mode = api.layout().mode; }
    if ( isOpen ) { scheduleLayout( false ); }
    renderGraph();
  }

  // ------------------------------------------------------------------ open button place
  /**
   * A node with an input listener covering more than this share of the sim display is a background (a play-area drag), not a
   * control the button must keep clear of (the same rule as V15 no-cover and tools/check-drawer-button.mjs).
   */
  const BACKGROUND_SHARE = 0.25;
  /** Below this summed opacity a node is not seen (the 3D kit hides the 2D nodes it draws in 3D with opacity 0). */
  const UNSEEN_OPACITY = 0.02;

  /**
   * What the closed open button must not cover, as client rects. `hard`: the sim's controls (visible, pickable nodes with an input
   * listener, not larger than BACKGROUND_SHARE of the display), its shown texts (a string with a fill or stroke), and the 3D kit's
   * own boxes. `soft`: the panels holding them (a node, not larger than BACKGROUND_SHARE, with a hard obstacle inside and a filled
   * shape child that paints most of its box: Panel, AccordionBox), kept clear of when the window leaves room. A node below a
   * clipArea counts by its part inside the clip. Read-only: nothing of the sim is changed.
   * @returns {{ hard: { left: number, top: number, right: number, bottom: number }[], soft: { left: number, top: number, right: number, bottom: number }[] }}
   */
  function buttonObstacles() {
    const out = [], soft = [], travel = [], kitBoxes = [];
    const kit = window.__bsshsKit;
    const sim = helpers.sim();
    const display = sim && ( sim.display || ( window.phet.joist && window.phet.joist.display ) );
    if ( display && display.rootNode && display.domElement ) {
      const d = display.domElement.getBoundingClientRect();
      const area = d.width * d.height;
      const stringOf = n => ( typeof n.string === 'string' ? n.string : typeof n.html === 'string' ? n.html : typeof n.text === 'string' && !n.children.length ? n.text : null );
      const listens = n => ( n._inputListeners || n.inputListeners || [] ).length > 0;
      const boxOf = ( n, g ) => ( g && n.localBounds && n.localBounds.transformed ? n.localBounds.transformed( g ) : n.globalBounds );
      const finite = b => !!b && [ b.minX, b.minY, b.maxX, b.maxY ].every( Number.isFinite ) && b.maxX > b.minX && b.maxY > b.minY;
      const big = b => {
        const onX = Math.min( b.maxX, d.width ) - Math.max( b.minX, 0 ), onY = Math.min( b.maxY, d.height ) - Math.max( b.minY, 0 );
        return ( b.maxX - b.minX ) * ( b.maxY - b.minY ) > BACKGROUND_SHARE * area && Math.max( 0, onX ) * Math.max( 0, onY ) > BACKGROUND_SHARE * area;
      };
      // true when a box was added (the node is a hard obstacle)
      const add = ( list, b, clip, sized ) => {
        if ( !finite( b ) || ( sized && big( b ) ) ) { return false; }
        const c = clip ? { minX: Math.max( b.minX, clip.minX ), minY: Math.max( b.minY, clip.minY ), maxX: Math.min( b.maxX, clip.maxX ), maxY: Math.min( b.maxY, clip.maxY ) } : b;
        if ( !( c.maxX > c.minX && c.maxY > c.minY ) ) { return false; }
        list.push( { left: d.left + c.minX, top: d.top + c.minY, right: d.left + c.maxX, bottom: d.top + c.maxY } );
        return true;
      };
      // a filled shape painting most of the node's box, as a child or inside a one-child wrapper child (scenery's Panel and
      // AccordionBox): the node is a panel and that shape its background
      const PANEL_FILL_SHARE = 0.8;
      const hasBackground = ( n, b, g ) => n.children.some( c => {
        const cg = g && c.matrix ? g.timesMatrix( c.matrix ) : null;
        // a Path is told by its method, never by reading `shape`: scenery's Circle and Line build and keep their shape only when
        // asked (the getter), and the 3D kit tells such a node at its truth path by whether that shape exists (2026-11-12: after the
        // button was placed, bsshs-polarization's rim, the hydrogen atom's billiard ball and quantum-measurement's ball no longer
        // matched on going back from the home screen, so the scene stayed 2D)
        const fills = ( k, kg ) => {
          if ( !k.visible || k.fill == null || stringOf( k ) !== null || typeof k.getShape !== 'function' ) { return false; }
          const kb = boxOf( k, kg );
          return finite( kb ) && ( kb.maxX - kb.minX ) * ( kb.maxY - kb.minY ) >= PANEL_FILL_SHARE * ( b.maxX - b.minX ) * ( b.maxY - b.minY );
        };
        return fills( c, cg ) || ( c.visible && c.children.length === 1 && fills( c.children[ 0 ], cg && c.children[ 0 ].matrix ? cg.timesMatrix( c.children[ 0 ].matrix ) : null ) );
      } );
      // a drag listener (a slider thumb, a draggable tool), not a press-only one: its node moves inside its parent
      const drags = n => ( n._inputListeners || n.inputListeners || [] ).some( l => !!l && ( !!l.isDraggingProperty || !!l.dragListener ||
        l._dragBoundsProperty !== undefined || l.dragBoundsProperty !== undefined || typeof l.dragging === 'boolean' ) );
      // a node the 3D kit hides is drawn in 3D in its place (「고정」) and shown again in 「2D」: it counts as shown in every view, so
      // switching views never moves the button (round 19: faradays-electromagnetic-lab screen 4 jumped 381 px on 「2D」)
      const kitHidden = n => !!( kit && typeof kit.isHidden === 'function' && kit.isHidden( n ) );
      // returns whether the node or a node below it is a hard obstacle
      const walk = ( n, opacity, pickable, clip, parentMatrix, parent ) => {
        if ( !n ) { return false; }
        const kh = kitHidden( n );
        if ( !n.visible && !kh ) { return false; }
        const a = kh ? opacity : opacity * ( typeof n.opacity === 'number' ? n.opacity : 1 );
        if ( a <= UNSEEN_OPACITY ) { return false; }
        const m = n.matrix || ( n.getMatrix && n.getMatrix() );
        const g = m ? ( parentMatrix ? parentMatrix.timesMatrix( m ) : m ) : null;
        if ( n.clipArea && n.clipArea.bounds && Number.isFinite( n.clipArea.bounds.minX ) ) {
          const cb = g && n.clipArea.bounds.transformed ? n.clipArea.bounds.transformed( g ) : n.localToGlobalBounds( n.clipArea.bounds );
          clip = clip ? { minX: Math.max( cb.minX, clip.minX ), minY: Math.max( cb.minY, clip.minY ), maxX: Math.min( cb.maxX, clip.maxX ), maxY: Math.min( cb.maxY, clip.maxY ) } :
            { minX: cb.minX, minY: cb.minY, maxX: cb.maxX, maxY: cb.maxY };
        }
        const p = pickable && n.pickable !== false && n.inputEnabled !== false;
        const t = stringOf( n );
        if ( t !== null ) { return !!t.trim() && ( n.fill != null || n.stroke != null ) && add( out, boxOf( n, g ), clip, false ); }
        let has = p && listens( n ) && add( out, boxOf( n, g ), clip, true );
        // the whole way a dragged control travels (round 19: blackbody-spectrum's temperature thumb slid under the tab): its parent's box
        // (a slider's track, the thermometer), unless that is a background
        if ( has && parent && drags( n ) ) { add( travel, boxOf( parent, parentMatrix ), clip, true ); }
        for ( const c of n.children ) { has = walk( c, a, p, clip, g, n ) || has; }
        if ( has && n.children.length > 1 ) {
          const b = boxOf( n, g );
          if ( finite( b ) && !big( b ) && hasBackground( n, b, g ) ) { add( soft, b, clip, true ); }
        }
        return has;
      };
      walk( display.rootNode, 1, true, null, null, null );
    }
    // the 3D kit's toggle, back button, caption and labels (DOM boxes above the sim)
    // (the boxes themselves too: the 「개념도」 labels of an opened 「설명」 block sit inside a holder whose own box need not cover them)
    for ( const el of document.querySelectorAll( '[data-bsshs-kit="ui"] > *, [data-bsshs-kit="ui"] :is(.seg, .pick, .back, .info, .caption, .concept)' ) ) {
      if ( el.hidden || !el.getClientRects().length || getComputedStyle( el ).visibility === 'hidden' ) { continue; }
      const q = el.getBoundingClientRect();
      if ( q.width > 0 && q.height > 0 ) { kitBoxes.push( { left: q.left, top: q.top, right: q.right, bottom: q.bottom } ); }
    }
    return { hard: out, soft, travel, kit: kitBoxes };
  }

  let buttonPlace = null;
  let pressing = false;
  /**
   * One place per screen and window size (round 19: the tab hopped after each slider release, on 「2D」, on 「설명」 and 「보기」): the
   * place chosen there, whether it was chosen knowing where the 3D kit's boxes go in every state (`kitAware`), and the kit boxes seen there.
   * @type {Map<string, { at: { x: number, y: number, edge: string, preferred: boolean }|null, kitAware: boolean, seen: { left: number, top: number, right: number, bottom: number }[] }>}
   */
  const placeMemory = new Map();
  const PLACE_MEMORY_MAX = 64;
  const rectKey = q => [ q.left, q.top, q.right, q.bottom ].map( Math.round ).join( ',' );
  const overlapsBox = ( at, w, h, list ) => list.some( q => Math.min( at.x + w, q.right ) - Math.max( at.x, q.left ) > 0 && Math.min( at.y + h, q.bottom ) - Math.max( at.y, q.top ) > 0 );
  /** The 3D kit's boxes in every state of this screen and size (kit3d boxesEveryState), or null without that kit API or toggle. */
  function kitEveryState() {
    const kit = window.__bsshsKit;
    if ( !kit || typeof kit.boxesEveryState !== 'function' ) { return null; }
    let boxes = null;
    try { boxes = kit.boxesEveryState(); }
    catch ( e ) { boxes = null; }
    // laying the kit out for each state flips its attributes and flips them back: not a change to answer
    if ( kitWatch ) { kitWatch.takeRecords(); }
    return boxes && boxes.length ? boxes : null;
  }
  /**
   * Puts the closed open button where it covers nothing of the sim, and keeps it there. On a screen and window size it gets the first
   * free place along the window edges from its CSS place (core placeButton), clear of, in order of what is given up first when nothing
   * is free: the panels, the 3D kit's boxes in every state (kit3d boxesEveryState: each view, 「설명」 unfolded, 「보기」 open) or, without
   * that, the kit boxes seen there before; never given up: the sim's controls and texts (also those the kit draws in 3D), the whole
   * travel of its dragged controls and the kit boxes shown now. Then it stays while that place is free of the never-given-up obstacles
   * (it is chosen once more when the kit's boxes become known). Runs on mount, after each window resize, on close, when the kit's boxes
   * change and every drawer.liveRefresh while closed, never while a pointer is down (no jump under a finger). Without a free place (or
   * without a sim) it keeps the CSS place.
   * @returns {{ x: number, y: number, w: number, h: number, edge: string, preferred: boolean }|null} where it is now (null = the CSS place, nothing free)
   */
  function placeOpenButton() {
    if ( !ui || isOpen || !helpers.sim() ) { return buttonPlace; }
    const b = ui.openBtn;
    let next = null;
    try {
      const mode = window.matchMedia( SHEET_QUERY ).matches ? 'sheet' : 'side';
      const sc = helpers.screen(), sim = helpers.sim();
      const screenIndex = sc && sim.screens ? sim.screens.indexOf( sc ) : -1;
      const key = `${screenIndex}|${window.innerWidth}x${window.innerHeight}|${mode}`;
      const ob = buttonObstacles();
      const never = ob.hard.concat( ob.travel, ob.kit );
      let mem = placeMemory.get( key );
      if ( !mem ) {
        if ( placeMemory.size >= PLACE_MEMORY_MAX ) { placeMemory.delete( placeMemory.keys().next().value ); }
        mem = { at: null, kitAware: false, seen: [] };
        placeMemory.set( key, mem );
      }
      const known = new Set( mem.seen.map( rectKey ) );
      for ( const q of ob.kit ) { if ( !known.has( rectKey( q ) ) ) { mem.seen.push( q ); known.add( rectKey( q ) ); } }
      for ( const k of [ 'left', 'top', 'right', 'transform' ] ) { b.style.removeProperty( k ); }
      delete b.dataset.edge;
      const r = b.getBoundingClientRect();
      const keep = mem.at && !overlapsBox( mem.at, r.width, r.height, never );
      const every = keep && mem.kitAware ? null : kitEveryState();
      let at = keep && ( mem.kitAware || !every ) ? mem.at : null;
      if ( !at ) {
        const ask = obstacles => C.placeButton( { width: window.innerWidth, height: window.innerHeight, mode, box: { x: r.left, y: r.top, w: r.width, h: r.height }, obstacles } );
        const kitAll = every ? every.concat( mem.seen ) : mem.seen;
        const tiers = [ never.concat( kitAll, ob.soft ), never.concat( kitAll ), never ];
        for ( const t of tiers ) { at = ask( t ); if ( at ) { break; } }
        mem.at = at;
        mem.kitAware = !!every;
      }
      if ( at ) { next = { x: at.x, y: at.y, w: r.width, h: r.height, edge: at.edge, preferred: at.preferred }; }
    }
    catch ( e ) { next = null; }
    if ( next && !next.preferred ) {
      b.style.setProperty( 'left', `${next.x}px` );
      b.style.setProperty( 'top', `${next.y}px` );
      b.style.setProperty( 'right', 'auto' );
      b.style.setProperty( 'transform', 'none' );
    }
    if ( next ) { b.dataset.edge = next.edge; }
    buttonPlace = next;
    return next;
  }
  /** After a window resize joist lays the sim out on its next frame: place the button after that. */
  function placeAfterLayout() { requestAnimationFrame( () => requestAnimationFrame( placeOpenButton ) ); }

  /**
   * The 3D kit's boxes change without a window resize: 「설명」 unfolds the caption and the 「개념도」 labels, 「보기」 opens its choices,
   * a paged label turns. Watching the kit's box holder (shown/hidden, opened/closed, boxes added) places the button again two frames
   * later instead of on the next drawer.liveRefresh, so an unfolded box never lies on the button (V15 no-cover with 「설명」 open:
   * faradays-electromagnetic-lab screen 4 at 740x360 and 568x320). The press that opened the box is over by then (it acts on release).
   */
  let kitWatch = null;
  let placeOnRelease = false;
  function watchKit() {
    if ( kitWatch || typeof MutationObserver !== 'function' ) { return; }
    const kitUi = document.querySelector( '[data-bsshs-kit="ui"]' );
    if ( !kitUi ) { return; }
    // a box that changes while a finger is down (a press-and-hold) is answered when the finger lifts
    kitWatch = new MutationObserver( () => { if ( isOpen ) { return; } if ( pressing ) { placeOnRelease = true; } else { placeAfterLayout(); } } );
    kitWatch.observe( kitUi, { subtree: true, childList: true, attributes: true, attributeFilter: [ 'hidden', 'aria-expanded' ] } );
  }

  function mount() {
    if ( host ) { return; }
    host = document.createElement( 'div' );
    host.id = 'bsshs-drawer-host';
    shadow = host.attachShadow( { mode: 'open' } );
    // Keep every pointer, touch, wheel, key and focus event that starts inside the drawer away from
    // the sim (scenery listens on window/document in the bubble phase).
    for ( const t of [ 'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerover', 'pointerout', 'gotpointercapture', 'lostpointercapture',
                       'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout', 'click', 'dblclick', 'contextmenu',
                       'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'keydown', 'keyup', 'keypress', 'focusin', 'focusout', 'input', 'change' ] ) {
      host.addEventListener( t, e => e.stopPropagation() );
    }
    ui = buildUi();
    document.body.appendChild( host );
    setSnap( 'half' );
    renderTable();
    updateMode();
    const mq = window.matchMedia( SHEET_QUERY );
    if ( mq.addEventListener ) { mq.addEventListener( 'change', updateMode ); }
    window.addEventListener( 'resize', () => { if ( isOpen ) { renderGraph(); } else { placeAfterLayout(); } } );
    // the open button keeps clear of the sim's controls (placeOpenButton); a press in progress is never moved under
    window.addEventListener( 'pointerdown', () => { pressing = true; }, { capture: true, passive: true } );
    for ( const t of [ 'pointerup', 'pointercancel' ] ) {
      window.addEventListener( t, () => { pressing = false; if ( placeOnRelease ) { placeOnRelease = false; placeAfterLayout(); } }, { capture: true, passive: true } );
    }
    setInterval( () => { watchKit(); if ( !isOpen && !pressing && !document.hidden ) { placeOpenButton(); } }, LAYOUT.liveRefreshMs );
    watchKit();
    placeOpenButton();
    api.mounted = true;
  }

  function simReady() {
    if ( !window.phet ) { return document.readyState !== 'loading'; }
    const sim = helpers.sim();
    if ( !sim ) { return false; }
    const cc = sim.isConstructionCompleteProperty || sim._isConstructionCompleteProperty;
    if ( cc && cc.value === false ) { return false; }
    return !document.querySelector( '[id*="splash"]' );
  }

  // ------------------------------------------------------------------ public API
  const api = {
    simId: SIM,
    version: VERSION,
    storageKey: KEY,
    helpers,
    mounted: false,
    adapterRegistered: false,
    /**
     * Called once by adapters/<id>/adapter.mjs.
     * @param {{ simId: string, screenName?: () => string, read: () => Record<string, number|null>, apply?: (p: object) => any }} a
     * @returns {boolean}
     */
    register( a ) {
      if ( !a || a.simId !== SIM || typeof a.read !== 'function' ) {
        console.error( `bsshsDrawer.register: expected { simId: '${SIM}', read() }`, a );
        return false;
      }
      adapter = a;
      api.adapterRegistered = true;
      if ( ui ) { const n = shadow.querySelector( '.no-adapter' ); if ( n ) { n.remove(); } renderLive(); }
      return true;
    },
    open( which ) {
      if ( !ui ) { return false; }
      if ( which ) { if ( !TABS.some( t => t[ 0 ] === which ) ) { throw new Error( `unknown tab ${which}` ); } }
      const wasOpen = isOpen;
      isOpen = true;
      ui.root.toggleAttribute( 'data-open', true );
      ui.panel.classList.add( 'open' );
      ui.openBtn.setAttribute( 'aria-expanded', 'true' );
      if ( !wasOpen ) { setSnap( 'half' ); renderLegacy(); }
      showTab( which || tab );
      clearInterval( liveTimer );
      liveTimer = setInterval( renderLive, LAYOUT.liveRefreshMs );
      if ( !wasOpen ) { scheduleLayout( true ); }
      return true;
    },
    close() {
      if ( !ui ) { return; }
      isOpen = false;
      ui.root.removeAttribute( 'data-open' );
      ui.panel.classList.remove( 'open' );
      ui.openBtn.setAttribute( 'aria-expanded', 'false' );
      ui.confirm.hidden = true;
      clearInterval( liveTimer );
      scheduleLayout( false );
      placeAfterLayout();
    },
    isOpen: () => isOpen,
    /** Appends the current values as one row; returns a copy of the row (null without an adapter). */
    record() {
      if ( !adapter ) { return null; }
      const row = { time: new Date().toISOString(), screen: screenNow(), values: readNow() };
      log.rows.push( row );
      saveLog();
      renderTable( true );
      renderGraph();
      if ( ui ) { flashRecord( log.rows.length ); }
      return JSON.parse( JSON.stringify( row ) );
    },
    rows: () => JSON.parse( JSON.stringify( log.rows ) ),
    /** Current adapter values (sim units, null when unknown), without recording them. */
    read: () => readNow(),
    /** Current screen name as it would be recorded. */
    screenName: () => screenNow(),
    /** Clears this sim's log (no confirmation; the UI asks first). */
    clear() {
      log.rows = [];
      saveLog();
      renderTable();
      renderGraph();
      if ( ui ) { ui.feedback.textContent = ''; }
    },
    exportCsv: () => C.toCsv( { measurements: M, rows: log.rows } ),
    /** @param {string} graphId - a drawer.json graph id or 'free' @returns {Promise<Blob>} */
    exportPng( graphId ) {
      const spec = graphSpec( graphId );
      if ( !spec ) { return Promise.reject( new Error( `unknown graph ${graphId}` ) ); }
      const c = document.createElement( 'canvas' );
      // @canvas:begin
      drawGraph( c, spec, computeSeries( spec, ui && ui.screenSel.value ), { w: G.pngWidth, h: G.pngHeight, dpr: 1 } );
      // @canvas:end
      return new Promise( ( res, rej ) => c.toBlob( b => ( b ? res( b ) : rej( new Error( 'toBlob failed' ) ) ), 'image/png' ) );
    },
    /** Linear fits of a graph over all rows. @param {string} graphId */
    fits( graphId ) {
      const spec = graphSpec( graphId );
      return spec ? computeSeries( spec, null ).map( s => s.fit ) : null;
    },
    status: () => ( { ...DATA.status } ),
    hash: () => DATA.hash,
    legacy: () => legacyLogs().map( l => ( { version: l.version, rows: l.log.rows.length } ) ),
    layout: () => ( { mode: window.matchMedia( SHEET_QUERY ).matches ? 'sheet' : 'side', open: isOpen, snap: ui ? ui.panel.dataset.snap : null } ),
    /** Viewport rect of the open button (what tools/compare-layout.mjs --exclude-button skips). */
    buttonRect() {
      if ( !ui ) { return null; }
      const r = ui.openBtn.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    },
    /** Places the closed open button now (it also does so by itself); returns its place, null = the CSS place (no sim, or nothing free). */
    placeButton: () => placeOpenButton(),
    /** For automated checks only: put the model into a known state through the adapter. */
    async apply( params ) {
      if ( !adapter || typeof adapter.apply !== 'function' ) { throw new Error( 'adapter has no apply()' ); }
      await adapter.apply( params || {} );
    }
  };
  window.bsshsDrawer = api;

  ( function waitForSim() {
    if ( simReady() ) { mount(); }
    else { setTimeout( waitForSim, 100 ); }
  } )();
} )();
