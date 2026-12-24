// generator as a real-time 3D lab bench. World units are layout pixels of the PhET screen (y up inside the stages); everything that
// has a 2D counterpart is placed from the model (kit.read) or follows its node (kit.follow). Read-only: the scene never writes the model.
// Physics: derive.mjs (water stream width, the bulb's rays and glow, the drift of the charges), checked by V13/V14 against the 2D nodes.
//
// Depth lanes: the PhET picture is flat, so every lane is drawn at its own depth but pre-scaled about the display centre by the factor
// that cancels the perspective of the 「고정」 camera (see `applyLanes`): in 「고정」 each lane's reference plane lies exactly where
// the 2D art is (so hit areas, anchors and the hidden 2D nodes line up), while the parts really are in front of / behind each other.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, PointLight, CylinderGeometry, TorusGeometry,
  SphereGeometry, PlaneGeometry, BoxGeometry, TubeGeometry, CatmullRomCurve3, CircleGeometry, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap,
  BufferAttribute, MathUtils, Sprite, SpriteMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, AdditiveBlending, InstancedMesh, DynamicDrawUsage,
  Matrix4, Quaternion, RepeatWrapping, CubicBezierCurve3, CurvePath, InstancedBufferAttribute, CanvasTexture, SRGBColorSpace
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { waterStreamWidth, bulbRays, electronDrift, BULB } from './derive.mjs';
import { roundedTubeGeometry, canvasTexture, hex, withAlpha, saddleBlockGeometry, latheOf, V } from './parts.mjs';

const FLOOR = 545;           // layout y of the bench top (above the PhET time controls, which start near y = 561)
const VX = 178.59, HY = 115.1, PR = 29.4; // faucet: vertical outlet axis x, horizontal pipe axis y, pipe radius (PhET images scaled by 0.7)
const RB = 30;               // centre-line radius of the elbow
const BAR = { w: 250, h: 50, d: 50 }; // the model's magnet size (Dimension3 250 x 50 x 50)
const TURBINE_Z = -70;       // lane of the wheel and magnet: behind the water, whose stream is up to 60 px wide
const WHEEL_Z = -41;         // wheel plane relative to the magnet's centre plane (the bar sits in front of the wheel, bolted to the hub)
const WIRE_R = 8;            // PhET coil wire width is 16
const PITCH_GAP = 12;        // total x travel of the winding is 24 N - 12 (the PhET drawing's)
const TUBE = 8;
const FIELD_Z = -260;        // lane of the field needles: behind every part (PhET draws its needle grid under the turbine, coil and faucet)

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      copper: C( T.physics.copper ), north: C( T.physics.magnetN ), south: C( T.physics.magnetS ), light: C( T.physics.light ), energy: C( T.physics.energy ),
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), electron: C( T.physics.electron ), conductor: C( T.physics.conductor ),
      insulator: C( T.physics.insulator ), water: C( T.physics.water ), glass: C( T.physics.glass ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glassM: C( T.scene.material.glass.color ), accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      canvasDark: C( T.canvasDark ), textOnDark: C( T.textOnDark )
    };
    // dark studio: this sim's 2D layer (compass needles, field needles) is drawn for a dark screen and stays on top of the canvas
    col.top = col.canvasDark.clone().lerp( col.textOnDark, 0.035 ); col.bottom = col.canvasDark.clone().lerp( col.textOnDark, 0.008 );
    col.floor = col.canvasDark.clone().lerp( col.textOnDark, 0.07 );
    col.wood = col.insulator.clone().lerp( col.copper, 0.5 ).lerp( col.rubber, 0.32 );
    col.woodDark = col.wood.clone().lerp( col.rubber, 0.35 );
    col.cream = col.surface.clone().lerp( col.insulator, 0.22 );
    col.body = col.negative.clone().lerp( col.rubber, 0.45 );
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment (reflections for chrome, copper, glass and paint) -------------------------------------------------
    const kitWorld = kit.renderer ? { renderer: kit.renderer, scene: kit.scene } : null;
    let envTarget = null;
    const rig = [];
    let keyShadow = null;
    if ( kitWorld ) {
      const pm = new PMREMGenerator( kitWorld.renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      kitWorld.scene.environment = envTarget.texture;
      kitWorld.scene.environmentIntensity = 0.5;
      pm.dispose();
      kitWorld.renderer.shadowMap.type = VSMShadowMap;
      kitWorld.renderer.shadowMap.autoUpdate = false; // the shadow map is redrawn when something that casts a shadow changes (see the signature in update) and every 30 frames
      kitWorld.renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = kit.lights;
      rig.push( [ ambient, ambient.intensity ], [ fill, fill.intensity ], [ key, key.intensity, key.position.clone() ] );
      ambient.intensity *= 0.3; fill.intensity *= 0.45; key.intensity *= 0.95;
      keyShadow = { radius: key.shadow.radius, blurSamples: key.shadow.blurSamples, bias: key.shadow.bias };
      key.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); key.shadow.radius = 6; key.shadow.blurSamples = 12; key.shadow.bias = -0.0004;
    }

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, envMapIntensity: 1.2 } ),
      brushed: phys( col.metal, { metalness: 1, roughness: 0.42, envMapIntensity: 0.9 } ),
      copper: phys( col.copper, { metalness: 1, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.2, envMapIntensity: 1.25 } ),
      dark: phys( col.rubber, { metalness: 0, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      jacketRed: phys( col.positive, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      jacketBlue: phys( col.negative, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      acrylic: phys( col.glassM, { roughness: 0.08, transparent: true, opacity: 0.3, clearcoat: 1, envMapIntensity: 1.3, depthWrite: false } ),
      paintN: phys( col.north, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
      paintS: phys( col.south, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } ),
      glass: phys( col.glassM, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.1, envMapIntensity: 1.6, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      tungsten: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) ),
      bakelite: phys( col.rubber, { roughness: 0.3, clearcoat: 0.8 } ),
      knob: phys( col.glass, { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 } ),
      water: phys( col.water, { metalness: 0, roughness: 0.06, transparent: true, opacity: 0.5, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4, depthWrite: false } ),
      body: phys( col.body, { roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 } ),
      ceramic: phys( col.insulator, { roughness: 0.45, clearcoat: 0.4 } ),
      electron: own( new MeshStandardMaterial( { color: col.electron, roughness: 0.25, metalness: 0.1, emissive: col.electron, emissiveIntensity: 0.35 } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos, name ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( name ) { o.name = name; } parent.add( o ); return o; };
    const cylX = ( r, len, m, parent, x, y, z, name ) => { const o = mesh( new CylinderGeometry( r, r, len, 40 ), m, parent, V( x, y, z ), name ); o.rotation.z = Math.PI / 2; return o; };
    const cylZ = ( r, len, m, parent, x, y, z, name, seg = 40 ) => { const o = mesh( new CylinderGeometry( r, r, len, seg ), m, parent, V( x, y, z ), name ); o.rotation.x = Math.PI / 2; return o; };
    // a disc or rod lying along x with rounded edges (profile revolved about x)
    const discX = ( r, len, e ) => {
      const pts = [ [ 0, -len / 2 ] ];
      const ee = Math.min( e, r, len / 2 );
      for ( let i = 0; i <= 6; i++ ) { const a = i / 6 * Math.PI / 2; pts.push( [ r - ee + ee * Math.sin( a ), -len / 2 + ee - ee * Math.cos( a ) ] ); }
      for ( let i = 0; i <= 6; i++ ) { const a = i / 6 * Math.PI / 2; pts.push( [ r - ee + ee * Math.cos( a ), len / 2 - ee + ee * Math.sin( a ) ] ); }
      pts.push( [ 0, len / 2 ] );
      const g = latheOf( pts, 36 ); g.rotateZ( -Math.PI / 2 );
      return g;
    };
    const P = ( x, ly, z = 0 ) => V( x, -ly, z ); // layout (y down) to stage (y up)

    // ---- stages and lanes ------------------------------------------------------------------------------------------------
    const stages = [], lanes = [];
    let shearK = 1;
    const COIL_SHEAR = -0.25; // PhET draws the loops obliquely: the front of a loop (towards the viewer) is shifted left by a quarter of the radius
    function makeLane( zLayout, shearX = 0 ) {
      const lane = new Group(); lane.name = 'lane'; kit.add( lane );
      const root = new Group(); kit.follow( root, 'view' ); lane.add( root );
      const stage = new Group(); stage.matrixAutoUpdate = false; root.add( stage );
      stages.push( { stage, shearX } ); lanes.push( { lane, root, z: zLayout } );
      return stage;
    }
    const applyStages = () => { for ( const s of stages ) { const k = s.shearX * shearK; s.stage.matrix.set( 1, 0, k, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.stage.matrixWorldNeedsUpdate = true; } };
    const fovTan = Math.tan( T.scene.view.fov * Math.PI / 360 );
    const applyLanes = comp => {
      const D = kit.view.H / ( 2 * fovTan ), s = viewScale();
      for ( const l of lanes ) { const zw = l.z * s, k = 1 + ( ( D - zw ) / D - 1 ) * comp; l.lane.position.z = zw; l.lane.scale.set( k, k, 1 ); }
    };
    const laneF = makeLane( 0 );                 // faucet, tray, bulb, voltmeter, stands
    const laneC = makeLane( 0, COIL_SHEAR );     // coil (oblique like PhET's drawing)
    const laneT = makeLane( TURBINE_Z );         // wheel and magnet
    const laneFloor = makeLane( 0 );             // studio floor pieces
    const laneN = makeLane( FIELD_Z );           // B-field needles

    // ---- seamless dark studio: gradient sphere behind everything, contact shadows on an invisible floor ----------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3600, 2200 ) ), own( new ShadowMaterial( { color: col.canvasDark, opacity: 0.55 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( P( 400, FLOOR, -150 ) ); floor.receiveShadow = true; floor.userData.noPick = true; laneFloor.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.9 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 2300, 1100 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( P( 330, FLOOR + 1, -80 ) ); pool.renderOrder = -8; pool.userData.noPick = true; laneFloor.add( pool );
    const blobTexture = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.canvasDark, 0.7 ) ); gr.addColorStop( 0.55, withAlpha( col.canvasDark, 0.3 ) ); gr.addColorStop( 1, withAlpha( col.canvasDark, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blob = ( parent, x, z, rx, rz, a = 1 ) => {
      const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
      m.rotation.x = -Math.PI / 2; m.position.copy( P( x, FLOOR - 0.5, z ) ); m.renderOrder = -5; m.userData.noPick = true; parent.add( m );
    };
    const standFoot = ( parent, x, z, r, h = 5 ) => { mesh( new CylinderGeometry( r, r + 2, h, 48 ), mat.dark, parent, P( x, FLOOR - h / 2, z ), 'foot' ); blob( parent, x, z, r + 20, r + 16 ); };

    // =====================================================================================================================
    // FAUCET (lane F, z = 0): chrome pipe from far left, elbow, spout bell, valve block with the sliding shooter
    // =====================================================================================================================
    const faucet = new Group(); faucet.name = 'faucet'; laneF.add( faucet );
    const PIPE_X0 = -1081;
    cylX( PR, VX - RB - PIPE_X0, mat.chrome, faucet, ( PIPE_X0 + VX - RB ) / 2, -HY, 0, 'pipe' );
    {
      mesh( new TorusGeometry( RB, PR, 28, 36, Math.PI / 2 ), mat.chrome, faucet, P( VX - RB, HY + RB ), 'elbow' );
      mesh( new CylinderGeometry( PR, PR, 174.6 - ( HY + RB ), 40 ), mat.chrome, faucet, P( VX, ( 174.6 + HY + RB ) / 2 ), 'outlet' );
      // spout: a bell opening downwards (open at the bottom, the stream starts inside it)
      const bellGeo = latheOf( [ [ 34, 0 ], [ 39.5, 1.2 ], [ 41.2, 4 ], [ 40.6, 9 ], [ 37, 17 ], [ 32.5, 26 ], [ 30.2, 36 ], [ 29.4, 44.8 ] ], 44 );
      const bell = mesh( bellGeo, mat.chrome, faucet, P( VX, 219.4 ), 'bell' ); bell.material = own( mat.chrome.clone() ); bell.material.side = DoubleSide;
      // far end of the supply pipe
      mesh( new CylinderGeometry( PR + 3, PR + 3, 6, 40 ), mat.brushed, faucet, P( PIPE_X0 - 3, HY ), 'pipeEnd' ).rotation.z = Math.PI / 2;
    }
    // valve block on the pipe and its elbow, bored along x for the shooter. It spans PhET's housing image (layout x 100.5 .. 174.7), because
    // PhET's housing picture covers the shooter there and a press on it does not grab the shooter: the rod must not show on that stretch.
    const BLOCK = { x0: 100.5, x1: 174.7, top: 64, boreY: 75.2, boreR: 8.3 };
    const ELBOW_CX = VX - RB, ELBOW_CY = HY + RB;
    const pipeTop = ( x, z ) => {                                       // layout y of the top of the pipe at (x, z)
      const zz = Math.min( Math.abs( z ), PR - 1e-6 ), half = Math.sqrt( PR * PR - zz * zz );
      if ( x <= ELBOW_CX ) { return HY - half; }
      const rho = RB + half, dx = Math.min( x - ELBOW_CX, rho - 1e-6 );
      return ELBOW_CY - Math.sqrt( rho * rho - dx * dx );
    };
    mesh( saddleBlockGeometry( { x0: BLOCK.x0, x1: BLOCK.x1, halfDepth: 17, topY: BLOCK.top, surface: pipeTop, breaks: [ ELBOW_CX, ELBOW_CX + 6.5, ELBOW_CX + 13, ELBOW_CX + 19.5 ], bore: { y: BLOCK.boreY, r: BLOCK.boreR } } ), mat.brushed, faucet, V( 0, 0, 0 ), 'valveBlock' );
    // support: a stand rod clamped round the supply pipe
    {
      const sx = 40;
      const clamp = mesh( new TorusGeometry( PR + 3, 2.6, 12, 40 ), mat.brushed, faucet, P( sx, HY ), 'pipeClamp' ); clamp.rotation.y = Math.PI / 2;
      const top = HY + PR + 5.6;
      mesh( new CylinderGeometry( 4, 4, FLOOR - 5 - top, 24 ), mat.chrome, faucet, P( sx, ( FLOOR - 5 + top ) / 2 ), 'strutRod' ); // ends on the foot (5 px)
      standFoot( faucet, sx, 0, 26 );
    }
    // catch basin under the spout
    const TRAY = { w: 132, d: 92, h: 14, t: 3 };
    {
      const g = new Group(); faucet.add( g );
      const wall = ( w, h, d, x, y, z ) => mesh( new BoxGeometry( w, h, d ), mat.brushed, g, P( x, y, z ), 'tray' );
      wall( TRAY.w, TRAY.t, TRAY.d, VX, FLOOR - TRAY.t / 2, 0 );
      wall( TRAY.w, TRAY.h - TRAY.t, TRAY.t, VX, FLOOR - TRAY.t - ( TRAY.h - TRAY.t ) / 2, TRAY.d / 2 - TRAY.t / 2 );
      wall( TRAY.w, TRAY.h - TRAY.t, TRAY.t, VX, FLOOR - TRAY.t - ( TRAY.h - TRAY.t ) / 2, -TRAY.d / 2 + TRAY.t / 2 );
      const sideH = TRAY.h - TRAY.t;
      wall( TRAY.t, sideH, TRAY.d - 2 * TRAY.t, VX - TRAY.w / 2 + TRAY.t / 2, FLOOR - TRAY.t - sideH / 2, 0 );
      wall( TRAY.t, sideH, TRAY.d - 2 * TRAY.t, VX + TRAY.w / 2 - TRAY.t / 2, FLOOR - TRAY.t - sideH / 2, 0 );
      blob( faucet, VX, 0, 100, 70 );
    }
    const trayWater = mesh( new BoxGeometry( TRAY.w - 2 * TRAY.t, 5, TRAY.d - 2 * TRAY.t ), mat.water, faucet, P( VX, FLOOR - TRAY.t - 2.5 ), 'trayWater' );
    trayWater.castShadow = false; trayWater.receiveShadow = false; trayWater.renderOrder = 1; trayWater.userData.noPick = true;
    const WATER_TOP = 216, WATER_BOTTOM = FLOOR - TRAY.t - 5; // the stream ends on the water in the basin
    const stream = new Group(); stream.name = 'stream'; faucet.add( stream );
    const column = new Mesh( own( new CylinderGeometry( 1, 1, 1, 40, 1, true ) ), own( mat.water.clone() ) ); column.name = 'waterColumn'; // unit radius and height, scaled by the model flow
    column.renderOrder = 2; column.userData.noPick = true; stream.add( column );
    column.position.copy( P( VX, ( WATER_TOP + WATER_BOTTOM ) / 2 ) );
    let waterWidth = 0; // layout px, the diameter of the stream
    kit.register( 'waterColumn', stream, { anchor: [ VX, -WATER_TOP, 0 ], value: () => waterWidth * viewScale() } );

    // ---- shooter (the faucet's control): follows the PhET node, built in the node's own units (0.7 layout px), y down --------------------
    let shooterRods = null;
    const shooterRoot = new Group(); shooterRoot.name = 'shooter'; kit.follow( shooterRoot, 'shooter' ); lanes[ 0 ].lane.add( shooterRoot );
    {
      const sb = kit.node( 'shooter' ).localBounds; // [0, -25] .. [173.8, 47] in node units; the track image is 22 units tall, so the axis is y = 11
      const midY = 11;
      const m = ( geo, mt, x, name ) => { const o = shadowed( new Mesh( own( geo ), mt ) ); o.position.set( x, midY, 0 ); o.name = name; o.userData.rotZ = -Math.PI / 2; shooterRoot.add( o ); return o; };
      // the slide rod: the stretch inside the valve block (x_layout < BLOCK.x1) is hidden and not pickable (PhET's housing image covers it), the rest shows
      const rodIn = new Mesh( own( new CylinderGeometry( 11, 11, 1, 36 ) ), mat.chrome ); rodIn.name = 'shooterRodIn'; rodIn.rotation.z = Math.PI / 2; rodIn.castShadow = true; rodIn.userData.noPick = true; rodIn.position.y = midY; shooterRoot.add( rodIn );
      const rodOut = new Mesh( own( new CylinderGeometry( 11, 11, 1, 36 ) ), mat.chrome ); rodOut.name = 'shooterRod'; rodOut.rotation.z = Math.PI / 2; rodOut.castShadow = true; rodOut.position.y = midY; shooterRoot.add( rodOut );
      shooterRods = { rodIn, rodOut };
      m( discX( 28, 21, 4 ), mat.brushed, 119.5, 'shooterCollar' );                                 // collar (the 29 x 56 image: x 109 .. 130 visible)
      m( discX( 36, sb.maxX - 130, 8 ), mat.knob, 130 + ( sb.maxX - 130 ) / 2, 'shooterKnob' );   // pull knob (the 44 x 72 image: x 130 .. 173.8)
    }
    kit.register( 'faucetKnob', shooterRoot, { anchor: [ 86.9, 11, 0 ], draggable: true, node: 'shooter' } );

    // =====================================================================================================================
    // TURBINE (lane T): wooden wheel behind the bar magnet that is bolted to its hub, RPM plate in front of the bar
    // =====================================================================================================================
    const turbine = new Group(); turbine.name = 'turbine'; laneT.add( turbine );
    const grain = canvasTexture( 256, 64, ( g, w, h ) => {
      g.fillStyle = hex( col.wood ); g.fillRect( 0, 0, w, h );
      let seed = 7; const rnd = () => { seed = ( seed * 16807 ) % 2147483647; return seed / 2147483647; };
      for ( let i = 0; i < 70; i++ ) { g.strokeStyle = withAlpha( col.woodDark, 0.18 + rnd() * 0.25 ); g.lineWidth = 0.6 + rnd() * 1.6; const y = rnd() * h; g.beginPath(); g.moveTo( 0, y ); g.bezierCurveTo( w * 0.3, y + ( rnd() - 0.5 ) * 6, w * 0.6, y + ( rnd() - 0.5 ) * 6, w, y + ( rnd() - 0.5 ) * 3 ); g.stroke(); }
    } );
    grain.wrapS = grain.wrapT = RepeatWrapping;
    const woodMat = phys( col.wood, { map: grain, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 } );
    // magnet bar, two painted halves, S on the left (x < 0), N on the right
    const spin = new Group(); spin.name = 'spin'; turbine.add( spin );
    {
      const half = () => new RoundedBoxGeometry( BAR.w / 2 - 0.2, BAR.h, BAR.d, 5, 4 );
      mesh( half(), mat.paintN, spin, V( BAR.w / 4, 0, 0 ), 'barN' ); mesh( half(), mat.paintS, spin, V( -BAR.w / 4, 0, 0 ), 'barS' );
      const letter = ch => canvasTexture( 128, 128, ( g, w, h ) => { g.fillStyle = hex( col.surface ); g.font = `700 100px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( ch, w / 2, h / 2 + 4 ); } );
      for ( const [ ch, sx ] of [ [ 'N', 1 ], [ 'S', -1 ] ] ) {
        const dm = own( new MeshBasicMaterial( { map: letter( ch ), transparent: true, depthWrite: false, toneMapped: false } ) );
        for ( const [ rot, pos ] of [ [ [ 0, 0, 0 ], [ sx * BAR.w / 4 + sx * 14, 0, BAR.d / 2 + 0.15 ] ], [ [ 0, Math.PI, 0 ], [ sx * BAR.w / 4 + sx * 14, 0, -BAR.d / 2 - 0.15 ] ], [ [ -Math.PI / 2, 0, 0 ], [ sx * BAR.w / 4 + sx * 14, BAR.h / 2 + 0.15, 0 ] ], [ [ Math.PI / 2, 0, 0 ], [ sx * BAR.w / 4 + sx * 14, -BAR.h / 2 - 0.15, 0 ] ] ] ) {
          const d = new Mesh( own( new PlaneGeometry( 24, 24 ) ), dm ); d.rotation.set( ...rot ); d.position.set( ...pos ); d.renderOrder = 4; d.userData.noPick = true; spin.add( d );
        }
      }
    }
    // wheel plane behind the bar: hub, rim, spokes (split around the rim so that nothing passes through anything), axle and shaft
    {
      const z = WHEEL_Z, spokeR = 4.5;
      cylZ( 14, 9.2, mat.chrome, spin, 0, 0, -BAR.d / 2 - 4.6, 'axle' );                       // axle between bar and hub
      cylZ( 27, 14, woodMat, spin, 0, 0, z, 'hub' );                                         // hub
      mesh( new TorusGeometry( 78, 8, 16, 56 ), woodMat, spin, V( 0, 0, z ), 'rim' );        // rim
      for ( let k = 0; k < 8; k++ ) {
        const a = k * Math.PI / 4;
        for ( const [ r0, r1 ] of [ [ 27, 70.3 ], [ 85.7, 141 ] ] ) {
          const len = r1 - r0, rm = ( r0 + r1 ) / 2;
          const s = mesh( new CylinderGeometry( spokeR, spokeR, len, 14 ), woodMat, spin, V( Math.cos( a ) * rm, Math.sin( a ) * rm, z ), 'spoke' );
          s.rotation.z = a - Math.PI / 2;
        }
        const tip = mesh( new SphereGeometry( spokeR, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2 ), woodMat, spin, V( Math.cos( a ) * 141, Math.sin( a ) * 141, z ), 'spokeTip' ); // a dome on the flat end
        tip.rotation.z = a - Math.PI / 2;
      }
      cylZ( 8, 58, mat.chrome, spin, 0, 0, z - 7 - 29, 'shaft' );                              // shaft through the stand (z from -48 to -106)
    }
    // RPM plate on the bar's front face: stays upright (counter-rotated), the disc is wider than the bar like PhET's 33.6 px ring
    const gauge = new Group(); gauge.name = 'gauge'; spin.add( gauge );
    const gaugeTex = canvasTexture( 256, 256, () => {}, 8 );
    const gaugeDraw = rpm => {
      const c = gaugeTex.image.getContext( '2d' ), w = 256;
      c.clearRect( 0, 0, w, w );
      c.fillStyle = hex( col.conductor ); c.beginPath(); c.arc( w / 2, w / 2, w / 2, 0, Math.PI * 2 ); c.fill();
      c.fillStyle = hex( col.rubber ); c.beginPath(); c.arc( w / 2, w / 2, w / 2 * 0.82, 0, Math.PI * 2 ); c.fill();
      c.fillStyle = hex( col.surface ); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `600 ${w * 0.27}px ${T.fontStack}`; c.fillText( rpm.toFixed( 1 ), w / 2, w / 2 - w * 0.06 );
      c.font = `500 ${w * 0.12}px ${T.fontStack}`; c.fillText( 'RPM', w / 2, w / 2 + w * 0.2 );
      gaugeTex.needsUpdate = true;
    };
    {
      const GR = 33.6, GT = 3.5;
      cylZ( GR, GT, mat.chrome, gauge, 0, 0, BAR.d / 2 + GT / 2, 'gaugeRing' );
      const face = new Mesh( own( new CircleGeometry( GR, 56 ) ), own( new MeshBasicMaterial( { map: gaugeTex, transparent: true, toneMapped: false } ) ) );
      face.position.set( 0, 0, BAR.d / 2 + GT + 0.1 ); face.userData.noPick = true; gauge.add( face );
    }
    gaugeDraw( 0 ); let lastRpmText = '0.0';
    // stand: bearing block behind the shaft, post and foot
    {
      const zb = z => z; void zb;
      const bz = WHEEL_Z - 7 - 58 - 12;
      mesh( new RoundedBoxGeometry( 44, 44, 24, 3, 3 ), mat.dark, turbine, V( 0, 0, bz ), 'bearing' );
      const postTop = 375 + 22, ph = FLOOR - postTop;
      mesh( new BoxGeometry( 18, ph, 18 ), mat.dark, turbine, V( 0, -( ( postTop + FLOOR ) / 2 - 375 ), bz ), 'post' );
      mesh( new RoundedBoxGeometry( 96, 6, 70, 3, 2 ), mat.dark, turbine, V( 0, -( FLOOR - 375 ) + 3, bz ), 'postFoot' );
    }
    // the turbine group is positioned from the model each frame (centre of wheel and magnet)
    kit.register( 'turbine', turbine, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'southPole', spin, { anchor: [ -BAR.w / 4, 0, 0 ] } );

    // =====================================================================================================================
    // COIL (lane C, oblique): copper winding, leads, acrylic rail on short legs, electrons riding the wire
    // =====================================================================================================================
    const coilGroup = new Group(); coilGroup.name = 'coil'; laneC.add( coilGroup );
    const coilParts = new Group(); coilGroup.add( coilParts );
    const electrons = kit.instances( own( new SphereGeometry( 4.5, 10, 7 ) ), mat.electron, 80 );
    electrons.castShadow = false; electrons.userData.noPick = true; coilGroup.add( electrons );
    let coilState = { n: -1, r: -1, mode: '' }, wirePath = null, wireLength = 0, electronS = [], coilBox = { left: 0, right: 0, bottom: 0 };
    // geometry of the winding in coil-relative layout coordinates (stage: x right, y up, z towards the viewer)
    function buildCoil( n, R, mode ) {
      while ( coilParts.children.length ) { const c = coilParts.children.pop(); coilParts.remove( c ); if ( c.geometry ) { c.geometry.dispose(); } }
      const xs = -12 * ( n - 1 ), pitch = 24 - PITCH_GAP / n, x0 = xs - PITCH_GAP, xe = x0 + pitch * n;
      const leadEndY = mode === 'voltmeter' ? R + 40.6 : R + 30.5;      // the lead ends flush against the plate (bulb) or the lug (voltmeter)
      const helixPt = u => { const phi = 2 * Math.PI * u; return V( x0 + pitch * u, R * Math.cos( phi ), -R * Math.sin( phi ) ); };
      const helixTan = u => { const phi = 2 * Math.PI * u; return V( pitch / ( 2 * Math.PI ), -R * Math.sin( phi ), -R * Math.cos( phi ) ).normalize(); };
      // the winding proper starts a little after the top of the first loop so that the leads can bend into it with a radius larger than the wire
      const u0 = Math.min( 0.12, 22 / ( 2 * Math.PI * R ) * 1.0 + 0.04 ), u1 = n - u0;
      const hp = [];
      const steps = 72;
      for ( let i = 0; i <= Math.round( ( u1 - u0 ) * steps ); i++ ) { hp.push( helixPt( u0 + i / steps ) ); }
      hp[ hp.length - 1 ] = helixPt( u1 );
      const helix = new CatmullRomCurve3( hp, false, 'centripetal' );
      const M0 = helixPt( u0 ), T0 = helixTan( u0 ), M1 = helixPt( u1 ), T1 = helixTan( u1 );
      const S0 = V( x0 - 15, leadEndY, 0 ), S1 = V( xe + 15, leadEndY, 0 );
      const l0 = Math.max( 12, M0.distanceTo( S0 ) * 0.45 ), l1 = Math.max( 12, M1.distanceTo( S1 ) * 0.45 );
      const leadL = new CubicBezierCurve3( S0, V( S0.x, S0.y - l0, 0 ), M0.clone().addScaledVector( T0, -l0 ), M0 );
      const leadR = new CubicBezierCurve3( M1, M1.clone().addScaledVector( T1, l1 ), V( S1.x, S1.y - l1, 0 ), S1 );
      const curve = new CurvePath(); curve.add( leadL ); curve.add( helix ); curve.add( leadR );
      wirePath = curve; wireLength = curve.getLength();
      const wire = mesh( new TubeGeometry( curve, Math.max( 200, n * 160 ), WIRE_R, 14, false ), mat.copper, coilParts );
      wire.name = 'wire';
      // Measured extent of the finished winding as the 「고정」 view draws it (oblique: x' = x + COIL_SHEAR * z). PhET's foreground node holds the
      // front strands and the right lead, so the extent is taken over the front half of the loops and the right lead; the lowest point is
      // that of every wire point.
      const fg = [ ...helix.getPoints( 600 ).filter( p => p.z >= 0 ), ...leadR.getPoints( 40 ) ].map( p => p.x + COIL_SHEAR * p.z );
      const low = Math.min( ...curve.getPoints( 800 ).map( p => p.y ) );
      coilBox = { left: Math.min( ...fg ) - WIRE_R, right: Math.max( ...fg ) + WIRE_R, bottom: low - WIRE_R };
      // acrylic rail under the rings (touching their lowest points), on two short legs to the bench
      const railX0 = x0 - 6, railX1 = xe + 6, railTop = -( R + WIRE_R + 0.3 ), railH = 6, legTop = railTop - railH, legH = legTop + ( FLOOR - 375 );
      mesh( new RoundedBoxGeometry( railX1 - railX0, railH, 18, 2, 1.5 ), mat.acrylic, coilParts, V( ( railX0 + railX1 ) / 2, railTop - railH / 2, 0 ), 'rail' );
      if ( legH > 1 ) { for ( const lx of [ railX0 + 6, railX1 - 6 ] ) { mesh( new RoundedBoxGeometry( 10, legH, 14, 2, 1.5 ), mat.acrylic, coilParts, V( lx, legTop - legH / 2, 0 ), 'railLeg' ); } }
      // distribute the electrons along the wire (about one per 36 px)
      const count = Math.min( 80, Math.max( 6, Math.floor( wireLength / 36 ) ) );
      electronS = Array.from( { length: count }, ( _, i ) => i / count );
      electrons.count = count;
    }

    // =====================================================================================================================
    // INDICATORS (lane F): bulb on a plate, or voltmeter with resistor, both held by a stand rod beside the coil
    // =====================================================================================================================
    const COIL_OFFSET_X = -6;                                   // PhET: indicators are centred 6 px left of the coil
    const bulb = new Group(); bulb.name = 'bulbGroup'; laneF.add( bulb );
    const bulbAnchor = [ 0, 10.5, 0 ];
    // plate, socket, screw collar
    mesh( new RoundedBoxGeometry( 150, 20, 44, 4, 3 ), mat.brushed, bulb, P( 0, -10 ), 'plate' );
    mesh( new CylinderGeometry( 17, 17, 14, 40 ), mat.dark, bulb, P( 0, -27 ), 'socket' );
    mesh( new CylinderGeometry( 14.5, 14.5, 8, 40 ), mat.chrome, bulb, P( 0, -38 ), 'collar' );
    const GLOBE_BASE = -42, GLOBE_H = 94.5;                    // layout offsets from the plate's bottom centre (y negative = up)
    const globeGeo = latheOf( [ [ 9, 0 ], [ 9.6, 6 ], [ 11, 13 ], [ 13.5, 20 ], [ 17, 27 ], [ 21.5, 35 ], [ 25, 43 ], [ 27, 52 ], [ 27.3, 60 ], [ 27, 67.5 ],
      ...[ 71, 74, 78, 82, 86, 89, 91.5, 93.3 ].map( h => [ Math.sqrt( 27 * 27 - ( h - 67.5 ) ** 2 ), h ] ), [ 0, GLOBE_H ] ], 44 );
    const globe = mesh( globeGeo, mat.glass, bulb, P( 0, GLOBE_BASE ), 'globe' ); globe.castShadow = false; globe.renderOrder = 3;
    const globeCentreY = GLOBE_BASE - ( GLOBE_H - BULB.radius );                       // layout y of the glass centre (rays start here)
    {
      const fil = [];
      for ( let i = 0; i <= 160; i++ ) { const t = i / 160, a = t * 10 * Math.PI * 2; fil.push( P( 3.5 * Math.cos( a ), GLOBE_BASE - 22 - 30 * t, 3.5 * Math.sin( a ) ) ); }
      mesh( new TubeGeometry( new CatmullRomCurve3( fil ), 320, 0.9, 6 ), mat.tungsten, bulb, undefined, 'filament' );
      mesh( new CylinderGeometry( 1.1, 1.1, 24, 8 ), mat.chrome, bulb, P( 0, GLOBE_BASE - 12 ), 'stem' );               // stem
      mesh( new CylinderGeometry( 0.7, 0.7, 20, 8 ), mat.chrome, bulb, P( -2.5, GLOBE_BASE - 52 ), 'support' ).rotation.z = 0.12;
    }
    // glow: sprite the size of PhET's glow image (68 x 101.5), rays as thin fading blades, a light
    const haloTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const c0 = col.light.clone().lerp( col.surface, 0.8 ), c1 = col.light;
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c0, 0.9 ) ); gr.addColorStop( 0.2, withAlpha( c1, 0.5 ) ); gr.addColorStop( 0.55, withAlpha( c1, 0.14 ) ); gr.addColorStop( 1, withAlpha( c1, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const glow = new Group(); glow.position.copy( P( 0, globeCentreY, 0 ) ); bulb.add( glow );
    const halo = new Sprite( own( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) ) );
    halo.renderOrder = 20; halo.scale.set( 120, 150, 1 ); halo.userData.noPick = true; glow.add( halo );
    const bulbLight = new PointLight( col.light, 0, 900, 1.3 ); bulbLight.position.set( 0, 0, 40 ); glow.add( bulbLight );
    const rayTexture = canvasTexture( 128, 8, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, w, 0 );
      gr.addColorStop( 0, withAlpha( col.light, 0.95 ) ); gr.addColorStop( 0.5, withAlpha( col.light, 0.4 ) ); gr.addColorStop( 1, withAlpha( col.light, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const rayGeo = own( new PlaneGeometry( 1, 1 ) ); rayGeo.translate( 0.5, 0, 0 );  // from the origin along +x
    const rays = new InstancedMesh( rayGeo, own( new MeshBasicMaterial( { map: rayTexture, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, side: DoubleSide } ) ), BULB.maxRays );
    rays.frustumCulled = false; rays.renderOrder = 19; rays.count = 0; rays.userData.noPick = true; rays.instanceMatrix.setUsage( DynamicDrawUsage ); glow.add( rays );
    let glowOpacity = 1, rayExtent = 0;                       // glowOpacity keeps its last value while the glow is hidden (PhET does not touch the hidden node)
    kit.register( 'bulbAssembly', bulb, { anchor: bulbAnchor } );
    kit.register( 'bulbGlow', glow, { anchor: [ 0, 0, 0 ], value: () => glowOpacity } );
    kit.register( 'bulbGlowOn', glow, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'bulbRays', rays, { anchor: [ 0, 0, 0 ], value: () => 2 * rayExtent * viewScale() } );

    // ---- voltmeter ----------------------------------------------------------------------------------------------------
    const meter = new Group(); meter.name = 'voltmeterGroup'; laneF.add( meter );          // origin: top-left corner of the PhET voltmeter node, stage y up
    // The instrument (case, dial, needle, probes, clamp arm) is a measuring tool: 「돌려 보기」 hides it (owner rule, with the 2D voltmeter in
    // truth.json orbitHide). The load it measures (lugs, wire, resistor) stays, so the coil's leads still end on something in every view.
    const instrument = new Group(); instrument.name = 'voltmeterInstrument'; meter.add( instrument );
    const MW = 172, MH = 112, MD = 36, NEEDLE_LEN = 61.6, PIVOT = { x: 86, y: 79.8 };
    mesh( new RoundedBoxGeometry( MW, MH, MD, 5, 8 ), mat.body, instrument, P( 86, 56, 0 ), 'meterBody' );
    const dial = canvasTexture( 608, 308, ( g, w, h ) => {                                 // 152 x 77 px display, 4 texels per px
      const k = 4, px = ( PIVOT.x - 10 ) * k, py = ( PIVOT.y - 10 ) * k, rad = NEEDLE_LEN * k;
      g.fillStyle = hex( col.cream ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hex( col.text ); g.lineCap = 'round';
      for ( let d = -90; d <= 90; d += 7.5 ) {
        const a = d * Math.PI / 180, major = d % 45 === 0, mid = d % 15 === 0, r0 = rad - ( major ? 12 : mid ? 8 : 5 ) * k;
        g.lineWidth = ( major ? 2.4 : 1.3 ) * k / 2;
        g.beginPath(); g.moveTo( px + Math.sin( a ) * r0, py - Math.cos( a ) * r0 ); g.lineTo( px + Math.sin( a ) * rad, py - Math.cos( a ) * rad ); g.stroke();
      }
      g.lineWidth = 1.6 * k / 2; g.beginPath(); g.arc( px, py, rad, Math.PI, 0 ); g.stroke();
      g.beginPath(); g.moveTo( px, py ); g.lineTo( px, py - rad ); g.stroke();
      g.fillStyle = hex( col.text ); g.font = `700 ${16 * k}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText( '+', px + 27 * k, py - 28 * k ); g.fillText( '−', px - 27 * k, py - 28 * k );
    } );
    const face = new Mesh( own( new PlaneGeometry( 152, 77 ) ), own( new MeshBasicMaterial( { map: dial, toneMapped: false } ) ) );
    face.position.copy( P( 86, 10 + 38.5, MD / 2 + 0.2 ) ); face.userData.noPick = true; instrument.add( face );
    const PANE_Z = MD / 2 + 8, NEEDLE_Z = MD / 2 + 6.1;
    const pane = mesh( new PlaneGeometry( 152, 77 ), mat.glass, instrument, P( 86, 48.5, PANE_Z ), 'pane' ); pane.castShadow = false; pane.renderOrder = 3;
    for ( const [ x, y, w, h ] of [ [ 86, 9, 156, 2 ], [ 86, 88, 156, 2 ], [ 9, 48.5, 2, 77 ], [ 163, 48.5, 2, 77 ] ] ) { // bezel between the dial plate and the glass
      mesh( new BoxGeometry( w, h, PANE_Z - MD / 2 ), mat.brushed, instrument, P( x, y, ( PANE_Z + MD / 2 ) / 2 ), 'bezel' );
    }
    { // label under the display (the 2D voltmeter says 「전압」)
      const t = canvasTexture( 128, 40, ( g, w, h ) => { g.fillStyle = hex( col.textOnDark ); g.font = `600 26px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( '전압', w / 2, h / 2 ); } );
      const lab = new Mesh( own( new PlaneGeometry( 32, 10 ) ), own( new MeshBasicMaterial( { map: t, transparent: true, toneMapped: false } ) ) );
      lab.position.copy( P( 86, 99, MD / 2 + 0.2 ) ); lab.userData.noPick = true; instrument.add( lab );
    }
    const needlePivot = new Group(); needlePivot.name = 'needle'; needlePivot.position.copy( P( PIVOT.x, PIVOT.y, NEEDLE_Z ) ); instrument.add( needlePivot );
    mesh( new CylinderGeometry( 4.6, 4.6, 3, 24 ), mat.chrome, instrument, P( PIVOT.x, PIVOT.y, MD / 2 + 1.7 ), 'pivotHub' ).rotation.x = Math.PI / 2;          // hub on the dial plate (z 18.4 .. 21.4)
    mesh( new CylinderGeometry( 1.5, 1.5, NEEDLE_Z - ( MD / 2 + 3.2 ) - 1.1, 14 ), mat.chrome, instrument, P( PIVOT.x, PIVOT.y, ( MD / 2 + 3.2 + NEEDLE_Z - 1.1 ) / 2 ), 'pivotSpacer' ).rotation.x = Math.PI / 2;
    {
      const needleMat = own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) );
      const body = mesh( new CylinderGeometry( 1.1, 1.1, NEEDLE_LEN - 12, 12 ), needleMat, needlePivot, V( 0, ( NEEDLE_LEN - 12 ) / 2, 0 ), 'needleShaft' );
      body.castShadow = false;
      const head = mesh( new CylinderGeometry( 0, 4.6, 12, 16 ), needleMat, needlePivot, V( 0, NEEDLE_LEN - 6, 0 ), 'needleHead' ); head.castShadow = false; head.scale.z = 0.3; // flat arrow head
    }
    // probes, wire with the resistor in series, connection lugs above the lead ends
    const meterWire = new Group(); meter.add( meterWire );  // rebuilt when the coil changes (x extent)
    const PROBE_X = [ 59.5, 113.5 ], WIRE_Y = 141.5, WIRE_R2 = 4;
    for ( const px of PROBE_X ) {
      const probeGeo = latheOf( [ [ 0.6, 0 ], [ 2.2, 10 ], [ 4.2, 16 ], [ 5, 20 ], [ 5, 25.5 ] ], 16 );
      const p = mesh( probeGeo, mat.chrome, instrument, P( px, WIRE_Y - WIRE_R2 - 0.3 ), 'probe' );  // tip at the wire's top, 25.5 px tall (base at the body bottom y = 112)
      p.castShadow = true;
    }
    cylX( 10, 24, mat.ceramic, meter, 86, -WIRE_Y, 0, 'resistor' );
    { // colour bands of the resistor
      for ( const [ dx, c ] of [ [ -7.5, col.copper ], [ -3, col.rubber ], [ 1.5, col.energy ], [ 8, col.metal ] ] ) {
        const b = mesh( new CylinderGeometry( 10.12, 10.12, 3, 40, 1, true ), phys( c, { roughness: 0.4, clearcoat: 0.3 } ), meter, P( 86 + dx, WIRE_Y ), 'resistorBand' ); // paint ring (open shell) round the body b.rotation.z = Math.PI / 2;
      }
    }
    const meterLugs = new Group(); meter.add( meterLugs );
    let meterWireN = -1;
    function buildMeterWire( n ) {
      while ( meterWire.children.length ) { const c = meterWire.children.pop(); meterWire.remove( c ); if ( c.geometry ) { c.geometry.dispose(); } }
      while ( meterLugs.children.length ) { const c = meterLugs.children.pop(); meterLugs.remove( c ); if ( c.geometry ) { c.geometry.dispose(); } }
      // lead-end x in voltmeter coordinates (coil-relative x + 92)
      const xl = -12 * n - 15 + 92 + 0, xr = 12 * n + 3 + 92;
      const lugW = 18;
      const lug = x => mesh( new RoundedBoxGeometry( lugW, 8, 18, 2, 1.5 ), mat.brushed, meterLugs, P( x, WIRE_Y ), 'lug' );
      lug( xl ); lug( xr );
      // wire runs from each lug to the resistor body (x 74 .. 98)
      const seg = ( a, b ) => { if ( b - a > 0.5 ) { cylX( WIRE_R2, b - a, mat.chrome, meterWire, ( a + b ) / 2, -WIRE_Y, 0, 'wireSeg' ); } };
      seg( xl + lugW / 2, 74 ); seg( 98, xr - lugW / 2 );
      meterWireN = n;
    }
    kit.register( 'voltmeter', meter, { anchor: [ 86, -56, 0 ] } );                // position row: the whole indicator (instrument and load) follows the coil
    kit.register( 'voltmeterShown', instrument, { anchor: [ 86, -56, 0 ] } );       // V13 visible row (「고정」): the instrument shows exactly when the 2D voltmeter does
    kit.register( 'needle', needlePivot, { anchor: [ 0, NEEDLE_LEN / 2, -NEEDLE_Z ] } ); // the point of the needle's axis that lies on the z = 0 plane (V13 compares screen positions)

    // ---- stand rod beside the coil; each indicator carries its own clamp arm (so the arm moves with it) --------------------------------
    const ROD_X = 610, ROD_TOP = 40, CLAMP_R = 6.4;
    const standGroup = new Group(); standGroup.name = 'indicatorStand'; laneF.add( standGroup );
    mesh( new CylinderGeometry( 4, 4, FLOOR - 5 - ROD_TOP, 24 ), mat.chrome, standGroup, P( ROD_X, ( FLOOR - 5 + ROD_TOP ) / 2 ), 'standRod' );
    standFoot( standGroup, ROD_X, 0, 26 );
    const makeArm = parent => {
      const g = new Group(); parent.add( g );
      const bar = new Mesh( own( new CylinderGeometry( 3, 3, 1, 16 ) ), mat.chrome ); bar.name = 'armBar'; bar.rotation.z = Math.PI / 2; bar.castShadow = true; g.add( bar );
      const ring = new Mesh( own( new TorusGeometry( CLAMP_R, 2.4, 12, 32 ) ), mat.brushed ); ring.name = 'clampRing'; ring.rotation.x = Math.PI / 2; ring.castShadow = true; g.add( ring );
      return { g, bar, ring };
    };
    const bulbArm = makeArm( bulb ), meterArm = makeArm( instrument );
    /** Places an arm in its group's frame: from local x = `x0` (the indicator's right edge) to the clamp ring round the rod, at local layout y `ly`. */
    const placeArm = ( a, groupX, x0, ly ) => {
      const rodLocal = ROD_X - groupX, end = rodLocal - CLAMP_R - 2.4 - 0.2;
      a.g.position.set( 0, -ly, 0 );
      a.bar.scale.y = Math.max( 0.001, end - x0 ); a.bar.position.x = ( x0 + end ) / 2;
      a.ring.position.x = rodLocal;
    };

    const coilEdge = [ [ 0, 0, 0 ], [ 0, 0, 0 ], [ 0, 0, 0 ] ];
    kit.register( 'coilBottom', coilGroup, { anchor: coilEdge[ 0 ] } );
    kit.register( 'coilLeft', coilGroup, { anchor: coilEdge[ 1 ] } );
    kit.register( 'coilRight', coilGroup, { anchor: coilEdge[ 2 ] } );
    let drift = 0;
    kit.register( 'electrons', electrons, { anchor: [ 0, 0, 0 ], value: () => drift } );

    // ---- B-field needles ---------------------------------------------------------------------------------------------------
    // PhET draws its grid of field needles (FieldNode, a Sprites node) UNDER the turbine, the coil and the faucet; a flat 2D grid
    // would lie on top of the whole 3D picture and pierce the bar magnet. So in 「고정」 the 2D grid is hidden (truth.json hide row)
    // and drawn here instead, in a lane behind every part: each needle is PhET's own sprite image (its colours) placed with PhET's
    // own per-needle matrix and alpha (read-only view values, truth.json viewPaths `needles`), so the needles are exactly PhET's and
    // the magnet, wheel, coil and faucet cover them as in 2D. 「돌려 보기」 hides the grid as before (orbitHide: a flat grid).
    const needleGeo = own( new PlaneGeometry( 1, 1 ) );
    const needleMat = own( new MeshBasicMaterial( { transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide } ) );
    needleMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace( '#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;' );
      sh.fragmentShader = sh.fragmentShader.replace( '#include <common>', '#include <common>\nvarying float vAlpha;' ).replace( '#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vAlpha;' );
    };
    let needles = null, alphaAttr = null, needleCap = 0, needleImage = null, needleOff = { x: 0, y: 0 }, needleTex = null, needleKey = '', needleStamp = 0, needleAge = 0, needleShown = 0;
    const needlePts = [];      // one point per drawn needle, at PhET's instance origin (needleGroup coordinates): V13 list row `fieldNeedleSet`
    const needleGroup = new Group(); needleGroup.name = 'fieldNeedles'; laneN.add( needleGroup );
    const fieldNode = kit.node( 'fieldGrid' );
    const nM = new Matrix4(), relM = new Matrix4();
    // the sprite image (PhET's CompassNeedleNode at 8x, with its offset) through the kit's read-only view asset accessor
    // (kit.image on the viewPaths `needleSprite`, the field node's Sprite list: its first Sprite's imageProperty.value as { image, width,
    // height, offset }): texture and a unit quad mapped to the image's pixel box
    const syncNeedleImage = () => {
      const si = kit.image( 'needleSprite' );
      if ( !si || si.image === needleImage ) { return; }
      needleImage = si.image; needleOff = { x: si.offset.x, y: si.offset.y };
      if ( needleTex ) { needleTex.dispose(); }
      needleTex = new CanvasTexture( si.image ); needleTex.colorSpace = SRGBColorSpace; needleTex.anisotropy = 4;
      needleMat.map = needleTex; needleMat.needsUpdate = true;
      const w = si.width, h = si.height;
      // image pixels, y down, origin at the sprite's offset: x in [-ox, w - ox], y in [-oy, h - oy] (top row of the image at -oy)
      const g = new PlaneGeometry( w, h ); g.scale( 1, -1, 1 ); g.translate( w / 2 - needleOff.x, h / 2 - needleOff.y, 0 );
      needleGeo.copy( g ); g.dispose();
      if ( alphaAttr ) { needleGeo.setAttribute( 'aAlpha', alphaAttr ); } // copy() drops the per-needle alpha
    };
    const ensureNeedles = n => {
      if ( needles && n <= needleCap ) { return; }
      if ( needles ) { needleGroup.remove( needles ); needles.dispose(); }
      needleCap = Math.max( 600, Math.ceil( n * 1.25 ) );
      needles = new InstancedMesh( needleGeo, needleMat, needleCap );
      needles.geometry = needleGeo;
      needles.instanceMatrix.setUsage( DynamicDrawUsage );
      alphaAttr = new InstancedBufferAttribute( new Float32Array( needleCap ), 1 ); alphaAttr.setUsage( DynamicDrawUsage );
      needleGeo.setAttribute( 'aAlpha', alphaAttr );
      needles.frustumCulled = false; needles.renderOrder = -6; needles.castShadow = false; needles.receiveShadow = false; needles.userData.noPick = true;
      needles.count = 0; needleGroup.add( needles );
    };
    // PhET matrix (dot Matrix3 entries, column-major) of each needle in the field node's frame -> the view's frame -> the stage (y up)
    const syncNeedles = list => {
      ensureNeedles( list.length );
      const vg = view.getLocalToGlobalMatrix().entries, fg = fieldNode.getLocalToGlobalMatrix().entries;
      const toM4 = ( e, m ) => m.set( e[ 0 ], e[ 3 ], 0, e[ 6 ], e[ 1 ], e[ 4 ], 0, e[ 7 ], 0, 0, 1, 0, 0, 0, 0, 1 );
      relM.copy( toM4( vg, new Matrix4() ) ).invert().multiply( toM4( fg, nM ) ).premultiply( nM.makeScale( 1, -1, 1 ) ); // stage y is up (P())
      const alpha = alphaAttr;
      let n = 0;
      needlePts.length = 0;
      for ( const r of list ) {
        const e = r && r.matrix && r.matrix.entries;
        if ( !e || e.length < 9 ) { continue; }
        toM4( e, nM ).premultiply( relM );
        needles.setMatrixAt( n, nM ); alpha.array[ n ] = typeof r.alpha === 'number' ? r.alpha : 1; n++;
        needlePts.push( { x: nM.elements[ 12 ], y: nM.elements[ 13 ], z: 0 } ); // the instance origin: PhET's matrix translation, in the group's frame
      }
      needles.count = n; needleShown = n;
      needles.instanceMatrix.needsUpdate = true; alpha.needsUpdate = true;
    };
    kit.register( 'fieldNeedles', needleGroup, { anchor: [ 0, 0, 0 ], value: () => needleShown } );
    // V13 list row: every drawn needle's origin against PhET's own sprite instances (viewPaths `needles`, matrix translation in the field
    // node's frame). Same group, second registration (rule 14: a value row and a points row may share one object)
    kit.register( 'fieldNeedleSet', needleGroup, { anchor: [ 0, 0, 0 ], points: () => needlePts } );

    // ---- per-frame work -------------------------------------------------------------------------------------------------
    applyStages();
    // ---- render on demand ----------------------------------------------------------------------------------------------------------
    // The picture only changes when the model, the camera, the view size or a followed node changes (or charges are drifting), so the
    // scene skips the draw of a frame that would be pixel-identical (software GL spends tens of ms on it, and a page that never
    // idles starves everything else in the browser). Draws into render targets (the kit's picking passes) are never skipped, and a
    // safety draw happens every 60 frames. `sceneKey` is set by update(); the rest of the key is read at draw time.
    // Still needed after the kit fix round (6bbcd22): the kit draws every animation frame and has no idle skip of its own, and this
    // scene's frame (VSM shadows, physical materials, environment map) is the heaviest of the batch. Without the gate the page never
    // idles under software GL (V16 frame time and every other check slow down). The camera is the one the kit passes to render().
    let sceneKey = '', lastDrawKey = '', idleFrames = 0, lastUpdateAt = 0;
    const followRoots = [ shooterRoot, ...lanes.map( l => l.root ) ];
    let renderOrig = null;
    if ( kitWorld ) {
      const rd = kitWorld.renderer;
      renderOrig = rd.render;
      rd.render = function ( scn, cam ) {
        if ( rd.getRenderTarget() === null ) {
          const v = kit.view, c = cam;
          const key = [ sceneKey, v.W, v.H, v.projection, rd.getPixelRatio(), c.position.x.toFixed( 3 ), c.position.y.toFixed( 3 ), c.position.z.toFixed( 3 ), c.zoom, c.fov, c.left, c.right,
            c.quaternion.x.toFixed( 5 ), c.quaternion.y.toFixed( 5 ), c.quaternion.z.toFixed( 5 ), ...lanes.map( l => `${l.lane.position.z.toFixed( 3 )},${l.lane.scale.x.toFixed( 5 )}` ), ...followRoots.map( r => r.matrix.elements.map( e => e.toFixed( 3 ) ).join( ',' ) ) ].join( '|' );
          if ( key === lastDrawKey && ++idleFrames < 60 ) { return; }
          lastDrawKey = key; idleFrames = 0;
        }
        return renderOrig.call( rd, scn, cam );
      };
    }
    let comp = 1, shadowSig = '', shadowAge = 0;
    let last = performance.now();
    const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpP = new Vector3(), tmpS = new Vector3(), up = new Vector3( 0, 0, 1 );
    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        // depth compensation and oblique coil view ease out while the camera orbits
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - comp ) > 1e-3 ) { comp += ( want - comp ) * Math.min( 1, dt * 9 ); } else { comp = want; }
        if ( Math.abs( want - shearK ) > 1e-3 ) { shearK += ( want - shearK ) * Math.min( 1, dt * 9 ); applyStages(); } else if ( shearK !== want ) { shearK = want; applyStages(); }
        applyLanes( comp );
        const s = viewScale();

        // ---- model readout ----
        const rot = k.read( 'rotation' ) || 0, mp = k.read( 'magnetPos' ), flow = k.read( 'flow' ) || 0, rpm = k.read( 'rpm' ) || 0;
        const n = Math.round( k.read( 'loops' ) || 1 ), R = k.read( 'loopRadius' ), cpos = k.read( 'coilPos' );
        const mode = k.read( 'indicator' ) === 'voltmeter' ? 'voltmeter' : 'bulb';
        const brightness = k.read( 'brightness' ) || 0, needleAngle = k.read( 'needleAngle' ) || 0;
        const nc = k.read( 'normalizedCurrent' ) || 0, playing = !!k.read( 'isPlaying' ), currentOn = !!k.read( 'currentVisible' );

        // shooter rod: where the valve block ends along the sliding rod (the shooter node's own x tells where the rod is)
        {
          const xh = MathUtils.clamp( ( BLOCK.x1 - VX ) / 0.7 - kit.node( 'shooter' ).translation.x, 0.01, 108.99 );
          shooterRods.rodIn.scale.y = xh; shooterRods.rodIn.position.x = xh / 2;
          shooterRods.rodOut.scale.y = 109 - xh; shooterRods.rodOut.position.x = ( xh + 109 ) / 2;
        }

        // wheel and magnet: the group sits at the model position and turns with the model's rotation (clockwise positive in screen terms)
        turbine.position.set( mp.x, -mp.y, 0 );
        spin.rotation.z = -rot; gauge.rotation.z = rot;
        const rpmText = rpm.toFixed( 1 );
        if ( rpmText !== lastRpmText ) { lastRpmText = rpmText; gaugeDraw( rpm ); }
        // 「고정」 shows PhET's own RPM readout (truth.json keeps the 2D rpm node drawn: it lies above the 2D field needles, so its text is
        // never covered); 「돌려 보기」 hides that flat node (orbitHide) and the plate on the bar carries the same model value instead
        gauge.visible = k.mode !== 'fixed';

        // field needles (drawn in the fixed view while PhET's field is shown): re-read PhET's needle matrices when the magnet or the view
        // changed. PhET keeps (and updates) its sprite instances while the field is hidden too, so the instances are kept in step in every
        // view as well — at once while drawn, every 30 frames (and at the first read) otherwise — and the V13 list row `fieldNeedleSet`
        // compares the same places as PhET's own instances whatever the checkbox or the view says
        {
          const fieldOn = !!k.read( 'fieldVisible' );
          needleGroup.visible = k.mode === 'fixed' && fieldOn;
          syncNeedleImage();
          const key = [ rot.toFixed( 6 ), mp.x, mp.y, k.read( 'strength' ), k.read( 'fieldScale' ), kit.view.W, kit.view.H, needleOff.x ].join( '|' );
          if ( ( key !== needleKey && ( needleGroup.visible || !needleKey ) ) || ++needleAge > 30 ) {
            needleAge = 0;
            const list = k.read( 'needles', { fields: [ 'matrix', 'alpha' ] } );
            if ( Array.isArray( list ) && needleImage ) { if ( key !== needleKey ) { needleStamp++; } needleKey = key; syncNeedles( list ); }
          }
          if ( !needleGroup.visible ) { needleShown = 0; }
        }

        // water: the stream is as wide as PhET's WaterNode
        waterWidth = waterStreamWidth( flow );
        column.visible = waterWidth > 0;
        const len = WATER_BOTTOM - WATER_TOP;
        column.scale.set( waterWidth / 2, len, waterWidth / 2 );
        column.material.opacity = 0.42 + 0.2 * ( waterWidth / 60 );

        // coil
        if ( coilState.n !== n || Math.abs( coilState.r - R ) > 0.01 || coilState.mode !== mode ) { buildCoil( n, R, mode ); coilState = { n, r: R, mode }; }
        coilGroup.position.set( cpos.x, -cpos.y, 0 );
        coilEdge[ 0 ][ 0 ] = ( coilBox.left + coilBox.right ) / 2; coilEdge[ 0 ][ 1 ] = coilBox.bottom; coilEdge[ 0 ][ 2 ] = 0;   // lowest wire point
        coilEdge[ 1 ][ 0 ] = coilBox.left; coilEdge[ 1 ][ 1 ] = 20; coilEdge[ 1 ][ 2 ] = 0;                                   // PhET's foreground node is centred 20 px above the coil centre
        coilEdge[ 2 ][ 0 ] = coilBox.right; coilEdge[ 2 ][ 1 ] = 20; coilEdge[ 2 ][ 2 ] = 0;

        // indicators sit on the coil: bulb plate bottom at -(R + 30), voltmeter node top at -(R + 185.98), both centred 6 px left of the coil
        const bx = cpos.x + COIL_OFFSET_X, by = cpos.y - ( R + 30 );
        bulb.visible = mode === 'bulb'; bulb.position.set( bx, -by, 0 );
        meter.visible = mode === 'voltmeter'; instrument.visible = k.mode !== 'orbit'; meter.position.set( cpos.x + COIL_OFFSET_X - 86, -( cpos.y - ( R + 185.98 ) ), 0 );
        if ( meterWireN !== n ) { buildMeterWire( n ); }
        placeArm( bulbArm, bx, 75, -10 );
        placeArm( meterArm, meter.position.x, 172, 56 );

        // bulb: brightness is the model's lightBulb.brightness; rays and glow follow PhET's formulas (derive.mjs)
        const r = bulbRays( brightness );
        if ( r.onVisible ) { glowOpacity = r.onOpacity; }
        glow.visible = r.onVisible;
        rayExtent = r.halfWidth;
        const drive = Math.min( 1, brightness );
        mat.tungsten.emissiveIntensity = 0.1 + 3.4 * drive; mat.tungsten.color.copy( col.rubber ).lerp( col.light, drive * 0.6 );
        bulbLight.intensity = 5200 * drive;
        halo.material.opacity = r.onVisible ? r.onOpacity : 0;
        rays.count = r.rays;
        for ( let i = 0; i < r.rays; i++ ) {
          const a = r.angles[ i ], dx = Math.cos( a ), dy = -Math.sin( a );     // screen angle (y down) to stage direction
          tmpQ.setFromAxisAngle( up, Math.atan2( dy, dx ) );
          tmpP.set( dx * BULB.radius, dy * BULB.radius, 18 ); tmpS.set( Math.max( 0.001, r.length ), 2, 1 );
          tmpM.compose( tmpP, tmpQ, tmpS ); rays.setMatrixAt( i, tmpM );
        }
        rays.instanceMatrix.needsUpdate = true;

        // voltmeter needle: the model's needle angle (clockwise positive, clamped to +-90 degrees by the model)
        needlePivot.rotation.z = -needleAngle;

        // shadows: redraw the shadow map only when a shadow caster moved (software GL spends most of its time there)
        if ( kitWorld ) {
          const sig = [ rot.toFixed( 4 ), flow, n, R.toFixed( 2 ), mode, comp.toFixed( 3 ), shearK.toFixed( 3 ), kit.view.W, kit.view.H, kit.quality.shadows, kit.node( 'shooter' ).translation.x.toFixed( 2 ), mp.x, mp.y, cpos.x, cpos.y ].join( '|' );
          if ( sig !== shadowSig || ++shadowAge > 30 ) { shadowSig = sig; shadowAge = 0; kitWorld.renderer.shadowMap.needsUpdate = true; }
        }

        // render-on-demand key: everything the picture depends on that update() reads or computes (the camera and nodes are added at draw time)
        {
          const moving = currentOn && playing && drift !== 0;
          const gap = now - lastUpdateAt > 250;                              // the scene was not drawn for a while (2D view, hidden tab): draw again
          lastUpdateAt = now;
          sceneKey = [ k.mode, rot.toFixed( 5 ), mp.x, mp.y, flow, rpmText, n, R.toFixed( 3 ), cpos.x, cpos.y, mode, brightness.toFixed( 5 ), needleAngle.toFixed( 5 ), nc.toFixed( 5 ), currentOn, comp.toFixed( 3 ), shearK.toFixed( 3 ),
            kit.quality.level, kit.quality.shadows, kit.quality.pixelRatio, needleGroup.visible, needleStamp, gap ? now : '', moving ? now : '' ].join( '|' );
        }

        // electrons ride the winding: speed and direction from the model current (derive.mjs), frozen with the clock
        drift = electronDrift( nc, k.read( 'currentFlow' ) );
        electrons.visible = currentOn;
        if ( wirePath && currentOn ) {
          if ( playing ) { const segLen = Math.PI * R / 2; for ( let i = 0; i < electronS.length; i++ ) { electronS[ i ] = ( ( electronS[ i ] + drift * segLen * dt / wireLength ) % 1 + 1 ) % 1; } }
          for ( let i = 0; i < electronS.length; i++ ) {
            const p = wirePath.getPointAt( electronS[ i ] ), rad = Math.hypot( p.y, p.z ) || 1;
            const off = WIRE_R + 4.7;
            kit.setInstance( electrons, i, p.x, p.y + p.y / rad * off, p.z + p.z / rad * off, 1 );
          }
        }
      },
      dispose() {
        if ( kitWorld && renderOrig ) { kitWorld.renderer.render = renderOrig; }
        if ( kitWorld ) {
          kitWorld.renderer.shadowMap.autoUpdate = true; kitWorld.renderer.shadowMap.type = PCFShadowMap; kitWorld.scene.environment = null;
          for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
          if ( keyShadow ) { Object.assign( kit.lights.key.shadow, keyShadow ); }
        }
        if ( envTarget ) { envTarget.dispose(); }
        if ( needles ) { needles.dispose(); }
        if ( needleTex ) { needleTex.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
