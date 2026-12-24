// john-travoltage as a real-time 3D room: a jointed mannequin (figure.mjs) on a rug beside a panelled door. World units are layout
// px of the PhET screen (lay frame: x right, y DOWN, z toward the viewer). Read-only: every pose comes from the model (arm and leg
// angles, electron positions and histories, spark on/off, finger and knob positions); the scene never writes the model. The forearm
// and the lower leg are drawn in the local frame of PhET's arm and leg images, so they turn exactly as the 2D nodes do, and the hidden
// images' press areas are the drawn limbs' outlines in 「고정」 (kit pickArea on the two draggable registrations).
import {
  Group, Mesh, Color, Vector3, Vector2, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointLight,
  SphereGeometry, PlaneGeometry, BoxGeometry, CylinderGeometry, LatheGeometry, TubeGeometry, CurvePath, LineCurve3, Shape, Path, ShapeGeometry,
  CanvasTexture, SRGBColorSpace, RepeatWrapping, BackSide, DoubleSide, PMREMGenerator, VSMShadowMap, BufferAttribute, MathUtils, AdditiveBlending
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STATIC, ARM_LOCAL, LEG_LOCAL, ARM_LANE, LEG_LANE, FINGER_LOCAL, RUG_TOP, Z_WALL, poseFigure, compScale, applyAffine, surfaceAt } from './figure.mjs';
import { electronDisplayPosition, fingerPosition, sparkPath } from './derive.mjs';

const MAX_ELECTRONS = 100;     // JohnTravoltageModel.MAX_ELECTRONS
const RUG_H = 3, FLOOR_Y = RUG_TOP + RUG_H;
const E_R = 5.5;               // drawn electron radius (layout px)
const WINDOW = { x0: 50, x1: 217, y0: 60, y1: 230, trim: 11 };     // where PhET's window picture is (x 50, y 60, 180 x 183 at 0.93)
const DOOR = { x0: 514, x1: 756, y0: 40, trim: 12 };                 // casing outline; the leaf fills it inside the trim
const RUG = { x0: 132, x1: 594, z0: Z_WALL + 12, z1: 118 };

/** Lathe of a tapered capsule (spheres ra at y = 0 and rb at y = L joined by their common tangent cone), axis +y. */
function capsuleGeometry( ra, rb, L, radial = 28, steps = 9 ) {
  if ( L < 1e-3 ) { return new SphereGeometry( Math.max( ra, rb ), radial, Math.round( radial * 0.6 ) ); }
  const al = Math.asin( MathUtils.clamp( ( ra - rb ) / L, -0.999, 0.999 ) ), pts = [];
  for ( let i = 0; i <= steps; i++ ) { const t = -Math.PI / 2 + ( al + Math.PI / 2 ) * i / steps; pts.push( new Vector2( Math.max( 0, ra * Math.cos( t ) ), ra * Math.sin( t ) ) ); }
  for ( let i = 1; i <= steps; i++ ) { const t = al + ( Math.PI / 2 - al ) * i / steps; pts.push( new Vector2( Math.max( 0, rb * Math.cos( t ) ), L + rb * Math.sin( t ) ) ); }
  return new LatheGeometry( pts, radial );
}
const Y = new Vector3( 0, 1, 0 );
/** Puts a capsule mesh (built along +y from its `a` end) between two points. */
function poseCapsule( mesh, a, b ) {
  const d = new Vector3( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ], b[ 2 ] - a[ 2 ] );
  mesh.position.set( a[ 0 ], a[ 1 ], a[ 2 ] );
  if ( d.lengthSq() > 1e-9 ) { mesh.quaternion.setFromUnitVectors( Y, d.normalize() ); }
}

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
/** Seeded generator for texture grain (the page's Math.random is never used). */
function rng( seed ) { let a = seed >>> 0; return () => { a = ( a + 0x6D2B79F5 ) >>> 0; let t = a; t = Math.imul( t ^ ( t >>> 15 ), t | 1 ); t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 ); return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; }; }
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      electron: C( T.physics.electron ), negative: C( T.physics.negative ), insulator: C( T.physics.insulator ), energy: C( T.physics.energy ), light: C( T.physics.light ),
      glassP: C( T.physics.glass ), metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      floor: C( T.scene.backdrop.floor ), accent: C( T.controlActive )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const view = kit.node( 'view' );

    // ---- light: environment for reflections, soft shadows, a key from the window side (restored on dispose) ---------------
    const renderer = kit.renderer, scene = kit.scene, lights = kit.lights;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const savedEnv = [ scene.environment, scene.environmentIntensity ];
    scene.environment = envTarget.texture; scene.environmentIntensity = 0.5;
    const savedShadowType = renderer.shadowMap.type;
    renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    const rig = [ [ lights.ambient, lights.ambient.intensity ], [ lights.fill, lights.fill.intensity ], [ lights.key, lights.key.intensity, lights.key.position.clone() ] ];
    const savedShadow = { radius: lights.key.shadow.radius, blurSamples: lights.key.shadow.blurSamples, bias: lights.key.shadow.bias };
    lights.ambient.intensity *= 0.35; lights.fill.intensity *= 0.5;
    lights.key.intensity *= 0.95; lights.key.position.set( -0.55, 1, 0.75 ).multiplyScalar( 700 );
    Object.assign( lights.key.shadow, { radius: 6, blurSamples: 8, bias: -0.0004 } );

    // ---- materials -------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const rand = rng( 7 );
    const grainTexture = ( w, h, base, dark, draw ) => canvasTexture( w, h, ( g ) => { g.fillStyle = hex( base ); g.fillRect( 0, 0, w, h ); draw( g, rand, dark ); } );
    // floor: planks along x (one row 64 texels = 26 layout px), seams and grain
    const woodFloor = col.insulator.clone().lerp( col.text, 0.42 ).lerp( col.energy, 0.12 );
    const floorTex = grainTexture( 1024, 512, woodFloor, col.text, ( g, r, dark ) => {
      for ( let row = 0; row < 8; row++ ) {
        let x = -r() * 400;
        while ( x < 1024 ) {
          const len = 260 + r() * 340, shade = woodFloor.clone().lerp( r() > 0.5 ? col.surface : dark, r() * 0.12 );
          g.fillStyle = hex( shade ); g.fillRect( x, row * 64, len, 64 );
          g.strokeStyle = withAlpha( dark, 0.16 ); g.lineWidth = 1;
          for ( let k = 0; k < 7; k++ ) { const y0 = row * 64 + 6 + r() * 52; g.beginPath(); g.moveTo( x, y0 ); for ( let xx = 0; xx <= len; xx += 24 ) { g.lineTo( x + xx, y0 + Math.sin( xx / ( 40 + r() * 30 ) ) * 2.5 ); } g.stroke(); }
          g.fillStyle = withAlpha( dark, 0.55 ); g.fillRect( x, row * 64, 2, 64 );
          x += len;
        }
        g.fillStyle = withAlpha( dark, 0.6 ); g.fillRect( 0, row * 64, 1024, 2 );
      }
    } );
    floorTex.wrapS = floorTex.wrapT = RepeatWrapping; floorTex.repeat.set( 3600 / 620, 6000 / 208 );
    const doorWood = col.insulator.clone().lerp( col.energy, 0.2 ).lerp( col.surface, 0.08 );
    const doorTex = grainTexture( 256, 1024, doorWood, col.text, ( g, r, dark ) => { // straight, fine vertical grain
      for ( let k = 0; k < 160; k++ ) {
        const x0 = r() * 256, a = 0.025 + r() * 0.05;
        g.strokeStyle = withAlpha( r() > 0.3 ? dark : col.surface, a ); g.lineWidth = 0.5 + r() * 1.4;
        g.beginPath(); g.moveTo( x0, 0 ); for ( let y = 0; y <= 1024; y += 64 ) { g.lineTo( x0 + Math.sin( y / 400 + k ) * 1.5, y ); } g.stroke();
      }
    } );
    doorTex.wrapS = doorTex.wrapT = RepeatWrapping;
    const wallPaint = col.top.clone().lerp( col.insulator, 0.24 );
    const wallTex = grainTexture( 512, 512, wallPaint, col.text, ( g, r, dark ) => {
      for ( let k = 0; k < 9000; k++ ) { g.fillStyle = withAlpha( r() > 0.5 ? col.surface : dark, 0.025 + r() * 0.03 ); g.fillRect( r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2 ); }
    } );
    wallTex.wrapS = wallTex.wrapT = RepeatWrapping; wallTex.repeat.set( 3800 / 300, 1400 / 300 );
    const mat = {
      body: phys( col.rubber.clone().lerp( col.text, 0.25 ), { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.35, envMapIntensity: 0.9 } ),
      wall: own( new MeshStandardMaterial( { color: col.surface, map: wallTex, roughness: 0.93 } ) ),
      trim: phys( col.surface.clone().lerp( col.plastic, 0.5 ), { roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 } ),
      floor: own( new MeshStandardMaterial( { color: col.surface, map: floorTex, roughness: 0.38, metalness: 0, envMapIntensity: 0.8 } ) ),
      door: phys( col.surface, { map: doorTex, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 } ),
      brass: phys( col.light.clone().lerp( col.energy, 0.25 ), { metalness: 1, roughness: 0.24, envMapIntensity: 1.2 } ),
      steel: phys( col.metal, { metalness: 1, roughness: 0.35 } ),
      slot: own( new MeshStandardMaterial( { color: col.text, roughness: 0.6 } ) ),
      glass: phys( col.glass, { roughness: 0.04, transparent: true, opacity: 0.18, envMapIntensity: 1.5, clearcoat: 1, depthWrite: false } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.set( ...pos ); } parent.add( o ); return o; };

    // ---- layout frame (x right, y down, z toward the viewer, layout px) ---------------------------------------------------
    const lay = new Group(); kit.follow( lay, 'view' );

    // studio sphere far behind (only seen past the room's edges while turning)
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

    // ---- room: floor, wall with window and door openings, skirting ------------------------------------------------------------
    const room = new Group(); room.name = 'room'; lay.add( room );
    // floor: deep enough for the phone's far camera
    const floor = mesh( new PlaneGeometry( 3600, 6000 ), mat.floor, room, [ 380, FLOOR_Y, Z_WALL + 3000 ] ); floor.rotation.x = Math.PI / 2; floor.castShadow = false; floor.userData.noPick = true;
    const winIn = { x0: WINDOW.x0 + WINDOW.trim, x1: WINDOW.x1 - WINDOW.trim, y0: WINDOW.y0 + WINDOW.trim, y1: WINDOW.y1 - WINDOW.trim };
    const doorIn = { x0: DOOR.x0 + DOOR.trim, x1: DOOR.x1 - DOOR.trim, y0: DOOR.y0 + DOOR.trim, y1: FLOOR_Y };
    {
      const s = new Shape(); // drawn in layout (y down): the reflection of the lay frame turns it to face the viewer
      s.moveTo( -1500, -1000 ); s.lineTo( 2300, -1000 ); s.lineTo( 2300, FLOOR_Y ); s.lineTo( doorIn.x1, FLOOR_Y ); s.lineTo( doorIn.x1, doorIn.y0 ); s.lineTo( doorIn.x0, doorIn.y0 ); s.lineTo( doorIn.x0, FLOOR_Y ); s.lineTo( -1500, FLOOR_Y ); s.closePath();
      const hole = new Path(); hole.moveTo( winIn.x0, winIn.y0 ); hole.lineTo( winIn.x0, winIn.y1 ); hole.lineTo( winIn.x1, winIn.y1 ); hole.lineTo( winIn.x1, winIn.y0 ); hole.closePath();
      s.holes.push( hole );
      const geo = new ShapeGeometry( s, 4 );
      const uv = geo.attributes.uv; for ( let i = 0; i < uv.count; i++ ) { uv.setXY( i, ( uv.getX( i ) + 1500 ) / 3800, ( uv.getY( i ) + 1000 ) / 1500 ); }
      const wall = mesh( geo, mat.wall, room, [ 0, 0, Z_WALL ] ); wall.castShadow = false;
    }
    for ( const [ x0, x1 ] of [ [ -1500, DOOR.x0 ], [ DOOR.x1, 2300 ] ] ) { // skirting board
      mesh( new RoundedBoxGeometry( x1 - x0, 22, 7, 2, 1.5 ), mat.trim, room, [ ( x0 + x1 ) / 2, FLOOR_Y - 11, Z_WALL + 3.5 ] ).castShadow = false;
    }

    // window: lined reveal, painted casing and sill, sash with four panes, bright sky behind
    {
      const g = new Group(); g.name = 'window'; room.add( g );
      const depth = 22, { x0, x1, y0, y1 } = winIn, cxw = ( x0 + x1 ) / 2, cyw = ( y0 + y1 ) / 2;
      const skyTex = canvasTexture( 64, 256, ( c, w, h ) => { const gr = c.createLinearGradient( 0, 0, 0, h ); gr.addColorStop( 0, hex( col.glassP.clone().lerp( col.surface, 0.25 ) ) ); gr.addColorStop( 0.75, hex( col.glass.clone().lerp( col.surface, 0.55 ) ) ); gr.addColorStop( 1, hex( col.surface ) ); c.fillStyle = gr; c.fillRect( 0, 0, w, h ); } );
      const outside = new Mesh( own( new PlaneGeometry( x1 - x0 + 40, y1 - y0 + 40 ) ), own( new MeshBasicMaterial( { map: own( skyTex ), toneMapped: false, side: DoubleSide } ) ) );
      outside.position.set( cxw, cyw, Z_WALL - depth - 30 ); outside.scale.y = -1; outside.userData.noPick = true; g.add( outside );
      for ( const [ w, h, x, y ] of [ [ x1 - x0, 2, cxw, y0 ], [ x1 - x0, 2, cxw, y1 ], [ 2, y1 - y0, x0, cyw ], [ 2, y1 - y0, x1, cyw ] ] ) {
        mesh( new BoxGeometry( w, h, depth ), mat.trim, g, [ x, y, Z_WALL - depth / 2 ] ).castShadow = false;
      }
      const t = WINDOW.trim;
      for ( const [ w, h, x, y ] of [ [ WINDOW.x1 - WINDOW.x0, t, cxw, WINDOW.y0 + t / 2 ], [ t, WINDOW.y1 - WINDOW.y0, WINDOW.x0 + t / 2, cyw ], [ t, WINDOW.y1 - WINDOW.y0, WINDOW.x1 - t / 2, cyw ] ] ) {
        mesh( new RoundedBoxGeometry( w, h, 6, 2, 1.6 ), mat.trim, g, [ x, y, Z_WALL + 3 ] );
      }
      mesh( new RoundedBoxGeometry( WINDOW.x1 - WINDOW.x0 + 16, 9, 20, 2, 2 ), mat.trim, g, [ cxw, WINDOW.y1 - 4.5, Z_WALL + 8 ] ); // sill
      const zs = Z_WALL - depth + 6, bar = 6;
      for ( const [ w, h, x, y ] of [ [ x1 - x0, bar, cxw, y0 + bar / 2 ], [ x1 - x0, bar, cxw, y1 - bar / 2 ], [ bar, y1 - y0, x0 + bar / 2, cyw ], [ bar, y1 - y0, x1 - bar / 2, cyw ], [ x1 - x0, 4, cxw, cyw ], [ 4, y1 - y0, cxw, cyw ] ] ) {
        mesh( new BoxGeometry( w, h, 5 ), mat.trim, g, [ x, y, zs ] ).castShadow = false;
      }
      const pane = mesh( new PlaneGeometry( x1 - x0, y1 - y0 ), mat.glass, g, [ cxw, cyw, zs - 1 ] ); pane.castShadow = false; pane.renderOrder = 2;
    }

    // door: casing, panelled leaf (recessed 1 px), three hinges, brass knob on a rose with a keyhole escutcheon below
    const knobAt = { x: kit.read( 'knob' ).x, y: kit.read( 'knob' ).y };
    const KNOB = { rose: 12.5, neck: 4.2, ball: 10.5 };
    const zLeaf = Z_WALL - 1, zKnob = zLeaf + 3 + 8 + KNOB.ball; // knob ball centre
    {
      const g = new Group(); g.name = 'door'; room.add( g );
      const t = DOOR.trim;
      for ( const [ w, h, x, y ] of [ [ DOOR.x1 - DOOR.x0, t, ( DOOR.x0 + DOOR.x1 ) / 2, DOOR.y0 + t / 2 ], [ t, FLOOR_Y - DOOR.y0, DOOR.x0 + t / 2, ( DOOR.y0 + FLOOR_Y ) / 2 ], [ t, FLOOR_Y - DOOR.y0, DOOR.x1 - t / 2, ( DOOR.y0 + FLOOR_Y ) / 2 ] ] ) {
        mesh( new RoundedBoxGeometry( w, h, 8, 2, 2 ), mat.trim, g, [ x, y, Z_WALL + 4 ] );
      }
      const lw = doorIn.x1 - doorIn.x0, lh = FLOOR_Y - doorIn.y0, lcx = ( doorIn.x0 + doorIn.x1 ) / 2, lcy = ( doorIn.y0 + FLOOR_Y ) / 2;
      const leafGeo = new BoxGeometry( lw, lh, 12 );
      const leaf = mesh( leafGeo, mat.door, g, [ lcx, lcy, zLeaf - 6 ] ); leaf.receiveShadow = true;
      // raised panels (2 x 2), clear of the knob's stile
      const px0 = knobAt.x + 22, px1 = doorIn.x1 - 14, pw = ( px1 - px0 - 12 ) / 2;
      const rows = [ [ doorIn.y0 + 18, knobAt.y - 26 ], [ knobAt.y + 30, FLOOR_Y - 22 ] ];
      for ( const [ ry0, ry1 ] of rows ) {
        for ( const k of [ 0, 1 ] ) {
          const x = px0 + k * ( pw + 12 ) + pw / 2, y = ( ry0 + ry1 ) / 2;
          mesh( new RoundedBoxGeometry( pw, ry1 - ry0, 6, 3, 3 ), mat.door, g, [ x, y, zLeaf - 2 ] );
        }
      }
      for ( const hy of [ doorIn.y0 + 40, lcy, FLOOR_Y - 46 ] ) { // hinges on the far edge
        const h = mesh( new CylinderGeometry( 3.2, 3.2, 26, 16 ), mat.steel, g, [ doorIn.x1 - 1, hy, zLeaf + 1 ] );
        mesh( new SphereGeometry( 3.2, 12, 8 ), mat.steel, h, [ 0, -13, 0 ] ); mesh( new SphereGeometry( 3.2, 12, 8 ), mat.steel, h, [ 0, 13, 0 ] );
      }
      const along = ( m, len, z0 ) => { m.rotation.x = Math.PI / 2; m.position.z = z0 + len / 2; return m; };
      along( mesh( new CylinderGeometry( KNOB.rose, KNOB.rose + 1.2, 3, 40 ), mat.brass, g, [ knobAt.x, knobAt.y, 0 ] ), 3, zLeaf );
      along( mesh( new CylinderGeometry( KNOB.neck, KNOB.neck + 1.5, 8, 24 ), mat.brass, g, [ knobAt.x, knobAt.y, 0 ] ), 8, zLeaf + 3 );
      const knob = mesh( new LatheGeometry( [ [ 0, -KNOB.ball ], [ 5, -KNOB.ball + 0.6 ], [ 8.5, -KNOB.ball + 3 ], [ KNOB.ball, -2 ], [ KNOB.ball - 0.4, 2.5 ], [ 8, 6.5 ], [ 4.5, 9 ], [ 0, KNOB.ball - 0.2 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) ), 40 ), mat.brass, g, [ knobAt.x, knobAt.y, zKnob ] );
      knob.rotation.x = Math.PI / 2;
      const esc = mesh( new RoundedBoxGeometry( 13, 30, 2.4, 2, 1 ), mat.brass, g, [ knobAt.x, knobAt.y + 34, zLeaf + 1.2 ] );
      mesh( new CylinderGeometry( 2.1, 2.1, 1, 16 ), mat.slot, esc, [ 0, -4, 1.3 ] ).rotation.x = Math.PI / 2;
      mesh( new BoxGeometry( 1.8, 6, 1 ), mat.slot, esc, [ 0, -0.5, 1.3 ] );
    }

    // rug: thick woven runner with a border, a lozenge field and fringe at both ends
    {
      const g = new Group(); g.name = 'rug'; room.add( g );
      const w = RUG.x1 - RUG.x0, d = RUG.z1 - RUG.z0;
      const field = col.negative.clone().lerp( col.rubber, 0.68 ), cream = col.surface.clone().lerp( col.insulator, 0.28 ), deep = col.rubber.clone().lerp( col.text, 0.3 );
      const rugTex = canvasTexture( 1024, 384, ( c, W, H ) => {
        c.fillStyle = hex( deep ); c.fillRect( 0, 0, W, H );
        c.fillStyle = hex( field ); c.fillRect( 22, 22, W - 44, H - 44 );
        c.strokeStyle = hex( cream ); c.lineWidth = 6; c.strokeRect( 36, 36, W - 72, H - 72 );
        const n = 9, cw = ( W - 120 ) / n;
        for ( let i = 0; i < n; i++ ) {
          for ( let j = 0; j < 3; j++ ) {
            const x = 60 + cw * ( i + 0.5 ), y = 60 + ( H - 120 ) * ( j + 0.5 ) / 3, rx = cw * 0.42, ry = ( H - 120 ) / 3 * 0.42;
            c.fillStyle = hex( ( i + j ) % 2 ? cream : cream.clone().lerp( field, 0.35 ) );
            c.beginPath(); c.moveTo( x, y - ry ); c.lineTo( x + rx, y ); c.lineTo( x, y + ry ); c.lineTo( x - rx, y ); c.closePath(); c.fill();
          }
        }
        const r = rng( 11 );
        for ( let k = 0; k < 26000; k++ ) { c.fillStyle = withAlpha( r() > 0.5 ? col.surface : col.text, 0.05 ); c.fillRect( r() * W, r() * H, 1.5, 1.5 ); }
      } );
      const rugMat = own( new MeshStandardMaterial( { color: col.surface, map: rugTex, roughness: 0.96 } ) );
      const body = mesh( new RoundedBoxGeometry( w, RUG_H, d, 2, 1.2 ), own( new MeshStandardMaterial( { color: deep, roughness: 0.95 } ) ), g, [ ( RUG.x0 + RUG.x1 ) / 2, RUG_TOP + RUG_H / 2, ( RUG.z0 + RUG.z1 ) / 2 ] );
      body.castShadow = false;
      const top = mesh( new PlaneGeometry( w - 1, d - 1 ), rugMat, g, [ ( RUG.x0 + RUG.x1 ) / 2, RUG_TOP - 0.05, ( RUG.z0 + RUG.z1 ) / 2 ] );
      top.rotation.x = Math.PI / 2; top.castShadow = false;
      const tassels = [];
      for ( const x of [ RUG.x0, RUG.x1 ] ) {
        for ( let z = RUG.z0 + 4; z <= RUG.z1 - 4; z += 6 ) {
          const t = new CylinderGeometry( 0.9, 0.9, 13, 5 ); t.rotateZ( Math.PI / 2 ); t.translate( x + ( x === RUG.x0 ? -6 : 6 ), RUG_TOP + RUG_H - 0.9, z ); tassels.push( t );
        }
      }
      const fringe = mesh( mergeGeometries( tassels ), own( new MeshStandardMaterial( { color: cream, roughness: 0.9 } ) ), g ); fringe.castShadow = false;
      for ( const t of tassels ) { t.dispose(); }
    }

    // ---- the mannequin -------------------------------------------------------------------------------------------------------
    const figure = new Group(); figure.name = 'figure'; lay.add( figure );
    const capMesh = ( p, parent ) => {
      const L = Math.hypot( p.b[ 0 ] - p.a[ 0 ], p.b[ 1 ] - p.a[ 1 ], p.b[ 2 ] - p.a[ 2 ] );
      const m = mesh( capsuleGeometry( p.ra, p.rb, L ), mat.body, parent ); poseCapsule( m, p.a, p.b ); m.name = p.id; return m;
    };
    for ( const p of STATIC ) { capMesh( p, figure ); }
    // forearm + hand and lower leg + foot: drawn in their PhET image's local frame
    const armGroup = new Group(); armGroup.name = 'arm'; armGroup.matrixAutoUpdate = false; lay.add( armGroup );
    const legGroup = new Group(); legGroup.name = 'leg'; legGroup.matrixAutoUpdate = false; lay.add( legGroup );
    for ( const p of ARM_LOCAL ) { capMesh( p, armGroup ); }
    for ( const p of LEG_LOCAL ) { capMesh( p, legGroup ); }
    // thigh and upper arm: from the fixed hip / shoulder to the moving knee / elbow (rebuilt when their length changes)
    const hinge = ( id ) => { const m = shadowed( new Mesh( own( new SphereGeometry( 1, 8, 6 ) ), mat.body ) ); m.name = id; lay.add( m ); m.userData.len = -1; return m; };
    const thighMesh = hinge( 'nearThigh' ), upperArmMesh = hinge( 'nearUpperArm' );
    const setHinge = ( m, p ) => {
      const L = Math.hypot( p.b[ 0 ] - p.a[ 0 ], p.b[ 1 ] - p.a[ 1 ], p.b[ 2 ] - p.a[ 2 ] );
      if ( Math.abs( L - m.userData.len ) > 0.2 ) { m.geometry.dispose(); m.geometry = capsuleGeometry( p.ra, p.rb, L ); m.userData.len = L; }
      poseCapsule( m, p.a, p.b );
    };

    // ---- electrons: model positions (PhET's drawing rule, derive.mjs) on the figure's front surface -----------------------------
    const minus = canvasTexture( 256, 128, ( c, w, h ) => { // a sphere's +z side is u = 0.25 (SphereGeometry): the minus sign sits there
      c.fillStyle = hex( col.electron ); c.fillRect( 0, 0, w, h );
      c.fillStyle = hex( col.surface ); c.fillRect( w * 0.25 - 20, h / 2 - 5, 40, 10 );
    } );
    const eMat = phys( col.surface, { map: minus, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, emissive: col.electron, emissiveIntensity: 0.18 } );
    const electrons = kit.instances( own( new SphereGeometry( E_R, 24, 16 ) ), eMat, MAX_ELECTRONS );
    electrons.castShadow = false; electrons.name = 'electrons'; lay.add( electrons );
    let drawn = 0;

    // ---- spark: PhET's zigzag from the fingertip to the knob, white core in a blue glow --------------------------------------
    const spark = new Group(); spark.name = 'spark'; lay.add( spark );
    const sparkCore = new Mesh( own( new SphereGeometry( 1, 4, 3 ) ), own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) ) );
    const sparkGlow = new Mesh( own( new SphereGeometry( 1, 4, 3 ) ), own( new MeshBasicMaterial( { color: col.electron, toneMapped: false, transparent: true, opacity: 0.6, blending: AdditiveBlending, depthWrite: false } ) ) );
    sparkCore.userData.noPick = true; sparkGlow.userData.noPick = true; sparkGlow.renderOrder = 5;
    spark.add( sparkCore, sparkGlow );
    const flash = new PointLight( col.electron, 0, 420, 1.6 ); spark.add( flash );
    let sparkSeed = 1;

    // ---- registrations (V13 rows) ----------------------------------------------------------------------------------------------
    const legCenter = [ 65, 78.5, 0 ], armCenter = [ 56, 34, 0 ]; // centres of PhET's leg (130 x 157) and arm (112 x 68) images
    let fingerY = 0;
    kit.register( 'arm', armGroup, { anchor: armCenter, draggable: true, node: 'armImage', pickArea: true, value: () => fingerY } );
    kit.register( 'leg', legGroup, { anchor: legCenter, draggable: true, node: 'legImage', pickArea: true } );
    kit.register( 'nearUpperArm', upperArmMesh, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'nearThigh', thighMesh, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'electrons', electrons, { anchor: [ 0, 0, 0 ], value: () => drawn } );
    kit.register( 'spark', spark, { anchor: [ 0, 0, 0 ] } );

    // ---- per frame ---------------------------------------------------------------------------------------------------------------
    const armPivot = kit.read( 'armPivot' ), legPivot = kit.read( 'legPivot' ), fingerVector = kit.read( 'fingerVector' ), legInitialAngle = kit.read( 'legInitialAngle' );
    const tmpM = new Matrix4(), compM = new Matrix4();
    const limbMatrix = ( out, m, lane, comp ) => {
      const k = compScale( lane, comp );
      tmpM.set( m[ 0 ], m[ 2 ], 0, m[ 4 ],  m[ 1 ], m[ 3 ], 0, m[ 5 ],  0, 0, 1, lane,  0, 0, 0, 1 );
      compM.set( k, 0, 0, comp.cx * ( 1 - k ),  0, k, 0, comp.cy * ( 1 - k ),  0, 0, 1, 0,  0, 0, 0, 1 );
      out.matrix.multiplyMatrices( compM, tmpM ); out.matrixWorldNeedsUpdate = true;
    };
    const fixedFov = T.scene.view.fov;
    const cameraComp = () => {
      const G = view.getLocalToGlobalMatrix(), s = Math.hypot( G.m00(), G.m10() ) || 1, W = kit.view.W, H = kit.view.H;
      const D = H / ( 2 * Math.tan( fixedFov * Math.PI / 360 ) );
      return { cx: ( W / 2 - G.m02() ) / s, cy: ( H / 2 - G.m12() ) / s, D: D / s };
    };
    const pathPts = new Array( 11 );
    let poseKey = '', pose = null;

    return {
      update( k ) {
        const armAngle = k.read( 'armAngle' ), legAngle = k.read( 'legAngle' );
        const comp = cameraComp();
        const key = `${armAngle}|${legAngle}|${comp.cx}|${comp.cy}|${comp.D}`;
        if ( key !== poseKey ) { poseKey = key; pose = poseFigure( { armAngle, legAngle, armPivot, legPivot }, comp ); } // the solver only runs when something moved
        const laneArm = ARM_LANE + pose.uArm, laneLeg = LEG_LANE + pose.uLeg;
        limbMatrix( armGroup, pose.armM, laneArm, comp );
        limbMatrix( legGroup, pose.legM, laneLeg, comp );
        setHinge( thighMesh, pose.prims.find( p => p.id === 'nearThigh' ) );
        setHinge( upperArmMesh, pose.prims.find( p => p.id === 'nearUpperArm' ) );
        const finger = fingerPosition( armPivot, fingerVector, armAngle );
        fingerY = finger.y;

        // electrons
        const n = Math.min( MAX_ELECTRONS, k.read( 'electronCount' ) || 0 );
        const limbs = { legAngle, legInitialAngle, legPivot, armAngle, armPivot };
        const statics = pose.prims.filter( p => !p.group ), legP = pose.prims.filter( p => p.group === 'leg' ), armP = pose.prims.filter( p => p.group === 'arm' );
        const kLeg = compScale( laneLeg, comp ), kArm = compScale( laneArm, comp );
        drawn = 0;
        for ( let i = 0; i < n; i++ ) {
          const pos = k.read( `e${i}` ), hist = k.read( `h${i}` );
          if ( !pos ) { continue; }
          const p = electronDisplayPosition( pos, hist, limbs );
          // the same place on the static body, on the (shrunk toward the camera axis) leg, on the arm: the front-most surface wins
          const cand = [ [ p.x, p.y, surfaceAt( statics, p.x, p.y ) ] ];
          for ( const [ kk, prims ] of [ [ kLeg, legP ], [ kArm, armP ] ] ) { const x = comp.cx + ( p.x - comp.cx ) * kk, y = comp.cy + ( p.y - comp.cy ) * kk; cand.push( [ x, y, surfaceAt( prims, x, y ) ] ); }
          let best = null;
          for ( const c of cand ) { if ( c[ 2 ].inside && ( !best || c[ 2 ].z > best[ 2 ].z ) ) { best = c; } }
          if ( !best ) { best = cand.reduce( ( a, c ) => ( c[ 2 ].off < a[ 2 ].off ? c : a ) ); }
          kit.setInstance( electrons, drawn, best[ 0 ], best[ 1 ], best[ 2 ].z + E_R * 0.85 );
          drawn++;
        }
        electrons.count = drawn;
        electrons.instanceMatrix.needsUpdate = true;

        // spark: PhET's path in the screen plane between the model's finger and knob, lifted to the 3D fingertip and knob
        const on = !!k.read( 'spark' );
        spark.visible = on;
        if ( on ) {
          const [ fx, fy ] = applyAffine( pose.armM, FINGER_LOCAL[ 0 ], FINGER_LOCAL[ 1 ] );
          const tip = new Vector3( comp.cx + ( fx - comp.cx ) * kArm, comp.cy + ( fy - comp.cy ) * kArm, laneArm );
          const knobC = new Vector3( knobAt.x, knobAt.y, zKnob );
          const end = knobC.clone().add( tip.clone().sub( knobC ).setLength( KNOB.ball * 0.85 ) );
          const pts2 = sparkPath( finger, knobAt, sparkSeed++ );
          const n2 = pts2.length - 1;
          for ( let i = 0; i <= n2; i++ ) {
            const f = i / n2, q = pts2[ i ];
            // keep PhET's sideways steps, move the ends onto the 3D tip and knob
            pathPts[ i ] = new Vector3( q.x + ( tip.x - finger.x ) * ( 1 - f ) + ( end.x - knobAt.x ) * f, q.y + ( tip.y - finger.y ) * ( 1 - f ) + ( end.y - knobAt.y ) * f, tip.z + ( end.z - tip.z ) * f );
          }
          const cp = new CurvePath(); for ( let i = 0; i < n2; i++ ) { cp.add( new LineCurve3( pathPts[ i ], pathPts[ i + 1 ] ) ); }
          sparkCore.geometry.dispose(); sparkCore.geometry = new TubeGeometry( cp, n2 * 3, 1.7, 6, false );
          sparkGlow.geometry.dispose(); sparkGlow.geometry = new TubeGeometry( cp, n2 * 3, 5.5, 8, false );
          flash.position.copy( pathPts[ Math.floor( n2 / 2 ) ] ); flash.intensity = 1600;
        }
        else { flash.intensity = 0; }
      },
      dispose() {
        scene.environment = savedEnv[ 0 ]; scene.environmentIntensity = savedEnv[ 1 ];
        renderer.shadowMap.type = savedShadowType;
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        Object.assign( lights.key.shadow, savedShadow );
        envTarget.dispose();
        sparkCore.geometry.dispose(); sparkGlow.geometry.dispose(); thighMesh.geometry.dispose(); upperArmMesh.geometry.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
