// resistance-in-a-wire as a real-time 3D wire sample (one screen). World units are layout px of the PhET screen; the scene follows
// PhET's WireNode and never writes the model. The wire is a real cylinder: its length is PhET's own length-to-width map of L and its
// end face is a disc of PhET's own area-to-height diameter (derive.mjs wireView), so the face area is proportional to A. The 「고정」 view
// is orthographic with an oblique shear x' = x + 0.4·z, which is exactly PhET's drawing (end ellipse x-radius 0.4 × r), so the 3D
// silhouette lies on the 2D outline. 「돌려 보기」 removes the shear and shows the true circular cross-section.
// The conductor is drawn see-through so the impurity dots inside stay visible (PhET draws them over the wire): PhET's own dot centres
// (DotsCanvasNode.dotCenters) and count rule (impurityDotCount), each given a depth inside the cylinder (placeDots) that projects onto
// PhET's 2D dot. Kept as PhET 2D on purpose: the resizing letters R = ρL/A (the lesson; 3D is drawn under every 2D node so it never
// covers them), the slider panel and readouts, the reset button, and the white arrow under the wire (hidden in 「돌려 보기」).
import {
  Group, Mesh, Color, Vector2, Vector3, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, CircleGeometry, SphereGeometry, PlaneGeometry, LatheGeometry, InstancedMesh, DynamicDrawUsage,
  CanvasTexture, SRGBColorSpace, NoColorSpace, LinearFilter, ShaderMaterial, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor, Object3D, AlwaysDepth, LessDepth, BackSide, FrontSide, DoubleSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { wireView, resistanceFromView, impurityDotCount, placeDots, letterScale, INITIAL, VIEW } from './derive.mjs';

const K = VIEW.perspective;   // oblique factor of the 「고정」 view = PhET's PERSPECTIVE_FACTOR
const RING_T = 2.5;           // radial thickness of the metal contacts (layout px)
const GAP = 0.3;              // contact inner radius = wire radius + GAP (no coincident surfaces)
const CAP_END = 1.5;          // the right cap's end plate thickness beyond the wire's end face
const FLOOR_Y = 600;          // layout y of the bench top (the white arrow ends at 587, the layout at 618)
const WALL_Z = -140;          // studio wall (layout px): behind the thickest wire (radius 90 + contact 2.8)

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** a scenery paint (CSS string or Color) as a CSS string */
const cssOf = p => ( typeof p === 'string' ? p : p && typeof p.toCSS === 'function' ? p.toCSS() : null );

/** Lathe around the x axis from a closed counter-clockwise (radius, axial) loop: normals point out of the solid. */
function latheX( loop, segments ) {
  const g = new LatheGeometry( loop.map( ( [ r, a ] ) => new Vector2( Math.max( 0, r ), a ) ), segments );
  g.rotateZ( -Math.PI / 2 ); // lathe axis y -> x (axial a -> +x)
  return g;
}
/** Bevelled rectangle loop in (radius, axial) between r0..r1 and a0..a1, corners cut by e. */
const ringLoop = ( r0, r1, a0, a1, e ) => [ [ r0, a0 + e ], [ r0 + e, a0 ], [ r1 - e, a0 ], [ r1, a0 + e ], [ r1, a1 - e ], [ r1 - e, a1 ], [ r0 + e, a1 ], [ r0, a1 - e ], [ r0, a0 + e ] ];

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const wireEndNode = kit.node( 'wireEnd' ), dotsNode = kit.node( 'dots' ), wireNode = kit.node( 'wireNode' );
    const centers = Array.isArray( dotsNode.dotCenters ) ? dotsNode.dotCenters.map( p => ( { x: p.x, y: p.y } ) ) : null;
    if ( !centers || !centers.length ) { throw new Error( 'DotsCanvasNode.dotCenters not readable' ); }
    // the conductor colour is PhET's own end-face fill (WireNode wireEnd), read at run time; the dots are PhET's black (canvas 'black') = text token
    const wireCss = cssOf( wireEndNode.fill );
    const col = {
      wire: wireCss ? new Color().setStyle( wireCss ) : C( T.physics.copper ), dot: C( T.text ),
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), text: C( T.text ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- reflections and light rig (restored on dispose) -----------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 && lights ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = lights;
      for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
      ambient.intensity *= 0.35; fill.intensity *= 0.5; key.intensity *= 0.9;
      key.position.set( -0.35, 0.75, 1 ).multiplyScalar( 600 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
    }

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    // see-through conductor: back faces first, the opaque dots, then the front faces blended over them
    const shell = side => phys( col.wire, { metalness: 0.25, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, transparent: true, opacity: side === BackSide ? 0.4 : 0.5, depthWrite: false, side, envMapIntensity: 1.1 } );
    const mat = {
      shellBack: shell( BackSide ), shellFront: shell( FrontSide ),
      face: phys( col.wire, { metalness: 0.2, roughness: 0.5, transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide, envMapIntensity: 0.8 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.15 } ),
      bakelite: phys( col.rubber, { metalness: 0, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.25 } ),
      // drawn after the see-through shell (transparent queue, renderOrder 4) so the dots stay as crisp as PhET's; they still depth-test
      // against the opaque metal contacts
      dot: own( new MeshStandardMaterial( { color: col.dot, roughness: 0.55, metalness: 0.1, transparent: true, opacity: 1, depthWrite: true } ) )
    };

    // ---- frames: follow PhET's WireNode (origin = wire centre), y up, oblique shear in 「고정」 -------------------------
    const root = new Group(); kit.follow( root, 'wireNode' );
    const flat = new Group(); flat.scale.set( 1, -1, 1 ); root.add( flat );
    const stage = new Group(); stage.matrixAutoUpdate = false; flat.add( stage );
    let shear = 1;
    const applyShear = k => { stage.matrix.set( 1, 0, K * k, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1 ); stage.matrixWorldNeedsUpdate = true; };
    const floorY = -( FLOOR_Y - wireNode.translation.y ); // bench top in the wire frame (y up)

    // ---- studio: gradient wall catching the shadows (fixed view), gradient sphere behind everything (rotating view) ------
    const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, 0, h );
      gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.75, hex( col.bottom ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false } ) ) );
    wall.userData.noPick = true; wall.renderOrder = -9.8; kit.add( wall );
    // the shadow catcher is drawn in the opaque pass (alpha blended by hand) so the redrawn formula letters (renderOrder -9) lie over it
    const catcher = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.09, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: false } ) ) );
    catcher.receiveShadow = true; catcher.userData.noPick = true; catcher.renderOrder = -9.6; kit.add( catcher );
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    // bench top (seen only while rotating: edge-on in the orthographic 「고정」 view): contact shadows and a soft lit pool
    const bench = new Group(); flat.add( bench );
    const floor = new Mesh( own( new PlaneGeometry( 2400, 1400 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.set( 0, floorY, 0 ); floor.receiveShadow = true; floor.userData.noPick = true; bench.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 1300, 700 ) ), own( new MeshBasicMaterial( { map: poolTexture, transparent: true, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.set( 0, floorY - 0.5, 0 ); pool.renderOrder = -8; pool.userData.noPick = true; bench.add( pool );

    // ---- the wire: see-through conductor, end face, metal contacts, insulating posts ------------------------------------
    const wire = new Group(); wire.name = 'wire'; stage.add( wire );
    const unitTube = own( new CylinderGeometry( 1, 1, 1, 72, 1, true ) ); unitTube.rotateZ( -Math.PI / 2 ); // axis x, length 1, radius 1
    const back = new Mesh( unitTube, mat.shellBack ); back.renderOrder = 1; wire.add( back );
    const front = new Mesh( unitTube, mat.shellFront ); front.renderOrder = 3; front.castShadow = true; wire.add( front );
    const unitDisc = own( new CircleGeometry( 1, 72 ) ); unitDisc.rotateY( -Math.PI / 2 ); // in the y-z plane, facing -x
    const face = new Mesh( unitDisc, mat.face ); face.name = 'endFace'; face.renderOrder = 2; wire.add( face );
    const dotGeo = own( new SphereGeometry( 1, 10, 8 ) );
    const dots = new InstancedMesh( dotGeo, mat.dot, centers.length ); dots.name = 'dots';
    dots.frustumCulled = false; dots.instanceMatrix.setUsage( DynamicDrawUsage ); dots.count = 0; dots.castShadow = false; dots.renderOrder = 4; wire.add( dots );
    const contacts = new Group(); wire.add( contacts );
    const leftRing = new Mesh( undefined, mat.chrome ), rightCap = new Mesh( undefined, mat.chrome ); leftRing.name = 'contactL'; rightCap.name = 'contactR';
    for ( const m of [ leftRing, rightCap ] ) { m.castShadow = true; m.receiveShadow = true; contacts.add( m ); }
    const postGeo = own( new CylinderGeometry( 3, 3, 1, 24 ) ); postGeo.translate( 0, -0.5, 0 ); // top at y = 0, length 1 downward
    const footGeo = own( new CylinderGeometry( 13 / 14, 1, 4, 40 ) ); // radius 1 at the bottom, scaled per wire length (feet never meet)
    // ---- letter mask: PhET draws the wire OPAQUE over the formula, but this conductor is see-through (the dots inside), so the
    // redrawn letters R and A would show through it while rotating. Without a stencil buffer (the kit's renderer has none) the mask
    // is done in the depth buffer around the letter pass (all three in the opaque queue): `maskSet` (renderOrder -9.5) writes the
    // nearest depth over the wire's silhouette (body + contacts' radius + the cap plate), the letters (-9) pass only where the stored
    // depth is farther than theirs, and `maskClear` (-8.95) writes the farthest depth back so the real wire, dots and contacts draw
    // normally. Colour is never written; never picked (noPick); part of the 'wire' group (moves with it).
    const maskMat = z => own( new ShaderMaterial( {
      vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = ${z.toFixed( 4 )} * gl_Position.w; }`,
      fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }',
      colorWrite: false, depthWrite: true, depthTest: true, depthFunc: AlwaysDepth, side: DoubleSide, transparent: false
    } ) );
    const maskGeo = own( new CylinderGeometry( 1, 1, 1, 72, 1, false ) ); maskGeo.rotateZ( -Math.PI / 2 ); // closed: axis x, length 1, radius 1
    const maskGroup = new Group(); maskGroup.name = 'letterMask'; wire.add( maskGroup );
    const masks = [ [ -0.9999, -9.5 ], [ 0.9999, -8.95 ] ].map( ( [ z, order ] ) => {
      const m = new Mesh( maskGeo, maskMat( z ) );
      m.renderOrder = order; m.frustumCulled = false; m.userData.noPick = true; maskGroup.add( m );
      return m;
    } );
    const posts = [ 0, 1 ].map( () => {
      const g = new Group(); g.name = 'post'; contacts.add( g );
      const post = new Mesh( postGeo, mat.bakelite ); post.castShadow = true; g.add( post );
      const foot = new Mesh( footGeo, mat.chrome ); foot.name = 'foot'; foot.castShadow = true; foot.receiveShadow = true; g.add( foot );
      return { g, post, foot };
    } );

    // ---- state from the model -------------------------------------------------------------------------------------------
    let w = 0, d = 0, rho = NaN, placed = [];
    const m4 = new Matrix4();
    function rebuild( L, A, resistivity ) {
      const v = wireView( L, A );
      const geoChanged = v.widthPx !== w || v.diameterPx !== d;
      w = v.widthPx; d = v.diameterPx;
      const r = d / 2;
      if ( geoChanged ) {
        back.scale.set( w, r, r ); front.scale.set( w, r, r );
        face.scale.set( 1, r, r ); face.position.set( -w / 2, 0, 0 );
        const b = Math.max( 2.5, Math.min( 7, w * 0.08 ) ), ri = r + GAP, ro = r + RING_T, e = 0.6;
        if ( leftRing.geometry ) { leftRing.geometry.dispose(); }
        if ( rightCap.geometry ) { rightCap.geometry.dispose(); }
        for ( const m of masks ) { m.scale.set( w + CAP_END, ro, ro ); m.position.set( CAP_END / 2, 0, 0 ); }
        leftRing.geometry = latheX( ringLoop( ri, ro, -w / 2, -w / 2 + b, e ), 64 );
        rightCap.geometry = latheX( [ [ ro, w / 2 - b + e ], [ ro, w / 2 + CAP_END - e ], [ ro - e, w / 2 + CAP_END ], [ 0, w / 2 + CAP_END ], [ 0, w / 2 + 0.01 ], [ ri, w / 2 + 0.01 ], [ ri, w / 2 - b ], [ ro - e, w / 2 - b ], [ ro, w / 2 - b + e ] ], 64 );
        const top = -ro + 0.8; // posts meet the contacts from below (0.8 px into the metal, no gap)
        const footR = Math.max( 4.5, Math.min( 14, ( w - b ) / 2 - 1 ) ); // two feet 1 px apart at the shortest wire
        [ -w / 2 + b / 2, w / 2 - b / 2 ].forEach( ( x, i ) => {
          const p = posts[ i ];
          p.g.position.set( x, top, 0 );
          p.post.scale.set( 1, Math.max( 1, top - ( floorY + 4 ) ), 1 );
          p.foot.position.set( 0, floorY + 2 - top, 0 ); p.foot.scale.set( footR, 1, footR );
        } );
      }
      if ( geoChanged || resistivity !== rho ) {
        rho = resistivity;
        placed = placeDots( centers, impurityDotCount( resistivity ), w, d, K );
        for ( let i = 0; i < placed.length; i++ ) {
          const p = placed[ i ];
          m4.makeScale( p.radius, p.radius, p.radius ).setPosition( p.x, -p.y, p.z ); // PhET y is down, the stage y is up
          dots.setMatrixAt( i, m4 );
        }
        dots.count = placed.length;
        dots.instanceMatrix.needsUpdate = true;
      }
    }
    const read = () => [ kit.read( 'length' ), kit.read( 'area' ), kit.read( 'resistivity' ) ];
    rebuild( ...read() );

    // ---- names for the checks (V13 rows compare drawn sizes with PhET's nodes in global px; V14 trends) -----------------
    const viewScale = () => { const G = wireNode.getLocalToGlobalMatrix(); return Math.hypot( G.m00(), G.m10() ); };
    kit.register( 'wire', wire, { anchor: [ 0, 0, 0 ], value: () => resistanceFromView( rho, w, d ) } );
    kit.register( 'wireBodyWidth', front, { anchor: [ 0, 0, 0 ], value: () => ( w + K * d / 2 ) * viewScale() } );  // body outline: w plus the far end's bulge
    kit.register( 'wireBodyHeight', front, { anchor: [ 0, 0, 0 ], value: () => d * viewScale() } );
    kit.register( 'endFace', face, { anchor: [ 0, 0, 0 ] } );                                                    // face centre
    kit.register( 'endFaceHeight', face, { anchor: [ 0, 0, 0 ], value: () => d * viewScale() } );               // face diameter
    kit.register( 'endFaceWidth', face, { anchor: [ 0, 0, 0 ], value: () => K * d * viewScale() } );            // oblique face ellipse width
    kit.register( 'dots', dots, { anchor: [ 0, 0, 0 ], value: () => placed.length } );
    kit.register( 'dotCandidates', dots, { anchor: [ 0, 0, 0 ], value: () => impurityDotCount( rho ) } );

    // ---- formula letters R and A: PhET draws the wire OVER the formula, but the 3D canvas lies under every 2D node, so the two
    // letters that can reach the wire (R grows without a cap, A grows with the area) are hidden in 2D (truth hide, kit restores them)
    // and redrawn here as screen-space layers BEHIND the wire: PhET's own glyph, font and fill, under the matrix PhET would use
    // (lettersNode global matrix × letter scale from the model (derive letterScale) × the text's own matrix). ρ and L never reach
    // the wire (their largest size ends 160 px above it) and stay real PhET 2D.
    const lettersNode = kit.node( 'letters' );
    function makeLetter( id, letterId, textId, readName, initial ) {
      const letterNode = kit.node( letterId ), textNode = kit.node( textId );
      const lb = letterNode.localBounds;                 // anti-artifact rectangle + glyph, unscaled
      const centre = letterNode.center.copy();            // FormulaNode keeps letterNode.center at its fixed place (lettersNode coords)
      const tm = textNode.getMatrix(), tb = textNode.localBounds;
      const font = textNode.font || ( textNode._font && textNode._font.toCSS() ), glyph = textNode.text, fill = cssOf( textNode.fill );
      const canvas = document.createElement( 'canvas' ); canvas.width = 64; canvas.height = 64;
      const tex = own( new CanvasTexture( canvas ) ); tex.colorSpace = NoColorSpace; tex.minFilter = LinearFilter; tex.generateMipmaps = false;
      const material = own( new ShaderMaterial( {
        uniforms: { map: { value: tex }, rect: { value: [ -1, -1, 1, 1 ] }, uvScale: { value: [ 1, 1 ] } },
        vertexShader: 'uniform vec4 rect; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( mix( rect.xy, rect.zw, uv ), -0.999, 1.0 ); }',
        fragmentShader: 'uniform sampler2D map; uniform vec2 uvScale; varying vec2 vUv; void main() { gl_FragColor = texture2D( map, vec2( vUv.x * uvScale.x, 1.0 - ( 1.0 - vUv.y ) * uvScale.y ) ); }',
        // depth 0.0005 (NDC z -0.999): in front of the wall and the cleared buffer, behind the wire mask (see 「letter mask」)
        transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: true, depthFunc: LessDepth, depthWrite: false
      } ) );
      const quad = new Mesh( own( new PlaneGeometry( 1, 1 ) ), material );
      quad.frustumCulled = false; quad.renderOrder = -9; quad.userData.noPick = true; kit.add( quad );
      const anchor = new Object3D(); kit.add( anchor ); // the letter's centre in 「고정」 world px (V13 position row)
      const st = { w: 0, h: 0, key: '' };
      kit.register( id, anchor, { anchor: [ 0, 0, 0 ], value: () => st.w } );
      kit.register( `${id}At`, anchor, { anchor: [ 0, 0, 0 ] } );
      kit.register( `${id}Height`, anchor, { anchor: [ 0, 0, 0 ], value: () => st.h } );
      const mul = ( p, q ) => [ p[ 0 ] * q[ 0 ] + p[ 2 ] * q[ 1 ], p[ 1 ] * q[ 0 ] + p[ 3 ] * q[ 1 ], p[ 0 ] * q[ 2 ] + p[ 2 ] * q[ 3 ], p[ 1 ] * q[ 2 ] + p[ 3 ] * q[ 3 ], p[ 0 ] * q[ 4 ] + p[ 2 ] * q[ 5 ] + p[ 4 ], p[ 1 ] * q[ 4 ] + p[ 3 ] * q[ 5 ] + p[ 5 ] ];
      const ap = ( M, x, y ) => [ M[ 0 ] * x + M[ 2 ] * y + M[ 4 ], M[ 1 ] * x + M[ 3 ] * y + M[ 5 ] ];
      return function update() {
        const sc = letterScale( kit.read( readName ), initial );
        const G = lettersNode.getLocalToGlobalMatrix();
        const g = [ G.m00(), G.m10(), G.m01(), G.m11(), G.m02(), G.m12() ];
        // letterNode matrix: scale sc, translated so that its scaled bounds are centred on `centre` (FormulaNode: letterNode.center = entry.center)
        const Lm = [ sc, 0, 0, sc, centre.x - sc * lb.centerX, centre.y - sc * lb.centerY ];
        const GL = mul( g, Lm ), gs = Math.hypot( g[ 0 ], g[ 1 ] );
        st.w = lb.width * sc * gs; st.h = lb.height * sc * gs;
        const [ cx, cy ] = ap( g, centre.x, centre.y );
        const W = kit.view.W, H = kit.view.H;
        anchor.position.set( cx - W / 2, -( cy - H / 2 ), 0 ); anchor.updateMatrixWorld( true );
        const pr = renderer ? renderer.getPixelRatio() : 1;
        const key = [ sc, W, H, pr, ...g ].map( v => v.toFixed( 4 ) ).join( ',' );
        if ( key === st.key ) { return; }
        st.key = key;
        const M = mul( GL, [ tm.m00(), tm.m10(), tm.m01(), tm.m11(), tm.m02(), tm.m12() ] );
        // screen rectangle of the glyph (text bounds + 3 px for anti-aliasing), clipped to the display
        const corners = [ [ tb.minX, tb.minY ], [ tb.maxX, tb.minY ], [ tb.minX, tb.maxY ], [ tb.maxX, tb.maxY ] ].map( ( [ x, y ] ) => ap( M, x, y ) );
        const x0 = Math.max( 0, Math.floor( Math.min( ...corners.map( q => q[ 0 ] ) ) - 3 ) ), x1 = Math.min( W, Math.ceil( Math.max( ...corners.map( q => q[ 0 ] ) ) + 3 ) );
        const y0 = Math.max( 0, Math.floor( Math.min( ...corners.map( q => q[ 1 ] ) ) - 3 ) ), y1 = Math.min( H, Math.ceil( Math.max( ...corners.map( q => q[ 1 ] ) ) + 3 ) );
        if ( x1 <= x0 || y1 <= y0 ) { quad.visible = false; return; }
        quad.visible = true;
        const cw = Math.ceil( ( x1 - x0 ) * pr ), ch = Math.ceil( ( y1 - y0 ) * pr );
        const bucket = v => Math.max( 64, Math.ceil( v / 128 ) * 128 );
        if ( canvas.width < cw || canvas.height < ch || canvas.width > bucket( cw ) * 2 || canvas.height > bucket( ch ) * 2 ) {
          canvas.width = bucket( cw ); canvas.height = bucket( ch );
          tex.dispose(); // new size: three.js re-allocates the texture
        }
        const c2 = canvas.getContext( '2d' );
        c2.setTransform( 1, 0, 0, 1, 0, 0 ); c2.clearRect( 0, 0, canvas.width, canvas.height );
        // the same call PhET's canvas text drawable makes, under the same matrix (global -> this canvas: shift by the rectangle, x pr)
        c2.setTransform( pr * M[ 0 ], pr * M[ 1 ], pr * M[ 2 ], pr * M[ 3 ], pr * ( M[ 4 ] - x0 ), pr * ( M[ 5 ] - y0 ) );
        c2.font = font; c2.fillStyle = fill; c2.direction = 'ltr'; c2.textBaseline = 'alphabetic';
        c2.fillText( glyph, 0, 0 );
        tex.needsUpdate = true;
        material.uniforms.rect.value = [ x0 / W * 2 - 1, 1 - y1 / H * 2, x1 / W * 2 - 1, 1 - y0 / H * 2 ];
        material.uniforms.uvScale.value = [ cw / canvas.width, ch / canvas.height ];
      };
    }
    const letters = [ makeLetter( 'letterR', 'letterR', 'textR', 'resistance', INITIAL.resistance ), makeLetter( 'letterA', 'letterA', 'textA', 'area', INITIAL.area ) ];

    applyShear( 1 );
    let last = performance.now();
    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        rebuild( ...read() );
        // the wall lives in world units (centred on the display) but its depth follows the layout scale
        const s = viewScale();
        wall.position.z = ( WALL_Z - 1 ) * s; catcher.position.z = WALL_Z * s;
        bench.visible = k.mode !== 'fixed'; // edge-on in the orthographic 「고정」 view
        for ( const u of letters ) { u(); }
      },
      dispose() {
        if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const m of [ leftRing, rightCap ] ) { if ( m.geometry ) { m.geometry.dispose(); } }
        dots.dispose();
        for ( const o of disposables ) { if ( o && o.dispose ) { o.dispose(); } }
      }
    };
  }
};
