// Draws the photons bench's callouts (callouts.mjs lays them out): a light plate with the caption at CALLOUT_EM css px per screen
// px, screen-aligned, put back into 3D at its device's depth so it stays the measured size, and a thin leader line from the plate's
// bench-side edge to a dot on the device. Also reads what is drawn over the canvas (the kit's buttons and caption, the drawer button,
// PhET's own panels and navigation bar) as boxes in canvas px.
import { Group, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, LineSegments, LineBasicMaterial, BufferGeometry, BufferAttribute, Vector2, Vector3 } from 'three';
import { css, withAlpha } from './common.mjs';
import { layoutCallouts, wrapWords } from './callouts.mjs';

/** Callout type size (css px per em). Hangul glyphs fill ~0.8-0.86 em, so they stand >= 12 px tall at DSF 1 (QA round 6 target; measured 11 px at 14, 11-13 at 15, by line position). */
export const CALLOUT_EM = 16;
const PAD = { x: 6, y: 3 }, LINE = 1.2, SS = 3; // plate padding (px), line height (em), supersampling of the canvas
const DOT = 5;                                   // the anchor dot's diameter (px)

/** World units per css px at view depth `depth` (perspective) or for an orthographic camera. */
const unitsPerPx = ( cam, depth, H ) => ( cam.isOrthographicCamera ? ( cam.top - cam.bottom ) / ( cam.zoom || 1 ) / H : 2 * Math.max( 0, depth ) * Math.tan( cam.fov * Math.PI / 360 ) / H );

/**
 * Boxes drawn over the 3D canvas, in canvas css px: the kit's toggle / back button / caption, the drawer's buttons, PhET's top-level
 * nodes of the screen (visible, not put away by the kit, not a whole-screen backdrop) and its navigation bar.
 * @param {any} kit @returns {{ x0: number, y0: number, x1: number, y1: number }[]}
 */
export function overCanvas( kit ) {
  const out = [], cr = kit.renderer.domElement.getBoundingClientRect();
  const add = ( l, t, r, b ) => { if ( r - l > 0.5 && b - t > 0.5 ) { out.push( { x0: l - cr.left, y0: t - cr.top, x1: r - cr.left, y1: b - cr.top } ); } };
  const addEl = el => { if ( el && el.getClientRects().length && getComputedStyle( el ).visibility !== 'hidden' ) { const q = el.getBoundingClientRect(); add( q.left, q.top, q.right, q.bottom ); } };
  for ( const el of document.querySelectorAll( '[data-bsshs-kit="ui"] > *' ) ) { addEl( el ); }
  const host = document.getElementById( 'bsshs-drawer-host' );
  if ( host && host.shadowRoot ) { for ( const el of host.shadowRoot.querySelectorAll( 'button' ) ) { addEl( el ); } }
  const sim = window.phet && window.phet.joist && window.phet.joist.sim;
  const disp = sim && sim.display && sim.display.domElement;
  if ( !disp ) { return out; }
  const dr = disp.getBoundingClientRect();
  const addNode = n => {
    if ( !n || !n.visible || n.opacity === 0 || kit.isHidden( n, { inherited: true } ) ) { return; }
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
 * @param {any} kit @param {{ T: any, col: any, own: Function }} ctx
 * @param {string[]} ids - caption ids, in a fixed order
 */
export function createCallouts( kit, ctx ) {
  const { T, col, own } = ctx;
  const group = new Group(); group.name = 'callouts'; group.visible = false; kit.add( group );
  const font = `600 ${CALLOUT_EM * SS}px ${T.fontStack}`;
  const measure = document.createElement( 'canvas' ).getContext( '2d' );
  const width = s => { measure.font = font; return measure.measureText( s ).width / SS; };
  const plates = new Map(); // id -> { sp, key, w, h, lines }
  const plate = id => {
    let p = plates.get( id );
    if ( !p ) {
      const sp = new Sprite( own( new SpriteMaterial( { transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
      sp.renderOrder = 31; sp.userData.noPick = true; sp.name = `callout:${id}`; group.add( sp );
      p = { sp, key: null, w: 0, h: 0, lines: [] }; plates.set( id, p );
    }
    return p;
  };
  /** Plate size (css px) for `text` wrapped to maxW; repaints the texture when the lines change. */
  const size = ( id, text, maxW ) => {
    const lines = wrapWords( text, maxW - 2 * PAD.x, width );
    const w = Math.ceil( Math.max( ...lines.map( width ) ) + 2 * PAD.x ), h = Math.ceil( lines.length * LINE * CALLOUT_EM + 2 * PAD.y );
    const p = plate( id ), key = lines.join( '\n' );
    if ( key !== p.key ) {
      p.key = key; p.w = w; p.h = h; p.lines = lines;
      const c = document.createElement( 'canvas' ); c.width = w * SS; c.height = h * SS;
      const g = c.getContext( '2d' );
      g.fillStyle = withAlpha( col.surface, 0.94 ); g.strokeStyle = css( col.line ); g.lineWidth = SS;
      g.beginPath(); g.roundRect( SS / 2, SS / 2, c.width - SS, c.height - SS, 4 * SS ); g.fill(); g.stroke();
      g.fillStyle = css( col.text ); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach( ( s, i ) => g.fillText( s, c.width / 2, ( PAD.y + ( i + 0.5 ) * LINE * CALLOUT_EM ) * SS ) );
      const tex = new CanvasTexture( c ); tex.colorSpace = SRGBColorSpace;
      if ( p.sp.material.map ) { p.sp.material.map.dispose(); }
      p.sp.material.map = tex; p.sp.material.needsUpdate = true;
    }
    return { w, h };
  };
  // leader lines (one segment per caption) and anchor dots
  const MAXN = 8;
  const linePos = new Float32Array( MAXN * 6 );
  const lineGeo = own( new BufferGeometry() ); lineGeo.setAttribute( 'position', new BufferAttribute( linePos, 3 ) );
  const lines = new LineSegments( lineGeo, own( new LineBasicMaterial( { color: col.text.clone(), transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
  lines.renderOrder = 31; lines.frustumCulled = false; lines.userData.noPick = true; group.add( lines );
  const dotTex = ( () => {
    const c = document.createElement( 'canvas' ); c.width = c.height = 32; const g = c.getContext( '2d' );
    g.fillStyle = css( col.text ); g.beginPath(); g.arc( 16, 16, 12, 0, Math.PI * 2 ); g.fill();
    g.strokeStyle = css( col.surface ); g.lineWidth = 4; g.stroke();
    const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; return own( t );
  } )();
  const dots = [];
  const dot = i => {
    while ( dots.length <= i ) { const d = new Sprite( own( new SpriteMaterial( { map: dotTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) ); d.renderOrder = 32; d.userData.noPick = true; group.add( d ); dots.push( d ); }
    return dots[ i ];
  };

  const vp = new Vector2(), w0 = new Vector3(), n0 = new Vector3(), q = new Vector3(), gs = new Vector3();
  let blocked = [], blockedAt = -Infinity, blockedKey = '';
  return {
    group,
    /**
     * Lays out and draws the callouts for this frame; false (nothing drawn) when they do not fit or the display is not tall.
     * @param {{ id: string, text: string, world: Vector3 }[]} items - caption text and the device point (world) its line ends on
     * @param {Vector3[]} benchPts - world points whose screen box is the bench's
     */
    update( items, benchPts ) {
      const cam = kit.camera;
      kit.renderer.getSize( vp ); const W = vp.x, H = vp.y;
      if ( !cam || !( W > 0 && H > 0 ) || !( H > W ) || items.length > MAXN ) { group.visible = false; return false; }
      const now = performance.now(), key = `${W}x${H}`;
      if ( now - blockedAt > 250 || key !== blockedKey ) { blocked = overCanvas( kit ); blockedAt = now; blockedKey = key; }
      const scr = v => { n0.copy( v ).project( cam ); return { x: ( n0.x + 1 ) / 2 * W, y: ( 1 - n0.y ) / 2 * H, z: n0.z }; };
      const bench = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for ( const p of benchPts ) { const s = scr( p ); bench.x0 = Math.min( bench.x0, s.x ); bench.x1 = Math.max( bench.x1, s.x ); bench.y0 = Math.min( bench.y0, s.y ); bench.y1 = Math.max( bench.y1, s.y ); }
      const anchors = new Map( items.map( it => [ it.id, scr( it.world ) ] ) );
      const text = new Map( items.map( it => [ it.id, it.text ] ) );
      const res = layoutCallouts( { view: { x0: 0, y0: 0, x1: W, y1: H }, blocked, bench, items: items.map( it => ( { id: it.id, anchor: anchors.get( it.id ) } ) ), size: ( id, maxW ) => size( id, text.get( id ), maxW ) } );
      if ( !res ) { group.visible = false; return false; }
      group.visible = true;
      group.updateMatrixWorld( true ); group.getWorldScale( gs ); const k = 1 / Math.max( 1e-9, Math.abs( gs.x ) );
      const toLocal = ( x, y, z ) => group.worldToLocal( q.set( x / W * 2 - 1, 1 - y / H * 2, z ).unproject( cam ) ).clone();
      let i = 0;
      for ( const [ id, p ] of plates ) { p.sp.visible = !!res[ id ]; }
      for ( const it of items ) {
        const r = res[ it.id ], a = anchors.get( it.id ), pl = plates.get( it.id );
        const depth = -w0.copy( it.world ).applyMatrix4( cam.matrixWorldInverse ).z, upp = unitsPerPx( cam, depth, H );
        pl.sp.position.copy( toLocal( r.x, r.y, a.z ) ); pl.sp.scale.set( r.w * upp * k, r.h * upp * k, 1 );
        pl.sp.userData.place = { x: r.x, y: r.y, w: r.w, h: r.h, side: r.side, em: CALLOUT_EM, lines: pl.lines.length };
        const ex = r.side === 'left' ? r.x + r.w / 2 : r.x - r.w / 2;
        const e = toLocal( ex, r.y, a.z ), t = group.worldToLocal( w0.copy( it.world ) );
        linePos.set( [ e.x, e.y, e.z, t.x, t.y, t.z ], i * 6 );
        const d = dot( i ); d.visible = true; d.position.copy( t ); d.scale.set( DOT * upp * k, DOT * upp * k, 1 );
        i++;
      }
      for ( let j = i; j < dots.length; j++ ) { dots[ j ].visible = false; }
      lineGeo.setDrawRange( 0, i * 2 ); lineGeo.attributes.position.needsUpdate = true;
      return true;
    },
    hide() { group.visible = false; }
  };
}
