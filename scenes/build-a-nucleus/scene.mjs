// build-a-nucleus (screens 「붕괴」 and 「차트 소개」) as a real-time 3D tabletop: glossy protons and neutrons at PhET's size (radius
// 10 layout px), the nucleus packed in depth around PhET's own on-screen places, the electron cloud, the emitted electrons,
// positrons and alpha particles in flight, the two nucleon creators as chrome cups holding a stack of nucleons, and on 「차트 소개」
// the shell model's energy-level rails with the nucleons resting on them plus the small atom above. World units are layout px of the
// PhET screen (y up). Read-only: every place, type and size comes from the model (kit.read of the particle lists) or from PhET's own
// nodes (kit.follow; cloud radius, creator state). The fixed view is orthographic (truth projection "ortho"): depth never moves a
// sphere on screen, so the nucleus can be packed in 3D (derive.mjs packNucleus) and still sit on PhET's discs to the pixel.
//
// Hidden 2D nodes and what is drawn instead: the 22 nucleon layers of the atom node, the electron cloud, the creator icons, and on
// 「차트 소개」 the energy-level lines and the shell nucleons. Grabbing works as in 2D: the press goes to the hidden PhET nodes.
// Grabbable objects (V15 hitbox): 'nucleus' (「붕괴」: every particle PhET keeps in the 22 layers), the 'shell' pool (「차트 소개」: one
// sphere per particle view, following it), and the two creators 'protonStack' / 'neutronStack' (a press there makes a new nucleon).
import {
  Group, Mesh, Color, Vector3, MeshPhysicalMaterial, MeshBasicMaterial, ShaderMaterial,
  SphereGeometry, CylinderGeometry, LatheGeometry, TorusGeometry, PlaneGeometry, CanvasTexture, BackSide, PMREMGenerator, BufferAttribute, MathUtils, Vector2, SRGBColorSpace
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { packNucleus, levelFill } from './derive.mjs';
import { stackForward, ballSites } from './pack.mjs';

const LAYERS = 22;             // build-a-nucleus BANConstants.NUMBER_OF_NUCLEON_LAYERS (pinned 36c23ad): layer 0 = front
const MINI_LAYERS = 5;         // the 「차트 소개」 small atom holds at most 10 + 12 nucleons: shred's spiral uses layers 0..4
const FLY_BASE = 14;           // 「차트 소개」: a nucleon on its way (or dragged) rides in front of the rails (sphere 10 + rail 2.5 + gap)
const RAIL_R = [ 1.5, 2.5 ];   // energy-level rail radius: partly filled / full (PhET draws line width 1 / 4)
const BALL_EASE = 6;           // 1/s: how fast the nucleus re-stacks into a ball when 「돌려 보기」 starts (and back)
const FADE_S = 1;

/**
 * The colour PhET paints with: a scenery Color ({ r, g, b } 0..255, also the detached copy kit.read gives of a particle's
 * colorProperty), a CSS string, a Property of either, or a gradient (its LAST stop: shred ParticleNode's gradient runs from white to
 * the particle colour; `first` takes stop 0, the cloud's centre colour). Null when there is nothing to read (e.g. 'transparent').
 */
function phetColor( p, first = false ) {
  let v = p;
  if ( v && typeof v === 'object' && Array.isArray( v.stops ) && v.stops.length ) { v = v.stops[ first ? 0 : v.stops.length - 1 ].color; }
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  if ( v && typeof v === 'object' && typeof v.r === 'number' ) { return new Color().setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ); }
  if ( typeof v === 'string' && v !== 'transparent' ) { try { return new Color().setStyle( v, SRGBColorSpace ); } catch ( e ) { return null; } }
  return null;
}              // ChartIntroScreenView FADE_ANINIMATION_DURATION (s): shell nucleons fade in/out on a decay

/**
 * PhET paints every particle (shred ParticleNode, also the creator icons and the legend) as a radial gradient from stop 0 (white) at a
 * highlight up and left of the centre to the particle colour at 1.6 radii from it, so the disc a student sees averages much lighter than
 * the bare particle colour (neutron: colour 115 grey, painted mean 183). This reads that gradient from a live ParticleNode (its start
 * point, radii and stop 0) and returns the mean gradient position over the node's disc, so a particle colour read from the model can be
 * turned into the colour PhET's own picture averages to (`painted`). Null when the node is not painted with a radial gradient.
 * @param {any} node - a shred ParticleNode (Circle with a RadialGradient fill)
 * @returns {{ t: number, first: Color } | null}
 */
function particleGradient( node ) {
  const f = node && node.fill;
  if ( !f || !Array.isArray( f.stops ) || f.stops.length < 2 || !f.start || typeof f.endRadius !== 'number' ) { return null; }
  const first = phetColor( f, true ); if ( !first ) { return null; }
  const r = node.radius || 10, span = f.endRadius - f.startRadius; if ( !( span > 0 ) ) { return null; }
  const N = 40; let sum = 0, n = 0;
  for ( let i = 0; i < N; i++ ) {
    for ( let j = 0; j < N; j++ ) {
      const x = r * ( -1 + 2 * ( i + 0.5 ) / N ), y = r * ( -1 + 2 * ( j + 0.5 ) / N );
      if ( x * x + y * y > r * r ) { continue; }
      sum += MathUtils.clamp( ( Math.hypot( x - f.start.x, y - f.start.y ) - f.startRadius ) / span, 0, 1 ); n++;
    }
  }
  return n ? { t: sum / n, first } : null;
}
/** The colour PhET's gradient averages to for particle colour `c` (canvas gradients blend in sRGB, so the blend is done there). */
function painted( grad, c ) {
  if ( !grad || !c ) { return c; }
  const a = grad.first.clone().convertLinearToSRGB(), b = c.clone().convertLinearToSRGB();
  return a.lerp( b, grad.t ).convertSRGBToLinear();
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const chart = kit.screenIndex === 1;
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), text: C( T.text ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ---------------------------------------------------------------
    let envTarget = null;
    { const pm = new PMREMGenerator( kit.renderer ); envTarget = pm.fromScene( new RoomEnvironment(), 0.04 ); pm.dispose(); }
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture; kit.scene.environmentIntensity = 0.55;
    const { ambient, key, fill } = kit.lights;
    const rig = [ [ ambient, ambient.intensity ], [ key, key.intensity ], [ fill, fill.intensity ] ];
    ambient.intensity *= 0.25; key.intensity *= 0.95; fill.intensity *= 0.45;

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    // Particle colours are PhET's own, read every frame: a particle's colorProperty (shred PARTICLE_COLORS; it morphs during a β decay,
    // ParticleAtom.changeNucleonType) and the creator icons' gradient. Each sphere owns its material so its colour and fade are its own.
    const ownBall = () => { const m = new MeshPhysicalMaterial( { color: col.metal.clone(), roughness: 0.26, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.95 } ); return m; };
    const paintBall = ( m, c ) => { if ( c && !m.color.equals( c ) ) { m.color.copy( c ); } };
    const chrome = phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } );
    const cupInside = phys( col.metal.clone().lerp( col.text, 0.35 ), { metalness: 0.9, roughness: 0.35, side: BackSide, envMapIntensity: 0.8 } );
    const unitSphere = own( new SphereGeometry( 1, 32, 22 ) );
    // PhET's particle gradient (read once from the proton creator's icon, a ParticleNode like every particle view): sphere colours are the
    // colour PhET's picture averages to, not the bare model colour (which is only the gradient's dark rim)
    const grad = particleGradient( kit.node( 'protonBall' ) );


    // ---- frames: a followed node, then a y flip, so children draw in the node's own px with y up --------------------------------
    const frame = nodeId => {
      const root = new Group(); kit.follow( root, nodeId );
      const s = new Group(); s.matrixAutoUpdate = false; s.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( s );
      return { root, s };
    };

    // ---- seamless studio backdrop ------------------------------------------------------------------------------------------
    const SKY = 3600;
    const sky = new Mesh( own( new SphereGeometry( SKY, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 1400, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );

    // ---- creators: the next nucleon in a chrome cup, more of them stacked behind (seen when turning) ---------------------------
    // The 2D creator is a single nucleon icon (NucleonCreatorNode); a press there makes a new nucleon and drags it. The grabbable
    // part is the front sphere only, the size of PhET's icon, so the press area and the picture agree; the cup and the stack are
    // decoration below and behind it (noPick). The creator's own opacity (0.5 while creating is not allowed) and visibility (hidden
    // at the maximum count) are PhET's and are copied each frame.
    const R_ICON = 10; // BANConstants.PARTICLE_RADIUS
    const cupProfile = [ [ 0, -7.6 ], [ 5.5, -7.4 ], [ 9.6, -5.6 ], [ 11.8, -2.6 ], [ 12.4, 0 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
    const cupGeo = own( new LatheGeometry( cupProfile, 40 ) );
    const lipGeo = own( new TorusGeometry( 12.4, 0.8, 8, 40 ) );
    const stems = { geo: own( new CylinderGeometry( 1.6, 1.6, 1, 14 ) ) };
    const stacks = {};
    /** The first Text under a node (scenery Text has `string` and a CSS `font`). */
    const textIn = n => { if ( !n ) { return null; } if ( typeof n.string === 'string' && typeof n.font === 'string' ) { return n; } for ( const c of n.children || [] ) { const t = textIn( c ); if ( t ) { return t; } } return null; };
    /** A plate carrying the 2D label `labelId`, placed where that label sits in the frame of node `frameId` (px, y up). */
    const namePlate = ( labelId, frameId ) => {
      const label = kit.node( labelId ), t = textIn( label ), host = kit.node( frameId );
      if ( !t || !t.string || !host ) { return null; }
      const b = label.localBounds;
      if ( !b || !Number.isFinite( b.width ) || b.width <= 0 ) { return null; }
      const V = host.translation.constructor;
      const to = ( x, y ) => host.globalToLocalPoint( label.localToGlobalPoint( new V( x, y ) ) );
      const a = to( b.minX, b.minY ), c = to( b.maxX, b.maxY );
      const w = Math.abs( c.x - a.x ), h = Math.abs( c.y - a.y ), cx = ( a.x + c.x ) / 2, cy = ( a.y + c.y ) / 2;
      const S = 6, cv = document.createElement( 'canvas' ); cv.width = Math.ceil( w * S ); cv.height = Math.ceil( h * S );
      const ctx = cv.getContext( '2d' );
      const fill = phetColor( t.fill ) || col.text;
      ctx.scale( S * w / b.width, S * h / b.height ); ctx.translate( -b.minX, -b.minY );
      // draw the text where PhET draws it inside the label node (its own transform), in its own font and colour
      const m = t.getLocalToGlobalMatrix && label.getGlobalToLocalMatrix ? label.getGlobalToLocalMatrix().timesMatrix( t.getLocalToGlobalMatrix() ) : null;
      if ( m ) { ctx.transform( m.m00(), m.m10(), m.m01(), m.m11(), m.m02(), m.m12() ); }
      ctx.font = t.font; ctx.fillStyle = fill.getStyle( SRGBColorSpace ); ctx.textBaseline = 'alphabetic';
      ctx.fillText( t.string, 0, 0 );
      const tex = own( new CanvasTexture( cv ) ); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
      const plane = new Mesh( own( new PlaneGeometry( w, h ) ), own( new MeshBasicMaterial( { map: tex, transparent: true, toneMapped: false, depthWrite: false } ) ) );
      // 1.5 x the 2D label's size about its own centre: the turned view shrinks and foreshortens it (still clear of the cup above it)
      plane.position.set( cx, -cy, 0 ); plane.scale.setScalar( 1.5 ); plane.name = 'namePlate'; plane.visible = false; plane.userData.noPick = true;
      return plane;
    };
    for ( const type of [ 'proton', 'neutron' ] ) {
      const f = frame( `${type}Ball` );
      const g = new Group(); g.name = `${type}Stack`; f.s.add( g );
      const iconMat = own( ownBall() ); paintBall( iconMat, painted( grad, phetColor( kit.node( `${type}Ball` ).fill ) ) );
      const front = new Mesh( unitSphere, iconMat ); front.scale.setScalar( R_ICON ); g.add( front );
      const deco = new Group(); deco.name = `${type}Deco`; f.s.add( deco );
      // cup: tilted toward the viewer so its opening shows; its rim sits at the sphere's lower third, inside the icon's width
      const cup = new Group(); cup.name = `${type}Cup`; cup.position.set( 0, -4.2, -2 ); cup.rotation.x = 0.55; deco.add( cup );
      cup.add( new Mesh( cupGeo, chrome ), new Mesh( cupGeo, cupInside ) );
      const lip = new Mesh( lipGeo, chrome ); lip.rotation.x = Math.PI / 2; cup.add( lip );
      for ( let k = 1; k <= 3; k++ ) { // the stack: the same nucleons one behind the other
        const s = new Mesh( unitSphere, iconMat ); s.scale.setScalar( R_ICON ); s.position.set( 0, 0, -2 * R_ICON * k - 0.6 * k ); deco.add( s );
        const c2 = new Group(); c2.name = `${type}Cup`; c2.position.set( 0, -4.2, s.position.z - 2 ); c2.rotation.x = 0.55; deco.add( c2 );
        c2.add( new Mesh( cupGeo, chrome ) );
      }
      // a rail under the cups (below the cup bottoms at y -10.7, behind the front sphere): what the stack stands on
      const stemLen = 2 * R_ICON * 3 + 6;
      const stem = new Mesh( stems.geo, chrome ); stem.scale.y = stemLen; stem.rotation.x = Math.PI / 2; stem.position.set( 0, -12.4, -6 - stemLen / 2 ); deco.add( stem );
      // 「돌려 보기」: PhET's own name under the creator (orbitHide: the 2D text would stay put while the stack turns away) is drawn on a
      // plate that turns with the stack, so the stack never floats unnamed. Text, font and colour are the 2D label's own.
      const plate = namePlate( `${type}Label`, `${type}Ball` );
      if ( plate ) { f.s.add( plate ); } // beside the stack, not in it: the label stays when PhET hides the creator at the maximum count
      deco.traverse( o => { o.userData.noPick = true; } );
      stacks[ type ] = { f, g, front, deco, iconMat, plate, opacity: 1, visible: true };
      kit.register( `${type}Stack`, g, { draggable: true, node: `${type}Creator`, anchor: [ 0, 0, 0 ] } );
      kit.register( `${type}StackDim`, g, { anchor: [ 0, 0, 0 ], value: () => stacks[ type ].opacity } );
      kit.register( `${type}StackOn`, g, { anchor: [ 0, 0, 0 ] } );
    }
    // a creator at half opacity: a transparent copy of the chrome
    const dimChrome = own( chrome.clone() ); dimChrome.transparent = true;

    // ---- the atom (「붕괴」) / the small atom (「차트 소개」): nucleus, cloud, particles in flight ---------------------------------------
    const af = frame( 'atomNode' );
    const cloudNode = kit.node( 'cloud' );
    const centre = { x: cloudNode.translation.x, y: cloudNode.translation.y }; // the cloud and the empty-atom ring are centred on the atom (atom node px)
    const atomGroup = new Group(); atomGroup.name = chart ? 'miniAtom' : 'nucleus'; af.s.add( atomGroup );

    // the electron cloud: PhET's radial gradient (electron colour, opaque at the centre, clear at 0.9 r) as a sphere whose back faces
    // carry that density; radius and visibility are PhET's own (the 「전자구름」 checkbox, ParticleAtomNode.updateCloudSize)
    const cloudMat = own( new ShaderMaterial( {
      uniforms: { color: { value: phetColor( kit.node( 'cloud' ).fill, true ) || col.metal.clone() }, strength: { value: 1.0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vP = mv.xyz; vN = normalize( normalMatrix * normal ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; uniform float strength; varying vec3 vN; varying vec3 vP; void main(){ vec3 v = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( -vP ); float c = abs( dot( normalize( vN ), v ) ); float rho = sqrt( max( 0.0, 1.0 - c * c ) ); float a = strength * pow( max( 0.0, 1.0 - rho / 0.9 ), 0.75 ); gl_FragColor = vec4( color, a ); }',
      transparent: true, depthWrite: false, side: BackSide
    } ) );
    const cloud = new Mesh( own( new SphereGeometry( 1, 48, 32 ) ), cloudMat ); cloud.renderOrder = 1; cloud.userData.noPick = true;
    cloud.position.set( centre.x, -centre.y, 0 ); af.s.add( cloud );
    let cloudDiameter = 0;
    const scaleOf = id => { const g = kit.node( id ).getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const viewScale = () => scaleOf( 'atomNode' );
    kit.register( 'cloudSize', cloud, { anchor: [ 0, 0, 0 ], value: () => cloudDiameter } );
    kit.register( 'cloudOn', cloud, { anchor: [ 0, 0, 0 ] } );

    // particle spheres by model id
    const balls = new Map(); // id -> { mesh, seen }
    const ballFor = ( id, type ) => {
      let b = balls.get( id );
      if ( !b ) { b = { mesh: new Mesh( unitSphere, ownBall() ) }; atomGroup.add( b.mesh ); balls.set( id, b ); }
      return b;
    };
    // empty stand-ins for V13: the places of the spheres PhET keeps in each of its layers
    const layerPts = new Map();
    const nLayerRows = chart ? MINI_LAYERS : LAYERS;
    for ( let k = 0; k < nLayerRows; k++ ) {
      const id = `${chart ? 'mlayer' : 'layer'}${k}`;
      const g = new Group(); af.s.add( g );
      kit.register( id, g, { points: () => layerPts.get( k ) || [] } );
    }
    if ( chart ) { kit.register( 'miniAtom', atomGroup, { anchor: [ 0, 0, 0 ] } ); }
    else { kit.register( 'nucleus', atomGroup, { draggable: true, node: Array.from( { length: LAYERS }, ( _, k ) => `layer${k}` ), anchor: [ 0, 0, 0 ] } ); }

    // ---- 「차트 소개」: energy-level rails and the shell nucleons (a pool: one sphere per particle view) -----------------------------
    const rails = [];
    const shellObjs = new Map(); // particle id -> sphere (pool objects)
    if ( chart ) {
      const railGeo = own( new CylinderGeometry( 1, 1, 1, 18 ) );
      const capGeo = own( new SphereGeometry( 1, 16, 10 ) );
      for ( const type of [ 'proton', 'neutron' ] ) {
        const f = frame( type === 'proton' ? 'pShell' : 'nShell' );
        for ( let level = 0; level < 3; level++ ) {
          const n = kit.node( `${type === 'proton' ? 'p' : 'n'}Rail${level}` );
          const x1 = typeof n.getX1 === 'function' ? n.getX1() : n.x1, x2 = typeof n.getX2 === 'function' ? n.getX2() : n.x2, y = typeof n.getY1 === 'function' ? n.getY1() : n.y1;
          const m = own( new MeshPhysicalMaterial( { color: col.line.clone(), metalness: 0.75, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1 } ) );
          const g = new Group(); g.name = 'rail'; g.position.set( ( x1 + x2 ) / 2, -y, 0 ); f.s.add( g );
          const rod = new Mesh( railGeo, m ); rod.rotation.z = Math.PI / 2; g.add( rod );
          const capL = new Mesh( capGeo, m ), capR = new Mesh( capGeo, m ); g.add( capL, capR );
          const r = { type, level, g, rod, capL, capR, len: x2 - x1, m, node: n, width: 1 };
          rails.push( r );
          // the anchor is the 2D line's own centre (the rod hangs just below it so the spheres rest on its top)
          kit.register( `${type === 'proton' ? 'p' : 'n'}Rail${level}`, g, { anchor: [ 0, 0, 0 ], value: () => r.width * scaleOf( type === 'proton' ? 'pShell' : 'nShell' ) } );
          kit.register( `${type === 'proton' ? 'p' : 'n'}Rail${level}At`, g, { anchor: [ 0, 0, 0 ] } );
        }
      }
      kit.pool( 'shell', {
        draggable: true,
        create: rec => {
          const m = new Mesh( unitSphere, ownBall() ); m.scale.setScalar( rec.radiusProperty || R_ICON ); paintBall( m.material, painted( grad, phetColor( rec.colorProperty ) ) );
          shellObjs.set( rec.id, m ); m.userData.pid = rec.id;
          return m;
        },
        dispose: obj => { shellObjs.delete( obj.userData.pid ); obj.material.dispose(); }
      } );
    }

    // the creator cups as obstacles for nucleons in flight (they fly to and from the creators): centre in screen-view px, cup radius
    const CUP_CLEAR = 13;
    // the creator's sphere (radius 10 at its centre) and its cup (lip radius 12.4 around a point 4.2 px lower, 2 px back)
    const creatorSolids = ( x, y ) => [ { x, y, r: R_ICON + 0.5, z: 0 }, { x, y: y + 4.2, r: CUP_CLEAR, z: -2 } ];
    const viewNode = kit.node( 'view' );
    const creatorSpots = () => [ 'protonBall', 'neutronBall' ].filter( id => kit.node( id.replace( 'Ball', 'Creator' ) ).visible ).map( id => {
      const n = kit.node( id ), g = n.localToGlobalPoint( new n.translation.constructor( 0, 0 ) );
      return viewNode.globalToLocalPoint( g );
    } );
    const idsOf = list => new Set( ( list || [] ).map( p => p.id ) );
    const fades = new Map(); // id -> { from, to, t0 }
    let lastOutgoing = new Set();
    let ballW = 0, lastT = performance.now();
    let sites = [];

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - lastT ) / 1000 ); lastT = now;
        // 「돌려 보기」 (「붕괴」 only): the nucleus eases into a round ball of the same nucleons (pack.mjs ballSites) and back to the fixed packing
        const wantBall = !chart && k.mode === 'orbit' ? 1 : 0;
        ballW += ( wantBall - ballW ) * Math.min( 1, dt * BALL_EASE );
        if ( Math.abs( wantBall - ballW ) < 1e-3 ) { ballW = wantBall; }
        const parts = k.read( 'particles' ) || [];
        const inAtom = new Set( [ ...idsOf( k.read( 'atomProtons' ) ), ...idsOf( k.read( 'atomNeutrons' ) ) ] );

        // creators: PhET's opacity and visibility
        for ( const [ type, st ] of Object.entries( stacks ) ) {
          const n = k.node( `${type}Creator` );
          st.opacity = n.opacity; st.visible = n.visible;
          st.g.visible = st.visible; st.deco.visible = st.visible;
          if ( st.plate ) { st.plate.visible = k.mode === 'orbit'; }
          const dim = st.opacity < 0.999;
          paintBall( st.iconMat, painted( grad, phetColor( k.node( `${type}Ball` ).fill ) ) );
          st.iconMat.transparent = dim; st.iconMat.opacity = dim ? st.opacity : 1;
          if ( dim ) { dimChrome.opacity = st.opacity; }
          st.deco.traverse( o => { if ( o.isMesh && o.material !== cupInside && o.geometry !== unitSphere ) { o.material = dim ? dimChrome : chrome; } } );
        }

        // cloud
        const cn = k.node( 'cloud' );
        const R = Math.max( cn.radius || 0, 0 );
        cloud.visible = cn.visible; // PhET keeps the cloud node visible at radius 1e-5 when there is no proton: the sphere is as small
        cloud.scale.setScalar( Math.max( R, 1e-3 ) );
        cloudDiameter = cloud.visible ? 2 * R * viewScale() : 0;
        const cc = phetColor( cn.fill, true ); if ( cc ) { cloudMat.uniforms.color.value.copy( cc ); }

        // which particles this frame draws in the atom frame, with their layout place (atom node px) and PhET layer
        let atomSet; // [{ rec, x, y }]
        if ( chart ) {
          // the small atom: its own nucleus plus what it emits (outgoing particles that are not shell nucleons)
          const shellIds = idsOf( parts );
          const outgoing = ( k.read( 'outgoing' ) || [] ).filter( p => !shellIds.has( p.id ) );
          const mini = [ ...( k.read( 'miniProtons' ) || [] ), ...( k.read( 'miniNeutrons' ) || [] ) ];
          const miniIds = idsOf( mini );
          atomSet = [ ...mini.map( rec => ( { rec, inNucleus: true } ) ), ...outgoing.filter( p => !miniIds.has( p.id ) ).map( rec => ( { rec, inNucleus: false } ) ) ];
        }
        else {
          atomSet = parts.map( rec => ( { rec, inNucleus: inAtom.has( rec.id ) && !rec.userControlledProperty } ) );
        }
        const live = new Set();
        const nucleus = [], flyers = [];
        for ( const it of atomSet ) {
          const rec = it.rec, p = rec.positionProperty || { x: 0, y: 0 };
          it.x = centre.x + p.x; it.y = centre.y + p.y; it.r = rec.radiusProperty || R_ICON; it.layer = Math.max( 0, Math.min( LAYERS - 1, rec.zLayerProperty | 0 ) );
          it.type = rec.typeProperty;
          live.add( rec.id );
          ( it.inNucleus ? nucleus : flyers ).push( it );
        }
        const nz = packNucleus( nucleus, centre );
        nucleus.forEach( ( n, i ) => { n.z = nz[ i ]; } );
        if ( ballW > 0 ) {
          if ( sites.length !== nucleus.length ) { sites = ballSites( nucleus.length, R_ICON ); }
          const d = n => Math.hypot( n.x - centre.x, n.y - centre.y );
          const byRank = [ ...nucleus ].sort( ( a, b ) => ( a.layer - b.layer ) || ( d( a ) - d( b ) ) || ( a.rec.id - b.rec.id ) );
          byRank.forEach( ( n, i ) => {
            const s = sites[ i ];
            n.x += ( centre.x + s.x - n.x ) * ballW; n.y += ( centre.y - s.y - n.y ) * ballW; n.z += ( s.z - n.z ) * ballW;
          } );
        }
        const placed = nucleus.map( n => ( { x: n.x, y: n.y, r: n.r, z: n.z } ) );
        // in flight (dragged, coming in, going back, emitted): in front of whatever they overlap, oldest first
        flyers.sort( ( a, b ) => a.rec.id - b.rec.id );
        // (the atom node is unscaled on 「붕괴」, so screen-view px are atom-node px there; on 「차트 소개」 the small atom is far from them)
        const cups = chart ? [] : creatorSpots().flatMap( c => creatorSolids( c.x, c.y ) );
        const fz = stackForward( flyers.map( f => ( { x: f.x, y: f.y, r: f.r, base: 0 } ) ), [ ...placed, ...cups ] );
        flyers.forEach( ( f, i ) => { f.z = fz[ i ]; } );
        const pts = new Map();
        for ( const it of [ ...nucleus, ...flyers ] ) {
          const b = ballFor( it.rec.id, it.type );
          paintBall( b.mesh.material, painted( grad, phetColor( it.rec.colorProperty ) ) );
          b.mesh.scale.setScalar( it.r );
          b.mesh.position.set( it.x, -it.y, it.z );
          b.mesh.visible = true;
          if ( !pts.has( it.layer ) ) { pts.set( it.layer, [] ); }
          pts.get( it.layer ).push( new Vector3( it.x, -it.y, it.z ) );
        }
        for ( const [ id, b ] of [ ...balls ] ) { if ( !live.has( id ) ) { atomGroup.remove( b.mesh ); b.mesh.material.dispose(); balls.delete( id ); } }
        layerPts.clear();
        for ( const [ l, list ] of pts ) { layerPts.set( l, list ); }

        if ( chart ) {
          // rails: bold when the level is full (PhET's NucleonShellView rule, derive.mjs levelFill); colour = the 2D line's own
          const counts = { proton: k.read( 'protonCount' ) || 0, neutron: k.read( 'neutronCount' ) || 0 };
          for ( const r of rails ) {
            const f = levelFill( counts[ r.type ], r.level );
            const rr = RAIL_R[ f.full ? 1 : 0 ];
            r.width = f.full ? 4 : 1;
            const sc = phetColor( r.node.stroke ); if ( sc ) { r.m.color.copy( sc ); } // the 2D line's own colour (PhET tints it by fill)
            r.rod.scale.set( rr, r.len, rr ); r.rod.position.y = -rr;
            r.capL.scale.setScalar( rr ); r.capL.position.set( -r.len / 2, -rr, 0 );
            r.capR.scale.setScalar( rr ); r.capR.position.set( r.len / 2, -rr, 0 );
          }
          // shell nucleons (pool objects follow their particle views): resting ones on the rails at z = 0, the rest in front
          const recById = new Map( parts.map( p => [ p.id, p ] ) );
          const outgoingIds = idsOf( k.read( 'outgoing' ) );
          const resting = [], moving = [];
          for ( const [ id, m ] of shellObjs ) {
            const rec = recById.get( id ); if ( !rec ) { continue; }
            paintBall( m.material, painted( grad, phetColor( rec.colorProperty ) ) );
            const p = rec.positionProperty || { x: 0, y: 0 };
            const item = { id, m, rec, x: p.x, y: p.y, r: rec.radiusProperty || R_ICON };
            // resting = sitting on its slot; a shell nucleon sliding to a new slot (the shells refill when one is taken out) moves in front
            const dest = rec.destinationProperty || p, settled = Math.hypot( dest.x - p.x, dest.y - p.y ) < 0.5;
            ( inAtom.has( id ) && !rec.userControlledProperty && !outgoingIds.has( id ) && settled ? resting : moving ).push( item );
            // a decay fades shell nucleons: out when they become outgoing, in when one appears in a shell together with an emission
            if ( outgoingIds.has( id ) && !fades.has( id ) ) { fades.set( id, { from: 1, to: 0, t0: now } ); }
            const fd = fades.get( id );
            if ( fd ) {
              const a = MathUtils.clamp( fd.from + ( fd.to - fd.from ) * ( now - fd.t0 ) / ( FADE_S * 1000 ), 0, 1 );
              m.material.transparent = true; m.material.depthWrite = false; m.material.opacity = a;
              if ( fd.to === 1 && a >= 1 ) { fades.delete( id ); m.material.transparent = false; m.material.depthWrite = true; m.material.opacity = 1; }
            }
          }
          const fresh = new Set( [ ...outgoingIds ].filter( id => !lastOutgoing.has( id ) ) );
          if ( fresh.size ) { // a new emission this frame: a shell nucleon that appeared in the same frame fades in (β decay)
            for ( const it of resting ) { if ( !it.m.userData.seen && !fades.has( it.id ) ) { fades.set( it.id, { from: 0, to: 1, t0: now } ); } }
          }
          for ( const it of resting ) { it.m.userData.seen = true; it.m.position.z = 0; }
          moving.sort( ( a, b ) => a.id - b.id );
          // shell nucleon places are model px from the shell origin (the proton shell node's translation, BANScreenView particleViewPosition)
          const o = kit.node( 'pShell' ).translation;
          const shellCups = creatorSpots().flatMap( c => creatorSolids( c.x - o.x, c.y - o.y ) );
          const mz = stackForward( moving.map( it => ( { x: it.x, y: it.y, r: it.r, base: FLY_BASE } ) ), [ ...resting.map( it => ( { x: it.x, y: it.y, r: it.r, z: 0 } ) ), ...shellCups ] );
          moving.forEach( ( it, i ) => { it.m.userData.seen = true; it.m.position.z = mz[ i ]; } );
          for ( const id of [ ...fades.keys() ] ) { if ( !shellObjs.has( id ) ) { fades.delete( id ); } }
          lastOutgoing = outgoingIds;
        }
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const b of balls.values() ) { b.mesh.material.dispose(); }
        for ( const m of shellObjs.values() ) { m.material.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
