// Draws the supply readout callout (readout-callout.mjs decides when and where): a light plate with PhET's readout text, screen-aligned,
// put back into 3D at the supply label's depth so it stays the measured size, and a thin leader line from the plate's bench-side edge
// to a dot on the supply case's edge nearest the plate (leaderEnd; not on its printed readout, QA r10). The style of the quantum-measurement callouts (scenes/quantum-measurement/callout-draw.mjs).
// Also reads what is drawn over the canvas (the kit's buttons, the drawer button, PhET's panels, the apparatus's own 2D buttons and
// texts that stay visible in 「돌려 보기」, the navigation bar) as boxes in canvas css px.
import { Group, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, LineSegments, LineBasicMaterial, BufferGeometry, BufferAttribute, Vector2, Vector3, Box3 } from 'three';
import { showReadout, placeReadout, glyphScreenPx, leaderEnd } from './readout-callout.mjs';

/** Callout type size (css px per em): the digits of the bundled sans font stand ~0.72 em, so >= 12 px at DSF 1 (MIN_DIGIT_PX; measured per text: state.plateDigitPx). */
export const CALLOUT_EM = 18;
const PAD = { x: 7, y: 4 }, SS = 3, DOT = 5; // plate padding (px), canvas supersampling, anchor dot diameter (px)

/** World units per css px at view depth `depth` (perspective) or for an orthographic camera. */
const unitsPerPx = ( cam, depth, H ) => ( cam.isOrthographicCamera ? ( cam.top - cam.bottom ) / ( cam.zoom || 1 ) / H : 2 * Math.max( 0, depth ) * Math.tan( cam.fov * Math.PI / 360 ) / H );

/**
 * Boxes drawn over the 3D canvas, in canvas css px: the kit's UI, the drawer's buttons, PhET's top-level nodes of the screen (the
 * apparatus node by its visible children: its 2D parts the kit put away do not block) and the navigation bar.
 * @param {any} kit @param {any} apparatus - the apparatus 2D node
 * @returns {{ x0: number, y0: number, x1: number, y1: number }[]}
 */
export function overCanvas( kit, apparatus ) {
  const out = [], cr = kit.renderer.domElement.getBoundingClientRect();
  const add = ( l, t, r, b ) => { if ( r - l > 0.5 && b - t > 0.5 ) { out.push( { x0: l - cr.left, y0: t - cr.top, x1: r - cr.left, y1: b - cr.top } ); } };
  const addEl = el => { if ( el && el.getClientRects().length && getComputedStyle( el ).visibility !== 'hidden' ) { const q = el.getBoundingClientRect(); add( q.left, q.top, q.right, q.bottom ); } };
  for ( const el of document.querySelectorAll( '[data-bsshs-kit="ui"] > *, [data-bsshs-kit="ui"] .bar > *' ) ) { if ( !el.hidden ) { addEl( el ); } }
  const host = document.getElementById( 'bsshs-drawer-host' );
  if ( host && host.shadowRoot ) { for ( const el of host.shadowRoot.querySelectorAll( 'button' ) ) { addEl( el ); } }
  const sim = window.phet && window.phet.joist && window.phet.joist.sim;
  const disp = sim && sim.display && sim.display.domElement;
  if ( !disp ) { return out; }
  const dr = disp.getBoundingClientRect();
  const addNode = ( n, inside = false ) => {
    if ( !n || !n.visible || n.opacity === 0 || kit.isHidden( n, { inherited: true } ) ) { return; }
    // the apparatus's 2D parts: the kit hides most of them in 「돌려 보기」 (opacity), so its own and its groups' boxes say nothing; only
    // the visible leaves (the light button, the band text) block
    if ( inside ) { if ( n.children.length ) { n.children.forEach( c => addNode( c, true ) ); return; } }
    else if ( n === apparatus ) { n.children.forEach( c => addNode( c, true ) ); return; }
    const g = n.globalBounds;
    if ( !g || ![ g.minX, g.minY, g.maxX, g.maxY ].every( Number.isFinite ) ) { return; }
    if ( ( g.maxX - g.minX ) * ( g.maxY - g.minY ) > 0.5 * dr.width * dr.height ) { return; } // a backdrop, not a panel
    add( dr.left + g.minX, dr.top + g.minY, dr.left + g.maxX, dr.top + g.maxY );
  };
  const screen = sim.selectedScreenProperty && sim.selectedScreenProperty.value;
  if ( screen && screen.view ) { for ( const c of screen.view.children ) { addNode( c ); } }
  addNode( sim.navigationBar );
  return out;
}

/**
 * @param {any} kit
 * @param {{ T: any, col: any, own: Function, css: ( c: any ) => string, withAlpha: ( c: any, a: number ) => string }} ctx
 * @param {{ label: { sp: any, c: HTMLCanvasElement, size: number, text: string|null }, apparatus: any, bench: any[], case: { obj: any, w: number, h: number }, text: () => string }} src
 *   label: the supply's 3D readout label (its sprite, canvas and font size); bench: the scene objects whose screen box is the bench's;
 *   case: the supply rig and its front face's size (the leader ends on that face's outline, local z = 0);
 *   text: the readout text (readoutText of the supply's 2D readout parts)
 */
export function createReadoutCallout( kit, ctx, src ) {
  const { T, col, own, css, withAlpha } = ctx;
  const group = new Group(); group.name = 'readoutCallout'; group.visible = false; kit.add( group );
  const font = `600 ${CALLOUT_EM * SS}px ${T.fontStack}`;
  const sp = new Sprite( own( new SpriteMaterial( { transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
  sp.renderOrder = 31; sp.userData.noPick = true; sp.name = 'callout:supply'; group.add( sp );
  let plateKey = null, plateW = 0, plateH = 0;
  const paint = text => {
    if ( text === plateKey ) { return; }
    const m = document.createElement( 'canvas' ).getContext( '2d' ); m.font = font;
    const tm = m.measureText( text ), dm = m.measureText( text.replace( /[^0-9.\-\u2212]/g, '' ) || '0' );
    state.plateDigitPx = ( dm.actualBoundingBoxAscent + dm.actualBoundingBoxDescent ) / SS; // the plate's digits on screen (css px)
    plateW = Math.ceil( tm.width / SS + 2 * PAD.x ); plateH = Math.ceil( CALLOUT_EM * 1.2 + 2 * PAD.y );
    const c = document.createElement( 'canvas' ); c.width = plateW * SS; c.height = plateH * SS;
    const g = c.getContext( '2d' );
    g.fillStyle = withAlpha( col.surface, 0.94 ); g.strokeStyle = css( col.line ); g.lineWidth = SS;
    g.beginPath(); g.roundRect( SS / 2, SS / 2, c.width - SS, c.height - SS, 4 * SS ); g.fill(); g.stroke();
    g.fillStyle = css( col.text ); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText( text, c.width / 2, c.height / 2 );
    const tex = new CanvasTexture( c ); tex.colorSpace = SRGBColorSpace;
    if ( sp.material.map ) { sp.material.map.dispose(); }
    sp.material.map = tex; sp.material.needsUpdate = true;
    plateKey = text;
  };
  const linePos = new Float32Array( 6 );
  const lineGeo = own( new BufferGeometry() ); lineGeo.setAttribute( 'position', new BufferAttribute( linePos, 3 ) );
  const line = new LineSegments( lineGeo, own( new LineBasicMaterial( { color: col.text.clone(), transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
  line.renderOrder = 31; line.frustumCulled = false; line.userData.noPick = true; group.add( line );
  const dotTex = ( () => {
    const c = document.createElement( 'canvas' ); c.width = c.height = 32; const g = c.getContext( '2d' );
    g.fillStyle = css( col.text ); g.beginPath(); g.arc( 16, 16, 12, 0, Math.PI * 2 ); g.fill();
    g.strokeStyle = css( col.surface ); g.lineWidth = 4; g.stroke();
    const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; return own( t );
  } )();
  const dot = new Sprite( own( new SpriteMaterial( { map: dotTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
  dot.renderOrder = 32; dot.userData.noPick = true; group.add( dot );

  // the 3D label's digit height in its canvas px (the font's real glyph box of the text it prints), cached per text
  const glyph = { key: null, px: 0 };
  const digitCanvasPx = () => {
    const l = src.label;
    const t = l.text || '';
    if ( glyph.key !== t ) { const g = l.c.getContext( '2d' ); g.font = `600 ${l.size * 2}px ${T.fontStack}`; const d = t.replace( /[^0-9.\-\u2212]/g, '' ) || '0'; const q = g.measureText( d ); glyph.px = q.actualBoundingBoxAscent + q.actualBoundingBoxDescent; glyph.key = t; }
    return glyph.px;
  };

  const vp = new Vector2(), w0 = new Vector3(), n0 = new Vector3(), q = new Vector3(), gs = new Vector3(), ls = new Vector3(), bb = new Box3();
  let blocked = [], blockedAt = -Infinity, blockedKey = '';
  const state = { shown: false, digitPx: 0, plateDigitPx: 0, place: null, text: '' }; // this frame's layout (returned with the callout)
  return {
    group, state,
    /** Lays out and draws the callout for this frame (hidden unless showReadout says so and a place fits). @param {string} mode */
    update( mode ) {
      const cam = kit.camera, l = src.label;
      kit.renderer.getSize( vp ); const W = vp.x, H = vp.y;
      const text = src.text();
      state.text = text;
      if ( !cam || !( W > 0 && H > 0 ) || !l.sp.visible ) { group.visible = false; state.shown = false; return false; }
      // on-screen height of the 3D label's digits: sprite height (world) at its depth
      l.sp.updateMatrixWorld( true ); l.sp.getWorldPosition( w0 ); l.sp.getWorldScale( ls );
      const depth = -n0.copy( w0 ).applyMatrix4( cam.matrixWorldInverse ).z, upp = unitsPerPx( cam, depth, H );
      state.digitPx = glyphScreenPx( digitCanvasPx(), l.c.height, Math.abs( ls.y ), upp );
      if ( !showReadout( { mode, W, H, digitPx: state.digitPx, text } ) ) { group.visible = false; state.shown = false; state.place = null; return false; }
      const now = performance.now(), key = `${W}x${H}`;
      if ( now - blockedAt > 250 || key !== blockedKey ) { blocked = overCanvas( kit, src.apparatus ); blockedAt = now; blockedKey = key; }
      const scr = v => { n0.copy( v ).project( cam ); return { x: ( n0.x + 1 ) / 2 * W, y: ( 1 - n0.y ) / 2 * H, z: n0.z }; };
      const bench = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for ( const o of src.bench ) {
        bb.setFromObject( o );
        if ( bb.isEmpty() ) { continue; }
        for ( let i = 0; i < 8; i++ ) { const s = scr( q.set( i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z ) ); bench.x0 = Math.min( bench.x0, s.x ); bench.x1 = Math.max( bench.x1, s.x ); bench.y0 = Math.min( bench.y0, s.y ); bench.y1 = Math.max( bench.y1, s.y ); }
      }
      paint( text );
      const a = scr( w0 );
      const r = placeReadout( { view: { x0: 0, y0: 0, x1: W, y1: H }, blocked, bench, anchor: a, w: plateW, h: plateH } );
      state.place = r;
      if ( !r ) { group.visible = false; state.shown = false; return false; }
      group.visible = true; state.shown = true;
      group.updateMatrixWorld( true ); group.getWorldScale( gs ); const k = 1 / Math.max( 1e-9, Math.abs( gs.x ) );
      const toLocal = ( x, y, z ) => group.worldToLocal( q.set( x / W * 2 - 1, 1 - y / H * 2, z ).unproject( cam ) ).clone();
      sp.position.copy( toLocal( r.x, r.y, a.z ) ); sp.scale.set( r.w * upp * k, r.h * upp * k, 1 );
      const ex = r.side === 'left' ? r.x + r.w / 2 : r.x - r.w / 2;
      // the leader's far end: the supply case's front-face outline, the point nearest the plate's edge (not the printed label)
      const cs = src.case, hw = cs.w / 2, hh = cs.h / 2;
      const corners = [ [ -hw, hh ], [ hw, hh ], [ hw, -hh ], [ -hw, -hh ] ].map( ( [ x, y ] ) => cs.obj.localToWorld( new Vector3( x, y, 0 ) ) );
      const end = leaderEnd( { x: ex, y: r.y }, corners.map( c => scr( c ) ) );
      const tip = end ? corners[ end.i ].clone().lerp( corners[ ( end.i + 1 ) % 4 ], end.t ) : w0;
      const e = toLocal( ex, r.y, a.z ), t = group.worldToLocal( q.copy( tip ) ).clone();
      linePos.set( [ e.x, e.y, e.z, t.x, t.y, t.z ] ); lineGeo.attributes.position.needsUpdate = true;
      dot.position.copy( t ); dot.scale.set( DOT * upp * k, DOT * upp * k, 1 );
      return true;
    },
    hide() { group.visible = false; state.shown = false; },
    dispose() { if ( sp.material.map ) { sp.material.map.dispose(); } }
  };
}
