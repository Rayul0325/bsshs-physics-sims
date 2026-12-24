// 소개 (intro) screen: a lab bench with two heater-coolers in wire stands, an iron block and a brick, a beaker of water and a
// beaker of olive oil. Every position is the model's (the 3D objects follow the hidden 2D nodes, which follow the model), fluid
// levels and their colours are the model's, the flame and the ice follow PhET's own flame/ice pictures (heat-cool level), and
// the energy chunks are drawn from the model's chunk list. PhET draws this screen in an oblique projection (a point at depth z,
// toward the viewer, is drawn shifted by (-0.25 z, +0.25 z) px: EFACConstants.Z_TO_X/Y_OFFSET_MULTIPLIER): in 「고정」 the
// block and stand stages carry exactly that shear, and the round beakers and pails the vertical squash of their own ellipses,
// so each hidden 2D node lies on its 3D object. Read-only: the scene never writes the model.
import { Group, Mesh, Vector3, Color, BoxGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry, MeshBasicMaterial, SRGBColorSpace, Texture, RepeatWrapping } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { L, canvasTexture, imageColour, imageOf, hex } from './studio.mjs';
import { makeChunkTokens, makeBucket, makeFlame, makeIce, makeBeaker } from './parts.mjs';
import { EFAC, chunkLayout } from './derive.mjs';

/** A wood-grain texture in the colour PhET's own bench picture has. */
function woodTexture( st, base ) {
  const dark = base.clone().multiplyScalar( 0.86 ), light = base.clone().lerp( st.col.surface, 0.18 );
  const t = canvasTexture( 512, 128, ( g, w, h ) => {
    g.fillStyle = hex( base ); g.fillRect( 0, 0, w, h );
    for ( let i = 0; i < 46; i++ ) { // long grain lines with slow waves (deterministic: no random numbers)
      const y0 = ( i * 37 ) % h, amp = 1.5 + ( i % 5 ), ph = i * 1.3;
      g.strokeStyle = hex( i % 3 ? dark : light ); g.globalAlpha = 0.18 + 0.12 * ( i % 4 ) / 3; g.lineWidth = 1 + ( i % 3 );
      g.beginPath();
      for ( let x = 0; x <= w; x += 8 ) { const y = y0 + amp * Math.sin( x / 60 + ph ); if ( x ) { g.lineTo( x, y ); } else { g.moveTo( x, y ); } }
      g.stroke();
    }
    g.globalAlpha = 1;
  } );
  t.wrapS = RepeatWrapping; t.wrapT = RepeatWrapping;
  return t;
}

/**
 * Name plate for 「돌려 보기」: PhET's own label text (its string and font) painted on a plane that lies on the object's front, so a
 * turned block or beaker keeps its name (the 2D label is hidden while turning because it would float off the object). `w` x `hgt`
 * in layout px. set( text ) repaints only when the text changes.
 */
function namePlate( st, w, hgt, font ) {
  const tex = canvasTexture( 512, Math.round( 512 * hgt / w ), () => {} );
  st.own( tex );
  const m = new Mesh( st.own( new PlaneGeometry( w, hgt ) ), st.own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
  m.renderOrder = 9; m.userData.noPick = true; m.castShadow = false; m.visible = false;
  let shown = null;
  m.userData.set = text => {
    if ( text === shown ) { return; }
    shown = text;
    const c = tex.image.getContext( '2d' ), W = tex.image.width, H = tex.image.height;
    c.clearRect( 0, 0, W, H );
    if ( text ) {
      const family = ( font && font.match( /px\s+(.+)$/ ) || [] )[ 1 ] || st.T.fontStack;
      let px = H * 0.62;
      c.font = `${px}px ${family}`;
      const tw = c.measureText( text ).width;
      if ( tw > W * 0.94 ) { px *= W * 0.94 / tw; c.font = `${px}px ${family}`; }
      c.fillStyle = hex( st.col.text ); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText( text, W / 2, H / 2 + px * 0.04 );
    }
    tex.needsUpdate = true;
  };
  return m;
}
/** the text and font of a PhET label (a Text node, or the first Text below a RichText/Node; this scenery keeps the text in
 * `text`/`_text`, newer scenery in `string`), or null */
function labelOf( n, depth = 0 ) {
  if ( !n || depth > 3 ) { return null; }
  const t = [ n.string, n.text, n._text ].find( v => typeof v === 'string' && v.trim() );
  if ( t ) {
    const f = typeof n.font === 'string' ? n.font : n.font && typeof n.font.toCSS === 'function' ? n.font.toCSS() : typeof n._font === 'string' ? n._font : null;
    return { text: t, font: f };
  }
  for ( const c of n.children || [] ) { const r = labelOf( c, depth + 1 ); if ( r ) { return r; } }
  return null;
}

export function buildIntro( kit, st ) {
  const { mesh, mat, own, phys, col } = st;
  const SH_BLOCK = { x: EFAC.zToX, y: EFAC.zToY };
  const lay = st.frame( 'view', SH_BLOCK ); st.setLayoutRoot( lay.root );
  const S = lay.stage;
  const view = kit.node( 'view' );
  const V2 = view.translation.constructor;
  /** a point of a 2D node in layout px */
  const layoutOf = ( nodeId, x = 0, y = 0 ) => view.globalToLocalPoint( kit.node( nodeId ).localToGlobalPoint( new V2( x, y ) ) );
  // the sim's model-to-view mapping (EFACIntroScreenView): model origin drawn at (round(width / 2), round(0.85 height)) of the
  // layout bounds, EFACConstants.INTRO_MVT_SCALE_FACTOR px per m, y inverted
  const s = EFAC.introScale;
  const lb = view.layoutBounds;
  const origin = { x: Math.round( lb.width * 0.5 ), y: Math.round( lb.height * 0.85 ) };
  const mx = x => origin.x + s * x, my = y => origin.y - s * y;
  const GROUND = my( 0 );

  // ---- bench: a wooden top whose front edge is where PhET's shelf picture has it, and a cabinet front below ------------------
  const shelfImg = imageOf( kit.node( 'shelf' ) );
  const woodBase = ( shelfImg && imageColour( shelfImg, 0.3, 0.15, 0.7, 0.45 ) ) || col.insulator.clone();
  const wood = woodTexture( st, woodBase ); own( wood );
  const topMat = phys( col.surface, { map: wood, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.5 } );
  wood.repeat.set( 6, 1 );
  const edgeMat = phys( woodBase.clone().multiplyScalar( 0.82 ), { roughness: 0.6, clearcoat: 0.2 } );
  const BENCH_Z0 = -150, BENCH_Z1 = 40; // the top runs from behind everything to the front edge PhET draws at y = ground + 10 (z = 40)
  const bench = new Group(); bench.name = 'bench'; S.add( bench );
  const top = mesh( new BoxGeometry( 2600, 14, BENCH_Z1 - BENCH_Z0 ), topMat, bench, L( 512, GROUND + 7, ( BENCH_Z0 + BENCH_Z1 ) / 2 ) ); top.castShadow = false; top.userData.noPick = true;
  const front = mesh( new BoxGeometry( 2600, 260, 20 ), edgeMat, bench, L( 512, GROUND + 14 + 130, BENCH_Z1 - 12 ) ); front.castShadow = false; front.userData.noPick = true;

  // ---- burners: wire stand (model bounds of the burner), steel pail, flame and ice following PhET's pictures --------------
  const burners = [];
  const STAND_DEPTH = ( 0.2 * 0.075 * s ) * Math.SQRT1_2 / 0.25; // BURNER_EDGE_TO_HEIGHT_RATIO x height, drawn at 45 deg: 72 px of depth
  for ( const side of [ 'L', 'R' ] ) {
    const x0 = mx( kit.read( `burner${side}MinX` ) ), x1 = mx( kit.read( `burner${side}MaxX` ) ), yTop = my( kit.read( `burner${side}Top` ) );
    const stand = new Group(); stand.name = `stand${side}`; S.add( stand );
    const inset = 6, rod = 2.8, zr = STAND_DEPTH / 2 - inset;
    const xs = [ x0 + inset, x1 - inset ];
    for ( const x of xs ) {
      for ( const z of [ -zr, zr ] ) {
        mesh( new CylinderGeometry( rod, rod, GROUND - yTop - rod, 16 ), mat.darkSteel, stand, L( x, ( GROUND + yTop + rod ) / 2, z ) );
        mesh( new CylinderGeometry( rod + 2.2, rod + 2.6, 3, 18 ), mat.rubber, stand, L( x, GROUND - 1.5, z ) );
        mesh( new SphereGeometry( rod + 0.6, 14, 10 ), mat.darkSteel, stand, L( x, yTop + rod, z ) );
      }
    }
    for ( const z of [ -zr, zr ] ) { const r = mesh( new CylinderGeometry( rod, rod, xs[ 1 ] - xs[ 0 ], 16 ), mat.darkSteel, stand, L( ( xs[ 0 ] + xs[ 1 ] ) / 2, yTop + rod, z ) ); r.rotation.z = Math.PI / 2; }
    for ( const x of xs ) { const r = mesh( new CylinderGeometry( rod, rod, 2 * zr, 16 ), mat.darkSteel, stand, L( x, yTop + rod, 0 ) ); r.rotation.x = Math.PI / 2; }
    // the pail, in the frame of PhET's HeaterCoolerBack (rim ellipse) with the squash of that ellipse
    const rimB = kit.node( `rim${side}` ).localBounds, frontB = kit.node( `pailFront${side}` ).localBounds;
    const rx = rimB.width / 2 - 1, ry = rimB.height / 2 - 1, kB = ry / rx;
    const rTop = rx, rBottom = rx * 0.8;
    const bottomY = frontB.maxY - 1 - kB * rBottom;
    const pf = st.frame( `back${side}`, { x: 0, y: -kB } );
    makeBucket( st, pf.stage, { cx: ( rimB.minX + rimB.maxX ) / 2, rimY: ( rimB.minY + rimB.maxY ) / 2, rTop, rBottom, bottomY } );
    // a gas hose from the back of the pail along the bench (PhET's little hose picture)
    // flame and ice: in the frames of PhET's flame and ice pictures (they rise out of the pail with the heat-cool level)
    const fNode = kit.node( `flame${side}` ), iNode = kit.node( `ice${side}` );
    const ff = st.frame( `flame${side}`, { x: 0, y: -kB } ), fi = st.frame( `ice${side}`, { x: 0, y: -kB } );
    const flame = makeFlame( st, ff.stage, fNode.localBounds.width, fNode.localBounds.height );
    const ice = makeIce( st, fi.stage, iNode.localBounds.width, iNode.localBounds.height );
    kit.register( `flame${side}`, ff.root, { anchor: [ fNode.localBounds.centerX, fNode.localBounds.centerY, 0 ] } );
    kit.register( `ice${side}`, fi.root, { anchor: [ iNode.localBounds.centerX, iNode.localBounds.centerY, 0 ] } );
    burners.push( { side, flame, ice, fNode, iNode, ffRoot: ff.root, fiRoot: fi.root, yTop } );
  }

  // ---- blocks and beakers by SLOT: PhET reorders the block nodes and the beaker nodes (moveToFront by depth) whenever one moves,
  // so a slot is "the node at child index i of its layer", read every frame; which block or beaker that node is (iron or brick,
  // water or oil) is decided by the nearest model position, and the slot takes that object's surface and fluid. The 2D node at a
  // truth path and the 3D object registered for it are then always the same thing, however the sim has ordered them.
  const blockLayer = kit.node( 'blockLayer' ), beakerLayer = kit.node( 'beakerLayer' );
  const O = new V2( 0, 0 );
  const slotAt = ( layer, i ) => { const c = layer.children[ i ]; return c ? view.globalToLocalPoint( c.localToGlobalPoint( O ) ) : null; };
  const toL = p => ( p ? { x: mx( p.x ), y: my( p.y ) } : null );
  const nearest = ( at, cands ) => { let best = null, d = Infinity; for ( const [ name, q ] of Object.entries( cands ) ) { if ( !q ) { continue; } const e = Math.hypot( at.x - q.x, at.y - q.y ); if ( e < d ) { d = e; best = name; } } return best; };
  const blockCands = () => ( { iron: toL( kit.read( 'ironPos' ) ), brick: toL( kit.read( 'brickPos' ) ) } );
  const beakerCands = () => ( { water: toL( kit.read( 'waterPos' ) ), oil: toL( kit.read( 'oilPos' ) ) } );

  // block surfaces: PhET's own face pictures, taken from the node that IS that block when the screen opens
  const blockMat = {};
  for ( let i = 0; i < 2; i++ ) {
    const at = slotAt( blockLayer, i ), who = at && nearest( at, blockCands() );
    if ( !who || blockMat[ who ] ) { continue; }
    const img = imageOf( blockLayer.children[ i ].children[ 4 ] ); // BlockNode child 4: the front face
    let map = null;
    if ( img ) { map = own( new Texture( img ) ); map.colorSpace = SRGBColorSpace; map.needsUpdate = true; if ( img.complete === false ) { img.addEventListener( 'load', () => { map.needsUpdate = true; } ); } }
    blockMat[ who ] = phys( col.surface, who === 'iron' ? { map, metalness: 0.55, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3, envMapIntensity: 0.9 } : { map, metalness: 0, roughness: 0.88, envMapIntensity: 0.35 } );
  }
  for ( const who of [ 'iron', 'brick' ] ) { if ( !blockMat[ who ] ) { blockMat[ who ] = phys( who === 'iron' ? col.metal : col.positive, { roughness: 0.6 } ); } }
  const blockW = ( kit.read( 'ironWidth' ) || 0.045 ) * s; // both blocks are 4.5 cm cubes (Block.width)
  // the blocks' names as PhET writes them (BlockNode child 6), keyed by which block the node is
  const blockName = {};
  for ( let i = 0; i < 2; i++ ) {
    const at = slotAt( blockLayer, i ), who = at && nearest( at, blockCands() ), lab = labelOf( blockLayer.children[ i ] && blockLayer.children[ i ].children[ 6 ] );
    if ( who && lab ) { blockName[ who ] = lab; }
  }
  const blocks = [ 'A', 'B' ].map( ( slot, i ) => {
    const g = new Group(); g.name = `block${slot}`; S.add( g );
    const body = mesh( new RoundedBoxGeometry( blockW, blockW, blockW, 3, 1.5 ), blockMat.iron, g, new Vector3( 0, blockW / 2, 0 ) ); body.userData.noPick = true;
    const plate = namePlate( st, blockW * 0.92, blockW * 0.46, ( blockName.iron || blockName.brick || {} ).font ); plate.position.set( 0, blockW / 2, blockW / 2 + 0.4 ); g.add( plate );
    const proxy = new Mesh( own( new BoxGeometry( blockW, blockW, blockW ) ), mat.proxy ); proxy.position.set( 0, blockW / 2, 0 ); proxy.name = 'blockVolume'; g.add( proxy );
    kit.register( `block${slot}`, g, { draggable: true, node: `block${slot}`, anchor: [ 0, 0, 0 ] } );
    return { i, g, body, plate };
  } );

  // beakers: glass, model fluid (level and colour); the stage carries the squash of PhET's beaker ellipse
  const r = ( kit.read( 'waterWidth' ) || 0.085 ) * s / 2, h = ( kit.read( 'waterHeight' ) || 0.0935 ) * s; // both beakers have the same size
  const eb = kit.node( 'beakerAEllipse' ).localBounds;
  const k = ( eb.height - Math.max( 0, eb.width - 2 * r ) ) / 2 / r;
  const BS = st.subStage( lay.root, { x: 0, y: -k } );
  const fluidMat = {};
  for ( const pre of [ 'water', 'oil' ] ) {
    const c = [ 'R', 'G', 'B' ].map( ch => kit.read( `${pre}Fluid${ch}` ) );
    const fc = c.every( v => typeof v === 'number' ) ? new Color().setRGB( c[ 0 ] / 255, c[ 1 ] / 255, c[ 2 ] / 255, SRGBColorSpace ) : col.water.clone();
    const a = kit.read( `${pre}FluidA` );
    fluidMat[ pre ] = phys( fc, { roughness: 0.15, transparent: true, opacity: Math.min( 0.9, typeof a === 'number' ? Math.max( 0.55, a ) : 0.75 ), clearcoat: 0.6, depthWrite: false, envMapIntensity: 1.2 } );
  }
  // the beakers' names as PhET writes them (BeakerView front, child 3), keyed by which beaker the node is
  const beakerName = {};
  { const front = kit.node( 'beakerAFront' ).parent;
    for ( const c of front ? front.children : [] ) {
      const at = view.globalToLocalPoint( c.localToGlobalPoint( O ) ), who = nearest( at, beakerCands() ), lab = labelOf( c.children[ 3 ] );
      if ( who && lab && !beakerName[ who ] ) { beakerName[ who ] = lab; }
    } }
  const beakers = [ 'A', 'B' ].map( ( slot, i ) => {
    const g = new Group(); g.name = `beaker${slot}`; BS.add( g );
    const b = makeBeaker( st, g, { r, h, fluidColor: col.water, fluidAlpha: 0.75 } );
    const plate = namePlate( st, 2 * r * 0.92, r * 0.5, ( beakerName.water || beakerName.oil || {} ).font ); plate.position.set( 0, h * 0.42, r + 1.5 ); g.add( plate );
    let levelPx = 0;
    kit.register( `beaker${slot}`, g, { draggable: true, node: `beaker${slot}`, anchor: [ 0, 0, 0 ] } );
    kit.register( `beaker${slot}Level`, b.fluid, { anchor: [ 0, 0, 0 ], value: () => levelPx } );
    return { i, g, b, plate, setPx: v => { levelPx = v; } };
  } );
  const placeSlots = kk => {
    const bc = blockCands(), kc = beakerCands();
    for ( const bl of blocks ) {
      const at = slotAt( blockLayer, bl.i );
      bl.g.visible = !!at;
      if ( !at ) { continue; }
      bl.g.position.set( at.x, -at.y, 0 );
      const who = nearest( at, bc ) || 'iron';
      if ( bl.body.material !== blockMat[ who ] ) { bl.body.material = blockMat[ who ]; }
      bl.plate.userData.set( blockName[ who ] ? blockName[ who ].text : '' ); bl.plate.visible = kk.mode === 'orbit';
    }
    for ( const be of beakers ) {
      const at = slotAt( beakerLayer, be.i );
      be.g.visible = !!at;
      if ( !at ) { continue; }
      be.g.position.set( at.x, -at.y, 0 );
      const who = nearest( at, kc ) || 'water';
      if ( be.b.fluid.material !== fluidMat[ who ] ) { be.b.fluid.material = fluidMat[ who ]; }
      be.plate.userData.set( beakerName[ who ] ? beakerName[ who ].text : '' ); be.plate.visible = kk.mode === 'orbit';
      const p = kk.read( `${who}Fluid` );
      const px = ( typeof p === 'number' ? p : 0.5 ) * h;
      be.b.setLevel( px ); be.setPx( px );
    }
  };
  placeSlots( kit );

  // ---- energy chunks: the model's list, PhET's own thermal 「E」 picture --------------------------------------------------
  const thermalImg = imageOf( kit.node( 'symbolIcon' ) );
  const tokens = makeChunkTokens( st, S, { THERMAL: thermalImg }, 300 );
  const toLayout = p => chunkLayout( p, origin, s );

  let t = 0;
  return {
    update( k, dt ) {
      t += dt;
      const on = !!k.read( 'symbolsOn' );
      tokens.update( k.read( 'chunks' ), toLayout, on );
      placeSlots( k );
      for ( const m of Object.values( blockMat ) ) { // PhET shows the blocks see-through while the energy symbols are on
        const want = on ? 0.5 : 1;
        if ( m.opacity !== want ) { m.opacity = want; m.transparent = want < 1; m.depthWrite = want >= 1; m.needsUpdate = true; }
      }
      for ( const bl of blocks ) { bl.body.castShadow = !on; }
      for ( const bu of burners ) {
        bu.ffRoot.visible = bu.fNode.visible; bu.fiRoot.visible = bu.iNode.visible;
        bu.flame.userData.flicker( t );
        // with a block or beaker resting on the stand, the flame and the ice stay below it (in 2D they are drawn behind it)
        const occupied = typeof k.read( `burner${bu.side}Load` ) === 'string';
        const scaleY = Math.abs( bu.ffRoot.matrixWorld.elements[ 5 ] ) / ( Math.abs( lay.root.matrixWorld.elements[ 5 ] ) || 1 ) || 1; // picture px per layout px
        const fBottom = layoutOf( `flame${bu.side}`, 0, bu.fNode.localBounds.maxY ).y, iBottom = layoutOf( `ice${bu.side}`, 0, bu.iNode.localBounds.maxY ).y;
        const room = y => ( occupied ? Math.max( 0, y - ( bu.yTop + 6 ) ) : 1e4 ) / scaleY;
        bu.flame.userData.limit( room( fBottom ) ); bu.ice.userData.limit( room( iBottom ) );
      }
    },
    dispose() {}
  };
}
