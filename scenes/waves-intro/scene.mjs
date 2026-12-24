// waves-intro as a real-time 3D wave tank, one medium per screen (Water, Sound, Light). World units are layout units of
// the PhET wave area (500 x 500, y up in the stage frames below). The surface is the model's own lattice: every frame the
// scene takes detached copies of the lattice matrices through kit.read and blends them exactly as
// Lattice.getInterpolatedValue does (field.mjs). Water heights use the declared display scale of derive.mjs (「개념도」),
// sound and light are flat sheets shaded by PhET's own LatticeCanvasNode rule, the light screen is painted from the
// model's intensity history, the sound particles and water drops come from the model's lists. Nothing here writes the model.
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, BufferGeometry, BufferAttribute, DataTexture,
  SphereGeometry, PlaneGeometry, BoxGeometry, BackSide, SRGBColorSpace, PMREMGenerator, VSMShadowMap,
  MathUtils, DoubleSide, CylinderGeometry, Box3, Vector3, RGBAFormat, UnsignedByteType, LinearFilter, ObjectSpaceNormalMap, HalfFloatType, DataUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { waterRelief } from './derive.mjs';
import { latticeIndex, interpolatedValue, cellVisited, lastMatrixIndex, latticeShade, intensityFromHistory, screenBrightness, screenSmooth, cellCentre } from './field.mjs';

const AREA = 500;                                         // wave area side (layout units)
const RIM = 5;                                            // frame thickness
const SIDE_TILT = 82 * Math.PI / 180;                     // water "side view": the tank turns this far about its centre line
const MEDIA = [ 'water', 'sound', 'light' ];              // screen index -> the one scene that screen's model has
const POINT_SOURCE_COLUMN = 25;                           // WaveInterferenceConstants.POINT_SOURCE_HORIZONTAL_COORDINATE (lattice column)
const PARTICLE_R = 5;                                     // sound particle radius: SoundParticleNode is a ShadedSphereNode of diameter 10 view units (drawn at scale 2 into a canvas painted at 1/2)
const ease = t => ( t < 0.5 ? 4 * t * t * t : 1 - Math.pow( -2 * t + 2, 3 ) / 2 ); // twixt CUBIC_IN_OUT, the curve PhET uses for its own rotation

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      water: C( T.physics.water ), positive: C( T.physics.positive ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), surface: C( T.surface )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const medium = MEDIA[ kit.screenIndex ];
    if ( !medium ) { throw new Error( `no medium for screen ${kit.screenIndex}` ); }
    const water = medium === 'water', sound = medium === 'sound', light = medium === 'light';

    // ---- lattice size from the model (151 x 151 with 20 damping cells on each side in this build) ----------------------
    const LW = kit.read( 'latW' ), LH = kit.read( 'latH' ), DAMP = kit.read( 'latDamp' );
    if ( ![ LW, LH, DAMP ].every( Number.isFinite ) || LW !== LH ) { throw new Error( 'lattice size not readable' ); }
    const NC = LW - 2 * DAMP, G = NC + 2; // visible cells per side, grid vertices per side (cell centres + a border row at each edge)
    // tank depth and rim top. Water: the model's lattice reaches +-9.6 at the source cell and +-3.4 on the area's edge at the largest
    // amplitude (scene-work relief-sweep: amplitude 10, 3 frequencies, continuous and pulse), i.e. +-33.6 / +-11.9 units of relief, so the
    // floor slab's top (-37) stays under the deepest trough and the rim (38) over the highest crest. Sound and light are flat sheets:
    // the frame stays flush with them (the particles sit on top of it).
    const Z_FLOOR = water ? -40 : -30;
    const Z_TOP = water ? 38 : 0;
    const SHEET_TOP = -0.4;

    // ---- environment, light rig (restored on dispose) ----------------------------------------------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const saved = { env: kit.scene.environment, envI: kit.scene.environmentIntensity, shadowType: kit.renderer.shadowMap.type, lights: [] };
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.45;
    kit.renderer.shadowMap.type = VSMShadowMap;
    kit.renderer.shadowMap.needsUpdate = true;
    const L = kit.lights;
    for ( const l of [ L.ambient, L.key, L.fill ] ) { if ( l ) { saved.lights.push( [ l, l.intensity, l.position.clone(), l.shadow ? [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] : null ] ); } }
    if ( L.ambient ) { L.ambient.intensity *= 0.3; }
    if ( L.fill ) { L.fill.intensity *= 0.45; }
    if ( L.key ) { L.key.intensity *= 0.9; L.key.position.set( -0.3, 1, 0.5 ).multiplyScalar( 600 ); if ( L.key.shadow ) { L.key.shadow.radius = 7; L.key.shadow.blurSamples = 16; L.key.shadow.bias = -0.0004; } }

    // ---- materials -------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      frame: phys( C( T.scene.material.glass.color ), { metalness: 0, roughness: 0.05, transparent: true, opacity: T.scene.material.glass.opacity, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, depthWrite: false } ),
      skirt: own( new MeshStandardMaterial( { color: col.water, roughness: 0.1, transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide, envMapIntensity: 0.8 } ) ),
      block: water ? phys( col.water.clone().multiplyScalar( 0.5 ), { roughness: 0.25, clearcoat: 0.6, envMapIntensity: 0.6 } )
                   : sound ? phys( col.plastic, { roughness: 0.5, clearcoat: 0.5, envMapIntensity: 0.6 } )
                   : phys( col.rubber, { roughness: 0.4, clearcoat: 0.7, envMapIntensity: 0.6 } ),
      // the surface colour is a texture of one texel per grid vertex, filtered bilinearly like PhET's own up-scaled lattice canvas (per-vertex
      // colours were interpolated across one diagonal of each cell and drew a sawtooth along every steep crest edge); the map is set below
      water: own( new MeshStandardMaterial( { color: col.surface, roughness: 0.08, metalness: 0, envMapIntensity: 1.3 } ) ),
      field: own( new MeshBasicMaterial( { toneMapped: false } ) ),
      blank: own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) ), // sound "particles only": PhET shows the plain wave area under the particles
      drop: phys( col.water, { roughness: 0.05, clearcoat: 1, envMapIntensity: 1.3 } ),
      grain: phys( col.plastic, { roughness: 0.4, clearcoat: 0.5 } ),
      grainRed: phys( col.positive, { roughness: 0.4, clearcoat: 0.5 } ),
      screenBlock: phys( col.plastic, { roughness: 0.55, clearcoat: 0.3 } ),
      screenFace: own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.2, clearcoat: 0.3, envMapIntensity: 1.1 } ),
      housing: phys( col.rubber, { roughness: 0.45, clearcoat: 0.4, envMapIntensity: 0.7 } ),
      tip: own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( own( geo ), m ) ); o.position.set( x, y, z ); parent.add( o ); return o; };
    const cyl = ( r0, r1, len, m, parent, x, y, z, axis ) => { const o = mesh( new CylinderGeometry( r0, r1, len, 24 ), m, parent, x, y, z ); if ( axis === 'x' ) { o.rotation.z = -Math.PI / 2; } else if ( axis === 'z' ) { o.rotation.x = Math.PI / 2; } return o; };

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
    const BENCH_Z = Z_FLOOR - 0.5;
    const bench = new Mesh( own( new PlaneGeometry( 3400, 2600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    bench.position.set( AREA / 2, -AREA / 2, BENCH_Z ); bench.receiveShadow = true; bench.userData.noPick = true; stage.add( bench );

    // ---- the tank: base block, frame ---------------------------------------------------------------------------------------
    // sound and light: a solid slab up to just under the flat sheet; water: only a floor slab, the water itself is the surface plus its skirts
    const FLOOR_SLAB = 3;
    const blockTop = water ? Z_FLOOR + FLOOR_SLAB : SHEET_TOP;
    const block = mesh( new BoxGeometry( AREA, AREA, blockTop - Z_FLOOR ), mat.block, plate, AREA / 2, -AREA / 2, ( blockTop + Z_FLOOR ) / 2 );
    block.name = 'block';
    const rims = [];
    const rimBox = ( x0, y0, x1, y1, z0, z1 ) => { const g = new RoundedBoxGeometry( x1 - x0, y1 - y0, z1 - z0, 3, 1.2 ); const w = mesh( g, mat.frame, plate, ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); w.castShadow = false; w.renderOrder = 3; w.name = 'rim'; rims.push( w ); return w; };
    rimBox( -RIM, 0, AREA + RIM, RIM, Z_FLOOR, Z_TOP );                    // north
    rimBox( -RIM, -AREA - RIM, AREA + RIM, -AREA, Z_FLOOR, Z_TOP );        // south
    rimBox( -RIM, -AREA, 0, 0, Z_FLOOR, Z_TOP );                           // west
    rimBox( AREA, -AREA, AREA + RIM, 0, Z_FLOOR, Z_TOP );                  // east

    // ---- the wave surface: one displaced grid, vertices at lattice cell centres plus a border row to the area edge ------
    const xsGrid = new Float32Array( G );
    xsGrid[ 0 ] = 0; for ( let k = 1; k <= NC; k++ ) { xsGrid[ k ] = cellCentre( k - 1, NC, AREA ); } xsGrid[ G - 1 ] = AREA;
    const pos = new Float32Array( G * G * 3 ), nor = new Float32Array( G * G * 3 ), uvs = new Float32Array( G * G * 2 );
    for ( let r = 0; r < G; r++ ) { for ( let c = 0; c < G; c++ ) { const i = ( r * G + c ) * 3; pos[ i ] = xsGrid[ c ]; pos[ i + 1 ] = -xsGrid[ r ]; pos[ i + 2 ] = 0; nor[ i + 2 ] = 1; uvs[ ( r * G + c ) * 2 ] = ( c + 0.5 ) / G; uvs[ ( r * G + c ) * 2 + 1 ] = ( r + 0.5 ) / G; } }
    // vertex (r, c) samples texel (r, c) at its centre: every grid cell is a rectangle in both position and uv, so the GPU's bilinear filter
    // blends its four corner shades with no diagonal seam
    const colr = new Uint8Array( G * G * 4 ).fill( 255 );
    const shadeTex = own( new DataTexture( colr, G, G, RGBAFormat, UnsignedByteType ) );
    shadeTex.colorSpace = SRGBColorSpace; shadeTex.magFilter = LinearFilter; shadeTex.minFilter = LinearFilter; shadeTex.generateMipmaps = false; shadeTex.needsUpdate = true;
    mat.water.map = shadeTex; mat.field.map = shadeTex;
    // the water's lighting normals travel the same way: one object-space normal per grid vertex in a texture (filtered bilinearly over the
    // rectangular cell), not a vertex attribute (the GPU interpolates attributes across one diagonal of each cell, which drew a sawtooth
    // along the steep crest edges next to the source even after the colour had moved to the texture)
    // half floats, not bytes: 8-bit normal steps on this mirror-like surface (roughness 0.08) drew a mottled reflection on the flatter stretches
    const normData = new Uint16Array( G * G * 4 ), HALF = { h0: DataUtils.toHalfFloat( 0.5 ), h1: DataUtils.toHalfFloat( 1 ) };
    for ( let i = 0; i < G * G; i++ ) { normData.set( [ HALF.h0, HALF.h0, HALF.h1, HALF.h1 ], i * 4 ); }
    const normTex = own( new DataTexture( normData, G, G, RGBAFormat, HalfFloatType ) );
    normTex.magFilter = LinearFilter; normTex.minFilter = LinearFilter; normTex.generateMipmaps = false; normTex.needsUpdate = true;
    mat.water.normalMap = normTex; mat.water.normalMapType = ObjectSpaceNormalMap;
    const index = new Uint16Array( ( G - 1 ) * ( G - 1 ) * 6 );
    { let q = 0; for ( let r = 0; r < G - 1; r++ ) { for ( let c = 0; c < G - 1; c++ ) { const a = r * G + c, b = a + 1, d = a + G, e = d + 1; index.set( [ a, d, b, b, d, e ], q ); q += 6; } } }
    const surfGeo = own( new BufferGeometry() );
    surfGeo.setAttribute( 'position', new BufferAttribute( pos, 3 ).setUsage( 35048 ) );
    surfGeo.setAttribute( 'normal', new BufferAttribute( nor, 3 ).setUsage( 35048 ) );
    surfGeo.setAttribute( 'uv', new BufferAttribute( uvs, 2 ) );
    surfGeo.setIndex( new BufferAttribute( index, 1 ) );
    const surface = shadowed( new Mesh( surfGeo, water ? mat.water : mat.field ), false, true ); surface.frustumCulled = false; surface.name = 'surface'; plate.add( surface );
    // water skirts: the four sides of the water body from the surface's edge row down to the floor slab (the top follows the moving edge)
    const SK = 0.25; // inset from the frame's inner face (no shared plane)
    const skPos = new Float32Array( 4 * 2 * G * 3 ), skNor = new Float32Array( 4 * 2 * G * 3 ), skIdx = new Uint16Array( 4 * ( G - 1 ) * 6 );
    const skirtEdges = [ // [ point of column c or row r, edge vertex of the surface grid, inward normal ]
      { at: i => [ xsGrid[ i ], -SK ], edge: i => i, n: [ 0, -1 ] },                 // north (row 0)
      { at: i => [ xsGrid[ i ], -AREA + SK ], edge: i => ( G - 1 ) * G + i, n: [ 0, 1 ] }, // south (row G-1)
      { at: i => [ SK, -xsGrid[ i ] ], edge: i => i * G, n: [ 1, 0 ] },                // west (col 0)
      { at: i => [ AREA - SK, -xsGrid[ i ] ], edge: i => i * G + G - 1, n: [ -1, 0 ] } // east (col G-1)
    ];
    skirtEdges.forEach( ( e, q ) => { for ( let i = 0; i < G; i++ ) { for ( let t = 0; t < 2; t++ ) { const v = ( q * 2 * G + i * 2 + t ) * 3; const [ x, y ] = e.at( i ); skPos[ v ] = x; skPos[ v + 1 ] = y; skPos[ v + 2 ] = t ? Z_FLOOR + FLOOR_SLAB : 0; skNor[ v ] = e.n[ 0 ]; skNor[ v + 1 ] = e.n[ 1 ]; } }
      for ( let i = 0; i < G - 1; i++ ) { const a = q * 2 * G + i * 2, k = ( q * ( G - 1 ) + i ) * 6; skIdx.set( q % 2 === 0 ? [ a, a + 1, a + 2, a + 2, a + 1, a + 3 ] : [ a, a + 2, a + 1, a + 1, a + 2, a + 3 ], k ); } } );
    const skGeo = own( new BufferGeometry() );
    skGeo.setAttribute( 'position', new BufferAttribute( skPos, 3 ).setUsage( 35048 ) ); skGeo.setAttribute( 'normal', new BufferAttribute( skNor, 3 ) ); skGeo.setIndex( new BufferAttribute( skIdx, 1 ) );
    const skirt = shadowed( new Mesh( skGeo, mat.skirt ), false, false ); skirt.frustumCulled = false; skirt.name = 'skirt'; skirt.visible = water; plate.add( skirt );
    const vals = new Float32Array( NC * NC ), seen = new Uint8Array( NC * NC );

    // colour tables: shade -> linear rgb (water: the token water colour dimmed by the shade; sound: grey; light: the lattice node's own base colour)
    const LUT_N = 1024, lut = new Uint8Array( LUT_N * 3 ), lutKey = { key: '' }; // sRGB bytes for the shade texture
    const tmpC = new Color(), rgbOut = { r: 0, g: 0, b: 0 };
    const buildLut = ( key, r, g, b, mode ) => {
      if ( lutKey.key === key ) { return; }
      lutKey.key = key;
      for ( let i = 0; i < LUT_N; i++ ) {
        const s = i / ( LUT_N - 1 );
        if ( mode === 'water' ) { tmpC.copy( col.water ).multiplyScalar( 0.45 + 0.75 * s ); }
        else { tmpC.setRGB( r / 255 * s, g / 255 * s, b / 255 * s, SRGBColorSpace ); }
        tmpC.getRGB( rgbOut, SRGBColorSpace );
        lut[ i * 3 ] = Math.round( MathUtils.clamp( rgbOut.r, 0, 1 ) * 255 ); lut[ i * 3 + 1 ] = Math.round( MathUtils.clamp( rgbOut.g, 0, 1 ) * 255 ); lut[ i * 3 + 2 ] = Math.round( MathUtils.clamp( rgbOut.b, 0, 1 ) * 255 );
      }
    };
    const latticeNode = kit.node( 'lattice' ); // the sim's own (hidden) lattice canvas: for light, its baseColor (VisibleColor of the frequency)
    const latticeToggle = kit.node( 'latticeToggle' ); // WavesScreenView.latticeNode: PhET switches its visibility (sound "particles only")
    let mask = null, visited = null, peak = 0;

    /** Copies of the model's lattice -> vals / seen. Returns false while the matrices are not readable. */
    function readLattice() {
      const idx = kit.read( 'latIdx' ), ratio = kit.read( 'latRatio' );
      if ( !Number.isInteger( idx ) || typeof ratio !== 'number' ) { return false; }
      const cur = kit.read( `latM${idx}` ), last = kit.read( `latM${lastMatrixIndex( idx )}` );
      mask = kit.read( 'latMask' ); // the allowed-cell mask changes while the sim runs (measured: cells near the source drop out of it), so it is copied with the values
      if ( light ) { visited = kit.read( 'latVisited' ); }
      if ( !cur || !last || !mask || ( light && !visited ) ) { return false; }
      let q = 0;
      for ( let r = 0; r < NC; r++ ) {
        for ( let c = 0; c < NC; c++ ) {
          const k = latticeIndex( c + DAMP, r + DAMP, LH );
          vals[ q ] = interpolatedValue( cur, last, mask, ratio, k );
          seen[ q ] = light && !cellVisited( visited, mask, k ) ? 0 : 1;
          q++;
        }
      }
      return true;
    }

    function updateSurface() {
      if ( water ) { buildLut( 'water', 0, 0, 0, 'water' ); }
      else if ( light ) { const b = latticeNode.baseColor; buildLut( `light${b.red},${b.green},${b.blue}`, b.red, b.green, b.blue, 'rgb' ); }
      else { buildLut( 'sound', 255, 255, 255, 'rgb' ); }
      peak = 0;
      for ( let r = 0; r < G; r++ ) {
        const sr = Math.min( NC - 1, Math.max( 0, r - 1 ) );
        for ( let c = 0; c < G; c++ ) {
          const sc = Math.min( NC - 1, Math.max( 0, c - 1 ) ), v = vals[ sr * NC + sc ], i = r * G + c;
          const z = water ? waterRelief( v ) : 0; pos[ i * 3 + 2 ] = z; if ( Math.abs( z ) > peak ) { peak = Math.abs( z ); }
          const shade = seen[ sr * NC + sc ] ? latticeShade( v ) : 0, li = Math.round( shade * ( LUT_N - 1 ) ) * 3;
          colr[ i * 4 ] = lut[ li ]; colr[ i * 4 + 1 ] = lut[ li + 1 ]; colr[ i * 4 + 2 ] = lut[ li + 2 ];
        }
      }
      if ( water ) { // normals from the heights (central differences on the true, uneven grid)
        for ( let r = 0; r < G; r++ ) {
          const r0 = Math.max( 0, r - 1 ), r1 = Math.min( G - 1, r + 1 );
          for ( let c = 0; c < G; c++ ) {
            const c0 = Math.max( 0, c - 1 ), c1 = Math.min( G - 1, c + 1 ), i = r * G + c;
            const dzdx = ( pos[ ( r * G + c1 ) * 3 + 2 ] - pos[ ( r * G + c0 ) * 3 + 2 ] ) / ( xsGrid[ c1 ] - xsGrid[ c0 ] );
            const dzdRow = ( pos[ ( r1 * G + c ) * 3 + 2 ] - pos[ ( r0 * G + c ) * 3 + 2 ] ) / ( xsGrid[ r1 ] - xsGrid[ r0 ] ); // rows run down the screen
            const nx = -dzdx, ny = dzdRow, il = 1 / Math.hypot( nx, ny, 1 ); // y up = -row, so -dz/dy_up = +dz/drow
            nor[ i * 3 ] = nx * il; nor[ i * 3 + 1 ] = ny * il; nor[ i * 3 + 2 ] = il;
            normData[ i * 4 ] = DataUtils.toHalfFloat( nx * il * 0.5 + 0.5 ); normData[ i * 4 + 1 ] = DataUtils.toHalfFloat( ny * il * 0.5 + 0.5 ); normData[ i * 4 + 2 ] = DataUtils.toHalfFloat( il * 0.5 + 0.5 );
          }
        }
        surfGeo.attributes.normal.needsUpdate = true; normTex.needsUpdate = true;
        skirtEdges.forEach( ( e, q ) => { for ( let i = 0; i < G; i++ ) { skPos[ ( q * 2 * G + i * 2 ) * 3 + 2 ] = pos[ e.edge( i ) * 3 + 2 ]; } } );
        skGeo.attributes.position.needsUpdate = true;
      }
      surfGeo.attributes.position.needsUpdate = true; shadeTex.needsUpdate = true;
    }

    // ---- sound particles (positions straight from the model's list) ------------------------------------------------------
    const particles = new Group(); plate.add( particles );
    let grayMesh = null, redMesh = null;
    const grayIdx = [], redIdx = [];
    if ( sound ) {
      const list = kit.read( 'particles' ) || [];
      list.forEach( ( p, i ) => ( p.i % 4 === 2 && p.j % 4 === 2 ? redIdx : grayIdx ).push( i ) ); // SoundParticleCanvasLayer: every 4th particle in both directions is red
      const sg = own( new SphereGeometry( PARTICLE_R, 16, 12 ) );
      grayMesh = kit.instances( sg, mat.grain, Math.max( 1, grayIdx.length ) ); redMesh = kit.instances( sg, mat.grainRed, Math.max( 1, redIdx.length ) );
      grayMesh.castShadow = redMesh.castShadow = false;
      grayMesh.name = redMesh.name = 'particles';
      particles.add( grayMesh, redMesh );
    }

    // ---- water drops ---------------------------------------------------------------------------------------------------
    const dropsGroup = new Group(); plate.add( dropsGroup );
    const dropMeshes = water ? [ 0, 1, 2, 3 ].map( () => { const m = shadowed( new Mesh( own( new SphereGeometry( 1, 16, 12 ) ), mat.drop ), false, false ); m.name = 'drop'; dropsGroup.add( m ); return m; } ) : [];
    const DROP_X = cellCentre( POINT_SOURCE_COLUMN - DAMP, NC, AREA ); // the source cell's centre from the area's left edge
    let shearK = 1;

    // ---- light screen: a block standing on the bench where the sim's own (hidden) screen node is, top painted from the intensity
    let screenRoot = null, screenStage = null, screenBlock = null, screenBoard = null, screenFace = null, lightScreenNode = null, stripData = null, stripTex = null;
    if ( light ) {
      screenRoot = new Group(); kit.follow( screenRoot, 'lightScreen2d' );
      screenStage = new Group(); screenStage.matrixAutoUpdate = false; screenStage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); screenRoot.add( screenStage );
      const SW = 100, SH = NC * 5; // LightScreenNode CANVAS_WIDTH and the lattice canvas height in the node's own units
      lightScreenNode = kit.node( 'lightScreen2d' );
      const waveArea = kit.node( 'waveArea' );
      const V2 = waveArea.translation.constructor;
      const at = lx => waveArea.globalToLocalPoint( lightScreenNode.localToGlobalPoint( new V2( lx, 0 ) ) );
      // the block stands only beyond the tank frame; the part of the screen over the tank (the 2D art overlaps the area there) is a thin board
      // lying just above the sheet and the frame, so nothing of the screen passes through the frame and its face never shares a plane with the sheet
      const stripScale = ( at( SW ).x - at( 0 ).x ) / SW, lx1 = Math.min( SW - 1, Math.max( 0, ( AREA + RIM - at( 0 ).x ) / stripScale ) );
      // unit depths: update() sets the z extents in area units (the screen node and the wave area carry different z scales)
      screenBlock = mesh( new BoxGeometry( SW - lx1, SH, 1 ), mat.screenBlock, screenStage, ( SW + lx1 ) / 2, -SH / 2, -0.5 ); screenBlock.name = 'screenBlock';
      if ( lx1 > 0.5 ) { screenBoard = mesh( new BoxGeometry( lx1, SH, 1 ), mat.screenBlock, screenStage, lx1 / 2, -SH / 2, 0.5 ); screenBoard.name = 'screenBlock'; }
      stripData = new Uint8Array( NC * 4 );
      stripTex = own( new DataTexture( stripData, 1, NC, RGBAFormat, UnsignedByteType ) ); stripTex.colorSpace = SRGBColorSpace; stripTex.magFilter = LinearFilter; stripTex.minFilter = LinearFilter; stripTex.needsUpdate = true;
      mat.screenFace.map = stripTex;
      mat.screenFace.polygonOffset = true; mat.screenFace.polygonOffsetFactor = -2; mat.screenFace.polygonOffsetUnits = -2; // the painted face over the board's top
      screenFace = new Mesh( own( new PlaneGeometry( SW, SH ) ), mat.screenFace ); screenFace.position.set( SW / 2, -SH / 2, 0 ); screenStage.add( screenFace );
    }
    let screenPeak = 0;
    function updateScreen() {
      const I = intensityFromHistory( kit.read( 'history' ) ), n = I.length;
      const win = lightScreenNode.lightScreenAveragingWindowSize, piece = lightScreenNode.piecewiseLinearBrightness, b = lightScreenNode.baseColor;
      screenPeak = 0;
      for ( let k = 0; k < NC; k++ ) {
        const br = n ? screenBrightness( screenSmooth( I, Math.min( k, n - 1 ), win ), piece ) : 0, row = NC - 1 - k; // texture row 0 is the bottom edge
        if ( br > screenPeak ) { screenPeak = br; }
        stripData[ row * 4 ] = Math.round( b.red * br ); stripData[ row * 4 + 1 ] = Math.round( b.green * br ); stripData[ row * 4 + 2 ] = Math.round( b.blue * br ); stripData[ row * 4 + 3 ] = 255;
      }
      stripTex.needsUpdate = true;
    }

    // ---- the source, drawn in 「돌려 보기」 only (in 「고정」 the sim's own generator art, with its on/off button, stays on top) ----
    // Every part stands outside the frame (x < -RIM) or above it, and every stand reaches down to the bench: no part floats or passes through the tank.
    const emitters = new Group(); plate.add( emitters );
    const src = new Group(); src.position.set( 0, -AREA / 2, 0 ); emitters.add( src ); // the single point source sits on the area's centre line
    const foot = x => { cyl( 9, 10, 2, mat.chrome, src, x, 0, Z_FLOOR + 1, 'z' ); }; // stands on the same table level as the tank (the shadow catcher lies 0.5 below)
    if ( water ) { // faucet over the source cell: horizontal pipe, elbow, nozzle (above the drop's start height); a riser carries it down to the bench
      const PZ = 155, X0 = DROP_X - 110; // the nozzle's lower end (PZ - 19) stays above the top of the largest drop at its start (100 + 2 x 15.4)
      cyl( 7.5, 7.5, DROP_X - X0, mat.chrome, src, ( X0 + DROP_X ) / 2, 0, PZ, 'x' ); mesh( new SphereGeometry( 7.5, 20, 14 ), mat.chrome, src, DROP_X, 0, PZ );
      cyl( 6, 6, 16, mat.chrome, src, DROP_X, 0, PZ - 9, 'z' ); cyl( 7.5, 7.5, 4, mat.chrome, src, DROP_X, 0, PZ - 17, 'z' );
      mesh( new SphereGeometry( 7.5, 20, 14 ), mat.chrome, src, X0, 0, PZ );
      cyl( 7.5, 7.5, PZ - Z_FLOOR - 2, mat.chrome, src, X0, 0, ( PZ + Z_FLOOR + 2 ) / 2, 'z' ); foot( X0 );
    }
    else if ( sound ) { // speaker: housing and cone facing the tank, on a post
      // the cone's wide end stops 1 unit outside the reach of a particle sitting on the area's west edge (x >= -PARTICLE_R)
      mesh( new RoundedBoxGeometry( 30, 30, 30, 3, 3 ), mat.housing, src, -31, 0, 18 );
      cyl( 8, 14, 10, mat.chrome, src, -PARTICLE_R - 6, 0, 18, 'x' );
      cyl( 3, 3, 3 - Z_FLOOR - 2, mat.chrome, src, -31, 0, ( 3 + Z_FLOOR + 2 ) / 2, 'z' ); foot( -31 );
    }
    else { // laser: barrel and glowing tip just above the frame, on a post
      cyl( 6, 6, 76, mat.chrome, src, -46, 0, 8, 'x' ); const tip = mesh( new SphereGeometry( 4, 16, 12 ), mat.tip, src, -6, 0, 8 ); tip.castShadow = false;
      cyl( 2.5, 2.5, 2 - Z_FLOOR - 2, mat.chrome, src, -46, 0, ( 2 + Z_FLOOR + 2 ) / 2, 'z' ); foot( -46 );
    }
    src.traverse( o => { if ( o.isMesh ) { o.name = 'emitter'; } } );
    kit.register( 'emitters', emitters, { anchor: [ 0, 0, 0 ] } );

    // nothing is ever cut by the camera's near plane: a part whose bounding box would come within 25 % of it is left out for those frames.
    const box = new Box3(), corner = new Vector3();
    const camera = () => kit.camera; // the camera 「고정」/「돌려 보기」 uses now (kit round 3), read only
    const tooClose = obj => {
      const cam = camera(); if ( !cam ) { return false; }
      cam.updateMatrixWorld();
      obj.updateWorldMatrix( true, true ); box.setFromObject( obj );
      for ( let i = 0; i < 8; i++ ) {
        corner.set( i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z ).applyMatrix4( cam.matrixWorldInverse );
        if ( -corner.z < cam.near * 1.25 ) { return true; }
      }
      return false;
    };

    // ---- registered tags: plate corners and centre (V13 compares them with the 2D wave area node), drops, particles, screen ----
    const tagAt = ( id, x, y ) => { const t = new Group(); t.position.set( x, y, 0 ); plate.add( t ); kit.register( id, t, { anchor: [ 0, 0, 0 ] } ); return t; };
    tagAt( 'plate', AREA / 2, -AREA / 2 ); tagAt( 'plateTL', 0, 0 ); tagAt( 'plateBR', AREA, -AREA );
    if ( water ) { kit.register( 'drops', dropsGroup, { anchor: [ 0, 0, 0 ] } ); }
    if ( sound ) { kit.register( 'soundParticles', particles, { anchor: [ 0, 0, 0 ] } ); }
    if ( light ) { kit.register( 'lightScreen', screenRoot, { anchor: [ 0, 0, 0 ], value: () => screenPeak } ); }

    const soundLayer = sound ? kit.node( 'soundLayer' ) : null;
    const dropLayer = water ? kit.node( 'dropLayer' ) : null;
    let last = performance.now(), lastSig = '', sinceRead = 0;

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        // the lattice changes with each model step (time), the blend with the interpolation ratio; a paused sim costs no copy.
        // Every 30 frames the copies are refreshed anyway (a cleared lattice without a time change).
        const bc = latticeNode.baseColor;
        const sig = `${k.read( 'time' )}|${k.read( 'latIdx' )}|${k.read( 'latRatio' )}|${light && bc ? `${bc.red},${bc.green},${bc.blue}` : ''}`;
        sinceRead++;
        if ( sig !== lastSig || sinceRead >= 30 ) { if ( readLattice() ) { updateSurface(); lastSig = sig; } sinceRead = 0; }
        // sound "particles only": PhET hides the lattice and shows the plain wave area under the particles
        surface.material = water ? mat.water : sound && !latticeToggle.visible && soundLayer.visible ? mat.blank : mat.field;
        // water side view: the tank turns about its centre line with the model's rotation amount (the radio's own animation)
        const tilt = water ? ease( k.read( 'rotation' ) || 0 ) : 0;
        tiltOuter.rotation.x = -SIDE_TILT * tilt; tiltOuter.updateMatrix();
        // sound particles
        particles.visible = sound && soundLayer.visible;
        if ( particles.visible ) {
          const list = k.read( 'particles' ) || [], kx = AREA / k.read( 'area' );
          // PhET clips the particle canvas to the wave area: a particle whose centre has left the area is not drawn here either
          const fill = ( m, idx ) => { let n = 0; for ( const pi of idx ) { const p = list[ pi ]; if ( !p ) { continue; } const x = p.x * kx, y = p.y * kx; if ( x < 0 || x > AREA || y < 0 || y > AREA ) { continue; } kit.setInstance( m, n++, x, -y, PARTICLE_R + 0.2 ); } m.count = n; };
          fill( grayMesh, grayIdx ); fill( redMesh, redIdx );
        }
        // water drops: x, height and side from the model; in 「고정」 the height is drawn up the page like PhET's art does (oblique), in the other views it is true height
        shearK += ( ( k.mode === 'fixed' ? 1 : 0 ) - shearK ) * Math.min( 1, dt * 9 );
        if ( water ) {
          dropsGroup.visible = dropLayer.visible;
          const drops = k.read( 'drops' ) || [], wk = AREA / k.read( 'area' );
          dropMeshes.forEach( ( m, i ) => {
            const d = drops[ i ];
            m.visible = !!d && d.amplitude > 0 && !d.absorbed && d.startsOscillation;
            if ( !m.visible ) { return; }
            const r = 44 * MathUtils.lerp( 0.1, 0.3, d.amplitude / 8 ); // PhET scales the drop picture 0.1 .. 0.3 with the amplitude
            m.scale.setScalar( r );
            m.position.set( DROP_X, -AREA / 2 - d.sign * d.sourceSeparation / 2 * wk + shearK * ( 1 - tilt ) * d.y, d.y + r );
          } );
        }
        if ( bc ) { mat.tip.color.setRGB( bc.red / 255, bc.green / 255, bc.blue / 255, SRGBColorSpace ); } // the laser tip glows in the light's own colour
        for ( const r of rims ) { r.visible = !tooClose( r ); }
        // the source: only in the turned view and with the tank level
        emitters.visible = true;
        src.visible = k.mode === 'orbit' && tilt === 0 && !tooClose( src );
        // light screen follows the 2D node's own visibility (the 「스크린」 checkbox)
        if ( light ) {
          screenRoot.visible = lightScreenNode.visible;
          if ( screenRoot.visible ) {
            updateScreen();
            plate.updateWorldMatrix( true, false ); screenStage.updateWorldMatrix( true, false );
            const zs = m => { const e = m.elements; return Math.hypot( e[ 8 ], e[ 9 ], e[ 10 ] ); };
            const zk = zs( plate.matrixWorld ) / zs( screenStage.matrixWorld ); // screen-node z units per area unit
            const TOP = 1.5, BOARD0 = 0.3; // area units: the screen's top above the sheet, the board's underside above the sheet / frame top
            screenBlock.scale.z = ( TOP - Z_FLOOR ) * zk; screenBlock.position.z = ( TOP + Z_FLOOR ) / 2 * zk;
            if ( screenBoard ) { screenBoard.scale.z = ( TOP - BOARD0 ) * zk; screenBoard.position.z = ( TOP + BOARD0 ) / 2 * zk; }
            screenFace.position.z = TOP * zk + 0.01;
          }
        }
      },
      dispose() {
        kit.scene.environment = saved.env; kit.scene.environmentIntensity = saved.envI;
        kit.renderer.shadowMap.type = saved.shadowType; kit.renderer.shadowMap.needsUpdate = true;
        for ( const [ l, v, p, s ] of saved.lights ) { l.intensity = v; l.position.copy( p ); if ( s ) { [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] = s; } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
