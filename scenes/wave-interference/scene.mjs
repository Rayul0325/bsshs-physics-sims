// wave-interference as a real-time 3D wave tank. World units are layout units of the PhET wave area (500 x 500, y up in the
// stage frames below). The surface is the model's own lattice, read every frame: vertex heights (water) and colours come
// straight from lattice.getInterpolatedValue, the barrier from the model's slit numbers (derive.mjs), the light screen from the
// model's intensity samples, the sound particles and water drops from the model's lists. Nothing here writes the model.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, BufferGeometry, BufferAttribute, DataTexture,
  SphereGeometry, PlaneGeometry, BoxGeometry, BackSide, SRGBColorSpace, PMREMGenerator, VSMShadowMap, PCFShadowMap,
  MathUtils, DoubleSide, CylinderGeometry, Box3, Vector3, RGBAFormat, UnsignedByteType, LinearFilter, Shape, ExtrudeGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { barrierGeometry } from './derive.mjs';
import { latticeShade, screenBrightness, screenSmooth, cellCentre, WATER_RELIEF_PER_AMPLITUDE } from './shading.mjs';

const AREA = 500, NC = 111, DAMP = 20, G = NC + 2;       // wave area side, visible lattice cells, damping cells, grid vertices per side (cell centres + 2 border rows)
const Z_FLOOR = -30;                                      // tank floor (layout units below the water plane z = 0)
const HANDLE_Z = 10;                                      // the barrier's handle tab reaches over the low south frame at this height
const BAR_Z1 = 18;                                          // barrier top (the foot stands on the tank floor in water, on the slab for sound and light)
const RIM = 5;                                            // frame thickness
const SIDE_TILT = 82 * Math.PI / 180;                     // water "side view": the tank turns this far about its centre line
const SCENES = [ 'water', 'sound', 'light' ];
const ease = t => ( t < 0.5 ? 4 * t * t * t : 1 - Math.pow( -2 * t + 2, 3 ) / 2 ); // twixt CUBIC_IN_OUT, the curve PhET uses for its own rotation

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      water: C( T.physics.water ), glass: C( T.physics.glass ), insulator: C( T.physics.insulator ), positive: C( T.physics.positive ), forceA: C( T.physics.forceA ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ), accent: C( T.controlActive ),
      text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor ), surface: C( T.surface )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const screenIndex = kit.screenIndex;
    const hasBarrier = screenIndex === 2, hasParticles = screenIndex !== 2;
    const Z_TOP = hasBarrier ? BAR_Z1 : 38; // rim top: crests next to a point source reach about 40 units; plane waves on the Slits screen about 8 (barrier and frame are as high as the barrier: no taller, so their 3D outline stays near the 2D shape the press goes to)

    // ---- the model, read only (arrays and lists cannot go through kit.read, which hands out plain numbers) -------------
    const simObj = window.phet.joist.sim;
    const model = ( simObj.simScreens || simObj.screens.filter( s => s !== simObj.homeScreen ) )[ screenIndex ].model;
    const scenes = { water: model.waterScene, sound: model.soundScene, light: model.lightScene };
    const sceneKey = () => ( model.sceneProperty.value === scenes.water ? 'water' : model.sceneProperty.value === scenes.sound ? 'sound' : 'light' );
    const waveArea = kit.node( 'waveArea' );

    // ---- environment, light rig (restored on dispose) ----------------------------------------------------------------
    const { renderer, scene: kitScene } = kit;
    const rig = [];
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    kitScene.environment = envTarget.texture;
    kitScene.environmentIntensity = 0.45;
    pm.dispose();
    renderer.shadowMap.type = VSMShadowMap;
    renderer.shadowMap.needsUpdate = true;
    for ( const l of Object.values( kit.lights ) ) {
      if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.3; }
      else if ( l.isDirectionalLight ) { rig.push( [ l, l.intensity, l.position.clone() ] ); l.intensity *= l.castShadow ? 0.9 : 0.45; if ( l.castShadow ) { l.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); l.shadow.radius = 7; l.shadow.blurSamples = 16; l.shadow.bias = -0.0004; } }
    }

    // ---- materials -------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      // acrylic tank walls: see-through, so the water body and the slits can be watched from the side
      frame: phys( C( T.scene.material.glass.color ), { metalness: 0, roughness: 0.05, transparent: true, opacity: T.scene.material.glass.opacity, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, depthWrite: false } ),
      skirt: own( new MeshStandardMaterial( { color: col.water, roughness: 0.1, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, envMapIntensity: 0.8 } ) ),
      waterBlock: phys( col.water.clone().multiplyScalar( 0.5 ), { roughness: 0.25, clearcoat: 0.6, envMapIntensity: 0.6 } ),
      soundBlock: phys( col.plastic, { roughness: 0.5, clearcoat: 0.5, envMapIntensity: 0.6 } ),
      lightBlock: phys( col.rubber, { roughness: 0.4, clearcoat: 0.7, envMapIntensity: 0.6 } ),
      barrier: phys( col.insulator, { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.7 } ),
      handle: phys( col.forceA, { roughness: 0.4, clearcoat: 0.6, envMapIntensity: 0.7 } ),
      water: own( new MeshStandardMaterial( { color: col.surface, vertexColors: true, roughness: 0.08, metalness: 0, envMapIntensity: 1.3 } ) ),
      field: own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false } ) ),
      drop: phys( col.water, { roughness: 0.05, clearcoat: 1, envMapIntensity: 1.3 } ),
      grain: phys( col.plastic, { roughness: 0.4, clearcoat: 0.5 } ),
      grainRed: phys( col.positive, { roughness: 0.4, clearcoat: 0.5 } ),
      screenBlock: phys( col.plastic, { roughness: 0.55, clearcoat: 0.3 } ),
      screenFace: own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( own( geo ), m ) ); o.position.set( x, y, z ); parent.add( o ); return o; };

    // ---- frames: the wave area node's matrix, then a y-up stage in area units ------------------------------------------
    const areaRoot = new Group(); kit.follow( areaRoot, 'waveArea' );
    const stage = new Group(); stage.matrixAutoUpdate = false; stage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); areaRoot.add( stage );
    // the tank turns about its centre line for the water side view; everything of the tank lives in `plate`
    const tiltOuter = new Group(); tiltOuter.position.set( 0, -AREA / 2, 0 ); stage.add( tiltOuter );
    const plate = new Group(); plate.position.set( 0, AREA / 2, 0 ); tiltOuter.add( plate );

    // ---- seamless studio: gradient sphere behind everything, soft contact shadow on an invisible bench ----------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    { const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000 / 0.5, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) ); }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const bench = new Mesh( own( new PlaneGeometry( 3400, 2600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    bench.position.set( AREA / 2, -AREA / 2, Z_FLOOR - 0.5 ); bench.receiveShadow = true; bench.userData.noPick = true; stage.add( bench );

    // ---- the tank: base block, frame ---------------------------------------------------------------------------------------
    // sound and light: a solid slab up to just under the flat sheet; water: only a floor slab, the water itself is the surface plus its skirts
    const block = mesh( new BoxGeometry( AREA, AREA, 1 ), mat.waterBlock, plate, AREA / 2, -AREA / 2, 0 );
    block.castShadow = true; block.name = 'block';
    const FLOOR_SLAB = 3, SHEET_TOP = -0.4;
    const setBlock = water => { const top = water ? Z_FLOOR + FLOOR_SLAB : SHEET_TOP, th = top - Z_FLOOR; block.scale.z = th; block.position.z = Z_FLOOR + th / 2; };
    const rims = [];
    const rimBox = ( x0, y0, x1, y1, z0, z1 ) => { const g = new RoundedBoxGeometry( x1 - x0, y1 - y0, z1 - z0, 3, 1.2 ); const w = mesh( g, mat.frame, plate, ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); w.castShadow = false; w.renderOrder = 3; w.name = 'rim'; rims.push( w ); return w; };
    const southTop = hasBarrier ? -8 : Z_TOP; // the barrier's handle reaches over the south frame on the Slits screen, so that side stays low there
    rimBox( -RIM, 0, AREA + RIM, RIM, Z_FLOOR, Z_TOP );                    // north
    rimBox( -RIM, -AREA - RIM, AREA + RIM, -AREA, Z_FLOOR, southTop );     // south
    rimBox( -RIM, -AREA, 0, 0, Z_FLOOR, Z_TOP );                           // west
    rimBox( AREA, -AREA, AREA + RIM, 0, Z_FLOOR, Z_TOP );                  // east

    // ---- the wave surface: one displaced grid, vertices at lattice cell centres plus a border row to the area edge ------
    const xsGrid = new Float32Array( G );
    xsGrid[ 0 ] = 0; for ( let k = 1; k <= NC; k++ ) { xsGrid[ k ] = cellCentre( k - 1, NC, AREA ); } xsGrid[ G - 1 ] = AREA;
    const pos = new Float32Array( G * G * 3 ), nor = new Float32Array( G * G * 3 ), colr = new Float32Array( G * G * 3 );
    for ( let r = 0; r < G; r++ ) { for ( let c = 0; c < G; c++ ) { const i = ( r * G + c ) * 3; pos[ i ] = xsGrid[ c ]; pos[ i + 1 ] = -xsGrid[ r ]; pos[ i + 2 ] = 0; nor[ i + 2 ] = 1; } }
    const index = new Uint16Array( ( G - 1 ) * ( G - 1 ) * 6 );
    { let q = 0; for ( let r = 0; r < G - 1; r++ ) { for ( let c = 0; c < G - 1; c++ ) { const a = r * G + c, b = a + 1, d = a + G, e = d + 1; index.set( [ a, d, b, b, d, e ], q ); q += 6; } } }
    const surfGeo = own( new BufferGeometry() );
    surfGeo.setAttribute( 'position', new BufferAttribute( pos, 3 ).setUsage( 35048 ) );
    surfGeo.setAttribute( 'normal', new BufferAttribute( nor, 3 ).setUsage( 35048 ) );
    surfGeo.setAttribute( 'color', new BufferAttribute( colr, 3 ).setUsage( 35048 ) );
    surfGeo.setIndex( new BufferAttribute( index, 1 ) );
    const surface = shadowed( new Mesh( surfGeo, mat.water ), false, true ); surface.frustumCulled = false; plate.add( surface );
    // water skirts: the four sides of the water body from the surface's edge row down to the tank floor (the surface edge moves, so the top follows it)
    const SK = 0.25; // inset from the frame's inner face (no shared plane)
    const skPos = new Float32Array( 4 * 2 * G * 3 ), skNor = new Float32Array( 4 * 2 * G * 3 ), skIdx = new Uint16Array( 4 * ( G - 1 ) * 6 );
    const skirtEdges = [ // [ x of column c or row r -> point, inward normal ]
      { at: i => [ xsGrid[ i ], -SK ], edge: i => i, n: [ 0, -1 ] },                 // north (row 0)
      { at: i => [ xsGrid[ i ], -AREA + SK ], edge: i => ( G - 1 ) * G + i, n: [ 0, 1 ] }, // south (row G-1)
      { at: i => [ SK, -xsGrid[ i ] ], edge: i => i * G, n: [ 1, 0 ] },                // west (col 0)
      { at: i => [ AREA - SK, -xsGrid[ i ] ], edge: i => i * G + G - 1, n: [ -1, 0 ] } // east (col G-1)
    ];
    skirtEdges.forEach( ( e, q ) => { for ( let i = 0; i < G; i++ ) { for ( let t = 0; t < 2; t++ ) { const v = ( q * 2 * G + i * 2 + t ) * 3; const [ x, y ] = e.at( i ); skPos[ v ] = x; skPos[ v + 1 ] = y; skPos[ v + 2 ] = t ? Z_FLOOR + 3 : 0; skNor[ v ] = e.n[ 0 ]; skNor[ v + 1 ] = e.n[ 1 ]; } }
      for ( let i = 0; i < G - 1; i++ ) { const a = q * 2 * G + i * 2, k = ( q * ( G - 1 ) + i ) * 6; skIdx.set( q % 2 === 0 ? [ a, a + 1, a + 2, a + 2, a + 1, a + 3 ] : [ a, a + 2, a + 1, a + 1, a + 2, a + 3 ], k ); } } );
    const skGeo = own( new BufferGeometry() );
    skGeo.setAttribute( 'position', new BufferAttribute( skPos, 3 ).setUsage( 35048 ) ); skGeo.setAttribute( 'normal', new BufferAttribute( skNor, 3 ) ); skGeo.setIndex( new BufferAttribute( skIdx, 1 ) );
    const skirt = shadowed( new Mesh( skGeo, mat.skirt ), false, false ); skirt.frustumCulled = false; plate.add( skirt );
    const vals = new Float32Array( NC * NC ), seen = new Uint8Array( NC * NC );

    // colour tables: shade -> linear rgb (water: the token water colour dimmed by the shade; sound: grey; light: the lattice node's own base colour)
    const LUT_N = 1024, lut = new Float32Array( LUT_N * 3 ), lutKey = { key: '' };
    const tmpC = new Color();
    const buildLut = ( key, r, g, b, mode ) => {
      if ( lutKey.key === key ) { return; }
      lutKey.key = key;
      for ( let i = 0; i < LUT_N; i++ ) {
        const s = i / ( LUT_N - 1 );
        if ( mode === 'water' ) { const f = 0.45 + 0.75 * s; tmpC.copy( col.water ).multiplyScalar( f ); }
        else { tmpC.setRGB( r / 255 * s, g / 255 * s, b / 255 * s, SRGBColorSpace ); }
        lut[ i * 3 ] = tmpC.r; lut[ i * 3 + 1 ] = tmpC.g; lut[ i * 3 + 2 ] = tmpC.b;
      }
    };
    const latticeLight = kit.node( 'latticeLight' ); // the sim's own light-scene lattice canvas: its baseColor follows the frequency (VisibleColor)
    let relief = 0, peak = 0;
    // the lattice tells when it changed (every model step, a cleared lattice, a moved barrier); a paused sim then costs no re-read
    let dirty = true, lastKey = '', lastColor = '';
    const onChanged = () => { dirty = true; };
    for ( const key of SCENES ) { scenes[ key ].lattice.changedEmitter.addListener( onChanged ); }

    function updateSurface( key ) {
      const lat = scenes[ key ].lattice;
      const water = key === 'water', light = key === 'light';
      relief = water ? WATER_RELIEF_PER_AMPLITUDE : 0;
      let k = 0;
      for ( let r = 0; r < NC; r++ ) { for ( let c = 0; c < NC; c++ ) { vals[ k ] = lat.getInterpolatedValue( c + DAMP, r + DAMP ); seen[ k ] = light && !lat.hasCellBeenVisited( c + DAMP, r + DAMP ) ? 0 : 1; k++; } }
      if ( water ) { buildLut( 'water', 0, 0, 0, 'water' ); }
      else if ( light ) { const b = latticeLight.baseColor; buildLut( `light${b.red},${b.green},${b.blue}`, b.red, b.green, b.blue, 'rgb' ); }
      else { buildLut( 'sound', 255, 255, 255, 'rgb' ); }
      peak = 0;
      for ( let r = 0; r < G; r++ ) {
        const sr = Math.min( NC - 1, Math.max( 0, r - 1 ) );
        for ( let c = 0; c < G; c++ ) {
          const sc = Math.min( NC - 1, Math.max( 0, c - 1 ) ), v = vals[ sr * NC + sc ], i = r * G + c;
          const z = relief * v; pos[ i * 3 + 2 ] = z; if ( Math.abs( z ) > peak ) { peak = Math.abs( z ); }
          const shade = seen[ sr * NC + sc ] ? latticeShade( v ) : 0, li = Math.round( shade * ( LUT_N - 1 ) ) * 3;
          colr[ i * 3 ] = lut[ li ]; colr[ i * 3 + 1 ] = lut[ li + 1 ]; colr[ i * 3 + 2 ] = lut[ li + 2 ];
        }
      }
      if ( water ) { // normals from the heights (central differences on the true, uneven grid)
        for ( let r = 0; r < G; r++ ) {
          const r0 = Math.max( 0, r - 1 ), r1 = Math.min( G - 1, r + 1 );
          for ( let c = 0; c < G; c++ ) {
            const c0 = Math.max( 0, c - 1 ), c1 = Math.min( G - 1, c + 1 ), i = r * G + c;
            const dzdx = ( pos[ ( r * G + c1 ) * 3 + 2 ] - pos[ ( r * G + c0 ) * 3 + 2 ] ) / ( xsGrid[ c1 ] - xsGrid[ c0 ] );
            const dzdyDown = ( pos[ ( r1 * G + c ) * 3 + 2 ] - pos[ ( r0 * G + c ) * 3 + 2 ] ) / ( xsGrid[ r1 ] - xsGrid[ r0 ] ); // rows run down the screen
            const nx = -dzdx, ny = dzdyDown, il = 1 / Math.hypot( nx, ny, 1 ); // y up = -row, so -dz/dy_up = +dz/drow
            nor[ i * 3 ] = nx * il; nor[ i * 3 + 1 ] = ny * il; nor[ i * 3 + 2 ] = il;
          }
        }
        surfGeo.attributes.normal.needsUpdate = true;
      }
      surfGeo.attributes.position.needsUpdate = true; surfGeo.attributes.color.needsUpdate = true;
      if ( water ) { skirtEdges.forEach( ( e, q ) => { for ( let i = 0; i < G; i++ ) { skPos[ ( q * 2 * G + i * 2 ) * 3 + 2 ] = pos[ e.edge( i ) * 3 + 2 ]; } } ); skGeo.attributes.position.needsUpdate = true; }
    }

    // ---- barrier (Slits screen): one 3D barrier per scene, each follows its own scene's model numbers -----------------------
    const barriers = [];
    if ( hasBarrier ) {
      const boxGeo = own( new BoxGeometry( 1, 1, 1 ) );
      const arrow = new Shape(); // ArrowNode( 0, 0, 56, 0, { doubleHead, headHeight 18, headWidth 18, tailWidth 8 } ) outline
      arrow.moveTo( -28, 0 ); arrow.lineTo( -10, 9 ); arrow.lineTo( -10, 4 ); arrow.lineTo( 10, 4 ); arrow.lineTo( 10, 9 ); arrow.lineTo( 28, 0 ); arrow.lineTo( 10, -9 ); arrow.lineTo( 10, -4 ); arrow.lineTo( -10, -4 ); arrow.lineTo( -10, -9 ); arrow.closePath();
      const arrowGeo = own( new ExtrudeGeometry( arrow, { depth: 4, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 2 } ) );
      for ( const s of SCENES ) {
        const g = new Group(); g.name = `barrier-${s}`; plate.add( g );
        const parts = [ 0, 1, 2 ].map( i => { const m = shadowed( new Mesh( boxGeo, mat.barrier ) ); m.name = `seg${i}`; g.add( m ); return m; } );
        const neck = shadowed( new Mesh( boxGeo, mat.barrier ) ); neck.name = 'neck'; g.add( neck );
        const handle = shadowed( new Mesh( arrowGeo, mat.handle ) ); handle.name = 'handle'; handle.position.set( 0, -511, HANDLE_Z ); g.add( handle );
        const tag = new Group(); g.add( tag );
        barriers.push( { s, g, parts, neck, handle, tag, gap: 0 } );
      }
    }
    function updateBarriers( key ) {
      for ( const b of barriers ) {
        const type = kit.read( `${b.s}BarrierType` );
        const geo = barrierGeometry( { type, slitWidth: kit.read( `${b.s}SlitWidth` ), slitSeparation: kit.read( `${b.s}SlitSep` ), waveAreaWidth: kit.read( `${b.s}Area` ), latticeX: kit.read( `${b.s}BarrierX` ) } );
        b.gap = geo.gap;
        b.g.visible = b.s === key && type !== 'NO_BARRIER';
        b.g.position.set( geo.x + geo.width / 2, 0, 0 );
        b.parts.forEach( ( m, i ) => {
          const seg = geo.segments[ i ], len = seg ? seg.y1 - seg.y0 : 0;
          m.visible = len > 0.01;
          if ( m.visible ) { const z0 = b.s === 'water' ? Z_FLOOR + FLOOR_SLAB : SHEET_TOP; m.scale.set( geo.width, len, BAR_Z1 - z0 ); m.position.set( 0, -( seg.y0 + len / 2 ), ( BAR_Z1 + z0 ) / 2 ); }
        } );
        b.neck.scale.set( geo.width, 6.4, 4.8 ); b.neck.position.set( 0, -AREA - 3.2, HANDLE_Z + 2.4 ); // joins the barrier's end (y 500) to the handle's tail (its top edge at y 506.4) over the south frame
        b.handle.position.set( 0, -511, HANDLE_Z );
      }
    }
    // register: position and visibility rows of V13 per scene; the barrier of the scene on screen is the grabbable one.
    // The anchor is the lower right corner of the hidden 2D node's bounds: the handle arrow (56 x 18) plus the ~1 unit black outline PhET's ArrowNode draws around it
    for ( const b of barriers ) {
      const S = b.s[ 0 ].toUpperCase() + b.s.slice( 1 );
      kit.register( `barrier${S}`, b.g, { anchor: [ 29.1, -521.7, 0 ], draggable: true, node: `barrier${S}2d`, value: () => b.gap } );
      kit.register( `barrier${S}Shown`, b.tag, { anchor: [ 0, 0, 0 ] } );
    }

    // ---- sound particles (positions straight from the model), water drops -------------------------------------------------
    const particles = new Group(); plate.add( particles );
    let grayMesh = null, redMesh = null, grayIdx = [], redIdx = [];
    if ( hasParticles ) {
      const list = scenes.sound.soundParticles || [];
      list.forEach( ( p, i ) => ( p.i % 4 === 2 && p.j % 4 === 2 ? redIdx : grayIdx ).push( i ) );
      const sg = own( new SphereGeometry( 2.3, 10, 8 ) );
      grayMesh = kit.instances( sg, mat.grain, Math.max( 1, grayIdx.length ) ); redMesh = kit.instances( sg, mat.grainRed, Math.max( 1, redIdx.length ) );
      grayMesh.castShadow = redMesh.castShadow = false;
      particles.add( grayMesh, redMesh );
    }
    const dropsGroup = new Group(); plate.add( dropsGroup );
    const dropMeshes = [ 0, 1, 2, 3 ].map( () => { const m = shadowed( new Mesh( own( new SphereGeometry( 1, 16, 12 ) ), mat.drop ), false, false ); dropsGroup.add( m ); return m; } );
    const DROP_X = cellCentre( 25 + 0.5 - DAMP - 0.5, NC, AREA ); // POINT_SOURCE_HORIZONTAL_COORDINATE + 0.5 cell, from the area's left edge
    let shearK = 1;

    // ---- light screen: a block standing on the bench where the sim's own (hidden) screen node is, top painted from the intensity samples
    const screenRoot = new Group(); kit.follow( screenRoot, 'lightScreen2d' );
    const screenStage = new Group(); screenStage.matrixAutoUpdate = false; screenStage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); screenRoot.add( screenStage );
    const SW = 100, SH = NC * 5; // CANVAS_WIDTH and the lattice canvas height in the node's own units
    // the block stands only beyond the tank frame (the part of the picture over the tank is a flat decal), so nothing of it passes through the frame
    const lightScreenNode = kit.node( 'lightScreen2d' );
    const V2 = waveArea.translation.constructor;
    const at = lx => waveArea.globalToLocalPoint( lightScreenNode.localToGlobalPoint( new V2( lx, 0 ) ) );
    const stripScale = ( at( SW ).x - at( 0 ).x ) / SW, lx1 = Math.min( SW - 1, Math.max( 0, ( AREA + RIM - at( 0 ).x ) / stripScale ) );
    mesh( new BoxGeometry( SW - lx1, SH, -Z_FLOOR / stripScale ), mat.screenBlock, screenStage, ( SW + lx1 ) / 2, -SH / 2, Z_FLOOR / stripScale / 2 );
    const stripData = new Uint8Array( NC * 4 );
    const stripTex = own( new DataTexture( stripData, 1, NC, RGBAFormat, UnsignedByteType ) ); stripTex.colorSpace = SRGBColorSpace; stripTex.magFilter = LinearFilter; stripTex.minFilter = LinearFilter; stripTex.needsUpdate = true;
    mat.screenFace.map = stripTex;
    const face = new Mesh( own( new PlaneGeometry( SW, SH ) ), mat.screenFace ); face.position.set( SW / 2, -SH / 2, 0.05 ); screenStage.add( face );
    const intensityOf = scenes.light.intensitySample;
    function updateScreen() {
      const I = intensityOf.getIntensityValues(), n = I.length;
      const win = lightScreenNode.lightScreenAveragingWindowSize, piece = lightScreenNode.piecewiseLinearBrightness, b = lightScreenNode.baseColor;
      for ( let k = 0; k < NC; k++ ) {
        const br = screenBrightness( screenSmooth( I, Math.min( k, n - 1 ), win ), piece ), row = NC - 1 - k; // texture row 0 is the bottom edge
        stripData[ row * 4 ] = Math.round( b.red * br ); stripData[ row * 4 + 1 ] = Math.round( b.green * br ); stripData[ row * 4 + 2 ] = Math.round( b.blue * br ); stripData[ row * 4 + 3 ] = 255;
      }
      stripTex.needsUpdate = true;
    }

    // ---- sources, drawn in 「돌려 보기」 only (in 「고정」 the sim's own generator art, with its on/off button, stays on top and these are hidden) ----
    const emitters = new Group(); plate.add( emitters );
    const box = new Box3(), corner = new Vector3();
    // nothing is ever cut by the camera's near plane: a part whose bounding box would come within 25 % of it is left out for those frames (the camera can be turned to stand beside the tank)
    const tooClose = obj => {
      const cam = kit.camera; cam.updateMatrixWorld();
      obj.updateWorldMatrix( true, true ); box.setFromObject( obj );
      for ( let i = 0; i < 8; i++ ) {
        corner.set( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).applyMatrix4( cam.matrixWorldInverse );
        if ( -corner.z < cam.near * 1.25 ) { return true; }
      }
      return false;
    };
    const chrome = phys( col.metal, { metalness: 1, roughness: 0.2, clearcoat: 0.3, envMapIntensity: 1.1 } );
    const tipMat = own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) );
    const holders = {}; // scene key -> { group, srcs: [ Group, Group ] } (point sources) or { group } (plane)
    const cyl = ( r0, r1, len, m, parent, x, y, z, axis ) => { const o = mesh( new CylinderGeometry( r0, r1, len, 20 ), m, parent, x, y, z ); if ( axis === 'x' ) { o.rotation.z = -Math.PI / 2; } else if ( axis === 'z' ) { o.rotation.x = Math.PI / 2; } return o; };
    for ( const key of SCENES ) {
      const group = new Group(); emitters.add( group );
      const srcs = [];
      if ( hasBarrier ) { // plane wave generator: a long bar along the left frame
        if ( key === 'light' ) { cyl( 26, 26, AREA + 20, chrome, group, -32, -AREA / 2, 10, 'y' ); const tip = mesh( new BoxGeometry( 2, AREA, 40 ), tipMat, group, -5.5, -AREA / 2, 10 ); tip.castShadow = false; }
        else { cyl( 26, 26, AREA + 20, key === 'water' ? chrome : mat.grain, group, -32, -AREA / 2, 10, 'y' ); }
      }
      else {
        for ( let i = 0; i < 2; i++ ) {
          const src = new Group(); group.add( src ); srcs.push( src );
          if ( key === 'water' ) { // faucet over the source cell: horizontal pipe, elbow, nozzle (above the drop's start height)
            cyl( 7.5, 7.5, 110, chrome, src, DROP_X - 55, 0, 145, 'x' ); mesh( new SphereGeometry( 7.5, 16, 12 ), chrome, src, DROP_X, 0, 145 );
            cyl( 6, 6, 16, chrome, src, DROP_X, 0, 136, 'z' ); cyl( 7.5, 7.5, 4, chrome, src, DROP_X, 0, 128, 'z' );
            // the supply side (PhET's pipe runs off the screen): a rounded elbow at the far end and a riser down to a floor flange on the bench, so the pipe is held, never a cut end in mid-air
            const PX = DROP_X - 110;
            mesh( new SphereGeometry( 7.5, 16, 12 ), chrome, src, PX, 0, 145 );
            cyl( 7.5, 7.5, 145 - Z_FLOOR, chrome, src, PX, 0, ( 145 + Z_FLOOR ) / 2, 'z' );
            cyl( 14, 15, 3, chrome, src, PX, 0, Z_FLOOR + 1.5, 'z' );
          }
          else if ( key === 'sound' ) { // speaker: housing and cone facing the tank
            mesh( new RoundedBoxGeometry( 34, 30, 30, 3, 3 ), mat.grain, src, -23, 0, 15 );
            cyl( 9, 20, 16, chrome, src, -14, 0, 15, 'x' ); // wide end toward the tank
          }
          else { // laser: barrel and glowing tip
            cyl( 10, 10, 84, chrome, src, -48, 0, 14, 'x' ); const tip = mesh( new SphereGeometry( 5.5, 14, 10 ), tipMat, src, -5.5, 0, 14 ); tip.castShadow = false;
          }
        }
      }
      holders[ key ] = { group, srcs };
    }
    kit.register( 'emitters', emitters, { anchor: [ 0, 0, 0 ] } );

    // ---- registered tags: plate corners and centre (V13 compares them with the 2D wave area node), drops, particles, screen ----
    const tagAt = ( id, x, y ) => { const t = new Group(); t.position.set( x, y, 0 ); plate.add( t ); kit.register( id, t, { anchor: [ 0, 0, 0 ] } ); return t; };
    tagAt( 'plate', AREA / 2, -AREA / 2 ); tagAt( 'plateTL', 0, 0 ); tagAt( 'plateBR', AREA, -AREA );
    kit.register( 'drops', dropsGroup, { anchor: [ 0, 0, 0 ] } );
    if ( hasParticles ) { kit.register( 'soundParticles', particles, { anchor: [ 0, 0, 0 ] } ); }
    kit.register( 'lightScreen', screenRoot, { anchor: [ 0, 0, 0 ] } );

    const soundLayer = hasParticles ? kit.node( 'soundLayer' ) : null;
    const dropLayer = kit.node( 'dropLayer' );
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const key = sceneKey();
        { const bc = latticeLight.baseColor, ck = `${bc.red},${bc.green},${bc.blue}`; if ( ck !== lastColor ) { lastColor = ck; dirty = true; } } // frequency slider while paused
        if ( dirty || key !== lastKey ) { updateSurface( key ); dirty = false; lastKey = key; }
        surface.material = key === 'water' ? mat.water : mat.field;
        block.material = key === 'water' ? mat.waterBlock : key === 'sound' ? mat.soundBlock : mat.lightBlock;
        setBlock( key === 'water' ); skirt.visible = key === 'water';
        if ( hasBarrier ) { updateBarriers( key ); }
        // water side view: the tank turns about its centre line with the model's rotation amount (the radio's own animation)
        const tilt = key === 'water' ? ease( k.read( 'rotation' ) || 0 ) : 0;
        tiltOuter.rotation.x = -SIDE_TILT * tilt; tiltOuter.updateMatrix();
        // sound particles
        particles.visible = hasParticles && key === 'sound' && !!soundLayer && soundLayer.visible;
        if ( particles.visible ) {
          const list = scenes.sound.soundParticles, kx = AREA / scenes.sound.waveAreaWidth;
          grayMesh.count = grayIdx.length; redMesh.count = redIdx.length;
          grayIdx.forEach( ( pi, j ) => { const p = list[ pi ]; kit.setInstance( grayMesh, j, p.x * kx, -p.y * kx, 2.3 ); } );
          redIdx.forEach( ( pi, j ) => { const p = list[ pi ]; kit.setInstance( redMesh, j, p.x * kx, -p.y * kx, 2.3 ); } );
        }
        // water drops: x, height and side from the model; in 「고정」 the height is drawn up the page like PhET's art does (oblique), in the other views it is true height
        const wantShear = k.mode === 'fixed' ? 1 : 0;
        shearK += ( wantShear - shearK ) * Math.min( 1, dt * 9 );
        dropsGroup.visible = dropLayer.visible && key === 'water';
        const drops = scenes.water.waterDrops || [], wk = AREA / scenes.water.waveAreaWidth;
        dropMeshes.forEach( ( m, i ) => {
          const d = drops[ i ];
          m.visible = !!d && d.amplitude > 0 && !d.absorbed && d.startsOscillation;
          if ( !m.visible ) { return; }
          const r = 44 * MathUtils.lerp( 0.1, 0.3, d.amplitude / 8 ); // PhET scales the drop picture 0.1 .. 0.3 with the amplitude
          m.scale.setScalar( r );
          m.position.set( DROP_X, -AREA / 2 - d.sign * d.sourceSeparation / 2 * wk + shearK * ( 1 - tilt ) * d.y, d.y + r );
        } );
        { const b = latticeLight.baseColor; tipMat.color.setRGB( b.red / 255, b.green / 255, b.blue / 255, SRGBColorSpace ); } // laser tips glow in the light's own colour
        for ( const r of rims ) { r.visible = true; if ( tooClose( r ) ) { r.visible = false; } }
        // emitters: only in the turned views; point sources sit at the model's source separation (view units from the model's own numbers)
        const turned = k.mode === 'orbit';
        for ( const kk of SCENES ) {
          const h = holders[ kk ]; h.group.visible = turned && kk === key && tilt === 0;
          if ( h.group.visible && tooClose( h.group ) ) { h.group.visible = false; }
          if ( !hasBarrier ) {
            const two = screenIndex === 1, sep = two ? kit.read( `${kk}Sep` ) / kit.read( `${kk}Area` ) * AREA : 0;
            h.srcs.forEach( ( g, i ) => { g.visible = i === 0 || two; g.position.set( 0, -AREA / 2 + ( two ? ( i === 0 ? 1 : -1 ) * sep / 2 : 0 ), 0 ); } );
          }
        }
        // light screen follows the 2D node's own visibility (showScreen and light scene)
        screenRoot.visible = lightScreenNode.visible;
        if ( screenRoot.visible ) { updateScreen(); }
      },
      dispose() {
        for ( const key of SCENES ) { scenes[ key ].lattice.changedEmitter.removeListener( onChanged ); }
        renderer.shadowMap.type = PCFShadowMap; kitScene.environment = null; for ( const [ l, v, p ] of rig ) { l.intensity = v; if ( p ) { l.position.copy( p ); } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
