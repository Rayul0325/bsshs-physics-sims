// wave-on-a-string as a real-time 3D bench. World units are layout units of the PhET screen (y up in the stages below).
// Every bead height comes from the model each frame (yDraw, and nextLeftYProperty for the left end, exactly as StringNode
// draws them), placed by PhET's own view transform (derive.mjs beadLayout). The wrench follows its hidden 2D node, the
// oscillator wheel turns by the model's angleProperty, the loose-end ring follows the last bead. Nothing here writes the model.
//
// Depth lanes (layout z). The model lets the beads go anywhere vertically (with zero damping a resonance grows without bound:
// 6500 view units measured in 60 s), so the beads and their thread own the lane |z| <= BEAD_R everywhere along the string
// (x 143.9 .. 906.1) and nothing else enters it there. The wrench (the one draggable object) sits right behind that lane; the
// driver housing and wheel sit behind it too and reach the rod only through a narrow bracket under bead 0. The end fixtures stand
// beyond the last bead (x >= 897) or, for the window, on the far side of a plane the last beads never reach.
import {
  Group, Mesh, Color, Vector3, Vector2, Matrix4, Quaternion, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, BoxGeometry, LatheGeometry, ExtrudeGeometry, Shape, InstancedMesh,
  CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator, VSMShadowMap, BufferAttribute, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { beadLayout, NUMBER_OF_BEADS } from './derive.mjs';

const LAST = NUMBER_OF_BEADS - 1;
const BENCH = 490;                   // layout y of the (invisible) bench top: below the wheel (489.4) and above the control panel (494.6)
const SHEAR = { x: 0.14, y: -0.22 }; // 「고정」: z = 0 stays on the 2D layout, depth shows as a gentle oblique parallax
// PhET's bead radius is 6.25 view units (MODEL_UNITS_PER_GAP / 2 * 1.25) on a 12.5 gap, so two level neighbours touch; the 3D beads are
// 6.1 so they never intersect (PhET's first bead is drawn 1.2x larger and overlaps its neighbour; here it has the common size).
const BEAD_R = 6.1, THREAD_R = 0.9;
const LANE = BEAD_R + 0.5;           // beads + thread
const WRENCH_FRONT = -( LANE + 3.4 ), WRENCH_DEPTH = 20; // -10: the wrench's front face, right behind the bead lane
const HOUSING_FRONT = -20, HOUSING_DEPTH = 56;           // driver housing; the wheel and its crank pin stay behind z = -7.3
const ROD_R = 4, ROD_Z = -27;        // drive rod, behind the bead lane AND the wheel (z -15.5..-7.3); it rises from the housing top, a pin carries bead 0
const POST_X = 925, POST_R = 6.25, POST_TOP = 110;       // loose end: PhET post (EndNode Rectangle -5..5 at x 20, scale 1.25), top under the end panel
const RING_X = 925.5, RING_MAJOR = 15.4, RING_TUBE = 3.5; // PhET ring spans 906.6 .. 944.4 view units around the post
const WINDOW_TURN = Math.PI / 4;     // no end: the window plane holds the last bead and turns 45 degrees towards the viewer
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const hex = c => `#${c.getHexString()}`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      red: C( T.physics.positive ), blue: C( T.physics.water ), green: C( T.physics.forceA ), sun: C( T.physics.light ), stone: C( T.physics.neutron ),
      copper: C( T.physics.copper ), wood: C( T.physics.insulator ).lerp( C( T.physics.copper ), 0.45 ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const viewNode = kit.node( 'view' );
    const viewScale = () => { const g = viewNode.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };

    // ---- environment and light rig (restored on dispose) -----------------------------------------------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const saved = { env: kit.scene.environment, envI: kit.scene.environmentIntensity, shadowType: kit.renderer.shadowMap.type, lights: [] };
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.45;
    kit.renderer.shadowMap.type = VSMShadowMap;
    kit.renderer.shadowMap.needsUpdate = true;
    const LG = kit.lights;
    for ( const l of [ LG.ambient, LG.key, LG.fill ] ) { if ( l ) { saved.lights.push( [ l, l.intensity, l.position.clone(), l.shadow ? [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] : null ] ); } }
    if ( LG.ambient ) { LG.ambient.intensity *= 0.3; }
    if ( LG.fill ) { LG.fill.intensity *= 0.45; }
    if ( LG.key ) { LG.key.intensity *= 0.9; LG.key.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); if ( LG.key.shadow ) { LG.key.shadow.radius = 7; LG.key.shadow.blurSamples = 16; LG.key.shadow.bias = -0.0004; } }

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      bead: phys( col.surface, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 } ), // colours per instance
      beadRef: phys( col.blue, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 } ), // reference beads 0 and 60 (colour set from PhET below)
      thread: phys( col.rubber, { roughness: 0.6, envMapIntensity: 0.4 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.1 } ),
      steel: phys( col.metal.clone().multiplyScalar( 0.78 ), { metalness: 0.9, roughness: 0.34, clearcoat: 0.3, envMapIntensity: 1 } ),
      dark: phys( col.rubber, { metalness: 0.2, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      grip: phys( col.red.clone().multiplyScalar( 0.85 ), { roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.6, envMapIntensity: 0.5 } ),
      gripRib: phys( col.red.clone().multiplyScalar( 0.6 ), { roughness: 0.7, envMapIntensity: 0.4 } ),
      housing: phys( col.plastic.clone().lerp( col.metal, 0.5 ), { metalness: 0.35, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.8 } ),
      panel: phys( col.rubber.clone().lerp( col.metal, 0.25 ), { roughness: 0.5, clearcoat: 0.4, envMapIntensity: 0.6 } ),
      wheel: phys( col.metal, { metalness: 0.95, roughness: 0.28, envMapIntensity: 1.05 } ),
      ring: phys( col.red, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.8 } ),
      wood: phys( col.wood, { roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.5 } ),
      wall: phys( col.plastic, { roughness: 0.85, envMapIntensity: 0.35 } ),
      arrow: own( new MeshStandardMaterial( { color: col.accent, roughness: 0.4, metalness: 0.1, emissive: col.accent, emissiveIntensity: 0.25 } ) ),
      dash: own( new MeshStandardMaterial( { color: col.copper.clone().multiplyScalar( 0.55 ), roughness: 0.6 } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- stages: followed frames with y up and the oblique 「고정」 shear ---------------------------------------------
    const stages = [];
    const makeStage = ( parent, sh = { ...SHEAR, zf: 0 } ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); stages.push( g ); return g; };
    let shear = 1;
    const applyShear = k => { for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, -sh.x * k * sh.zf, 0, -1, -sh.y * k, sh.y * k * sh.zf, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; } };
    const frame = ( nodeId, sh ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, sh ) }; };
    const lay = frame( 'view' );
    const S = lay.stage;

    // ---- seamless studio: gradient sphere behind everything, contact shadows on an invisible bench -------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000 / 0.5, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    // shadow-catching bench top (x -1075 .. 2125, z -1050 .. 750). The wrench the model lets reach y = 604 hangs below the bench top
    // there; a bench top in front of it would veil its lower half with the floor's shadow pass (it looked sunk into the bench). In
    // manual mode the bench top under the wrench therefore ends just behind the wrench (z FLOOR_CUT): the tool hangs over the front edge.
    const floorMat = own( new ShadowMaterial( { color: col.text, opacity: 0.16, depthWrite: false } ) );
    const floorPart = ( x0, x1, z0, z1 ) => {
      const f = new Mesh( own( new PlaneGeometry( x1 - x0, z1 - z0 ) ), floorMat );
      f.rotation.x = -Math.PI / 2; f.position.copy( L( ( x0 + x1 ) / 2, BENCH, ( z0 + z1 ) / 2 ) ); f.receiveShadow = true; f.userData.noPick = true; S.add( f ); return f;
    };
    const FLOOR_CUT = WRENCH_FRONT - WRENCH_DEPTH - 2, FLOOR_SPLIT = 230; // wrench back face z -30; the wrench spans x 116 .. 184 (+ arrows to 205)
    const floor = floorPart( -1075, 2125, -1050, 750 );
    const floorNotched = [ floorPart( -1075, FLOOR_SPLIT, -1050, FLOOR_CUT ), floorPart( FLOOR_SPLIT, 2125, -1050, 750 ) ];
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    // painted like the backdrop (no depth test): the wrench, which the model lets reach y = 604, is never veiled by it
    const pool = new Mesh( own( new PlaneGeometry( 2000, 900 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 525, BENCH + 1, -90 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );
    const blobTexture = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.text, 0.5 ) ); gr.addColorStop( 0.55, withAlpha( col.text, 0.18 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blob = ( parent, x, z, rx, rz, a = 1 ) => {
      const m = new Mesh( own( new PlaneGeometry( rx * 2, rz * 2 ) ), own( new MeshBasicMaterial( { map: blobTexture, transparent: true, opacity: a, depthWrite: false, toneMapped: false } ) ) );
      m.rotation.x = -Math.PI / 2; m.position.copy( L( x, BENCH - 0.5, z ) ); m.renderOrder = -5; m.userData.noPick = true; parent.add( m );
    };

    // ---- the beaded string: beads 1..59 instanced, bead 0 and bead 60 their own meshes, thread segments bead to bead -----
    const beadGeo = own( new SphereGeometry( BEAD_R, 22, 16 ) );
    const beads = new InstancedMesh( beadGeo, mat.bead, LAST - 1 );
    beads.frustumCulled = false; beads.castShadow = true; beads.receiveShadow = true; beads.name = 'beads';
    // StringNode: every 10th bead is a reference bead. Its colours are PhET's own (WOASColors regularBeadFill / referenceBeadFill), read at run
    // time from the centre pixel of the bead pictures StringNode rasterises (the highlight dot sits off centre); until the picture has
    // loaded the token colours stand in.
    const beadColours = { regular: col.red.clone(), reference: col.blue.clone(), read: false };
    const paintBeads = () => { for ( let i = 1; i < LAST; i++ ) { beads.setColorAt( i - 1, i % 10 === 0 ? beadColours.reference : beadColours.regular ); } beads.instanceColor.needsUpdate = true; };
    paintBeads();
    // beads 1..59 and the thread are one registered object ('string', V13 points row against StringNode's 61 beads) so the no-cover
    // check sees the string; the group sits at the stage origin, so nothing moves or looks different
    const stringGroup = new Group(); stringGroup.name = 'string'; S.add( stringGroup );
    stringGroup.add( beads );
    const thread = new InstancedMesh( own( new CylinderGeometry( THREAD_R, THREAD_R, 1, 8, 1, true ) ), mat.thread, LAST );
    thread.frustumCulled = false; thread.castShadow = true; thread.name = 'thread';
    stringGroup.add( thread );
    const leftBead = new Group(); leftBead.name = 'leftBead'; S.add( leftBead );
    mesh( beadGeo.clone(), mat.beadRef, leftBead );
    const endBead = new Group(); endBead.name = 'endBead'; S.add( endBead );
    mesh( beadGeo.clone(), mat.beadRef, endBead );
    let leftLayoutY = beadLayout( 0, 0 ).y;
    kit.register( 'leftBead', leftBead, { anchor: [ 0, 0, 0 ], value: () => leftLayoutY } );
    kit.register( 'endBead', endBead, { anchor: [ 0, 0, 0 ] } );

    // equilibrium line (PhET centre line, lineDash [ 8, 5 ], width 2) at z -8..-7, between the bead lane and the rod (front -8.5), never through the wrench, and stopping where the
    // no-end window plane begins; its first 18 units (under the wrench) only show when the rod drives the string
    const dashGeo = ( x0, x1 ) => { const gs = []; for ( let x = x0; x < x1; x += 13 ) { const w = Math.min( 8, x1 - x ); const b = new BoxGeometry( w, 2, 1 ); b.translate( x + w / 2, -265, -LANE - 1 ); gs.push( b ); } return mergeGeometries( gs ); };
    const centreLine = mesh( dashGeo( 168, 888 ), mat.dash, S ); centreLine.castShadow = false; centreLine.name = 'centreLine';
    const centreLineLeft = mesh( dashGeo( 155, 168 ), mat.dash, S ); centreLineLeft.castShadow = false; centreLineLeft.name = 'centreLineLeft';
    // 「돌려 보기」 hides the dashed line like PhET's other reference marks (rulers, reference line): seen from the side it hangs in mid-air,
    // detached from the string and from anything that holds it

    // ---- wrench (manual mode, the draggable object): follows the hidden WrenchNode; its silhouette is the node's mouse area --------
    // WrenchNode sets mouseArea = bounds of the wrench picture, a 53.8 x 190.8 rectangle, so the grab area is that rectangle. A pipe
    // wrench's outline leaves a third of it empty (V15 hitbox would fail); the 3D tool is a hand driver that fills the rectangle: a steel
    // clamp head that holds bead 0 on a short pin, and a red rubber grip below it, in the colours of the PhET wrench.
    const wb = kit.node( 'wrenchImage' ).bounds; // WrenchNode coordinates (StartNode scale 1.25 applies outside)
    const U = 1 / kit.node( 'startNode' ).getScaleVector().x; // layout -> WrenchNode units
    const wf = frame( 'wrench', { x: 0.06, y: -0.1, zf: WRENCH_FRONT * U } );
    // 「고정」 shows the z = 0 plane at CSS pixels; the wrench's front face lies 10 units behind it, so perspective would draw it 0.7 %
    // closer to the display centre than the 2D picture (3 px at the left end). A parent scale about the camera axis (world origin)
    // puts the front face back on the picture in 「고정」 and eases to 1 while orbiting.
    const persp = new Group(); persp.matrixAutoUpdate = false; kit.add( persp ); persp.add( wf.root );
    const W = wf.stage;
    const ww = wb.width, wh = wb.height, wcx = wb.centerX, wd = WRENCH_DEPTH * U, wz = ( WRENCH_FRONT - WRENCH_DEPTH / 2 ) * U;
    const wrenchBody = new Group(); wrenchBody.name = 'wrench'; W.add( wrenchBody );
    const headH = 56; // WrenchNode units from the top of the rectangle
    mesh( new RoundedBoxGeometry( ww, wh, wd, 4, 2.4 ), mat.steel, wrenchBody, new Vector3( wcx, -wb.centerY, wz ) );
    const gripH = wh - headH - 3;
    const gripCy = -( wb.minY + headH + 1.5 + gripH / 2 );
    mesh( new RoundedBoxGeometry( ww - 5, gripH, wd + 1.6, 4, 2.2 ), mat.grip, wrenchBody, new Vector3( wcx, gripCy, wz ) );
    for ( let y = -( wb.minY + headH + 10 ); y > -( wb.maxY - 8 ); y -= 9 ) {
      mesh( new RoundedBoxGeometry( ww - 12, 2.2, 0.8, 2, 0.35 ), mat.gripRib, wrenchBody, new Vector3( wcx, y, wz + wd / 2 + 0.8 + 0.2 ) );
    }
    // clamp head: a jaw slot across the face at the bead's height, two cap screws, the pin that carries bead 0
    const headCy = -( wb.minY + headH / 2 );
    mesh( new RoundedBoxGeometry( ww - 8, 7, 1.2, 2, 0.5 ), mat.dark, wrenchBody, new Vector3( wcx, 0, wz + wd / 2 + 0.1 ) );
    for ( const sy of [ headCy + 14, headCy - 16 ] ) {
      if ( Math.abs( sy ) < 9 ) { continue; }
      const s = mesh( new CylinderGeometry( 3.2, 3.2, 1.6, 6 ), mat.dark, wrenchBody, new Vector3( wb.minX + 11, sy, wz + wd / 2 + 0.3 ) ); s.rotation.x = Math.PI / 2;
    }
    {
      const pinFrom = WRENCH_FRONT * U - 0.3, pinTo = -( BEAD_R - 1.5 ) * U; // from inside the face into the back of bead 0
      const pin = mesh( new CylinderGeometry( 1.8, 1.8, pinTo - pinFrom, 16 ), mat.chrome, wrenchBody, new Vector3( 0, 0, ( pinFrom + pinTo ) / 2 ) ); pin.rotation.x = Math.PI / 2;
    }
    // PhET's two hint arrows (ArrowNode tail 10, head 22 x 18, length 30, 10 from the picture, 8 right of its centre): flat solid 3D arrows.
    // They are WrenchNode children, and scenery hit-tests children before the node's mouse area, so a press on an arrow grabs the wrench
    // in 2D too: they are part of what is grabbed and must be seen (opaque).
    const wrenchArrows = new Group(); wrenchArrows.name = 'wrenchArrows'; W.add( wrenchArrows );
    {
      const sh = new Shape();
      sh.moveTo( -5, 0 ); sh.lineTo( 5, 0 ); sh.lineTo( 5, 12 ); sh.lineTo( 11, 12 ); sh.lineTo( 0, 30 ); sh.lineTo( -11, 12 ); sh.lineTo( -5, 12 ); sh.closePath();
      const geo = own( new ExtrudeGeometry( sh, { depth: 1.6, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.4, bevelSegments: 2 } ) );
      const ax = wcx + 8, az = WRENCH_FRONT * U + 0.2;
      const up = new Mesh( geo, mat.arrow ); up.position.set( ax, -wb.minY + 10, az ); wrenchArrows.add( up );
      const dn = new Mesh( geo, mat.arrow ); dn.rotation.z = Math.PI; dn.position.set( ax, -wb.maxY - 10, az ); wrenchArrows.add( dn );
    }
    // anchors on the front face: that is the plane the perspective correction puts on the 2D picture
    kit.register( 'wrench', wf.root, { anchor: [ wcx, wb.centerY, WRENCH_FRONT * U ], draggable: true, node: 'wrench' } );
    kit.register( 'wrenchShown', wf.root, { anchor: [ wcx, wb.centerY, WRENCH_FRONT * U ] } );
    kit.register( 'wrenchArrows', wrenchArrows, { anchor: [ wcx + 8, wb.minY - 25, WRENCH_FRONT * U ] } );

    // ---- oscillator / pulse generator: one housing behind the lanes, a guide bracket under bead 0, the drive rod -----------------
    // PhET's piston box: 80 x 50 StartNode units around offsetWheel (0, 150) -> layout x 100..200, y 421.25..483.75; wheel radius 29.5
    const driver = new Group(); driver.name = 'driver'; S.add( driver );
    const HX = 150, HY = 265 + 150 * 1.25, HTOP = HY - 25 * 1.25;
    mesh( new RoundedBoxGeometry( 100, BENCH - HTOP, HOUSING_DEPTH, 4, 4 ), mat.housing, driver, L( HX, ( HTOP + BENCH ) / 2, HOUSING_FRONT - HOUSING_DEPTH / 2 ) );
    mesh( new RoundedBoxGeometry( 92, BENCH - HTOP - 10, 1.2, 3, 0.5 ), mat.panel, driver, L( HX, ( HTOP + BENCH ) / 2 + 1, HOUSING_FRONT + 0.2 ) );
    for ( const [ dx, dy ] of [ [ -41, -26 ], [ 41, -26 ], [ -41, 28 ], [ 41, 28 ] ] ) {
      const s = mesh( new CylinderGeometry( 1.8, 1.8, 1.2, 12 ), mat.chrome, driver, L( HX + dx, HY + dy, HOUSING_FRONT + 0.9 ) ); s.rotation.x = Math.PI / 2;
    }
    blob( driver, HX, HOUSING_FRONT - HOUSING_DEPTH / 2, 70, 46 );
    // guide boss on the housing top and a collar the rod slides in, behind the wheel (rod z -31..-23)
    const BR_TOP = HTOP - 8, COLLAR_R = 5.4;
    mesh( new CylinderGeometry( COLLAR_R + 2, COLLAR_R + 3, HTOP - BR_TOP + 1, 28 ), mat.chrome, driver, L( HX, ( BR_TOP + HTOP + 1 ) / 2, ROD_Z ) ); // boss on the housing top
    {
      const collar = new LatheGeometry( [ [ ROD_R + 0.25, 0 ], [ COLLAR_R, 0 ], [ COLLAR_R, 5 ], [ ROD_R + 0.25, 5 ] ].map( ( [ r, h ] ) => new Vector2( r, h ) ), 32 );
      mesh( collar, mat.chrome, driver, L( HX, BR_TOP, ROD_Z ) );
    }
    const rod = mesh( new CylinderGeometry( ROD_R, ROD_R, 1, 24 ), mat.chrome, driver ); rod.name = 'rod';
    // the rod's head: a rounded cap and a pin forward into the back of bead 0 (the bead rides on the pin, the thread never meets the rod)
    const rodHead = new Group(); rodHead.name = 'rod'; driver.add( rodHead );
    mesh( new SphereGeometry( ROD_R, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.chrome, rodHead, new Vector3( 0, 0, ROD_Z ) );
    { const from = ROD_Z, to = -( BEAD_R - 1.5 ); const pin = mesh( new CylinderGeometry( 1.8, 1.8, to - from, 16 ), mat.chrome, rodHead, new Vector3( 0, 0, ( from + to ) / 2 ) ); pin.rotation.x = Math.PI / 2; }
    // pulse mode: a bezel round PhET's green button (the button itself stays the 2D control, drawn on the housing face)
    const bezel = mesh( new TorusGeometry( 24, 1.6, 10, 48 ), mat.chrome, driver, L( HX, HY, HOUSING_FRONT + 1 ) );
    // oscillate mode: the wheel turns by the model's angle; crank pin at PhET's place (innerWheelRadius * 1.5 - wheelRadius)
    const crankWheel = new Group(); crankWheel.name = 'crankWheel'; crankWheel.position.copy( L( HX, HY, 0 ) ); driver.add( crankWheel );
    const WR = 29.5 * 1.25, PIN = ( 4.8 * 1.5 - 29.5 ) * 1.25;
    {
      const axle = mesh( new CylinderGeometry( 4, 4, 5, 20 ), mat.chrome, crankWheel, new Vector3( 0, 0, HOUSING_FRONT + 2.5 ) ); axle.rotation.x = Math.PI / 2;
    }
    const spin = new Group(); spin.position.z = HOUSING_FRONT + 6.5; crankWheel.add( spin );
    {
      const disk = new LatheGeometry( [ [ 0, -2 ], [ WR - 1.5, -2 ], [ WR, -0.8 ], [ WR, 0.8 ], [ WR - 1.5, 2 ], [ 7, 2 ], [ 6, 2.6 ], [ 0, 2.6 ] ].map( ( [ r, h ] ) => new Vector2( r, h ) ), 72 );
      mesh( disk, mat.wheel, spin ).rotation.x = Math.PI / 2;
      const groove = mesh( new TorusGeometry( WR - 6, 0.6, 6, 72 ), mat.dark, spin, new Vector3( 0, 0, 2 ) ); groove.castShadow = false;
      const hub = mesh( new CylinderGeometry( 5.5, 6, 2.2, 24 ), mat.chrome, spin, new Vector3( 0, 0, 3.4 ) ); hub.rotation.x = Math.PI / 2;
      mesh( new BoxGeometry( 8, 1.2, 0.6 ), mat.dark, spin, new Vector3( 0, 0, 4.6 ) ).castShadow = false;
      const pin = mesh( new CylinderGeometry( 4.6, 5.2, 4.2, 20 ), mat.dark, spin, new Vector3( PIN, 0, 4.1 ) ); pin.rotation.x = Math.PI / 2;
    }
    kit.register( 'driver', driver, { anchor: [ HX, -HY, 0 ] } );
    kit.register( 'crankWheel', crankWheel, { anchor: [ 0, 0, 0 ] } );

    // ---- fixed end: a cast C-clamp squeezing the last bead between its fixed pad and the swivel pad of the screw -----------------
    const clamp = new Group(); clamp.name = 'clamp'; S.add( clamp );
    const JAW_X = 906; // pad axis: the pads (radius 6) start at x 900, past bead 59 (x <= 893.6) at any height
    {
      const s = new Shape(); // layout y down, drawn with y negated (stage y up)
      const P = ( x, ly ) => [ x, -ly ];
      // narrow frame (spine x 930..948): at the kit's closest orbit (zoom 0.45, yaw 1.35) the camera stands near x 965
      s.moveTo( ...P( 900, 241 ) );
      s.lineTo( ...P( 932, 241 ) ); s.quadraticCurveTo( ...P( 948, 241 ), ...P( 948, 257 ) );
      s.lineTo( ...P( 948, 363 ) ); s.quadraticCurveTo( ...P( 948, 379 ), ...P( 932, 379 ) );
      s.lineTo( ...P( 900, 379 ) ); s.quadraticCurveTo( ...P( 897, 379 ), ...P( 897, 376 ) );
      s.lineTo( ...P( 897, 364 ) ); s.quadraticCurveTo( ...P( 897, 361 ), ...P( 900, 361 ) );
      s.lineTo( ...P( 926, 361 ) ); s.lineTo( ...P( 932, 355 ) ); s.lineTo( ...P( 932, 263 ) ); s.lineTo( ...P( 926, 255 ) );
      s.lineTo( ...P( 900, 255 ) ); s.quadraticCurveTo( ...P( 897, 255 ), ...P( 897, 252 ) );
      s.lineTo( ...P( 897, 244 ) ); s.quadraticCurveTo( ...P( 897, 241 ), ...P( 900, 241 ) );
      const g = new ExtrudeGeometry( s, { depth: 11, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.2, bevelSegments: 3, curveSegments: 10 } );
      g.translate( 0, 0, -5.5 );
      mesh( g, mat.dark, clamp );
    }
    mesh( new CylinderGeometry( 6, 6, 265 - BEAD_R - 255, 28 ), mat.chrome, clamp, L( JAW_X, ( 255 + 265 - BEAD_R ) / 2 - 0.02 ) ); // fixed pad under the upper arm, touching bead 60's top
    const screwTop = 265 + BEAD_R + 4.6;
    mesh( new CylinderGeometry( 6, 6, 4.6, 28 ), mat.chrome, clamp, L( JAW_X, 265 + BEAD_R + 2.3 + 0.02 ) );   // swivel pad, touching its bottom
    mesh( new CylinderGeometry( 3.2, 3.2, 398 - screwTop, 20 ), mat.chrome, clamp, L( JAW_X, ( screwTop + 398 ) / 2 ) );
    for ( let ly = screwTop + 6; ly < 356; ly += 4 ) { mesh( new TorusGeometry( 3.2, 0.45, 5, 18 ), mat.chrome, clamp, L( JAW_X, ly ) ).rotation.x = Math.PI / 2; }
    { // T-handle across the screw, along z (clear of the beads in front of the clamp)
      const t = mesh( new CylinderGeometry( 2.4, 2.4, 44, 16 ), mat.chrome, clamp, L( JAW_X, 396 ) ); t.rotation.x = Math.PI / 2;
      for ( const z of [ -22, 22 ] ) { mesh( new SphereGeometry( 3.6, 16, 12 ), mat.chrome, clamp, L( JAW_X, 396, z ) ); }
    }
    { // retort stand behind the clamp: rod, base, boss, cross rod to the clamp's back
      const rx = 940, rz = -70, top = 296;
      mesh( new CylinderGeometry( 3.2, 3.2, BENCH - top + 6, 20 ), mat.chrome, clamp, L( rx, ( BENCH + top - 6 ) / 2, rz ) );
      mesh( new RoundedBoxGeometry( 54, 6, 70, 3, 2 ), mat.dark, clamp, L( rx, BENCH - 3, rz ) );
      mesh( new RoundedBoxGeometry( 12, 14, 12, 3, 2 ), mat.steel, clamp, L( rx, top, rz ) );
      const cross = mesh( new CylinderGeometry( 2.8, 2.8, -rz - 6.5 - 0.5, 16 ), mat.chrome, clamp, L( rx, top, ( rz - 6.5 + 0.5 ) / 2 ) ); cross.rotation.x = Math.PI / 2;
      blob( clamp, rx, rz, 44, 42 );
    }
    kit.register( 'clamp', clamp, { anchor: [ JAW_X, -265, 0 ] } );

    // ---- loose end: a ring sliding on a polished post ------------------------------------------------------------------------
    const looseEnd = new Group(); looseEnd.name = 'looseEnd'; S.add( looseEnd );
    mesh( new CylinderGeometry( POST_R, POST_R, BENCH - POST_TOP - 5, 28 ), mat.chrome, looseEnd, L( POST_X, ( BENCH - 5 + POST_TOP ) / 2 ) );
    mesh( new SphereGeometry( POST_R + 0.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.chrome, looseEnd, L( POST_X, POST_TOP ) );
    mesh( new CylinderGeometry( 22, 24, 5, 40 ), mat.dark, looseEnd, L( POST_X, BENCH - 2.5 ) );
    blob( looseEnd, POST_X, 0, 34, 34 );
    const ring = new Group(); ring.name = 'ring'; looseEnd.add( ring );
    mesh( new TorusGeometry( RING_MAJOR, RING_TUBE, 16, 48 ), mat.ring, ring ).rotation.x = Math.PI / 2;
    kit.register( 'looseEnd', looseEnd, { anchor: [ POST_X, -265, 0 ] } );
    kit.register( 'ring', ring, { anchor: [ 0, 0, 0 ] } );

    // ---- no end: the string leaves through an open window in a short wall; outside, a painted landscape --------------------------
    // The window plane holds bead 60 and turns 45 degrees; everything of the window lies on its far side (local x >= 0), which the beads
    // never reach (bead 59 is 8.8 units in front of the plane, its radius 6.1).
    const windowGroup = new Group(); windowGroup.name = 'window'; S.add( windowGroup );
    const win = new Group(); win.position.copy( L( 900, 265 ) ); win.rotation.y = WINDOW_TURN; windowGroup.add( win );
    {
      const OW = 92, OH = 142, FW = 13, WALL_Z = 125, WALL_TOP = 265 - OH - FW - 55, WALL_D = 9; // opening half sizes, frame width, wall half width
      const wallH = BENCH - WALL_TOP;
      const wy = ( 265 - ( WALL_TOP + BENCH ) / 2 ); // wall centre in window-local y (up)
      // wall with the opening: four slabs around it
      const slab = ( z0, z1, y0, y1 ) => mesh( new BoxGeometry( WALL_D, y1 - y0, z1 - z0 ), mat.wall, win, new Vector3( WALL_D / 2 + 0.6, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ) );
      const yTop = wy + wallH / 2, yBot = wy - wallH / 2;
      // the wall reaches back (far side, local z < 0) but stops at the frame on the near side: at the kit's closest orbit from the right
      // (zoom 0.45, yaw 1.35) the camera stands just beyond it
      slab( -WALL_Z, -OW - FW, yBot, yTop );
      slab( -OW - FW, OW + FW, OH + FW, yTop ); slab( -OW - FW, OW + FW, yBot, -OH - FW );
      // wooden frame and sill
      const fr = ( z0, z1, y0, y1 ) => mesh( new RoundedBoxGeometry( WALL_D + 5, y1 - y0, z1 - z0, 3, 1.5 ), mat.wood, win, new Vector3( ( WALL_D + 5 ) / 2 + 0.3, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ) );
      fr( -OW - FW, -OW, -OH - FW, OH + FW ); fr( OW, OW + FW, -OH - FW, OH + FW );
      fr( -OW, OW, OH, OH + FW ); fr( -OW, OW, -OH - FW, -OH );
      mesh( new RoundedBoxGeometry( 20, 5, 2 * ( OW + FW + 8 ), 3, 1.5 ), mat.wood, win, new Vector3( 10.3 + WALL_D, -OH - FW - 2.5, 0 ) );
      // the landscape outside (decoration, no physics): sky, sun, hills in token colours
      const land = canvasTexture( 512, 512, ( g, w, h ) => {
        const sk = g.createLinearGradient( 0, 0, 0, h * 0.62 );
        sk.addColorStop( 0, hex( col.blue ) ); sk.addColorStop( 1, hex( col.top ) );
        g.fillStyle = sk; g.fillRect( 0, 0, w, h );
        g.fillStyle = hex( col.sun ); g.beginPath(); g.arc( w * 0.7, h * 0.2, w * 0.06, 0, Math.PI * 2 ); g.fill();
        g.fillStyle = hex( col.stone ); g.beginPath(); g.moveTo( 0, h * 0.62 ); g.lineTo( w * 0.35, h * 0.38 ); g.lineTo( w * 0.62, h * 0.6 ); g.lineTo( w, h * 0.45 ); g.lineTo( w, h ); g.lineTo( 0, h ); g.fill();
        const gr = g.createLinearGradient( 0, h * 0.58, 0, h );
        gr.addColorStop( 0, hex( col.green ) ); gr.addColorStop( 1, hex( col.green.clone().multiplyScalar( 0.6 ) ) );
        g.fillStyle = gr; g.beginPath(); g.moveTo( 0, h * 0.66 ); g.quadraticCurveTo( w * 0.4, h * 0.55, w, h * 0.64 ); g.lineTo( w, h ); g.lineTo( 0, h ); g.fill();
      } );
      // close behind the frame (local x 15, the frame ends at 14.3), as large as the frame's outside, so it is only ever seen through the opening
      const landscape = new Mesh( own( new PlaneGeometry( 2 * ( OW + 13 ), 2 * ( OH + 13 ) ) ), own( new MeshBasicMaterial( { map: land, toneMapped: false } ) ) );
      landscape.rotation.y = -Math.PI / 2; landscape.position.set( 15, 0, 0 ); win.add( landscape );
    }
    blob( windowGroup, 900 + 30, -30, 120, 60, 0.7 );
    kit.register( 'window', windowGroup, { anchor: [ 900, -265, 0 ] } );

    applyShear( 1 );

    // PhET's bead colours: the centre pixel of the rasterised bead pictures (bead 1 regular, bead 30 reference)
    const pixelCanvas = document.createElement( 'canvas' ); pixelCanvas.width = pixelCanvas.height = 1;
    const pictureColour = node => {
      let img = null;
      const walk = n => { if ( img ) { return; } if ( typeof n.getImage === 'function' && n.getImage() ) { img = n.getImage(); return; } for ( const c of n.children ) { walk( c ); } };
      walk( node );
      if ( !img || !img.complete || !img.naturalWidth ) { return null; }
      const g = pixelCanvas.getContext( '2d', { willReadFrequently: true } );
      g.clearRect( 0, 0, 1, 1 ); g.drawImage( img, -Math.floor( img.naturalWidth / 2 ), -Math.floor( img.naturalHeight / 2 ) );
      const d = g.getImageData( 0, 0, 1, 1 ).data;
      return d[ 3 ] > 200 ? new Color().setRGB( d[ 0 ] / 255, d[ 1 ] / 255, d[ 2 ] / 255, SRGBColorSpace ) : null;
    };
    const readBeadColours = () => {
      const ref = pictureColour( kit.node( 'bead30' ) ), reg = pictureColour( kit.node( 'beads' ).children[ 1 ] );
      if ( !ref || !reg ) { return; }
      beadColours.reference.copy( ref ); beadColours.regular.copy( reg ); beadColours.read = true;
      mat.beadRef.color.copy( ref ); paintBeads();
    };

    // ---- per frame -------------------------------------------------------------------------------------------------------
    const P = Array.from( { length: NUMBER_OF_BEADS }, () => new Vector3() );
    kit.register( 'string', stringGroup, { anchor: [ 0, 0, 0 ], points: () => P.map( p => p.clone() ) } ); // all 61 bead centres (stage coordinates)
    const m4 = new Matrix4(), q = new Quaternion(), sc = new Vector3(), mid = new Vector3(), dir = new Vector3(), UP = new Vector3( 0, 1, 0 );
    let last = performance.now();
    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        { const D = kit.view.H / ( 2 * Math.tan( T.scene.view.fov * Math.PI / 360 ) ), zf = WRENCH_FRONT * viewScale(); const c = 1 + ( ( D - zf ) / D - 1 ) * shear;
          persp.matrix.makeScale( c, c, 1 ); persp.matrixWorldNeedsUpdate = true; }
        const mode = k.read( 'mode' ), end = k.read( 'end' );
        if ( !beadColours.read ) { readBeadColours(); }
        const y = k.read( 'yDraw' ), left = k.read( 'leftY' );
        if ( y && y.length === NUMBER_OF_BEADS ) {
          // StringNode: bead 0 at nextLeftYProperty, beads 1..60 at yDraw
          for ( let i = 0; i < NUMBER_OF_BEADS; i++ ) { const b = beadLayout( i, i === 0 ? ( left || 0 ) : y[ i ] ); P[ i ].set( b.x, -b.y, 0 ); }
          leftLayoutY = -P[ 0 ].y;
          leftBead.position.copy( P[ 0 ] ); endBead.position.copy( P[ LAST ] );
          for ( let i = 1; i < LAST; i++ ) { m4.makeTranslation( P[ i ].x, P[ i ].y, 0 ); beads.setMatrixAt( i - 1, m4 ); }
          beads.instanceMatrix.needsUpdate = true;
          for ( let i = 0; i < LAST; i++ ) {
            mid.copy( P[ i ] ).add( P[ i + 1 ] ).multiplyScalar( 0.5 ); dir.copy( P[ i + 1 ] ).sub( P[ i ] );
            const len = dir.length(); q.setFromUnitVectors( UP, dir.multiplyScalar( 1 / len ) ); sc.set( 1, len, 1 );
            m4.compose( mid, q, sc ); thread.setMatrixAt( i, m4 );
          }
          thread.instanceMatrix.needsUpdate = true;
        }
        // left end: wrench (manual) or the driven rod (oscillate, pulse)
        const manual = mode === 'MANUAL';
        wf.root.visible = manual;
        wrenchArrows.visible = !!k.read( 'arrowsOn' );
        driver.visible = !manual;
        floor.visible = !manual; for ( const f of floorNotched ) { f.visible = manual; }
        const fixedView = k.mode === 'fixed';
        centreLine.visible = fixedView;
        centreLineLeft.visible = !manual && fixedView;
        crankWheel.visible = mode === 'OSCILLATE';
        bezel.visible = mode === 'PULSE';
        if ( !manual ) {
          const top = P[ 0 ].y, bottom = -( BR_TOP + 4 );
          rod.scale.set( 1, Math.max( 1, top - bottom ), 1 ); rod.position.set( HX, ( top + bottom ) / 2, ROD_Z ); rodHead.position.set( HX, top, 0 );
          spin.rotation.z = -( k.read( 'angle' ) || 0 ); // PhET: wheel.rotation = angle (clockwise on screen)
        }
        // right end
        clamp.visible = end === 'FIXED_END';
        looseEnd.visible = end === 'LOOSE_END';
        windowGroup.visible = end === 'NO_END';
        ring.position.set( RING_X, P[ LAST ].y, 0 ); // EndNode: ring.y = yDraw[ last ]
      },
      dispose() {
        kit.scene.environment = saved.env; kit.scene.environmentIntensity = saved.envI; kit.renderer.shadowMap.type = saved.shadowType;
        for ( const [ l, v, pos, sh ] of saved.lights ) { l.intensity = v; l.position.copy( pos ); if ( sh && l.shadow ) { [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] = sh; } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
