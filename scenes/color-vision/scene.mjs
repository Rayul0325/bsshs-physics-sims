// color-vision as a real-time 3D scene: a mannequin bust in profile looking at flashlights, a colour filter on its holder and
// the light between them. World units are layout pixels of the PhET screen (y up). Everything with a 2D counterpart follows
// that node or is read from the model (kit.read): photon positions, colours and intensities come from the model's photon
// lists, beam colours from the sim's own beam fills, the filter colour from the sim's filter halves. Read-only: the scene
// never writes the model. Physics computed here: only the solid beam after the filter (derive.mjs filterPassFraction).
import {
  Group, Mesh, Color, Vector3, Vector2, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, ShaderMaterial,
  PointLight, DirectionalLight, CylinderGeometry, TorusGeometry, SphereGeometry, PlaneGeometry, CircleGeometry, TubeGeometry, LatheGeometry,
  CatmullRomCurve3, CurvePath, LineCurve3, QuadraticBezierCurve3, BufferGeometry, BufferAttribute, CanvasTexture, SRGBColorSpace,
  BackSide, DoubleSide, FrontSide, AdditiveBlending, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, PMREMGenerator, MathUtils,
  RepeatWrapping, Sprite, SpriteMaterial, DataTexture, Matrix4, LinearFilter
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { filterPassFraction } from './derive.mjs';
import { meshOf, faceFront, EYE, BUST_BOTTOM, PATHWAY } from './head.mjs';

// 「고정」 view: z = 0 stays on the 2D layout, depth shows as a mild oblique parallax (farther = up and left)
const SHEAR = { x: 0.12, y: -0.2 };
// layout px per cm of the mannequin: crown to chin of the PhET head picture is about 220 px, an adult's is about 23 cm
const CM = 9.6;
// the near eye's cornea sits this far beyond the end of the photon beams (beam x = 0), so photons end inside the eye
const CORNEA_OVERLAP = 3;
const FLOOR_Y = 640;          // layout y of the studio floor (below the screen in 「고정」)
const PHOTON_RECT = { w: 3, h: 2 }; // PhET paints each photon as a 3 x 2 px rectangle at its position (SingleBulbPhotonBeamNode, RGBPhotonBeamNode)
const MAX_PHOTONS = 700;
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

const clean = s => String( s || '' ).replace( /[‪-‮⁦-⁩]/g, '' ).trim();
/** Colour and alpha of a scenery fill (Color object, Property of one, or a CSS string the sim wrote). */
function fillColor( f, out ) {
  if ( f && typeof f === 'object' && 'value' in f && !( 'r' in f ) ) { f = f.value; }
  if ( f && typeof f === 'object' && 'r' in f ) { out.setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); return typeof f.a === 'number' ? f.a : 1; }
  if ( typeof f === 'string' && f ) { out.setStyle( f, SRGBColorSpace ); return 1; }
  return 0;
}

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const hex = c => `#${c.getHexString()}`;

/** Polyline as a tube with rounded corners (quadratic arcs of radius r) and round end caps. */
function roundedTube( pts, r, tubeR, mat ) {
  const path = new CurvePath();
  let cur = pts[ 0 ].clone();
  for ( let i = 1; i < pts.length - 1; i++ ) {
    const a = pts[ i - 1 ], b = pts[ i ], c = pts[ i + 1 ];
    const d1 = b.clone().sub( a ), d2 = c.clone().sub( b );
    const rr = Math.min( r, d1.length() / 2, d2.length() / 2 );
    if ( rr < 1e-3 ) { path.add( new LineCurve3( cur.clone(), b.clone() ) ); cur = b.clone(); continue; }
    const p1 = b.clone().sub( d1.setLength( rr ) ), p2 = b.clone().add( d2.setLength( rr ) );
    if ( cur.distanceTo( p1 ) > 1e-6 ) { path.add( new LineCurve3( cur.clone(), p1 ) ); }
    path.add( new QuadraticBezierCurve3( p1, b.clone(), p2 ) );
    cur = p2;
  }
  path.add( new LineCurve3( cur.clone(), pts[ pts.length - 1 ].clone() ) );
  const g = new Group();
  const tube = new Mesh( new TubeGeometry( path, Math.max( 24, pts.length * 10 ), tubeR, 12, false ), mat );
  tube.castShadow = true; tube.receiveShadow = true; g.add( tube );
  for ( const p of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const cap = new Mesh( new SphereGeometry( tubeR, 14, 10 ), mat ); cap.position.copy( p ); cap.castShadow = true; g.add( cap ); }
  return g;
}

/** Points of every subpath of a kite Shape, arcs sampled, in the shape's own coordinates. */
function shapePolylines( shape ) {
  const out = [];
  for ( const sp of shape.subpaths || [] ) {
    const pts = [];
    for ( const seg of sp.segments || [] ) {
      const curved = typeof seg.radius === 'number' || typeof seg.radiusX === 'number' || seg.control || seg.control1;
      const n = curved ? 10 : 1;
      for ( let i = pts.length ? 1 : 0; i <= n; i++ ) { const p = seg.positionAt( i / n ); pts.push( { x: p.x, y: p.y } ); }
    }
    const dedup = pts.filter( ( p, i ) => i === 0 || Math.hypot( p.x - pts[ i - 1 ].x, p.y - pts[ i - 1 ].y ) > 0.05 );
    if ( dedup.length >= 2 ) { out.push( dedup ); }
  }
  return out;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), insulator: C( T.physics.insulator ),
      proton: C( T.physics.proton ), white: C( T.surface ), text: C( T.text ), dark: C( T.canvasDark ), textOnDark: C( T.textOnDark ),
      keyLight: C( T.scene.light.key.color )
    };
    const screen = kit.screenIndex;
    const view = kit.node( 'view' );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const viewInv = () => view.getLocalToGlobalMatrix().inverted();
    const toLayout = ( node, x, y ) => { const g = node.getLocalToGlobalMatrix().timesVector2( new Vector2( x, y ) ); return viewInv().timesVector2( g ); };
    const layBounds = id => { const n = kit.node( id ); return view.globalToLocalBounds( n.localToGlobalBounds( n.localBounds ) ); };

    // ---- environment and light rig (restored on dispose) ----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    let envTarget = null;
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.32;
      pm.dispose();
    }
    const rig = [];
    const lights = kit.lights || {};
    if ( lights.ambient ) { rig.push( [ lights.ambient, lights.ambient.intensity ] ); lights.ambient.intensity *= 0.18; }
    if ( lights.fill ) { rig.push( [ lights.fill, lights.fill.intensity ] ); lights.fill.intensity *= 0.35; }
    if ( lights.key ) { rig.push( [ lights.key, lights.key.intensity, lights.key.position.clone() ] ); lights.key.intensity *= 0.9; lights.key.position.set( -0.35, 0.8, 0.75 ).multiplyScalar( 900 ); }
    const added = [];
    const rim = new DirectionalLight( col.keyLight, 1.1 ); rim.position.set( -700, 300, -900 ); kit.add( rim ); added.push( rim ); // separates the bust from the dark studio

    // ---- materials --------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const knurl = own( canvasTexture( 64, 256, ( g, w, h ) => { // grooves along the barrel: bump map
      g.fillStyle = hex( col.white ); g.fillRect( 0, 0, w, h );
      g.fillStyle = hex( col.text );
      for ( let y = 0; y < h; y += 8 ) { g.fillRect( 0, y, w, 3 ); }
    } ) );
    knurl.wrapS = knurl.wrapT = RepeatWrapping; knurl.colorSpace = '';
    const mat = {
      mannequin: phys( col.plastic.clone().lerp( col.insulator, 0.2 ), { roughness: 0.52, clearcoat: 0.3, clearcoatRoughness: 0.45, envMapIntensity: 0.6 } ),
      shell: phys( col.plastic.clone().lerp( col.text, 0.35 ), { roughness: 0.35, clearcoat: 0.6, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 0.8 } ),
      brain: phys( col.proton.clone().lerp( col.plastic, 0.5 ), { roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5 } ),
      sclera: phys( col.white, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 } ),
      nerve: phys( col.insulator.clone().lerp( col.plastic, 0.45 ), { roughness: 0.5, clearcoat: 0.3 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.2 } ),
      brushed: phys( col.metal, { metalness: 1, roughness: 0.34, envMapIntensity: 1.0, bumpMap: knurl, bumpScale: 0.6 } ),
      rubber: phys( col.rubber, { roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 } ),
      reflector: phys( col.metal, { metalness: 1, roughness: 0.08, envMapIntensity: 1.4 } ),
      lens: phys( col.glass, { roughness: 0.04, transmission: 0, transparent: true, opacity: 0.55, clearcoat: 1, emissive: col.emissive, emissiveIntensity: 0, envMapIntensity: 1.4, depthWrite: false } ),
      filterGlass: phys( col.glass, { roughness: 0.06, transparent: true, opacity: 0.72, clearcoat: 1, clearcoatRoughness: 0.04, emissive: col.glass, emissiveIntensity: 0.25, envMapIntensity: 1.2, side: DoubleSide, depthWrite: false } ),
      stand: phys( col.metal, { metalness: 1, roughness: 0.26, envMapIntensity: 1.0, transparent: true, opacity: 1 } ),
      standFoot: phys( col.rubber, { roughness: 0.5, clearcoat: 0.4, transparent: true, opacity: 1 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

    // ---- stages: followed frames with y up and the oblique 「고정」 shear ---------------------------------------------------
    const stages = [];
    const makeStage = parent => { const g = new Group(); g.matrixAutoUpdate = false; parent.add( g ); stages.push( g ); return g; };
    let shear = 1;
    const applyShear = k => { for ( const s of stages ) { s.matrix.set( 1, 0, SHEAR.x * k, 0, 0, -1, -SHEAR.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; } };
    const layRoot = new Group(); kit.follow( layRoot, 'view' );
    const S = makeStage( layRoot );

    // stands and pedestals fade in while the camera orbits; cables to the flat 2D controls fade out (they end at a 2D slider).
    // The floor, its shadows and pool belong to the orbit view too: in 「고정」 the oblique shear would lift the far floor into the picture.
    const orbitOnly = [], fixedOnly = [];
    const standMats = [ mat.stand, mat.standFoot ];

    // ---- dark studio: gradient sphere behind everything, contact shadows on an invisible floor --------------------------------
    // The PhET screen is black with white labels; the studio stays dark so every label keeps its contrast.
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const top = col.dark.clone().lerp( col.text, 0.6 ), bottom = col.dark.clone().multiplyScalar( 0.55 );
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( top ).lerp( bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 4000, 2400 ) ), own( new ShadowMaterial( { color: col.dark.clone().multiplyScalar( 0.3 ), opacity: 0.5 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 420, FLOOR_Y, -150 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor ); orbitOnly.push( floor );
    const poolTexture = own( canvasTexture( 256, 256, ( g, w, h ) => {
      const c0 = col.dark.clone().lerp( col.textOnDark, 0.1 );
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c0, 0.95 ) ); gr.addColorStop( 0.6, withAlpha( c0, 0.45 ) ); gr.addColorStop( 1, withAlpha( c0, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const pool = new Mesh( own( new PlaneGeometry( 1800, 1100 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 400, FLOOR_Y + 1, -60 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool ); orbitOnly.push( pool );

    // stands and pedestals fade in while the camera orbits; cables to the flat 2D controls fade out (they end at a 2D slider)

    // ---- the viewer: mannequin bust, eye level on the photon beams' axis ---------------------------------------------------
    const beamNodeId = screen === 0 ? 'photonNode' : 'greenBeamNode';
    const beamNode = kit.node( beamNodeId );
    const beamH = beamNode.localBounds.height; // 130 = BEAM_HEIGHT; photons die at local x = 0 (the eye)
    const eyeLay = toLayout( beamNode, 0, beamH / 2 );
    const eyeX = eyeLay.x + CORNEA_OVERLAP - ( EYE.r ) * CM, eyeY = eyeLay.y; // centre of the near eye, layout
    const headO = L( eyeX - EYE.x * CM, eyeY - EYE.y * CM, -EYE.z * CM );    // bust origin (mid-line at eye height)
    const fine = kit.quality.detail >= 0.75;
    const bustBuf = meshOf( 'bust', fine ? 0.45 : 0.65 );
    const bustGeo = own( new BufferGeometry() );
    bustGeo.setAttribute( 'position', new BufferAttribute( bustBuf.positions, 3 ) );
    bustGeo.setAttribute( 'normal', new BufferAttribute( bustBuf.normals, 3 ) );
    bustGeo.setIndex( new BufferAttribute( bustBuf.indices, 1 ) );
    bustGeo.computeBoundingSphere();
    const headRoot = new Group(); headRoot.position.copy( headO ); headRoot.scale.setScalar( CM ); S.add( headRoot );
    const skin = new Group(); skin.name = 'headSkin'; headRoot.add( skin );
    skin.add( shadowed( new Mesh( bustGeo, mat.mannequin ) ) );
    const inside = new Group(); inside.name = 'headBrain'; headRoot.add( inside );
    const shellMesh = new Mesh( bustGeo, mat.shell ); shellMesh.renderOrder = 3; shellMesh.castShadow = true; inside.add( shellMesh );
    {
      const brainBuf = meshOf( 'brain', fine ? 0.3 : 0.45 );
      const g = own( new BufferGeometry() );
      g.setAttribute( 'position', new BufferAttribute( brainBuf.positions, 3 ) );
      g.setAttribute( 'normal', new BufferAttribute( brainBuf.normals, 3 ) );
      g.setIndex( new BufferAttribute( brainBuf.indices, 1 ) );
      inside.add( shadowed( new Mesh( g, mat.brain ) ) );
      for ( const s of [ 1, -1 ] ) { mesh( new SphereGeometry( EYE.r, 28, 20 ), mat.sclera, inside, new Vector3( EYE.x, EYE.y, EYE.z * s ) ); }
      for ( const s of [ 1, -1 ] ) { // optic nerves of both eyes meet at the chiasm; the near side's pathway runs on to the visual cortex
        const pts = PATHWAY.map( ( [ x, y, z ] ) => new Vector3( x, y, z * s ) );
        const path = s === 1 ? pts : pts.slice( 0, 3 );
        mesh( new TubeGeometry( new CatmullRomCurve3( path ), 64, 0.28, 10, false ), mat.nerve, inside );
      }
    }
    // pedestal under the bust (below the screen in 「고정」)
    {
      const ped = new Group(); ped.name = 'pedestal'; S.add( ped );
      const bx = headO.x - 0.5 * CM, bz = headO.z, top = eyeY - BUST_BOTTOM * CM - 6; // the post reaches 6 px up into the closed bottom of the bust
      mesh( new CylinderGeometry( 13, 15, FLOOR_Y - top, 40 ), mat.chrome, ped, L( bx, ( FLOOR_Y + top ) / 2, bz ) );
      mesh( new CylinderGeometry( 72, 78, 10, 64 ), mat.rubber, ped, L( bx, FLOOR_Y - 5, bz ) );
    }
    kit.register( 'headSkin', skin, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'headBrain', inside, { anchor: [ 0, 0, 0 ] } );

    // ---- flashlight: chrome head and reflector, knurled barrel, glass lens (lens at local x = 0 facing -x) ------------------
    const glows = [];
    function makeFlashlight( length, headR, bodyR ) {
      const g = new Group();
      const a = v => v * length;
      const prof = ( pts ) => { const geo = new LatheGeometry( pts.map( ( [ r, x ] ) => new Vector2( r, x ) ), 64 ); geo.rotateZ( -Math.PI / 2 ); geo.userData.rotZ = -Math.PI / 2; return geo; };
      // the PhET picture: a wide chrome head, a short cone, then a narrower barrel with grooves and a round tail
      mesh( prof( [ [ headR - 3.2, 0 ], [ headR + 0.4, 0.2 ], [ headR + 0.8, 1.6 ], [ headR + 0.8, 4.5 ], [ headR, 5.5 ], [ headR, a( 0.21 ) ], [ headR - 0.6, a( 0.22 ) ], [ bodyR + 1.2, a( 0.36 ) ], [ bodyR + 1.2, a( 0.38 ) ] ] ), mat.chrome, g );
      const barrelGeo = prof( [ [ bodyR + 1.2, a( 0.38 ) ], [ bodyR, a( 0.385 ) ], [ bodyR, length - 7 ], [ bodyR + 0.8, length - 6.5 ], [ bodyR + 0.8, length - 3 ], [ bodyR - 2, length - 0.4 ], [ 0, length ] ] );
      const barrel = mesh( barrelGeo, mat.brushed, g );
      knurl.repeat.set( 1, 6 );
      barrel.userData.barrel = true;
      mesh( prof( [ [ 0, 9.5 ], [ headR * 0.18, 9.5 ], [ headR * 0.42, 6.5 ], [ headR - 3.6, 1.8 ], [ headR - 3.6, 1.2 ] ] ), mat.reflector, g ); // parabolic reflector behind the lens
      const lamp = mesh( new SphereGeometry( headR * 0.12, 16, 12 ), own( new MeshBasicMaterial( { color: col.emissive.clone(), toneMapped: false } ) ), g, new Vector3( 8.8, 0, 0 ) );
      const lensGeo = new CircleGeometry( headR - 3.2, 64 ); lensGeo.rotateY( -Math.PI / 2 );
      const lensMat = mat.lens.clone(); own( lensMat );
      const lens = new Mesh( own( lensGeo ), lensMat ); lens.position.x = 1.2; lens.renderOrder = 4; g.add( lens );
      const halo = new Sprite( own( new SpriteMaterial( { map: haloTexture, color: col.white.clone(), transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0 } ) ) );
      halo.position.x = -2; halo.scale.setScalar( headR * 3.4 ); halo.renderOrder = 6; halo.userData.noPick = true; g.add( halo );
      const light = new PointLight( col.white.clone(), 0, 600, 1.5 ); light.position.x = -20; g.add( light );
      const glow = { lens: lensMat, lamp: lamp.material, halo, light, set( c, k ) {
        lensMat.emissive.copy( c ); lensMat.emissiveIntensity = 2.2 * k;
        lamp.material.color.copy( col.rubber ).lerp( c, Math.min( 1, 0.25 + k ) );
        halo.material.color.copy( c ); halo.material.opacity = 0.55 * k; halo.visible = k > 0.01;
        light.color.copy( c ); light.intensity = 1600 * k;
      } };
      glows.push( glow );
      g.userData.glow = glow;
      return g;
    }
    const haloTexture = own( canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.white, 0.9 ) ); gr.addColorStop( 0.25, withAlpha( col.white, 0.35 ) ); gr.addColorStop( 1, withAlpha( col.white, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );

    /** Floor stand for an object, shown while orbiting: a rod from `from` (layout point, z) down to the floor and a foot. */
    const floorStand = ( x, ly, z, r = 3.2 ) => {
      const g = new Group(); g.name = 'stand';
      mesh( new CylinderGeometry( r, r, FLOOR_Y - ly + 1, 20 ), mat.stand, g, L( x, ( FLOOR_Y + ly - 1 ) / 2, z ) );
      mesh( new CylinderGeometry( 30, 33, 6, 48 ), mat.standFoot, g, L( x, FLOOR_Y - 3, z ) );
      S.add( g ); orbitOnly.push( g );
      return g;
    };

    // ---- photons: small glowing beads at the model's positions, in the model's colours (z = 0: the model is planar) ----------
    const tmpC = new Color();
    function makePhotons( nodeId ) {
      const root = new Group(); kit.follow( root, nodeId ); // node-local coordinates (y down) = the beam canvas coordinates
      const body = new Group(); root.add( body );
      const core = kit.instances( own( new SphereGeometry( 1.55, 10, 8 ) ), own( new MeshBasicMaterial( { toneMapped: false } ) ), MAX_PHOTONS );
      const glowM = kit.instances( own( new SphereGeometry( 3.6, 10, 8 ) ), own( new MeshBasicMaterial( { toneMapped: false, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false } ) ), MAX_PHOTONS );
      core.userData.noPick = true; glowM.userData.noPick = true; glowM.renderOrder = 7;
      body.add( core, glowM );
      return {
        root, body, core, glow: glowM,
        /** @param {any[]|null} list photon records (position, color or intensity) @param {(p: any, c: Color) => number} colorOf brightness 0..1 */
        draw( list, colorOf ) {
          let n = 0;
          for ( const p of list || [] ) {
            if ( n >= MAX_PHOTONS || !p || !p.position ) { break; }
            const k = colorOf( p, tmpC );
            if ( !( k > 0 ) ) { continue; }
            const x = p.position.x + PHOTON_RECT.w / 2, y = p.position.y + PHOTON_RECT.h / 2;
            kit.setInstance( core, n, x, y, 0 ); kit.setInstance( glowM, n, x, y, 0 );
            tmpC.multiplyScalar( k );
            core.setColorAt( n, tmpC ); glowM.setColorAt( n, tmpC );
            n++;
          }
          core.count = n; glowM.count = n;
          if ( core.instanceColor ) { core.instanceColor.needsUpdate = true; glowM.instanceColor.needsUpdate = true; }
        }
      };
    }

    // ---- solid beam: a soft light cone whose outline in 「고정」 is the sim's beam shape -----------------------------------
    // the beam stops where its light meets the bust: a height map of the face seen from the flashlights (head.mjs faceFront)
    // cuts every beam fragment that lies behind the skin, so the beam ends on the cheek, nose and lips and reaches into the eye
    // on its axis (PhET's photons end at the eye), never passing through the face. Fragments 0.3 cm inside the skin stay so
    // the cut edge is hidden by the skin's depth (no gap between beam and face).
    const front = faceFront();
    const frontTex = own( new DataTexture( front.data, front.nz, front.ny ) );
    frontTex.magFilter = LinearFilter; frontTex.minFilter = LinearFilter; frontTex.needsUpdate = true;
    const headInv = new Matrix4();
    const beamMaterial = () => own( new ShaderMaterial( {
      uniforms: { color: { value: new Color() }, opacity: { value: 0 }, headInv: { value: headInv }, frontMap: { value: frontTex },
        frontGrid: { value: new Vector3( front.z0, front.y0, front.x1 - front.x0 ) }, frontSpan: { value: new Vector3( front.zs, front.ys, front.x0 ) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vW; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vec4 mv = viewMatrix * w; vN = normalize( normalMatrix * normal ); vV = normalize( -mv.xyz ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; uniform float opacity; uniform mat4 headInv; uniform sampler2D frontMap; uniform vec3 frontGrid; uniform vec3 frontSpan; varying vec3 vN; varying vec3 vV; varying vec3 vW;\n' +
        'void main() { vec3 hp = ( headInv * vec4( vW, 1.0 ) ).xyz; vec2 uv = vec2( ( hp.z - frontGrid.x ) / frontSpan.x, ( hp.y - frontGrid.y ) / frontSpan.y );\n' +
        'if ( uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0 ) { float fx = frontSpan.z + texture2D( frontMap, uv ).r * frontGrid.z; if ( hp.x < fx - 0.3 ) { discard; } }\n' +
        'float f = abs( dot( normalize( vN ), normalize( vV ) ) ); gl_FragColor = vec4( color, opacity * pow( f, 1.4 ) ); \n#include <colorspace_fragment>\n }',
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, toneMapped: false
    } ) );

    const updates = [];
    let beamPass = null; // value row for the derive trend: fraction of the beam the filter lets through (null when it does not apply)

    if ( screen === 0 ) {
      // ---- single bulb screen -------------------------------------------------------------------------------------------
      const fb = layBounds( 'flashImg' );
      const headR = fb.height / 2 - 0.5, bodyR = headR * 0.74;
      const flash = makeFlashlight( fb.width - 1, headR, bodyR );
      const flashGroup = new Group(); flashGroup.name = 'flashlight'; flashGroup.position.copy( L( fb.minX + 0.5, fb.centerY ) ); flashGroup.add( flash ); S.add( flashGroup );
      kit.register( 'flashlight', flashGroup, { anchor: [ fb.width / 2 - 0.5, 0, 0 ] } );
      floorStand( fb.minX + fb.width * 0.62, fb.centerY + bodyR, 0 );

      // cable from the tail to the bulb colour slider (the sim's flashlight wire, followed exactly)
      const cableGroup = new Group(); cableGroup.name = 'flashCable'; S.add( cableGroup ); fixedOnly.push( cableGroup );
      {
        const wire = kit.node( 'flashWire' );
        for ( const line of shapePolylines( wire.shape ) ) {
          const pts = line.map( p => { const q = toLayout( wire, p.x, p.y ); return L( q.x, q.y, 0 ); } );
          cableGroup.add( roundedTube( pts, 3, ( wire.lineWidth || 5 ) / 2, mat.rubber ) );
        }
      }
      kit.register( 'flashCable', cableGroup, { anchor: [ 0, 0, 0 ] } );

      // filter: coloured glass in a chrome ring, seated in the fork of its holder rod (the sim's filter wire, followed exactly)
      const flb = layBounds( 'filterLeftImg' ), halfB = layBounds( 'filterLeftHalf' );
      const wireNode = kit.node( 'filterWirePath' );
      const rodR = ( wireNode.lineWidth || 5 ) / 2;
      const standGroup = new Group(); standGroup.name = 'filterStand'; S.add( standGroup );
      const runs = shapePolylines( wireNode.shape ).map( line => line.map( p => { const q = toLayout( wireNode, p.x, p.y ); return { x: q.x, y: q.y }; } ) );
      let forkY = flb.maxY;
      runs.forEach( ( run, i ) => {
        const pts = run.map( p => L( p.x, p.y, 0 ) );
        const tube = roundedTube( pts, i === runs.length - 1 ? 4 : 1.5, rodR, mat.chrome );
        forkY = Math.min( forkY, run[ 0 ].y );
        if ( i === runs.length - 1 ) { fixedOnly.push( tube ); } // the run down to the filter slider ends at a 2D control
        standGroup.add( tube );
      } );
      const fx = flb.centerX, fy = flb.centerY;
      { // while orbiting the holder rod goes straight down to a foot instead of to the flat slider
        const st = floorStand( fx, forkY, 0, rodR );
        st.userData.rod = true;
      }
      const fbb = layBounds( 'filterWirePath' );
      kit.register( 'filterStand', standGroup, { anchor: [ fbb.centerX, -fbb.centerY, 0 ] } );
      const filterGroup = new Group(); filterGroup.name = 'filter'; filterGroup.position.copy( L( fx, fy ) ); S.add( filterGroup );
      const ringTube = 4.6, ringR = ( forkY - rodR - 0.4 ) - fy - ringTube; // the ring's lowest point rests on the fork's cross bar
      const ring = mesh( new TorusGeometry( ringR, ringTube, 20, 120 ), mat.chrome, filterGroup ); ring.rotation.y = Math.PI / 2;
      const lip = mesh( new TorusGeometry( ringR - ringTube * 0.8, 1.4, 10, 120 ), mat.chrome, filterGroup ); lip.rotation.y = Math.PI / 2;
      const glassR = Math.min( halfB.height / 2, ringR - ringTube * 0.35 );
      const glassGeo = new CylinderGeometry( glassR, glassR, 3, 120 ); glassGeo.rotateZ( Math.PI / 2 );
      const glass = mesh( glassGeo, mat.filterGlass, filterGroup ); glass.castShadow = false; glass.renderOrder = 5;
      kit.register( 'filter', filterGroup, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'filterHolder', filterGroup, { anchor: [ 0, 0, 0 ] } );

      // solid beam: the sim's three beam paths (whole, after and before the filter) as soft cones around the beam axis
      const beamParts = {};
      const zRatio = ( headR - 3.2 ) / Math.max( 1, ( ( () => { const b = layBounds( 'beamWhole' ); return b.height / 2; } )() ) );
      for ( const id of [ 'beamWhole', 'beamLeft', 'beamRight' ] ) {
        const node = kit.node( id );
        const pts = shapePolylines( node.shape )[ 0 ].map( p => toLayout( node, p.x, p.y ) );
        const xs = pts.map( p => p.x ), x0 = Math.min( ...xs ), x1 = Math.max( ...xs );
        const halfAt = x => { const ys = pts.filter( p => Math.abs( p.x - x ) < 0.5 ).map( p => p.y ); return ( Math.max( ...ys ) - Math.min( ...ys ) ) / 2; };
        const cy = pts.reduce( ( s, p ) => s + p.y, 0 ) / pts.length;
        const r0 = halfAt( x0 ), r1 = halfAt( x1 );
        const geo = new CylinderGeometry( r0, r1, x1 - x0, 64, 1, true ); geo.rotateZ( -Math.PI / 2 ); // +y top -> -x end ... radius r0 at x0
        const m = new Mesh( own( geo ), beamMaterial() );
        m.position.copy( L( ( x0 + x1 ) / 2, cy, 0 ) ); m.scale.z = zRatio; m.renderOrder = 8; m.userData.noPick = true;
        beamParts[ id ] = m;
      }
      const solidGroup = new Group(); solidGroup.name = 'solidBeam'; S.add( solidGroup );
      for ( const m of Object.values( beamParts ) ) { solidGroup.add( m ); }
      kit.register( 'solidBeam', solidGroup, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'beamAfterFilter', beamParts.beamLeft, { anchor: [ 0, 0, 0 ], value: () => beamPass } );

      const photons = makePhotons( 'photonNode' );
      photons.body.name = 'photons';
      kit.register( 'photons', photons.body, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'photonFrame', photons.root, { anchor: [ beamNode.localBounds.centerX, beamNode.localBounds.centerY, 0 ] } );

      const cLens = new Color(), cTmp = new Color();
      updates.push( k => {
        const flashOn = !!k.read( 'flashOn' ), white = k.read( 'lightType' ) === 'white', beamMode = k.read( 'beamType' ) === 'beam', filterOn = !!k.read( 'filterOn' );
        const flashWl = k.read( 'flashWl' ), filterWl = k.read( 'filterWl' );
        skin.visible = k.read( 'headMode' ) !== 'brain'; inside.visible = !skin.visible;
        cableGroup.visible = kit.node( 'flashWire' ).visible;
        filterGroup.visible = !!kit.node( 'filterLeftImg' ).visible;
        if ( fillColor( kit.node( 'filterLeftHalf' ).fill, cTmp ) ) { mat.filterGlass.color.copy( cTmp ); mat.filterGlass.emissive.copy( cTmp ); }
        // beams: visibility and colours exactly as the sim's beam paths
        solidGroup.visible = !!kit.node( 'solidBeam' ).visible;
        for ( const [ id, m ] of Object.entries( beamParts ) ) {
          const node = kit.node( id );
          m.visible = !!node.visible;
          const a = fillColor( node.fill, m.material.uniforms.color.value );
          m.material.uniforms.opacity.value = 0.62 * a;
        }
        beamPass = null;
        if ( flashOn && beamMode && filterOn && !white ) {
          beamPass = filterPassFraction( flashWl, filterWl );
          fillColor( kit.node( 'beamRight' ).fill, beamParts.beamLeft.material.uniforms.color.value );
          beamParts.beamLeft.material.uniforms.opacity.value = 0.62 * 0.8 * beamPass; // the sim's beam alpha is 0.8
        }
        // photons
        const list = beamMode ? null : k.read( 'photons' );
        photons.body.visible = !!kit.node( 'photonNode' ).visible;
        photons.draw( list, ( p, c ) => { const q = p.color; if ( !q || !( q.a > 0 ) ) { return 0; } c.setRGB( q.r / 255, q.g / 255, q.b / 255, SRGBColorSpace ); return q.a; } );
        // the lamp: white light, or the colour the sim gives the light it sends out
        let lit = 0;
        if ( flashOn ) {
          lit = 1;
          if ( white ) { cLens.copy( col.white ); }
          else if ( !beamMode && list && list.length ) {
            let got = false;
            for ( let i = list.length - 1; i >= 0 && !got; i-- ) { const q = list[ i ].color; if ( q && q.a > 0 && !list[ i ].passedFilter ) { cLens.setRGB( q.r / 255, q.g / 255, q.b / 255, SRGBColorSpace ); got = true; } }
            if ( !got ) { fillColor( kit.node( 'beamRight' ).fill, cLens ); }
          }
          else { fillColor( kit.node( filterOn ? 'beamRight' : 'beamWhole' ).fill, cLens ); }
        }
        flash.userData.glow.set( cLens, lit );
      } );
    }
    else {
      // ---- RGB screen: three flashlights along their beams ------------------------------------------------------------------
      const pole = { x: 0, z: -90 };
      const gb = layBounds( 'greenFlash' );
      const dims = { length: gb.width - 3, width: gb.height - 3 };
      const tails = [];
      for ( const c of [ 'red', 'green', 'blue' ] ) {
        const node = kit.node( `${c}BeamNode` ), img = layBounds( `${c}Flash` );
        const p0 = toLayout( node, 0, 0 ), p1 = toLayout( node, 100, 0 );
        const ang = Math.atan2( -( p1.y - p0.y ), p1.x - p0.x ); // beam +x direction in stage coordinates (y up)
        const dir = new Vector3( Math.cos( ang ), Math.sin( ang ), 0 );
        // all three pictures are the same flashlight art at the same scale: size it from the level (green) one
        const length = dims.length, width = dims.width;
        const headR = width / 2, bodyR = headR * 0.74;
        const centre = L( img.centerX, img.centerY, 0 );
        const fl = makeFlashlight( length, headR, bodyR );
        const g = new Group(); g.name = `${c}Flashlight`;
        g.position.copy( centre ).addScaledVector( dir, -length / 2 );
        g.rotation.z = ang; // local +x (barrel) along the beam's +x, the lens faces the eye
        g.add( fl ); S.add( g );
        kit.register( `${c}Flashlight`, g, { anchor: [ length / 2, 0, 0 ] } );
        // printed label on the barrel: the sim's own label text (the 2D label is part of the hidden picture)
        const textNode = kit.node( `${c}LabelText` );
        const label = clean( textNode && ( textNode.string !== undefined ? textNode.string : textNode._string ) );
        if ( label ) {
          const tex = own( canvasTexture( 512, 128, ( gx, w, h ) => {
            gx.fillStyle = withAlpha( col.white, 0.82 ); gx.beginPath(); gx.roundRect( 6, 10, w - 12, h - 20, 34 ); gx.fill();
            gx.fillStyle = hex( col.text ); gx.font = `500 ${Math.round( h * 0.5 )}px ${T.fontStack || 'sans-serif'}`; gx.textAlign = 'center'; gx.textBaseline = 'middle'; gx.fillText( label, w / 2, h / 2 + 2 );
          } ) );
          const arc = 1.25; // radians of barrel the label wraps
          // the segment is centred on +z (towards the viewer) and turned with the barrel onto the x axis
          const lg = new CylinderGeometry( bodyR + 0.35, bodyR + 0.35, length * 0.42, 32, 1, true, -arc / 2, arc );
          // map u along the barrel and v around it: swap the cylinder's uv
          const uv = lg.attributes.uv;
          for ( let i = 0; i < uv.count; i++ ) { const u = uv.getX( i ), v = uv.getY( i ); uv.setXY( i, v, 1 - u ); }
          lg.rotateZ( -Math.PI / 2 );
          const lm = new Mesh( own( lg ), own( new MeshStandardMaterial( { map: tex, transparent: true, roughness: 0.5, metalness: 0, depthWrite: false } ) ) );
          lm.position.x = length * 0.66; lm.renderOrder = 5; lm.userData.noPick = true;
          fl.add( lm );
        }
        const tail = centre.clone().addScaledVector( dir, length / 2 - 4 );
        tails.push( { tail, bodyR } );
        pole.x = Math.max( pole.x, tail.x + 30 );
        const photons = makePhotons( `${c}BeamNode` );
        photons.body.name = `${c}Photons`;
        kit.register( `${c}Photons`, photons.root, { anchor: [ node.localBounds.centerX, node.localBounds.centerY, 0 ] } );
        const beamColor = new Color();
        updates.push( k => {
          const colorText = k.read( `${c}Color` );
          if ( typeof colorText === 'string' ) { beamColor.setStyle( colorText, SRGBColorSpace ); }
          photons.draw( k.read( `${c}Photons` ), ( p, out ) => { if ( !( p.intensity > 0 ) ) { return 0; } out.copy( beamColor ); return 1; } );
          const I = ( k.read( `${c}I` ) || 0 ) / 100;
          fl.userData.glow.set( beamColor, I );
        } );
      }
      { // while orbiting: one upright pole behind the flashlights, a boom to each tail
        const g = new Group(); g.name = 'pole'; S.add( g ); orbitOnly.push( g );
        const topY = Math.min( ...tails.map( t => -t.tail.y ) ) - 12;
        mesh( new CylinderGeometry( 4, 4, FLOOR_Y - topY, 20 ), mat.stand, g, L( pole.x, ( FLOOR_Y + topY ) / 2, pole.z ) );
        mesh( new CylinderGeometry( 36, 40, 7, 48 ), mat.standFoot, g, L( pole.x, FLOOR_Y - 3.5, pole.z ) );
        for ( const t of tails ) {
          const a = t.tail.clone(), b = new Vector3( pole.x, a.y, pole.z );
          const boom = mesh( new CylinderGeometry( 2.6, 2.6, a.distanceTo( b ), 14 ), mat.stand, g, a.clone().add( b ).multiplyScalar( 0.5 ) );
          boom.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() );
          mesh( new SphereGeometry( 5, 18, 12 ), mat.stand, g, b );
        }
      }
      updates.push( k => { skin.visible = k.read( 'headMode' ) !== 'brain'; inside.visible = !skin.visible; } );
    }

    applyShear( 1 );
    let orbitness = 0;
    let last = performance.now();
    const setFade = ( list, a ) => { for ( const o of list ) { o.visible = a > 0.02; } };

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        const o = k.mode === 'fixed' ? 0 : 1;
        orbitness += ( o - orbitness ) * Math.min( 1, dt * 6 ); if ( Math.abs( o - orbitness ) < 1e-3 ) { orbitness = o; }
        for ( const m of standMats ) { m.opacity = orbitness; m.depthWrite = orbitness > 0.98; }
        setFade( orbitOnly, orbitness );
        headRoot.updateWorldMatrix( true, false ); headInv.copy( headRoot.matrixWorld ).invert();
        for ( const u of updates ) { u( k ); }
        // cables that end at a flat 2D control: hidden while orbiting (after the model sync above, which sets their visibility)
        if ( orbitness > 0.02 ) { for ( const g of fixedOnly ) { g.visible = false; } }
        else if ( screen === 0 ) { for ( const g of fixedOnly ) { if ( g.name !== 'flashCable' ) { g.visible = true; } } }
      },
      dispose() {
        if ( scene3 ) { scene3.environment = null; }
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        for ( const a of added ) { if ( a.parent ) { a.parent.remove( a ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
