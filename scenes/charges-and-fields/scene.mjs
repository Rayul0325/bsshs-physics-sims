// charges-and-fields as a real-time 3D scene. World units are layout pixels of the PhET screen; everything with a 2D counterpart
// follows that node (kit.follow, kit.pool) or is computed from model reads (kit.read). Read-only: the scene never writes the model.
// The fixed view is orthographic and square to the plane of the charges (truth.json "projection": "ortho"), so depth never moves
// anything on screen: it only orders things, back to front as PhET paints them:
//   potential colour map < 1 m grid < field-arrow grid < equipotential lines < panel boards (+ the bin's balls) < contact shadows
//   < charges and E-field sensors, each in a lane of its own in PhET's paint order (the drag layer's child order), so two of them
//   never cut into each other and the one PhET draws on top is the one in front.
// Physics: derive.mjs (Coulomb field and potential with the sim's k = 9, the sim's arrow grid and arrow shape); the sensors' arrows
// are the model's own sensor readings (electricFieldProperty).
import {
  Group, Mesh, Color, Shape, Path, ExtrudeGeometry, SphereGeometry, PlaneGeometry, CylinderGeometry, ConeGeometry, BufferGeometry,
  BufferAttribute, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, MeshStandardMaterial, MeshBasicMaterial, MeshLambertMaterial, DataTexture, RGBAFormat, LinearFilter, CanvasTexture, SRGBColorSpace,
  PMREMGenerator, DynamicDrawUsage, DoubleSide, RingGeometry
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fieldAt, potentialAt, MVT, CHARGE_RADIUS, SENSOR_RADIUS, FIELD_GRID, FIELD_GRID_POINTS, FIELD_ARROW, SENSOR_ARROW, POTENTIAL_MAP, GRID_LINES } from './derive.mjs';
import { makeSensorPaint, findCircle, paintCss } from './sensor-paint.mjs';
import { makePaintMatcher, gradientMeanSrgb, cssSrgb, discMask } from './paint-match.mjs';

// depth (layout px toward the viewer). Orthographic: none of this moves anything on screen.
const Z = {
  potential: -80, grid: -74, arrows: -66, lines: -58,
  boardBack: -48, boardFront: -34,  // panel boards: their front face is behind every charge lane
  blob: -2,                         // contact shadows of charges and sensors (on top of boards, arrows and lines)
  lane0: 16, laneStep: 28           // charge / sensor lanes: centre of the k-th child of the drag layer (charge diameter 24 + gap)
};
const SENSOR_BALL = SENSOR_RADIUS + 0.5;   // PhET circle radius 7 plus half its 1 px stroke: the pick shape includes the stroke
const ARROW_MAX = 6000;                     // the sensor arrow is 15 px per V/m; beyond this it leaves any screen anyway

/** Model (m, y up) -> layout px (y down), the sim's own view mapping. */
const toLayout = ( x, y ) => ( { x: MVT.x0 + MVT.scale * x, y: MVT.y0 - MVT.scale * y } );

const unwrap = v => ( v && typeof v === 'object' && typeof v.link === 'function' && 'value' in v ? v.value : v ); // axon Property -> value
const css = v => { const u = unwrap( v ); return u && typeof u.toCSS === 'function' ? u.toCSS() : typeof u === 'string' ? u : null; };

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace;
  return t;
}
const rgba = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

/** Rounded rectangle outline (y up) as a three Shape. */
function roundedRect( x, y, w, h, r ) {
  const s = new Shape();
  r = Math.max( 0, Math.min( r, w / 2, h / 2 ) );
  s.moveTo( x + r, y );
  s.lineTo( x + w - r, y ); s.absarc( x + w - r, y + r, r, -Math.PI / 2, 0, false );
  s.lineTo( x + w, y + h - r ); s.absarc( x + w - r, y + h - r, r, 0, Math.PI / 2, false );
  s.lineTo( x + r, y + h ); s.absarc( x + r, y + h - r, r, Math.PI / 2, Math.PI, false );
  s.lineTo( x, y + r ); s.absarc( x + r, y + r, r, Math.PI, Math.PI * 1.5, false );
  return s;
}

/** A painted sign (plus or minus) lying ON a sphere of radius r: flat bars subdivided and pushed onto the surface (no gap, no float). */
function signGeometry( plus, r ) {
  const len = 2 * 0.6 * r, wid = 0.3 * r; // PhET: arms of 0.6 r, stroke 0.3 r
  const bar = rot => {
    const g = new PlaneGeometry( len, wid, 24, 4 );
    if ( rot ) { g.rotateZ( Math.PI / 2 ); }
    const p = g.attributes.position;
    for ( let i = 0; i < p.count; i++ ) { const x = p.getX( i ), y = p.getY( i ); p.setZ( i, Math.sqrt( Math.max( 0, ( r + 0.15 ) ** 2 - x * x - y * y ) ) ); }
    g.computeVertexNormals();
    return g;
  };
  return plus ? mergeGeometries( [ bar( false ), bar( true ) ] ) : bar( false );
}

/** The grid arrow of the sim (ElectricFieldArrowShape) as a thin extruded plate, pivot at the origin, pointing along +x. */
function fieldArrowGeometry() {
  const A = FIELD_ARROW, tail = -A.tailRatio * A.length, tip = ( 1 - A.tailRatio ) * A.length, neck = tip - A.headHeight;
  const s = new Shape();
  s.moveTo( tail, -A.tailWidth / 2 ); s.lineTo( neck, -A.tailWidth / 2 ); s.lineTo( neck, -A.headWidth / 2 ); s.lineTo( tip, 0 );
  s.lineTo( neck, A.headWidth / 2 ); s.lineTo( neck, A.tailWidth / 2 ); s.lineTo( tail, A.tailWidth / 2 ); s.closePath();
  const hole = new Path(); hole.absarc( 0, 0, A.pivotRadius, 0, Math.PI * 2, true ); s.holes.push( hole );
  const g = new ExtrudeGeometry( s, { depth: 1.6, bevelEnabled: false, curveSegments: 8 } ); // ~60 triangles: 480 instances stay cheap under software GL
  g.translate( 0, 0, -0.8 );
  return g;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), sensor: C( T.physics.light ), arrow: C( T.physics.positive ),
      line: C( T.physics.forceA ), paint: C( T.surface ), text: C( T.text ), textOnDark: C( T.textOnDark ), rubber: C( T.scene.material.rubber.color )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const view = kit.node( 'view' );
    const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    // drawn as part of the screen view: every node up to the view is visible, and the chain really reaches the view (a node the sim
    // took out of its parent, as the bin does with a hidden item, is not drawn)
    const shownInView = n => { for ( let a = n; a; a = a.parents[ 0 ] ) { if ( a === view ) { return true; } if ( !a.visible ) { return false; } } return false; };

    // ---- environment for the glossy paint, chrome and the boards (restored on dispose) --------------------------------------
    const renderer = kit.renderer, scene = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const savedEnv = { env: scene.environment, intensity: scene.environmentIntensity };
    scene.environment = envTarget.texture; scene.environmentIntensity = 0.55;
    const L = kit.lights, savedLights = [ [ L.ambient, L.ambient.intensity ], [ L.key, L.key.intensity ], [ L.fill, L.fill.intensity ] ];
    L.ambient.intensity *= 0.45; L.key.intensity *= 0.8; L.fill.intensity *= 0.5;

    // ---- materials ---------------------------------------------------------------------------------------------------------
    // MeshStandardMaterial for the solids (no MeshPhysicalMaterial): the clearcoat program takes tens of seconds to compile under
    // software GL on a loaded machine (measured), and the env map gives the lacquer its reflections anyway. The paints that stand for a
    // PhET colour (charges, sensor, board faces) are solved against the scene's lights by paint-match.mjs (they skip tone mapping)
    const phys = ( color, o ) => { const { clearcoat, clearcoatRoughness, ...rest } = o; return own( new MeshStandardMaterial( { color, ...rest } ) ); };
    const mat = {
      positive: phys( col.positive, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 } ),
      negative: phys( col.negative, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 } ),
      sign: phys( col.paint, { roughness: 0.3, clearcoat: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } ),
      // the sensor's paint is PhET's own circle fill (electricFieldSensorCircleFill, read each frame in update); col.sensor is only the
      // colour until the first read. paint-match.mjs makes it metallic when white highlights would add the blue PhET's yellow has not
      sensor: phys( col.sensor, { metalness: 0, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.6 } ), // a satin paint: the 15 px ball's highlight is not a pinpoint that sampling makes or misses
      // the sensor's arrow lies face-on in 「고정」 (the only view) like the grid arrows: a matt plate whose paint paint-match.mjs solves to
      // PhET's own arrow colour (electricFieldSensorArrow, read in update); col.arrow only until the first read
      arrow: own( new MeshLambertMaterial( { color: col.arrow.clone() } ) ),
      // the board's face is seen square on in 「고정」 (the only view): a Lambert paint, so its colour is the panel fill exactly (a glossy
      // face would add the same sheen everywhere and turn PhET's 10,10,10 panel grey; paint-match.mjs solves the paint)
      boardFace: own( new MeshLambertMaterial( { color: new Color() } ) ),
      boardRim: phys( new Color(), { metalness: 0.6, roughness: 0.35, envMapIntensity: 0.8 } )
    };
    // contact shadow (a soft disc under each charge and sensor; noPick, transparent: never a solid for the hitbox)
    const blobTexture = own( canvasTexture( 64, 64, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, rgba( col.rubber, 0.5 ) ); gr.addColorStop( 0.6, rgba( col.rubber, 0.18 ) ); gr.addColorStop( 1, rgba( col.rubber, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const blobMat = own( new MeshBasicMaterial( { map: blobTexture, transparent: true, depthWrite: false, toneMapped: false } ) );
    const blobGeo = own( new PlaneGeometry( 1, 1 ) );
    const blob = ( r, parent ) => { const m = new Mesh( blobGeo, blobMat ); m.scale.set( r * 2.5, r * 2.5, 1 ); m.position.set( r * 0.22, -r * 0.38, Z.blob ); m.userData.noPick = true; m.renderOrder = 1; parent.add( m ); return m; };

    const geo = {
      charge: own( new SphereGeometry( CHARGE_RADIUS, 64, 40 ) ),
      plus: own( signGeometry( true, CHARGE_RADIUS ) ),
      minus: own( signGeometry( false, CHARGE_RADIUS ) ),
      sensor: own( new SphereGeometry( SENSOR_BALL, 40, 28 ) ),
    };
    // the sensor's arrow is PhET's ArrowNode, filled AND stroked in electricFieldSensorArrow (stroke lineWidth: the node's own, 1 by
    // default), so what one sees is the arrow shape grown by half the stroke all round: tail 5 + 1 and head 10 + 1 wide, the tail edge
    // half a stroke back and the head's miter tip (half stroke / sin of the half apex angle) beyond the tip. Plates of that outline,
    // per stroke width (unit length along +x from 0; the update scales them to the reading)
    const sensorArrowGeo = new Map();
    const arrowGeoFor = lw => {
      let g = sensorArrowGeo.get( lw );
      if ( g ) { return g; }
      const A = SENSOR_ARROW, depth = 1.6, hw = ( A.headWidth + lw ) / 2;
      const tri = new Shape(); tri.moveTo( 0, -hw ); tri.lineTo( 1, 0 ); tri.lineTo( 0, hw ); tri.closePath();
      const tw = ( A.tailWidth + lw ) / 2, bar = new Shape(); bar.moveTo( 0, -tw ); bar.lineTo( 1, -tw ); bar.lineTo( 1, tw ); bar.lineTo( 0, tw ); bar.closePath();
      g = {
        shaft: own( new ExtrudeGeometry( bar, { depth, bevelEnabled: false } ).translate( 0, 0, -depth / 2 ) ),
        head: own( new ExtrudeGeometry( tri, { depth, bevelEnabled: false } ).translate( 0, 0, -depth / 2 ) ),
        back: lw / 2, tip: ( lw / 2 ) / Math.sin( Math.atan2( A.headWidth / 2, A.headHeight ) )
      };
      sensorArrowGeo.set( lw, g );
      return g;
    };
    /** The stroke width PhET draws a sensor's arrow with (its ArrowNode: the child the sensor node moved to the back), 1 when unknown. */
    const arrowStroke = node => {
      const a = node && node.children && node.children[ 0 ];
      const v = a && ( typeof a.getLineWidth === 'function' ? a.getLineWidth() : a.lineWidth );
      return a && a.stroke && Number.isFinite( v ) && v >= 0 ? v : 1;
    };

    /** A ball: sphere and (for charges) its painted sign, built y up around the origin. */
    const chargeBall = charge => {
      const g = new Group();
      g.add( new Mesh( geo.charge, charge > 0 ? mat.positive : mat.negative ) );
      g.add( new Mesh( charge > 0 ? geo.plus : geo.minus, mat.sign ) );
      return g;
    };
    // the sensor's outline: PhET strokes its circle (radius SENSOR_RADIUS) with electricFieldSensorCircleStroke (grey by default, black
    // in the projector profile; read from the circle in update via sensor-paint.mjs), lineWidth 1 unless the node says otherwise. Seen
    // face-on in 「고정」 (the only view) the stroke is the annulus SENSOR_RADIUS ± lw/2, whose outer edge is the ball's silhouette
    // (SENSOR_BALL): a flat ring in that exact colour (unlit) just in front of the ball where the ball's surface is under it
    const ringMat = own( new MeshBasicMaterial( { color: new Color(), toneMapped: false } ) );
    const ringGeo = new Map(), rings = new Set();
    let ringLw = 1, ringOn = false;
    const ringGeoFor = lw => { let g = ringGeo.get( lw ); if ( !g ) { g = own( new RingGeometry( Math.max( 0, SENSOR_RADIUS - lw / 2 ), SENSOR_RADIUS + lw / 2, 48, 1 ) ); ringGeo.set( lw, g ); } return g; };
    const ringZ = lw => Math.sqrt( Math.max( 0, SENSOR_BALL * SENSOR_BALL - Math.max( 0, SENSOR_RADIUS - lw / 2 ) ** 2 ) ) + 0.05; // in front of the ball at the ring's inner edge
    const sensorBall = () => {
      const g = new Group(); g.add( new Mesh( geo.sensor, mat.sensor ) );
      const ring = new Mesh( ringGeoFor( ringLw ), ringMat ); ring.position.z = ringZ( ringLw ); ring.visible = ringOn; g.add( ring ); rings.add( ring );
      return g;
    };

    // ---- PhET's paints on the lit 3D parts (paint-match.mjs): the rendered mean colour of a ball or a board face is solved to equal
    // the mean of PhET's own paint for it (charges: the bin icons' RadialGradient; sensor: its circle fill; boards: the panel fill) ----
    const painter = makePaintMatcher( kit );
    const calibPlane = own( new PlaneGeometry( 10, 10 ) );
    const rgb255 = c => { const t = new Color(), cs = paintCss( c ); if ( !cs ) { return null; } try { t.setStyle( cs ); } catch { return null; } const o = {}; t.getRGB( o, SRGBColorSpace ); return [ o.r * 255, o.g * 255, o.b * 255 ]; };
    /** mean screen colour (sRGB 0..1) of the charge PhET draws under `node` (a Circle filled with a concentric RadialGradient), or null */
    const chargePaint = node => {
      const c = findCircle( node ), f = c && c.fill;
      if ( !f || !Array.isArray( f.stops ) || !f.stops.length ) { const flat = c && paintCss( f ); return flat ? cssSrgb( flat ) : null; }
      const stops = f.stops.map( s => ( { ratio: s.ratio, rgb: rgb255( s.color ) } ) );
      if ( stops.some( s => !s.rgb ) ) { return null; }
      return gradientMeanSrgb( stops, f.startRadius, f.endRadius, c.radius );
    };
    for ( const [ m, nodeId ] of [ [ mat.positive, 'binPositiveIcon' ], [ mat.negative, 'binNegativeIcon' ] ] ) {
      const t = chargePaint( kit.node( nodeId ) );
      if ( t ) { painter.match( m, geo.charge, t, { disc: true } ); }
    }

    // ---- layout frame: the screen view's coordinates, flipped to y up (layout px, model y up) ---------------------------------
    const layRoot = kit.follow( new Group(), 'view' );
    const lay = new Group(); lay.scale.y = -1; layRoot.add( lay ); // node-local y down -> y up (keeps the triangle winding right)

    // ---- potential colour map (hidden PhET WebGL node redrawn): a texture of derive's potentialAt (V = k sum q / r) sampled every
    // CELL layout px over the model's enlarged bounds, coloured linearly from the zero colour to full saturation at +-40 V like the
    // sim's interpolateRGBA. Recomputed only when the charges, the background or the quality level change.
    const gb = { x0: toLayout( FIELD_GRID.minX, 0 ).x, x1: toLayout( FIELD_GRID.maxX, 0 ).x, y0: toLayout( 0, FIELD_GRID.maxY ).y, y1: toLayout( 0, FIELD_GRID.minY ).y };
    let potTex = null, potCell = 0;
    const potMat = own( new MeshBasicMaterial( { toneMapped: false, map: own( Object.assign( new DataTexture( new Uint8Array( 4 ), 1, 1, RGBAFormat ), { colorSpace: SRGBColorSpace } ) ) } ) ); // a map from the start: the program is compiled once, with the scene
    const potPlane = new Mesh( own( new PlaneGeometry( gb.x1 - gb.x0, gb.y1 - gb.y0 ) ), potMat );
    potPlane.position.set( ( gb.x0 + gb.x1 ) / 2, -( gb.y0 + gb.y1 ) / 2, Z.potential );
    potPlane.userData.noPick = true;
    lay.add( potPlane );
    const bytes = c => { const s = c.clone().convertLinearToSRGB(); return [ s.r * 255, s.g * 255, s.b * 255 ]; };
    // PhET's own map colours (ChargesAndFieldsColors electricPotentialGridZero / ...SaturationPositive / ...SaturationNegative, the
    // colours ElectricPotentialCanvasNode and the WebGL node mix: extreme * t + zero * (1 - t) in sRGB bytes, t = min( |V| / 40, 1 )),
    // read from the profile in force (default: black / 210,0,0 / blue; projector: white zero). null when the sim does not expose them
    // (then the tokens, as before). potentialKey() is part of the repaint key, so a profile change repaints the map.
    const potentialCss = () => {
      const c = window.phet && window.phet.chargesAndFields && window.phet.chargesAndFields.ChargesAndFieldsColors;
      if ( !c ) { return null; }
      const z = paintCss( c.electricPotentialGridZero ), p = paintCss( c.electricPotentialGridSaturationPositive ), n = paintCss( c.electricPotentialGridSaturationNegative );
      return z && p && n ? [ z, p, n ] : null;
    };
    const potentialKey = () => { const c = potentialCss(); return c ? c.join( '/' ) : 'tokens'; };
    const potentialColours = () => {
      const c = potentialCss();
      if ( !c ) { return null; }
      try { const [ z, p, n ] = c.map( v => cssSrgb( v ).map( k => k * 255 ) ); return { zero: z, positive: p, negative: n }; }
      catch { return null; }
    };
    const paintPotential = ( charges, zero ) => {
      const cell = kit.quality.detail >= 0.75 ? 4 : kit.quality.detail >= 0.35 ? 6 : 8;
      const nx = Math.ceil( ( gb.x1 - gb.x0 ) / cell ), ny = Math.ceil( ( gb.y1 - gb.y0 ) / cell );
      if ( !potTex || cell !== potCell ) {
        if ( potTex ) { potTex.dispose(); }
        potTex = new DataTexture( new Uint8Array( nx * ny * 4 ), nx, ny, RGBAFormat );
        potTex.colorSpace = SRGBColorSpace; potTex.magFilter = LinearFilter; potTex.minFilter = LinearFilter; potTex.flipY = false;
        potMat.map = potTex; potMat.needsUpdate = true; potCell = cell;
      }
      const act = ( charges || [] ).filter( c => c && c.isActiveProperty === true && c.positionProperty );
      const pc = potentialColours();
      const z = pc ? pc.zero : bytes( zero ), P = pc ? pc.positive : bytes( col.positive ), N = pc ? pc.negative : bytes( col.negative ), data = potTex.image.data;
      for ( let j = 0; j < ny; j++ ) {
        // texture row 0 is the bottom of the plane (v = 0): layout y from the bottom edge up
        const my = ( MVT.y0 - ( gb.y1 - ( j + 0.5 ) * ( gb.y1 - gb.y0 ) / ny ) ) / MVT.scale;
        for ( let i = 0; i < nx; i++ ) {
          const mx = ( gb.x0 + ( i + 0.5 ) * ( gb.x1 - gb.x0 ) / nx - MVT.x0 ) / MVT.scale;
          const v = act.length ? potentialAt( act, mx, my ) : 0;
          const t = Math.min( 1, Math.abs( v ) / POTENTIAL_MAP.saturation ), s = v > 0 ? P : N, o = ( j * nx + i ) * 4;
          data[ o ] = z[ 0 ] + ( s[ 0 ] - z[ 0 ] ) * t; data[ o + 1 ] = z[ 1 ] + ( s[ 1 ] - z[ 1 ] ) * t; data[ o + 2 ] = z[ 2 ] + ( s[ 2 ] - z[ 2 ] ) * t; data[ o + 3 ] = 255;
        }
      }
      potTex.needsUpdate = true;
    };

    // ---- 1 m grid (hidden PhET grid lines redrawn at the same places, 0.1 m minor / 0.5 m major) ------------------------------
    const gridGroup = new Group(); lay.add( gridGroup );
    kit.register( 'gridLines', gridGroup, { anchor: [ 0, 0, 0 ] } );
    const gridMat = own( new MeshBasicMaterial( { color: new Color(), toneMapped: false, side: DoubleSide } ) );
    {
      const minor = GRID_LINES.major / GRID_LINES.minorPerMajor;
      const iMin = Math.ceil( FIELD_GRID.minX / minor - 1e-9 ), iMax = Math.floor( FIELD_GRID.maxX / minor + 1e-9 );
      const jMin = Math.ceil( FIELD_GRID.minY / minor - 1e-9 ), jMax = Math.floor( FIELD_GRID.maxY / minor + 1e-9 );
      const quads = { major: [], minor: [] };
      const quad = ( list, x0, y0, x1, y1, z ) => list.push( x0, -y0, z, x1, -y0, z, x1, -y1, z, x0, -y0, z, x1, -y1, z, x0, -y1, z );
      for ( let i = iMin; i <= iMax; i++ ) {
        const maj = i % GRID_LINES.minorPerMajor === 0, w = maj ? GRID_LINES.majorWidth : GRID_LINES.minorWidth;
        const x = toLayout( i * minor, 0 ).x, ya = toLayout( 0, jMax * minor ).y, yb = toLayout( 0, jMin * minor ).y;
        quad( maj ? quads.major : quads.minor, x - w / 2, ya, x + w / 2, yb, Z.grid + ( maj ? 0.5 : 0 ) );
      }
      for ( let j = jMin; j <= jMax; j++ ) {
        const maj = j % GRID_LINES.minorPerMajor === 0, w = maj ? GRID_LINES.majorWidth : GRID_LINES.minorWidth;
        const y = toLayout( 0, j * minor ).y, xa = toLayout( iMin * minor, 0 ).x, xb = toLayout( iMax * minor, 0 ).x;
        quad( maj ? quads.major : quads.minor, xa, y - w / 2, xb, y + w / 2, Z.grid + ( maj ? 0.5 : 0 ) );
      }
      for ( const k of [ 'minor', 'major' ] ) {
        const g = own( new BufferGeometry() ); g.setAttribute( 'position', new Float32BufferAttribute( quads[ k ], 3 ) );
        const m = new Mesh( g, gridMat ); m.userData.noPick = true; gridGroup.add( m );
      }
    }

    // ---- field-arrow grid (hidden PhET canvas redrawn): 480 arrows, direction of E, opacity |E| / 5 V/m ----------------------
    // a matt (Lambert) paint: a glossy plate's sheen added ~75/255 of white to PhET's pure red in projector mode (measured r4); the
    // arrows lie face-on in 「고정」 like the boards, whose faces are Lambert for the same reason
    const arrowMat = own( new MeshLambertMaterial( { color: new Color(), transparent: true, depthWrite: false } ) );
    arrowMat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace( '#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;' );
      sh.fragmentShader = sh.fragmentShader.replace( '#include <common>', '#include <common>\nvarying float vAlpha;' ).replace( '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;' );
    };
    const arrowGeo = own( fieldArrowGeometry() );
    // the arrows' paint is PhET's own arrow fill (ChargesAndFieldsColors electricFieldGridSaturation: the colour ElectricFieldArrowCanvas
    // fills its arrow picture with; white on the default black screen, red in projector mode), solved against the scene's lights on a
    // face-on plate (paint-match.mjs) like the boards, so the drawn arrow at full opacity is PhET's colour; PhET's opacity per arrow is
    // aAlpha below. Re-read whenever PhET redraws its arrow picture (its profile changed). Without PhET's colours: the text tokens.
    const cfNs = ( window.phet && window.phet.chargesAndFields ) || {};
    const cfColours = cfNs.ChargesAndFieldsColors, arrowCanvas = cfNs.ElectricFieldArrowCanvas;
    const arrowProbe = own( new MeshLambertMaterial( { color: new Color() } ) );
    let arrowPaintKnown = false;
    const syncArrowPaint = () => {
      const sat = cfColours && cfColours.electricFieldGridSaturation;
      let t = null; try { t = sat && cssSrgb( sat.toCSS() ); } catch { t = null; }
      if ( !t ) { arrowPaintKnown = false; return; }
      painter.match( arrowProbe, calibPlane, t );
      arrowMat.color.copy( arrowProbe.color );
      if ( arrowMat.toneMapped ) { arrowMat.toneMapped = false; arrowMat.needsUpdate = true; }
      arrowPaintKnown = true;
    };
    syncArrowPaint();
    const arrowEmitter = arrowCanvas && arrowCanvas.updateEmitter;
    if ( arrowEmitter && arrowEmitter.addListener ) { arrowEmitter.addListener( syncArrowPaint ); }
    const nArrows = FIELD_GRID_POINTS.length;
    const alphaAttr = new InstancedBufferAttribute( new Float32Array( nArrows ), 1 ); alphaAttr.setUsage( DynamicDrawUsage );
    arrowGeo.setAttribute( 'aAlpha', alphaAttr );
    const arrows = new InstancedMesh( arrowGeo, arrowMat, nArrows );
    arrows.frustumCulled = false; arrows.instanceMatrix.setUsage( DynamicDrawUsage ); arrows.userData.noPick = true;
    const arrowGroup = new Group(); arrowGroup.add( arrows ); lay.add( arrowGroup );
    kit.register( 'fieldArrows', arrowGroup, { anchor: [ 0, 0, 0 ] } );
    const m4 = new Matrix4(), qz = new Quaternion(), zAxis = new Vector3( 0, 0, 1 ), one = new Vector3( 1, 1, 1 ), pv = new Vector3();
    const arrowPts = FIELD_GRID_POINTS.map( p => toLayout( p.x, p.y ) );
    const updateArrows = ( charges, directionOnly ) => {
      for ( let i = 0; i < nArrows; i++ ) {
        const p = FIELD_GRID_POINTS[ i ], e = fieldAt( charges, p.x, p.y ), mag = Math.hypot( e.x, e.y );
        qz.setFromAxisAngle( zAxis, Math.atan2( e.y, e.x ) ); // model y up = this frame's y up: the sim's rotate( -angle ) in y-down
        pv.set( arrowPts[ i ].x, -arrowPts[ i ].y, Z.arrows );
        arrows.setMatrixAt( i, m4.compose( pv, qz, one ) );
        alphaAttr.array[ i ] = directionOnly && mag > FIELD_ARROW.minVisible ? 1 : Math.min( 1, Math.max( 0, mag / FIELD_ARROW.saturation ) );
      }
      arrows.instanceMatrix.needsUpdate = true; alphaAttr.needsUpdate = true;
    };

    // ---- equipotential lines (hidden PhET paths redrawn from the model's line positions as thin ribbons) ----------------------
    const lineGroup = new Group(); lay.add( lineGroup );
    // V13 points row: the centre of each drawn line against the centre of each PhET line path (order-free)
    kit.register( 'equipotentials', lineGroup, { anchor: [ 0, 0, 0 ], points: () => lineCentres } );
    const lineMat = own( new MeshBasicMaterial( { color: new Color(), toneMapped: false, side: DoubleSide } ) );
    let lineMesh = null, lineCentres = [], lineKey = '';
    // PhET strokes each line path with its own lineWidth (scenery's default 1 layout px): the ribbon is that wide, read from the
    // first line path (1 when there is none yet)
    const lineWidthNow = () => { const lp = kit.node( 'linePaths' ).children[ 0 ]; const v = lp && ( typeof lp.getLineWidth === 'function' ? lp.getLineWidth() : lp.lineWidth ); return Number.isFinite( v ) && v > 0 ? v : 1; };
    const rebuildLines = ( recs, lineWidth ) => {
      if ( lineMesh ) { lineGroup.remove( lineMesh ); lineMesh.geometry.dispose(); lineMesh = null; }
      lineCentres = [];
      const pos = [];
      const w = lineWidth / 2; // half width of PhET's stroke
      for ( const r of recs || [] ) {
        const pts = ( r && r.positionArray || [] ).filter( p => p && Number.isFinite( p.x ) ).map( p => toLayout( p.x, p.y ) );
        if ( pts.length < 2 ) { continue; }
        if ( r.isLineClosed ) { pts.push( pts[ 0 ] ); }
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for ( const p of pts ) { x0 = Math.min( x0, p.x ); x1 = Math.max( x1, p.x ); y0 = Math.min( y0, p.y ); y1 = Math.max( y1, p.y ); }
        lineCentres.push( { x: ( x0 + x1 ) / 2, y: -( y0 + y1 ) / 2, z: Z.lines } );
        for ( let i = 0; i + 1 < pts.length; i++ ) {
          const a = pts[ i ], b = pts[ i + 1 ], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot( dx, dy );
          if ( d < 1e-6 ) { continue; }
          const nx = -dy / d * w, ny = dx / d * w, ex = dx / d * w * 0.9, ey = dy / d * w * 0.9; // ends run on by just under a half width: no gap at joints
          const A = [ a.x - ex + nx, a.y - ey + ny ], B = [ b.x + ex + nx, b.y + ey + ny ], Cc = [ b.x + ex - nx, b.y + ey - ny ], D = [ a.x - ex - nx, a.y - ey - ny ];
          for ( const q of [ A, B, Cc, A, Cc, D ] ) { pos.push( q[ 0 ], -q[ 1 ], Z.lines ); }
        }
      }
      if ( pos.length ) {
        const g = new BufferGeometry(); g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
        lineMesh = new Mesh( g, lineMat ); lineMesh.userData.noPick = true; lineGroup.add( lineMesh );
      }
    };

    // ---- panel boards: the backgrounds of the control panel, the toolbox and the bin, as lacquered boards behind the charges ----
    // (their 2D controls and labels stay in 2D on top; the colours are the panel's own fill and stroke, read every frame)
    const boards = [];
    const boardShape = n => ( { rx: n._rectX || 0, ry: n._rectY || 0, w: n._rectWidth, h: n._rectHeight, cr: n._cornerXRadius || 0,
      lw: typeof n.getLineWidth === 'function' ? n.getLineWidth() : ( n.lineWidth || 0 ) } );
    /** (Re)builds a board's two slabs from the PhET rectangle's own size (the bin panel shrinks when the sim hides one of its items). */
    const shapeBoard = b => {
      const { rx, ry, w, h, cr, lw } = b.shape = boardShape( b.n );
      for ( const m of b.g.children.slice() ) { b.g.remove( m ); m.geometry.dispose(); }
      const depth = Z.boardFront - Z.boardBack;
      // the rim is the outline of the stroke (outer edge of PhET's border), the face sits inside it, 0.1 px proud (geometries owned here)
      const rim = new Mesh( new ExtrudeGeometry( roundedRect( rx - lw / 2, -( ry + h + lw / 2 ), w + lw, h + lw, cr + lw / 2 ), { depth, bevelEnabled: false, curveSegments: 12 } ), b.rimMat );
      const face = new Mesh( new ExtrudeGeometry( roundedRect( rx + lw / 2, -( ry + h - lw / 2 ), w - lw, h - lw, Math.max( 0, cr - lw / 2 ) ), { depth: depth + 0.1, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.6, bevelOffset: -0.6, bevelSegments: 2, curveSegments: 12 } ), b.faceMat );
      rim.position.z = face.position.z = Z.boardBack;
      b.g.add( rim, face );
      b.key = `${rx},${ry},${w},${h},${cr},${lw}`;
    };
    const makeBoard = ( id, nodeId ) => {
      const n = kit.node( nodeId );
      const root = kit.follow( new Group(), nodeId );
      const g = new Group(); g.scale.y = -1; root.add( g );
      const b = { id, n, root, g, rimMat: own( mat.boardRim.clone() ), faceMat: own( mat.boardFace.clone() ), fill: '', stroke: '', shape: null, key: '' };
      shapeBoard( b );
      b.anchor = [ b.shape.rx + b.shape.w / 2, b.shape.ry + b.shape.h / 2, 0 ]; // kept by reference in the registry, updated in place
      kit.register( id, root, { anchor: b.anchor } );
      boards.push( b );
      return b;
    };
    const controlBoard = makeBoard( 'controlBoard', 'controlBg' );
    makeBoard( 'toolboxBoard', 'toolboxBg' );
    const binBoard = makeBoard( 'binBoard', 'binBg' );
    // width rows (V13): the board's drawn width on screen against the PhET panel background's global width
    kit.register( 'controlBoardWidth', controlBoard.root, { anchor: [ 0, 0, 0 ], value: () => ( controlBoard.shape.w + controlBoard.shape.lw ) * scaleOf( controlBoard.n ) } );
    kit.register( 'binBoardWidth', binBoard.root, { anchor: [ 0, 0, 0 ], value: () => ( binBoard.shape.w + binBoard.shape.lw ) * scaleOf( binBoard.n ) } );
    const parseColor = ( text, target ) => { try { target.setStyle( text ); } catch { /* keep the last colour */ } };

    // ---- the bin's balls (hidden PhET icons redrawn), resting on the bin board --------------------------------------------------
    const binBalls = [];
    const binBall = ( id, nodeId, itemId, object, radius ) => {
      const root = kit.follow( new Group(), nodeId );
      const g = new Group(); g.scale.y = -1; g.position.z = Z.boardFront + radius; root.add( g );
      g.add( object );
      kit.register( id, root, { anchor: [ 0, 0, 0 ] } );
      binBalls.push( { root, item: kit.node( itemId ), icon: kit.node( nodeId ) } );
      return root;
    };
    binBall( 'binPositiveBall', 'binPositiveIcon', 'binPositive', chargeBall( 1 ), CHARGE_RADIUS );
    binBall( 'binNegativeBall', 'binNegativeIcon', 'binNegative', chargeBall( -1 ), CHARGE_RADIUS );
    binBall( 'binSensorBall', 'binSensorIcon', 'binSensor', sensorBall(), SENSOR_BALL );

    // ---- where the voltage sensor reads: the potential the colour map shows at its crosshair (V14 trend against the sensor) -----
    const probe = kit.follow( new Group(), 'potentialSensor' );
    let probeValue = 0;
    kit.register( 'potentialProbe', probe, { anchor: [ 0, 0, 0 ], value: () => probeValue } );

    // ---- charges and E-field sensors: one object per model element, following that element's own (hidden) 2D node --------------
    const live = new Set(); // { obj, body, kind }
    kit.pool( 'charges', {
      draggable: true,
      create: rec => {
        const obj = new Group(); obj.scale.y = -1; // inside the kit's holder (node-local, y down): build y up
        const body = chargeBall( rec.charge ); body.position.z = Z.lane0; obj.add( body );
        blob( CHARGE_RADIUS, obj );
        const item = { obj, body, kind: 'charge' }; live.add( item ); obj.userData.item = item;
        return obj;
      },
      update: ( obj, rec, info ) => { obj.userData.item.order = info.order; },
      dispose: obj => { live.delete( obj.userData.item ); }
    } );
    let lastCharges = [];
    kit.pool( 'sensors', {
      draggable: true,
      create: () => {
        const obj = new Group(); obj.scale.y = -1;
        const body = sensorBall(); body.position.z = Z.lane0; obj.add( body );
        // the sensor's arrow is the model's own reading (15 px per V/m), drawn behind the ball in the sensor's lane; not grabbable in PhET
        const arrow = new Group(); arrow.userData.noPick = true;
        const ag = arrowGeoFor( 1 );
        const shaft = new Mesh( ag.shaft, mat.arrow ), head = new Mesh( ag.head, mat.arrow );
        arrow.add( shaft, head ); body.add( arrow );
        blob( SENSOR_BALL, obj );
        const item = { obj, body, arrow, shaft, head, kind: 'sensor' }; live.add( item ); obj.userData.item = item;
        return obj;
      },
      update: ( obj, rec, info ) => {
        const it = obj.userData.item, e = rec.electricFieldProperty || { x: 0, y: 0 }, mag = Math.hypot( e.x, e.y );
        it.order = info.order; // PhET's paint order in the drag layer (moveToFront on every drag) -> the sensor's lane
        if ( info.node ) { syncSensorPaint( info.node ); }
        const len = SENSOR_ARROW.pxPerUnit * mag;
        const on = !!rec.isActiveProperty && !!kit.read( 'playAreaCharged' ) && mag < SENSOR_ARROW.maxMagnitude && len > 1e-9;
        it.arrow.visible = on;
        if ( on ) {
          const L2 = Math.min( len, ARROW_MAX ), hh = Math.min( SENSOR_ARROW.headHeight, 0.99 * L2 ); // ArrowShape: head 10 long unless the arrow is shorter
          const ag = arrowGeoFor( arrowStroke( info.node ) );
          if ( it.shaft.geometry !== ag.shaft ) { it.shaft.geometry = ag.shaft; it.head.geometry = ag.head; }
          it.shaft.position.x = -ag.back; it.shaft.scale.set( Math.max( 1e-3, L2 - hh + ag.back ), 1, 1 );
          it.head.position.x = L2 - hh - ag.back; it.head.scale.set( hh + ag.back + ag.tip, 1, 1 );
          it.arrow.rotation.z = Math.atan2( e.y, e.x );
        }
      },
      value: rec => fieldAt( lastCharges, rec.positionProperty.x, rec.positionProperty.y ).x, // V14: the derive field at the sensor vs its reading
      dispose: obj => { live.delete( obj.userData.item ); obj.traverse( o => rings.delete( o ) ); }
    } );
    // lanes: each pool object's index in the drag layer (the kit's pool update info.order) is PhET's paint order
    const dragLayer = kit.node( 'dragLayer' );
    // PhET's sensor circle fill (ChargesAndFieldsColors electricFieldSensorCircleFill, default/projector profile): the first Circle
    // under a sensor node (a placed sensor or the bin's icon), so the 3D ball always wears the 2D sensor's colour. The circle is
    // found once per node and the colour re-read only when PhET replaces the circle's fill (projector mode): sensor-paint.mjs
    const sensorPaint = makeSensorPaint( {
      onPaint: f => { let t = null; try { t = cssSrgb( f ); } catch { /* keep the last colour */ } if ( t ) { painter.match( mat.sensor, geo.sensor, t, { disc: true, mask: discMask } ); } },
      onStroke: ( css, lw ) => {
        ringOn = !!css; if ( css ) { parseColor( css, ringMat.color ); ringLw = lw; }
        for ( const r of rings ) { r.visible = ringOn; if ( ringOn ) { r.geometry = ringGeoFor( ringLw ); r.position.z = ringZ( ringLw ); } }
      }
    } );
    const syncSensorPaint = node => sensorPaint.sync( node );
    // the sensor arrow's paint: PhET's electricFieldSensorArrow (red in both profiles), solved on a face-on plate like the grid arrows;
    // re-solved only when the colour PhET paints it with changes
    const sensorArrowProbe = own( new MeshLambertMaterial( { color: new Color() } ) );
    let sensorArrowCss = null;
    const syncSensorArrowPaint = () => {
      const c = cfColours && paintCss( cfColours.electricFieldSensorArrow );
      if ( !c || c === sensorArrowCss ) { return; }
      let t = null; try { t = cssSrgb( c ); } catch { t = null; }
      if ( !t ) { return; }
      sensorArrowCss = c;
      painter.match( sensorArrowProbe, calibPlane, t );
      mat.arrow.color.copy( sensorArrowProbe.color );
      if ( mat.arrow.toneMapped ) { mat.arrow.toneMapped = false; mat.arrow.needsUpdate = true; }
    };

    // ---- per-frame state ------------------------------------------------------------------------------------------------------
    let arrowKey = null, potKey = null;
    const zeroColor = new Color();
    const sig = list => ( list || [] ).map( c => `${c.charge},${c.isActiveProperty ? 1 : 0},${c.positionProperty.x},${c.positionProperty.y}` ).join( ';' );

    return {
      update( k ) {
        const charges = k.read( 'charges' ) || [];
        lastCharges = charges;
        const key = sig( charges );
        // background (the screen colour the kit clears with) is the potential map's zero colour, as in the sim
        renderer.getClearColor( zeroColor );
        const dark = zeroColor.r + zeroColor.g + zeroColor.b < 1.2;
        // field arrows
        const fieldOn = !!k.read( 'fieldOn' ), dirOnly = !!k.read( 'directionOnly' );
        arrowGroup.visible = fieldOn;
        arrows.visible = charges.some( c => c && c.isActiveProperty === true ); // no active charge: every arrow has opacity 0, skip the draw
        if ( !arrowPaintKnown ) { arrowMat.color.copy( dark ? col.textOnDark : col.text ); }
        if ( fieldOn && ( key + dirOnly ) !== arrowKey ) { updateArrows( charges, dirOnly ); arrowKey = key + dirOnly; }
        // potential map
        const potOn = !!k.read( 'potentialOn' );
        potPlane.visible = potOn;
        const pk = `${key}|${zeroColor.getHexString()}|${potentialKey()}|${kit.quality.detail}`;
        if ( potOn && pk !== potKey ) { paintPotential( charges, zeroColor ); potKey = pk; }
        // grid
        gridGroup.visible = !!k.read( 'gridOn' );
        const gs = css( kit.node( 'gridMinor' ).stroke );
        if ( gs ) { parseColor( gs, gridMat.color ); }
        // equipotential lines: rebuilt when the model's list changes (the sim clears it whenever a charge moves)
        const lw = lineWidthNow();
        const lk = `${k.read( 'lineCount' )}|${key}|${lw}`;
        if ( lk !== lineKey ) { lineKey = lk; rebuildLines( k.read( 'lineCount' ) ? k.read( 'lines' ) : [], lw ); }
        const lp = kit.node( 'linePaths' ).children[ 0 ];
        const ls = lp && css( lp.stroke );
        if ( ls ) { parseColor( ls, lineMat.color ); } else { lineMat.color.copy( col.line ); }
        // boards take the panel's own colours
        for ( const b of boards ) {
          const sh = boardShape( b.n );
          if ( `${sh.rx},${sh.ry},${sh.w},${sh.h},${sh.cr},${sh.lw}` !== b.key ) { shapeBoard( b ); }
          // the anchor is the PhET rectangle's centre (what V13 compares with the node's bounds centre)
          b.anchor[ 0 ] = b.shape.rx + b.shape.w / 2; b.anchor[ 1 ] = b.shape.ry + b.shape.h / 2;
          const f = css( b.n.fill ), s = css( b.n.stroke );
          if ( f && f !== b.fill ) { b.fill = f; let t = null; try { t = cssSrgb( f ); } catch { /* keep the last colour */ } if ( t ) { painter.match( b.faceMat, calibPlane, t ); } }
          if ( s && s !== b.stroke ) { b.stroke = s; parseColor( s, b.rimMat.color ); }
        }
        for ( const bb of binBalls ) { bb.root.visible = shownInView( bb.item ) && shownInView( bb.icon ); }
        // the voltage sensor's reading place
        const pp = k.read( 'probePos' );
        probeValue = pp ? potentialAt( charges, pp.x, pp.y ) : 0;
        // lanes in PhET's paint order (the drag layer's children, moveToFront on every drag)
        syncSensorPaint( kit.node( 'binSensorIcon' ) );
        syncSensorArrowPaint();
        // a lane per child; with very many children the lanes close up so the front one stays inside the camera's depth range
        const step = Math.min( Z.laneStep, 3600 / Math.max( 1, dragLayer.children.length ) );
        for ( const it of live ) {
          const z = Z.lane0 + Math.max( 0, it.order ?? 0 ) * step;
          if ( it.body.position.z !== z ) { it.body.position.z = z; }
        }
      },
      dispose() {
        // (this axon Emitter's removeListener splices index -1, i.e. someone else's listener, when ours is not there: look first)
        if ( arrowEmitter && Array.isArray( arrowEmitter.listeners ) && arrowEmitter.listeners.includes( syncArrowPaint ) ) { arrowEmitter.removeListener( syncArrowPaint ); }
        scene.environment = savedEnv.env; scene.environmentIntensity = savedEnv.intensity;
        for ( const [ l, v ] of savedLights ) { l.intensity = v; }
        envTarget.dispose(); painter.dispose(); if ( potTex ) { potTex.dispose(); }
        if ( lineMesh ) { lineMesh.geometry.dispose(); }
        for ( const b of boards ) { for ( const m of b.g.children ) { m.geometry.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
