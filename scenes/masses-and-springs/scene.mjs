// masses-and-springs as a real-time 3D lab (all four screens: 소개, 벡터, 에너지, 연습하기). World units are layout px of the
// PhET screen. Steel coil springs hang from a painted ceiling bar; their length, number of turns and wire thickness are the
// model's every frame (spring lengthProperty, naturalRestingLengthProperty through PhET's turn mapping, thicknessProperty), and
// in 「고정」 the coil is seen with PhET's own oblique 1 : 4 tilt, so it lies on the hidden 2D spring. The weights are steel (labelled)
// or painted (mystery, in the colour the model gives them) cylinders exactly as wide and tall as PhET's rectangles (model radius
// and cylinder height), each with a hook ring that interlocks with the spring's end eye where the model hangs it. Weights follow
// their hidden 2D nodes (the model positions); each one has its own depth lane in PhET's drawing order, so a dragged weight passes
// in front of springs, other weights, the bar and the shelf instead of through them. Rulers, the stopwatch, reference lines,
// vectors, the energy graph and the period trace stay PhET 2D (hidden while turning). Read-only: the scene never writes the model.
import { Group, Vector3, Color, Vector2, Mesh, BufferGeometry, BufferAttribute, MeshBasicMaterial } from 'three';
import { createStudio, L, canvasTexture, hex } from './studio.mjs';
import { dynamicTube, springPath, makeWeight, makeHangerBar, makeShelf, EYE } from './parts.mjs';
import { coilLoops, PHET_SPRING } from './derive.mjs';

const PX = PHET_SPRING.pxPerM;                       // view px per model metre (SpringScreenView)
const HOOK = { hookPx: PHET_SPRING.hookHeight * PX, hookCenterPx: PHET_SPRING.hookCenter * PX };
const SPRING_SHEAR = { x: 0, y: -1 / PHET_SPRING.aspectRatio }; // depth z moves the picture down by z / 4 (PhET's loop aspect ratio)
const BAR_DEPTH = 44;                                // ceiling bar, centred on the spring plane z = 0
const SHELF_Z = [ -205, 45 ];                        // shelf board depth (back, front)
const Z_BASE = -140;                                 // lane of a weight that overlaps nothing (on the shelf)
const GAP = 3;                                       // clearance between lanes (layout px)

/** Parses a colour string the model or a PhET node holds (the CSS-style strings PhET uses) with a token fallback. */
/** The string a PhET Text node shows (this sim generation: `text`; newer scenery: `string`), bidi marks removed, or null. */
const textOf = n => {
  const t = typeof n.text === 'string' ? n.text : typeof n.string === 'string' ? n.string : typeof n._text === 'string' ? n._text : null;
  return t === null ? null : t.replace( /[\u202a-\u202e\u2066-\u2069]/g, '' ).trim();
};
/** Font size (px) of a PhET Text node from its CSS font string, or the fallback. */
const fontPx = ( n, fallback ) => { const m = /([\d.]+)px/.exec( String( n.font || '' ) ); return m ? Number( m[ 1 ] ) : fallback; };
/**
 * Label band on the front of a weight (in the weight's y-up frame, axis x = z = 0): PhET's label text box `b` (MassNode frame,
 * y down) projected straight back onto the cylinder of radius `r`, so that seen from the front (「고정」, orthographic) every
 * letter sits exactly where PhET writes it, and seen turned it reads as printed on the weight. Texture u runs with the projected
 * x (not the arc length), so the letters are not squeezed toward the edges. Text wider than the cylinder is cut at its sides.
 */
function labelBand( b, r ) {
  const x0 = b.minX, x1 = b.maxX, yTop = -b.minY, yBot = -b.maxY;
  const a0 = Math.asin( Math.max( -0.999, Math.min( 0.999, x0 / r ) ) ), a1 = Math.asin( Math.max( -0.999, Math.min( 0.999, x1 / r ) ) );
  const N = 24, pos = [], uv = [], idx = [];
  for ( let j = 0; j <= N; j++ ) {
    const a = a0 + ( a1 - a0 ) * j / N, x = r * Math.sin( a ), z = r * Math.cos( a ), u = ( x - x0 ) / ( x1 - x0 );
    pos.push( x, yTop, z, x, yBot, z ); uv.push( u, 1, u, 0 );
    if ( j ) { const k = 2 * j; idx.push( k - 2, k - 1, k, k, k - 1, k + 1 ); }
  }
  const g = new BufferGeometry();
  g.setAttribute( 'position', new BufferAttribute( new Float32Array( pos ), 3 ) );
  g.setAttribute( 'uv', new BufferAttribute( new Float32Array( uv ), 2 ) );
  g.setIndex( idx );
  return g;
}
const colourOf = ( s, fallback ) => { const c = new Color(); try { c.setStyle( String( s ).replace( /\s+/g, '' ) ); return c; } catch { return fallback.clone(); } };

export default {
  create( kit ) {
    const st = createStudio( kit );
    const { mat, col, own, phys } = st;
    const view = kit.node( 'view' );
    const V2 = view.translation.constructor;
    /** layout bounds of a 2D node */
    const lb = id => { const n = kit.node( id ); return view.globalToLocalBounds( n.localToGlobalBounds( n.localBounds ) ); };
    const viewScale = () => { const m = view.getLocalToGlobalMatrix(); return Math.hypot( m.m00(), m.m10() ); };
    const lay = st.frame( 'view' ); st.setLayoutRoot( lay.root );
    const S = lay.stage;
    const spr = st.frame( 'view', SPRING_SHEAR ).stage;

    // ---- springs ----------------------------------------------------------------------------------------------------------
    const springIds = [ 'spring1', 'spring2' ].filter( id => kit.entry.nodes[ id ] );
    const springs = springIds.map( ( id, i ) => {
      const g = new Group(); g.name = id; spr.add( g );
      const tube = dynamicTube( mat.springSteel, Math.round( 6 + 4 * kit.quality.detail ) );
      g.add( tube.mesh );
      // the coil hangs in mid-air in front of the far wall: it stays out of the shadow map (it painted blurred ghost springs on the
      // wall). With VSM shadows three.js also draws RECEIVING meshes into the shadow map, so both flags go off.
      tube.mesh.traverse( o => { o.castShadow = false; o.receiveShadow = false; } );
      const mid = new Group(); g.add( mid );
      const s = { id, i, g, tube, mid, height: 0, loops: 0, lengthPx: 0, w: 1, x: 0, yBottom: 0, key: '' };
      kit.register( `${id}Coil`, g, { anchor: [ 0, 0, 0 ], value: () => s.loops } ); // the whole spring (it moves with its bottom end)
      kit.register( id, mid, { anchor: [ 0, 0, 0 ] } );
      kit.register( `${id}Length`, mid, { anchor: [ 0, 0, 0 ], value: () => s.height * viewScale() } ); // screen px, as the 2D node's bounds
      return s;
    } );
    const updateSprings = k => {
      for ( const s of springs ) {
        const node = kit.node( s.id );
        const len = k.read( `len${s.i}` ), nat = k.read( `nat${s.i}` ), thick = k.read( `thick${s.i}` );
        if ( typeof len !== 'number' || typeof nat !== 'number' || typeof thick !== 'number' ) { continue; }
        s.lengthPx = len * PX; s.loops = coilLoops( nat ); s.w = thick / 2;
        s.x = node.translation.x; s.yBottom = node.translation.y; // the 2D spring's origin is its bottom end (OscillatingSpringNode)
        s.g.position.copy( L( s.x, s.yBottom, 0 ) );
        const key = `${s.lengthPx.toFixed( 3 )}|${s.loops}|${s.w}`;
        if ( key !== s.key ) {
          s.key = key;
          const pts = springPath( s.lengthPx, s.loops );
          s.tube.set( pts, s.w );
          let lo = Infinity, hi = -Infinity;
          for ( const p of pts ) { lo = Math.min( lo, p.y ); hi = Math.max( hi, p.y ); }
          s.height = hi - lo + 2 * s.w; // drawn wire from the bottom of the eye to the top end, as the 2D node's bounds
          s.mid.position.set( 0, ( lo + hi ) / 2, 0 );
        }
      }
    };
    updateSprings( kit );

    // ---- ceiling bar --------------------------------------------------------------------------------------------------------
    const hangerNode = kit.node( 'hanger' );
    const hb = lb( 'hanger' );
    const labels = [];
    const findText = n => {
      const txt = textOf( n );
      if ( txt !== null && n.visible ) { const b = view.globalToLocalBounds( n.localToGlobalBounds( n.localBounds ) ); labels.push( { text: txt, cx: b.centerX, cy: b.centerY, size: fontPx( n, b.height / 1.3 ) } ); return; }
      for ( const c of n.children ) { findText( c ); }
    };
    findText( hangerNode );
    const barColour = colourOf( hangerNode.fill, col.metal );
    const bar = makeHangerBar( st, hb, BAR_DEPTH, labels, springs.map( s => s.x ), barColour );
    // In 「고정」 PhET's own spring numbers stay visible over the bar (truth hides only the hanger's own paint, mode `self`); while
    // turning they are hidden (orbitHide, they would float off the turned bar) and the same strings printed on the bar's front show.
    const barDecal = bar.getObjectByName( 'barLabels' );
    // the bar hangs in mid-air in front of the far wall: out of the shadow map like the coils (a blurred ghost bar on the wall)
    bar.traverse( o => { o.castShadow = false; o.receiveShadow = false; } );
    S.add( bar );

    // ---- shelf ----------------------------------------------------------------------------------------------------------------
    const shelfNode = kit.node( 'shelf' );
    const sb0 = lb( 'shelf' ), inset = ( shelfNode.lineWidth || 1 ) / 2;
    const sb = { minX: sb0.minX + inset, maxX: sb0.maxX - inset, minY: sb0.minY + inset, maxY: sb0.maxY - inset };
    S.add( makeShelf( st, sb, SHELF_Z[ 0 ], SHELF_Z[ 1 ], colourOf( shelfNode.fill, col.insulator ) ) );

    // ---- weights (one per element of the model's mass list; each follows its own 2D node) -------------------------------------
    const weights = new Map(); // pool key -> { w, obj, index, r, h, px, py }
    /** Rebuilds a weight's label band when PhET's label text, font, colour, place or the weight's radius changes. */
    const updateLabel = ( lab, massNode, r ) => {
      const tn = massNode ? massNode.children.find( c => textOf( c ) !== null ) : null;
      const txt = tn ? textOf( tn ) : '';
      if ( !tn || !txt || !tn.visible ) { lab.mesh.visible = false; return; }
      const b = tn.bounds, fill = tn.fill && tn.fill.toCSS ? tn.fill.toCSS() : String( tn.fill || '' );
      const key = `${txt}|${tn.font}|${fill}|${b.minX.toFixed( 2 )},${b.minY.toFixed( 2 )},${b.maxX.toFixed( 2 )},${b.maxY.toFixed( 2 )}|${r.toFixed( 2 )}`;
      lab.mesh.visible = true;
      if ( key === lab.key ) { return; }
      lab.key = key;
      const box = { minX: b.minX - 2, maxX: b.maxX + 2, minY: b.minY - 1, maxY: b.maxY + 1 };
      lab.mesh.geometry.dispose(); lab.mesh.geometry = labelBand( box, r + 0.2 );
      const K = 6, W = Math.ceil( ( box.maxX - box.minX ) * K ), H = Math.ceil( ( box.maxY - box.minY ) * K );
      const px = fontPx( tn, b.height / 1.3 );
      const font = /([\d.]+)px/.test( String( tn.font || '' ) ) ? String( tn.font ).replace( /([\d.]+)px/, `${px * K}px` ) : `700 ${px * K}px ${st.T.fontStack}`;
      if ( lab.tex ) { lab.tex.dispose(); }
      lab.tex = canvasTexture( W, H, ( c, cw, ch ) => {
        c.clearRect( 0, 0, cw, ch );
        c.fillStyle = hex( colourOf( fill, col.text ) ); c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText( txt, ( ( b.minX + b.maxX ) / 2 - box.minX ) * K, ( ( b.minY + b.maxY ) / 2 - box.minY ) * K );
      } );
      lab.mesh.material.map = lab.tex; lab.mesh.material.needsUpdate = true;
    };
    kit.pool( 'masses', {
      draggable: true,
      anchor: [ 0, 0, 0 ],
      create( rec ) {
        const c = colourOf( rec.color, col.metal );
        const hsl = c.getHSL( {} );
        const painted = rec.mysteryLabel || hsl.s > 0.12; // grey weights are bare steel, coloured ones are painted in PhET's colour
        const bodyMat = painted ?
                        phys( c, { metalness: 0.1, roughness: 0.42, clearcoat: 0.9, clearcoatRoughness: 0.18, envMapIntensity: 0.7 } ) :
                        phys( c.clone().lerp( col.metal, 0.35 ), { metalness: 0.9, roughness: 0.3, envMapIntensity: 1.1 } );
        const w = makeWeight( st, bodyMat, HOOK );
        const obj = new Group(), flip = new Group();
        flip.scale.y = -1; // the pool holder follows the MassNode frame (y down); the weight is built y up
        flip.add( w.group ); obj.add( flip );
        obj.userData.w = w;
        // PhET's mass label (「250 g」, 「?」) printed on the weight's front; the 2D label is hidden (truth) so that a weight in
        // front covers the label of the one behind it, as PhET's own drawing order does
        const label = new Mesh( new BufferGeometry(), new MeshBasicMaterial( { transparent: true, depthWrite: false, toneMapped: false } ) );
        label.renderOrder = 3; label.visible = false; label.userData.noPick = true; w.group.add( label );
        obj.userData.label = { mesh: label, key: '', tex: null };
        return obj;
      },
      update( obj, rec, info ) {
        let d = weights.get( info.key );
        if ( !d ) { d = { obj, w: obj.userData.w }; weights.set( info.key, d ); }
        d.index = info.index; obj.userData.index = info.index; // model list index (QA scripts read it)
        d.order = info.order; d.node = info.node; // PhET's drawing order in the mass layer (the dragged weight is moved to the front) and its 2D node
        d.r = ( rec.radiusProperty || 0 ) * PX; d.h = ( rec.cylinderHeightProperty || 0 ) * PX;
        d.px = rec.positionProperty ? rec.positionProperty.x * PX : 0; d.py = rec.positionProperty ? rec.positionProperty.y : 0;
        d.w.size( Math.max( d.r, 0.5 ), Math.max( d.h, 0.5 ) );
        updateLabel( obj.userData.label, info.node, Math.max( d.r, 0.5 ) );
      },
      dispose( obj, info ) {
        weights.delete( info.key );
        const lab = obj.userData.label;
        lab.mesh.geometry.dispose(); lab.mesh.material.dispose(); if ( lab.tex ) { lab.tex.dispose(); }
      }
    } );

    // ---- depth lanes ---------------------------------------------------------------------------------------------------------
    // Fixed things: springs (round coil), the bar with its clamps, the shelf board. A weight hanging on a spring sits in the spring
    // plane (z = 0, its ring interlocks with the spring's eye). Every other weight, in PhET's drawing order (later = in front; the
    // weight being dragged is moved to the front by PhET), goes to the shallowest lane from Z_BASE that clears everything it
    // overlaps on the screen. In 「고정」 (orthographic) a lane changes nothing on the screen.
    const ZERO = new V2( 0, 0 );
    const overlaps = ( a, b ) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const updateLanes = k => {
      if ( !weights.size ) { return; }
      const fixed = [];
      for ( const s of springs ) {
        const R = PHET_SPRING.radius * PHET_SPRING.aspectRatio + s.w;
        fixed.push( { x0: s.x - R - 1, x1: s.x + R + 1, y0: s.yBottom - s.lengthPx - 1, y1: s.yBottom + s.w + 1, z0: -R, z1: R } );
      }
      fixed.push( { x0: hb.minX, x1: hb.maxX, y0: hb.minY, y1: hb.maxY + 9, z0: -BAR_DEPTH / 2, z1: BAR_DEPTH / 2 } );
      fixed.push( { x0: sb.minX, x1: sb.maxX, y0: sb.minY, y1: sb.maxY + 3, z0: SHELF_Z[ 0 ], z1: SHELF_Z[ 1 ] } );
      const free = [];
      const list = [ ...weights.values() ].filter( d => d.node ).sort( ( a, b ) => ( a.order ?? 0 ) - ( b.order ?? 0 ) );
      for ( const d of list ) {
        const o = view.globalToLocalPoint( d.node.localToGlobalPoint( ZERO ) ); // the weight's model position on the screen (layout px)
        const box = { x0: o.x - d.r, x1: o.x + d.r, y0: o.y + 1, y1: o.y + HOOK.hookPx + d.h, r: d.r, d };
        if ( k.read( `att${d.index}` ) !== null ) { d.obj.position.z = 0; fixed.push( { ...box, z0: -d.r, z1: d.r } ); }
        else { free.push( box ); }
      }
      const placed = fixed.slice();
      for ( const b of free ) {
        let z = Z_BASE;
        for ( const p of placed ) { if ( overlaps( b, p ) ) { z = Math.max( z, p.z1 + b.r + GAP ); } }
        b.d.obj.position.z = z;
        placed.push( { ...b, z0: z - b.r, z1: z + b.r } );
      }
    };

    return {
      update( k ) {
        st.update( k );
        if ( barDecal ) { barDecal.visible = k.mode !== 'fixed'; } // 「고정」: PhET's own numbers show over the bar
        updateSprings( k );
        updateLanes( k );
      },
      dispose() {
        for ( const s of springs ) { s.tube.dispose(); }
        st.dispose();
      }
    };
  }
};
