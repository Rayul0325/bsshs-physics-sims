// gravity-force-lab as a real-time 3D bench (one screen). World units are layout pixels of the PhET screen (y up inside each
// stage); everything follows a 2D node (kit.follow) or is read from the model (kit.read). Read-only: the scene never writes it.
//   - sphere: follows PhET's mass node, radius = PhET's circle as drawn (the model radius from mass and density 150 kg/m^3, or the
//     constant 0.5 m, x 50 px/m), paint = PhET's own sphere colour (the base stop of its radial gradient, Mass.baseColorProperty).
//   - force arrows: derive.forceArrowTip of derive.gravityForce on the model readouts (G, masses, positions): equal to PhET's arrows.
//   - pull gauge: stands exactly where PhET draws the puller figure (its housing fills the figure's grab rectangle,
//     ISLCPullerNode.touchAreaBounds) and holds the sphere on a steel cable where PhET draws the rope; its needle is
//     derive.gaugeReading, the same effort level as PhET's 31 figure images. Figures were replaced by gauges because a figure
//     covers only 16 % of that grab rectangle (V15 hitbox limit 4 %, see truth.json screenNotes).
//   - posts and carriages on an aluminium track below everything (sheared in 「고정」 for depth; the draggable assembly is not).
// PhET text (force readouts, m1/m2 labels, centre dots, dashed marker lines), the ruler and all controls stay 2D on top.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, SphereGeometry, PlaneGeometry, ConeGeometry, TorusGeometry, BoxGeometry, CanvasTexture, SRGBColorSpace,
  BackSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gravityForce, forceArrowTip, gaugeReading } from './derive.mjs';

const RAIL_TOP = 292;      // layout y of the track's top face: below the lowest sphere (185 + 58.4) and gauge (229), above the panels (313.6)
const RAIL_H = 10, RAIL_D = 30;
const CART_H = 12, CART_W = 26, CART_D = 34; // 26 < 30 px, the closest two light spheres' centres can be (0.6 m)
const SHEAR = { x: 0.2, y: -0.34 }; // 「고정」: oblique parallax for the track, carriages and posts (z = 0 stays on the 2D layout)
const GAUGE_D = 26;        // housing depth (z -13 .. 13)
const NEEDLE_MAX = 135 * Math.PI / 180;
const STEPS = 30;          // 31 effort images = 30 intervals on the dial

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A scenery paint (a Color, a Property of one, or a CSS string) as a three.js colour, or null. */
function paintColor( p, out = new Color() ) {
  let v = p;
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  if ( v && typeof v === 'object' && v.r !== undefined ) { return out.setRGB( v.r / 255, v.g / 255, v.b / 255 ); }
  if ( typeof v === 'string' ) { return out.setStyle( v ); }
  return null;
}

/** The base colour of PhET's sphere: the outer stop of the circle's radial gradient (MassNode.updateGradient), else its fill. */
function sphereColor( circle, out ) {
  const f = circle.fill;
  const stops = f && f.stops;
  if ( stops && stops.length ) { return paintColor( stops[ stops.length - 1 ].color, out ); }
  return paintColor( f, out );
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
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
      steel: phys( col.metal, { metalness: 0.95, roughness: 0.32, envMapIntensity: 1 } ),
      aluminium: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 0.9 } ),
      dark: phys( col.rubber, { metalness: 0, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35 } ),
      rubber: phys( col.rubber, { metalness: 0, roughness: 0.85 } ),
      housing: phys( col.plastic, { metalness: 0.05, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
      tag: phys( col.surface, { metalness: 0, roughness: 0.7, envMapIntensity: 0.4 } ),
      dialGlass: phys( col.glass, { roughness: 0.03, transparent: true, opacity: 0.12, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false } ),
      needle: own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) ),
      arrow: own( new MeshStandardMaterial( { color: col.text, roughness: 0.35, metalness: 0.1, emissive: col.text, emissiveIntensity: 0.2 } ) )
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

    // ---- studio: gradient sphere, contact shadows, a lit pool of bench under the track ---------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    const floorShadow = new Mesh( own( new PlaneGeometry( 4000, 1800 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floorShadow.rotation.x = -Math.PI / 2; floorShadow.position.copy( V( 384, RAIL_TOP + RAIL_H, -150 ) ); floorShadow.receiveShadow = true; floorShadow.userData.noPick = true; S.add( floorShadow );
    const poolTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const poolMat = own( new MeshBasicMaterial( { map: poolTex, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) );
    const pool = new Mesh( own( new PlaneGeometry( 2200, 1100 ) ), poolMat );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( V( 384, RAIL_TOP + RAIL_H + 0.5, -80 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );

    // ---- track: an aluminium optical-bench profile along the whole screen ----------------------------------------------
    { // 1610 px long (layout x -421 .. 1189): past both edges of the display up to a 3:1 window, with end caps
      const len = 1610, cx = 384;
      const g = new Group(); g.name = 'rail'; S.add( g );
      mesh( new RoundedBoxGeometry( len, RAIL_H, RAIL_D, 3, 2 ), mat.aluminium, g, V( cx, RAIL_TOP + RAIL_H / 2 ) );
      // T-slot on the front face and a scale strip on the top (dark anodised)
      mesh( new BoxGeometry( len - 4, 2.4, 1 ), mat.dark, g, V( cx, RAIL_TOP + RAIL_H / 2, RAIL_D / 2 + 0.1 ) ).castShadow = false;
      mesh( new BoxGeometry( len - 4, 0.8, 6 ), mat.dark, g, V( cx, RAIL_TOP - 0.05, 0 ) ).castShadow = false;
      for ( const e of [ -1, 1 ] ) { mesh( new RoundedBoxGeometry( 4, RAIL_H + 4, RAIL_D + 4, 2, 1.5 ), mat.dark, g, V( cx + e * ( len / 2 + 1 ), RAIL_TOP + RAIL_H / 2 - 1 ) ); }
    }

    // ---- the two masses -------------------------------------------------------------------------------------------------
    const unitCyl = ( r0, r1, seg ) => own( new CylinderGeometry( r0, r1, 1, seg ) ); // height 1, scaled along y
    const pieces = [];
    for ( const i of [ 1, 2 ] ) {
      const side = i === 1 ? -1 : 1; // mass 1's gauge is on its left
      const massNode = kit.node( `mass${i}` ), circleNode = kit.node( `circle${i}` ), pullerNode = kit.node( `puller${i}` );
      const railTop = RAIL_TOP - massNode.y; // in the mass node's frame (y down)
      const cartTop = railTop - CART_H;
      const grab = () => pullerNode.localToParentBounds( pullerNode.touchAreaBounds ); // PhET's grab rectangle of the figure (mass frame)
      const tb0 = grab();
      const gw = tb0.width, gh = tb0.height, gyDown = tb0.centerY;
      const innerOff = side < 0 ? gw / 2 : -gw / 2; // housing face toward the sphere, from the housing centre

      // draggable assembly: sphere + gauge + cable (no shear: its silhouette is PhET's grab area)
      const cf = frame( `mass${i}` );
      const body = new Group(); body.name = `mass${i}`; cf.stage.add( body );
      const sphereMat = phys( col.metal, { metalness: 0, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 1 } );
      const sphere = mesh( new SphereGeometry( 1, 64, 48 ), sphereMat, body );
      sphere.name = 'sphere';
      // name tag: a small matte plate on the post right behind PhET's 「m1」/「m2」 text, so the steel post does not run through the letters.
      // Follows the label node (it moves with the sphere radius). noPick: PhET's own label keeps the input, the tag adds no grab area.
      const labelNode = kit.node( `label${i}` );
      const labelBox = () => massNode.globalToLocalBounds( labelNode.parentToGlobalBounds( labelNode.bounds ) );
      const lb0 = labelBox();
      const tag = mesh( new RoundedBoxGeometry( lb0.width + 8, lb0.height + 2, 1.6, 2, 0.7 ), mat.tag, body );
      tag.name = 'nameTag'; tag.castShadow = false; tag.userData.noPick = true;
      // eye bolt where the cable meets the sphere (half sunk into the paint)
      const eye = mesh( new CylinderGeometry( 2.4, 2.4, 4, 16 ), mat.chrome, body ); eye.rotation.z = Math.PI / 2; eye.castShadow = false;

      // gauge: built around the housing centre; only its x follows the sphere radius (PhET moves the figure with the radius)
      const gauge = new Group(); gauge.name = 'gauge'; body.add( gauge );
      mesh( new RoundedBoxGeometry( gw, gh, GAUGE_D, 4, 4 ), mat.housing, gauge, V( 0, gyDown ) );
      const dialR = Math.min( gw / 2 - 7, 21 ), dialY = 0; // dial centre level with the cable (the sphere centre line)
      const dialTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
        const c = w / 2, R = w / 2 - 6;
        g.fillStyle = hex( col.surface ); g.beginPath(); g.arc( c, c, R, 0, Math.PI * 2 ); g.fill();
        g.strokeStyle = hex( col.text ); g.lineCap = 'round';
        for ( let k = 0; k <= STEPS; k++ ) { // one tick per PhET effort image
          const a = -NEEDLE_MAX + k / STEPS * 2 * NEEDLE_MAX, major = k % 5 === 0, r0 = R - ( major ? 30 : 18 ), r1 = R - 8;
          g.lineWidth = major ? 6 : 3;
          g.beginPath(); g.moveTo( c + Math.sin( a ) * r0, c - Math.cos( a ) * r0 ); g.lineTo( c + Math.sin( a ) * r1, c - Math.cos( a ) * r1 ); g.stroke();
        }
        g.lineWidth = 4; g.beginPath(); g.arc( c, c, R - 8, -Math.PI / 2 - NEEDLE_MAX, -Math.PI / 2 + NEEDLE_MAX ); g.stroke();
      } ) );
      const face = new Mesh( own( new PlaneGeometry( dialR * 2, dialR * 2 ) ), own( new MeshBasicMaterial( { map: dialTex, transparent: true, toneMapped: false } ) ) );
      face.position.copy( V( 0, dialY, GAUGE_D / 2 + 0.3 ) ); face.renderOrder = 2; gauge.add( face );
      const bezel = mesh( new TorusGeometry( dialR + 0.6, 1.6, 10, 48 ), mat.chrome, gauge, V( 0, dialY, GAUGE_D / 2 + 0.6 ) ); bezel.castShadow = false;
      const pane = mesh( new CylinderGeometry( dialR, dialR, 0.4, 48 ), mat.dialGlass, gauge, V( 0, dialY, GAUGE_D / 2 + 2.4 ) ); pane.rotation.x = Math.PI / 2; pane.castShadow = false; pane.renderOrder = 4;
      const needle = new Group(); needle.position.copy( V( 0, dialY, GAUGE_D / 2 + 1.4 ) ); gauge.add( needle );
      mesh( new ConeGeometry( 1.3, dialR - 3, 10 ), mat.needle, needle, new Vector3( 0, ( dialR - 3 ) / 2, 0 ) ).castShadow = false;
      mesh( new CylinderGeometry( 2.6, 2.6, 1.6, 20 ), mat.chrome, needle ).rotation.x = Math.PI / 2;
      const gripTop = dialY + dialR + 3, gripBottom = tb0.maxY - 5;
      if ( gripBottom - gripTop > 6 ) {
        const gripH = gripBottom - gripTop, gripW = gw - 12;
        mesh( new RoundedBoxGeometry( gripW, gripH, 2, 2, 1 ), mat.rubber, gauge, V( 0, gripTop + gripH / 2, GAUGE_D / 2 + 0.6 ) ).castShadow = false;
        for ( let k = 1; k < 6; k++ ) { mesh( new BoxGeometry( 1.2, gripH - 3, 1.2 ), mat.dark, gauge, V( -gripW / 2 + k * gripW / 6, gripTop + gripH / 2, GAUGE_D / 2 + 1.8 ) ).castShadow = false; }
      }
      // hook collar (3 px out of the housing face) and the steel cable to the sphere (PhET's rope is not grabbable either: noPick)
      const collar = mesh( new CylinderGeometry( 4.5, 4.5, 6, 20 ), mat.chrome, gauge, V( innerOff, 0 ) );
      collar.rotation.z = Math.PI / 2;
      const cable = mesh( unitCyl( 1.1, 1.1, 12 ), mat.steel, body ); cable.rotation.z = Math.PI / 2; cable.castShadow = false; cable.userData.noPick = true;

      // stand: posts and carriages on the track (sheared like the track; meets the unsheared parts on z = 0)
      const sf = frame( `mass${i}`, SHEAR );
      const stand = new Group(); stand.name = `stand${i}`; sf.stage.add( stand );
      const carriage = parent => {
        mesh( new RoundedBoxGeometry( CART_W, CART_H, CART_D, 3, 2 ), mat.dark, parent, V( 0, railTop - CART_H / 2 ) );
        const knob = mesh( new CylinderGeometry( 3.2, 3.2, 5, 20 ), mat.rubber, parent, V( 6, railTop - CART_H / 2, CART_D / 2 + 2.3 ) ); knob.rotation.x = Math.PI / 2;
        mesh( new CylinderGeometry( 5.5, 6, 5, 24 ), mat.chrome, parent, V( 0, cartTop - 2.5 ) );
      };
      const sphereUnit = new Group(); stand.add( sphereUnit );
      const spherePost = mesh( unitCyl( 3.5, 3.5, 24 ), mat.chrome, sphereUnit );
      carriage( sphereUnit );
      const gaugeUnit = new Group(); stand.add( gaugeUnit );
      { const top = tb0.maxY - 3, h = cartTop - top; mesh( new CylinderGeometry( 3, 3, h, 20 ), mat.chrome, gaugeUnit, V( 0, top + h / 2 ) ); }
      carriage( gaugeUnit );

      // force arrow: tail on PhET's marker line, tip from derive.forceArrowTip
      const af = frame( `arrowGroup${i}` );
      const arrowMid = new Group(); arrowMid.name = `arrow${i}`; af.stage.add( arrowMid );
      const tail = mesh( new CylinderGeometry( 1.5, 1.5, 1, 16 ), mat.arrow, arrowMid ); tail.rotation.z = Math.PI / 2;
      const head = mesh( new ConeGeometry( 4, 1, 20 ), mat.arrow, arrowMid ); head.rotation.z = -Math.PI / 2;

      const gaugeAnchor = [ 0, 0, 0 ]; // PhET's puller centre in the gauge's frame, refreshed every frame (radius moves it)
      const piece = { i, side, r: 0, gx: 0, sphere, sphereMat, eye, gauge, needle, cable, innerOff, sphereUnit, spherePost, gaugeUnit, cartTop,
        arrowMid, tail, head, tip: 0, reading: 0, circleNode, pullerNode, massNode, grab, gaugeAnchor, arrowNode: kit.node( `arrowGroup${i}` ), tag, labelNode, labelBox };
      pieces.push( piece );
      kit.register( `mass${i}`, cf.root, { anchor: [ 0, 0, 0 ], draggable: true, node: `mass${i}`, value: () => kit.read( `x${i}` ) } );
      kit.register( `sphere${i}`, sphere, { anchor: [ 0, 0, 0 ] } );
      kit.register( `sphere${i}Size`, sphere, { anchor: [ 0, 0, 0 ], value: () => 2 * piece.r * scaleOf( circleNode ) } );
      kit.register( `gauge${i}`, gauge, { anchor: gaugeAnchor, value: () => piece.reading } );
      kit.register( `stand${i}`, sf.root, { anchor: [ 0, 0, 0 ] } );
      kit.register( `arrow${i}`, arrowMid, { anchor: [ 0, 0, 0 ], value: () => piece.tip * scaleOf( piece.arrowNode ) } );
      kit.register( `arrow${i}Len`, af.root, { anchor: [ 0, 0, 0 ], // the followed frame (it moves with the mass); the width is the 3D arrow's
        value: () => Math.abs( piece.tip ) * scaleOf( piece.arrowNode ) } );
    }

    applyShear( 1 );
    let last = performance.now();
    const ink = new Color();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        if ( paintColor( kit.node( 'arrow1' ).fill, ink ) ) { mat.arrow.color.copy( ink ); mat.arrow.emissive.copy( ink ); } // PhET's arrow fill
        const limits = { G: k.read( 'G' ), mMin: k.read( 'mMin' ), mMax: k.read( 'mMax' ), left: k.read( 'left' ), right: k.read( 'right' ),
          constantRadius: k.read( 'constantRadius' ), minSeparation: k.read( 'minSep' ), snap: k.read( 'snap' ) };
        const x1 = k.read( 'x1' ), x2 = k.read( 'x2' );
        const separation = Math.abs( x2 - x1 );
        const force = separation > 0 ? gravityForce( { G: limits.G, m1: k.read( 'm1' ), m2: k.read( 'm2' ), separation } ) : 0;
        const reading = gaugeReading( { force, limits } );
        for ( const p of pieces ) {
          // sphere: PhET's circle as drawn (radius, plus half its outline in 「일정 규모」, MassNode.updateGradient) and colour
          const r = p.circleNode.radius + ( p.circleNode.stroke ? p.circleNode.lineWidth / 2 : 0 ); p.r = r; p.sphere.scale.setScalar( r );
          sphereColor( p.circleNode, p.sphereMat.color );
          const s = p.side; // -1: gauge on the left
          p.eye.position.set( s * ( r + 0.6 ), 0, 0 );
          // gauge: x of PhET's grab rectangle (the figure moves out with the radius), cable from the collar to the sphere
          const tb = p.grab();
          p.gx = tb.centerX; p.gauge.position.x = tb.centerX;
          const from = tb.centerX + p.innerOff - s * 3, to = s * ( r - 1.5 ), len = Math.abs( to - from );
          p.cable.position.set( ( from + to ) / 2, 0, 0 ); p.cable.scale.set( 1, Math.max( 1e-3, len ), 1 );
          const pb = p.pullerNode.bounds; p.gaugeAnchor[ 0 ] = pb.centerX - tb.centerX; p.gaugeAnchor[ 1 ] = -pb.centerY;
          // stand: post from inside the sphere's bottom to its carriage; the gauge's carriage under the gauge
          const top = r - 6, h = p.cartTop - top;
          p.spherePost.scale.set( 1, Math.max( 1e-3, h ), 1 ); p.spherePost.position.copy( V( 0, top + h / 2 ) );
          p.gaugeUnit.position.x = tb.centerX;
          // name tag behind PhET's label; in front of the post (r 3.5 at z = 0), clear of the sphere (the label sits below its bottom)
          { const lb = p.labelBox(); p.tag.position.set( lb.centerX, -lb.centerY, 4.6 ); p.tag.visible = p.labelNode.visible; }
          // arrow: tail at 0, tip from the force
          const tip = forceArrowTip( { force, limits, side: p.i === 1 ? 'left' : 'right' } );
          p.tip = tip;
          const L = Math.abs( tip ), headL = Math.min( 8, 0.99 * L ), dir = tip < 0 ? -1 : 1;
          p.arrowMid.position.set( tip / 2, 0, 0 );
          p.arrowMid.visible = L > 0.05;
          p.tail.scale.set( 1, Math.max( 1e-3, L - headL ), 1 ); p.tail.position.set( -dir * headL / 2, 0, 0 );
          p.head.scale.set( Math.max( 0.05, headL / 8 ), Math.max( 1e-3, headL ), Math.max( 0.05, headL / 8 ) );
          p.head.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2; p.head.position.set( dir * ( L / 2 - headL / 2 ), 0, 0 );
          // gauge needle: PhET's effort image, zero at the lower left, full scale at the lower right
          p.reading = reading;
          p.needle.rotation.z = NEEDLE_MAX * ( 1 - 2 * reading );
        }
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
