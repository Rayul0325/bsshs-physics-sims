// under-pressure as a real-time 3D cutaway: a block of ground whose front face is the plane of the 2D picture, the pool of the
// chosen scene dug into it as a concrete-lined prism 2 m deep, translucent water up to the model's surface, chrome taps with the
// PhET handle position, steel weights (chamber pool) and four pressure gauges. World units are layout pixels of the PhET screen
// (y up in the stages). Read-only: every size and place comes from the model (kit.read) or from the PhET node a part stands for
// (kit.follow / its bounds); colours and textures come from PhET's own paints and images (sky, ground, cement, grass, gauge,
// weights, knob) or the theme tokens. Physics: derive.mjs (pool and water outlines, surface heights, hydrostatic pressure).
// 「고정」 is an orthographic oblique view: every object that has a 2D counterpart stays exactly on it (its own stage keeps its
// reference plane unsheared); 「돌려 보기」 only observes and hides the gauges (measuring tools).
import {
  Group, Mesh, Color, Vector2, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, CylinderGeometry,
  SphereGeometry, TorusGeometry, CircleGeometry, ConeGeometry, LatheGeometry, PlaneGeometry, ExtrudeGeometry, Shape, CanvasTexture,
  Texture, SRGBColorSpace, RepeatWrapping, BackSide, DoubleSide, BufferAttribute, PMREMGenerator, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { poolOutline, waterLevels, waterOutline, pressureAt } from './derive.mjs';

const SH = { x: 0.08, y: -0.13 };   // 「고정」 shear of the ground block: a point z px behind the cut plane is drawn 0.13 z px higher, 0.08 z px left
const SHF = { x: 0.05, y: -0.1 };   // taps and their streams (round parts: a small shear keeps their outline close to PhET's)
const SHG = { x: 0.04, y: -0.07 };  // gauges (draggable: the outline must stay PhET's)
const SHM = { x: 0.06, y: -0.1 };   // weights (draggable)
const D = 140;                      // pool depth behind the cut plane (layout px; 2 m at PhET's 70 px/m)
const LIN = 4;                      // concrete lining: PhET's cement band (2 px offset, 4 px line) runs from the inner edge to 4 px out
const ZB = 250;                     // depth of the ground block
const XMIN = -1300, XMAX = 2100, YBOT = 1050; // ground block extent (layout x, layout y of its bottom)
const Z_IN = -26;                   // input tap axis (its spout pours into the pool, inside the 2 m depth)
const Z_OUT = 20;                   // drain tap axis, in front of the cut face (its body sits over the ground in the 2D picture)
const Z_SKY = -ZB - 60;             // sky backdrop
const GAUGE_BACK = 42, GAUGE_STEP = 24; // gauge lanes (layout px): back faces at 42, 66, 90, 114 (the drain tap's knob ends at 39)
const MASS_D = 35;                  // weights are 0.5 m deep
const LANE_DRAG = 2 + MASS_D / 2;   // a held weight: z 2..37 (in front of the cut plane, behind the gauges)
const laneRest = i => -1 - MASS_D / 2 - ( MASS_D + 1 ) * i; // resting weights: z -36..-1, -72..-37, ... (the shaft of the chamber is lane 0)

const KINDS = [ 'square', 'trapezoid', 'chamber', 'mystery' ];
const TAP_PREFIX = { square: 'square', trapezoid: 'trap', mystery: 'mystery' };
const TAP_READ = { square: 'sq', trapezoid: 'tr', mystery: 'my' };

// ---- small helpers -----------------------------------------------------------------------------------------------------------
const cssCtx = typeof document !== 'undefined' ? document.createElement( 'canvas' ).getContext( '2d' ) : null;
/** A scenery paint (CSS string, Color, Property, gradient: `pick` chooses a stop) as a three.js Color, or null. */
function paintColor( paint, pick = 0.5 ) {
  let p = paint;
  if ( p && Array.isArray( p.stops ) && p.stops.length ) { p = p.stops[ Math.round( pick * ( p.stops.length - 1 ) ) ].color; }
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( p && typeof p === 'object' && typeof p.r === 'number' && typeof p.g === 'number' && typeof p.b === 'number' ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  if ( typeof p === 'string' && cssCtx ) { cssCtx.fillStyle = 'transparent'; cssCtx.fillStyle = p; return new Color().setStyle( cssCtx.fillStyle, SRGBColorSpace ); }
  return null;
}
/** Average colour of the opaque pixels of an image (PhET's knob and grass art). */
function imageColor( img ) {
  try {
    const c = document.createElement( 'canvas' ); c.width = c.height = 24;
    const g = c.getContext( '2d' ); g.drawImage( img, 0, 0, 24, 24 );
    const d = g.getImageData( 0, 0, 24, 24 ).data; let r = 0, gg = 0, b = 0, n = 0;
    for ( let i = 0; i < d.length; i += 4 ) { if ( d[ i + 3 ] > 200 ) { r += d[ i ]; gg += d[ i + 1 ]; b += d[ i + 2 ]; n++; } }
    return n ? new Color().setRGB( r / n / 255, gg / n / 255, b / n / 255, SRGBColorSpace ) : null;
  }
  catch { return null; }
}
const hex = c => `#${c.getHexString()}`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** Seeded generator (the kit and scenes never use Math.random). */
function lcg( seed ) { let s = seed >>> 0; return () => ( ( s = ( Math.imul( s, 1664525 ) + 1013904223 ) >>> 0 ) / 4294967296 ); }
const signedArea = p => p.reduce( ( a, q, i ) => { const r = p[ ( i + 1 ) % p.length ]; return a + q.x * r.y - r.x * q.y; }, 0 ) / 2;
/** Offset a simple polygon outward by d (inward for d < 0), mitred corners (limited). */
function offsetPoly( p, d ) {
  const ccw = signedArea( p ) > 0, n = p.length, out = [];
  for ( let i = 0; i < n; i++ ) {
    const a = p[ ( i + n - 1 ) % n ], b = p[ i ], c = p[ ( i + 1 ) % n ];
    const e1 = new Vector2( b.x - a.x, b.y - a.y ).normalize(), e2 = new Vector2( c.x - b.x, c.y - b.y ).normalize();
    const n1 = ccw ? new Vector2( e1.y, -e1.x ) : new Vector2( -e1.y, e1.x ), n2 = ccw ? new Vector2( e2.y, -e2.x ) : new Vector2( -e2.y, e2.x );
    const m = n1.clone().add( n2 ); if ( m.lengthSq() < 1e-12 ) { m.copy( n1 ); } m.normalize();
    const len = d / Math.max( 0.35, m.dot( n1 ) );
    out.push( new Vector2( b.x + m.x * len, b.y + m.y * len ) );
  }
  return out;
}
const dedupe = p => p.filter( ( q, i ) => { const r = p[ ( i + p.length - 1 ) % p.length ]; return Math.abs( q.x - r.x ) > 1e-6 || Math.abs( q.y - r.y ) > 1e-6; } );

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), water: C( T.physics.water ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom )
    };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) || 1; };
    const relScale = id => { const g = kit.node( id ).getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) / viewScale(); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- model -> layout transform, measured on two static PhET nodes (the square pool's taps sit at their model locations) ----
    const inLoc = kit.read( 'sqInLoc' ), outLoc = kit.read( 'sqOutLoc' );
    const inT = kit.node( 'squareIn' ).translation, outT = kit.node( 'squareOut' ).translation;
    const K = ( outT.x - inT.x ) / ( outLoc.x - inLoc.x );   // layout px per metre (PhET: 70)
    const OX = inT.x - K * inLoc.x, OY = inT.y + K * inLoc.y; // layout of the model origin (PhET: 0, 245 = ground)
    const GY = -OY;                                          // stage y of the ground line
    const toStage = p => new Vector2( OX + K * p.x, K * p.y - OY );

    // ---- environment and light rig (restored on dispose) --------------------------------------------------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.5;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.45; kit.lights.key.intensity *= 0.85; kit.lights.fill.intensity *= 0.55;

    // ---- PhET's paints and images -----------------------------------------------------------------------------------------------
    const squareBack = kit.node( 'squareBack' );
    const grassImg = squareBack.children[ 0 ].fill && squareBack.children[ 0 ].fill.image;
    const cementImg = squareBack.children[ 1 ].stroke && squareBack.children[ 1 ].stroke.image;
    const bg = kit.node( 'background' );
    const pc = {
      soil: paintColor( bg.children[ 3 ].fill, 0 ) || col.rubber,
      skyLow: paintColor( bg.children[ 1 ].fill, 0 ) || col.top, skyHigh: paintColor( bg.children[ 1 ].fill, 1 ) || col.top,
      skyAbove: paintColor( bg.children[ 0 ].fill ) || col.top, space: paintColor( bg.children[ 2 ].fill ) || col.text,
      grass: ( grassImg && imageColor( grassImg ) ) || col.metal,
      cement: ( cementImg && imageColor( cementImg ) ) || col.metal
    };

    // ---- materials ------------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const repeatTex = ( img, tile ) => { const t = own( new Texture( img ) ); t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set( 1 / tile, 1 / tile ); t.anisotropy = 4; t.needsUpdate = true; return t; };
    const soilTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
      g.fillStyle = hex( pc.soil ); g.fillRect( 0, 0, w, h );
      const rnd = lcg( 7 );
      for ( let i = 0; i < 2600; i++ ) {
        const c = pc.soil.clone().offsetHSL( 0, ( rnd() - 0.5 ) * 0.08, ( rnd() - 0.5 ) * 0.16 );
        g.fillStyle = hex( c ); const r = 0.6 + rnd() * 2.4; g.beginPath(); g.arc( rnd() * w, rnd() * h, r, 0, Math.PI * 2 ); g.fill();
      }
    } ) );
    soilTex.wrapS = soilTex.wrapT = RepeatWrapping; soilTex.repeat.set( 1 / 120, 1 / 120 );
    const turfTex = own( canvasTexture( 128, 128, ( g, w, h ) => {
      g.fillStyle = hex( pc.grass ); g.fillRect( 0, 0, w, h );
      const rnd = lcg( 11 );
      for ( let i = 0; i < 1800; i++ ) { const c = pc.grass.clone().offsetHSL( ( rnd() - 0.5 ) * 0.03, 0, ( rnd() - 0.5 ) * 0.2 ); g.strokeStyle = hex( c ); g.lineWidth = 1; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo( x, y ); g.lineTo( x + ( rnd() - 0.5 ) * 3, y - 2 - rnd() * 4 ); g.stroke(); }
    } ) );
    turfTex.wrapS = turfTex.wrapT = RepeatWrapping; turfTex.repeat.set( 1 / 40, 1 / 40 );
    const mat = {
      soil: own( new MeshStandardMaterial( { map: soilTex, roughness: 0.96, metalness: 0 } ) ),
      cement: own( new MeshStandardMaterial( cementImg ? { map: repeatTex( cementImg, 160 ), roughness: 0.9, metalness: 0 } : { color: pc.cement, roughness: 0.9 } ) ),
      turf: own( new MeshStandardMaterial( { map: turfTex, roughness: 0.9, metalness: 0 } ) ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.16, envMapIntensity: 1.2 } ),
      steel: phys( col.metal, { metalness: 0.95, roughness: 0.34, envMapIntensity: 1.0 } ),
      water: phys( col.water, { roughness: 0.06, metalness: 0, transparent: true, opacity: 0.68, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1, depthWrite: false } ),
      stream: phys( col.water, { roughness: 0.1, metalness: 0, transparent: true, opacity: 0.8, envMapIntensity: 1.0, depthWrite: false } ),
      dark: phys( col.rubber, { roughness: 0.5, clearcoat: 0.4 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( own( geo ), m ) ); o.position.set( x, y, z ); parent.add( o ); return o; };

    // ---- stages: followed frames, y up, each with its 「고정」 shear about its own reference plane zf ---------------------------
    const stages = [];
    let shear = 1;
    const setStage = ( s, k ) => { const sh = s.userData.sh; s.matrix.set( 1, 0, sh.x * k, -sh.x * k * sh.zf, 0, -1, -sh.y * k, sh.y * k * sh.zf, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; };
    const makeStage = ( parent, sh ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.sh = { ...sh }; parent.add( g ); stages.push( g ); setStage( g, shear ); return g; };
    const frame = ( nodeId, sh ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, sh ) }; };
    const S = frame( 'view', { ...SH, zf: 0 } ).stage;

    // ---- sky: PhET's gradient on a backdrop that stays on the 2D sky in 「고정」, a dome for 「돌려 보기」; black without air ------
    const skyStage = frame( 'view', { ...SH, zf: Z_SKY } ).stage;
    const skyTex = own( canvasTexture( 8, 512, ( g, w, h ) => {
      // canvas row 0 = layout y -1000, row h = the ground line; PhET's gradient runs from the horizon (stop 0) up to layout y 0 (stop 1)
      const gr = g.createLinearGradient( 0, h, 0, 0 ), f = OY / ( OY + 1000 );
      gr.addColorStop( 0, hex( pc.skyLow ) ); gr.addColorStop( f, hex( pc.skyHigh ) ); gr.addColorStop( 1, hex( pc.skyAbove ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const skyPlane = new Mesh( own( new PlaneGeometry( XMAX - XMIN + 2400, OY + 1000 ) ), own( new MeshBasicMaterial( { map: skyTex, toneMapped: false, depthWrite: false } ) ) );
    skyPlane.position.set( ( XMIN + XMAX ) / 2, GY + ( OY + 1000 ) / 2 + 0.5, Z_SKY ); skyPlane.renderOrder = -9; skyPlane.userData.noPick = true; skyStage.add( skyPlane );
    const skySpace = new Mesh( skyPlane.geometry, own( new MeshBasicMaterial( { color: pc.space, toneMapped: false, depthWrite: false } ) ) );
    skySpace.position.copy( skyPlane.position ); skySpace.position.z += 1; skySpace.renderOrder = -8; skySpace.userData.noPick = true; skyStage.add( skySpace );
    kit.register( 'skySpace', skySpace, { anchor: [ 0, 0, 0 ] } );
    const dome = new Mesh( own( new SphereGeometry( 3200, 32, 20 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = dome.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( p.getY( i ) / 3200, -1, 1 ); if ( t >= 0 ) { tmp.copy( pc.skyLow ).lerp( pc.skyHigh, Math.min( 1, t * 2.2 ) ); } else { tmp.copy( pc.soil ).multiplyScalar( 0.55 ); } colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      dome.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    dome.renderOrder = -10; dome.frustumCulled = false; dome.userData.noPick = true; kit.add( dome );

    // ---- pools: ground block with the cavity, concrete lining, back wall, turf, water ------------------------------------------
    const dimsOf = kind => {
      const r = p => ( { x1: kit.read( `${p}X1` ), y1: kit.read( `${p}Y1` ), x2: kit.read( `${p}X2` ), y2: kit.read( `${p}Y2` ) } );
      if ( kind === 'square' || kind === 'mystery' ) { const p = kind === 'square' ? 'sq' : 'my'; return { ...r( p ), maxHeight: kit.read( `${p}MaxHeight` ), maxVolume: kit.read( `${p}MaxVolume` ) }; }
      if ( kind === 'trapezoid' ) {
        const v = k => kit.read( `tr_${k}` ), top = kit.read( 'trTop' );
        return { x1top: v( 'x1top' ), x2top: v( 'x2top' ), x3top: v( 'x3top' ), x4top: v( 'x4top' ), x1middle: v( 'x1middle' ), x2middle: v( 'x2middle' ),
          x1bottom: v( 'x1bottom' ), x2bottom: v( 'x2bottom' ), x3bottom: v( 'x3bottom' ), x4bottom: v( 'x4bottom' ), ymiddle: v( 'ymiddle' ),
          top, bottom: top - kit.read( 'trHeight' ), passage: r( 'trP' ), maxHeight: kit.read( 'trMaxHeight' ), maxVolume: kit.read( 'trMaxVolume' ) };
      }
      return { leftChamber: r( 'chLC' ), rightChamber: r( 'chRC' ), horizontalPassage: r( 'chHP' ), leftOpening: r( 'chLO' ), rightOpening: r( 'chRO' ),
        leftWaterHeight: kit.read( 'chLeftWaterHeight' ), lengthRatio: kit.read( 'chRatio' ) };
    };
    const dims = Object.fromEntries( KINDS.map( k => [ k, dimsOf( k ) ] ) );
    const extrude = ( pts, z0, z1 ) => { const g = new ExtrudeGeometry( new Shape( pts ), { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 } ); g.translate( 0, 0, z0 ); return g; };
    const cavityCache = new Map();
    /** Solid parts of one pool shape (shared by square and mystery). */
    function buildCavity( kind ) {
      const outline = poolOutline( kind, dims[ kind ] );
      const O = outline.map( toStage );
      const O4 = offsetPoly( O, LIN ).map( p => new Vector2( p.x, Math.min( p.y, GY ) ) );
      // lids: edges of the outline on the ground line (the openings); the chains between them are the walls
      const n = O.length, lids = [];
      for ( let i = 0; i < n; i++ ) { if ( Math.abs( outline[ i ].y ) < 1e-9 && Math.abs( outline[ ( i + 1 ) % n ].y ) < 1e-9 ) { lids.push( i ); } }
      const chains = lids.map( ( l, k ) => { const idx = [], end = lids[ ( k + 1 ) % lids.length ]; for ( let i = ( l + 1 ) % n; ; i = ( i + 1 ) % n ) { idx.push( i ); if ( i === end ) { break; } } return idx; } );
      const minX = Math.min( ...O.map( p => p.x ) );
      const g = new Group();
      const soilShapes = [], bandShapes = [];
      for ( const idx of chains ) {
        let c4 = idx.map( i => O4[ i ] ), c = idx.map( i => O[ i ] );
        bandShapes.push( new Shape( dedupe( [ ...c4, ...[ ...c ].reverse() ] ) ) );
        if ( Math.min( ...c.map( p => p.x ) ) <= minX + 1e-6 ) {
          if ( c4[ 0 ].x > c4[ c4.length - 1 ].x ) { c4 = c4.reverse(); }
          soilShapes.push( new Shape( dedupe( [ new Vector2( XMIN, GY ), ...c4, new Vector2( XMAX, GY ), new Vector2( XMAX, -YBOT ), new Vector2( XMIN, -YBOT ) ] ) ) );
        }
        else { soilShapes.push( new Shape( dedupe( c4 ) ) ); }
      }
      const soilGeo = new ExtrudeGeometry( soilShapes, { depth: D + LIN, bevelEnabled: false, curveSegments: 1 } ); soilGeo.translate( 0, 0, -D - LIN );
      mesh( soilGeo, mat.soil, g ).castShadow = false;
      mesh( new BoxGeometry( XMAX - XMIN, YBOT - OY, ZB - D - LIN ), mat.soil, g, ( XMIN + XMAX ) / 2, -( YBOT + OY ) / 2, -( ZB + D + LIN ) / 2 ).castShadow = false;
      const bandGeo = new ExtrudeGeometry( bandShapes, { depth: D, bevelEnabled: false, curveSegments: 1 } ); bandGeo.translate( 0, 0, -D );
      mesh( bandGeo, mat.cement, g ).castShadow = false;
      mesh( extrude( O4, -D - LIN, -D ), mat.cement, g ).castShadow = false;
      // turf: the ground surface between and beside the openings, and behind the pool
      const T_H = 1.5;
      const tops = [];
      for ( const s of soilShapes ) { const pts = s.getPoints(); for ( let i = 0; i < pts.length; i++ ) { const a = pts[ i ], b = pts[ ( i + 1 ) % pts.length ]; if ( Math.abs( a.y - GY ) < 1e-6 && Math.abs( b.y - GY ) < 1e-6 ) { tops.push( [ Math.min( a.x, b.x ), Math.max( a.x, b.x ) ] ); } } }
      for ( const [ a, b ] of tops ) { if ( b - a > 0.5 ) { mesh( new BoxGeometry( b - a, T_H, D + LIN ), mat.turf, g, ( a + b ) / 2, GY + T_H / 2, -( D + LIN ) / 2 ).castShadow = false; } }
      mesh( new BoxGeometry( XMAX - XMIN, T_H, ZB - D - LIN ), mat.turf, g, ( XMIN + XMAX ) / 2, GY + T_H / 2, -( ZB + D + LIN ) / 2 ).castShadow = false;
      return g;
    }
    const pools = {};
    for ( const kind of KINDS ) {
      const geomKind = kind === 'mystery' ? 'square' : kind;
      const g = new Group(); g.name = `pool-${kind}`;
      if ( !cavityCache.has( geomKind ) ) { cavityCache.set( geomKind, buildCavity( geomKind ) ); g.add( cavityCache.get( geomKind ) ); }
      else { g.add( cavityCache.get( geomKind ).clone() ); }
      const water = new Group(); water.name = `water-${kind}`; g.add( water );
      const wm = new Mesh( undefined, mat.water );
      wm.renderOrder = 3; wm.castShadow = false; wm.receiveShadow = false; wm.visible = false; water.add( wm );
      S.add( g );
      pools[ kind ] = { group: g, water, waterMesh: wm, key: '', heightPx: 0, levels: null };
      kit.register( `pool-${kind}`, g, { anchor: [ 0, 0, 0 ] } );
      kit.register( `water-${kind}`, water, { anchor: [ 0, 0, 0 ], value: () => pools[ kind ].heightPx } );
    }
    const bottomOf = kind => ( kind === 'chamber' ? dims.chamber.leftChamber.y2 : kind === 'trapezoid' ? dims.trapezoid.bottom : dims[ kind ].y2 );
    const levelsOf = kind => waterLevels( kind, dims[ kind ], kind === 'chamber' ? { displacement: kit.read( 'chDisp' ) || 0 } : { volume: kit.read( `${TAP_READ[ kind ]}Volume` ) || 0 } );
    function updateWater( kind ) {
      const P = pools[ kind ], L = levelsOf( kind );
      P.levels = L;
      P.heightPx = Math.max( 0, L.top - bottomOf( kind ) ) * K * viewScale();
      const key = `${L.left.toFixed( 5 )}|${L.right.toFixed( 5 )}`;
      if ( key === P.key ) { return; }
      P.key = key;
      const poly = waterOutline( kind, dims[ kind ], L );
      if ( P.waterMesh.geometry ) { P.waterMesh.geometry.dispose(); }
      if ( poly.length < 3 || Math.abs( signedArea( poly ) ) < 1e-6 ) { P.waterMesh.visible = false; return; }
      const inset = offsetPoly( dedupe( poly.map( toStage ) ), -0.3 );
      P.waterMesh.geometry = extrude( inset, -D + 0.3, 0 );
      P.waterMesh.visible = true;
    }

    // ---- taps: PhET FaucetNode parts as chrome, the handle follows PhET's shooter node; streams from the model flow rate -------
    const taps = [];
    function makeTap( kind, which, zLayout ) {
      const fid = `${TAP_PREFIX[ kind ]}${which}`, node = kit.node( fid ), s = relScale( fid ), zc = zLayout / s;
      const ch = node.children, B = i => ch[ i ].bounds;
      const hp = B( 2 ), vp = B( 3 ), sp = B( 4 ), body = B( 5 ), track = B( 6 );
      const fr = frame( fid, { ...SHF, zf: zc } );
      const g = new Group(); g.position.z = zc; fr.stage.add( g );
      const bodyD = body.height * 0.9, rPipe = hp.height / 2 * 0.86, rV = vp.width / 2 * 0.82;
      // horizontal pipe (the drain's starts with an elbow that goes back into the ground, right of the pool's concrete)
      let xa = hp.minX;
      const xb = body.minX + 8;
      if ( which === 'Out' ) {
        // the pool wall at the pipe's top (model x), plus the lining: the elbow goes into the ground right of the concrete
        const yTopM = ( OY - ( node.translation.y + s * ( hp.centerY - rPipe ) ) ) / K, d = dims[ kind ];
        const wallM = kind === 'trapezoid' ? d.x4bottom + ( d.x4top - d.x4bottom ) * Math.max( 0, yTopM - d.bottom ) / ( d.top - d.bottom ) : d.x2;
        xa = Math.max( hp.minX, ( OX + K * wallM + LIN + 1.5 - node.translation.x ) / s ) + rPipe;
        const stubLen = zc + 2 / s;
        const stub = mesh( new CylinderGeometry( rPipe, rPipe, stubLen, 28 ), mat.chrome, g, xa, -hp.centerY, -stubLen / 2 ); stub.rotation.x = Math.PI / 2;
        mesh( new SphereGeometry( rPipe, 24, 16 ), mat.chrome, g, xa, -hp.centerY, 0 );
        mesh( new CylinderGeometry( rPipe * 1.35, rPipe * 1.35, 6 / s, 32 ), mat.chrome, g, xa, -hp.centerY, -zc + 3 / s ).rotation.x = Math.PI / 2; // flange on the cut face
      }
      if ( xb - xa > 1 ) { const pipe = mesh( new CylinderGeometry( rPipe, rPipe, xb - xa, 28 ), mat.chrome, g, ( xa + xb ) / 2, -hp.centerY, 0 ); pipe.rotation.z = Math.PI / 2; }
      mesh( new RoundedBoxGeometry( body.width, body.height, bodyD, 4, Math.min( 22, body.height * 0.3 ) ), mat.chrome, g, body.centerX, -body.centerY, 0 );
      mesh( new RoundedBoxGeometry( track.width, body.minY - track.minY + 3, bodyD * 0.5, 3, 5 ), mat.steel, g, track.centerX, -( track.minY + body.minY + 3 ) / 2, 0 );
      mesh( new CylinderGeometry( rV, rV, vp.height + 4, 28 ), mat.chrome, g, vp.centerX, -vp.centerY, 0 );
      const R = sp.width / 2;
      const prof = [ [ 0.001, 0 ], [ R * 0.66, 0 ], [ R * 0.86, 1.5 ], [ R * 0.88, 6 ], [ R * 0.74, 20 ], [ R * 0.52, 40 ], [ rV, sp.height - 6 ], [ rV, sp.height + 3 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
      mesh( new LatheGeometry( prof, 40 ), mat.chrome, g, sp.centerX, -sp.maxY, 0 );
      mesh( new CircleGeometry( R * 0.6, 32 ), mat.dark, g, sp.centerX, -sp.maxY + 0.4, 0 ).rotation.x = Math.PI / 2;
      // the handle: shaft, stop, flange and knob on the front of the track, following the shooter node
      const sid = `${fid}Shooter`, sn = kit.node( sid ), sc = sn.children.map( c => c.bounds );
      const zs = bodyD * 0.25 + sc[ 0 ].height * 0.35 + 1;
      const sf = frame( sid, { ...SHF, zf: zc + zs } );
      const hg = new Group(); hg.position.z = zc + zs; sf.stage.add( hg );
      const shaft = sc[ 0 ], stop = sc[ 1 ], flange = sc[ 2 ], knob = sc[ 4 ];
      mesh( new CylinderGeometry( shaft.height * 0.35, shaft.height * 0.35, shaft.width, 20 ), mat.steel, hg, shaft.centerX, -shaft.centerY, 0 ).rotation.z = Math.PI / 2;
      mesh( new BoxGeometry( stop.width, stop.height, stop.height ), mat.steel, hg, stop.centerX, -stop.centerY, 0 );
      mesh( new CylinderGeometry( flange.height * 0.36, flange.height * 0.36, flange.width * 0.7, 28 ), mat.chrome, hg, flange.centerX, -flange.centerY, 0 ).rotation.z = Math.PI / 2;
      const knobOn = ( sn.children[ 4 ]._image && imageColor( sn.children[ 4 ]._image ) ) || col.metal;
      const knobOff = ( sn.children[ 5 ]._image && imageColor( sn.children[ 5 ]._image ) ) || col.metal;
      const knobMat = phys( knobOn.clone(), { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 } );
      const kn = mesh( new SphereGeometry( 1, 32, 20 ), knobMat, hg, knob.centerX, -knob.centerY, 0 ); kn.scale.set( knob.width / 2, knob.height / 2 * 0.92, knob.height / 2 * 0.92 );
      const lb = sn.localBounds;
      kit.register( `${fid}Knob`, sf.root, { anchor: [ lb.centerX, lb.centerY, 0 ] } );
      // stream: a column of the fluid from the spout, as wide as PhET's (spout width x flow / max flow)
      const st = frame( 'view', { ...SHF, zf: zLayout } ).stage;
      const streamG = new Group(); st.add( streamG );
      const stream = new Mesh( own( new CylinderGeometry( 1, 1, 1, 24, 1, true ) ), mat.stream ); stream.renderOrder = 4; stream.castShadow = false; streamG.add( stream );
      const tap = { kind, which, fid, roots: [ fr.root, sf.root ], streamG, stream, widthPx: 0, knobMat, knobOn, knobOff, knobNode: sn.children[ 4 ], zLayout };
      kit.register( `${fid}Stream`, streamG, { anchor: [ 0, 0, 0 ], value: () => tap.widthPx } );
      taps.push( tap );
    }
    for ( const kind of [ 'square', 'trapezoid', 'mystery' ] ) { makeTap( kind, 'In', Z_IN ); makeTap( kind, 'Out', Z_OUT ); }
    // the input tap hangs in the air over the pool: in 「고정」 its shadow lands on the sheared back wall as a detached dark blotch far
    // from the tap (QA), so it casts none; the drain tap's shadow stays (it falls on the cut face right under the tap's own body)
    for ( const t of taps ) { if ( t.which === 'In' ) { for ( const r of t.roots ) { r.traverse( o => { o.castShadow = false; } ); } } }

    // ---- gauge toolbox: PhET's panel as a shallow painted tray ------------------------------------------------------------------
    const tray = new Group(); S.add( tray );
    {
      const tb = kit.node( 'toolbox' ), b = tb.bounds;
      const fillC = paintColor( tb.fill ) || col.surface, rimC = paintColor( tb.stroke ) || col.line;
      const r = Math.min( 10, ( tb._cornerRadius || tb.cornerRadius || 6 ) );
      mesh( new RoundedBoxGeometry( b.width, b.height, 5, 3, r ), phys( fillC, { roughness: 0.5, clearcoat: 0.3 } ), tray, b.centerX, -b.centerY, -4 ).castShadow = false;
      mesh( new RoundedBoxGeometry( b.width + 1.5, b.height + 1.5, 3, 3, r ), phys( rimC, { roughness: 0.5 } ), tray, b.centerX, -b.centerY, -6.5 ).castShadow = false;
    }

    // ---- pressure gauges: bezel, dial with PhET's ticks, needle from the model value, stem, tip, readout plate -----------------
    const gauges = [];
    const baroInit = kit.read( 'baroInit' );
    for ( let i = 0; i < 4; i++ ) {
      const gid = `gauge${i}`, gn = kit.node( gid ), s = relScale( gid );
      const gaugeNode = gn.children[ 0 ], circle = gaugeNode.children[ 0 ], fg = gaugeNode.children[ 1 ];
      const gs = gaugeNode.getScaleVector().x, R = circle.radius * gs;
      const under = gn.children[ 1 ].bounds, tri = gn.children[ 2 ].bounds, panel = gn.children[ 3 ].bounds;
      const fr = frame( gid, { ...SHG, zf: 0 } );
      const lane = new Group(); fr.stage.add( lane );
      const dialC = paintColor( circle.fill ) || col.surface, ringC = paintColor( circle.stroke ) || col.rubber, needleC = paintColor( fg.children[ 0 ].stroke ) || col.text;
      const pinC = paintColor( fg.children[ 2 ].fill ) || col.text, tickC = paintColor( fg.children[ 3 ].stroke ) || col.line;
      const panelC = paintColor( gn.children[ 3 ].children[ 0 ].fill ) || col.surface, stemC = paintColor( gn.children[ 1 ].fill, 0.5 ) || col.metal;
      if ( i === 0 ) {
        mat.gaugeBody = phys( ringC, { roughness: 0.4, metalness: 0.3, clearcoat: 0.6 } );
        mat.stem = phys( stemC, { metalness: 0.95, roughness: 0.25, envMapIntensity: 1.2 } );
        mat.panel = phys( panelC, { roughness: 0.45, clearcoat: 0.4 } );
        mat.needle = own( new MeshStandardMaterial( { color: needleC, roughness: 0.4, metalness: 0.2 } ) );
        mat.pin = own( new MeshStandardMaterial( { color: pinC, roughness: 0.4, metalness: 0.5 } ) );
        mat.gaugeGlass = phys( col.glass, { roughness: 0.03, transparent: true, opacity: 0.12, clearcoat: 1, envMapIntensity: 1.5, depthWrite: false } );
        const numTicks = 21, per = Math.PI / 16, total = ( numTicks - 1 ) * per, start = -Math.PI / 2 - total / 2;
        mat.dial = own( new MeshStandardMaterial( { roughness: 0.6, metalness: 0, map: own( canvasTexture( 512, 512, ( g, w ) => {
          const c = w / 2, f = ( w / 2 ) / circle.radius; // canvas px per unscaled gauge unit
          g.fillStyle = hex( dialC ); g.fillRect( 0, 0, w, w );
          g.strokeStyle = hex( tickC ); g.lineCap = 'butt';
          for ( let t = 0; t < numTicks; t++ ) {
            const a = start + t * per, len = t % 2 === 0 ? 10 : 5;
            g.lineWidth = ( t % 2 === 0 ? 2 : 1 ) * f;
            g.beginPath(); g.moveTo( c + ( circle.radius - len ) * f * Math.cos( a ), c + ( circle.radius - len ) * f * Math.sin( a ) ); g.lineTo( c + circle.radius * f * Math.cos( a ), c + circle.radius * f * Math.sin( a ) ); g.stroke();
          }
        } ) ) } ) );
        mat.gaugeStart = start; mat.gaugeTotal = total;
      }
      const dial = new Group(); lane.add( dial );
      mesh( new CylinderGeometry( R + 0.4, R + 0.1, 9, 48 ), mat.gaugeBody, dial, 0, 0, -6.5 ).rotation.x = Math.PI / 2;
      mesh( new TorusGeometry( R, 1.0, 12, 64 ), mat.chrome, dial, 0, 0, -1.0 );
      mesh( new CircleGeometry( R - 0.4, 64 ), mat.dial, dial, 0, 0, -1.9 ).castShadow = false;
      const glass = mesh( new CircleGeometry( R, 48 ), mat.gaugeGlass, dial, 0, 0, -0.3 ); glass.castShadow = false; glass.renderOrder = 5;
      const needle = new Group(); needle.position.z = -1.2; dial.add( needle );
      // PhET's Sensor starts with the value 0 and its needle keeps the last angle while the value is null (hidden): start there too
      needle.rotation.z = -( mat.gaugeStart + mat.gaugeTotal * ( 0 - 50000 ) / ( 250000 - 50000 ) );
      mesh( new BoxGeometry( R, 1.2, 0.5 ), mat.needle, needle, R / 2, 0, 0 ).castShadow = false;
      mesh( new CylinderGeometry( 0.8, 0.8, 0.8, 16 ), mat.pin, dial, 0, 0, -0.8 ).rotation.x = Math.PI / 2;
      mesh( new RoundedBoxGeometry( under.width, under.height + 1.5, 7, 2, 2.4 ), mat.stem, dial, under.centerX, -under.centerY, -6 );
      mesh( new ConeGeometry( tri.width / 2, tri.height, 24 ), mat.stem, dial, tri.centerX, -tri.centerY, -6 ).rotation.z = Math.PI;
      // readout plate: PhET's readout panel does not take presses (only the dial, stem and tip grab the gauge), so it is not a solid
      // for the kit's picking either (what can be grabbed is what is drawn as grabbable)
      const plate = mesh( new RoundedBoxGeometry( panel.width - 1, panel.height - 1, 2.5, 2, Math.min( 3.2, panel.height / 3 ) ), mat.panel, dial, panel.centerX, -panel.centerY, 2.25 );
      plate.userData.noPick = true;
      const lb = gn.localBounds;
      const gauge = { i, gid, node: gn, s, fr, lane, needle, R, value: null, lastLane: null, tipOffset: ( gn.bounds.maxY - gn.bounds.centerY ) / K };
      kit.register( gid, fr.root, { anchor: [ lb.centerX, lb.centerY, 0 ], draggable: true, node: gid, value: () => gauge.value } );
      kit.register( `needle${i}`, needle, { anchor: [ R / 2, 0, 0 ] } );
      kit.register( `needle${i}On`, needle, { anchor: [ R / 2, 0, 0 ] } );
      gauges.push( gauge );
      // a gauge is a measuring tool floating in front of the scene (lanes 42..114 px): its shadow fell on the turf / cut face far from
      // the gauge (a dark blotch under the toolbox), so gauges cast none
      fr.root.traverse( o => { o.castShadow = false; } );
    }

    // ---- weights (chamber pool): steel blocks; resting behind the cut plane, held in front of it -----------------------------
    const masses = [];
    for ( let i = 0; i < 3; i++ ) {
      const mid = `mass${i}`, mn = kit.node( mid ), rb = mn.children[ 0 ].localBounds;
      const w = rb.width - 2, h = rb.height - 1.4;
      const fr = frame( mid, { ...SHM, zf: 0 } );
      const lane = new Group(); fr.stage.add( lane );
      const tint = paintColor( mn.children[ 0 ].fill, 0.33 ) || col.metal;
      if ( !mat.weight ) { mat.weight = phys( col.metal.clone().lerp( tint, 0.5 ), { metalness: 0.92, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 1.05 } ); }
      mesh( new RoundedBoxGeometry( w, h, MASS_D, 3, 1.6 ), mat.weight, lane, rb.centerX, -rb.centerY, 0 );
      // printed mass on the front face, shown only while turning (the 2D label stays in 「고정」)
      const label = String( mn.children[ 1 ].text || '' ).replace( /[‪-‮]/g, '' );
      const textC = paintColor( mn.children[ 1 ].fill ) || col.text;
      const decal = new Mesh( own( new PlaneGeometry( w * 0.86, w * 0.86 * 0.3 ) ), own( new MeshBasicMaterial( { transparent: true, depthWrite: false, toneMapped: false, map: own( canvasTexture( 256, 77, ( g, cw, chh ) => {
        g.fillStyle = hex( textC ); g.font = `700 ${Math.round( chh * 0.62 )}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( label, cw / 2, chh / 2 + 2 );
      } ) ) } ) ) );
      decal.position.set( rb.centerX, -rb.centerY, MASS_D / 2 + 0.2 ); decal.renderOrder = 6; decal.visible = false; lane.add( decal );
      const m = { i, mid, node: mn, fr, lane, decal, z: null };
      kit.register( mid, fr.root, { anchor: [ 0, 0, 0 ], draggable: true, node: mid } );
      masses.push( m );
    }
    const lo = dims.chamber.leftOpening, shaftX = [ OX + K * lo.x1, OX + K * lo.x2 ];

    const stageOf = root => root.children[ 0 ];
    const setLane = ( stage, laneGroup, zCenter, zFront ) => { laneGroup.position.z = zCenter; if ( stage.userData.sh.zf !== zFront ) { stage.userData.sh.zf = zFront; setStage( stage, shear ); } };
    const childIndex = n => { const p = n.parents && n.parents[ 0 ]; return p ? p.children.indexOf( n ) : 0; };

    // ---- a gauge over a PhET panel: PhET draws its gauges above every panel (the tools layer is the view's last child), the 3D canvas
    // is under all 2D. Where a gauge touches a panel the scene puts back PhET's own gauge picture (the nodes the kit's art hide zeroed),
    // so dial, needle, stem and the 「압력」 readout are drawn together above the panel exactly as in 2D; the 3D gauge stays under it
    // at the same place (its dial plane is the 2D plane). The gauge rows have no pickYield, so the press goes to the gauge there, as in 2D.
    const PANELS = [ 'controlPanel', 'unitsPanel', 'gravitySlider', 'densitySlider', 'sceneChoice', 'mysteryPanel', 'resetAll' ].map( id => kit.node( id ) );
    const drawnInView = n => { for ( let a = n; a; a = a.parents[ 0 ] ) { if ( a === view ) { return true; } if ( !a.visible ) { return false; } } return false; };
    const globalBox = n => n.localToGlobalBounds( n.localBounds );
    const overPanel = gg => { const b = globalBox( gg.node ); return PANELS.some( p => drawnInView( p ) && globalBox( p ).intersectsBounds( b ) ); };
    // Which parts the kit zeroed is the kit's own record (kit.isHidden: the hider's saved set), not "any descendant at
    // opacity 0": a part PhET itself keeps at 0 is not in that record and is never forced on. The record is read every frame, because
    // the art hide is redone whenever the gauge's children change (a part PhET re-adds while running is zeroed in that frame and must
    // be shown in the same frame), so a list collected once would go stale and miss children added after the first update.
    // What a part shows at is the opacity PhET gave it: snapshotted here, in create(), before the kit's first apply (the kit hides
    // only from the first frame on); a part that appears later shows at 1.
    const hiddenByKit = n => kit.isHidden( n );
    const phetOpacity = new Map();
    const snapshotOpacity = n => { phetOpacity.set( n, n.opacity ); for ( const c of n.children ) { snapshotOpacity( c ); } };
    for ( const gg of gauges ) { snapshotOpacity( gg.node ); }
    const kitHidden = ( n, out ) => { for ( const c of n.children ) { if ( hiddenByKit( c ) ) { out.push( c ); } kitHidden( c, out ); } return out; };
    const showGaugeArt = ( gg, on ) => {
      gg.art = kitHidden( gg.node, [] );
      for ( const n of gg.art ) { const o = on ? ( phetOpacity.has( n ) ? phetOpacity.get( n ) : 1 ) : 0; if ( n.opacity !== o ) { n.opacity = o; } }
      gg.artShown = on;
    };
    let last = performance.now();
    for ( const k of KINDS ) { updateWater( k ); }

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); for ( const s of stages ) { setStage( s, shear ); } }
        else if ( shear !== want ) { shear = want; for ( const s of stages ) { setStage( s, shear ); } }
        const scene = k.read( 'scene' ), vs = viewScale();
        const atmosphere = !!k.read( 'atmosphere' );
        skySpace.visible = !atmosphere;
        dome.material.color.setScalar( atmosphere ? 1 : 0.02 );
        // fluid colour from the model (PhET's FluidColorModel, or the mystery fluid's colour)
        const r = k.read( 'colorR' ), g = k.read( 'colorG' ), b = k.read( 'colorB' );
        if ( r !== null && g !== null && b !== null ) { const fc = new Color().setRGB( r / 255, g / 255, b / 255, SRGBColorSpace ); mat.water.color.copy( fc ); mat.stream.color.copy( fc ); }
        for ( const kind of KINDS ) { pools[ kind ].group.visible = scene === kind; updateWater( kind ); }
        // taps and streams
        for ( const t of taps ) {
          const on = scene === t.kind;
          for ( const root of t.roots ) { root.visible = on; }
          const p = TAP_READ[ t.kind ], flow = k.read( `${p}${t.which}Flow` ) || 0, max = k.read( `${p}${t.which}Max` ) || 1, spout = k.read( `${p}${t.which}Spout` ) || 0, loc = k.read( `${p}${t.which}Loc` );
          const wLay = K * spout * flow / max;
          t.widthPx = wLay * vs;
          t.streamG.visible = on && wLay > 0.05 && !!loc;
          if ( loc ) {
            const x = OX + K * loc.x, yTop = OY - K * loc.y;
            const yBot = t.which === 'In' ? OY - K * pools[ t.kind ].levels.top : Math.min( yTop + 1000, YBOT );
            const len = Math.max( 0.1, yBot - yTop );
            t.stream.scale.set( Math.max( 0.05, wLay / 2 ), len, Math.max( 0.05, wLay / 2 ) );
            t.stream.position.set( x, -( yTop + len / 2 ), t.zLayout );
          }
          t.knobMat.color.copy( t.knobNode.visible ? t.knobOn : t.knobOff );
        }
        // gauges: lanes in PhET's stacking order, only the top one of the stack in the toolbox is drawn, hidden while turning
        const env = { atmosphere, gravity: k.read( 'gravity' ), density: k.read( 'density' ) };
        const order = gauges.map( gg => ( { gg, idx: childIndex( gg.node ) } ) ).sort( ( a, c ) => a.idx - c.idx );
        const atInit = gg => { const p = k.read( `b${gg.i}Pos` ); return !!p && !!baroInit && p.x === baroInit.x && p.y === baroInit.y; };
        const topInit = order.filter( o => atInit( o.gg ) ).map( o => o.gg ).pop();
        order.forEach( ( o, rank ) => {
          const gg = o.gg, zBack = ( GAUGE_BACK + GAUGE_STEP * rank ) / gg.s, zDial = zBack + 11;
          setLane( gg.fr.stage, gg.lane, zDial, zDial );
          gg.fr.root.visible = k.mode === 'fixed' && ( !atInit( gg ) || gg === topInit );
          if ( k.mode === 'fixed' ) { showGaugeArt( gg, overPanel( gg ) ); }
          const v = k.read( `b${gg.i}Val` );
          gg.needle.visible = typeof v === 'number';
          if ( typeof v === 'number' ) { const a = mat.gaugeStart + mat.gaugeTotal * ( Math.abs( v ) - 50000 ) / ( 250000 - 50000 ); gg.needle.rotation.z = -a; }
          const pos = k.read( `b${gg.i}Pos` );
          gg.value = !pos || atInit( gg ) ? null : pressureAt( scene, dims[ scene ], pools[ scene ].levels, env, pos.x, pos.y - gg.tipOffset );
        } );
        // weights: held -> front lane; in the chamber's left opening -> lane 0 (the shaft); on the grass -> the first lane where it overlaps nothing
        tray.visible = k.mode === 'fixed'; // the gauges' toolbox goes with the gauges (measuring tools) while turning
        const onChamber = scene === 'chamber';
        const lanes = [];
        const ms = masses.map( m => ( { m, drag: !!k.read( `m${m.i}Drag` ), x: m.node.translation.x, idx: childIndex( m.node ) } ) ).sort( ( a, c ) => c.idx - a.idx );
        for ( const e of ms ) {
          let zc;
          if ( e.drag ) { zc = LANE_DRAG; }
          else if ( e.x > shaftX[ 0 ] && e.x < shaftX[ 1 ] ) { zc = laneRest( 0 ); }
          else {
            let L = 0;
            while ( ( lanes[ L ] || [] ).some( x => Math.abs( x - e.x ) < MASS_D + 1 ) ) { L++; }
            ( lanes[ L ] = lanes[ L ] || [] ).push( e.x );
            zc = laneRest( L );
          }
          setLane( e.m.fr.stage, e.m.lane, zc, zc + MASS_D / 2 );
          e.m.fr.root.visible = onChamber;
          e.m.decal.visible = k.mode !== 'fixed';
        }
      },
      deactivate() { for ( const gg of gauges ) { if ( gg.art ) { showGaugeArt( gg, false ); } } },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        for ( const kind of KINDS ) { const g = pools[ kind ].waterMesh.geometry; if ( g ) { g.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
