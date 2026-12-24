// rutherford-scattering as a real-time 3D bench: a lead-shielded alpha source with a brass collimator, the beam, a gold foil
// on its holder, and a vacuum chamber whose window is PhET's observation window. Inside it: the alpha particles and their
// tracks (the model's own particle list, kit.read('particles')), and per scene the atoms with their energy-level circles
// (「원자 규모」), a nucleus ball drawn to the scale bar (「원자핵 규모」) or the plum pudding atom (screen 2).
// World units are layout pixels of the PhET screen (y up inside the stages). Read-only: the scene never writes the model.
// Physics and diagrams: derive.mjs. Orthographic, square-on view (orbit none): every track and angle is PhET's.
import {
  Group, Mesh, Color, Vector3, Plane, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  CylinderGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, BoxGeometry, BufferGeometry, BufferAttribute, DynamicDrawUsage,
  CanvasTexture, SRGBColorSpace, DoubleSide, AdditiveBlending, PMREMGenerator, Shape, Path, ExtrudeGeometry, InstancedMesh, Object3D
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { nuclearRadius, nucleonLattice, energyLevelRadii, puddingElectrons, NUCLEON_RADIUS_FM, NUCLEAR_WINDOW_M } from './derive.mjs';

// PhET constants of the pinned source (rutherford-scattering 1.1.28)
const SPACE_BUFFER = 10;            // RSConstants.SPACE_BUFFER: the particle canvas is the model square eroded by this (layout px)
const DOT_R = 2;                    // ParticleNodeFactory PARTICLE_RADIUS (alpha dot) and NUCLEUS_RADIUS (atom-scale nucleus dot)
const PHET_NUCLEON_R = 4;           // ParticleNodeFactory PROTON_RADIUS / NEUTRON_RADIUS (2D alpha of the pudding screen)
const ELECTRON_R = 2.5;             // ParticleNodeFactory ELECTRON_RADIUS
const TRACE_W = { particle: 2, nucleus: 1.5 }; // ParticleSpaceNode: line width of the 'particle' (fading) and 'nucleus' trace styles
const FADEOUT_SEGMENTS = 80;        // ParticleSpaceNode FADEOUT_SEGMENTS ('particle' style: the last 80 segments, alpha 0 .. 0.5)
const RING_DASH = 5;                // AtomCollectionNode lineDash [ 5, 5 ]
// depth lanes (layout px): the alpha particles fly in the plane z = 0 (|z| < their own size). Everything else inside the
// chamber sits BEHIND that lane by its own size: a track may come closer to a nucleus than the drawn nucleus (the model is a
// point charge) and then passes in front of it, as PhET's 2D picture does, never through it. The view is orthographic and
// square-on, so these depths change no position on screen.
const LANE_GAP = 1;
const GLASS_Z = 12.5, BEZEL_Z = 7, BEZEL_DEPTH = 9, BACK_Z = -380; // the bezel and the glass start in front of the deepest alpha nucleon (z 6.2)
const MAX_PARTICLES = 160, MAX_TRACE_POINTS = 40000;

const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );
const rgba = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
/** A scenery Color (or a Property holding one) as a three.js Color, or null. */
const sceneryColor = f => {
  if ( f && typeof f === 'object' && 'value' in f && !( 'r' in f ) ) { f = f.value; }
  if ( f && typeof f === 'object' && typeof f.r === 'number' ) { return new Color().setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
  return null;
};
const alphaOf = f => {
  if ( f && typeof f === 'object' && 'value' in f && !( 'r' in f ) ) { f = f.value; }
  return f && typeof f === 'object' && typeof f.a === 'number' ? f.a : 1;
};

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Four nucleons of an alpha particle (2 protons, 2 neutrons) touching in a tetrahedron. @param {number} r nucleon radius */
function alphaOffsets( r ) {
  const a = 2 * r * Math.sqrt( 3 / 8 ); // centroid to vertex of a regular tetrahedron with edge 2r
  const v = [ [ 1, 1, 1 ], [ -1, -1, 1 ], [ 1, -1, -1 ], [ -1, 1, -1 ] ].map( ( [ x, y, z ] ) => new Vector3( x, y, z ).normalize().multiplyScalar( a ) );
  return { protons: [ v[ 0 ], v[ 1 ] ], neutrons: [ v[ 2 ], v[ 3 ] ], extent: a + r, zExtent: a / Math.sqrt( 3 ) + r };
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      copper: C( T.physics.copper ), light: C( T.physics.light ), insulator: C( T.physics.insulator ), energy: C( T.physics.energy ),
      positive: C( T.physics.positive ), electron: C( T.physics.electron ), proton: C( T.physics.proton ), neutron: C( T.physics.neutron ),
      line: C( T.line ), dark: C( T.canvasDark ), textOnDark: C( T.textOnDark ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom )
    };
    const view = kit.node( 'view' );
    const has = id => !!kit.node( id );
    const pudding = has( 'plumSpace' );
    const spaceId = pudding ? 'plumSpace' : 'spaceGroup';
    const layoutBounds = id => { const n = kit.node( id ); return view.globalToLocalBounds( n.localToGlobalBounds( n.localBounds ) ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (reflections for lead, brass, gold, aluminium; restored on dispose) ----------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const prevEnv = scene3.environment, prevEnvI = scene3.environmentIntensity, prevClip = renderer.localClippingEnabled;
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.55;
    renderer.localClippingEnabled = true;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.35; kit.lights.key.intensity *= 0.7; kit.lights.fill.intensity *= 0.5;

    // ---- materials -----------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const clipPlanes = [ new Plane(), new Plane(), new Plane(), new Plane() ]; // the observation window, world coordinates (updated each frame)
    const mat = {
      lead: phys( col.metal.clone().lerp( col.rubber, 0.78 ), { metalness: 0.6, roughness: 0.62, envMapIntensity: 0.7 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.1 } ),
      aluminium: phys( col.metal.clone().lerp( col.rubber, 0.3 ), { metalness: 1, roughness: 0.42, envMapIntensity: 0.75 } ),
      brass: phys( col.copper.clone().lerp( col.light, 0.5 ), { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
      bore: phys( col.dark, { metalness: 0.2, roughness: 0.8 } ),
      gold: phys( col.light.clone().lerp( col.insulator, 0.12 ), { metalness: 1, roughness: 0.26, envMapIntensity: 1.5, side: DoubleSide } ),
      glass: phys( col.glass, { roughness: 0.04, transparent: true, opacity: 0.05, envMapIntensity: 0.9, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      interior: own( new MeshStandardMaterial( { color: col.dark, roughness: 0.95, metalness: 0, envMapIntensity: 0.15 } ) ),
      beamSoft: own( new MeshBasicMaterial( { color: col.textOnDark, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide } ) ),
      beamCore: own( new MeshBasicMaterial( { color: col.textOnDark, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide } ) ),
      ring: own( new MeshBasicMaterial( { color: col.line, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false, clippingPlanes: clipPlanes } ) ),
      nucleusDot: own( new MeshStandardMaterial( { color: col.light, emissive: col.light, emissiveIntensity: 0.6, roughness: 0.3, clippingPlanes: clipPlanes } ) ),
      alphaDot: own( new MeshStandardMaterial( { color: col.positive, emissive: col.positive, emissiveIntensity: 0.9, roughness: 0.3, clippingPlanes: clipPlanes } ) ),
      proton: phys( col.proton, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.6 } ),
      neutron: phys( col.neutron, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.6 } ),
      alphaProton: phys( col.proton, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.6, clippingPlanes: clipPlanes } ),
      alphaNeutron: phys( col.neutron, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.6, clippingPlanes: clipPlanes } ),
      pudding: phys( col.positive.clone().lerp( col.energy, 0.4 ), { roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3, sheen: 0.6, sheenRoughness: 0.5, sheenColor: col.energy, envMapIntensity: 0.5 } ),
      electron: phys( col.electron, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: col.electron, emissiveIntensity: 0.25 } ),
      trace: own( new MeshBasicMaterial( { vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, clippingPlanes: clipPlanes } ) )
    };
    // the PhET colours that carry meaning in the legend: alpha dot and trace colour, atom-scale nucleus dot (read from the hidden 2D nodes)
    const traceColorOf = id => sceneryColor( kit.node( id ) && kit.node( id ).particleTraceColor ) || col.positive.clone();
    if ( !pudding ) {
      const magenta = traceColorOf( 'atomSpace' );
      mat.alphaDot.color.copy( magenta ); mat.alphaDot.emissive.copy( magenta );
      const an = kit.node( 'atomSpace' ).atomsNode;
      const nc = an && an.children[ 0 ] && an.children[ 0 ].children[ 0 ] && sceneryColor( an.children[ 0 ].children[ 0 ].fill );
      if ( nc ) { mat.nucleusDot.color.copy( nc ); mat.nucleusDot.emissive.copy( nc ); }
    }
    const mesh = ( geo, m, parent, pos ) => { const o = new Mesh( own( geo ), m ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

    // ---- frames: followed nodes with y up ------------------------------------------------------------------------------------
    const frame = nodeId => {
      const root = new Group(); kit.follow( root, nodeId );
      const stage = new Group(); stage.matrixAutoUpdate = false; stage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); stage.matrixWorldNeedsUpdate = true;
      root.add( stage ); return { root, stage };
    };
    const S = frame( 'view' ).stage;

    // ---- studio backdrop: a soft pool of light behind the bench, dark like the sim (a light one in projector mode) -----------
    const backTex = ( c0, c1 ) => own( canvasTexture( 512, 512, ( g, w, h ) => {
      const gr = g.createRadialGradient( w * 0.42, h * 0.46, 0, w * 0.5, h * 0.5, w * 0.5 );
      gr.addColorStop( 0, rgba( c0, 1 ) ); gr.addColorStop( 0.13, rgba( c0.clone().lerp( c1, 0.45 ), 1 ) ); gr.addColorStop( 0.32, rgba( c1, 1 ) ); gr.addColorStop( 1, rgba( c1, 1 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const darkBack = backTex( col.dark.clone().lerp( col.line, 0.1 ), col.dark.clone().multiplyScalar( 0.55 ) );
    const lightBack = backTex( col.top, col.bottom );
    const backdrop = mesh( new PlaneGeometry( 8000, 8000 ), own( new MeshBasicMaterial( { map: darkBack, toneMapped: false, depthWrite: false } ) ), null );
    backdrop.position.set( 0, 0, -3500 ); backdrop.renderOrder = -10; backdrop.frustumCulled = false; backdrop.userData.noPick = true;
    kit.add( backdrop );

    // ================= alpha source: lead block, brass collimator, chrome bezel round PhET's button =======================
    const gb = layoutBounds( 'gunBody' ), gn = layoutBounds( 'gunNozzle' ), bt = layoutBounds( 'gunButton' );
    const BLOCK_D = 130; // deep enough to carry the foil posts behind the collimator (the depth is not seen in the square-on view)
    const source = new Group(); source.name = 'source'; source.position.copy( L( gb.centerX, gb.centerY ) ); S.add( source );
    mesh( new RoundedBoxGeometry( gb.width, gb.height, BLOCK_D, 4, 5 ), mat.lead, source );
    for ( const dy of [ gb.height / 2 - 7, -gb.height / 2 + 7 ] ) { // steel straps round the block
      mesh( new RoundedBoxGeometry( gb.width + 1.6, 4, BLOCK_D + 1.6, 2, 1.2 ), mat.aluminium, source, new Vector3( 0, dy, 0 ) );
    }
    const bezel = mesh( new TorusGeometry( bt.width / 2 + 1.6, 1.8, 12, 48 ), mat.chrome, source, new Vector3( bt.centerX - gb.centerX, -( bt.centerY - gb.centerY ), BLOCK_D / 2 + 0.4 ) );
    bezel.name = 'buttonBezel';
    const collimator = new Group(); collimator.name = 'collimator';
    const cH = gb.minY - gn.minY, cR = gn.width / 2;
    collimator.position.copy( L( gn.centerX, gn.minY + cH / 2 ) ); S.add( collimator );
    mesh( new CylinderGeometry( cR, cR, cH, 56 ), mat.brass, collimator );
    mesh( new CylinderGeometry( cR + 1.6, cR + 1.6, 3.5, 56 ), mat.brass, collimator, new Vector3( 0, -cH / 2 + 1.75, 0 ) );
    mesh( new TorusGeometry( cR - 0.9, 0.9, 10, 56 ), mat.brass, collimator, new Vector3( 0, cH / 2, 0 ) ).rotation.x = Math.PI / 2;
    mesh( new CylinderGeometry( cR * 0.42, cR * 0.42, 0.6, 40 ), mat.bore, collimator, new Vector3( 0, cH / 2 + 0.05, 0 ) ); // the bore the beam leaves through
    // the collimator anchor sits on the 2D nozzle centre (the 3D tube ends on the block top, the 2D nozzle overlaps the body by 5 px)
    const nozzleCentre = L( gn.centerX, gn.centerY );

    // ================= gold foil in an aluminium frame, tilted so its top face shows as in the 2D picture =====================
    const tb = layoutBounds( 'target' );
    const FRAME_T = 3, FRAME_W = 6, OUT = tb.width;
    const tilt = Math.asin( Math.min( 0.9, ( tb.height - FRAME_T ) / OUT ) );
    const foil = new Group(); foil.name = 'foil'; foil.position.copy( L( tb.centerX, tb.centerY ) ); foil.rotation.x = tilt; S.add( foil );
    {
      const sh = new Shape(); sh.moveTo( -OUT / 2, -OUT / 2 ); sh.lineTo( OUT / 2, -OUT / 2 ); sh.lineTo( OUT / 2, OUT / 2 ); sh.lineTo( -OUT / 2, OUT / 2 ); sh.closePath();
      const hole = new Path(); const IN = OUT / 2 - FRAME_W; hole.moveTo( -IN, -IN ); hole.lineTo( -IN, IN ); hole.lineTo( IN, IN ); hole.lineTo( IN, -IN ); hole.closePath(); sh.holes.push( hole );
      const fg = new ExtrudeGeometry( sh, { depth: FRAME_T - 1, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.5, bevelSegments: 2 } );
      fg.translate( 0, 0, -( FRAME_T - 1 ) / 2 ); fg.rotateX( -Math.PI / 2 );
      mesh( fg, mat.aluminium, foil );
      mesh( new BoxGeometry( OUT - 2 * FRAME_W + 1.2, 0.5, OUT - 2 * FRAME_W + 1.2 ), mat.gold, foil ); // the leaf, held in the frame's groove
    }
    foil.updateMatrix();
    // two chrome posts from the frame's back strip down to the top of the lead block (behind the collimator and the beam)
    const posts = new Group(); posts.name = 'foilPosts'; S.add( posts );
    for ( const sx of [ -1, 1 ] ) {
      const top = new Vector3( sx * 24, -FRAME_T / 2, -( OUT / 2 - FRAME_W / 2 ) ).applyMatrix4( foil.matrix );
      const bottomY = -gb.minY;
      const h = top.y - bottomY;
      mesh( new CylinderGeometry( 1.8, 1.8, h, 16 ), mat.chrome, posts, new Vector3( top.x, ( top.y + bottomY ) / 2, top.z ) );
      mesh( new RoundedBoxGeometry( 6, 4, 6, 2, 1 ), mat.chrome, posts, new Vector3( top.x, top.y - 1.5, top.z ) );     // clamp under the frame
      mesh( new CylinderGeometry( 3.4, 3.8, 2.4, 20 ), mat.chrome, posts, new Vector3( top.x, bottomY + 1.2, top.z ) ); // foot on the block
    }

    // ================= beam: from the collimator bore to the underside of the foil ===========================================
    const bb = layoutBounds( 'beam' );
    const beam = new Group(); beam.name = 'beam'; S.add( beam );
    {
      // a vertical column whose top follows the tilted foil underside (no gap between beam and foil)
      const foilUnderY = z => { // stage y of the leaf's underside above stage depth z, on the beam axis
        const n = new Vector3( 0, 1, 0 ).applyQuaternion( foil.quaternion ), p0 = foil.position.clone().addScaledVector( n, -0.3 );
        return p0.y - ( n.z * ( z - p0.z ) ) / n.y;
      };
      const column = ( r, m ) => {
        const geo = new CylinderGeometry( r, r, 1, 48, 1, true );
        const pos = geo.attributes.position;
        for ( let i = 0; i < pos.count; i++ ) {
          const z = pos.getZ( i );
          pos.setY( i, pos.getY( i ) > 0 ? foilUnderY( z ) : -gn.minY );
          pos.setX( i, pos.getX( i ) + bb.centerX );
        }
        geo.computeVertexNormals();
        const o = mesh( geo, m, beam ); o.renderOrder = 5; o.userData.noPick = true; return o;
      };
      column( bb.width / 2, mat.beamSoft );
      column( bb.width * 0.22, mat.beamCore );
    }

    // ================= vacuum chamber: aluminium bezel round the observation window, glass, dark interior ====================
    const sb = layoutBounds( spaceId );
    const cx = sb.centerX, cy = sb.centerY, half = sb.width / 2;
    const span = ( kit.read( 'boundsMaxX' ) - kit.read( 'boundsMinX' ) ) || 255;
    const K = ( sb.width + 2 * SPACE_BUFFER ) / span; // layout px per model unit (ModelViewTransform2 of RSBaseScreenView)
    const chamber = new Group(); chamber.name = 'chamber'; chamber.position.copy( L( cx, cy ) ); S.add( chamber );
    const FW = 8; // bezel width: stays clear of the scale bar below (it starts 10 px under the window)
    {
      const o = half + FW;
      const sh = new Shape(); sh.moveTo( -o, -o ); sh.lineTo( o, -o ); sh.lineTo( o, o ); sh.lineTo( -o, o ); sh.closePath();
      const hole = new Path(); hole.moveTo( -half, -half ); hole.lineTo( -half, half ); hole.lineTo( half, half ); hole.lineTo( half, -half ); hole.closePath(); sh.holes.push( hole );
      const geo = new ExtrudeGeometry( sh, { depth: BEZEL_DEPTH - 2, bevelEnabled: true, bevelThickness: 1, bevelSize: 1, bevelSegments: 3 } );
      geo.translate( 0, 0, BEZEL_Z + 1 );
      mesh( geo, mat.aluminium, chamber ).name = 'bezel';
      for ( const [ sx, sy ] of [ [ -1, -1 ], [ 1, -1 ], [ 1, 1 ], [ -1, 1 ] ] ) {
        const bolt = mesh( new SphereGeometry( 2.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.chrome, chamber, new Vector3( sx * ( half + FW / 2 ), sy * ( half + FW / 2 ), BEZEL_Z + BEZEL_DEPTH ) );
        bolt.rotation.x = Math.PI / 2;
      }
      const backTexture = own( canvasTexture( 256, 256, ( g, w, h ) => {
        const gr = g.createRadialGradient( w * 0.45, h * 0.4, 0, w / 2, h / 2, w * 0.72 );
        gr.addColorStop( 0, rgba( col.dark.clone().lerp( col.line, 0.07 ), 1 ) ); gr.addColorStop( 1, rgba( col.dark.clone().multiplyScalar( 0.5 ), 1 ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } ) );
      mat.interior.map = backTexture;
      const back = mesh( new PlaneGeometry( sb.width + 2, sb.width + 2 ), mat.interior, chamber, new Vector3( 0, 0, BACK_Z + 0.5 ) );
      back.userData.noPick = true;
      const glass = mesh( new PlaneGeometry( sb.width, sb.width ), mat.glass, chamber, new Vector3( 0, 0, GLASS_Z ) );
      glass.renderOrder = 8;
    }
    const inner = new Group(); inner.name = 'inner'; inner.position.copy( L( cx, cy ) ); S.add( inner );
    const toInner = p => new Vector3( p.x * K, p.y * K, 0 ); // model (y up) -> inner (y up, layout px)

    // ---- alpha particles: dots (atom scale) or four nucleons (nucleus scale, pudding) at the model's positions --------------
    const pxPerFm = sb.width / ( NUCLEAR_WINDOW_M * 1e15 );          // 「원자핵 규모」: the window is 1.5 x 10^-13 m wide
    const alphaNuc = alphaOffsets( NUCLEON_RADIUS_FM * pxPerFm );     // to the scale bar
    const alphaPud = alphaOffsets( PHET_NUCLEON_R * 0.9 );            // pudding screen: PhET's 2D alpha size (a diagram at that scale)
    const alphaGroup = new Group(); alphaGroup.name = 'alphaParticles'; inner.add( alphaGroup );
    const inst = ( geo, m, max ) => { const im = new InstancedMesh( own( geo ), m, max ); im.frustumCulled = false; im.count = 0; alphaGroup.add( im ); return im; };
    const dots = inst( new SphereGeometry( DOT_R, 20, 14 ), mat.alphaDot, MAX_PARTICLES );
    const alphaGeoR = pudding ? PHET_NUCLEON_R * 0.9 : NUCLEON_RADIUS_FM * pxPerFm;
    const aP = inst( new SphereGeometry( alphaGeoR, 18, 12 ), mat.alphaProton, 2 * MAX_PARTICLES );
    const aN = inst( new SphereGeometry( alphaGeoR, 18, 12 ), mat.alphaNeutron, 2 * MAX_PARTICLES );
    // tracks: one ribbon mesh in the plane, rebuilt each frame from the model's position history (ParticleSpaceNode style)
    const tPos = new Float32Array( MAX_TRACE_POINTS * 2 * 3 ), tCol = new Float32Array( MAX_TRACE_POINTS * 2 * 4 ), tIdx = new Uint32Array( MAX_TRACE_POINTS * 6 );
    const traceGeo = own( new BufferGeometry() );
    traceGeo.setAttribute( 'position', new BufferAttribute( tPos, 3 ).setUsage( DynamicDrawUsage ) );
    traceGeo.setAttribute( 'color', new BufferAttribute( tCol, 4 ).setUsage( DynamicDrawUsage ) );
    traceGeo.setIndex( new BufferAttribute( tIdx, 1 ).setUsage( DynamicDrawUsage ) );
    traceGeo.setDrawRange( 0, 0 );
    const traces = new Mesh( traceGeo, mat.trace ); traces.frustumCulled = false; traces.renderOrder = 4; traces.userData.noPick = true; alphaGroup.add( traces );
    const traceColor = { atom: pudding ? null : traceColorOf( 'atomSpace' ), nucleus: pudding ? null : traceColorOf( 'nucleusSpace' ), pudding: pudding ? traceColorOf( 'plumSpace' ) : null };

    // ---- screen 1 scenes: atoms (「원자 규모」) and the nucleus (「원자핵 규모」) ---------------------------------------------
    let atomView = null, nucleusView = null, nucleusGroup = null, nucP = null, nucN = null;
    let nucleusKey = '', nucleusRadiusPx = 0;
    if ( !pudding ) {
      atomView = new Group(); atomView.name = 'atomView'; inner.add( atomView );
      const radii = energyLevelRadii();
      const dashGeos = [];
      for ( const r of radii ) {
        const n = Math.floor( 2 * Math.PI * r / ( 2 * RING_DASH ) ), arc = RING_DASH / r;
        for ( let i = 0; i < n; i++ ) {
          const g = new TorusGeometry( r, 0.55, 3, Math.max( 2, Math.ceil( RING_DASH / 2.5 ) ), arc );
          g.rotateZ( i * 2 * Math.PI / n ); dashGeos.push( g );
        }
      }
      const ringGeo = own( mergeGeometries( dashGeos ) ); dashGeos.forEach( g => g.dispose() );
      const dotGeo = own( new SphereGeometry( DOT_R, 20, 14 ) );
      const atoms = kit.read( 'atoms' ) || [];
      for ( const a of atoms ) {
        if ( !a || !a.position ) { continue; }
        const p = toInner( a.position );
        const rings = new Mesh( ringGeo, mat.ring ); rings.position.set( p.x, p.y, -( 2 * DOT_R + LANE_GAP + 3 ) ); rings.renderOrder = 3; rings.userData.noPick = true; atomView.add( rings );
        const dot = new Mesh( dotGeo, mat.nucleusDot ); dot.position.set( p.x, p.y, -( 2 * DOT_R + LANE_GAP ) ); atomView.add( dot ); // behind the alpha dots (radius 2 at z = 0)
      }
      nucleusView = new Group(); nucleusView.name = 'nucleusView'; inner.add( nucleusView );
      nucleusGroup = new Group(); nucleusGroup.name = 'nucleus'; nucleusView.add( nucleusGroup );
      const rn = NUCLEON_RADIUS_FM * pxPerFm;
      const turned = new Group(); turned.rotation.set( 0.61, 0.93, 0.27 ); nucleusGroup.add( turned ); // lattice rows off the screen axes (a turn keeps every distance)
      const ng = n => { const im = new InstancedMesh( own( new SphereGeometry( rn, 16, 12 ) ), n, 260 ); im.frustumCulled = false; im.count = 0; turned.add( im ); return im; };
      nucP = ng( mat.proton ); nucN = ng( mat.neutron );
    }
    const tmp = new Object3D();
    const buildNucleus = ( Z, N ) => {
      const key = `${Z}/${N}`;
      if ( key === nucleusKey ) { return; }
      nucleusKey = key;
      const pts = nucleonLattice( Z + N, Z );
      let ip = 0, iN = 0, rmax = 0;
      for ( const p of pts ) {
        tmp.position.set( p.x * pxPerFm, p.y * pxPerFm, p.z * pxPerFm ); tmp.updateMatrix();
        rmax = Math.max( rmax, Math.hypot( p.x, p.y, p.z ) * pxPerFm );
        if ( p.proton && ip < 260 ) { nucP.setMatrixAt( ip++, tmp.matrix ); } else if ( iN < 260 ) { nucN.setMatrixAt( iN++, tmp.matrix ); }
      }
      nucP.count = ip; nucN.count = iN; nucP.instanceMatrix.needsUpdate = true; nucN.instanceMatrix.needsUpdate = true;
      const ballR = rmax + NUCLEON_RADIUS_FM * pxPerFm;
      nucleusGroup.position.z = -( ballR + alphaNuc.extent + LANE_GAP ); // behind the alpha lane (see LANE_GAP)
    };

    // ---- screen 2: the plum pudding atom (Thomson): a lumpy positive cloud with the electrons set in its surface -----------
    let puddingGroup = null;
    if ( pudding ) {
      const rx = half * 0.945, ry = half * 0.835, rz = 150;
      const g = phi => 1 + 0.035 * Math.cos( 5 * phi + 0.6 ) + 0.02 * Math.cos( 9 * phi + 1.7 ); // outline lumps (max 1.055: inside the window)
      const geo = new SphereGeometry( 1, 128, 96 );
      const pos = geo.attributes.position;
      for ( let i = 0; i < pos.count; i++ ) {
        const ux = pos.getX( i ), uy = pos.getY( i ), uz = pos.getZ( i ), s = g( Math.atan2( uy, ux ) );
        pos.setXYZ( i, rx * s * ux, ry * s * uy, rz * uz );
      }
      geo.computeVertexNormals();
      puddingGroup = new Group(); puddingGroup.name = 'pudding'; inner.add( puddingGroup );
      const zc = -( rz + alphaPud.extent + LANE_GAP + ELECTRON_R ); // its front point and the electrons in it stay behind the alpha lane
      puddingGroup.position.z = zc;
      mesh( geo, mat.pudding, puddingGroup );
      const eGeo = own( new SphereGeometry( ELECTRON_R, 14, 10 ) );
      const els = puddingElectrons( 80, rx * 0.9, ry * 0.9 );
      const eInst = new InstancedMesh( eGeo, mat.electron, els.length ); eInst.frustumCulled = false;
      els.forEach( ( e, i ) => {
        const s = g( Math.atan2( e.y / ry, e.x / rx ) ), ux = e.x / ( rx * s ), uy = e.y / ( ry * s );
        tmp.position.set( e.x, e.y, rz * Math.sqrt( Math.max( 0, 1 - ux * ux - uy * uy ) ) ); tmp.updateMatrix(); // centre on the surface: half set in the pudding
        eInst.setMatrixAt( i, tmp.matrix );
      } );
      puddingGroup.add( eInst );
    }

    // ---- registration (V13 rows) -----------------------------------------------------------------------------------------
    kit.register( 'source', source, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'collimator', collimator, { anchor: [ nozzleCentre.x - collimator.position.x, nozzleCentre.y - collimator.position.y, 0 ] } );
    kit.register( 'beam', beam, { anchor: [ bb.centerX, -bb.centerY, 0 ] } );
    kit.register( 'foil', foil, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'chamber', chamber, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'alphaParticles', alphaGroup, { anchor: [ 0, 0, 0 ], value: () => drawnParticles } );
    if ( !pudding ) {
      kit.register( 'nucleus', nucleusGroup, { anchor: [ 0, 0, 0 ], value: () => nucleusRadiusPx } ); // anchor: the nucleus centre (z does not show in the square-on view)
      // the nucleons drawn (nucleonLattice: one ball per proton and neutron of the model, V14 trend against the proton count). Their places
      // are a diagram: the 「개념도」 label of the nucleonLattice row says so in the nucleus view only (derived[].when on sceneProperty), the
      // energyLevelRadii row's label covers the atom view
      kit.register( 'nucleons', nucleusGroup, { anchor: [ 0, 0, 0 ], value: () => nucP.count + nucN.count } );
      kit.register( 'atomView', atomView, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'nucleusView', nucleusView, { anchor: [ 0, 0, 0 ] } );
    }
    else { kit.register( 'pudding', puddingGroup, { anchor: [ 0, 0, 0 ] } ); }

    // ---- per frame ---------------------------------------------------------------------------------------------------------
    let drawnParticles = 0;
    const clear = new Color(), wc = [ new Vector3(), new Vector3() ];
    const beamNode = kit.node( 'beam' );
    const setTrace = ( list, style, c ) => {
      const w = TRACE_W[ style ] / 2;
      let v = 0, ii = 0;
      for ( const rec of list ) {
        const pts = rec && rec.positions;
        if ( !pts || pts.length < 2 ) { continue; }
        const m = pts.length;
        const start = style === 'particle' ? Math.max( 0, m - 1 - FADEOUT_SEGMENTS ) : 0;
        if ( v + ( m - start ) > MAX_TRACE_POINTS ) { break; }
        for ( let j = start; j < m; j++ ) {
          const a = pts[ Math.max( start, j - 1 ) ], b = pts[ Math.min( m - 1, j + 1 ) ], p = pts[ j ];
          let tx = ( b.x - a.x ) * K, ty = ( b.y - a.y ) * K;
          const tl = Math.hypot( tx, ty ) || 1; tx /= tl; ty /= tl;
          const px = p.x * K, py = p.y * K;
          const alpha = style === 'particle' ? Math.max( 0, Math.min( 0.5, 0.5 * ( j - ( m - FADEOUT_SEGMENTS ) ) / FADEOUT_SEGMENTS ) ) : 1;
          tPos.set( [ px - ty * w, py + tx * w, 0, px + ty * w, py - tx * w, 0 ], v * 6 );
          tCol.set( [ c.r, c.g, c.b, alpha, c.r, c.g, c.b, alpha ], v * 8 );
          if ( j > start ) { const q = ( v - 1 ) * 2; tIdx.set( [ q, q + 1, q + 2, q + 1, q + 3, q + 2 ], ii ); ii += 6; }
          v++;
        }
      }
      traceGeo.setDrawRange( 0, ii );
      traceGeo.attributes.position.needsUpdate = true; traceGeo.attributes.color.needsUpdate = true; traceGeo.index.needsUpdate = true;
    };

    return {
      update( k ) {
        // projector mode paints the sim white: the studio backdrop follows the screen colour (dark text stays readable)
        renderer.getClearColor( clear );
        const lightScreen = clear.r * 0.2126 + clear.g * 0.7152 + clear.b * 0.0722 > 0.5;
        const want = lightScreen ? lightBack : darkBack;
        if ( backdrop.material.map !== want ) { backdrop.material.map = want; backdrop.material.needsUpdate = true; }

        // observation window clip planes (world coordinates of the inner frame)
        inner.updateWorldMatrix( true, false );
        wc[ 0 ].set( -half + 1, -half + 1, 0 ).applyMatrix4( inner.matrixWorld ); wc[ 1 ].set( half - 1, half - 1, 0 ).applyMatrix4( inner.matrixWorld );
        const x0 = Math.min( wc[ 0 ].x, wc[ 1 ].x ), x1 = Math.max( wc[ 0 ].x, wc[ 1 ].x ), y0 = Math.min( wc[ 0 ].y, wc[ 1 ].y ), y1 = Math.max( wc[ 0 ].y, wc[ 1 ].y );
        clipPlanes[ 0 ].set( new Vector3( 1, 0, 0 ), -x0 ); clipPlanes[ 1 ].set( new Vector3( -1, 0, 0 ), x1 );
        clipPlanes[ 2 ].set( new Vector3( 0, 1, 0 ), -y0 ); clipPlanes[ 3 ].set( new Vector3( 0, -1, 0 ), y1 );

        // beam: shown with the gun, as strong as PhET's beam colour (faint at atom scale, solid at nucleus scale)
        const on = !!k.read( 'gunOn' );
        beam.visible = on && beamNode.visible;
        const ba = alphaOf( beamNode.fill );
        mat.beamSoft.opacity = 0.07 + 0.12 * ba; mat.beamCore.opacity = 0.08 + 0.16 * ba;

        // which picture: atom scale, nucleus scale, or the pudding
        let style = 'nucleus', tc = traceColor.pudding;
        if ( !pudding ) {
          const atomScene = k.read( 'scene' ) !== 'nucleus';
          atomView.visible = atomScene; nucleusView.visible = !atomScene;
          const Z = k.read( 'protons' ) || 0, N = k.read( 'neutrons' ) || 0;
          buildNucleus( Z, N );
          nucleusRadiusPx = nuclearRadius( Z + N ) * pxPerFm;
          style = atomScene ? 'particle' : 'nucleus';
          tc = atomScene ? traceColor.atom : traceColor.nucleus;
        }

        // particles and tracks from the model's particle list
        const list = k.read( 'particles' ) || [];
        const off = pudding ? alphaPud : alphaNuc;
        let nd = 0, np = 0, nn = 0;
        for ( const rec of list ) {
          const p = rec && rec.positionProperty;
          if ( !p || typeof p.x !== 'number' ) { continue; }
          const x = p.x * K, y = p.y * K;
          if ( style === 'particle' ) { if ( nd < MAX_PARTICLES ) { k.setInstance( dots, nd++, x, y, 0 ); } }
          else if ( np < 2 * MAX_PARTICLES - 1 ) {
            for ( const o of off.protons ) { k.setInstance( aP, np++, x + o.x, y + o.y, o.z ); }
            for ( const o of off.neutrons ) { k.setInstance( aN, nn++, x + o.x, y + o.y, o.z ); }
          }
        }
        dots.count = nd; aP.count = np; aN.count = nn;
        drawnParticles = style === 'particle' ? nd : np / 2;
        const showTrace = !!( view.showAlphaTraceProperty && view.showAlphaTraceProperty.value ); // the sim keeps 「흔적 보기」 on its view, read-only here
        traces.visible = showTrace;
        if ( showTrace ) { setTrace( list, style === 'particle' ? 'particle' : 'nucleus', tc ); }
      },
      dispose() {
        scene3.environment = prevEnv; scene3.environmentIntensity = prevEnvI; renderer.localClippingEnabled = prevClip;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
