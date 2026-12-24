// pendulum-lab (소개, 에너지, 실험) as a real-time 3D pendulum stand. World units are CSS px; inside the layout stage the units are
// PhET layout px (x right, y UP = -layout y, z toward the viewer). Read-only: the scene never writes the model.
//   - bobs: painted steel cylinders. Where a bob hangs is the model's length and angle every frame (derive.bobCentre + toLayout, PhET's
//     own transform); its size is PhET's drawing scale of the 2D bob (PendulaNode massToScale, read from that node), so seen from the
//     front its outline is exactly PhET's 73 x 98 bob rectangle: what you see is what you grab (the hidden 2D bob takes the press).
//     The engraved ring is PhET's line across the bob, the centre of mass the length is measured to; the number is PhET's label.
//   - cords: braided cord from a steel collar on the pivot axle to the eyelet on top of the bob, turned by the model angle.
//   - each pendulum swings in its own depth lane (z = +30 and -30 layout px, a bob is at most 51 px deep), so in 「돌려 보기」 one bob
//     never passes through the other; the axle runs through both lanes into a boss head on a clamp stand behind them.
//   - 「고정」 is orthographic: every lane projects exactly onto the 2D picture, the swing angle reads true on PhET's protractor.
//   - PhET 2D on top: protractor, ruler, stopwatch, period trace, period timer, energy graph, velocity/acceleration arrows, every
//     control and readout (measuring tools are put away in 「돌려 보기」, see truth.json orbitHide).
import {
  Group, Mesh, Color, MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial, SphereGeometry, PlaneGeometry, CylinderGeometry,
  LatheGeometry, TorusGeometry, Vector2, CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator, PCFShadowMap, BufferAttribute, MathUtils,
  CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { bobCentre, toLayout, MVT } from './derive.mjs';

// ---- PhET drawing constants (PendulaNode, pendulum-lab 1.0.34) and the apparatus in layout px --------------------------------------
const RECT = { w: 73, h: 98 };      // PendulaNode RECT_SIZE: the bob before PhET's mass scale
const EDGE = 3;                     // rounded rim of the bob (bob px before the mass scale)
const LANE = [ 30, -30 ];           // depth lane of pendulum 1 and 2 (a bob is at most 73 * 0.7 = 51 px deep: 8.8 px between them)
const PIVOT = { x: MVT.originX, y: MVT.originY };
const AXLE = { r: 2.5, front: 40, back: -72 };
const HUB = { r: 5, t: 7 };          // steel collar where a cord is tied (its lane centre)
const CORD_R = 1.1;
const EYE = { R: 2.4, r: 0.8 };     // eyelet on top of the bob (cord group: not part of the grabbable bob)
const STAND = { x: 790, z: -78, rodR: 5, boomR: 4, table: 545 }; // rod right of the swing area, behind both lanes; bench top below every reach (514)

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** A CSS colour string PhET paints with (model `color`, a node fill), as a three Color; `fallback` when it is none. */
function cssColor( s, fallback ) {
  if ( typeof s === 'string' ) { try { return new Color().setStyle( s.replace( /\s+/g, '' ) ); } catch ( e ) { /* fall through */ } }
  if ( s && typeof s.r === 'number' && typeof s.g === 'number' ) { return new Color().setRGB( s.r / 255, s.g / 255, s.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // ---- environment and light rig (restored on dispose) ------------------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const savedEnv = { env: scene3.environment, ei: scene3.environmentIntensity, shadow: renderer.shadowMap.type };
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.55;
    renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.needsUpdate = true;
    const rig = [];
    for ( const [ l, f ] of [ [ kit.lights.ambient, 0.45 ], [ kit.lights.fill, 0.6 ], [ kit.lights.key, 1.0 ] ] ) {
      if ( !l ) { continue; }
      rig.push( [ l, l.intensity, l.position.clone(), l.shadow ? [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] : null ] );
      l.intensity *= f;
    }
    if ( kit.lights.key ) { const k = kit.lights.key; k.position.set( -0.4, 1, 0.6 ).multiplyScalar( 900 ); if ( k.shadow ) { k.shadow.radius = 5; k.shadow.blurSamples = 12; k.shadow.bias = -0.0005; } }

    // ---- materials ----------------------------------------------------------------------------------------------------------------
    const mat = {
      steel: own( new MeshStandardMaterial( { color: col.metal, metalness: 0.92, roughness: 0.28 } ) ),
      satin: own( new MeshStandardMaterial( { color: col.metal, metalness: 0.85, roughness: 0.45 } ) ),
      iron: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.35, roughness: 0.55 } ) ),
      cord: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0, roughness: 0.9 } ) )
    };

    // ---- layout stage: the view node's matrix with y flipped (y up, layout px) ----------------------------------------------------
    const root = new Group(); kit.follow( root, 'view' );
    const S = new Group(); S.scale.set( 1, -1, 1 ); root.add( S );
    const L = ( x, ly, z = 0 ) => [ x, -ly, z ];
    const put = ( o, x, ly, z = 0 ) => { o.position.set( ...L( x, ly, z ) ); return o; };
    const mesh = ( geo, m, parent ) => { const o = shadowed( new Mesh( own( geo ), m ) ); parent.add( o ); return o; };

    // ---- studio: gradient sphere (seen while turning), contact shadows and a lit pool on the bench ----------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3000, 1600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.18 } ) ) );
    floor.rotation.x = -Math.PI / 2; put( floor, 512, STAND.table, -100 ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTex = own( canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const pool = new Mesh( own( new PlaneGeometry( 1800, 1000 ) ), own( new MeshBasicMaterial( { map: poolTex, transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; put( pool, 560, STAND.table + 1, -60 ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );

    // ---- clamp stand behind both lanes: cast-iron foot, steel rod, boom, boss heads, the pivot axle through both lanes ------------
    const stand = new Group(); stand.name = 'stand'; S.add( stand );
    {
      const top = PIVOT.y - 10, rodH = STAND.table - top;
      put( mesh( new RoundedBoxGeometry( 120, 12, 120, 3, 3 ), mat.iron, stand ), STAND.x - 30, STAND.table - 6, -75 );  // left of the panels (x 823)
      put( mesh( new CylinderGeometry( 9, 10, 8, 32 ), mat.satin, stand ), STAND.x, STAND.table - 16, STAND.z );           // threaded socket
      put( mesh( new CylinderGeometry( STAND.rodR, STAND.rodR, rodH, 28 ), mat.steel, stand ), STAND.x, top + rodH / 2, STAND.z );
      put( mesh( new SphereGeometry( STAND.rodR, 20, 12 ), mat.steel, stand ), STAND.x, top, STAND.z );                       // rounded rod end
      const boss = () => new RoundedBoxGeometry( 18, 18, 14, 3, 3 );
      put( mesh( boss(), mat.satin, stand ), STAND.x, PIVOT.y, STAND.z );                                                      // boss on the rod
      const boomL = STAND.x - PIVOT.x;
      const boom = mesh( new CylinderGeometry( STAND.boomR, STAND.boomR, boomL, 24 ), mat.steel, stand );
      boom.rotation.z = Math.PI / 2; put( boom, PIVOT.x + boomL / 2, PIVOT.y, STAND.z );
      put( mesh( new SphereGeometry( STAND.boomR, 16, 10 ), mat.steel, stand ), PIVOT.x - 9, PIVOT.y, STAND.z );               // boom end past the head
      put( mesh( boss(), mat.satin, stand ), PIVOT.x, PIVOT.y, STAND.z );                                                      // pendulum head
      for ( const sx of [ 1, -1 ] ) { // thumb screws of the two boss heads
        put( mesh( new CylinderGeometry( 2.2, 2.2, 10, 12 ), mat.steel, stand ), sx > 0 ? STAND.x : PIVOT.x, PIVOT.y - 9 - 4, STAND.z );
        const knob = mesh( new CylinderGeometry( 4, 4, 3, 16 ), mat.iron, stand ); put( knob, sx > 0 ? STAND.x : PIVOT.x, PIVOT.y - 9 - 9, STAND.z );
      }
      // the axle: from the pendulum head forward through both lanes, a nut on its front end
      const axleL = AXLE.front - AXLE.back;
      const axle = mesh( new CylinderGeometry( AXLE.r, AXLE.r, axleL, 20 ), mat.steel, stand );
      axle.rotation.x = Math.PI / 2; put( axle, PIVOT.x, PIVOT.y, ( AXLE.front + AXLE.back ) / 2 );
      const nut = mesh( new CylinderGeometry( 4.6, 4.6, 4, 6 ), mat.satin, stand ); nut.rotation.x = Math.PI / 2; put( nut, PIVOT.x, PIVOT.y, AXLE.front - 2 );
    }

    // ---- pendula -------------------------------------------------------------------------------------------------------------------
    // bob geometry in bob px before the mass scale, centred on the centre of mass, axis along the cord (y up)
    const sideH = RECT.h - 2 * EDGE, R = RECT.w / 2;
    const sideGeo = own( new CylinderGeometry( R, R, sideH, 72, 1, true, Math.PI ) ); // thetaStart pi: texture u = 0.5 faces the viewer
    const capGeo = own( new LatheGeometry( ( () => { // rounded rim + flat face (top cap; the bottom cap is the same turned over)
      const pts = [];
      for ( let i = 0; i <= 8; i++ ) { const a = i / 8 * Math.PI / 2; pts.push( new Vector2( R - EDGE + EDGE * Math.cos( a ), sideH / 2 + EDGE * Math.sin( a ) ) ); }
      pts.push( new Vector2( 0, RECT.h / 2 ) );
      return pts;
    } )(), 72 ) );
    const cordGeo = own( new CylinderGeometry( CORD_R, CORD_R, 1, 10, 1, true ) ); cordGeo.translate( 0, -0.5, 0 ); // unit length, hanging down from 0
    const hubGeo = own( new CylinderGeometry( HUB.r, HUB.r, HUB.t, 28 ) ); hubGeo.rotateX( Math.PI / 2 );
    const eyeGeo = own( new TorusGeometry( EYE.R, EYE.r, 8, 20 ) );   // ring in the swing plane (seen as a loop from the front)

    const pendula = [ 0, 1 ].map( i => {
      const n = i + 1;
      const bobNode = kit.node( `bob${n}` );
      const label = bobNode.children[ 1 ];
      const paint = cssColor( kit.read( `p${n}color` ), col.metal );
      const labelText = label && typeof label.text === 'string' ? label.text : String( n );
      const labelFill = label && label.fill ? cssColor( typeof label.fill === 'string' ? label.fill : label.fill.toCSS ? label.fill.toCSS() : label.fill, col.plastic ) : col.plastic;
      const labelFont = label && typeof label.font === 'string' ? label.font : `bold 32px ${T.fontStack}`;
      // side texture: PhET's colour, the engraved centre line all round, PhET's number below it on the front and on the back
      const texW = 1024, k = texW / ( 2 * Math.PI * R ), texH = Math.round( sideH * k );
      const tex = own( canvasTexture( texW, texH, ( g, w, h ) => {
        g.fillStyle = withAlpha( paint, 1 ); g.fillRect( 0, 0, w, h );
        const cy = h / 2; // the centre of mass (bob px 0)
        g.fillStyle = withAlpha( col.rubber, 0.95 ); g.fillRect( 0, cy - 1.1 * k / 2, w, 1.1 * k );
        g.fillStyle = withAlpha( paint.clone().lerp( col.plastic, 0.55 ), 0.7 ); g.fillRect( 0, cy + 1.1 * k / 2, w, 0.5 * k ); // lit lower lip of the groove
        g.fillStyle = withAlpha( labelFill, 1 );
        g.font = labelFont.replace( /(\d+(?:\.\d+)?)px/, ( m, px ) => `${( Number( px ) * k ).toFixed( 1 )}px` );
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const ly = cy + ( RECT.h / 4 ) * k; // PhET: centerY = RECT_SIZE.height / 4 below the centre
        for ( const x of [ w / 2, 0, w ] ) { g.fillText( labelText, x, ly ); }
      } ) );
      const sideMat = own( new MeshStandardMaterial( { map: tex, metalness: 0.3, roughness: 0.3, envMapIntensity: 1.1 } ) );
      const capMat = own( new MeshStandardMaterial( { color: paint, metalness: 0.3, roughness: 0.3, envMapIntensity: 1.1 } ) );

      // the bob (grabbable): placed every frame at the model's centre of mass, turned by the model angle, PhET's scale
      const bob = new Group(); bob.name = `bob${n}`; S.add( bob );
      mesh( sideGeo, sideMat, bob );
      mesh( capGeo, capMat, bob );
      mesh( capGeo, capMat, bob ).rotation.x = Math.PI;
      // the cord with its collar and the eyelet: from the pivot (group origin) along -y
      const cord = new Group(); cord.name = `cord${n}`; put( cord, PIVOT.x, PIVOT.y, LANE[ i ] ); S.add( cord );
      mesh( hubGeo, mat.satin, cord );
      const line = mesh( cordGeo, mat.cord, cord ); line.position.y = -HUB.r + 0.5;
      const eye = mesh( eyeGeo, mat.steel, cord );
      const st = { i, n, bob, cord, line, eye, bobNode, angle: 0, lengthPx: 0, scale: 1 };
      kit.register( `bob${n}`, bob, { draggable: true, node: `bob${n}`, value: () => st.drawnAngle } );
      kit.register( `bob${n}On`, bob );
      kit.register( `cord${n}`, cord, { value: () => st.drawnLength } );
      return st;
    } );

    const nodeScale = node => { const M = node.getMatrix ? node.getMatrix() : node.matrix; return Math.hypot( M.m00(), M.m10() ) || 1; };
    const place = st => {
      const on = !!kit.read( `p${st.n}on` );
      st.bob.visible = on; st.cord.visible = on;
      const len = kit.read( `p${st.n}len` ), th = kit.read( `p${st.n}angle` );
      if ( typeof len !== 'number' || typeof th !== 'number' ) { return; }
      const c = toLayout( bobCentre( len, th ) ), s = nodeScale( st.bobNode );
      st.bob.position.set( c.x, -c.y, LANE[ st.i ] ); st.bob.rotation.set( 0, 0, th ); st.bob.scale.setScalar( s );
      st.cord.rotation.set( 0, 0, th );
      const lengthPx = Math.hypot( c.x - PIVOT.x, c.y - PIVOT.y );           // pivot to the centre of mass
      const topPx = lengthPx - s * RECT.h / 2;                              // pivot to the top face of the bob
      const eyeY = topPx - EYE.R * 0.75;                                    // eyelet sits half sunk into the top face
      st.eye.position.set( 0, -eyeY, 0 );
      const from = HUB.r - 0.5, to = Math.max( from + 0.1, eyeY - EYE.R + EYE.r );
      st.line.position.y = -from; st.line.scale.set( 1, to - from, 1 );
      st.drawnAngle = Math.atan2( c.x - PIVOT.x, c.y - PIVOT.y );           // angle of the drawn bob from straight down (V14 trend)
      st.drawnLength = lengthPx;
    };
    pendula.forEach( place );

    return {
      update() { pendula.forEach( place ); },
      dispose() {
        scene3.environment = savedEnv.env; scene3.environmentIntensity = savedEnv.ei; renderer.shadowMap.type = savedEnv.shadow === undefined ? PCFShadowMap : savedEnv.shadow;
        for ( const [ l, v, pos, sh ] of rig ) { l.intensity = v; l.position.copy( pos ); if ( sh && l.shadow ) { [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] = sh; } }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
