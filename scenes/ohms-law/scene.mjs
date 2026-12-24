// ohms-law as a real-time 3D demonstration board: AA cells in single-cell holders, a red ceramic resistor with its impurity
// specks, insulated hook-up wire with stripped copper ends, PhET's two current arrows as painted plates. World units are the
// layout px of PhET's WireBox (y up inside the stages). Read-only: the scene reads the model's voltage and resistance and draws
// what derive.mjs computes from them (cells, dot count, arrow and letter scale); the static layout (where PhET put the wire box,
// the resistor and the arrows) and PhET's own colours are read from the 2D nodes. The formula V = I R stays PhET 2D; only the
// letter I, which PhET draws BEHIND the circuit and which grows to a band wider than the circuit at large currents, is redrawn
// from PhET's own font, fill and matrix as a screen-space layer behind the 3D circuit (the 3D canvas lies under all 2D).
import {
  Group, Mesh, Color, Vector3, Vector2, MeshPhysicalMaterial, MeshLambertMaterial, MeshBasicMaterial, ShaderMaterial, InstancedMesh, Object3D,
  CylinderGeometry, SphereGeometry, CircleGeometry, PlaneGeometry, TubeGeometry, BoxGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3,
  Shape, ExtrudeGeometry, CanvasTexture, SRGBColorSpace, NoColorSpace, PMREMGenerator, VSMShadowMap, PCFShadowMap, CustomBlending,
  SrcAlphaFactor, OneMinusSrcAlphaFactor, LinearFilter
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { currentMilliamps, batteryCells, resistorDotCount, arrowScale, currentLetterScale, DOTS, OHM } from './derive.mjs';

// 「고정」 view: orthographic camera plus an oblique shear x' = x + SH (z - zf). SH is PhET's own resistor perspective factor
// (ResistorNode PERSPECTIVE_FACTOR 0.3): a cylinder of radius r on the z = 0 plane then shows its left end as exactly PhET's
// end ellipse (half width 0.3 r), and every z = zf plane stays on the 2D layout. The camera orbits without the shear.
const SH = DOTS.perspective;
// Depth lanes (WireBox px, toward the viewer). Everything electrical has its axis on z = 0 (cells r 19, resistor r 30, wire r 5).
// PhET draws the current arrows above the circuit and they grow past it (x 23 at 900 mA), so they own the lane in front.
const ARROW_Z = 36, ARROW_D = 5;
const BOARD_Z = -32;                // front face of the board; the resistor's back (z = -30) and the holders rest on it
const WIRE_R = 5, TIP_R = 3.2, TIP = 6, BEND = 8;
// BatteryView geometry (OhmsLawConstants): slot = (505 - 2 x 30) / 6, body 87 % of the slot, nub 5 %, copper the rest, height 38
const SLOT = ( OHM.wireWidth - 2 * OHM.batteriesOffset ) / OHM.maxCells;
const CELL = Object.freeze( { body: SLOT * 0.87, nub: SLOT * 0.05, copper: SLOT - SLOT * 0.87 - SLOT * 0.05, r: 19, nubR: 38 * 0.3 / 2 } );
// PhET's RightAngleArrow polygon (node-local px, y down)
const ARROW_POINTS = [ [ 5, -30 ], [ 13, -30 ], [ 13, 13 ], [ -25, 13 ], [ -25, 17 ], [ -40, 8.5 ], [ -25, 0 ], [ -25, 5 ], [ 5, 5 ] ];
const ARROW_CENTER = [ -13.5, -6.5 ];

const hex = c => `#${c.getHexString()}`;
const cssOf = c => ( c && typeof c === 'object' ? ( c.toCSS ? c.toCSS() : null ) : c );
/** Colour of a PhET paint at a gradient ratio (closest stop), or the paint itself. */
function paintColor( paint, ratio = 0 ) {
  if ( paint && Array.isArray( paint.stops ) && paint.stops.length ) {
    let best = paint.stops[ 0 ];
    for ( const s of paint.stops ) { if ( Math.abs( s.ratio - ratio ) < Math.abs( best.ratio - ratio ) ) { best = s; } }
    return new Color( cssOf( best.color ) );
  }
  return new Color( cssOf( paint ) );
}
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace;
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      copper: C( T.physics.copper ), insulator: C( T.physics.insulator ), light: C( T.physics.light ),
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      surface: C( T.surface ), text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };

    // ---- studio: reflections, light rig, gradient backdrop (all restored on dispose) ----------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    const oldBackground = scene3 ? scene3.background : null;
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
      ambient.intensity *= 0.4; fill.intensity *= 0.55; key.intensity *= 0.9;
      key.position.set( -0.35, 0.5, 1 ).multiplyScalar( 700 ); key.shadow.radius = 6; key.shadow.blurSamples = 12; key.shadow.bias = -0.0004;
      // a studio sweep that does not turn with the camera (a screen-space background works for both cameras)
      scene3.background = own( canvasTexture( 4, 256, ( g, w, h ) => {
        const gr = g.createLinearGradient( 0, 0, 0, h ); gr.addColorStop( 0, hex( col.top ) ); gr.addColorStop( 1, hex( col.bottom ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } ) );
    }

    // ---- PhET's own colours (read from the 2D art: what the student saw in 2D) ---------------------------------------------
    const pc = {
      jacket: paintColor( kit.node( 'battery0Body' ).fill, 0.3 ), band: paintColor( kit.node( 'battery0Cap' ).fill, 0 ), nub: paintColor( kit.node( 'battery0Nub' ).fill ),
      wire: paintColor( kit.node( 'wireFrame' ).stroke ), resistor: paintColor( kit.node( 'resistorBody' ).fill, 0 ), resistorEnd: paintColor( kit.node( 'resistorEnd' ).fill ),
      dot: paintColor( kit.node( 'resistorDots' ).children[ 0 ].fill ), arrow: paintColor( kit.node( 'arrowRight' ).fill )
    };
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      jacket: phys( pc.jacket, { metalness: 0.7, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.1 } ),
      band: phys( pc.band, { metalness: 0.85, roughness: 0.28, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
      tin: phys( pc.nub, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
      holder: phys( col.rubber, { roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 } ),
      wire: phys( pc.wire, { roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25 } ),
      copper: phys( col.copper, { metalness: 1, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.2 } ),
      resistor: phys( pc.resistor, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12 } ),
      resistorEnd: phys( pc.resistorEnd, { roughness: 0.75 } ),
      dot: phys( pc.dot, { roughness: 0.55 } ),
      // an indicator in PhET's own colour: mostly self-lit (a lit glossy plate measured (255, 110, 72) against PhET's (255, 85, 0)), a little light for the bevel
      arrow: own( new MeshLambertMaterial( { color: pc.arrow.clone().multiplyScalar( 0.15 ), emissive: pc.arrow, emissiveIntensity: 0.8, toneMapped: false } ) ), // Lambert: no white specular sheen
      board: phys( col.insulator.clone().lerp( col.surface, 0.45 ), { roughness: 0.78 } ),
      brass: phys( col.copper.clone().lerp( col.light, 0.5 ), { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } )
    };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0, cast = true ) => { const o = new Mesh( own( geo ), m ); o.position.set( x, y, z ); o.castShadow = cast; o.receiveShadow = true; parent.add( o ); return o; };
    /** unit cylinder along +x from 0 to 1 (side material, then +x cap, then -x cap) */
    const unitRodX = r => { const g = new CylinderGeometry( r, r, 1, 48 ); g.rotateZ( -Math.PI / 2 ); g.translate( 0.5, 0, 0 ); return g; };

    // ---- stages: one root follows PhET's wire box; stages add y-up and the oblique shear around their own plane zf ------------
    const root = new Group(); kit.follow( root, 'wireBox' );
    const stages = [];
    const makeStage = zf => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.zf = zf; root.add( g ); stages.push( g ); return g; };
    const applyShear = k => { for ( const s of stages ) { const zf = s.userData.zf; s.matrix.set( 1, 0, SH * k, -SH * k * zf, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; } };
    const S = makeStage( 0 );            // circuit and board (WireBox px, y up: stage y = -layout y)
    const SA = makeStage( ARROW_Z );     // arrows: their own plane stays on the 2D arrows
    const P = ( x, y, z = 0 ) => new Vector3( x, -y, z );

    // ---- board: painted panel behind the circuit ------------------------------------------------------------------------
    const BW = OHM.wireWidth + 110, BH = OHM.wireHeight + 115;
    const board = mesh( new RoundedBoxGeometry( BW, BH, 12, 4, 5 ), mat.board, S, OHM.wireWidth / 2, -OHM.wireHeight / 2 - 3, BOARD_Z - 6, false );
    board.userData.noPick = true; board.name = 'board';

    // ---- wire: insulated hook-up wire along PhET's wire frame, stripped copper ends at the terminals -------------------------
    function tube( pts, r, m, parent, capEnd = true ) {
      const path = new CurvePath();
      let cur = pts[ 0 ].clone();
      for ( let i = 1; i < pts.length - 1; i++ ) {
        const a = pts[ i - 1 ], b = pts[ i ], c = pts[ i + 1 ];
        const d1 = b.clone().sub( a ), d2 = c.clone().sub( b );
        const rr = Math.min( BEND, d1.length() / 2, d2.length() / 2 );
        const p1 = b.clone().sub( d1.setLength( rr ) ), p2 = b.clone().add( d2.setLength( rr ) );
        if ( cur.distanceTo( p1 ) > 1e-6 ) { path.add( new LineCurve3( cur.clone(), p1 ) ); }
        path.add( new QuadraticBezierCurve3( p1, b.clone(), p2 ) );
        cur = p2;
      }
      path.add( new LineCurve3( cur.clone(), pts[ pts.length - 1 ].clone() ) );
      const o = mesh( new TubeGeometry( path, Math.max( 64, pts.length * 40 ), r, 16, false ), m, parent );
      // flat jacket ends (the copper tip comes out of the middle)
      for ( const [ p, q ] of [ [ pts[ 0 ], pts[ 1 ] ], ...( capEnd ? [ [ pts[ pts.length - 1 ], pts[ pts.length - 2 ] ] ] : [] ) ] ) {
        const cap = mesh( new CircleGeometry( r, 24 ), m, o, p.x, p.y, p.z );
        cap.quaternion.setFromUnitVectors( new Vector3( 0, 0, 1 ), p.clone().sub( q ).normalize() ); // faces away from the wire
      }
      return o;
    }
    const rodX = ( r, x0, x1, y, z, m, parent ) => { const o = mesh( unitRodX( r ), m, parent, x0, y, z ); o.scale.x = x1 - x0; return o; };
    const batteriesM = kit.node( 'batteries' ).getMatrix();  // BatteriesView placement in the wire box (left = 30)
    const cellX = i => batteriesM.m02() + i * SLOT;           // left end of slot i (BatteryView x = i * slot)
    const resM = kit.node( 'resistor' ).getMatrix();          // ResistorNode placement (centred on the bottom wire)
    const resCx = resM.m02(), resCy = resM.m12(), RES_R = DOTS.height / 2, RES_W = DOTS.width;
    const resL = resCx - RES_W / 2, resR = resCx + RES_W / 2;
    const negEnd = cellX( 0 ) - 0.5;                          // the first cell's negative end (PhET's body outline starts 0.5 left)
    const W0 = OHM.wireWidth, H0 = OHM.wireHeight;
    const TAIL_END = W0 - 19;                                  // where the fixed right-hand run ends on the top wire
    const wire = new Group(); wire.name = 'wire'; S.add( wire );
    tube( [ P( negEnd - TIP, 0 ), P( 0, 0 ), P( 0, H0 ), P( resL - TIP, H0 ) ], WIRE_R, mat.wire, wire );
    tube( [ P( resR + TIP, H0 ), P( W0, H0 ), P( W0, 0 ), P( TAIL_END, 0 ) ], WIRE_R, mat.wire, wire, false ); // open end: the variable run below closes it
    rodX( TIP_R, negEnd - TIP - 0.5, negEnd, 0, 0, mat.copper, wire );
    rodX( TIP_R, resL - TIP - 0.5, resL + 0.6, -H0, 0, mat.copper, wire );
    rodX( TIP_R, resR - 0.6, resR + TIP + 0.5, -H0, 0, mat.copper, wire );
    // the run from the last cell's + terminal to the fixed run: its start follows the cells (variable length)
    const batteries = new Group(); batteries.name = 'batteries'; S.add( batteries );
    const tailJacket = mesh( unitRodX( WIRE_R ), mat.wire, batteries );
    const tailCap = mesh( new CircleGeometry( WIRE_R, 24 ), mat.wire, batteries ); tailCap.rotation.y = -Math.PI / 2;
    const tailTip = mesh( unitRodX( TIP_R ), mat.copper, batteries );

    // ---- cells in single-cell holders ---------------------------------------------------------------------------------
    // holder: a moulded saddle hugging the back of the cell (behind z = -8, 2.3 px wall: it shows as PhET's dark outline above and
    // below the cell) on a block screwed to the board
    const saddleGeo = ( () => {
      const ri = CELL.r + 0.25, ro = CELL.r + 2.5, zc = -8; // cut plane z = -8
      const a0 = Math.acos( -zc / ro ), b0 = Math.acos( -zc / ri ); // angle from -z axis to the cut on the outer / inner circle
      const sh = new Shape(); // (u, v) = (-z, y)
      sh.moveTo( -zc, Math.sqrt( ro * ro - zc * zc ) );
      sh.absarc( 0, 0, ro, Math.PI / 2 - ( Math.PI / 2 - a0 ), -( Math.PI / 2 - ( Math.PI / 2 - a0 ) ), true );
      sh.lineTo( -zc, -Math.sqrt( ri * ri - zc * zc ) );
      sh.absarc( 0, 0, ri, -( b0 ), b0, false );
      sh.closePath();
      const g = new ExtrudeGeometry( sh, { depth: 1, bevelEnabled: false, curveSegments: 24 } );
      g.rotateY( Math.PI / 2 ); // shape u -> -z ... (u, v, w) -> (w, v, -u)
      return g;
    } )();
    own( saddleGeo );
    const cells = [];
    for ( let i = 0; i < OHM.maxCells; i++ ) {
      const g = new Group(); g.name = `cell${i}`; g.position.set( cellX( i ), 0, 0 ); batteries.add( g );
      const jacket = mesh( unitRodX( CELL.r ), [ mat.jacket, mat.tin, mat.tin ], g );
      const band = mesh( unitRodX( CELL.r ), [ mat.band, mat.band, mat.band ], g );
      const nub = mesh( unitRodX( CELL.nubR ), mat.tin, g );
      const holder = new Group(); holder.name = `holder${i}`; g.add( holder );
      const saddle = mesh( saddleGeo, mat.holder, holder ); saddle.castShadow = true;
      const block = mesh( new BoxGeometry( 1, 18, 1 ), mat.holder, holder );
      cells.push( { g, jacket, band, nub, saddle, block, len: CELL.body } );
      kit.register( `cell${i}`, g, { anchor: [ CELL.body / 2, 0, 0 ] } );
    }
    let sumVolts = 0;
    kit.register( 'batteries', batteries, { anchor: [ 0, 0, 0 ], value: () => sumVolts } );
    kit.register( 'cell0Body', cells[ 0 ].jacket, { anchor: [ 0.5, 0, 0 ], value: () => cells[ 0 ].len * viewScale() } );

    // ---- resistor: red ceramic rod with PhET's pink cut face and its impurity specks -----------------------------------
    const resistor = new Group(); resistor.name = 'resistor'; resistor.position.set( resCx, -resCy, 0 ); S.add( resistor );
    const rodGeo = new CylinderGeometry( RES_R, RES_R, RES_W, 72, 1 ); rodGeo.rotateZ( -Math.PI / 2 );
    mesh( rodGeo, [ mat.resistor, mat.resistorEnd, mat.resistorEnd ], resistor );
    for ( const dx of [ -RES_W * 0.33, RES_W * 0.33 ] ) { // two saddles on the board
      const back = -RES_R + 0.4; // touches the rod's back line, sits on the board
      mesh( new BoxGeometry( 22, 9, back - BOARD_Z ), mat.brass, resistor, dx, 0, ( back + BOARD_Z ) / 2 );
    }
    // dots: PhET's own (random) dot positions, in PhET's order, put on the rod so that each projects in 「고정」 onto its 2D dot
    // (front surface, or the visible left end face for the dots PhET draws inside the end ellipse)
    const dotNodes = kit.node( 'resistorDots' ).children;
    const dotPos = dotNodes.map( d => {
      const cx = d.centerX, cy = d.centerY; // resistor-local (y down)
      const zf = Math.sqrt( Math.max( 0, RES_R * RES_R - cy * cy ) ), ex = SH * zf;
      if ( cx >= -RES_W / 2 + ex ) { const k = ( RES_R - 0.7 ) / RES_R; return new Vector3( cx - ex, -cy * k, zf * k ); }
      return new Vector3( -RES_W / 2 - 0.7, -cy, ( cx + RES_W / 2 ) / SH );
    } );
    const dots = new InstancedMesh( own( new SphereGeometry( DOTS.radius, 10, 8 ) ), mat.dot, dotPos.length );
    { const o = new Object3D(); dotPos.forEach( ( p, i ) => { o.position.copy( p ); o.updateMatrix(); dots.setMatrixAt( i, o.matrix ); } ); }
    dots.instanceMatrix.needsUpdate = true; dots.castShadow = false; dots.receiveShadow = true; dots.frustumCulled = false;
    resistor.add( dots );
    let dotCount = 0;
    kit.register( 'resistorDots', dots, { anchor: [ 0, 0, 0 ], value: () => dotCount, points: () => dotPos.slice( 0, dotCount ) } );

    // ---- current arrows: PhET's polygon as painted plates, placed by PhET's node position/turn and scaled by derive -------------
    const arrowGeo = ( () => {
      const sh = new Shape();
      ARROW_POINTS.forEach( ( [ x, y ], i ) => ( i ? sh.lineTo( x, y ) : sh.moveTo( x, y ) ) );
      sh.closePath();
      const g = new ExtrudeGeometry( sh, { depth: ARROW_D - 1.2, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 2 } );
      g.translate( 0, 0, -( ARROW_D - 1.2 ) / 2 );
      return g;
    } )();
    own( arrowGeo );
    const arrows = [ 'arrowLeft', 'arrowRight' ].map( id => {
      const m = kit.node( id ).getMatrix();
      const g = new Group(); g.name = id; g.matrixAutoUpdate = false; SA.add( g );
      const plate = new Mesh( arrowGeo, mat.arrow ); plate.castShadow = true; plate.receiveShadow = true; g.add( plate );
      const a = { id, g, tx: m.m02(), ty: m.m12(), rot: Math.atan2( m.m10(), m.m00() ), scale: 1 };
      kit.register( id, g, { anchor: [ ARROW_CENTER[ 0 ], ARROW_CENTER[ 1 ], 0 ], value: () => a.scale } );
      return a;
    } );
    const placeArrow = ( a, s ) => {
      a.scale = s;
      const c = Math.cos( a.rot ) * s, n = Math.sin( a.rot ) * s;
      // arrow-local (x, y down) -> wire box (tx + c x - n y, ty + n x + c y) -> stage (x, -y); the plate keeps its depth
      a.g.matrix.set( c, -n, 0, a.tx, -n, -c, 0, -a.ty, 0, 0, 1, ARROW_Z, 0, 0, 0, 1 );
      a.g.matrixWorldNeedsUpdate = true;
    };

    // ---- the letter I of V = I R: PhET's glyph, redrawn as a screen layer behind the 3D circuit -------------------------------
    const letterNode = kit.node( 'currentLetter' ), textNode = kit.node( 'currentText' ), formulaNode = kit.node( 'formula' );
    const letterLocal = letterNode.localBounds;                    // anti-artifact rectangle around the glyph (unscaled)
    const letterT = letterNode.getMatrix();                         // translation (380, 0) inside the formula
    const textM = textNode.getMatrix(), textB = textNode.localBounds;
    const letterCanvas = document.createElement( 'canvas' ); letterCanvas.width = 64; letterCanvas.height = 64;
    const letterTex = own( new CanvasTexture( letterCanvas ) ); letterTex.colorSpace = NoColorSpace; letterTex.minFilter = LinearFilter; letterTex.generateMipmaps = false;
    const letterMat = own( new ShaderMaterial( {
      uniforms: { map: { value: letterTex }, rect: { value: [ -1, -1, 1, 1 ] }, uvScale: { value: [ 1, 1 ] } },
      vertexShader: 'uniform vec4 rect; varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( mix( rect.xy, rect.zw, uv ), 0.0, 1.0 ); }',
      fragmentShader: 'uniform sampler2D map; uniform vec2 uvScale; varying vec2 vUv; void main() { gl_FragColor = texture2D( map, vec2( vUv.x * uvScale.x, 1.0 - ( 1.0 - vUv.y ) * uvScale.y ) ); }',
      transparent: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false
    } ) );
    const letterQuad = new Mesh( own( new PlaneGeometry( 1, 1 ) ), letterMat );
    letterQuad.frustumCulled = false; letterQuad.renderOrder = -9; letterQuad.userData.noPick = true; kit.add( letterQuad );
    board.renderOrder = -9.5; // the board is background like PhET's play area: the letter I is painted over it, the circuit over both
    const letterAnchor = new Object3D(); kit.add( letterAnchor ); // the letter's centre in 「고정」 world px (V13 position row)
    let letterWidth = 0, letterHeight = 0, letterKey = '';
    kit.register( 'currentLetter', letterAnchor, { anchor: [ 0, 0, 0 ], value: () => letterWidth } );
    kit.register( 'currentLetterAt', letterAnchor, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'currentLetterHeight', letterAnchor, { anchor: [ 0, 0, 0 ], value: () => letterHeight } );
    const font = textNode.font || ( textNode._font && textNode._font.toCSS() );
    const glyph = textNode.text;
    const letterFill = cssOf( textNode.fill );
    function updateLetter( s ) {
      const G = formulaNode.getLocalToGlobalMatrix();
      // global = G * T(letter) * S(s) * M(text)
      const a0 = G.m00(), b0 = G.m10(), c0 = G.m01(), d0 = G.m11(), e0 = G.m02(), f0 = G.m12();
      const lx = letterT.m02(), ly = letterT.m12();
      const L = ( x, y ) => [ lx + s * x, ly + s * y ];                       // letter-local -> formula
      const F = ( [ x, y ] ) => [ a0 * x + c0 * y + e0, b0 * x + d0 * y + f0 ]; // formula -> global (display px)
      const gs = Math.hypot( a0, b0 );
      letterWidth = letterLocal.width * s * gs; letterHeight = letterLocal.height * s * gs;
      const [ cx, cy ] = F( L( letterLocal.centerX, letterLocal.centerY ) );
      const W = kit.view.W, H = kit.view.H;
      letterAnchor.position.set( cx - W / 2, -( cy - H / 2 ), 0 ); letterAnchor.updateMatrixWorld( true );
      const pr = renderer ? renderer.getPixelRatio() : 1;
      const key = [ s, W, H, pr, a0, b0, c0, d0, e0, f0 ].map( v => v.toFixed( 4 ) ).join( ',' );
      if ( key === letterKey ) { return; }
      letterKey = key;
      // screen rectangle of the glyph (text bounds + 3 px for anti-aliasing), clipped to the display
      const corners = [ [ textB.minX, textB.minY ], [ textB.maxX, textB.minY ], [ textB.minX, textB.maxY ], [ textB.maxX, textB.maxY ] ]
        .map( ( [ x, y ] ) => F( L( textM.m00() * x + textM.m01() * y + textM.m02(), textM.m10() * x + textM.m11() * y + textM.m12() ) ) );
      const x0 = Math.max( 0, Math.floor( Math.min( ...corners.map( p => p[ 0 ] ) ) - 3 ) ), x1 = Math.min( W, Math.ceil( Math.max( ...corners.map( p => p[ 0 ] ) ) + 3 ) );
      const y0 = Math.max( 0, Math.floor( Math.min( ...corners.map( p => p[ 1 ] ) ) - 3 ) ), y1 = Math.min( H, Math.ceil( Math.max( ...corners.map( p => p[ 1 ] ) ) + 3 ) );
      if ( x1 <= x0 || y1 <= y0 ) { letterQuad.visible = false; return; }
      letterQuad.visible = true;
      const cw = Math.ceil( ( x1 - x0 ) * pr ), ch = Math.ceil( ( y1 - y0 ) * pr );
      const bucket = v => Math.max( 64, Math.ceil( v / 128 ) * 128 );
      if ( letterCanvas.width < cw || letterCanvas.height < ch || letterCanvas.width > bucket( cw ) * 2 || letterCanvas.height > bucket( ch ) * 2 ) {
        letterCanvas.width = bucket( cw ); letterCanvas.height = bucket( ch );
        letterTex.dispose(); // new size: three.js re-allocates the texture
      }
      const g = letterCanvas.getContext( '2d' );
      g.setTransform( 1, 0, 0, 1, 0, 0 ); g.clearRect( 0, 0, letterCanvas.width, letterCanvas.height );
      // the same call PhET's canvas text drawable makes, under the same matrix (global -> this canvas: shift by the rectangle, x pr)
      const m = [ textM.m00(), textM.m10(), textM.m01(), textM.m11(), textM.m02(), textM.m12() ];
      // compose G * T(l) * S(s) * M
      const A = [ a0 * s, b0 * s, c0 * s, d0 * s, a0 * lx + c0 * ly + e0, b0 * lx + d0 * ly + f0 ];
      const mul = ( p, q ) => [ p[ 0 ] * q[ 0 ] + p[ 2 ] * q[ 1 ], p[ 1 ] * q[ 0 ] + p[ 3 ] * q[ 1 ], p[ 0 ] * q[ 2 ] + p[ 2 ] * q[ 3 ], p[ 1 ] * q[ 2 ] + p[ 3 ] * q[ 3 ], p[ 0 ] * q[ 4 ] + p[ 2 ] * q[ 5 ] + p[ 4 ], p[ 1 ] * q[ 4 ] + p[ 3 ] * q[ 5 ] + p[ 5 ] ];
      const M = mul( A, m );
      g.setTransform( pr * M[ 0 ], pr * M[ 1 ], pr * M[ 2 ], pr * M[ 3 ], pr * ( M[ 4 ] - x0 ), pr * ( M[ 5 ] - y0 ) );
      g.font = font; g.fillStyle = letterFill; g.direction = 'ltr'; g.textBaseline = 'alphabetic';
      g.fillText( glyph, 0, 0 );
      letterTex.needsUpdate = true;
      letterMat.uniforms.rect.value = [ x0 / W * 2 - 1, 1 - y1 / H * 2, x1 / W * 2 - 1, 1 - y0 / H * 2 ];
      letterMat.uniforms.uvScale.value = [ cw / letterCanvas.width, ch / letterCanvas.height ];
    }

    applyShear( 1 );
    let shear = 1, last = performance.now(), targetKey = '';

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        const volts = k.read( 'voltage' ), ohms = k.read( 'resistance' );
        if ( typeof volts !== 'number' || typeof ohms !== 'number' ) { return; }
        const mA = currentMilliamps( volts, ohms );
        // cells: which slots hold a cell and how long PhET draws each body
        const list = batteryCells( volts );
        let lastEnd = negEnd;
        sumVolts = 0;
        list.forEach( ( c, i ) => {
          const cell = cells[ i ];
          cell.g.visible = c.visible;
          if ( !c.visible ) { return; }
          sumVolts += c.volts;
          const body = CELL.body * c.bodyScale;
          cell.len = body + 1;                               // PhET's stroked body outline: -0.5 .. body + 0.5
          cell.jacket.position.x = -0.5; cell.jacket.scale.x = cell.len;
          cell.band.position.x = body + 0.5; cell.band.scale.x = CELL.copper;
          const nubStart = body + 0.5 + CELL.copper, nubLen = SLOT - 0.5 - ( CELL.body + 0.5 + CELL.copper ); // ends where the next cell begins
          cell.nub.position.x = nubStart; cell.nub.scale.x = nubLen;
          const hl = body + 1 + CELL.copper;
          cell.saddle.position.x = -0.5; cell.saddle.scale.set( hl, 1, 1 );
          cell.block.position.set( -0.5 + hl / 2, 0, ( BOARD_Z - 20 ) / 2 ); cell.block.scale.set( Math.max( 0.5, hl - 6 ), 1, -20 - BOARD_Z ); // board to inside the saddle wall
          lastEnd = cellX( i ) + nubStart + nubLen;
        } );
        // the + lead: copper tip touching the last nub, jacket to the fixed run
        tailTip.position.x = lastEnd - 0.5; tailTip.scale.x = TIP + 0.5;
        const j0 = lastEnd + TIP;
        tailJacket.position.x = j0; tailJacket.scale.x = Math.max( 0.01, TAIL_END - j0 ); // meets the fixed run end to end (same radius, no overlap)
        tailCap.position.x = j0 - 0.01;
        // resistor dots and arrows
        dotCount = resistorDotCount( ohms );
        dots.count = dotCount;
        const s = arrowScale( mA );
        // PhET draws the arrows in the screen plane as indicators (up to 23 x the circuit at 900 mA): in 「돌려 보기」 they are put
        // away (like the cell voltage labels, orbitHide), so they never stand as giant plates in front of the turning board. The current
        // readout stays: students read it, and it keeps its 2D place over the circuit
        for ( const a of arrows ) { placeArrow( a, s ); a.g.visible = k.mode === 'fixed'; }
        updateLetter( currentLetterScale( mA ) );
        // 「돌려 보기」 turns around the middle of the circuit
        const W = k.view.W, H = k.view.H, wb = kit.node( 'wireBox' ).getLocalToGlobalMatrix();
        const tk = `${W}x${H}:${wb.m02().toFixed( 1 )},${wb.m12().toFixed( 1 )}`;
        if ( tk !== targetKey && kit.setOrbitTarget ) {
          targetKey = tk;
          const gx = wb.m00() * OHM.wireWidth / 2 + wb.m01() * OHM.wireHeight / 2 + wb.m02(), gy = wb.m10() * OHM.wireWidth / 2 + wb.m11() * OHM.wireHeight / 2 + wb.m12();
          // on a tall phone screen PhET's layout is a band in the middle: turn around a point above the circuit so the turning board
          // shows in the empty space below the slider panel instead of behind it
          // (lift 0.07 H, not more: the current readout keeps its 2D place over the circuit, so the board must stay under it;
          // the centre also moves 0.09 W to the right so that the board, drawn that much further left, clears the slider panel)
          const portrait = H > W * 1.15, lift = portrait ? 0.07 * H : 0, shift = portrait ? 0.09 * W : 0;
          kit.setOrbitTarget( gx - W / 2 + shift, -( gy - H / 2 ) + lift );
        }
      },
      dispose() {
        if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; scene3.background = oldBackground; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
