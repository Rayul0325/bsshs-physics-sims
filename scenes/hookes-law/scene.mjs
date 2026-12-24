// hookes-law (안내, 시스템, 에너지) as a real-time 3D bench. World units are CSS px; inside every stage the units are PhET layout px
// (x right, y UP = -layout y, z toward the viewer). Read-only: the scene never writes the model.
//   - springs: painted steel coil springs. The coil is PhET's own helix (derive.helixCoil: radius 40 px, PhET's number of turns) at the
//     MODEL length (spring.lengthProperty x the view's px per m), so the extension is the model's; the wire is PhET's stroke width for
//     the spring constant (thicker = stiffer), limited so turns never pass through each other (derive.wireDiameter). Colours are the
//     ones PhET paints the spring and its slider with (read from the 2D art). Ends: an anchor boss on the wall, a coupler between
//     series springs, a crossbar for parallel springs, an end plug where PhET draws the nib.
//   - robotic arm: a mechanical gripper (two forked jaws on a red hinge) on a chrome rod that runs into a fixed housing; the jaws are
//     PhET's own gripper outlines (read from the 2D art, open or closed as PhET shows them), so what is grabbed is what is seen.
//     The arm's draggable hand has its own depth lane: the end plug and wire pass between the jaw cheeks.
//   - wall block and arm housing are bolted to a back wall (no floating parts); studio backdrop with soft shadows.
//   - PhET 2D on top: force and displacement vectors, equilibrium marker, energy bar graph and plots, every control and readout.
//     In 「돌려 보기」 (observation only) the vectors, marker and graphs are hidden (orbitHide).
import {
  Group, Mesh, Color, Vector3, Vector2, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, SphereGeometry, PlaneGeometry,
  CylinderGeometry, ExtrudeGeometry, Shape, BufferGeometry, BufferAttribute, CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator,
  PCFShadowMap, VSMShadowMap, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { helixCoil, wireDiameter, PHET_SPRING } from './derive.mjs';

// 「고정」 oblique view. In x it is PhET's own spring projection (depth z shows as x - z / 4, ParametricSpringNode radius / (radius *
// aspectRatio)), so a 3D coil lies on PhET's 2D coil; a little y shear shows the top faces. It eases out in 「돌려 보기」.
const SHEAR = { x: -PHET_SPRING.radius / ( PHET_SPRING.radius * PHET_SPRING.aspectRatio ), y: -0.18 };
// The hand is what the user grabs (the press goes to PhET's hidden RoboticHandNode), so its front face stays on the 2D art and the
// back shows only a small oblique offset (V15 hitbox); the rod and housing use the same small shear.
const HAND_SHEAR = { x: -0.1, y: -0.08 };
// Depth (z, layout px). The coil reaches |z| = 40 + wire radius (<= 3.75). The spring's end plug (radius 4) and wire stay in |z| < 4,
// the jaw cheeks are at 4.5 <= |z| <= 8 on both sides of them, the hinge block |z| <= 9.5 holds the cheeks and the rod (radius 7).
const JAW = { zi: 4.5, zo: 8 }, HINGE_Z = 9.5, PLUG_R = 4, ROD_R = 7;
const PANEL_Z = -95;         // back wall the wall block and the arm housing are bolted to
const WALL_FRONT = 52;       // front face of the spring wall block (the coil's front is at z <= 43.75)
const LEAD = { straight: 8, bend: 12, plugIn: 2 }; // end leads: straight run along the axis, bend length into the coil, depth into the plug
const COIL_SEG = 40;         // samples per turn (PhET: 40 points per loop)
const LEAD_SEG = 14;
const RADIAL = 10;

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A colour PhET paints with (CSS string, scenery Color, colour Property, or a gradient: its first stop), as a three Color. */
function phetColor( paint, fallback ) {
  let f = paint && typeof paint === 'object' && 'value' in paint && typeof paint.link === 'function' ? paint.value : paint;
  if ( f && Array.isArray( f.stops ) && f.stops.length ) { return phetColor( f.stops[ 0 ].color, fallback ); }
  if ( typeof f === 'string' ) { try { return new Color().setStyle( f ); } catch ( e ) { return fallback.clone(); } }
  if ( f && typeof f.r === 'number' && typeof f.g === 'number' ) { return new Color().setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

const bez = ( a, b, c, d, t ) => { const u = 1 - t; return new Vector3().addScaledVector( a, u * u * u ).addScaledVector( b, 3 * u * u * t ).addScaledVector( c, 3 * u * t * t ).addScaledVector( d, t * t * t ); };

/** A tube along a polyline of fixed point count, rewritten in place (parallel-transport frames). */
class Tube {
  constructor( count, material ) {
    this.n = count;
    const g = new BufferGeometry();
    this.pos = new Float32Array( count * RADIAL * 3 ); this.nor = new Float32Array( count * RADIAL * 3 );
    g.setAttribute( 'position', new BufferAttribute( this.pos, 3 ) ); g.setAttribute( 'normal', new BufferAttribute( this.nor, 3 ) );
    const idx = [];
    for ( let i = 0; i < count - 1; i++ ) {
      for ( let j = 0; j < RADIAL; j++ ) {
        const a = i * RADIAL + j, b = i * RADIAL + ( j + 1 ) % RADIAL, c = a + RADIAL, d = b + RADIAL;
        idx.push( a, c, b, b, c, d );
      }
    }
    g.setIndex( idx );
    this.geometry = g;
    this.mesh = new Mesh( g, material ); this.mesh.castShadow = true; this.mesh.receiveShadow = true;
  }
  set( pts, r ) {
    const T = new Vector3(), N = new Vector3( 0, 1, 0 ), B = new Vector3(), v = new Vector3();
    for ( let i = 0; i < this.n; i++ ) {
      const a = pts[ Math.max( 0, i - 1 ) ], b = pts[ Math.min( this.n - 1, i + 1 ) ];
      T.subVectors( b, a ).normalize();
      N.addScaledVector( T, -N.dot( T ) );
      if ( N.lengthSq() < 1e-8 ) { N.set( 0, 0, 1 ).addScaledVector( T, -T.z ); }
      N.normalize(); B.crossVectors( T, N );
      for ( let j = 0; j < RADIAL; j++ ) {
        const ph = j / RADIAL * Math.PI * 2, c = Math.cos( ph ), s = Math.sin( ph ), k = ( i * RADIAL + j ) * 3;
        v.copy( N ).multiplyScalar( c ).addScaledVector( B, s );
        this.nor[ k ] = v.x; this.nor[ k + 1 ] = v.y; this.nor[ k + 2 ] = v.z;
        this.pos[ k ] = pts[ i ].x + r * v.x; this.pos[ k + 1 ] = pts[ i ].y + r * v.y; this.pos[ k + 2 ] = pts[ i ].z + r * v.z;
      }
    }
    this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.normal.needsUpdate = true;
    this.geometry.computeBoundingSphere(); this.geometry.computeBoundingBox();
  }
}

/**
 * Centre line of one spring in spring-local px (x from the fixed left end, y up, z toward the viewer): a straight lead along the
 * axis, a bend into PhET's helix (front, z = R), the helix, a bend back to the axis, a straight lead to the far end.
 * @param {number} L - model length in px @param {number} loops @param {number} xStart - where the left lead starts @param {number} xEnd - where the right lead ends
 */
function springCentreline( L, loops, xStart, xEnd ) {
  const h = helixCoil( L, loops ), pts = [];
  const t0 = h.tangent( 0 ), t1 = h.tangent( loops ), c0 = h.at( 0 ), c1 = h.at( loops );
  const P0 = new Vector3( c0.x, c0.y, c0.z ), P1 = new Vector3( c1.x, c1.y, c1.z ), T0 = new Vector3( t0.x, t0.y, t0.z ), T1 = new Vector3( t1.x, t1.y, t1.z );
  const aIn = new Vector3( Math.min( LEAD.straight, h.x0 - 6 ), 0, 0 ), aOut = new Vector3( Math.max( L - LEAD.straight, h.x1 + 6 ), 0, 0 );
  pts.push( new Vector3( xStart, 0, 0 ) );
  for ( let i = 0; i < LEAD_SEG; i++ ) { pts.push( bez( aIn, aIn.clone().add( new Vector3( 8, 0, 0 ) ), P0.clone().addScaledVector( T0, -LEAD.bend ), P0, i / LEAD_SEG ) ); }
  for ( let i = 0; i <= loops * COIL_SEG; i++ ) { const p = h.at( i / COIL_SEG ); pts.push( new Vector3( p.x, p.y, p.z ) ); }
  for ( let i = 1; i <= LEAD_SEG; i++ ) { pts.push( bez( P1, P1.clone().addScaledVector( T1, LEAD.bend ), aOut.clone().add( new Vector3( -5, 0, 0 ) ), aOut, i / LEAD_SEG ) ); }
  pts.push( new Vector3( xEnd, 0, 0 ) );
  return { pts, h };
}
/** Spring enamel (r3 colour fit, see springMat): self-lit share of PhET's colour, roughness, specular and environment strength. */
const SPRING_PAINT = { selfLit: 0.55, roughness: 0.45, specular: 0.05, env: 0.15 };
const centrelineCount = loops => 1 + LEAD_SEG + ( loops * COIL_SEG + 1 ) + LEAD_SEG + 1;

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      text: C( T.text ), surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const screen = kit.screenIndex;
    const viewNode = kit.node( 'view' );
    const viewScale = () => { const G = viewNode.getLocalToGlobalMatrix(); return Math.hypot( G.m00(), G.m10() ) || 1; };
    const visibleChain = n => { for ( let a = n; a; a = a.parents && a.parents[ 0 ] ) { if ( !a.visible || a.opacity < 0.5 ) { return false; } } return true; };

    // ---- environment and light rig (restored on dispose) --------------------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const saved = { env: scene3.environment, ei: scene3.environmentIntensity, shadow: renderer.shadowMap.type };
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.5;
    renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    const rig = [];
    for ( const [ l, f ] of [ [ kit.lights.ambient, 0.4 ], [ kit.lights.fill, 0.5 ], [ kit.lights.key, 1.0 ] ] ) {
      if ( !l ) { continue; }
      rig.push( [ l, l.intensity, l.position.clone(), l.shadow ? [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] : null ] );
      l.intensity *= f;
    }
    if ( kit.lights.key ) { const k = kit.lights.key; k.position.set( -0.35, 0.8, 1 ).multiplyScalar( 900 ); if ( k.shadow ) { k.shadow.radius = 8; k.shadow.blurSamples = 16; k.shadow.bias = -0.0005; } }

    // ---- materials ------------------------------------------------------------------------------------------------------------------
    const std = ( color, o ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const mat = {
      chrome: std( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.1 } ),
      steel: std( col.metal.clone().lerp( col.rubber, 0.35 ), { metalness: 0.85, roughness: 0.38 } ),
      wall: std( col.metal.clone().lerp( col.plastic, 0.45 ), { metalness: 0.35, roughness: 0.55 } ),
      dark: std( col.rubber, { metalness: 0.3, roughness: 0.45 } )
    };
    const springMats = new Map();
    /**
     * Painted spring steel in the colour PhET paints this spring (its coil stroke's dominant stop). Satin enamel: the lit body of the wire
     * lands on PhET's own colour (measured r3: median wire pixel within 15/255 of PhET's stop in 고정 and 돌려 보기), so it matches PhET's
     * legend arrows and slider thumbs. Not tone-mapped (the tone curve pulls a saturated yellow toward grey), a self-lit share of the paint
     * colour so the shadow side of the coil keeps the hue, and a weak dielectric reflection (sRGB turns even a few % of white specular into
     * a visibly greyed body) with one soft highlight left on the turns.
     */
    const springMat = c => {
      const key = c.getHexString();
      if ( !springMats.has( key ) ) {
        springMats.set( key, own( new MeshPhysicalMaterial( { color: c, emissive: c, emissiveIntensity: SPRING_PAINT.selfLit, metalness: 0, roughness: SPRING_PAINT.roughness,
          specularIntensity: SPRING_PAINT.specular, envMapIntensity: SPRING_PAINT.env, toneMapped: false } ) ) );
      }
      return springMats.get( key );
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( own( geo ), m ) ); o.position.set( x, y, z ); parent.add( o ); return o; };

    // ---- stages: followed frames, y up, oblique 「고정」 shear ---------------------------------------------------------------------
    const stages = [];
    const makeStage = ( parent, sh ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.shear = sh; parent.add( g ); stages.push( g ); return g; };
    let shear = kit.mode === 'fixed' ? 1 : 0;
    const applyShear = k => { for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, -sh.x * k * sh.zf, 0, -1, -sh.y * k, sh.y * k * sh.zf, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; } };
    const frame = ( nodeId, sh = { ...SHEAR, zf: 0 } ) => { const root = new Group(); kit.follow( root, nodeId ); return { root, stage: makeStage( root, sh ) }; };

    // ---- studio: gradient sphere, a painted back wall fading out, soft shadows on it ---------------------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const lay = frame( 'view' );
    const layout = viewNode.layoutBounds;
    const cx = layout.centerX, cy = layout.centerY;
    const panelTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 ), c = col.surface.clone().lerp( col.floor, 0.5 );
      gr.addColorStop( 0, withAlpha( c, 0.9 ) ); gr.addColorStop( 0.6, withAlpha( c, 0.55 ) ); gr.addColorStop( 1, withAlpha( c, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    // painted like the backdrop (opaque pass, no depth test): it never veils anything in front of it
    const panel = new Mesh( own( new PlaneGeometry( 2600, 1700 ) ), own( new MeshBasicMaterial( { map: panelTexture, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    panel.position.set( cx, -cy, PANEL_Z ); panel.renderOrder = -8; panel.userData.noPick = true; lay.stage.add( panel );
    const shadowCatcher = new Mesh( own( new PlaneGeometry( 2600, 1700 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.14, depthWrite: false } ) ) );
    shadowCatcher.position.set( cx, -cy, PANEL_Z + 0.5 ); shadowCatcher.receiveShadow = true; shadowCatcher.userData.noPick = true; lay.stage.add( shadowCatcher );

    // ---- one spring ---------------------------------------------------------------------------------------------------------------
    const roots = []; // [ root, visible() ] for every followed root of every system
    /**
     * @param {{ node: string, coil: string, len: string, start: 'wall'|'coupler', end: 'plug'|'joint'|'truss', plugNode?: string }} sp
     */
    const makeSpring = ( sp, unit ) => {
      const f = frame( sp.node ), coilNode = kit.node( sp.coil );
      const loops = coilNode.loopsProperty ? coilNode.loopsProperty.value : 10;
      const paint = coilNode.children[ 1 ] ? coilNode.children[ 1 ].stroke : null; // front path: LinearGradient, first stop = PhET's middle (dominant) colour
      const m = springMat( phetColor( paint, col.metal ) );
      const tube = new Tube( centrelineCount( loops ), m ); f.stage.add( tube.mesh ); own( tube.geometry ); tube.mesh.name = 'wire';
      if ( sp.start === 'wall' ) { // anchor boss on the wall face
        const boss = mesh( new CylinderGeometry( 7, 7, 8, 24 ), mat.chrome, f.stage, 2, 0, 0 ); boss.rotation.z = Math.PI / 2; boss.name = 'boss';
      }
      else { // coupler sleeve joining the left spring's end lead to this one
        const sleeve = mesh( new CylinderGeometry( 4.6, 4.6, 12, 20 ), mat.chrome, f.stage, 0, 0, 0 ); sleeve.rotation.z = Math.PI / 2; sleeve.name = 'sleeve';
      }
      let plug = null;
      if ( sp.end === 'plug' ) {
        plug = mesh( new CylinderGeometry( PLUG_R, PLUG_R, 10, 20 ), springMat( phetColor( kit.node( sp.plugNode ).fill, col.rubber ) ), f.stage, 0, 0, 0 );
        plug.rotation.z = Math.PI / 2; plug.name = 'plug';
      }
      let key = '', lengthPx = 0, dia = 0;
      const update = () => {
        const L = kit.read( sp.len ) * unit, lw = coilNode.lineWidthProperty ? coilNode.lineWidthProperty.value : 3;
        const k = `${L.toFixed( 3 )}|${lw.toFixed( 3 )}`;
        if ( k === key ) { return; }
        key = k;
        // wire ends: inside the wall boss, the plug or the crossbar; at a series coupler both wires stop 1 px short of the joint
        // (the sleeve, 12 px long, hides the 2 px gap; ends of two different gauges must not sit inside each other)
        const xStart = 1;
        const xEnd = sp.end === 'plug' ? L + LEAD.plugIn : sp.end === 'joint' ? L - 1 : L;
        const { pts, h } = springCentreline( L, loops, xStart, xEnd );
        dia = wireDiameter( lw, h.pitch );
        tube.set( pts, dia / 2 );
        lengthPx = L;
        if ( plug ) { plug.position.x = L + 5; }
      };
      update();
      // V13 values in CSS px, compared with the 2D spring node's bounds (stroke included): length + wire, coil diameter + wire
      return { root: f.root, update, width: () => ( lengthPx + dia ) * viewScale(), height: () => ( 2 * PHET_SPRING.radius * PHET_SPRING.aspectRatio + dia ) * viewScale() };
    };

    // ---- the robotic arm: rod, red collar, housing (arm node), hand (hand node) --------------------------------------------------
    const V2 = kit.node( 'view' ).translation.constructor;
    const toParent = ( n, x, y ) => n.localToParentPoint( new V2( x, y ) );
    /** Kite shape of a scenery Path as points in hand coordinates (y down), via its own segments. */
    const pathPoints = ( node, chain, per = 16 ) => {
      const out = [];
      for ( const sp of node.shape.subpaths ) {
        for ( const seg of sp.segments ) { for ( let i = 0; i < per; i++ ) { const p = seg.positionAt( i / per ); let q = toParent( node, p.x, p.y ); for ( const a of chain ) { q = toParent( a, q.x, q.y ); } out.push( q ); } }
      }
      return out;
    };
    const clipY = ( poly, keepBelowZero ) => { // Sutherland-Hodgman against y = 0 (hand coordinates, y down)
      const inside = p => ( keepBelowZero ? p.y >= 0 : p.y <= 0 ), out = [];
      for ( let i = 0; i < poly.length; i++ ) {
        const a = poly[ i ], b = poly[ ( i + 1 ) % poly.length ];
        if ( inside( a ) ) { out.push( a ); }
        if ( inside( a ) !== inside( b ) ) { const t = a.y / ( a.y - b.y ); out.push( { x: a.x + ( b.x - a.x ) * t, y: 0 } ); }
      }
      return out;
    };
    const extrude = ( poly, z0, z1, bevel = 0.7 ) => {
      const s = new Shape( poly.map( p => new Vector2( p.x, -p.y ) ) );
      const g = new ExtrudeGeometry( s, { depth: Math.max( 0.1, z1 - z0 - 2 * bevel ), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 } );
      g.translate( 0, 0, z0 + bevel );
      g.userData.prism = { poly: poly.map( p => [ p.x, -p.y ] ), z0, z1 }; // for the QA sweep (vertex-in-solid tests)
      return g;
    };
    const makeArm = ( p, unit, armLeftPath, armRightPath ) => {
      // rod and mount: arm node frame
      const af = frame( `arm${p}`, { ...HAND_SHEAR, zf: 0 } );
      const collarN = kit.node( `collar${p}` ), housingN = kit.node( `housing${p}` ), rodN = kit.node( `rod${p}` ), handN = kit.node( `hand${p}` );
      const red = phetColor( collarN.fill, col.rubber ), grey = phetColor( housingN.fill, col.metal );
      const mRed = std( red, { metalness: 0.2, roughness: 0.35, envMapIntensity: 0.8 } ), mHousing = std( grey, { metalness: 0.85, roughness: 0.32 } );
      const cb = collarN.localBounds, hb = housingN.localBounds; // rectangles: their own (x, y) in the arm frame plus the translation
      const ct = collarN.translation, ht = housingN.translation;
      const cw = cb.width - 0.5, chh = cb.height - 0.5, hw = hb.width - 0.5, hh = hb.height - 0.5;
      mesh( new RoundedBoxGeometry( cw, chh, 32, 2, 1.5 ), mRed, af.stage, ct.x + cw / 2, -( ct.y + chh / 2 ), 0 ).name = 'collar';
      mesh( new RoundedBoxGeometry( hw, hh, 60, 3, 3 ), mHousing, af.stage, ht.x + hw / 2, -( ht.y + hh / 2 ), 0 ).name = 'housing';
      const brD = -30 - PANEL_Z; // bracket from the housing's back face to the back wall
      mesh( new RoundedBoxGeometry( 14, 30, brD + 2, 2, 2 ), mat.steel, af.stage, ht.x + hw / 2, -( ht.y + hh / 2 ), PANEL_Z + brD / 2 ).name = 'bracket';
      const rod = new Group(); af.stage.add( rod );
      const rodMesh = mesh( new CylinderGeometry( ROD_R, ROD_R, 1, 28, 1 ), mat.chrome, rod ); rodMesh.rotation.z = Math.PI / 2; rodMesh.name = 'rod';
      const handRight = handN.localBounds.maxX;      // the hinge's right end (the same with open or closed jaws)
      const rodRight = housingN.left + 10;           // RoboticArmNode: the arm rectangle ends 10 px inside the housing
      const armRight = kit.read( armRightPath );
      let rodLen = 0;
      const updateRod = () => {
        const handX = unit * ( kit.read( armLeftPath ) - armRight ); // RoboticArmNode: hand x = unitDisplacementLength * (left - right)
        const left = handX + handRight - 10;
        rodLen = Math.max( 1, rodRight - left );
        rod.position.x = ( left + rodRight ) / 2; rod.scale.x = rodLen; // the unit cylinder lies along x (mesh rotation): the group's x scale is its length
      };
      updateRod();

      // hand: jaws from PhET's gripper arcs, red hinge, chrome pin
      const hf = frame( `hand${p}`, { ...HAND_SHEAR, zf: HINGE_Z } );
      const grip = phetColor( handN.children[ 0 ].stroke, col.rubber );
      const mJaw = std( grip, { metalness: 0.6, roughness: 0.35, envMapIntensity: 0.9 } );
      const mCheek = std( col.metal.clone().lerp( grip, 0.55 ), { metalness: 0.8, roughness: 0.42, envMapIntensity: 0.7 } ); // dark steel cheek plates
      const jaws = []; // [ group, 2D gripper node ]
      for ( let i = 0; i < 4; i++ ) {
        const gn = handN.children[ i ], arc = gn.shape.subpaths[ 0 ].segments[ 0 ];
        const r = arc.radius, ro = r + gn.lineWidth / 2, a0 = arc.startAngle, a1 = arc.endAngle, mid = ( a0 + a1 ) / 2, half = Math.abs( a1 - a0 ) / 2;
        const beta = Math.acos( MathUtils.clamp( r * Math.cos( half ) / ro, -1, 1 ) ), poly = [];
        for ( let k = 0; k <= 48; k++ ) { const a = mid - beta + 2 * beta * k / 48; const q = toParent( gn, arc.center.x + ro * Math.cos( a ), arc.center.y + ro * Math.sin( a ) ); poly.push( { x: q.x, y: q.y } ); }
        const bottom = Math.sin( mid ) > 0; // y down: the lower jaw
        const clipped = clipY( poly, bottom );
        // grip rim: PhET's gripper stroke itself (arc band r - w/2 .. r + w/2), in PhET's gripper colour, a little proud of the plate
        const band = [], ri = r - gn.lineWidth / 2;
        for ( let k = 0; k <= 48; k++ ) { const a = a0 + ( a1 - a0 ) * k / 48; const q = toParent( gn, arc.center.x + ro * Math.cos( a ), arc.center.y + ro * Math.sin( a ) ); band.push( { x: q.x, y: q.y } ); }
        for ( let k = 48; k >= 0; k-- ) { const a = a0 + ( a1 - a0 ) * k / 48; const q = toParent( gn, arc.center.x + ri * Math.cos( a ), arc.center.y + ri * Math.sin( a ) ); band.push( { x: q.x, y: q.y } ); }
        const rim = clipY( band, bottom );
        const g = new Group(); hf.stage.add( g );
        for ( const sgn of [ 1, -1 ] ) {
          const [ z0, z1 ] = sgn > 0 ? [ JAW.zi, JAW.zo ] : [ -JAW.zo, -JAW.zi ];
          mesh( extrude( clipped, z0, z1 ), mCheek, g ).name = 'cheek';
          mesh( extrude( rim, sgn > 0 ? z0 : z0 - 0.4, sgn > 0 ? z1 + 0.4 : z1 ), mJaw, g ).name = 'rim'; // outer face 0.4 proud, inner face flush (plug gap)
        }
        jaws.push( [ g, gn ] );
      }
      const hingeN = handN.children[ 4 ];
      const pivotPts = pathPoints( hingeN.children[ 0 ], [ hingeN ], 2 ), bodyPts = pathPoints( hingeN.children[ 3 ], [ hingeN ], 12 );
      mesh( extrude( pivotPts.map( q => ( { x: q.x, y: q.y } ) ), -HINGE_Z, HINGE_Z, 1 ), mRed, hf.stage ).name = 'pivot';
      mesh( extrude( bodyPts.map( q => ( { x: q.x, y: q.y } ) ), -HINGE_Z, HINGE_Z, 1.2 ), mRed, hf.stage ).name = 'body';
      const pc = toParent( hingeN, hingeN.children[ 1 ].translation.x, hingeN.children[ 1 ].translation.y );
      const pin = mesh( new CylinderGeometry( 3.2, 3.2, 2 * HINGE_Z + 2.4, 20 ), mat.chrome, hf.stage, pc.x, -pc.y, 0 ); pin.rotation.x = Math.PI / 2; pin.name = 'pin';
      const updateHand = () => { for ( const [ g, gn ] of jaws ) { g.visible = gn.visible; } };
      updateHand();
      return { armRoot: af.root, handRoot: hf.root, rod, rodMesh, update: () => { updateRod(); updateHand(); }, rodWidth: () => rodLen * viewScale() };
    };

    // ---- the wall block (system frame) --------------------------------------------------------------------------------------------
    const makeWall = ( sysStage, wallNodeId, sysNode ) => {
      const wn = kit.node( wallNodeId );
      const b = wn.bounds; // in the system node's frame (WallNode is a direct child)
      const w = b.width - 1, h = b.height - 1, depth = WALL_FRONT - PANEL_Z;
      const m = std( phetColor( wn.children[ 0 ] && wn.children[ 0 ].fill, col.metal ).lerp( col.metal, 0.3 ), { metalness: 0.4, roughness: 0.5 } );
      mesh( new RoundedBoxGeometry( w, h, depth, 3, 4 ), m, sysStage, b.minX + 0.5 + w / 2, -( b.centerY ), PANEL_Z + depth / 2 ).name = 'wall';
      return sysNode;
    };

    // ---- systems on this screen -----------------------------------------------------------------------------------------------------
    const updaters = [];
    const unitOf = ( armNodeId, armRightPath ) => { const r = kit.read( armRightPath ); const x = kit.node( armNodeId ).translation.x; return r > 0 && x > 0 ? x / r : 225; };
    /** One spring system: springs, wall, arm, hand, optional crossbar, shown while its 2D system node is. */
    const makeSystem = o => {
      const sysNode = kit.node( o.sys ), sf = frame( o.sys );
      const unit = unitOf( `arm${o.p}`, o.armRight );
      makeWall( sf.stage, o.wall, sysNode );
      const arm = makeArm( o.p, unit, o.armLeft, o.armRight );
      const springs = o.springs.map( s => ( { ...s, obj: makeSpring( s, unit ) } ) );
      let truss = null;
      if ( o.truss ) {
        const tf = frame( o.truss ), tn = kit.node( o.truss );
        const b = tn.localBounds; // Line from the top spring's axis - 10 to the bottom one's + 10, stroke 4
        const barCol = phetColor( tn.stroke, col.rubber ), mBar = std( barCol, { metalness: 0.6, roughness: 0.35 } );
        mesh( new RoundedBoxGeometry( 6, b.height - 4 + 6, 2 * PLUG_R, 2, 1.5 ), mBar, tf.stage, 0, -b.centerY, 0 ).name = 'bar';
        const plug = mesh( new CylinderGeometry( PLUG_R, PLUG_R, 10, 20 ), springMat( phetColor( kit.node( o.plugNode ).fill, col.rubber ) ), tf.stage, 5, 0, 0 ); plug.rotation.z = Math.PI / 2; plug.name = 'plug';
        truss = tf.root;
      }
      // registration order: draggable hand first, then everything with its own value row, then the static frames (a frame owns what
      // no earlier registration took, AGENTS.md 14)
      kit.register( `hand${o.p}`, arm.handRoot, { anchor: [ 0, 0, 0 ], draggable: true, node: `hand${o.p}` } );
      kit.register( `rod${o.p}`, arm.rod, { anchor: [ 0, 0, 0 ], value: arm.rodWidth } );
      for ( const s of springs ) {
        kit.register( s.node, s.obj.root, { anchor: [ 0, 0, 0 ] } );
        kit.register( `${s.node}Len`, s.obj.root, { anchor: [ 0, 0, 0 ], value: s.obj.width } );
        kit.register( `${s.node}Thick`, s.obj.root, { anchor: [ 0, 0, 0 ], value: s.obj.height } );
      }
      if ( truss ) { kit.register( 'truss', truss, { anchor: [ 0, 0, 0 ] } ); }
      kit.register( `armMount${o.p}`, arm.armRoot, { anchor: [ 0, 0, 0 ] } );
      kit.register( o.sys, sf.root, { anchor: [ 0, 0, 0 ] } );
      const all = [ sf.root, arm.armRoot, arm.handRoot, ...springs.map( s => s.obj.root ), ...( truss ? [ truss ] : [] ) ];
      updaters.push( () => {
        const on = visibleChain( sysNode );
        for ( const r of all ) { r.visible = on; }
        arm.update(); // also while hidden (the other system of 시스템): its geometry is the model's the moment it shows
        for ( const s of springs ) { s.obj.update(); }
      } );
    };

    if ( screen === 0 ) {
      for ( const n of [ 1, 2 ] ) {
        makeSystem( { p: n, sys: `sys${n}`, wall: `wall${n}`, armLeft: `armLeft${n}`, armRight: `armRight${n}`,
          springs: [ { node: `spring${n}`, coil: `coil${n}`, len: `len${n}`, start: 'wall', end: 'plug', plugNode: `nib${n}` } ] } );
      }
    }
    else if ( screen === 1 ) {
      makeSystem( { p: 'S', sys: 'seriesSys', wall: 'sWall', armLeft: 'sArmLeft', armRight: 'sArmRight',
        springs: [ { node: 'sLeft', coil: 'sLeftCoil', len: 'sLen1', start: 'wall', end: 'joint' }, { node: 'sRight', coil: 'sRightCoil', len: 'sLen2', start: 'coupler', end: 'plug', plugNode: 'sNib' } ] } );
      makeSystem( { p: 'P', sys: 'parallelSys', wall: 'pWall', armLeft: 'pArmLeft', armRight: 'pArmRight', truss: 'pTruss', plugNode: 'pNib',
        springs: [ { node: 'pTop', coil: 'pTopCoil', len: 'pLen1', start: 'wall', end: 'truss' }, { node: 'pBottom', coil: 'pBottomCoil', len: 'pLen2', start: 'wall', end: 'truss' } ] } );
    }
    else {
      makeSystem( { p: 'E', sys: 'sysE', wall: 'wallE', armLeft: 'armLeftE', armRight: 'armRightE',
        springs: [ { node: 'springE', coil: 'coilE', len: 'lenE', start: 'wall', end: 'plug', plugNode: 'nibE' } ] } );
    }

    applyShear( shear );
    for ( const u of updaters ) { u(); }
    let last = performance.now();
    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        for ( const u of updaters ) { u(); }
      },
      dispose() {
        scene3.environment = saved.env; scene3.environmentIntensity = saved.ei; renderer.shadowMap.type = saved.shadow || PCFShadowMap; renderer.shadowMap.needsUpdate = true;
        for ( const [ l, v, pos, sh ] of rig ) { l.intensity = v; l.position.copy( pos ); if ( sh && l.shadow ) { [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] = sh; } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
