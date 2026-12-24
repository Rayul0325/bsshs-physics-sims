// plinko-probability as a real Galton board: a wooden triangular board with steel pins, a painted funnel, red glass marbles
// and (Intro) glass tubes on a wooden rack. World units are layout pixels of the PhET screen (y up). Read-only: every
// position comes from the model (galtonBoard.pegs, balls, cylinderInfo, numberOfRows, probability) through the same
// model-view transform PhET's own canvas nodes use (the board rectangle, ModelViewTransform2.createRectangleInvertedYMapping).
// The fixed view is an oblique parallel view (ortho camera + a shear per stage): the plane z = 0, where the ball centres
// run, is exactly the 2D layout; deeper parts (pin shanks, the board) show as a small parallax.
//
// Depth lanes (z, layout px, toward the viewer):
//   balls          z >= 0 (centres). The model never makes balls collide: in flight and in the stacks two balls may overlap
//                  in the plane by up to ~1 px (measured), and on the Intro screen a ball crosses back over the pin it just
//                  left on its last hop (finalBinHorizontalOffset). So the balls run in FRONT of the pin tips, and two balls
//                  that overlap in the plane are kept apart in depth (each ball takes the nearest free depth, then drifts back
//                  toward z = 0 only through free depth: no ball ever passes through another).
//   pin tips       z = -(ball radius + gap);  pins reach back into the board face.
//   board face     z = tip - pin length;  the wooden board is a slab behind it.
//   tubes (Intro)  centred on z = 0 (a ball in a tube may move in depth only as far as the round wall allows).
import {
  Group, Mesh, Color, Vector3, Matrix4, Quaternion, Euler, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  SphereGeometry, PlaneGeometry, LatheGeometry, ExtrudeGeometry, Shape, Vector2, BufferGeometry, Float32BufferAttribute,
  CanvasTexture, SRGBColorSpace, BackSide, DoubleSide, PMREMGenerator, BufferAttribute, MathUtils
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pegFacetAngle } from './derive.mjs';
import { solveDepth, depthRangeFor } from './depth.mjs';

const SHEAR = { x: 0.12, y: -0.2 };   // 「고정」: a point at depth z is drawn (0.12 z, -0.2 z) px from its z = 0 place (deeper = up and left)
// PhET view constants (plinko-probability 1.1.35, PlinkoProbabilityConstants / PegsNode / BallsNode / Hopper)
const BALL_SIZE_FRACTION = 0.193;     // ball radius / horizontal peg spacing
const PEG_RADIUS_FRACTION = 1 / 6;    // PegsNode: pegRadius 50 at one row (spacing 300 px of the 600 px board) -> spacing / 6
const MIN_ROWS = 1;                   // ROWS_RANGE.min
const PHASE_COLLECTED = 3;            // BallPhase.COLLECTED
const HOPPER = { topWidth: 70, bottomWidth: 45, thickness: 28, rim: 3, extra: 12 };
const BOARD_DEPTH = 18;               // thickness of the wooden board (px)
const MAX_BALLS = 600;                // instanced marbles (Intro has at most 100; the Lab keeps only the balls in flight)
const LIGHT_SLOPE = { x: 0.32, y: 0.55 }; // painted shadows: layout px moved (right, down) per px of height above the board (key light direction)

const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );
const rgba = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Small deterministic generator (the kit and scenes never use Math.random). */
function lcg( seed ) { let s = seed >>> 0; return () => ( ( s = ( s * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 ); }

/** A PhET colour (scenery Color, CSS string or gradient stop) as a three.js Color, or null. */
function colorOf( c ) {
  if ( !c ) { return null; }
  try {
    if ( typeof c === 'string' ) { return new Color( c ); }
    if ( typeof c.toCSS === 'function' ) { return new Color().setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ); }
  }
  catch ( e ) { return null; }
  return null;
}
/** Colour stops of a PhET gradient fill, [ { ratio, color } ], or []. */
const stopsOf = node => {
  const f = node && ( typeof node.getFill === 'function' ? node.getFill() : node.fill );
  return f && Array.isArray( f.stops ) ? f.stops.map( s => ( { ratio: s.ratio, color: colorOf( s.color ) } ) ).filter( s => s.color ) : [];
};

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      plastic: C( T.scene.material.plastic.color ), insulator: C( T.physics.insulator ), positive: C( T.physics.positive ),
      text: C( T.text ), surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const intro = kit.screenIndex === 0;

    // ---- colours PhET itself shows: the ball icon of the play panel (red marble), the hopper rim, the board's wood ----------
    const iconStops = stopsOf( kit.node( 'ballIcon' ) );
    const ballColor = ( iconStops.find( s => s.ratio > 0.2 && s.ratio < 0.8 ) || {} ).color || col.positive.clone();
    const hopperNode = kit.node( 'hopper' );
    const rimColor = ( stopsOf( hopperNode.children[ 1 ] )[ 0 ] || {} ).color || col.positive.clone();
    const woodStops = stopsOf( kit.node( 'boardFace' ) );
    const wood = woodStops.length ? woodStops : [ { ratio: 0, color: col.insulator.clone() }, { ratio: 1, color: col.insulator.clone() } ];

    // ---- environment and lights (restored on dispose) ------------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const saved = { env: scene3.environment, ei: scene3.environmentIntensity };
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.42;
    // no shadow mapping: under software GL a shadow pass over the pins and balls cost seconds a frame (measured with 12 builders
    // on the machine). Pin shadows are painted into the board's wood texture, balls get soft contact blobs on the board, the
    // board a soft drop shadow behind it, all along the key light's direction (LIGHT_SLOPE)
    const rig = [];
    for ( const [ l, f ] of [ [ kit.lights.ambient, 0.35 ], [ kit.lights.fill, 0.45 ], [ kit.lights.key, 0.9 ] ] ) {
      if ( !l ) { continue; }
      rig.push( [ l, l.intensity, l.position.clone(), l.castShadow ] );
      l.intensity *= f;
    }
    if ( kit.lights.key ) {
      const key = kit.lights.key;
      key.position.set( -0.32, 0.55, 1 ).multiplyScalar( 1200 ); // upper left, in front: pin and ball shadows fall down-right on the board, as PhET draws them
      key.castShadow = false;
    }

    // ---- materials --------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const std = ( color, o ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const woodBase = document.createElement( 'canvas' ); woodBase.width = 1024; woodBase.height = 512;
    ( ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, w, 0 ); // PhET's own board gradient, left to right
      for ( const s of wood ) { gr.addColorStop( MathUtils.clamp( s.ratio, 0, 1 ), `#${s.color.getHexString()}` ); }
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      const rnd = lcg( 7 ), dark = wood[ Math.floor( wood.length / 2 ) ].color.clone().lerp( col.text, 0.35 );
      for ( let i = 0; i < 150; i++ ) { // long grain lines across the board, gently wavy
        const y0 = rnd() * h, a = 1.5 + rnd() * 5, f = 0.004 + rnd() * 0.01, ph = rnd() * 6.3;
        g.strokeStyle = rgba( dark, 0.04 + rnd() * 0.09 ); g.lineWidth = 0.6 + rnd() * 2.2;
        g.beginPath();
        for ( let x = 0; x <= w; x += 16 ) { const y = y0 + a * Math.sin( x * f + ph ) + 3 * Math.sin( x * f * 3.1 + ph * 2 ); if ( x === 0 ) { g.moveTo( x, y ); } else { g.lineTo( x, y ); } }
        g.stroke();
      }
    } )( woodBase.getContext( '2d' ), 1024, 512 );
    const woodTex = canvasTexture( 1024, 512, g => g.drawImage( woodBase, 0, 0 ) );
    const mat = {
      wood: std( col.surface, { map: woodTex, roughness: 0.5, metalness: 0, envMapIntensity: 0.7 } ),
      woodEdge: phys( wood[ Math.floor( wood.length / 2 ) ].color.clone().lerp( col.text, 0.22 ), { roughness: 0.6, clearcoat: 0.3, clearcoatRoughness: 0.4 } ),
      steel: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.15 } ),
      marble: phys( ballColor, { roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 } ),
      hopper: phys( col.rubber.clone().multiplyScalar( 0.55 ), { metalness: 0.55, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2, side: DoubleSide } ),
      rim: phys( rimColor, { metalness: 0.2, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 } ),
      glass: std( col.glass, { roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 1.6, side: DoubleSide, depthWrite: false } ),
      glassRim: std( col.glass.clone().lerp( col.surface, 0.5 ), { roughness: 0.06, transparent: true, opacity: 0.55, envMapIntensity: 1.4, depthWrite: false } )
    };
    const shadowed = m => { m.castShadow = false; m.receiveShadow = false; return m; }; // see the lights: painted shadows instead

    // ---- stages: followed frame (the screen view: layout px), y up, oblique shear in 「고정」 -----------------------------------
    const root = new Group();
    kit.follow( root, 'view' );
    const S = new Group(); S.matrixAutoUpdate = false; root.add( S );
    let shear = -1;
    const applyShear = k => { if ( k === shear ) { return; } shear = k; S.matrix.set( 1, 0, SHEAR.x * k, 0,  0, -1, -SHEAR.y * k, 0,  0, 0, 1, 0,  0, 0, 0, 1 ); S.matrixWorldNeedsUpdate = true; };
    applyShear( 1 );

    // ---- the board rectangle and PhET's model-view transform (the same one PegsNode and BallsNode draw with) ---------------
    const pb = kit.node( 'pegs' ).bounds; // canvasBounds of PegsNode = the triangle's bounding rectangle, view coordinates
    const BX = pb.minX, BY = pb.minY, BW = pb.width, BH = pb.height, BCX = pb.centerX;
    const toLay = m => ( { x: BX + ( m.x + 0.5 ) * BW, y: BY - m.y * BH } ); // model (-1/2..1/2, -1..0) -> layout px, y inverted
    const viewScale = () => { const g = kit.node( 'view' ).getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };

    // ---- studio backdrop: gradient sphere ---------------------------------------------------------------------------------------
    const sky = new Mesh( own( new SphereGeometry( 3400, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false, depthTest: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 3400 * 2.2, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -20; sky.frustumCulled = false; sky.userData.noPick = true; sky.matrixAutoUpdate = false; kit.add( sky );

    // ---- board: wooden triangular slab -----------------------------------------------------------------------------------
    const board = new Group(); board.name = 'board'; S.add( board );   // stays at z = 0 (its V13 anchor); the slab moves in depth with the pin length
    const slabHolder = new Group(); board.add( slabHolder );
    {
      const sh = new Shape();
      sh.moveTo( BCX, -BY ); sh.lineTo( BCX + BW / 2, -( BY + BH ) ); sh.lineTo( BCX - BW / 2, -( BY + BH ) ); sh.closePath();
      const geo = own( new ExtrudeGeometry( sh, { depth: BOARD_DEPTH - 3, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1.5, bevelSegments: 3, curveSegments: 1 } ) );
      geo.translate( 0, 0, -( BOARD_DEPTH - 1.5 ) ); // front face (with its bevel) ends at z = 0 of the board group
      // UVs of the front and back caps: layout x, y across the board rectangle (the texture is the 2D board's gradient)
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for ( let i = 0; i < pos.count; i++ ) { uv.setXY( i, ( pos.getX( i ) - BX ) / BW, ( pos.getY( i ) + BY + BH ) / BH ); }
      uv.needsUpdate = true;
      geo.clearGroups(); // one material: the edge takes the same wood
      const slab = shadowed( new Mesh( geo, mat.wood ) ); slabHolder.add( slab );
      // soft drop shadow of the board on the wall just behind it, offset along the light (down and right)
      const M = 48, dz = 22, off = { x: LIGHT_SLOPE.x * dz, y: LIGHT_SLOPE.y * dz };
      const dropTex = canvasTexture( 512, 320, ( g, w, h ) => {
        const sx = w / ( BW + 2 * M ), sy = h / ( BH + 2 * M );
        g.filter = `blur(${Math.round( 12 * sx )}px)`; g.fillStyle = rgba( col.text, 0.3 );
        g.beginPath(); g.moveTo( ( BW / 2 + M ) * sx, M * sy ); g.lineTo( ( BW + M ) * sx, ( BH + M ) * sy ); g.lineTo( M * sx, ( BH + M ) * sy ); g.closePath(); g.fill();
      } );
      const drop = new Mesh( own( new PlaneGeometry( BW + 2 * M, BH + 2 * M ) ), own( new MeshBasicMaterial( { map: dropTex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
      drop.position.copy( L( BCX + off.x, BY + BH / 2 + off.y, -BOARD_DEPTH - 1.5 ) ); drop.renderOrder = -6; drop.userData.noPick = true; slabHolder.add( drop );
    }

    // ---- pins: steel, positions from galtonBoard.pegs, faceted on the Lab screen (PhET turns a flat face with p) -------------
    const pinGeo = facet => {
      const sh = new Shape();
      if ( facet ) { sh.absarc( 0, 0, 1, Math.PI / 4, -5 * Math.PI / 4, true ); sh.closePath(); } // y up: chord on top between 45 and 135 degrees
      else { sh.absarc( 0, 0, 1, 0, Math.PI * 2, false ); }
      const g = new ExtrudeGeometry( sh, { depth: 1, bevelEnabled: false, curveSegments: 14 } );
      return own( g );
    };
    const pinCapGeo = facet => { // a rounded steel tip: same outline, thin, bevelled
      const sh = new Shape();
      if ( facet ) { sh.absarc( 0, 0, 0.86, Math.PI / 4, -5 * Math.PI / 4, true ); sh.closePath(); } else { sh.absarc( 0, 0, 0.86, 0, Math.PI * 2, false ); }
      return own( new ExtrudeGeometry( sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.14, bevelSegments: 2, curveSegments: 14 } ) );
    };
    const facet = !intro; // IntroScreenView: rotatePegs false
    const pegs = new Group(); pegs.name = 'pegs'; S.add( pegs );
    const MAX_PINS = 400;
    const pinShank = kit.instances( pinGeo( facet ), mat.steel, MAX_PINS ); shadowed( pinShank ); pegs.add( pinShank );
    const pinTip = kit.instances( pinCapGeo( facet ), mat.steel, MAX_PINS ); shadowed( pinTip ); pegs.add( pinTip );
    const m4 = new Matrix4(), q4 = new Quaternion(), e4 = new Euler(), p4 = new Vector3(), s4 = new Vector3();

    // ---- hopper: painted steel funnel with the red rim, hollow (balls start inside its mouth) ----------------------------------
    const hopper = new Group(); hopper.name = 'hopper'; S.add( hopper );
    const hb = hopperNode.bounds; // view coordinates: the funnel's outline, rim included
    const hopperCX = ( hb.minX + hb.maxX ) / 2, hopperTop = hb.minY;
    let hopperParts = [], hopperTopWidth = HOPPER.topWidth;
    // The funnel is a trough: its front view is PhET's trapezoid (top and mouth widths from Hopper.js), and it is deep front to
    // back. The model drops a new ball every 0.10 s (Lab) / 0.15 s (Intro) at the same spot, so two or three balls overlap in
    // the plane around the mouth (measured: up to 1.45 r apart in depth needed); the trough's depth gives them room in depth.
    // Sized from PhET's hopper bounds (QA 2026-11-08: the old trough, as deep at the back as at the front and deepest at its
    // top, rose above PhET's hopper in the oblique view and its back rim was cut at the display's top edge): the front and back
    // walls are upright (the depth does not grow with the width), the trough lies in FRONT of the ball plane (balls in the
    // funnel use depth 0 .. 2 zLim, depth.mjs), so the back wall is only a ball radius deep, and the funnel's height is cut by
    // what the oblique view lifts that back rim: its outline starts at PhET's hopper top, not above it.
    const trough = ( prof, zb, zf ) => { // profile [ half-width, height, depth inset ] swept around a rectangle x = +-r, z = zb..zf
      const ring = ( [ r, h, d ] ) => [ [ -r, h, zb + d ], [ r, h, zb + d ], [ r, h, zf - d ], [ -r, h, zf - d ] ];
      const pos = [];
      for ( let i = 0; i + 1 < prof.length; i++ ) {
        const A = ring( prof[ i ] ), B = ring( prof[ i + 1 ] );
        for ( let k = 0; k < 4; k++ ) { const k1 = ( k + 1 ) % 4; pos.push( ...A[ k ], ...A[ k1 ], ...B[ k1 ], ...A[ k ], ...B[ k1 ], ...B[ k ] ); }
      }
      const g = new BufferGeometry(); g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); g.computeVertexNormals();
      return g;
    };
    let hopperZone = null;
    function buildHopper( rows ) {
      for ( const o of hopperParts ) { hopper.remove( o ); o.geometry.dispose(); }
      hopperParts = [];
      const bw = HOPPER.bottomWidth * 11 / ( 5 + Math.min( 6, rows ) ); // Hopper.js
      // PhET draws the ball bigger than the funnel's mouth for one or two rows (ball radius 43 px, mouth 41 px at one row): the 3D
      // mouth opens to the ball radius + 3 px there so the marble leaves the funnel without cutting its wall; the top width
      // (what V13 compares) stays PhET's
      const ballR = BW / ( rows + 1 ) * BALL_SIZE_FRACTION * ( rows <= 3 ? ( rows + 2 ) / ( rows + 3 ) : 1 ); // drawn radius (BallsNode small-row shrink)
      const rb = Math.max( bw / 2, ballR + 3 + 1.6 ), rt = bw / 2 + HOPPER.extra, wallT = 1.6;
      hopperTopWidth = 2 * rt;
      const zLim = 1.6 * ballR + 2;                                   // the old half range: the trough keeps its full width 2 zLim
      const zb = -( ballR + 0.5 + wallT ), zf = 2 * zLim + ballR + 0.5 + wallT; // outer back / front faces
      // 「고정」 draws the front face 0.2 zf px lower and the back rim 0.2 |zb| px higher than their z = 0 place (SHEAR). r3 (QA
      // 2026-11-08): the mouth was placed at z = 0, so the front rim drew ~9 px below PhET's mouth and touched the board's apex.
      // Now the front mouth edge is drawn at PhET's own hopper bottom (hb.maxY) and the back rim at PhET's top; when the trough is
      // too deep for both (1-5 rows: the marble and so the trough are big) the body keeps half its height and the back rim may rise
      // above PhET's top, but never above the layout's top edge (the old 「back rim cut at the display's top」 finding).
      const drop = -SHEAR.y * zf, lift = -SHEAR.y * -zb, lip = 0.8, minTop = HOPPER.thickness * 0.5;
      const yb = Math.max( hb.maxY - HOPPER.rim - drop, minTop + lip + lift ); // funnel bottom at z = 0 (layout y), the rim hangs below it
      const top = Math.max( minTop, yb - hopperTop - lip - lift );
      const prof = [ [ rb - wallT, 0, wallT ], [ rb, 0, 0 ], [ rt, top, 0 ], [ rt - wallT * 0.6, top + lip, wallT * 0.4 ], [ rt - wallT, top, wallT ], [ rb - wallT, 0.01, wallT ] ];
      const body = shadowed( new Mesh( trough( prof, zb, zf ), mat.hopper ) ); body.position.copy( L( hopperCX, yb ) ); hopper.add( body );
      const ringProf = [ [ rb - wallT, 0, wallT ], [ rb, 0, 0 ], [ rb, -HOPPER.rim, 0 ], [ rb - wallT, -HOPPER.rim, wallT ], [ rb - wallT, 0, wallT ] ];
      const ring = shadowed( new Mesh( trough( ringProf, zb, zf ), mat.rim ) ); ring.position.copy( L( hopperCX, yb ) ); hopper.add( ring );
      hopperParts = [ body, ring ];
      hopperZone = { mouthY: yb + HOPPER.rim, zLo: 0, zHi: 2 * zLim, cx: hopperCX, rIn: rb - wallT, rTopIn: rt - wallT, top: hopperTop, yb };
    }

    // ---- Intro: glass tubes on a wooden rack, sizes from cylinderInfo -----------------------------------------------------
    const tubes = new Group(); tubes.name = 'tubes'; S.add( tubes );
    let tubeInfo = null;
    if ( intro ) {
      const rows = kit.read( 'rows' ), nb = rows + 1, sep = 1 / nb;
      const w = kit.read( 'cylWidth' ), hgt = kit.read( 'cylHeight' ), eh = kit.read( 'cylEllipse' ), vo = kit.read( 'cylOffset' ), top = kit.read( 'cylTop' );
      const rIn = w * BW / 2 + 0.05, wallT = 0.9;
      const rimY = toLay( { x: 0, y: top } ).y + vo * BH + eh * BH / 2;         // CylindersFrontNode: top ellipse centre line
      const r = sep * BALL_SIZE_FRACTION;                                          // IntroBall: lowest ball centre
      const yMin = top - vo - eh - hgt;
      const floorY = toLay( { x: 0, y: yMin - r + sep * 0.7 } ).y + r * BW;      // = bottom of the lowest ball
      const centres = [];
      for ( let i = 0; i < nb; i++ ) { centres.push( toLay( { x: ( i + 0.5 ) / nb - 0.5, y: 0 } ).x ); }
      const H = floorY - rimY;
      const tubeGeo = own( new LatheGeometry( [ [ 0, -2 ], [ rIn + wallT, -2 ], [ rIn + wallT, H - 0.6 ], [ rIn + wallT * 0.5, H ], [ rIn, H - 0.6 ], [ rIn, 0 ], [ 0, 0 ] ].map( ( [ rr, h ] ) => new Vector2( rr, h ) ), 48 ) );
      const lipGeo = own( new LatheGeometry( [ [ rIn, H - 1.6 ], [ rIn + wallT, H - 1.6 ], [ rIn + wallT, H ], [ rIn, H ], [ rIn, H - 1.6 ] ].map( ( [ rr, h ] ) => new Vector2( rr, h ) ), 48 ) );
      // one merged mesh for all tube walls and one for all lips (two draw calls instead of 26)
      const walls = own( mergeGeometries( centres.map( cx => tubeGeo.clone().translate( cx, -floorY, 0 ) ) ) );
      const lips = own( mergeGeometries( centres.map( cx => lipGeo.clone().translate( cx, -floorY, 0 ) ) ) );
      const t = new Mesh( walls, mat.glass ); t.renderOrder = 4; t.userData.noPick = true; tubes.add( t );
      const lip = new Mesh( lips, mat.glassRim ); lip.renderOrder = 5; lip.userData.noPick = true; tubes.add( lip );
      // rack: a wooden block under the tubes (front edge rounded), the tubes stand in it
      const span = centres[ nb - 1 ] - centres[ 0 ] + 2 * ( rIn + wallT ) + 16, depth = 2 * ( rIn + wallT ) + 14, rackH = 14;
      const rack = shadowed( new Mesh( own( new RoundedBoxGeometry( span, rackH, depth, 3, 3 ) ), mat.woodEdge ) );
      rack.position.copy( L( ( centres[ 0 ] + centres[ nb - 1 ] ) / 2, floorY + 2 + rackH / 2 ) ); tubes.add( rack );
      tubeInfo = { centres, rIn, rimY, floorY, outer: rIn + wallT, H };
    }
    const tubePoints = () => tubeInfo ? tubeInfo.centres.map( cx => L( cx, ( tubeInfo.rimY + tubeInfo.floorY + 2 ) / 2 ) ) : [];

    // ---- balls: instanced glass marbles at the model positions -------------------------------------------------------------
    const ballGroup = new Group(); ballGroup.name = 'balls'; S.add( ballGroup );
    const marbles = kit.instances( own( new SphereGeometry( 1, 18, 12 ) ), mat.marble, MAX_BALLS ); shadowed( marbles ); ballGroup.add( marbles );
    const blobTex = canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, rgba( col.text, 0.55 ) ); gr.addColorStop( 0.5, rgba( col.text, 0.25 ) ); gr.addColorStop( 1, rgba( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const blobs = kit.instances( own( new PlaneGeometry( 2, 2 ) ), own( new MeshBasicMaterial( { map: blobTex, transparent: true, depthWrite: false, toneMapped: false } ) ), MAX_BALLS );
    blobs.renderOrder = 1; blobs.userData.noPick = true; ballGroup.add( blobs );
    const onBoard = ( x, y, m ) => y > BY + m && y < BY + BH - m && Math.abs( x - BCX ) < ( y - BY ) / BH * BW / 2 - m;
    const depthOf = new Map(); // ball key -> z (persists across frames)

    // ---- geometry that depends on the row count and the probability -------------------------------------------------------
    let rowsNow = null, probNow = null, laneR = 0, tipZ = 0, faceZ = 0;
    let slabOff = { x: 0, y: 0 }; // layout px (right, down) the slab is moved so 「고정」 draws its front face on PhET's board (see layoutRows)
    function layoutRows( rows, p ) {
      const spacing = BW / ( rows + 1 );
      const pinR = spacing * PEG_RADIUS_FRACTION;
      laneR = spacing * BALL_SIZE_FRACTION;                    // the drawn ball radius (largest: no small-row shrink)
      // short pins keep the board's oblique offset small (one row: face at z = -84, drawn 10 px left and 17 px up)
      const gap = MathUtils.clamp( 0.04 * spacing, 0.8, 2.5 );
      const pinLen = MathUtils.clamp( 0.55 * spacing, 9, 24 );
      tipZ = -( laneR + gap ); faceZ = tipZ - pinLen;
      // r3 (QA 2026-11-08: the funnel's mouth touched the board's apex where PhET leaves ~12 px): the face lies |faceZ| behind the
      // ball plane, so 「고정」 drew the whole slab 0.2 |faceZ| px up and 0.12 |faceZ| px left of PhET's board (and its apex into the
      // funnel). The slab is moved back by that much, so its front face is drawn exactly on PhET's board; the pins stay on PhET's pegs
      // (their feet sit on the face 0.12 / 0.2 |faceZ| up-left of the peg, where their painted shadows start).
      slabOff = { x: -SHEAR.x * faceZ, y: SHEAR.y * faceZ };
      slabHolder.position.set( slabOff.x, -slabOff.y, faceZ );
      const all = kit.read( 'pegs' ) || [];
      const angle = facet ? pegFacetAngle( p ) : 0;             // clockwise on screen; y up here, so rotation.z = -angle
      let n = 0;
      pinTopY = Infinity;
      for ( const peg of all ) {
        if ( !peg || !peg.isVisible || !peg.position || n >= MAX_PINS ) { continue; }
        const v = toLay( peg.position );
        pinTopY = Math.min( pinTopY, v.y - pinR );
        e4.set( 0, 0, -angle ); q4.setFromEuler( e4 );
        // shank: from 1 px inside the board face to the tip; tip cap: the last 0.14 r rounded
        p4.set( v.x, -v.y, faceZ - 1 ); s4.set( pinR, pinR, pinLen + 1 - pinR * 0.14 );
        m4.compose( p4, q4, s4 ); pinShank.setMatrixAt( n, m4 );
        p4.set( v.x, -v.y, tipZ - pinR * 0.14 - 0.02 * pinR ); s4.set( pinR, pinR, pinR );
        m4.compose( p4, q4, s4 ); pinTip.setMatrixAt( n, m4 );
        n++;
      }
      pinShank.count = n; pinTip.count = n;
      { // pin shadows painted on the wood: each pin's shadow is a soft capsule from its foot along the light, as long as the pin
        const g = woodTex.image.getContext( '2d' ), kx = woodTex.image.width / BW, ky = woodTex.image.height / BH;
        g.filter = 'none'; g.drawImage( woodBase, 0, 0 );
        g.filter = `blur(${Math.max( 1, pinR * 0.35 * kx ).toFixed( 1 )}px)`;
        g.strokeStyle = rgba( col.text, 0.32 ); g.lineCap = 'round'; g.lineWidth = 2 * pinR * 0.9 * kx;
        g.beginPath();
        for ( const peg of all ) {
          if ( !peg || !peg.isVisible || !peg.position ) { continue; }
          const v = toLay( peg.position ), x0 = ( v.x - slabOff.x - BX ) * kx, y0 = ( v.y - slabOff.y - BY ) * ky; // in the slab's own texture
          g.moveTo( x0 + 0.15 * pinR * kx, y0 + 0.15 * pinR * ky ); g.lineTo( x0 + LIGHT_SLOPE.x * pinLen * kx, y0 + LIGHT_SLOPE.y * pinLen * ky );
        }
        g.stroke(); g.filter = 'none';
        woodTex.needsUpdate = true;
      }
      pinShank.instanceMatrix.needsUpdate = true; pinTip.instanceMatrix.needsUpdate = true;
      pinShank.computeBoundingSphere && ( pinShank.boundingSphere = null );
      buildHopper( rows );
      rangeBoard = depthRangeFor( { hopper: hopperZone, pinTopY } );
      rangeWithTubes = tubeInfo ? depthRangeFor( { tubes: tubeInfo, hopper: hopperZone, pinTopY } ) : null;
      rowsNow = rows; probNow = p;
    }

    // ---- depth of the balls (depth.mjs): nearest free depth, then drift back toward z = 0 through free depth only ----------
    let rangeWithTubes = null, rangeBoard = null, pinTopY = 0;

    // ---- registrations (V13: board, funnel, pins, tubes, balls) ------------------------------------------------------------
    kit.register( 'board', board, { anchor: [ BCX, -( BY + BH / 2 ), 0 ] } );
    kit.register( 'hopper', hopper, { anchor: [ hopperCX, -( hb.minY + hb.maxY ) / 2, 0 ] } );
    kit.register( 'hopperWidth', hopper, { anchor: [ hopperCX, -( hb.minY + hb.maxY ) / 2, 0 ], value: () => hopperTopWidth * viewScale() } );
    kit.register( 'pegs', pegs, { anchor: [ BCX, -( BY + BH / 2 ), 0 ], value: () => ( facet ? pegFacetAngle( probNow ) : 0 ) } );
    if ( intro ) {
      kit.register( 'tubes', tubes, { anchor: [ BCX, -( BY + BH / 2 ), 0 ], points: tubePoints } );
      kit.register( 'tubesOn', tubes, { anchor: [ BCX, -( BY + BH / 2 ), 0 ] } );
    }
    kit.register( 'balls', ballGroup, { anchor: [ BCX, -( BY + BH / 2 ), 0 ] } );

    layoutRows( kit.read( 'rows' ), kit.read( 'probability' ) );
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        applyShear( k.mode === 'fixed' ? 1 : 0 );
        const rows = k.read( 'rows' ), p = k.read( 'probability' );
        if ( rows !== rowsNow || ( facet && p !== probNow ) ) { layoutRows( rows, p ); }
        // Intro: PhET shows the tubes in the 「cylinder」 histogram mode and the counter histogram otherwise (histogramNode.visible)
        const counterMode = !intro || k.node( 'histogram' ).visible;
        tubes.visible = intro && !counterMode;
        ballGroup.visible = k.read( 'hopperMode' ) === 'ball'; // BallsNode.visible = ( hopperMode === 'ball' )
        // balls: BallsNode draws every ball in the cylinder mode, and only the ones not yet collected otherwise
        const recs = ballGroup.visible ? ( k.read( 'balls' ) || [] ) : [];
        const smallRows = rows <= 3; // BallsNode shrinks the ball image for few rows and shifts it down by the shrink
        const fudge = smallRows ? ( ( rows - 1 ) + 3 ) / ( ( rows - 1 ) + 4 ) : 1;
        const img = k.node( 'balls' ).ballImage;
        const imgH = img && img.height ? img.height : 2 * BW / ( MIN_ROWS + 1 ) * BALL_SIZE_FRACTION;
        const yShift = smallRows ? ( 1 - fudge ) * imgH / 2 : 0;
        const list = [];
        const seen = new Set();
        for ( const rec of recs ) {
          if ( !rec || !rec.position ) { continue; }
          if ( counterMode && rec.phase === PHASE_COLLECTED ) { continue; }
          const v = toLay( rec.position );
          const key = `${rec.binIndex}:${rec.binCount}`;
          seen.add( key );
          const r = ( rec.ballRadius || 0 ) * BW * fudge;
          let y = v.y + yShift;
          // a falling ball may overshoot its slot by up to one model step (< 1 px) before PhET snaps it there: in a tube it rests on the floor
          if ( tubes.visible && tubeInfo && y + r > tubeInfo.floorY ) { y = tubeInfo.floorY - r; }
          list.push( { key, x: v.x, y, r, z: depthOf.has( key ) ? depthOf.get( key ) : 0 } );
        }
        solveDepth( list, dt, tubes.visible && rangeWithTubes ? rangeWithTubes : rangeBoard );
        for ( const key of [ ...depthOf.keys() ] ) { if ( !seen.has( key ) ) { depthOf.delete( key ); } }
        const n = Math.min( list.length, MAX_BALLS );
        for ( let i = 0; i < n; i++ ) { const b = list[ i ]; depthOf.set( b.key, b.z ); k.setInstance( marbles, i, b.x, -b.y, b.z, b.r ); }
        marbles.count = n; marbles.instanceMatrix.needsUpdate = true;
        // contact shadows on the board: along the light, softer and wider the higher the ball is above the face
        let nb = 0;
        for ( let i = 0; i < n; i++ ) {
          const b = list[ i ], hgt = b.z - faceZ, sx = b.x + LIGHT_SLOPE.x * hgt, sy = b.y + LIGHT_SLOPE.y * hgt;
          if ( !onBoard( sx - slabOff.x, sy - slabOff.y, b.r * 0.6 ) ) { continue; }
          k.setInstance( blobs, nb++, sx, -sy, faceZ + 0.3, b.r * ( 1.05 + 0.25 * hgt / ( hgt + 6 * b.r ) ) );
        }
        blobs.count = nb; blobs.instanceMatrix.needsUpdate = true;
      },
      dispose() {
        scene3.environment = saved.env; scene3.environmentIntensity = saved.ei;
        for ( const [ l, v, pos, cast ] of rig ) { l.intensity = v; l.position.copy( pos ); l.castShadow = cast; }
        envTarget.dispose();
        for ( const o of hopperParts ) { o.geometry.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
