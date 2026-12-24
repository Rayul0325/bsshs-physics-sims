// 시스템 (systems) screen: the energy sources (bicycle rider, faucet, sun, tea kettle on a burner), converters (generator,
// solar panel) and users (water heater, incandescent and fluorescent bulbs, fan) as solid objects. Each one is built in the
// frame of its PhET node (MoveFadeModelElementNode: the carousel slides it in and out), so it is exactly where the model puts
// it; it shows while that node is not faded out. Every moving part reads the model: crank and rear-wheel angles (rider pose),
// generator wheel angle and coupling mode, belt, water drops, cloud strength, heat levels, bulb light output, fan blade angle,
// fluid level. Energy chunks are the model's list drawn as PhET's own 「E」 tiles. Read-only: the scene never writes the model.
import {
  Group, Mesh, Vector3, Color, BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, CapsuleGeometry, TubeGeometry, CatmullRomCurve3,
  InstancedMesh, Matrix4, Quaternion, Euler, DynamicDrawUsage, Sprite, SpriteMaterial, PointLight, MeshBasicMaterial, MeshStandardMaterial,
  SRGBColorSpace, PlaneGeometry, Shape, ExtrudeGeometry, DoubleSide, AdditiveBlending
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { L, canvasTexture, imageColour, imageOf, withAlpha, hex } from './studio.mjs';
import { makeChunkTokens, makeBucket, makeFlame, makeIce, makeBeaker, lathe } from './parts.mjs';
import { EFAC, chunkLayout, legPose } from './derive.mjs';
import { hiddenChunkIds } from './visibility.mjs';

const SH0 = { x: 0, y: 0 };
const SH_BLOCK = { x: EFAC.zToX, y: EFAC.zToY };

export function buildSystems( kit, st ) {
  const { mesh, mat, own, phys, col, roundedTube } = st;
  const lay = st.frame( 'view', SH0 ); st.setLayoutRoot( lay.root );
  const S = lay.stage;
  const view = kit.node( 'view' );
  const V2 = view.translation.constructor;
  const layoutOf = ( nodeId, x = 0, y = 0 ) => view.globalToLocalPoint( kit.node( nodeId ).localToGlobalPoint( new V2( x, y ) ) );
  const s = EFAC.systemsScale;
  const bikerAt = layoutOf( 'biker' ), bikerPos = kit.read( 'bikerPos' ) || { x: -0.15, y: 0 };
  const origin = { x: bikerAt.x - s * bikerPos.x, y: bikerAt.y + s * bikerPos.y };
  const shown = []; // [ root, nodeId ] pairs: a root shows while its node is not faded out
  const element = ( nodeId, sh = SH0 ) => { const f = st.frame( nodeId, sh ); shown.push( [ f.root, nodeId ] ); return f; };
  const fluid = ( c, a ) => phys( c, { roughness: 0.15, transparent: true, opacity: a, clearcoat: 0.6, depthWrite: false } );
  const paint = c => phys( c, { roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.7 } );
  const fromImg = ( nodeId, u0, v0, u1, v1, fallback ) => { const img = imageOf( kit.node( nodeId ) ); return ( img && imageColour( img, u0, v0, u1, v1 ) ) || fallback.clone(); };
  const cylBetween = ( a, b, r, m, parent, seg = 14 ) => {
    const d = b.clone().sub( a ), o = mesh( new CylinderGeometry( r, r, d.length(), seg ), m, parent );
    o.position.copy( a ).add( b ).multiplyScalar( 0.5 ); o.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), d.normalize() ); return o;
  };
  const updaters = [];

  // ================================================================================================================
  // bicycle rider: bicycle (frame, wheels, crank) and a plain jointed figure whose legs follow the model's crank angle
  // ================================================================================================================
  const bk = element( 'biker' );
  const B = bk.stage;
  const REAR = L( 77, 22 ), FRONT = L( -75, 22 ), CRANK = L( 12.8, 13.2 ); // Biker.CENTER_OF_BACK_WHEEL_OFFSET, CENTER_OF_GEAR_OFFSET (x 2200 px/m)
  const WHEEL_R = 0.021 * s; // Biker.REAR_WHEEL_RADIUS
  const frameMat = paint( col.negative ); // painted steel frame (PhET's bicycle is blue)
  const mannequin = phys( col.insulator.clone().lerp( col.surface, 0.25 ), { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 0.5 } );
  const jointMat = phys( col.insulator.clone().multiplyScalar( 0.8 ), { roughness: 0.35, clearcoat: 0.8 } );
  const makeWheel = ( at, name ) => {
    const g = new Group(); g.name = name; g.position.copy( at ); B.add( g );
    mesh( new TorusGeometry( WHEEL_R - 3, 3.4, 12, 64 ), mat.rubber, g );
    mesh( new TorusGeometry( WHEEL_R - 7, 1.6, 8, 64 ), mat.chrome, g );
    mesh( new CylinderGeometry( 4.5, 4.5, 12, 18 ), mat.chrome, g ).rotation.x = Math.PI / 2;
    const spokes = [];
    for ( let i = 0; i < 16; i++ ) { const a = i / 16 * Math.PI * 2, z = i % 2 ? 4 : -4; spokes.push( new CylinderGeometry( 0.55, 0.55, WHEEL_R - 9, 4 ).translate( 0, ( WHEEL_R - 9 ) / 2, 0 ).rotateZ( a ).translate( 0, 0, z * 0.6 ) ); }
    mesh( mergeGeometries( spokes ), mat.chrome, g ).castShadow = false;
    return g;
  };
  const rearWheel = makeWheel( REAR, 'rearWheel' ), frontWheel = makeWheel( FRONT, 'frontWheel' );
  const SEAT = L( 42, -62 ), HEAD_T = L( -56, -58 ), HEAD_B = L( -61, -36 );
  for ( const [ a, b, r ] of [ [ CRANK, SEAT, 3.4 ], [ SEAT, HEAD_T, 3.2 ], [ CRANK, HEAD_B, 3.8 ], [ HEAD_T, HEAD_B, 4.2 ] ] ) { cylBetween( a, b, r, frameMat, B ); }
  for ( const z of [ -6, 6 ] ) { // chain stays and seat stays on both sides of the rear wheel
    cylBetween( CRANK.clone().setZ( z * 0.5 ), REAR.clone().setZ( z ), 2.2, frameMat, B );
    cylBetween( SEAT.clone().setZ( z * 0.3 ), REAR.clone().setZ( z ), 2, frameMat, B );
    cylBetween( HEAD_B.clone().setZ( z * 0.3 ), FRONT.clone().setZ( z ), 2.2, mat.chrome, B );
  }
  const STEM = L( -62, -86 );
  cylBetween( HEAD_T, STEM, 2.6, mat.chrome, B );
  const GRIP = L( -72, -96 );
  cylBetween( STEM.clone().setZ( -20 ), STEM.clone().setZ( 20 ), 2.4, mat.chrome, B );
  for ( const z of [ -20, 20 ] ) { cylBetween( STEM.clone().setZ( z ), GRIP.clone().setZ( z ), 2.4, mat.chrome, B ); mesh( new CapsuleGeometry( 3.2, 10, 4, 10 ), mat.rubber, B, GRIP.clone().setZ( z ) ).rotation.x = Math.PI / 2; }
  const POST = L( 45, -74 );
  cylBetween( SEAT, POST, 2.2, mat.chrome, B );
  mesh( new RoundedBoxGeometry( 30, 6, 13, 2, 2.5 ), mat.dark, B, L( 46, -77 ) );
  // crank: chainring, arms and pedals (turned by the model's crank angle)
  const crank = new Group(); crank.name = 'crank'; crank.position.copy( CRANK ); B.add( crank );
  mesh( new CylinderGeometry( 11, 11, 2.4, 32 ), mat.chrome, crank, new Vector3( 0, 0, 5 ) ).rotation.x = Math.PI / 2;
  const CRANK_L = 17;
  const pedals = [];
  for ( const side of [ 1, -1 ] ) {
    const arm = mesh( new BoxGeometry( CRANK_L, 3.4, 2.2 ), mat.chrome, crank, new Vector3( side * CRANK_L / 2, 0, side * 8 ) );
    arm.userData.side = side;
    const pedal = mesh( new BoxGeometry( 10, 3, 9 ), mat.dark, crank, new Vector3( side * CRANK_L, 0, side * 14 ) );
    pedals.push( pedal );
  }
  mesh( new CylinderGeometry( 3, 3, 26, 12 ), mat.chrome, crank ).rotation.x = Math.PI / 2;
  // the figure: pelvis on the saddle, torso, head, arms to the grips, legs to the pedals (legPose, derive.mjs)
  const fig = new Group(); fig.name = 'rider'; B.add( fig );
  const HIP = L( 40, -86 ), SHOULDER = L( 6, -150 ), HEAD = L( -2, -190 );
  const capsule = ( a, b, r, parent, m = mannequin ) => { const d = b.clone().sub( a ), len = Math.max( 0.1, d.length() - 2 * r ); const o = mesh( new CapsuleGeometry( r, len, 6, 14 ), m, parent ); o.position.copy( a ).add( b ).multiplyScalar( 0.5 ); o.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), d.normalize() ); return o; };
  const joint = ( at, r, parent ) => mesh( new SphereGeometry( r, 16, 12 ), jointMat, parent, at );
  capsule( HIP.clone(), SHOULDER.clone(), 15, fig );
  mesh( new SphereGeometry( 16, 20, 16 ), mannequin, fig, HIP.clone().add( new Vector3( 2, 2, 0 ) ) ).scale.set( 1.2, 0.9, 1.25 );
  capsule( SHOULDER.clone().add( new Vector3( 0, 6, 0 ) ), HEAD.clone().add( new Vector3( 0, -14, 0 ) ), 5.5, fig );
  mesh( new SphereGeometry( 17, 24, 18 ), mannequin, fig, HEAD ).scale.set( 0.92, 1.08, 0.95 );
  for ( const z of [ -15, 15 ] ) { // arms
    const sh = SHOULDER.clone().setZ( z ), el = L( -32, -126, z * 1.15 ), gr = GRIP.clone().setZ( z * 1.2 );
    joint( sh, 7, fig ); capsule( sh, el, 5.2, fig ); joint( el, 5.6, fig ); capsule( el, gr, 4.6, fig ); mesh( new SphereGeometry( 5.5, 14, 10 ), jointMat, fig, gr );
  }
  const THIGH = 62, SHIN = 61;
  const legs = [ -1, 1 ].map( side => {
    const z = side * 11;
    const g = new Group(); fig.add( g );
    const thigh = mesh( new CapsuleGeometry( 7.5, THIGH - 15, 6, 14 ), mannequin, g ), shin = mesh( new CapsuleGeometry( 6, SHIN - 12, 6, 14 ), mannequin, g );
    const knee = mesh( new SphereGeometry( 7.2, 14, 10 ), jointMat, g ), foot = mesh( new RoundedBoxGeometry( 20, 7, 9, 2, 2.5 ), mannequin, g );
    const hipJ = mesh( new SphereGeometry( 8.5, 14, 10 ), jointMat, g );
    return { side, z, thigh, shin, knee, foot, hipJ };
  } );
  const place = ( o, a, b ) => { o.position.copy( a ).add( b ).multiplyScalar( 0.5 ); o.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() ); };
  const poseRider = angle => {
    crank.rotation.z = angle;
    for ( const p of pedals ) { p.rotation.z = -angle; } // pedals stay level
    for ( const leg of legs ) {
      const a = angle + ( leg.side > 0 ? 0 : Math.PI );
      const ped = { x: CRANK.x + CRANK_L * Math.cos( a ), y: CRANK.y + CRANK_L * Math.sin( a ) };
      const hip = { x: HIP.x, y: HIP.y };
      const r = legPose( hip, { x: ped.x + 2, y: ped.y + 5 }, THIGH, SHIN, -1 );
      const H = new Vector3( hip.x, hip.y, leg.z ), K = new Vector3( r.knee.x, r.knee.y, leg.z * 1.25 ), F = new Vector3( r.foot.x, r.foot.y, leg.side * 14 );
      place( leg.thigh, H, K ); place( leg.shin, K, F );
      leg.knee.position.copy( K ); leg.hipJ.position.copy( H ); leg.foot.position.copy( F ).add( new Vector3( -2, -3, 0 ) );
    }
  };
  poseRider( kit.read( 'crank' ) || 0 );
  updaters.push( k => { poseRider( k.read( 'crank' ) || 0 ); const w = k.read( 'rearWheel' ) || 0; rearWheel.rotation.z = w; frontWheel.rotation.z = w; } );
  kit.register( 'biker', bk.root, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // faucet: chrome pipe, elbow and spout in the frame of PhET's FaucetNode (its handle stays 2D); water from the model's drops
  // ================================================================================================================
  const fa = element( 'faucet' );
  const ff = st.frame( 'faucetNode', SH0 ); shown.push( [ ff.root, 'faucet' ] );
  const FN = ff.stage;
  {
    // FaucetNode local px (its pictures: pipe y -188..-104, spout and nozzle centred on x = 0, nozzle bottom at y = 0)
    const PR = 40, PY = 146, ER = 46;
    const pipe = mesh( new CylinderGeometry( PR, PR, 1420, 40 ), mat.chrome, FN, new Vector3( -ER - 710, PY, 0 ) ); pipe.rotation.z = Math.PI / 2;
    for ( const x of [ -380, -820 ] ) { mesh( new CylinderGeometry( PR + 6, PR + 6, 26, 40 ), mat.chrome, FN, new Vector3( x, PY, 0 ) ).rotation.z = Math.PI / 2; }
    mesh( new TorusGeometry( ER, PR, 24, 40, Math.PI / 2 ), mat.chrome, FN, new Vector3( -ER, PY - ER, 0 ) ); // quarter bend: +x end down, +y end to the pipe
    mesh( new CylinderGeometry( 36, 36, PY - ER - 62, 40 ), mat.chrome, FN, new Vector3( 0, ( PY - ER + 62 ) / 2, 0 ) );
    mesh( lathe( [ [ 0.1, 0 ], [ 48, 0 ], [ 56, 4 ], [ 57, 18 ], [ 44, 40 ], [ 36, 64 ], [ 0.1, 64 ] ], 40 ), mat.chrome, FN, new Vector3( 0, 0, 0 ) );
    mesh( new CylinderGeometry( 18, 18, 24, 30 ), mat.chrome, FN, new Vector3( -59, PY + PR + 8, 0 ) ); // valve stem up to PhET's handle
  }
  const DROP_MAX = 160;
  const dropMat = phys( col.water.clone().lerp( col.surface, 0.35 ), { roughness: 0.05, transparent: true, opacity: 0.72, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false } );
  const drops = new InstancedMesh( own( new SphereGeometry( 1, 12, 8 ) ), dropMat, DROP_MAX );
  drops.count = 0; drops.frustumCulled = false; drops.instanceMatrix.setUsage( DynamicDrawUsage ); drops.userData.noPick = true; drops.renderOrder = 5;
  const water = new Group(); water.name = 'water'; water.add( drops ); fa.stage.add( water );
  const waterOrigin = { x: 0.069 * s, y: -0.105 * s }; // FaucetAndWater.OFFSET_FROM_CENTER_TO_WATER_ORIGIN, element-local px (y down)
  {
    const M = new Matrix4(), q = new Quaternion(), p = new Vector3(), sc = new Vector3();
    updaters.push( k => {
      const list = k.read( 'waterDrops' );
      let n = 0;
      if ( Array.isArray( list ) ) {
        for ( const d of list ) {
          if ( n >= DROP_MAX || !d || !d.position || !d.size ) { continue; }
          p.set( waterOrigin.x + d.position.x * s, -( waterOrigin.y - d.position.y * s ), 0 );
          sc.set( d.size.width * s / 2, d.size.height * s / 2, d.size.width * s / 2 );
          M.compose( p, q, sc ); drops.setMatrixAt( n++, M );
        }
      }
      drops.count = n; drops.instanceMatrix.needsUpdate = true;
    } );
  }
  kit.register( 'faucet', fa.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'faucetBody', ff.root, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // sun and clouds
  // ================================================================================================================
  const su = element( 'sun' );
  const SUN = L( -110.5, -264.5 ), SUN_R = 0.02 * s;
  const sunMat = own( new MeshBasicMaterial( { color: col.light.clone().lerp( col.surface, 0.55 ), toneMapped: false } ) );
  const sunBall = mesh( new SphereGeometry( SUN_R, 40, 28 ), sunMat, su.stage, SUN ); sunBall.castShadow = false;
  {
    const halo = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, w * 0.12, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.light.clone().lerp( col.surface, 0.5 ), 0.85 ) ); gr.addColorStop( 0.45, withAlpha( col.light, 0.25 ) ); gr.addColorStop( 1, withAlpha( col.light, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    own( halo );
    const sp = new Sprite( own( new SpriteMaterial( { map: halo, transparent: true, depthWrite: false, toneMapped: false } ) ) );
    sp.scale.setScalar( SUN_R * 4.2 ); sp.position.copy( SUN ); sp.renderOrder = 3; sp.userData.noPick = true; su.stage.add( sp );
  }
  const clouds = [];
  for ( const id of [ 'cloud1', 'cloud2', 'cloud3' ] ) {
    const cf = st.frame( id, SH0 ); shown.push( [ cf.root, 'sun' ] );
    const cm = phys( col.surface, { roughness: 0.95, transparent: true, opacity: 1, envMapIntensity: 0.3, depthWrite: false } );
    const g = new Group(); cf.stage.add( g );
    for ( const [ x, y, r ] of [ [ 18, -26, 13 ], [ 32, -16, 17 ], [ 50, -18, 15 ], [ 62, -27, 11 ], [ 40, -29, 12 ], [ 26, -30, 10 ] ] ) { const o = mesh( new SphereGeometry( r, 18, 12 ), cm, g, new Vector3( x, y, 0 ) ); o.scale.z = 0.7; o.castShadow = false; o.userData.noPick = true; }
    clouds.push( { node: kit.node( id ), cm, root: cf.root } );
  }
  updaters.push( k => { clouds.forEach( ( c, i ) => { const o = k.read( `cloud${i + 1}` ) || 0; c.cm.opacity = o; c.root.visible = c.root.visible && o > 0.02; } ); } ); // the model's cloud strength (PhET's cloud opacity)
  kit.register( 'sun', su.root, { anchor: [ 0, 0, 0 ] } );
  clouds.forEach( ( c, i ) => { const b = c.node.localBounds; kit.register( `cloud${i + 1}`, c.root, { anchor: [ b.centerX, b.centerY, 0 ] } ); } );

  // ================================================================================================================
  // tea kettle on a burner (wire stand, steel pail, flame and ice following PhET's pictures)
  // ================================================================================================================
  const tk = element( 'kettle' );
  const KS = tk.stage;
  const kettleCol = fromImg( 'kettleImg', 0.35, 0.55, 0.6, 0.75, col.positive );
  const enamel = phys( kettleCol, { roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1 } );
  {
    // stand: legs and top frame of PhET's BurnerStandNode (legs at x -80 and 82, top at y 32.5, oblique depth like the intro stands)
    const stand = st.subStage( tk.root, SH_BLOCK );
    const yTop = 32.5, x0 = -80 + 6, x1 = 82 - 6, zr = 40, rod = 2.8, floorY = 178;
    for ( const x of [ x0, x1 ] ) {
      for ( const z of [ -zr, zr ] ) { mesh( new CylinderGeometry( rod, rod, floorY - yTop, 14 ), mat.darkSteel, stand, L( x, ( floorY + yTop ) / 2, z ) ); mesh( new CylinderGeometry( rod + 2, rod + 2.4, 3, 16 ), mat.rubber, stand, L( x, floorY - 1.5, z ) ); }
      const r = mesh( new CylinderGeometry( rod, rod, 2 * zr, 14 ), mat.darkSteel, stand, L( x, yTop + rod, 0 ) ); r.rotation.x = Math.PI / 2;
    }
    for ( const z of [ -zr, zr ] ) { const r = mesh( new CylinderGeometry( rod, rod, x1 - x0, 14 ), mat.darkSteel, stand, L( ( x0 + x1 ) / 2, yTop + rod, z ) ); r.rotation.z = Math.PI / 2; }
    // kettle: enamelled body, lid and knob, spout toward the generator (SPOUT_EXIT_ANGLE 0.876 rad), handle
    const body = mesh( lathe( [ [ 0.1, 0 ], [ 52, 0 ], [ 66, 8 ], [ 76, 30 ], [ 78, 52 ], [ 70, 76 ], [ 52, 92 ], [ 40, 96 ], [ 0.1, 96 ] ], 56 ), enamel, KS, L( -4, yTop ) );
    body.scale.z = 0.92;
    mesh( lathe( [ [ 0.1, 0 ], [ 42, 0 ], [ 40, 6 ], [ 30, 14 ], [ 10, 18 ], [ 0.1, 18 ] ], 40 ), enamel, KS, L( -4, yTop - 96 ) );
    mesh( new SphereGeometry( 7, 16, 12 ), enamel, KS, L( -4, yTop - 118 ) );
    const spoutPts = [ L( 58, -12 ), L( 80, -34 ), L( 98, -58 ), L( 116, -76 ) ];
    const spout = new Mesh( own( new TubeGeometry( new CatmullRomCurve3( spoutPts ), 24, 9, 16, false ) ), enamel ); st.shadowed( spout ); KS.add( spout );
    const tipRing = mesh( new TorusGeometry( 8.4, 1.6, 8, 20 ), enamel, KS, spoutPts[ 3 ] ); tipRing.quaternion.setFromUnitVectors( new Vector3( 0, 0, 1 ), spoutPts[ 3 ].clone().sub( spoutPts[ 2 ] ).normalize() );
    const handle = new Mesh( own( new TubeGeometry( new CatmullRomCurve3( [ L( -64, -50 ), L( -92, -62 ), L( -108, -40 ), L( -96, -8 ), L( -72, 4 ) ] ), 40, 6.5, 12, false ) ), enamel ); st.shadowed( handle ); KS.add( handle );
  }
  {
    const rimB = kit.node( 'kRim' ).localBounds, frontB = kit.node( 'kPailFront' ).localBounds;
    const rx = rimB.width / 2 - 1, ry = rimB.height / 2 - 1, kB = ry / rx, rBottom = rx * 0.8;
    const pf = st.frame( 'kBack', { x: 0, y: -kB } ); shown.push( [ pf.root, 'kettle' ] );
    makeBucket( st, pf.stage, { cx: ( rimB.minX + rimB.maxX ) / 2, rimY: ( rimB.minY + rimB.maxY ) / 2, rTop: rx, rBottom, bottomY: frontB.maxY - 1 - kB * rBottom } );
    const fN = kit.node( 'kFlame' ), iN = kit.node( 'kIce' );
    const ffr = st.frame( 'kFlame', { x: 0, y: -kB } ), fir = st.frame( 'kIce', { x: 0, y: -kB } );
    const flame = makeFlame( st, ffr.stage, fN.localBounds.width, fN.localBounds.height ), ice = makeIce( st, fir.stage, iN.localBounds.width, iN.localBounds.height );
    let t = 0;
    updaters.push( ( k, dt ) => { t += dt; const on = tk.root.visible; ffr.root.visible = on && fN.visible; fir.root.visible = on && iN.visible; flame.userData.flicker( t ); } );
    kit.register( 'kettleFlame', ffr.root, { anchor: [ fN.localBounds.centerX, fN.localBounds.centerY, 0 ] } );
    kit.register( 'kettleIce', fir.root, { anchor: [ iN.localBounds.centerX, iN.localBounds.centerY, 0 ] } );
    kit.register( 'kettlePail', pf.root, { anchor: [ 0, 0, 0 ] } );
    // gas hose from the left into the pail (PhET's hose picture)
    tk.stage.add( roundedTube( [ L( -470, 145 ), L( -60, 145 ), L( -40, 140, 0 ) ], 10, 5.5, mat.plastic ) );
  }
  kit.register( 'kettle', tk.root, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // generator: painted housing, wheel turned by the model, paddles when water or steam drives it, cable and plug
  // ================================================================================================================
  const ge = element( 'generator' );
  const G = ge.stage;
  const HOUSING_Z = -48, HD = 70;
  const housingMat = phys( fromImg( 'genHousing', 0.05, 0.4, 0.12, 0.6, col.metal ), { roughness: 0.45, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.3, envMapIntensity: 0.6 } );
  mesh( new RoundedBoxGeometry( 212, 330, HD, 5, 24 ), housingMat, G, L( -1, 0, HOUSING_Z ) );
  const windowMat = phys( fromImg( 'genHousing', 0.5, 0.82, 0.6, 0.88, col.insulator ), { roughness: 0.7, metalness: 0 } );
  mesh( new RoundedBoxGeometry( 156, 90, 6, 3, 4 ), windowMat, G, L( -2, 90, HOUSING_Z + HD / 2 - 2 ) );
  const WHEEL = L( -1, -65 ), GW_R = 84;
  const wheelCol = fromImg( 'genWheel', 0.02, 0.46, 0.08, 0.54, col.copper );
  const wood = phys( wheelCol, { roughness: 0.55, metalness: 0.1, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.5 } );
  const axle = mesh( new CylinderGeometry( 7, 7, -HOUSING_Z - HD / 2 + 8, 18 ), mat.chrome, G, new Vector3( WHEEL.x, WHEEL.y, ( HOUSING_Z + HD / 2 ) / 2 + 4 ) ); axle.rotation.x = Math.PI / 2;
  const wheel = new Group(); wheel.name = 'genWheel'; wheel.position.copy( WHEEL ); G.add( wheel );
  mesh( new TorusGeometry( GW_R - 7, 7, 14, 72 ), wood, wheel );
  mesh( new CylinderGeometry( 20, 20, 12, 32 ), wood, wheel ).rotation.x = Math.PI / 2;
  mesh( new CylinderGeometry( 12, 12, 14, 24 ), mat.chrome, wheel ).rotation.x = Math.PI / 2;
  for ( let i = 0; i < 8; i++ ) { const sp = mesh( new BoxGeometry( 7, GW_R - 26, 6 ), wood, wheel ); const a = i / 8 * Math.PI * 2; sp.position.set( Math.sin( a ) * ( GW_R / 2 + 3 ), Math.cos( a ) * ( GW_R / 2 + 3 ), 0 ); sp.rotation.z = -a; }
  const paddles = new Group(); paddles.name = 'paddles'; wheel.add( paddles );
  for ( let i = 0; i < 12; i++ ) { const a = i / 12 * Math.PI * 2; const pd = mesh( new BoxGeometry( 3.5, 58, 26 ), mat.steel, paddles ); pd.position.set( Math.sin( a ) * ( GW_R + 27 ), Math.cos( a ) * ( GW_R + 27 ), 0 ); pd.rotation.z = -a; }
  const plug = ( stage, cx, cy, z ) => { // the metal plug at the converter's output (PhET's connector picture: 46 x 72 px)
    const g = new Group(); stage.add( g );
    mesh( new RoundedBoxGeometry( 46, 60, 46, 4, 7 ), mat.steel, g, L( cx, cy, z ) );
    mesh( new CylinderGeometry( 20, 20, 8, 28 ), mat.chrome, g, L( cx + 25, cy, z ) ).rotation.z = Math.PI / 2;
    return g;
  };
  plug( G, 126, 90, -10 );
  G.add( roundedTube( [ L( 40, 70, HOUSING_Z + HD / 2 - 6 ), L( 40, 104, -10 ), L( 70, 112, -10 ), L( 104, 90, -10 ) ], 18, 8, mat.dark ) );
  updaters.push( k => { wheel.rotation.z = k.read( 'genAngle' ) || 0; paddles.visible = !k.read( 'directCoupling' ); /* GeneratorNode: the paddle wheel shows when the wheel is NOT belt-coupled to the rider */ } );
  kit.register( 'generator', ge.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'paddles', paddles, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // belt from the rider's rear wheel to the generator wheel (shown when the model says it is in place)
  // ================================================================================================================
  const beltGroup = new Group(); beltGroup.name = 'belt'; S.add( beltGroup );
  const beltMat = phys( col.rubber, { roughness: 0.7 } );
  let beltKey = '';
  const buildBelt = ( a, ra, b, rb ) => {
    for ( const c of [ ...beltGroup.children ] ) { beltGroup.remove( c ); c.geometry.dispose(); }
    // external tangent belt around two pulleys: the tangent points of the open belt
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot( dx, dy );
    if ( d <= Math.abs( ra - rb ) ) { return; }
    const base = Math.atan2( dy, dx ), phi = Math.acos( ( ra - rb ) / d );
    const pts = [];
    const arc = ( c, r, a0, a1, n ) => { for ( let i = 0; i <= n; i++ ) { const t = a0 + ( a1 - a0 ) * i / n; pts.push( new Vector3( c.x + r * Math.cos( t ), c.y + r * Math.sin( t ), 0 ) ); } };
    arc( a, ra, base + phi, base + 2 * Math.PI - phi, 48 );
    arc( b, rb, base - phi, base + phi, 40 );
    pts.push( pts[ 0 ].clone() );
    const geo = new TubeGeometry( new CatmullRomCurve3( pts, true ), 240, 2.4, 8, true );
    const m = new Mesh( geo, beltMat ); st.shadowed( m ); beltGroup.add( m );
  };
  updaters.push( k => {
    const on = !!k.read( 'beltOn' ); // BeltNode: visible exactly while the model's belt is (biker and generator selected, carousels at rest)
    beltGroup.visible = on;
    if ( !on ) { return; }
    // PhET's belt is one fixed shape between the two carousels' selected places (SystemsModel: wheel centres = selected element
    // position + Biker.CENTER_OF_BACK_WHEEL_OFFSET / Generator.WHEEL_CENTER_OFFSET), not between wherever the rider and the
    // generator happen to be: drawn from the live positions it would stretch after a sliding rider whenever the model shows it
    const bp = k.read( 'srcHome' ) || k.read( 'bikerPos' ), gp = k.read( 'convHome' ) || k.read( 'genPos' );
    if ( !bp || !gp ) { return; }
    const a = { x: origin.x + s * ( bp.x + 0.035 ), y: -( origin.y - s * ( bp.y - 0.01 ) ) }, b = { x: origin.x + s * gp.x - 1, y: -( origin.y - s * ( gp.y + 0.03 ) ) + 1 };
    const key = [ a.x, a.y, b.x, b.y ].map( v => v.toFixed( 1 ) ).join();
    if ( key !== beltKey ) { beltKey = key; buildBelt( a, WHEEL_R + 2.4, b, GW_R + 2.4 ); }
  } );
  kit.register( 'belt', beltGroup, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // solar panel: tilted panel of cells on a post, junction box, cable and plug
  // ================================================================================================================
  const so = element( 'solar' );
  {
    const P = so.stage;
    const cells = canvasTexture( 512, 320, ( g, w, h ) => {
      g.fillStyle = hex( col.rubber.clone().lerp( col.negative, 0.25 ) ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hex( col.metal ); g.lineWidth = 3;
      for ( let i = 1; i < 8; i++ ) { g.beginPath(); g.moveTo( i * w / 8, 0 ); g.lineTo( i * w / 8, h ); g.stroke(); }
      for ( let j = 1; j < 5; j++ ) { g.beginPath(); g.moveTo( 0, j * h / 5 ); g.lineTo( w, j * h / 5 ); g.stroke(); }
      g.lineWidth = 1; g.globalAlpha = 0.4;
      for ( let i = 0; i < 32; i++ ) { g.beginPath(); g.moveTo( i * w / 32, 0 ); g.lineTo( i * w / 32, h ); g.stroke(); }
      g.globalAlpha = 1;
    } );
    own( cells );
    const panelMat = phys( col.surface, { map: cells, roughness: 0.18, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 } );
    const panel = new Group(); panel.position.copy( L( 8, -82, 0 ) ); P.add( panel );
    panel.rotation.set( -1.05, -0.32, 0.22 );
    mesh( new BoxGeometry( 252, 150, 5 ), panelMat, panel );
    mesh( new BoxGeometry( 258, 156, 3 ), mat.chrome, panel, new Vector3( 0, 0, -3.5 ) );
    mesh( new CylinderGeometry( 24, 24, 58, 28 ), mat.steel, P, L( 33, 3 ) ); // post from the panel's ball joint down to the top of the junction box (y 32)
    mesh( new SphereGeometry( 28, 20, 14 ), mat.steel, P, L( 33, -26 ) );
    mesh( new RoundedBoxGeometry( 142, 122, 52, 5, 26 ), mat.paintGrey, P, L( 33, 91, -6 ) );
    mesh( new RoundedBoxGeometry( 92, 68, 8, 3, 6 ), phys( col.insulator, { roughness: 0.7 } ), P, L( 33, 91, 20 ) );
    plug( P, 125, 91, -10 );
    P.add( roundedTube( [ L( 40, 80, 18 ), L( 40, 112, 16 ), L( 74, 116, 0 ), L( 104, 91, -10 ) ], 16, 8, mat.dark ) );
  }
  kit.register( 'solar', so.root, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // users: cable from the converter's plug, then the water heater, the bulbs or the fan
  // ================================================================================================================
  const userCable = ( stage, topY ) => stage.add( roundedTube( [ L( -108, 90, -10 ), L( -36, 90, -10 ), L( -20, 80, -5 ), L( -20, topY, 0 ) ], 22, 8, mat.dark ) );
  const socketBase = ( stage, topY, botY ) => { mesh( new CylinderGeometry( 36, 36, botY - topY, 40 ), mat.chrome, stage, L( 0, ( topY + botY ) / 2 ) ); mesh( new TorusGeometry( 35, 2, 8, 40 ), mat.steel, stage, L( 0, topY ) ).rotation.x = Math.PI / 2; };

  // water heater: base, hot plate with a coil (glows with the model's heat), beaker of water
  const wh = element( 'heater' );
  const hotMat = own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.7, roughness: 0.45, emissive: col.positive, emissiveIntensity: 0 } ) );
  let heaterBeaker, heaterH = 0;
  {
    const P = wh.stage;
    userCable( P, 32 );
    socketBase( P, -11, 32 );
    const eb = kit.node( 'hBeakerEllipse' ).localBounds;
    const r = ( kit.read( 'hBeakerWidth' ) || 0.075 ) * s / 2, h = ( kit.read( 'hBeakerHeight' ) || 0.0825 ) * s;
    const k = ( eb.height - Math.max( 0, eb.width - 2 * r ) ) / 2 / r;
    const bf = st.frame( 'hBeakerBack', { x: 0, y: -k } ); shown.push( [ bf.root, 'heater' ] );
    kit.register( 'heaterBeaker', bf.root, { anchor: [ 0, 0, 0 ] } );
    const c = [ 'R', 'G', 'B' ].map( ch => kit.read( `hFluid${ch}` ) );
    const fc = c.every( v => typeof v === 'number' ) ? new Color().setRGB( c[ 0 ] / 255, c[ 1 ] / 255, c[ 2 ] / 255, SRGBColorSpace ) : col.water.clone();
    heaterBeaker = makeBeaker( st, bf.stage, { r, h, fluidColor: fc, fluidAlpha: 0.75 } );
    heaterH = h;
    // hot plate under the beaker and the coil just above the glass bottom
    mesh( new CylinderGeometry( r - 4, r - 12, 22, 56 ), mat.darkSteel, bf.stage, new Vector3( 0, -12, 0 ) ); // hot plate from the base up to the glass
    const coilPts = []; for ( let i = 0; i <= 220; i++ ) { const t = i / 220, a = t * Math.PI * 2 * 3.5, rr = 12 + ( r - 22 ) * t; coilPts.push( new Vector3( rr * Math.cos( a ), 7, rr * Math.sin( a ) ) ); }
    const coilM = new Mesh( own( new TubeGeometry( new CatmullRomCurve3( coilPts ), 440, 2.6, 8, false ) ), hotMat ); coilM.userData.noPick = true; bf.stage.add( coilM );
  }
  let heatValue = 0;
  updaters.push( k => { heatValue = k.read( 'heaterHeat' ) || 0; hotMat.emissiveIntensity = 2.2 * heatValue; hotMat.color.copy( col.rubber ).lerp( col.positive, heatValue * 0.6 ); const p = k.read( 'hFluid' ); heaterBeaker.setLevel( ( typeof p === 'number' ? p : 0.5 ) * heaterH ); } );
  kit.register( 'heater', wh.root, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'heaterGlow', wh.root, { anchor: [ 0, 0, 0 ], value: () => heatValue } );

  // halo texture shared by the bulbs
  const haloTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
    const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, withAlpha( col.light.clone().lerp( col.surface, 0.8 ), 0.9 ) ); gr.addColorStop( 0.2, withAlpha( col.light, 0.45 ) ); gr.addColorStop( 0.55, withAlpha( col.light, 0.12 ) ); gr.addColorStop( 1, withAlpha( col.light, 0 ) );
    g.fillStyle = gr; g.fillRect( 0, 0, w, h );
  } ) );
  const screwBase = ( stage, topY, botY, r ) => {
    mesh( new CylinderGeometry( r, r, botY - topY, 32 ), mat.brass, stage, L( 0, ( topY + botY ) / 2 ) );
    for ( let y = topY + 4; y < botY - 2; y += 6 ) { mesh( new TorusGeometry( r, 1.4, 6, 32 ), mat.brass, stage, L( 0, y ) ).rotation.x = Math.PI / 2; }
  };
  const makeLight = ( stage, at, maxR ) => {
    const halo = new Sprite( own( new SpriteMaterial( { map: haloTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 } ) ) );
    halo.position.copy( at ); halo.renderOrder = 20; halo.userData.noPick = true; stage.add( halo );
    return v => { halo.material.opacity = Math.min( 1, v * 1.2 ); halo.scale.setScalar( maxR * ( 0.6 + 1.4 * v ) ); halo.visible = v > 0.01; };
  };

  // incandescent bulb
  const ib = element( 'incBulb' );
  const filMat = own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.9, roughness: 0.4, emissive: col.energy, emissiveIntensity: 0 } ) );
  let incLit = 0, incGlow;
  {
    const P = ib.stage;
    userCable( P, 12 );
    socketBase( P, -31, 12 );
    screwBase( P, -58, -31, 22 );
    const glass = mesh( lathe( [ [ 22, 0 ], [ 24, 14 ], [ 30, 38 ], [ 52, 70 ], [ 78, 108 ], [ 89, 140 ], [ 86, 166 ], [ 70, 182 ], [ 44, 189 ], [ 0.1, 190 ] ], 64 ), mat.glass, P, L( 0, -58 ) );
    glass.castShadow = false; glass.renderOrder = 6; glass.userData.noPick = true;
    const fil = []; for ( let i = 0; i <= 120; i++ ) { const t = i / 120, a = t * Math.PI * 2 * 9; fil.push( new Vector3( -36 + 72 * t, -( -143 ) + 3 * Math.sin( a ), 3 * Math.cos( a ) ) ); }
    P.add( new Mesh( own( new TubeGeometry( new CatmullRomCurve3( fil ), 360, 0.9, 6 ) ), filMat ) );
    for ( const x of [ -36, 36 ] ) { cylBetween( L( x * 0.15, -62 ), L( x, -143 ), 0.9, mat.chrome, P, 6 ); }
    mesh( new CylinderGeometry( 4, 8, 34, 16 ), mat.glass, P, L( 0, -76 ) ).userData.noPick = true;
    incGlow = makeLight( P, L( 0, -143, 10 ), 260 );
  }
  updaters.push( k => { incLit = k.read( 'incLit' ) || 0; filMat.emissiveIntensity = 0.1 + 3.4 * incLit; filMat.color.copy( col.rubber ).lerp( col.light, incLit * 0.6 ); incGlow( incLit ); } );
  kit.register( 'incBulb', ib.root, { anchor: [ 0, 0, 0 ] } );

  // fluorescent bulb: plastic base and a spiral tube that glows with the model's light output
  const fb = element( 'fluBulb' );
  const tubeMat = phys( col.surface, { roughness: 0.3, clearcoat: 0.8, emissive: col.light.clone().lerp( col.surface, 0.6 ), emissiveIntensity: 0, envMapIntensity: 0.8 } );
  let fluLit = 0, fluGlow;
  {
    const P = fb.stage;
    userCable( P, 12 );
    socketBase( P, -31, 12 );
    screwBase( P, -50, -31, 20 );
    mesh( new CylinderGeometry( 34, 26, 26, 40 ), phys( col.plastic, { roughness: 0.35, clearcoat: 0.6 } ), P, L( 0, -63 ) );
    const pts = []; for ( let i = 0; i <= 400; i++ ) { const t = i / 400, a = t * Math.PI * 2 * 4.2; const rr = 50 - 14 * Math.pow( t, 3 ); pts.push( new Vector3( rr * Math.cos( a ), 82 + 94 * t, rr * Math.sin( a ) ) ); }
    P.add( st.shadowed( new Mesh( own( new TubeGeometry( new CatmullRomCurve3( pts ), 800, 11.5, 14, false ) ), tubeMat ) ) );
    mesh( new SphereGeometry( 11.5, 14, 10 ), tubeMat, P, pts[ pts.length - 1 ] ); // the closed end of the glass tube
    fluGlow = makeLight( P, L( 0, -130, 10 ), 230 );
  }
  updaters.push( k => { fluLit = k.read( 'fluLit' ) || 0; tubeMat.emissiveIntensity = 2.2 * fluLit; fluGlow( fluLit * 0.8 ); } );
  kit.register( 'fluBulb', fb.root, { anchor: [ 0, 0, 0 ] } );

  // fan: motor housing on its cable, hub and three blades turned by the model's blade angle (the fan faces right, as drawn)
  const fn = element( 'fan' );
  const blades = new Group(); blades.name = 'fanBlades';
  {
    const P = fn.stage;
    P.add( roundedTube( [ L( -108, 90, -10 ), L( -78, 90, -10 ), L( -62, 76, -5 ), L( -60, -5, 0 ) ], 22, 8, mat.dark ) );
    const motor = mesh( new CylinderGeometry( 34, 34, 50, 40 ), mat.steel, P, L( -59, -41 ) ); motor.rotation.z = Math.PI / 2;
    mesh( new TorusGeometry( 34, 2.2, 8, 40 ), mat.chrome, P, L( -84, -41 ) ).rotation.y = Math.PI / 2;
    const hub = mesh( lathe( [ [ 0.1, 0 ], [ 30, 0 ], [ 30, 10 ], [ 24, 26 ], [ 10, 36 ], [ 0.1, 38 ] ], 32 ), mat.dark, P, L( -34, -41 ) ); hub.rotation.z = -Math.PI / 2;
    blades.position.copy( L( 4, -41 ) ); P.add( blades );
    const bladeShape = new Shape(); // one blade, root at the origin, tip at +y (r 168)
    bladeShape.moveTo( -8, 18 ); bladeShape.bezierCurveTo( -46, 70, -40, 150, -6, 168 ); bladeShape.bezierCurveTo( 26, 160, 34, 80, 8, 18 ); bladeShape.closePath();
    const bladeGeo = own( new ExtrudeGeometry( bladeShape, { depth: 2.4, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 2 } ) );
    const bladeMat = phys( col.surface, { roughness: 0.25, metalness: 0.2, clearcoat: 0.9, envMapIntensity: 1, side: DoubleSide } );
    for ( let i = 0; i < 3; i++ ) {
      const holderG = new Group(); holderG.rotation.x = i / 3 * Math.PI * 2; blades.add( holderG );
      const b = new Mesh( bladeGeo, bladeMat ); st.shadowed( b ); b.rotation.y = Math.PI / 2 - 0.45; holderG.add( b ); // pitched blade in the y-z disc
    }
    mesh( new CylinderGeometry( 14, 14, 16, 24 ), mat.chrome, blades ).rotation.z = Math.PI / 2;
  }
  updaters.push( k => { blades.rotation.x = k.read( 'fanAngle' ) || 0; } );
  kit.register( 'fan', fn.root, { anchor: [ 0, 0, 0 ] } );

  // ================================================================================================================
  // energy chunks: the model's list with PhET's own legend pictures
  // ================================================================================================================
  const images = {
    MECHANICAL: imageOf( kit.node( 'legendMech' ) ), ELECTRICAL: imageOf( kit.node( 'legendElec' ) ), THERMAL: imageOf( kit.node( 'legendTherm' ) ),
    LIGHT: imageOf( kit.node( 'legendLight' ) ), CHEMICAL: imageOf( kit.node( 'legendChem' ) )
  };
  const tokens = makeChunkTokens( st, S, images, 400 );
  const toLayout = p => chunkLayout( p, origin, s );
  // which element node holds the EnergyChunkLayer of each model chunk list (PhET's view: BikerNode, FaucetAndWaterNode, SunNode,
  // TeaKettleNode, GeneratorNode electrical + hidden, SolarPanelNode, BeakerHeaterNode incl. its beaker's six slices, LightBulbNode,
  // FanNode). PhET fades a chunk out with that node; the generator's mechanical layer sits on the screen view and is not listed.
  const CHUNK_OWNERS = [
    [ 'biker', [ 'ecBiker' ] ], [ 'faucet', [ 'ecFaucet' ] ], [ 'sun', [ 'ecSun' ] ], [ 'kettle', [ 'ecKettle' ] ],
    [ 'generator', [ 'ecGenElec', 'ecGenHidden' ] ], [ 'solar', [ 'ecSolar' ] ],
    [ 'heater', [ 'ecHeater', 'ecHeaterRad', 'ecWater0', 'ecWater1', 'ecWater2', 'ecWater3', 'ecWater4', 'ecWater5' ] ],
    [ 'incBulb', [ 'ecInc' ] ], [ 'fluBulb', [ 'ecFlu' ] ], [ 'fan', [ 'ecFan' ] ]
  ];
  const ID_ONLY = { fields: [ 'id' ] };
  const nodeShown = id => kit.node( id ).opacity > 0.05; // the same test that shows or hides each element's 3D object

  return {
    update( k, dt ) {
      for ( const [ root, id ] of shown ) { root.visible = nodeShown( id ); }
      for ( const u of updaters ) { u( k, dt ); }
      const on = !!k.read( 'symbolsOn' );
      const hidden = on ? hiddenChunkIds( CHUNK_OWNERS.map( ( [ node, names ] ) => ( { node, lists: names.map( n => k.read( n, ID_ONLY ) ) } ) ), nodeShown ) : null;
      tokens.update( k.read( 'chunks' ), toLayout, on, hidden && hidden.size ? r => !hidden.has( r.id ) : null );
    },
    dispose() {}
  };
}
