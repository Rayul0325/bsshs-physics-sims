// coulombs-law as a real-time 3D bench. Two screens share this file: 거시 단위 (macro: metal spheres of 6.75 mm radius on
// insulating posts, riding an aluminium rail) and 원자 단위 (atomic: two ions of 0.95 pm radius, a concept view). World units are
// layout pixels of the PhET screen (y up inside each stage); everything follows a 2D node (kit.follow) or is read from the model
// (kit.read). Read-only: the scene never writes the model.
//   - sphere / ion: follows PhET's charge node, radius = PhET's circle (the model's radiusProperty x the view scale), tint = PhET's
//     charge colour (sign colour toward bare metal / white as |q| falls, Charge.baseColorProperty).
//   - force arrows: derive.forceArrowTip from the model force, k, charge range, radius and minimum gap (ISLCForceArrowNode).
//   - push-pull force gauge: stands exactly where PhET draws the puller figure (its housing fills the figure's grab rectangle,
//     ISLCPullerNode.touchAreaBounds) and holds the charge with an insulating rod; its needle is derive.gaugeReading, the same
//     effort level as PhET's 63 figure images.
// PhET text (force readouts, q labels, dashed marker lines), the ruler and the legend stay 2D on top.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, SphereGeometry, PlaneGeometry, ConeGeometry, TorusGeometry, BoxGeometry, CanvasTexture, SRGBColorSpace,
  BackSide, Box3, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { maxArrowForce, forceArrowTip, gaugeReading } from './derive.mjs';

// PhET view constants of the two screens (CoulombsLawMacroView / CoulombsLawAtomicView, ChargeNode options)
const SCREEN = [
  { atomic: false, maxArrowWidth: 50, pullRangeMultiplier: 1 },
  { atomic: true, maxArrowWidth: 10000, pullRangeMultiplier: 1 / 50 }
];
const RAIL_TOP = 300;      // layout y of the rail's top face: below the lowest sphere (239) and the gauge housings (249), above the panels (314)
const RAIL_H = 10, RAIL_D = 30;
const CART_H = 12, CART_W = 28, CART_D = 34;
const SHEAR = { x: 0.2, y: -0.34 }; // 「고정」: oblique parallax for the rail, carriages and posts (z = 0 stays on the 2D layout)
const GAUGE_D = 26;        // housing depth (z -13 .. 13): perspective widens the front face by < 2 px at the screen edge
const NEEDLE_MAX = 135 * Math.PI / 180;

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const luminance = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A scenery paint (a Color, a Property of one, or a CSS string) as a three.js colour, or null. */
function paintColor( p ) {
  let v = p;
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  if ( v && typeof v === 'object' && v.r !== undefined ) { return new Color().setRGB( v.r / 255, v.g / 255, v.b / 255 ); }
  return null;
}

export default {
  create( kit ) {
    const cfg = SCREEN[ kit.screenIndex ] || SCREEN[ 0 ];
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), insulator: C( T.physics.insulator ), conductor: C( T.physics.conductor ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), accent: C( T.controlActive ), text: C( T.text ), textOnDark: C( T.textOnDark ),
      surface: C( T.surface ), line: C( T.line ), canvasDark: C( T.canvasDark ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const view = kit.node( 'view' );
    const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
      const L = kit.lights || {};
      if ( L.ambient ) { rig.push( [ L.ambient, L.ambient.intensity ] ); L.ambient.intensity *= 0.3; }
      if ( L.fill ) { rig.push( [ L.fill, L.fill.intensity ] ); L.fill.intensity *= 0.45; }
      if ( L.key ) {
        rig.push( [ L.key, L.key.intensity, L.key.position.clone() ] );
        L.key.intensity *= 0.9; L.key.position.set( -0.3, 1, 0.55 ).multiplyScalar( 600 );
        if ( L.key.shadow ) { L.key.shadow.radius = 7; L.key.shadow.blurSamples = 16; L.key.shadow.bias = -0.0004; }
      }
    }

    // ---- materials ----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 } ),
      aluminium: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 0.9 } ),
      dark: phys( col.rubber, { metalness: 0, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35 } ),
      rubber: phys( col.rubber, { metalness: 0, roughness: 0.85 } ),
      insulator: phys( col.insulator, { metalness: 0, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 } ),
      housing: phys( col.plastic, { metalness: 0.05, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
      acrylic: phys( col.glass, { roughness: 0.06, transparent: true, opacity: 0.42, clearcoat: 1, envMapIntensity: 1.3, depthWrite: false } ),
      dialGlass: phys( col.glass, { roughness: 0.03, transparent: true, opacity: 0.12, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false } ),
      needle: own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) ),
      arrow: own( new MeshStandardMaterial( { color: col.textOnDark, roughness: 0.35, metalness: 0.1, emissive: col.textOnDark, emissiveIntensity: 0.25 } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- stages: followed frames with y up, optionally sheared in 「고정」 ---------------------------------------------
    const stages = [];
    const makeStage = ( parent, sh ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); stages.push( g ); return g; };
    let shear = 1;
    const applyShear = k => {
      for ( const s of stages ) {
        const sh = s.userData.shear || { x: 0, y: 0 };
        s.matrix.set( 1, 0, sh.x * k, 0, 0, -1, -sh.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true;
      }
    };
    const frame = ( nodeId, sh = null ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, sh ) }; };
    const lay = frame( 'view', SHEAR );
    const S = lay.stage;
    const V = ( x, yDown, z = 0 ) => new Vector3( x, -yDown, z ); // layout (y down) -> stage (y up)

    // ---- studio: gradient sphere, contact shadows, a lit pool of bench under the rail; colours follow the sim's background ----
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const skyColors = ( top, bottom ) => {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( top ).lerp( bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    };
    const floorShadow = new Mesh( own( new PlaneGeometry( 4000, 1800 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.3 } ) ) );
    floorShadow.rotation.x = -Math.PI / 2; floorShadow.position.copy( V( 384, RAIL_TOP + RAIL_H, -150 ) ); floorShadow.receiveShadow = true; floorShadow.userData.noPick = true; S.add( floorShadow );
    const poolMat = own( new MeshBasicMaterial( { transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) );
    const pool = new Mesh( own( new PlaneGeometry( 2200, 1100 ) ), poolMat );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( V( 384, RAIL_TOP + RAIL_H + 0.5, -80 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );
    let darkStudio = null;
    const setStudio = dark => {
      if ( dark === darkStudio ) { return; }
      darkStudio = dark;
      const floorC = dark ? col.canvasDark.clone().lerp( col.line, 0.14 ) : col.floor;
      skyColors( dark ? col.canvasDark : col.top, dark ? col.canvasDark.clone().multiplyScalar( 0.4 ) : col.bottom );
      if ( poolMat.map ) { poolMat.map.dispose(); }
      poolMat.map = canvasTexture( 256, 256, ( g, w, h ) => {
        const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
        gr.addColorStop( 0, withAlpha( floorC, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( floorC, 0.5 ) ); gr.addColorStop( 1, withAlpha( floorC, 0 ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } );
      poolMat.needsUpdate = true;
      floorShadow.material.opacity = dark ? 0.45 : 0.16;
      const ink = dark ? col.textOnDark : col.text; // PhET's arrow fill: white on the black screen, black in projector mode
      mat.arrow.color.copy( ink ); mat.arrow.emissive.copy( ink );
    };
    disposables.push( { dispose: () => { if ( poolMat.map ) { poolMat.map.dispose(); } } } );
    const isDarkScreen = () => {
      const c = paintColor( kit.node( 'arrowText1' ).fill ); // white labels on a dark screen (PhET default), black in projector mode
      return c ? luminance( c ) > 0.5 : true;
    };
    setStudio( isDarkScreen() );

    // ---- rail: an aluminium optical-bench profile along the whole screen ----------------------------------------------
    // Near-camera guard: at the closest 「돌려 보기」 (zoom 0.45, yaw 1.35) the camera stands beside the rail, inside the layout's width.
    // A part that would come within 125 % of the near plane is left out for that frame instead of being cut open by it (same rule as
    // wave-interference). The rail is built of 70 px sections (each a closed solid) so only the sections next to the camera drop out.
    const guarded = [];
    const railSections = [];
    { // 1610 px long (layout x -421 .. 1189): past both edges of the display up to a 3:1 window, with end caps
      const len = 1610, cx = 384, n = 23, seg = len / n;
      for ( let k = 0; k < n; k++ ) {
        const g = new Group(); S.add( g ); railSections.push( g ); guarded.push( g );
        const x = cx - len / 2 + seg * ( k + 0.5 );
        mesh( new RoundedBoxGeometry( seg + 0.02, RAIL_H, RAIL_D, 3, k === 0 || k === n - 1 ? 2 : 0.01 ), mat.aluminium, g, V( x, RAIL_TOP + RAIL_H / 2 ) );
        // T-slot on the front face and a scale strip on the top (dark anodised)
        mesh( new BoxGeometry( seg + 0.02, 2.4, 1 ), mat.dark, g, V( x, RAIL_TOP + RAIL_H / 2, RAIL_D / 2 + 0.1 ) ).castShadow = false;
        mesh( new BoxGeometry( seg + 0.02, 0.8, 6 ), mat.dark, g, V( x, RAIL_TOP - 0.05, 0 ) ).castShadow = false;
        if ( k === 0 || k === n - 1 ) { const e = k === 0 ? -1 : 1; mesh( new RoundedBoxGeometry( 4, RAIL_H + 4, RAIL_D + 4, 2, 1.5 ), mat.dark, g, V( cx + e * ( len / 2 + 1 ), RAIL_TOP + RAIL_H / 2 - 1 ) ); }
      }
    }

    // ---- the two charges ------------------------------------------------------------------------------------------------
    const pieces = [];
    for ( const i of [ 1, 2 ] ) {
      const side = i === 1 ? -1 : 1; // charge 1's gauge is on its left
      const chargeNode = kit.node( `charge${i}` ), circleNode = kit.node( `circle${i}` ), pullerNode = kit.node( `puller${i}` );
      const r = circleNode.radius;
      const chargeY = chargeNode.y; // layout y of the charge centre
      const railTop = RAIL_TOP - chargeY; // in the charge node's frame (y down)
      // PhET's grab rectangle of the puller figure (ISLCPullerNode.touchAreaBounds in the charge's frame): the gauge housing fills it
      const tb = pullerNode.localToParentBounds( pullerNode.touchAreaBounds );
      const gx = tb.centerX, gw = tb.width, gh = tb.height, gyDown = tb.centerY;
      const inner = side < 0 ? tb.maxX : tb.minX; // housing face toward the charge

      // draggable assembly: sphere / ion + gauge + rod (no shear: its silhouette is PhET's grab area)
      const cf = frame( `charge${i}` );
      const body = new Group(); body.name = `charge${i}`; cf.stage.add( body );
      const sphereMat = cfg.atomic
        ? phys( col.metal, { metalness: 0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 } )
        : phys( col.metal, { metalness: 0.85, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.15 } );
      const sphere = mesh( new SphereGeometry( 1, 64, 48 ), sphereMat, body );
      sphere.scale.setScalar( r ); sphere.name = 'sphere';
      // gauge housing, dial, needle, grip and shaft
      const gauge = new Group(); gauge.name = 'gauge'; body.add( gauge );
      mesh( new RoundedBoxGeometry( gw, gh, GAUGE_D, 4, 4 ), mat.housing, gauge, V( gx, gyDown ) );
      const dialR = Math.min( gw / 2 - 7, 21 ), dialY = 0; // dial centre level with the charge centre (the rod's height)
      const dialTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
        const c = w / 2, R = w / 2 - 6;
        g.fillStyle = hex( col.surface ); g.beginPath(); g.arc( c, c, R, 0, Math.PI * 2 ); g.fill();
        g.strokeStyle = hex( col.text ); g.lineCap = 'round';
        for ( let k = -20; k <= 20; k++ ) {
          const a = k / 20 * NEEDLE_MAX, major = k % 5 === 0, r0 = R - ( major ? 30 : 18 ), r1 = R - 8;
          g.lineWidth = major ? 6 : 3;
          g.beginPath(); g.moveTo( c + Math.sin( a ) * r0, c - Math.cos( a ) * r0 ); g.lineTo( c + Math.sin( a ) * r1, c - Math.cos( a ) * r1 ); g.stroke();
        }
        g.lineWidth = 4; g.beginPath(); g.arc( c, c, R - 8, -Math.PI / 2 - NEEDLE_MAX, -Math.PI / 2 + NEEDLE_MAX ); g.stroke();
      } ) );
      const face = new Mesh( own( new PlaneGeometry( dialR * 2, dialR * 2 ) ), own( new MeshBasicMaterial( { map: dialTex, transparent: true, toneMapped: false } ) ) );
      face.position.copy( V( gx, dialY, GAUGE_D / 2 + 0.3 ) ); face.renderOrder = 2; gauge.add( face );
      const bezel = mesh( new TorusGeometry( dialR + 0.6, 1.6, 10, 48 ), mat.chrome, gauge, V( gx, dialY, GAUGE_D / 2 + 0.6 ) ); bezel.castShadow = false;
      const pane = mesh( new CylinderGeometry( dialR, dialR, 0.4, 48 ), mat.dialGlass, gauge, V( gx, dialY, GAUGE_D / 2 + 2.4 ) ); pane.rotation.x = Math.PI / 2; pane.castShadow = false; pane.renderOrder = 4;
      const needle = new Group(); needle.position.copy( V( gx, dialY, GAUGE_D / 2 + 1.4 ) ); gauge.add( needle );
      mesh( new ConeGeometry( 1.3, dialR - 3, 10 ), mat.needle, needle, new Vector3( 0, ( dialR - 3 ) / 2, 0 ) ).castShadow = false;
      mesh( new CylinderGeometry( 2.6, 2.6, 1.6, 20 ), mat.chrome, needle ).rotation.x = Math.PI / 2;
      const gripTop = dialY + dialR + 3, gripBottom = tb.maxY - 5;
      if ( gripBottom - gripTop > 6 ) {
        const gripH = gripBottom - gripTop;
        mesh( new RoundedBoxGeometry( gw - 12, gripH, 2, 2, 1 ), mat.rubber, gauge, V( gx, gripTop + gripH / 2, GAUGE_D / 2 + 0.6 ) ).castShadow = false;
        for ( let k = 1; k < 6; k++ ) { mesh( new BoxGeometry( 1.2, gripH - 3, 1.2 ), mat.dark, gauge, V( gx - ( gw - 12 ) / 2 + k * ( gw - 12 ) / 6, gripTop + gripH / 2, GAUGE_D / 2 + 1.8 ) ).castShadow = false; }
      }
      // shaft collar (3 px out of the housing) and the insulating acrylic rod to the charge (transparent: not part of the grab outline)
      const collar = mesh( new CylinderGeometry( 4.5, 4.5, 6, 20 ), mat.chrome, gauge, V( inner, 0 ) ); // centred on the face: 3 px in, 3 px out
      collar.rotation.z = Math.PI / 2;
      const rodFrom = inner + ( side < 0 ? 3 : -3 ), rodTo = side < 0 ? -r + 1.5 : r - 1.5;
      const rodLen = Math.abs( rodTo - rodFrom );
      const rod = mesh( new CylinderGeometry( 1.4, 2.2, rodLen, 16 ), mat.acrylic, gauge, V( ( rodFrom + rodTo ) / 2, 0 ) );
      rod.rotation.z = side < 0 ? Math.PI / 2 : -Math.PI / 2; rod.castShadow = false; rod.renderOrder = 3;

      // 「돌려 보기」 only: PhET's dashed marker line (2D, hidden while turning) as a thin 3D line from the charge up to its arrow, in the
      // colour of the charge's sign as PhET colours it (translucent: never part of a grab outline)
      const arrowLift = chargeNode.y - kit.node( `arrowGroup${i}` ).y;
      const markerMat = own( new MeshBasicMaterial( { color: col.conductor, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false } ) );
      const marker = new Group(); body.add( marker );
      for ( let y = r + 2; y < arrowLift - 1; y += 8 ) { const h = Math.min( 4, arrowLift - 1 - y ); const d = new Mesh( own( new CylinderGeometry( 0.9, 0.9, h, 8 ) ), markerMat ); d.position.set( 0, y + h / 2, 0 ); d.userData.noPick = true; marker.add( d ); }

      // stand: posts and carriages on the rail (sheared like the rail; meets the unsheared parts on z = 0)
      const sf = frame( `charge${i}`, SHEAR );
      const stand = new Group(); stand.name = `stand${i}`; sf.stage.add( stand );
      const cartTop = railTop - CART_H;
      const carriage = ( x, parent ) => {
        mesh( new RoundedBoxGeometry( CART_W, CART_H, CART_D, 3, 2 ), mat.dark, parent, V( x, railTop - CART_H / 2 ) );
        const knob = mesh( new CylinderGeometry( 3.2, 3.2, 5, 20 ), mat.rubber, parent, V( x + 7, railTop - CART_H / 2, CART_D / 2 + 2.3 ) ); knob.rotation.x = Math.PI / 2;
        mesh( new CylinderGeometry( 5.5, 6, 5, 24 ), mat.chrome, parent, V( x, cartTop - 2.5 ) );
      };
      if ( !cfg.atomic ) { // insulating post under the sphere (an ion floats: it is held by the rod alone)
        const unit = new Group(); stand.add( unit ); guarded.push( unit );
        const top = r - 6, h = cartTop - top;
        mesh( new CylinderGeometry( 3.5, 3.5, h, 24 ), mat.insulator, unit, V( 0, top + h / 2 ) );
        carriage( 0, unit );
      }
      { // the gauge's post
        const unit = new Group(); stand.add( unit ); guarded.push( unit );
        const top = tb.maxY - 3, h = cartTop - top;
        mesh( new CylinderGeometry( 3, 3, h, 20 ), mat.chrome, unit, V( gx, top + h / 2 ) );
        carriage( gx, unit );
      }
      guarded.push( sphere, gauge );

      // force arrow: tail on PhET's marker line, tip from derive.forceArrowTip
      const af = frame( `arrowGroup${i}` ); // registered as arrow<i>Len below, the arrow itself as arrow<i>
      const arrowMid = new Group(); arrowMid.name = `arrow${i}`; af.stage.add( arrowMid );
      const tail = mesh( new CylinderGeometry( 1.5, 1.5, 1, 16 ), mat.arrow, arrowMid ); tail.rotation.z = Math.PI / 2;
      const head = mesh( new ConeGeometry( 4, 1, 20 ), mat.arrow, arrowMid ); head.rotation.z = -Math.PI / 2;

      const pb = pullerNode.bounds; // PhET puller (rope + figure) in the charge's frame: the gauge row compares with its centre
      const cb = chargeNode.localBounds;
      const piece = { i, side, r, sphere, sphereMat, needle, arrowMid, tail, head, marker, markerMat, tip: 0, reading: 0, chargeNode, arrowNode: kit.node( `arrowGroup${i}` ) };
      pieces.push( piece );
      kit.register( `charge${i}`, cf.root, { anchor: [ cb.centerX, cb.centerY, 0 ], draggable: true, node: `charge${i}`, value: () => kit.read( `x${i}` ) } );
      kit.register( `sphere${i}`, sphere, { anchor: [ 0, 0, 0 ] } );
      kit.register( `sphere${i}Size`, sphere, { anchor: [ 0, 0, 0 ], value: () => 2 * piece.r * scaleOf( chargeNode ) } );
      kit.register( `gauge${i}`, gauge, { anchor: [ pb.centerX, -pb.centerY, 0 ], value: () => piece.reading } );
      kit.register( `stand${i}`, sf.root, { anchor: [ 0, 0, 0 ] } );
      kit.register( `arrow${i}`, arrowMid, { anchor: [ 0, 0, 0 ], value: () => piece.tip * scaleOf( piece.arrowNode ) } );
      kit.register( `arrow${i}Len`, af.root, { anchor: [ 0, 0, 0 ], // the followed frame (it moves with the charge); the width is the 3D arrow's
         value: () => Math.abs( piece.tip ) * scaleOf( piece.arrowNode ) } );
    }

    // WORKAROUND (kit): the camera is not on the kit API (kit.camera); read it from the kit world as wave-interference does
    const camera = () => window.__bsshsKit && window.__bsshsKit.world && window.__bsshsKit.world.camera;
    const box = new Box3(), corner = new Vector3();
    const tooClose = ( obj, cam ) => {
      box.setFromObject( obj );
      if ( box.isEmpty() ) { return false; }
      for ( let c = 0; c < 8; c++ ) {
        corner.set( c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z ).applyMatrix4( cam.matrixWorldInverse );
        if ( -corner.z < cam.near * 1.25 ) { return true; }
      }
      return false;
    };

    applyShear( 1 );
    let last = performance.now();
    const tint = new Color();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        setStudio( isDarkScreen() );
        const force = k.read( 'force' ) || 0, qMax = k.read( 'qMax' ), radius = k.read( 'radius' ), kc = k.read( 'k' );
        const maxForce = maxArrowForce( { k: kc, qMax, radius, minSeparation: k.read( 'minSep' ) } );
        const reading = gaugeReading( { force, k: kc, qMax, radius, pullRangeMultiplier: cfg.pullRangeMultiplier } );
        for ( const p of pieces ) {
          // sphere: PhET's circle radius and charge colour (sign colour toward bare metal as |q| falls to 0)
          p.r = kit.node( `circle${p.i}` ).radius; p.sphere.scale.setScalar( p.r );
          const q = k.read( `q${p.i}` ) || 0;
          tint.copy( q < 0 ? col.negative : col.positive ).lerp( cfg.atomic ? col.surface : col.metal, 1 - Math.min( 1, Math.abs( q ) / qMax ) );
          p.sphereMat.color.copy( tint );
          p.marker.visible = k.mode !== 'fixed';
          p.markerMat.color.copy( q < 0 ? col.negative : q > 0 ? col.positive : col.conductor );
          // arrow: tail at 0, tip from the model force
          const tip = forceArrowTip( { force, maxForce, maxArrowWidth: cfg.maxArrowWidth, side: p.i === 1 ? 'left' : 'right' } );
          p.tip = tip;
          const L = Math.abs( tip ), headL = Math.min( 8, 0.99 * L ), dir = tip < 0 ? -1 : 1;
          p.arrowMid.position.set( tip / 2, 0, 0 );
          p.arrowMid.visible = L > 0.05;
          p.tail.scale.set( 1, Math.max( 1e-3, L - headL ), 1 ); p.tail.position.set( -dir * headL / 2, 0, 0 );
          p.head.scale.set( Math.max( 0.05, headL / 8 ), Math.max( 1e-3, headL ), Math.max( 0.05, headL / 8 ) );
          p.head.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2; p.head.position.set( dir * ( L / 2 - headL / 2 ), 0, 0 );
          // gauge: the holding force, PhET's puller effort level
          p.reading = reading;
          p.needle.rotation.z = -reading * NEEDLE_MAX;
        }
        // near-camera guard (turned views only; the fixed camera is ~1800 px away)
        const cam = k.mode === 'fixed' ? null : camera();
        if ( cam ) { cam.updateMatrixWorld(); kit.root.updateMatrixWorld( true ); }
        for ( const g of guarded ) { g.visible = true; if ( cam && tooClose( g, cam ) ) { g.visible = false; } }
        for ( const p of pieces ) { if ( cam && p.arrowMid.visible && tooClose( p.arrowMid, cam ) ) { p.arrowMid.visible = false; } }
      },
      dispose() {
        if ( scene3 ) { scene3.environment = null; }
        if ( renderer ) { renderer.shadowMap.type = PCFShadowMap; }
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
