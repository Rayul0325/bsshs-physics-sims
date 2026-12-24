// geometric-optics-basics (lens and plane-mirror screens) as a real-time 3D optics bench. The frame follows PhET's scenes layer, so world units
// are PhET view px (2 px per cm, y up) and zoom, resize and the drawer's shrinking page move the 3D parts with the 2D layout. Read-only:
// positions, magnification, focal length, diameter, ray segments and the outline of the lens or mirror all come from the model or from the
// PhET nodes that draw them; derive.mjs holds the one value the scene computes itself (the image pointer on the axis).
//
// Layout (z towards the viewer; the ray plane is z = 0, the camera looks straight at it, no rotation on either screen):
//  - the object choice (pencil, penguin, star) is a SOLID object held on an object card that stands on a post. PhET grabs the object by
//    its whole picture rectangle, so the card is exactly that rectangle: what a press grabs is what is seen. The object's point of
//    interest (pencil tip, top of the head, top point of the star) sits on the ray plane, where PhET's rays start;
//  - its image is a see-through copy of the card and object, scaled by the model's magnification across the axis (turned half a turn about
//    the axis when inverted; reversed front-to-back behind the plane mirror);
//  - flat objects (arrows, lamps) each live in their own depth slab behind the ray plane, held by a post;
//  - lens and mirror are bodies of revolution about the optical axis, read from the PhET outline, in a collar on a post;
//  - rays, F / 2F markers, the optical axis and the principal plane are annotations drawn in the ray plane.
import {
  Group, Mesh, Color, Vector2, Matrix4, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, CylinderGeometry, BoxGeometry, CircleGeometry,
  RingGeometry, PlaneGeometry, SphereGeometry, LatheGeometry, ExtrudeGeometry, Shape, CanvasTexture, SRGBColorSpace, DoubleSide, PMREMGenerator,
  RepeatWrapping, NearestFilter, TorusGeometry
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { imageDistance, railTicks, VIEW_PX_PER_CM } from './derive.mjs';
import { sampleSegments, upperProfile, rimExtent, thinProfile, PICTURE, PICTURE_CENTER_BELOW_TIP, imageScale, inkBox, inkOnPlane, railPlan, TAB_SHIFTS } from './geom.mjs';

const TABLE = 760;                       // bench top this far below the optical axis (visible when the page is zoomed out)
const SLAB = 12;                         // depth of the slab one flat object owns (plate 5 + pole 5 + gaps)
const PLATE_D = 5;                       // thickness of flat plates
const GHOST_Z = -34;                     // ghost arrow images (not solid) float behind the arrows' slabs
const LIGHT_PX = VIEW_PX_PER_CM;         // PhET model-to-view scale (2 view px per cm, derive.mjs)
// object card: PhET's picture rectangle (68.5 x 209 px), set back behind the solid object so the object stands free in front of it
const CARD = { w: PICTURE.w, h: PICTURE.h, cy: -PICTURE_CENTER_BELOW_TIP, front: -17, back: -24 };
const PROJ_PHI = 40 * Math.PI / 180;     // the projection screen PhET draws in perspective: its plate is turned this far from the axis

const hexOf = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw, repeat = false ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  if ( repeat ) { t.wrapS = RepeatWrapping; t.wrapT = RepeatWrapping; }
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), energy: C( T.physics.energy ), light: C( T.physics.light ), water: C( T.physics.water ),
      glass: C( T.physics.glass ), insulator: C( T.physics.insulator ), forceA: C( T.physics.forceA ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      emissive: C( T.scene.material.emissive.color ), accent: C( T.controlActive ), text: C( T.text ), surface: C( T.surface ), line: C( T.line ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const isMirror = kit.screenIndex === 1;
    const sceneNode = kit.node( 'scenes' );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const detail = () => kit.quality.detail;

    // ---- environment (reflections for glass, chrome and paint), the kit's light rig scaled for painted metal and glass (restored in dispose) ----
    let envTarget = null;
    const rig = [];
    const prevEnv = kit.scene.environment, prevEnvI = kit.scene.environmentIntensity;
    {
      const pm = new PMREMGenerator( kit.renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      kit.scene.environment = envTarget.texture;
      kit.scene.environmentIntensity = 0.5;
      pm.dispose();
      const L = kit.lights;
      for ( const [ l, k ] of [ [ L.ambient, 0.35 ], [ L.key, 0.6 ], [ L.fill, 0.55 ] ] ) { if ( l ) { rig.push( [ l, l.intensity ] ); l.intensity *= k; } }
    }

    // ---- materials (token colours only) ------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const paint = ( c, o = {} ) => phys( c, { roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8, ...o } );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.16, envMapIntensity: 1.2 } ),
      satin: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 1 } ),
      dark: phys( col.rubber, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      plastic: phys( col.plastic, { roughness: 0.5, clearcoat: 0.3 } ),
      tableTop: phys( col.plastic.clone().lerp( col.bottom, 0.4 ), { roughness: 0.6, clearcoat: 0.15 } ),
      paintBlue: paint( col.negative ), paintRed: paint( col.positive ),
      emitter: own( new MeshBasicMaterial( { color: col.light.clone().lerp( col.surface, 0.55 ), toneMapped: false } ) ),
      emitterRed: own( new MeshBasicMaterial( { color: col.positive.clone().lerp( col.surface, 0.5 ), toneMapped: false } ) ),
      mirrorSilver: phys( col.metal.clone().lerp( col.surface, 0.5 ), { metalness: 0.9, roughness: 0.08, side: DoubleSide, envMapIntensity: 1.6, emissive: col.metal, emissiveIntensity: 0.4 } ),
      ground: phys( col.glass.clone().lerp( col.surface, 0.5 ), { metalness: 0, roughness: 0.75, transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false } )
    };
    const glassMat = phys( col.glass, { metalness: 0, roughness: 0.03, transparent: true, opacity: 0.3, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false } );
    // the penguin's coat on its lathe body: lathe u runs round the axis from the viewer (u 0) to the optic side (u 0.25), v from the feet up.
    // Black back and flank, a white front that wraps round the side facing the optic below the head.
    function penguinCoatTexture() {
      return own( canvasTexture( 256, 128, ( g, w, h ) => {
        g.fillStyle = hexOf( col.rubber ); g.fillRect( 0, 0, w, h );
        const white = hexOf( col.surface.clone().lerp( col.plastic, 0.4 ) );
        g.fillStyle = white; g.beginPath(); g.ellipse( 0.25 * w, ( 1 - 0.46 ) * h, 0.15 * w, 0.44 * h, 0, 0, Math.PI * 2 ); g.fill();
      } ) );
    }
    // the solid objects: a cedar pencil (lacquered hexagonal body, bare wood cone, graphite), a penguin figurine, a gilded star, on a matte card
    const objMat = {
      card: phys( col.line.clone().lerp( col.text, 0.1 ), { roughness: 0.85, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.6, envMapIntensity: 0.5 } ),
      clamp: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 1 } ),
      lacquer: paint( col.energy, { roughness: 0.3 } ),
      lacquerDark: paint( col.energy.clone().lerp( col.positive, 0.25 ), { roughness: 0.3 } ),
      wood: phys( col.insulator, { roughness: 0.75, metalness: 0 } ),
      graphite: phys( col.rubber, { roughness: 0.35, metalness: 0.6, envMapIntensity: 0.9 } ),
      ferrule: phys( col.metal.clone().lerp( col.energy, 0.18 ), { metalness: 1, roughness: 0.22, envMapIntensity: 1.2 } ),
      eraser: phys( col.positive.clone().lerp( col.surface, 0.5 ), { roughness: 0.85, metalness: 0 } ),
      feather: phys( col.rubber, { roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 } ),
      belly: phys( col.surface.clone().lerp( col.plastic, 0.4 ), { roughness: 0.6, clearcoat: 0.2 } ),
      beak: paint( col.energy ),
      penguinCoat: phys( col.surface, { map: penguinCoatTexture(), roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 } ),
      gold: phys( col.light, { metalness: 0.75, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 1.1 } )
    };

    // ---- frame: PhET scenes layer (x right, y UP, 2 px per cm) -----------------------------------------------------------
    const root = new Group();
    kit.follow( root, 'scenes' );
    const S = new Group(); S.matrixAutoUpdate = false; S.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); S.matrixWorldNeedsUpdate = true;
    root.add( S );
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = new Mesh( own( geo ), m ); o.position.set( x, y, z ); parent.add( o ); return o; };
    const noPick = o => { o.userData.noPick = true; return o; };
    // an empty group that reports a visibility to V13 without owning any mesh (a second registration of a drawn object would take its meshes away from the first id)
    const flags = [];
    const flag = ( id, visible ) => { const g = new Group(); g.name = id; S.add( g ); flags.push( [ g, visible ] ); kit.register( id, g, { anchor: [ 0, 0, 0 ] } ); return g; };
    const isVis = node => { for ( let n = node; n && n !== sceneNode; n = n.parents[ 0 ] ) { if ( !n.visible ) { return false; } } return true; };
    const P = name => { const v = kit.read( name ); return v ? { x: v.x * LIGHT_PX, y: v.y * LIGHT_PX } : null; };

    // ---- studio: an optical breadboard wall, the bench and a graduated rail ----------------------------------------------------------------
    const wall = mesh( new PlaneGeometry( 30000, 9000 ), own( new MeshBasicMaterial( { color: col.bottom.clone().lerp( col.surface, 0.35 ), toneMapped: false } ) ), S, 0, 0, -210 );
    { const GX = 60, GY = 30, step = 40, n = ( 2 * GX + 1 ) * ( 2 * GY + 1 );
      const dots = kit.instances( own( new CircleGeometry( 2.6, 8 ) ), own( new MeshBasicMaterial( { color: col.text, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false } ) ), n );
      let i = 0; for ( let gx = -GX; gx <= GX; gx++ ) { for ( let gy = -GY; gy <= GY; gy++ ) { kit.setInstance( dots, i++, gx * step, gy * step, -209.5 ); } }
      dots.count = n; dots.renderOrder = -1; noPick( dots ); S.add( dots ); }
    noPick( wall );
    const table = mesh( new BoxGeometry( 14000, 40, 420 ), mat.tableTop, S, 0, -TABLE - 20, -5 ); noPick( table );
    const tableEdge = mesh( new BoxGeometry( 14000, 6, 8 ), mat.satin, S, 0, -TABLE + 3, 202 ); noPick( tableEdge );
    // graduated rail behind the apparatus at axis height: cm from the optic on PhET's own scale (derive.mjs railTicks, VIEW_PX_PER_CM, tested);
    // ticks every 10 cm printed on the rail face, a number every 50 cm on its own small printed tab (true minus sign). A tab that something
    // stands in front of (object card, image, arrow, lamp, screen, optic, a post) or whose printed number a ray crosses (the rays are
    // drawn over everything) moves or is taken away rather than shown cut, so a half-hidden "−150" can never read "150"; on a small display the tabs keep
    // a readable size (and every second one is left out).
    // The tabs sit above the axis line and above the F / 2F markers (radius 7), on the rail's upper band; a tab whose place there is
    // crossed by a ray or stood in front of moves to the rail's lower band, under the ticks (the rail is 48 tall, axis at its middle).
    const RAIL_Z = -176, RAIL_H = 48, RAIL_Y = 0, GRAD = 3000, SCALE_H = 18, TAB_Y = 7.5, TAB_DOWN_TOP = -9.5;
    const TICKS = railTicks( GRAD / VIEW_PX_PER_CM, 10, 50 );
    noPick( mesh( new BoxGeometry( 12000, RAIL_H, 22 ), mat.satin, S, 0, RAIL_Y, RAIL_Z ) );
    const scaleCol = col.surface.clone().lerp( col.metal, 0.25 );
    const scaleTex = canvasTexture( 2 * GRAD, SCALE_H, ( g, w, h ) => {
      g.fillStyle = hexOf( scaleCol ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hexOf( col.text );
      for ( const t of TICKS ) {
        const x = Math.round( t.x + GRAD ) + 0.5;
        g.lineWidth = t.major ? 1.6 : 1; g.beginPath(); g.moveTo( x, h ); g.lineTo( x, h - ( t.major ? 9 : 5 ) ); g.stroke();
      }
    } );
    own( scaleTex ); scaleTex.minFilter = NearestFilter; scaleTex.magFilter = NearestFilter; scaleTex.generateMipmaps = false;
    noPick( mesh( new PlaneGeometry( 2 * GRAD, SCALE_H ), own( new MeshBasicMaterial( { map: scaleTex, toneMapped: false } ) ), S, 0, 0, RAIL_Z + 11.2 ) );
    // number tabs: one atlas, a plane per number (origin at the tab's bottom centre, just above the major tick)
    const LH = 12, LW = LH * 2.5, CELL_W = 80, CELL_H = 32, COLS = 8;
    const majors = TICKS.filter( t => t.major );
    const rows = Math.ceil( majors.length / COLS );
    // each number's printed ink, read back from the atlas pixels (geom.mjs inkBox / inkOnPlane, tab plane units at scale 1): the
    // ray test below hides a tab only when a ray crosses the printed number, not its blank plate
    const inkOf = [];
    const atlas = own( canvasTexture( COLS * CELL_W, rows * CELL_H, ( g, w ) => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 27px ${T.fontStack}`;
      majors.forEach( ( t, i ) => {
        const cx = ( i % COLS ) * CELL_W, cy = Math.floor( i / COLS ) * CELL_H;
        g.fillStyle = hexOf( scaleCol ); g.fillRect( cx, cy, CELL_W, CELL_H );
        g.fillStyle = hexOf( col.text ); g.fillText( t.label, cx + CELL_W / 2, cy + CELL_H / 2 + 1 );
      } );
      const all = g.getImageData( 0, 0, w, rows * CELL_H ).data, cell = new Uint8ClampedArray( 4 * CELL_W * CELL_H ); // one read-back
      majors.forEach( ( t, i ) => {
        const cx = ( i % COLS ) * CELL_W, cy = Math.floor( i / COLS ) * CELL_H;
        for ( let y = 0; y < CELL_H; y++ ) { cell.set( all.subarray( 4 * ( ( cy + y ) * w + cx ), 4 * ( ( cy + y ) * w + cx + CELL_W ) ), 4 * y * CELL_W ); }
        // the cell's corner pixel is the plate colour (the background); no ink found: the whole plate (never under-hide)
        inkOf[ i ] = inkOnPlane( inkBox( cell, CELL_W, CELL_H, [ cell[ 0 ], cell[ 1 ], cell[ 2 ] ] ), CELL_W, CELL_H, LW, LH ) ||
                     { x0: -LW / 2, x1: LW / 2, y0: 0, y1: LH };
      } );
    } ) );
    const atlasMat = own( new MeshBasicMaterial( { map: atlas, toneMapped: false } ) );
    // two fixed plates per number, one above the axis (origin at its bottom centre) and one below the ticks (origin at its top centre),
    // and the same pair stepped sideways by each TAB_SHIFTS amount (railPlan, small displays: an every-100 number, and since round 5 an
    // every-50 one when that is what brings the count to 3): the frame loop shows at most one of them, nothing moves (V13 sees no
    // unregistered mover)
    const railLabels = majors.map( ( t, i ) => {
      const plate = ( dy, y, sx ) => {
        const geo = new PlaneGeometry( LW, LH ); geo.translate( sx * LW, dy, 0 );
        const u0 = ( i % COLS ) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - Math.floor( i / COLS ) / rows, v0 = v1 - 1 / rows;
        const uv = geo.attributes.uv; for ( let j = 0; j < uv.count; j++ ) { uv.setXY( j, uv.getX( j ) ? u1 : u0, uv.getY( j ) ? v1 : v0 ); }
        const m = noPick( mesh( geo, atlasMat, S, t.x, y, RAIL_Z + 11.4 ) ); m.name = 'railTab';
        // the printed ink in this plate's own frame, read by the scene-work rail probe (screen-space proof that no shown number is crossed)
        m.userData.ink = { x0: inkOf[ i ].x0 + sx * LW, x1: inkOf[ i ].x1 + sx * LW, y0: inkOf[ i ].y0 + dy - LH / 2, y1: inkOf[ i ].y1 + dy - LH / 2 };
        return m;
      };
      const steps = [ 0, ...TAB_SHIFTS ];
      return { plates: steps.map( sx => ( { sx, up: plate( LH / 2, TAB_Y, sx ), down: plate( -LH / 2, TAB_DOWN_TOP, sx ) } ) ), tick: t, ink: inkOf[ i ] };
    } );
    const railTabs = railLabels.map( r => ( { x: r.tick.x, cm: r.tick.cm, ink: r.ink } ) );
    let railObjectTickValue = 0;
    const railObjectTick = new Group(); railObjectTick.name = 'railObjectTick'; S.add( railObjectTick ); // shown with the object it reads (V13 row)
    kit.register( 'railObjectTick', railObjectTick, { anchor: [ 0, 0, 0 ], value: () => railObjectTickValue } );

    // ---- instanced stands (posts and carriers): their matrices never move, so the checks see no unregistered mover -------------------
    const poleCount = 24;
    const poles = kit.instances( own( new CylinderGeometry( 1, 1, 1, 12 ) ), mat.chrome, poleCount ); S.add( poles ); noPick( poles ); poles.userData.stand = true;
    const carriers = kit.instances( own( new BoxGeometry( 1, 1, 1 ) ), mat.dark, poleCount ); S.add( carriers ); noPick( carriers ); carriers.userData.stand = true;
    let nPoles = 0, nCarriers = 0;
    const poleRects = []; // this frame's posts as [ x, r, yTop ] (they hide the rail's number tabs behind them)
    const pole = ( x, yTop, z, r ) => { // a post from yTop down to the bench top
      if ( nPoles >= poleCount ) { return; }
      poleRects.push( [ x, r, yTop ] );
      const len = yTop + TABLE; kit.setInstance( poles, nPoles++, x, yTop - len / 2, z, r, len, r );
      if ( nCarriers < poleCount ) { kit.setInstance( carriers, nCarriers++, x, -TABLE + 5, z, 40, 10, Math.max( 8, r * 2 + 4 ) ); }
    };

    // ---- the optic: a lens or a plane mirror as a body of revolution about the optical axis, from PhET's own outline -----------------------
    const opticGroup = new Group(); opticGroup.name = 'optic'; S.add( opticGroup );
    const opticAnchor = [ 0, 0, 0 ];
    let opticKey = '', opticPoleTop = -100, opticPoleX = 0;
    const opticParts = [];
    const mirrorBody = isMirror ? phys( col.rubber.clone().lerp( col.negative, 0.25 ), { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25, side: DoubleSide } ) : null;
    function clearOptic() { for ( const o of opticParts ) { opticGroup.remove( o ); if ( o.geometry ) { o.geometry.dispose(); } } opticParts.length = 0; }
    const lathe = ( prof, segs ) => { const g = new LatheGeometry( prof.map( p => new Vector2( Math.max( p.r, 0 ), p.x ) ), segs ); g.rotateZ( -Math.PI / 2 ); return g; };
    const addPart = ( geo, m, order = 0 ) => { const o = new Mesh( geo, m ); o.renderOrder = order; opticGroup.add( o ); opticParts.push( o ); return o; };
    function buildOptic() {
      clearOptic();
      const node = kit.node( 'opticShape' );
      const segs = Math.max( 24, Math.round( 64 * detail() ) );
      let pts = sampleSegments( node.shape.subpaths[ 0 ].segments, 24 );
      const f0 = pts[ 0 ], fl = pts[ pts.length - 1 ];
      if ( Math.abs( f0.x - fl.x ) < 1e-9 && Math.abs( f0.y - fl.y ) < 1e-9 ) { pts = pts.slice( 0, -1 ); }
      const prof = thinProfile( upperProfile( pts ), 90 );
      const rim = rimExtent( prof );
      const first = prof.findIndex( p => p.r >= rim.r - 1e-6 );
      let last = first; prof.forEach( ( p, i ) => { if ( p.r >= rim.r - 1e-6 ) { last = i; } } );
      let xa, xb;
      if ( !isMirror ) {
        // ground-edge glass: the PhET outline pushed outwards by 2 px on each side, with a rim band between front and back
        const E = 2;
        const front = prof.slice( 0, first + 1 ).map( p => ( { r: p.r, x: p.x - E } ) );
        const back = prof.slice( last ).map( p => ( { r: p.r, x: p.x + E } ) );
        addPart( lathe( [ ...front, ...back ], segs ), glassMat, 3 );
        addPart( lathe( [ { r: rim.r, x: rim.front - E }, { r: rim.r, x: rim.back + E } ], segs ), mat.ground, 4 );
        xa = rim.front - E - 2.5; xb = rim.back + E + 2.5;
      }
      else {
        // plane mirror: the dark backing disc PhET outlines (x 0..10 behind the reflecting face), silvered on its front face
        addPart( lathe( prof, segs ), mirrorBody );
        addPart( lathe( prof.slice( 0, first + 1 ).map( p => ( { r: p.r, x: p.x - 0.4 } ) ), segs ), mat.mirrorSilver, 1 );
        xa = Math.min( rim.front, rim.back ) - 2; xb = Math.max( rim.front, rim.back ) + 12;
      }
      addPart( lathe( [ { r: rim.r + 0.6, x: xa }, { r: rim.r + 6, x: xa }, { r: rim.r + 6, x: xb }, { r: rim.r + 0.6, x: xb }, { r: rim.r + 0.6, x: xa } ], segs ), mat.satin );
      opticPoleX = ( xa + xb ) / 2; opticPoleTop = -( rim.r + 6 );
    }
    kit.register( 'optic', opticGroup, { anchor: opticAnchor } );

    // ---- annotations in the ray plane: optical axis, principal plane, F and 2F markers -----------------------------------------------
    const dashTex = own( canvasTexture( 16, 4, ( g, w, h ) => { g.clearRect( 0, 0, w, h ); g.fillStyle = hexOf( col.text.clone().lerp( col.surface, 0.35 ) ); g.fillRect( 0, 0, 10, h ); }, true ) );
    dashTex.magFilter = NearestFilter; dashTex.repeat.set( 12000 / 16, 1 );
    const axis = mesh( new PlaneGeometry( 12000, 2.4 ), own( new MeshBasicMaterial( { map: dashTex, transparent: true, depthWrite: false, toneMapped: false } ) ), S, 0, 0, -0.6 ); axis.renderOrder = 4; noPick( axis );
    const vplane = mesh( new PlaneGeometry( 5, 4000 ), own( new MeshBasicMaterial( { color: col.accent, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false } ) ), S, 0, 0, 0.2 ); vplane.renderOrder = 4; noPick( vplane );
    function marker( id, r, fill, dot ) {
      const g = new Group();
      mesh( new CircleGeometry( r, 28 ), own( new MeshBasicMaterial( { color: fill, toneMapped: false } ) ), g, 0, 0, 0.4 ).renderOrder = 5;
      mesh( new RingGeometry( r - 1.2, r, 28 ), own( new MeshBasicMaterial( { color: col.text, toneMapped: false } ) ), g, 0, 0, 0.5 ).renderOrder = 6;
      if ( dot ) { mesh( new CircleGeometry( 2, 12 ), own( new MeshBasicMaterial( { color: col.text, toneMapped: false } ) ), g, 0, 0, 0.6 ).renderOrder = 7; }
      g.traverse( noPick ); S.add( g ); kit.register( id, g, { anchor: [ 0, 0, 0 ] } );
      return g;
    }
    // F and 2F markers in PhET's own colours (GOColors focalPointFill / twoFPointFill), read from the 2D markers' circles
    const circleFill = name => {
      let found = null;
      // the fill is a ProfileColorProperty: getFillValue() gives its current Color
      const walk = n => { if ( found ) { return; } if ( typeof n.getRadius === 'function' && n.getRadius() > 3 && n.fill ) { found = typeof n.getFillValue === 'function' ? n.getFillValue() : n.fill; return; } for ( const c of n.children ) { walk( c ); } };
      walk( kit.node( name ) );
      try { if ( found && typeof found.toCSS === 'function' ) { return new Color().setStyle( found.toCSS() ); } if ( typeof found === 'string' ) { return new Color().setStyle( found ); } }
      catch { /* token colour below */ }
      return col.light.clone();
    };
    const fCol = circleFill( 'fF1' ), twoFCol = circleFill( 'fT1' );
    const mk = { focalL: marker( 'focalL', 7, fCol, true ), focalR: marker( 'focalR', 7, fCol, true ), twoFL: marker( 'twoFL', 5, twoFCol, false ), twoFR: marker( 'twoFR', 5, twoFCol, false ) };
    // the image pointer: a small flag on the axis where the thin-lens equation puts the image (derive.mjs imageDistance), lens screen
    const pointer = new Group();
    { const pm = own( new MeshBasicMaterial( { color: col.energy, toneMapped: false } ) );
      mesh( new CylinderGeometry( 0, 6, 12, 14 ), pm, pointer, 0, -14, 0.8 ).renderOrder = 8;
      mesh( new BoxGeometry( 1.6, 8, 0.6 ), pm, pointer, 0, -4, 0.8 ).renderOrder = 8; pointer.traverse( noPick ); }
    S.add( pointer );
    let pointerValue = 0;
    if ( !isMirror ) { kit.register( 'imagePointer', pointer, { anchor: [ 0, 0, 0 ], value: () => pointerValue } ); }

    // ---- rays: instanced thin cylinders (real: solid, virtual: dashed) read from the segments PhET draws ---------------------------------
    const RAY_MAX = 6000;
    const rayGeo = own( new CylinderGeometry( 1, 1, 1, 6, 1, true ) );
    // rays are drawn over the solids, as PhET draws its ray layer above the objects: a ray that crosses the pencil or penguin never looks cut
    const rayMats = [ col.text, col.positive ].map( c => own( new MeshBasicMaterial( { color: c, toneMapped: false, transparent: true, depthTest: false, depthWrite: false } ) ) );
    const rayMeshes = rayMats.map( m => { const r = kit.instances( rayGeo, m, RAY_MAX ); r.renderOrder = 9; noPick( r ); S.add( r ); return r; } );
    const rayCount = [ 0, 0 ];
    const rayM = new Matrix4(), rayUp = new Vector3( 0, 1, 0 ), rayDir = new Vector3(), rayPos = new Vector3(), rayS = new Vector3();
    const qTmp = new Mesh().quaternion;
    let raySig = '';
    const RAY_R = 1.25;       // radius of a real ray (a virtual ray's dashes: 0.95)
    const raySegs = [];       // every drawn ray segment this frame as [ ax, ay, bx, by ] (S frame, y up; the whole segment of a dashed one too): rail tab occluders
    function rayInstance( idx, ax, ay, bx, by, radius ) {
      const m = rayMeshes[ idx ]; if ( rayCount[ idx ] >= RAY_MAX ) { return; }
      rayDir.set( bx - ax, by - ay, 0 ); const len = rayDir.length(); if ( len < 1e-3 ) { return; }
      rayDir.divideScalar( len ); rayPos.set( ( ax + bx ) / 2, ( ay + by ) / 2, 0 ); rayS.set( radius, len, radius );
      rayM.compose( rayPos, qTmp.setFromUnitVectors( rayUp, rayDir ), rayS );
      m.setMatrixAt( rayCount[ idx ]++, rayM );
    }
    /** the ray nodes of the shown scene: [ node, colour 0/1, virtual ] */
    const rayNodes = type => {
      if ( type === 'arrow' ) { return [ [ 'aReal1', 0, false ], [ 'aVirt1', 0, true ], [ 'aReal2', 1, false ], [ 'aVirt2', 1, true ] ]; }
      if ( type === 'light' && !isMirror ) { return [ [ 'lReal1', 0, false ], [ 'lReal2', 1, false ] ]; }
      return [ [ 'fReal1', 0, false ], [ 'fReal2', 1, false ], [ 'fVirt1', 0, true ], [ 'fVirt2', 1, true ] ];
    };
    function drawRays( type ) {
      const list = rayNodes( type ).map( ( [ id, c, v ] ) => ( { node: kit.node( id ), c, v } ) );
      let sig = type;
      const lines = list.map( ( { node, c, v } ) => { const ls = isVis( node ) ? node.children : []; for ( const l of ls ) { sig += `|${l.x1},${l.y1},${l.x2},${l.y2}`; } return { ls, c, v }; } );
      if ( sig === raySig ) { return; }
      raySig = sig; rayCount[ 0 ] = 0; rayCount[ 1 ] = 0; raySegs.length = 0;
      for ( const { ls, c, v } of lines ) {
        for ( const l of ls ) {
          const ax = l.x1, ay = -l.y1, bx = l.x2, by = -l.y2;
          raySegs.push( [ ax, ay, bx, by ] );
          if ( !v ) { rayInstance( c, ax, ay, bx, by, RAY_R ); continue; }
          const L = Math.hypot( bx - ax, by - ay ), n = Math.max( 1, Math.min( 36, Math.floor( L / 7 ) ) ); // dashes: half the segment length is drawn
          for ( let k = 0; k < n; k++ ) { const t0 = k / n, t1 = ( k + 0.5 ) / n; rayInstance( c, ax + ( bx - ax ) * t0, ay + ( by - ay ) * t0, ax + ( bx - ax ) * t1, ay + ( by - ay ) * t1, 0.95 ); }
        }
      }
      rayMeshes.forEach( ( m, i ) => { m.count = rayCount[ i ]; m.instanceMatrix.needsUpdate = true; } );
    }

    // ---- drag cues: PhET's green arrows next to a grabbable object are part of what a press grabs, so they are drawn as a handle plate ----------
    const cueIcon = both => canvasTexture( 128, 128, ( g, w, h ) => {
      g.fillStyle = hexOf( col.surface ); g.fillRect( 0, 0, w, h );
      g.fillStyle = hexOf( col.forceA ); g.strokeStyle = hexOf( col.text ); g.lineWidth = 4; g.lineJoin = 'round';
      const arrow = ang => { g.save(); g.translate( w / 2, h / 2 ); g.rotate( ang ); g.beginPath(); g.moveTo( 52, 0 ); g.lineTo( 22, -24 ); g.lineTo( 22, -9 ); g.lineTo( 8, -9 ); g.lineTo( 8, 9 ); g.lineTo( 22, 9 ); g.lineTo( 22, 24 ); g.closePath(); g.fill(); g.stroke(); g.restore(); };
      arrow( 0 ); arrow( Math.PI ); if ( both ) { arrow( Math.PI / 2 ); arrow( -Math.PI / 2 ); }
    } );
    const cueTex = { both: own( cueIcon( true ) ), horizontal: own( cueIcon( false ) ) };
    const toScene = ( node, pt ) => { // a point of `node` in the scenes layer, as stage coordinates (y up)
      const p = sceneNode.getLocalToGlobalMatrix().inverted().timesVector2( node.getLocalToGlobalMatrix().timesVector2( pt ) ); return { x: p.x, y: -p.y };
    };
    function makeCue( nodeId, holder ) {
      const node = kit.node( nodeId );
      const g = new Group(); holder.add( g );
      const plate = mesh( new BoxGeometry( 1, 1, 3 ), mat.dark, g, 0, 0, -1.5 );
      const face = mesh( new PlaneGeometry( 1, 1 ), own( new MeshStandardMaterial( { map: cueTex.both, roughness: 0.6 } ) ), g, 0, 0, 0.05 );
      return { group: g, place( zAbs ) {
        const b = node.localBounds, c = toScene( node, b.center );
        g.visible = isVis( node );
        g.position.set( c.x - holder.position.x, c.y - holder.position.y, zAbs - holder.position.z );
        plate.scale.set( b.width + 6, b.height + 6, 1 ); face.scale.set( b.width + 4, b.height + 4, 1 );
        const both = b.height > 0.7 * b.width; if ( face.userData.both !== both ) { face.userData.both = both; face.material.map = both ? cueTex.both : cueTex.horizontal; face.material.needsUpdate = true; }
      } };
    }

    // ---- ghost (image) copies of materials: see-through, opacity set every frame from the model -----------------------------------------
    const ghostMats = []; // [ material, tag ]
    const ghostCopy = ( m, base, tag ) => { const c = m.clone(); c.transparent = true; c.depthWrite = false; c.opacity = base; ghostMats.push( [ c, tag ] ); disposables.push( c ); return c; };

    // ---- flat arrows (objects and ghost images) ---------------------------------------------------------------------------------------------
    const HEAD_W = 24, HEAD_H = 21, SHAFT_W = 16; // a blunt, stout arrow: what a press grabs (PhET's bounds plus 3 px) is what is seen
    const headShape = new Shape(); headShape.moveTo( -HEAD_W / 2, 0 ); headShape.lineTo( HEAD_W / 2, 0 ); headShape.lineTo( 5, HEAD_H ); headShape.lineTo( -5, HEAD_H ); headShape.closePath();
    function makeArrow( m, ghost ) {
      const g = new Group(), flip = new Group(); g.add( flip );
      const head = new Mesh( own( new ExtrudeGeometry( headShape, { depth: PLATE_D, bevelEnabled: false } ).translate( 0, 0, -PLATE_D / 2 ) ), m );
      const shaft = new Mesh( own( new BoxGeometry( 1, 1, PLATE_D ) ), m );
      flip.add( head, shaft );
      if ( ghost ) { g.traverse( noPick ); }
      return { group: g, flip, set( len ) {
        const hH = Math.min( HEAD_H, 0.5 * len ), sW = Math.min( SHAFT_W, 0.45 * len );
        head.scale.set( 1, hH / HEAD_H, 1 ); head.position.y = len / 2 - hH;
        shaft.scale.set( sW, len - hH, 1 ); shaft.position.y = -hH / 2;
      } };
    }
    const arrows = [];
    for ( const q of [ 1, 2 ] ) {
      const m = q === 1 ? mat.paintBlue : mat.paintRed;
      const obj = makeArrow( m, false ); obj.group.name = `arrowObj${q}`; S.add( obj.group ); obj.cue = makeCue( `aCue${q}`, obj.group );
      const img = makeArrow( ghostCopy( m, 0.5, 'arrow' ), true ); img.group.name = `arrowImg${q}`; S.add( img.group );
      arrows.push( { obj, img } );
      kit.register( `arrowObj${q}`, obj.group, { anchor: [ 0, 0, 0 ], draggable: true, node: `aObj${q}` } );
      kit.register( `arrowImg${q}`, img.group, { anchor: [ 0, 0, 0 ] } );
    }
    flag( 'arrowObj2On', () => arrows[ 1 ].obj.group.visible ); flag( 'arrowImg1On', () => arrows[ 0 ].img.group.visible ); flag( 'arrowImg2On', () => arrows[ 1 ].img.group.visible );

    // ---- the framed-object choices as solid objects on an object card ------------------------------------------------------------------------
    // Local frame: origin at the point of interest (the model position), x towards the optic, y up, z towards the viewer. The card is
    // PhET's picture rectangle (x +-34.25, y +50 .. -159); every solid part stays inside it, so the grab area and the seen object agree.
    const SEG = Math.max( 12, Math.round( 24 * detail() ) );
    const cyl = ( rt, rb, h, seg = SEG ) => new CylinderGeometry( rt, rb, h, seg );
    const yDown = ( top, h ) => top - h / 2; // centre of a part whose top is at `top`, height h, y up
    function shadowTexture( kind ) { // a soft contact shadow of the object on the card (key light from the upper left)
      return own( canvasTexture( 96, 280, ( g, w, h ) => {
        const kx = w / CARD.w, ky = h / CARD.h, X = x => w / 2 + x * kx, Y = y => ( 50 - y ) * ky;
        g.clearRect( 0, 0, w, h ); g.filter = 'blur(5px)'; g.fillStyle = withAlpha( col.text, 0.32 );
        if ( kind === 'pencil' ) { g.beginPath(); g.moveTo( X( 0 ), Y( 0 ) ); g.lineTo( X( 6.5 ), Y( -24 ) ); g.lineTo( X( 6.5 ), Y( -114 ) ); g.lineTo( X( -6.5 ), Y( -114 ) ); g.lineTo( X( -6.5 ), Y( -24 ) ); g.closePath(); g.fill(); }
        else if ( kind === 'penguin' ) { g.beginPath(); g.ellipse( X( 2 ), Y( -16 ), 15 * kx, 15 * ky, 0, 0, Math.PI * 2 ); g.fill(); g.beginPath(); g.ellipse( X( 0 ), Y( -82 ), 26 * kx, 58 * ky, 0, 0, Math.PI * 2 ); g.fill(); }
        else { g.beginPath(); for ( let i = 0; i < 10; i++ ) { const r = i % 2 ? 0.42 * STAR_R : STAR_R, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo( X( r * Math.cos( a ) ), Y( -STAR_R - r * Math.sin( a ) ) ); } g.closePath(); g.fill(); }
      } ) );
    }
    const STAR_R = 30;
    const starShape = new Shape();
    for ( let i = 0; i < 10; i++ ) { const r = i % 2 ? 0.42 * STAR_R : STAR_R, a = Math.PI / 2 + i * Math.PI / 5; const x = r * Math.cos( a ), y = -STAR_R + r * Math.sin( a ); if ( i ) { starShape.lineTo( x, y ); } else { starShape.moveTo( x, y ); } }
    starShape.closePath();
    /** One solid object of kind `kind` built from materials `M` (solid or ghost). @returns {Group} */
    function buildKind( kind, M ) {
      const g = new Group();
      if ( kind === 'pencil' ) {
        // hexagonal lacquered body with an edge towards the viewer, bare cedar cone, graphite point at the point of interest, brass ferrule, eraser
        mesh( cyl( 0, 1.7, 6 ), M.graphite, g, 0, yDown( 0, 6 ), 0 );
        mesh( cyl( 1.7, 5.6, 18 ), M.wood, g, 0, yDown( -6, 18 ), 0 );
        const body = mesh( cyl( 6.5, 6.5, 70, 6 ), M.lacquer, g, 0, yDown( -24, 70 ), 0 );
        body.userData.hex = true;
        mesh( cyl( 6.8, 6.8, 3, 6 ), M.lacquerDark, g, 0, yDown( -24, 3 ), 0 ); // the sharpening edge where the lacquer stops
        mesh( cyl( 6.9, 6.9, 10 ), M.ferrule, g, 0, yDown( -94, 10 ), 0 );
        for ( const y of [ -96.5, -101.5 ] ) { const t = mesh( new TorusGeometry( 6.9, 0.7, 6, SEG ), M.ferrule, g, 0, y, 0 ); t.rotation.x = Math.PI / 2; }
        mesh( new LatheGeometry( [ new Vector2( 0, -113 ), new Vector2( 4.8, -112.6 ), new Vector2( 6.1, -111.2 ), new Vector2( 6.3, -109.5 ), new Vector2( 6.3, -104 ), new Vector2( 0, -104 ) ], SEG ), M.eraser, g );
        // two spring clips: a band round the body and a foot to the card
        const BAND_R = 7.2;
        for ( const y of [ -40, -84 ] ) {
          const band = mesh( new TorusGeometry( BAND_R, 0.75, 6, SEG ), M.clamp, g, 0, y, 0 ); band.rotation.x = Math.PI / 2;
          mesh( new BoxGeometry( 5, 3, -BAND_R - CARD.front ), M.clamp, g, 0, y, ( CARD.front - BAND_R ) / 2 ); // from the card face to the band
        }
      }
      else if ( kind === 'penguin' ) {
        // a lacquered figurine facing the optic: egg body, head with its top at the point of interest, white front, orange beak and feet
        const Z = 0.55; // the figurine is a deep relief: rounded, but shallow enough to stand clear of the card
        const body = mesh( new LatheGeometry( [ [ 0, -141 ], [ 13, -139.5 ], [ 21, -131 ], [ 25.5, -114 ], [ 26.5, -92 ], [ 24.5, -66 ], [ 19.5, -44 ], [ 13, -30 ], [ 0, -24 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) ), SEG ), M.feather, g );
        body.material = M.penguinCoat; body.scale.z = Z;
        const head = mesh( new SphereGeometry( 15, SEG, Math.round( SEG * 0.75 ) ), M.feather, g, 2, -15, 0 ); head.scale.z = Z;
        const cheek = mesh( new SphereGeometry( 1, SEG, Math.round( SEG * 0.75 ) ), M.belly, g, 9, -21, 0 ); cheek.scale.set( 8.5, 8, 7 );
        const beak = mesh( cyl( 0, 3.6, 13 ), M.beak, g, 21.5, -15, 0 ); beak.rotation.z = -Math.PI / 2;
        const eye = mesh( new SphereGeometry( 2.1, 12, 8 ), M.graphite, g, 10, -10, 6.2 );
        eye.userData.small = true;
        const flipper = mesh( new SphereGeometry( 1, SEG, Math.round( SEG * 0.75 ) ), M.feather, g, -6, -74, 13.6 ); flipper.scale.set( 7, 31, 2.6 ); flipper.rotation.z = 0.22;
        for ( const z of [ -7, 7 ] ) { const foot = mesh( new SphereGeometry( 1, 14, 8 ), M.beak, g, 9, -141.5, z ); foot.scale.set( 11, 2.6, 5 ); }
        mesh( new BoxGeometry( 10, 60, -CARD.front - 10 ), M.clamp, g, -4, -86, ( CARD.front - 10 ) / 2 ); // stand-off to the card, hidden behind the body
      }
      else {
        // a gilded star, bevelled, top point at the point of interest, on a short stand-off
        const geo = new ExtrudeGeometry( starShape, { depth: 6, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.6, bevelSegments: 2, curveSegments: 4 } ).translate( 0, 0, -3 );
        geo.translate( 0, -1.6, 0 ); // the bevel grows the outline by 1.6: keep the top point on the point of interest
        mesh( geo, M.gold, g );
        mesh( cyl( 3, 3, -CARD.front - 5 ), M.clamp, g, 0, -STAR_R, ( CARD.front - 5 ) / 2 ).rotation.x = Math.PI / 2;
      }
      return g;
    }
    const KINDS = [ 'pencil', 'penguin', 'star' ];
    // the card: a rounded board with softened edges (the bevel stays inside PhET's rectangle: the outline is inset by the bevel size)
    const CARD_BEVEL = 1.6, CARD_R = 5;
    const cardGeo = () => {
      const w = CARD.w / 2 - CARD_BEVEL, h = CARD.h / 2 - CARD_BEVEL, r = CARD_R - CARD_BEVEL, sh = new Shape();
      sh.moveTo( -w + r, -h ); sh.lineTo( w - r, -h ); sh.quadraticCurveTo( w, -h, w, -h + r ); sh.lineTo( w, h - r ); sh.quadraticCurveTo( w, h, w - r, h );
      sh.lineTo( -w + r, h ); sh.quadraticCurveTo( -w, h, -w, h - r ); sh.lineTo( -w, -h + r ); sh.quadraticCurveTo( -w, -h, -w + r, -h );
      return new ExtrudeGeometry( sh, { depth: CARD.front - CARD.back - 2 * CARD_BEVEL, bevelEnabled: true, bevelThickness: CARD_BEVEL, bevelSize: CARD_BEVEL, bevelSegments: 3, curveSegments: 4 } ).translate( 0, 0, CARD_BEVEL );
    };
    /** the card, its clamp and the three objects (one shown at a time); `ghost` = the image copy */
    function makeSpecimen( ghost ) {
      const g = new Group(), body = new Group(); g.add( body );
      const M = {};
      for ( const [ k, m ] of Object.entries( objMat ) ) { M[ k ] = ghost ? ghostCopy( m, 0.5, 'pic' ) : m; }
      const cardD = CARD.back - CARD.front;
      const card = mesh( cardGeo(), M.card, body, 0, CARD.cy, CARD.back );
      card.renderOrder = ghost ? 1 : 0;
      // the card's clamp on its post (inside the picture rectangle, at its bottom edge)
      mesh( new BoxGeometry( 30, 10, -cardD + 8 ), M.clamp, body, 0, CARD.cy - CARD.h / 2 + 5, ( CARD.front + CARD.back ) / 2 );
      const kinds = {}, shadows = {};
      for ( const k of KINDS ) {
        kinds[ k ] = buildKind( k, M ); body.add( kinds[ k ] );
        const sm = own( new MeshBasicMaterial( { map: shadowTexture( k ), transparent: true, depthWrite: false, toneMapped: false } ) );
        if ( ghost ) { ghostMats.push( [ sm, 'shadow' ] ); }
        const sh = mesh( new PlaneGeometry( CARD.w, CARD.h ), sm, body, 4, CARD.cy - 4, CARD.front + 0.15 ); sh.renderOrder = ghost ? 2 : 1; noPick( sh );
        shadows[ k ] = sh;
      }
      if ( ghost ) { g.traverse( noPick ); for ( const k of KINDS ) { kinds[ k ].traverse( o => { if ( o.isMesh ) { o.renderOrder = 3; } } ); } }
      return { group: g, body, setKind( kind ) { for ( const k of KINDS ) { kinds[ k ].visible = k === kind; shadows[ k ].visible = k === kind; } } };
    }
    const specimen = makeSpecimen( false ); specimen.group.name = 'framedObj'; S.add( specimen.group );
    const specimenCue = makeCue( 'fCue', specimen.group );
    const specimenImg = makeSpecimen( true ); specimenImg.group.name = 'framedImg'; S.add( specimenImg.group );
    const specimenAnchor = [ 0, CARD.cy, 0 ], specimenImgAnchor = [ 0, CARD.cy, 0 ];
    kit.register( 'framedObj', specimen.group, { anchor: specimenAnchor, draggable: true, node: 'fObj' } );
    kit.register( 'framedImg', specimenImg.group, { anchor: specimenImgAnchor } );
    if ( !isMirror ) { flag( 'framedImgOn', () => specimenImg.group.visible ); }

    // ---- lamps and the projection screen (lens screen only) -------------------------------------------------------------------------------------
    const lamps = [];
    let screenGroup = null, screenTex = null, screenCtx = null, screenSpotSig = '', screenRect = null, screenCue = null, screenKnobY = 0;
    const screenAnchor = [ 0, 0, 0 ];
    const SCR = { w: 84, h: 268, texW: 170, texH: 536 };
    if ( !isMirror ) {
      const LW = 118, LH = 124;                                       // PhET light PNG, 0.5 cm per px, point of interest 62 px from the left and 40 from the top
      const lampCenter = [ LW / 2 - 62, -( LH / 2 - 40 ), 0 ];
      for ( const q of [ 1, 2 ] ) {
        const g = new Group(); g.name = `lamp${q}`;
        const slab = q === 1 ? -SLAB : 0;
        mesh( new BoxGeometry( LW, LH, PLATE_D ), mat.plastic, g, lampCenter[ 0 ], lampCenter[ 1 ], slab - 1.5 - PLATE_D / 2 );
        mesh( new BoxGeometry( LW - 10, LH - 10, 1.2 ), mat.dark, g, lampCenter[ 0 ], lampCenter[ 1 ], slab - 1.5 + 0.2 );
        for ( let i = 0; i < 4; i++ ) { mesh( new BoxGeometry( 38, 3.2, 1.4 ), mat.plastic, g, lampCenter[ 0 ] - 26, lampCenter[ 1 ] - 38 + i * 11, slab - 1.5 + 0.9 ); }
        mesh( new TorusGeometry( 15, 2.6, 10, 28 ), q === 1 ? mat.satin : mat.paintRed, g, 0, 0, slab - 1.0 );
        mesh( new CircleGeometry( 12.5, 24 ), q === 1 ? mat.emitter : mat.emitterRed, g, 0, 0, slab - 1.0 + 0.05 );
        g.userData = { slab, cue: makeCue( `lCue${q}`, g ) };
        S.add( g ); lamps.push( g );
        kit.register( `lamp${q}`, g, { anchor: lampCenter, draggable: true, node: `lObj${q}` } );
      }
      flag( 'lamp2On', () => lamps[ 1 ].visible );
      // projection screen: the parts PhET draws (white screen, roller case, bottom bar, cord and knob), turned towards the lens like PhET's
      // perspective drawing. The pieces take the bounds of the PhET nodes, so where a press grabs the screen is where it is seen.
      const art = kit.node( 'lScreenArt' );
      const ab = art.localBounds;
      screenRect = { minX: ab.minX, maxX: ab.maxX, minY: -ab.maxY, maxY: -ab.minY };
      screenGroup = new Group(); screenGroup.name = 'screen'; S.add( screenGroup ); screenCue = makeCue( 'lScreenCue', screenGroup );
      const turn = new Group(); turn.rotation.y = -( Math.PI / 2 - PROJ_PHI ); screenGroup.add( turn );
      const sn = Math.sin( PROJ_PHI );
      const part = ( b, m, depth, z ) => { const w = ( b.maxX - b.minX ) / sn; return mesh( new BoxGeometry( w, b.maxY - b.minY, depth ), m, turn, ( b.minX + b.maxX ) / 2 / sn, -( b.minY + b.maxY ) / 2, z ); };
      const kids = art.children; // cord, knob, top bar, bottom bar, screen (PhET ProjectionScreenNode)
      part( kids[ 2 ].bounds, mat.satin, 14, 2 ); part( kids[ 3 ].bounds, mat.satin, 10, 0 );
      { const c = kids[ 0 ].bounds; part( { minX: c.centerX - 1.5, maxX: c.centerX + 1.5, minY: c.minY, maxY: c.maxY }, mat.chrome, 3, 0 ); }
      { const kb = kids[ 1 ].bounds; mesh( new CylinderGeometry( kb.width / 2, kb.width / 2, 5, 18 ), mat.chrome, turn, kb.centerX / sn, -kb.centerY, 0 ).rotation.x = Math.PI / 2; screenKnobY = -kb.maxY; }
      const sw = SCR.w / 2, hl = 112, hr = 134;
      const trap = new Shape(); trap.moveTo( -sw / sn, hl ); trap.lineTo( sw / sn, hr ); trap.lineTo( sw / sn, -hr ); trap.lineTo( -sw / sn, -hl ); trap.closePath();
      screenTex = own( canvasTexture( SCR.texW, SCR.texH, () => {} ) );
      screenTex.repeat.set( 1 / ( 2 * sw / sn ), 1 / ( 2 * hr ) ); screenTex.offset.set( 0.5, 0.5 );
      screenCtx = screenTex.image.getContext( '2d' );
      const white = new Mesh( own( new ExtrudeGeometry( trap, { depth: 4, bevelEnabled: false } ) ), [ own( new MeshStandardMaterial( { map: screenTex, roughness: 0.8 } ) ), mat.dark ] ); white.position.z = -2; turn.add( white );
      kit.register( 'screen', screenGroup, { anchor: screenAnchor, draggable: true, node: 'lScreen' } );
    }
    function paintScreen( spots ) {
      const sig = JSON.stringify( spots );
      if ( sig === screenSpotSig ) { return; }
      screenSpotSig = sig;
      const g = screenCtx, w = SCR.texW, h = SCR.texH, kx = w / ( SCR.w / Math.sin( PROJ_PHI ) ), ky2 = h / SCR.h;
      g.fillStyle = hexOf( col.surface ); g.fillRect( 0, 0, w, h );
      g.save(); g.beginPath();
      { const ky = h / 268; g.moveTo( 0, h / 2 - 112 * ky ); g.lineTo( w, 0 ); g.lineTo( w, h ); g.lineTo( 0, h / 2 + 112 * ky ); g.closePath(); } g.clip();
      for ( const s of spots ) {
        if ( !s.on || s.intensity <= 0 ) { continue; }
        const x = w / 2, y = h / 2 - s.y * ky2, r = s.d; // a spot of diameter d cm has radius d px in the plate plane
        g.fillStyle = withAlpha( s.c === 0 ? col.light : col.positive, Math.min( 1, s.intensity ) ); g.beginPath(); g.ellipse( x, y, Math.max( 1, r * kx ), Math.max( 1, r * ky2 ), 0, 0, Math.PI * 2 ); g.fill();
        g.setLineDash( [ 6, 6 ] ); g.lineWidth = 1.5; g.strokeStyle = withAlpha( col.text, Math.min( 1, Math.max( 0, 1 - 4 * s.intensity ) ) ); g.stroke(); g.setLineDash( [] );
      }
      g.restore();
      screenTex.needsUpdate = true;
    }

    // ---- per-frame --------------------------------------------------------------------------------------------------------
    let lastKind = '';
    const ARROW_Z = -1.5 - PLATE_D / 2;
    const CARD_POST_Z = ( CARD.front + CARD.back ) / 2;

    return {
      update( k ) {
        const type = k.read( 'choiceType' ) || 'framed';
        const showA = type === 'arrow', showF = type === 'framed', showL = type === 'light' && !isMirror;
        const key = [ k.read( 'opticType' ), Math.round( ( k.read( 'opticDiameter' ) || 0 ) * 100 ), Math.round( ( k.read( 'opticRoc' ) || 0 ) * 100 ) ].join( '|' );
        if ( key !== opticKey ) { opticKey = key; buildOptic(); }
        { const b = kit.node( 'opticShape' ).localBounds; opticAnchor[ 0 ] = ( b.minX + b.maxX ) / 2; opticAnchor[ 1 ] = -( b.minY + b.maxY ) / 2; }
        if ( !isMirror ) { const lo = k.read( 'lensOpacity' ); glassMat.opacity = 0.14 + 0.36 * ( lo === null || lo === undefined ? 0.6 : lo ); }
        nPoles = 0; nCarriers = 0; poleRects.length = 0;
        pole( opticPoleX, opticPoleTop, 0, 4 );

        // annotations: the scene key of the nodes that carry their visibility
        const sk = showA ? 'a' : showL ? 'l' : 'f';
        axis.visible = isVis( k.node( `${sk}Axis` ) );
        vplane.visible = isVis( k.node( 'opticVLine' ) ) && k.read( 'raysType' ) === 'principal';
        const pts = { focalL: P( 'leftF' ), focalR: P( 'rightF' ), twoFL: P( 'left2F' ), twoFR: P( 'right2F' ) };
        const nodeOf = { focalL: `${sk}F1`, focalR: `${sk}F2`, twoFL: `${sk}T1`, twoFR: `${sk}T2` };
        for ( const id of Object.keys( mk ) ) { const p = pts[ id ]; mk[ id ].position.set( p.x, p.y, 0 ); mk[ id ].visible = isVis( k.node( nodeOf[ id ] ) ); }

        // arrows (object 2 is above object 1 in PhET, so it takes the front slab)
        arrows.forEach( ( a, i ) => {
          const q = i + 1, tip = P( `arrow${q}Pos` ), img = P( `arrowImg${q}Pos` );
          const slab = ( 1 - i ) * -SLAB, zc = slab + ARROW_Z;
          a.obj.set( Math.max( Math.abs( tip.y ), 1 ) ); a.obj.group.position.set( tip.x, tip.y / 2, zc ); a.obj.flip.rotation.z = tip.y < 0 ? Math.PI : 0; a.obj.cue.place( slab - 1.5 );
          a.obj.group.visible = showA && isVis( k.node( `aArrow${q}` ) );
          a.img.set( Math.max( Math.abs( img.y ), 1e-3 ) ); a.img.group.position.set( img.x, img.y / 2, GHOST_Z - i * SLAB ); a.img.flip.rotation.z = img.y < 0 ? Math.PI : 0;
          a.img.group.visible = showA && isVis( k.node( `aImg${q}` ) ) && Math.abs( img.x ) < 4000 && Math.abs( img.y ) < 4000;
          if ( a.obj.group.visible ) { pole( tip.x, 0, slab - 1.5 - PLATE_D - 2.5, 2.5 ); }
        } );

        // the solid object on its card, and its image
        const kind = k.read( 'choiceName' );
        if ( KINDS.includes( kind ) && kind !== lastKind ) { lastKind = kind; specimen.setKind( kind ); specimenImg.setKind( kind ); }
        const fp = P( 'framedPos' ), fi = P( 'framedImgPos' ), m = k.read( 'framedImgM' ) || 0;
        specimen.group.position.set( fp.x, fp.y, 0 );
        specimen.group.visible = showF; specimenCue.place( CARD.front + 2 );
        if ( showF ) { pole( fp.x, fp.y + CARD.cy - CARD.h / 2 - 0.5, CARD_POST_Z, 3 ); }
        specimenImg.group.position.set( fi.x, fi.y, 0 );
        specimenImg.body.scale.set( ...imageScale( m, isMirror ) );
        specimenImg.group.visible = showF && isVis( k.node( 'fImg' ) ) && Math.abs( fi.x ) < 4000 && Math.abs( fi.y ) < 4000;
        specimenImgAnchor[ 1 ] = CARD.cy * m; // the card centre of the image, which the body scale carries along
        // the opacity PhET gives the image (a virtual image is drawn fainter, as in PhET)
        const gop = k.read( 'framedImgOpacity' ), real = k.read( 'framedImgType' ) === 'real';
        const imgOp = ( gop === null ? 0.5 : gop ) * ( real ? 1 : 0.8 );
        for ( const [ mt, tag ] of ghostMats ) { if ( tag === 'pic' ) { mt.opacity = imgOp; } else if ( tag === 'shadow' ) { mt.opacity = 0.6 * imgOp; } }

        // lamps and screen
        if ( !isMirror ) {
          lamps.forEach( ( g, i ) => {
            const q = i + 1, p = P( `lamp${q}Pos` );
            g.position.set( p.x, p.y, 0 ); g.visible = showL && isVis( k.node( `lArt${q}` ) ); g.userData.cue.place( g.userData.slab - 1.5 );
            if ( g.visible ) { pole( p.x - 3, p.y - 22 - 62 - 0.5, g.userData.slab - 1.5 - PLATE_D - 2.5, 2.5 ); }
          } );
          const sp = P( 'screenPos' );
          screenGroup.position.set( sp.x, sp.y, 0 ); screenGroup.visible = showL; screenCue.place( 0 );
          screenAnchor[ 0 ] = ( screenRect.minX + screenRect.maxX ) / 2; screenAnchor[ 1 ] = ( screenRect.minY + screenRect.maxY ) / 2;
          if ( showL ) { pole( sp.x - 4, sp.y + screenKnobY - 0.5, 0, 3 ); }
          paintScreen( [ 1, 2 ].map( q => { const s = P( `spot${q}Pos` ), d = k.read( `spot${q}Diameter` ) || 0; return { c: q - 1, y: s.y - sp.y, d, intensity: k.read( `spot${q}Intensity` ) || 0, on: !!k.read( `spot${q}On` ) && isVis( k.node( `lSpot${q}` ) ) }; } ) );
        }

        // image pointer (lens): where the thin-lens equation puts the image on the axis
        if ( !isMirror ) {
          const b = imageDistance( k.read( 'opticF' ), k.read( 'framedObjDist' ) );
          pointerValue = Number.isFinite( b ) ? b : 0;
          pointer.visible = showF && Number.isFinite( b ) && Math.abs( b ) < 1500 && isVis( k.node( 'fImg' ) );
          if ( pointer.visible ) { pointer.position.set( b * LIGHT_PX, 0, 0 ); }
        }
        else { pointer.visible = false; }

        drawRays( type );

        // rail number tabs: readable size, taken away where something stands in front of them
        {
          const gm = sceneNode.getLocalToGlobalMatrix(), sc = Math.hypot( gm.m00(), gm.m10() ) || 1;
          const ls = Math.max( 1, 12 / ( LH * sc ) ), sparse = ls > 1.5;
          const covers = [];
          const nodeRect = ( name, e = 2 ) => {
            let n = null; try { n = kit.node( name ); } catch { return; }
            if ( !n || !isVis( n ) ) { return; }
            const b = sceneNode.globalToLocalBounds( n.globalBounds );
            if ( b.isFinite() ) { covers.push( [ b.minX - e, b.maxX + e, -b.maxY - e, -b.minY + e ] ); }
          };
          const occ = showF ? [ 'fObjArt', 'fImgArt' ] : showA ? [ 'aArrow1', 'aArrow2', 'aImgArrow1', 'aImgArrow2' ] : [ 'lArt1', 'lArt2', 'lScreenArt' ];
          for ( const n of [ ...occ, 'opticShape' ] ) { nodeRect( n ); }
          // the drag-cue plates stand in front too (makeCue: PhET's cue bounds + 3 on each side)
          for ( const n of showF ? [ 'fCue' ] : showA ? [ 'aCue1', 'aCue2' ] : [ 'lCue1', 'lCue2', 'lScreenCue' ] ) { nodeRect( n, 4 ); }
          for ( const [ x, r, yTop ] of poleRects ) { covers.push( [ x - r - 2, x + r + 2, -TABLE, yTop ] ); }
          // a tab goes above the axis, or, when something stands in front of that place or a ray crosses its printed number there,
          // below the ticks on the other side of the axis; only when both places are blocked is it taken away (geom.mjs placeTab, tested)
          // small display (every-100 numbers): when 2 or fewer would read inside the display, a crossed number steps sideways a few px or
          // the every-50 set is used (railPlan, tested), so at least 3 numbers read where the rays allow it
          const view = [ -gm.m02() / sc, ( kit.view.W - gm.m02() ) / sc ];
          // in 「고정」 a number whose plate the display's edge would cut is left out (a cut 「−250」 reads 「250」)
          const plan = railPlan( { tabs: railTabs, ls, w: LW, h: LH, upY: TAB_Y, downTop: TAB_DOWN_TOP, pad: RAY_R, covers, segs: raySegs, sparse, view, clip: k.mode === 'fixed' } );
          railLabels.forEach( ( { plates }, i ) => {
            const { at, shift } = plan[ i ];
            for ( const { sx, up, down } of plates ) {
              up.scale.set( ls, ls, 1 ); down.scale.set( ls, ls, 1 );
              up.visible = at === 'up' && sx === shift; down.visible = at === 'down' && sx === shift;
            }
          } );
          // the tick under the object's point of interest (V14 trend against the model's object distance)
          railObjectTick.visible = showF && isVis( k.node( 'fObjArt' ) );
          if ( fp ) { railObjectTickValue = TICKS.reduce( ( best, t ) => ( Math.abs( t.x - fp.x ) < Math.abs( best.x - fp.x ) ? t : best ) ).cm; }
        }
        poles.count = nPoles; carriers.count = nCarriers; poles.instanceMatrix.needsUpdate = true; carriers.instanceMatrix.needsUpdate = true;
        for ( const [ g, v ] of flags ) { g.visible = v(); }
        S.updateMatrixWorld( true );
      },
      dispose() {
        kit.scene.environment = prevEnv; kit.scene.environmentIntensity = prevEnvI;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        if ( envTarget ) { envTarget.dispose(); }
        clearOptic();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
