// geometric-optics (lens and mirror screens) as a real-time 3D optics lab. The frame follows PhET's scenes layer, so world units are
// PhET view px (2 px per cm, y up) and zoom, resize and the drawer's shrinking page move the 3D parts with the 2D layout. Read-only:
// positions, magnification, focal length, diameter, radius of curvature, ray segments and the outline of the lens or mirror all come
// from the model or from the PhET nodes that draw them; derive.mjs holds the one value the scene computes itself (the image pointer).
//
// Layout of the lab (z towards the viewer; the ray plane is z = 0, everything solid stays behind it or on its own stand):
//  - flat objects (arrows, lamps) each live in their own depth slab behind the ray plane, held by a pole that stands on the bench;
//  - the framed pictures and the projection screen are plates turned towards the lens (they cross z = 0 on their centre line);
//  - lens and mirror are bodies of revolution about the optical axis, read from the PhET outline, in a collar on a pole;
//  - rays, F / 2F markers, the optical axis and the principal plane are annotations drawn in the ray plane.
import {
  Group, Mesh, Color, Vector2, Matrix4, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, CylinderGeometry, BoxGeometry, CircleGeometry,
  RingGeometry, PlaneGeometry, SphereGeometry, LatheGeometry, ExtrudeGeometry, Shape, CanvasTexture, SRGBColorSpace, DoubleSide, BackSide, PMREMGenerator, PCFShadowMap,
  MathUtils, InstancedMesh, DynamicDrawUsage, RepeatWrapping, NearestFilter, LinearFilter, TorusGeometry, Box3, BufferGeometry, Float32BufferAttribute
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { imageDistance } from './derive.mjs';
import { sampleSegments, upperProfile, rimExtent, thinProfile, PICTURE, PICTURE_CENTER_BELOW_TIP, plateWidth, PENCIL, railNumbers, inkBox, inkOnPlane, railPlan, TAB_SHIFTS } from './geom.mjs';

const PHI = 40 * Math.PI / 180;          // angle between a turned plate's normal and the optical axis (the plate faces the lens, turned towards the viewer)
const YAW = Math.PI / 2 - PHI;           // rotation about the vertical that realises PHI
const TABLE = 760;                       // bench top this far below the optical axis (visible when the page is zoomed out)
const SLAB = 12;                         // depth of the slab one flat object owns (plate 5 + pole 5 + gaps)
const PLATE_D = 5;                       // thickness of flat plates
const GHOST_Z = -34;                     // ghost images (not solid) float behind the objects' slabs
const LIGHT_PX = 2;                      // PhET model-to-view scale
const POINTER_MIN_Y = -250;              // the image pointer stays on screen under a very large image
const EDGE = 1.8;                        // width of the ground edge drawn on a lens section's face (buildLensSection)
const SECTION_HALF_DEPTH = 6;          // half thickness (z) of a concave lens's section plate in 「고정」 (buildLensSection)

/** Twice the signed area of a closed outline { x, r } (positive = counter-clockwise with r up). */
const signedArea = pts => pts.reduce( ( s, p, i ) => { const q = pts[ ( i + 1 ) % pts.length ]; return s + p.x * q.r - q.x * p.r; }, 0 );

/** unit-length helpers */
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
    const screenIndex = kit.screenIndex;
    const isMirror = screenIndex === 1;
    const sceneNode = kit.node( 'scenes' );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const detail = () => kit.quality.detail;

    // ---- environment (reflections for glass, chrome and paint), light rig scaled for painted metal and glass ---------------
    const { renderer, scene: kitScene } = kit;
    const rig = [];
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    kitScene.environment = envTarget.texture;
    kitScene.environmentIntensity = 0.5;
    pm.dispose();
    for ( const l of Object.values( kit.lights ) ) {
      if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.35; }
      else if ( l.isDirectionalLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.55; }
    }

    // ---- materials (token colours only) ------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.16, envMapIntensity: 1.2 } ),
      satin: phys( col.metal, { metalness: 0.9, roughness: 0.38, envMapIntensity: 1 } ),
      dark: phys( col.rubber, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 } ),
      plastic: phys( col.plastic, { roughness: 0.5, clearcoat: 0.3 } ),
      board: phys( col.bottom.clone().lerp( col.surface, 0.35 ), { roughness: 0.85, metalness: 0 } ),
      tableTop: phys( col.plastic.clone().lerp( col.bottom, 0.4 ), { roughness: 0.6, clearcoat: 0.15 } ),
      paintBlue: phys( col.negative, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 } ),
      paintRed: phys( col.positive, { roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.8 } ),
      emitter: own( new MeshBasicMaterial( { color: col.light.clone().lerp( col.surface, 0.55 ), toneMapped: false } ) ),
      emitterRed: own( new MeshBasicMaterial( { color: col.positive.clone().lerp( col.surface, 0.5 ), toneMapped: false } ) ),
      mirrorSilver: phys( col.metal.clone().lerp( col.surface, 0.5 ), { metalness: 0.9, roughness: 0.08, side: DoubleSide, envMapIntensity: 1.6, emissive: col.metal, emissiveIntensity: 0.4 } ),
      ground: phys( col.glass.clone().lerp( col.surface, 0.5 ), { metalness: 0, roughness: 0.75, transparent: true, opacity: 0.85, side: DoubleSide, depthWrite: false } ),
      glassEdge: phys( col.glass.clone().lerp( col.text, 0.6 ), { metalness: 0, roughness: 0.35, clearcoat: 0.6, side: DoubleSide } )
    };
    const glassMat = phys( col.glass, { metalness: 0, roughness: 0.03, transparent: true, opacity: 0.3, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false } );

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

    // ---- studio: gradient sphere behind everything, an optical breadboard wall, the bench ------------------------------------
    // (no sky sphere: the wall covers the whole view and a full-screen sphere costs a third of the software-GL frame)
    // optical breadboard wall: a plain panel (a repeating hole texture over the whole view cost most of the software-GL frame) with a grid of screw holes as instances
    const wall = mesh( new PlaneGeometry( 30000, 9000 ), own( new MeshBasicMaterial( { color: mat.board.color, toneMapped: false } ) ), S, 0, 0, -210 );
    { const GX = 60, GY = 30, step = 40, n = ( 2 * GX + 1 ) * ( 2 * GY + 1 );
      const dots = kit.instances( own( new CircleGeometry( 2.6, 8 ) ), own( new MeshBasicMaterial( { color: col.text, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false } ) ), n );
      let i = 0; for ( let gx = -GX; gx <= GX; gx++ ) { for ( let gy = -GY; gy <= GY; gy++ ) { kit.setInstance( dots, i++, gx * step, gy * step, -209.5 ); } }
      dots.count = n; dots.renderOrder = -1; noPick( dots ); S.add( dots ); }
    noPick( wall );
    // bench top far below the axis (poles stand on it) with an aluminium front edge
    const table = mesh( new BoxGeometry( 14000, 40, 420 ), mat.tableTop, S, 0, -TABLE - 20, -5 ); noPick( table );
    const tableEdge = mesh( new BoxGeometry( 14000, 6, 8 ), mat.satin, S, 0, -TABLE + 3, 202 ); noPick( tableEdge );

    // graduated rail behind the apparatus at axis height: 10 cm ticks printed on the rail face (cm from the optic, 1 scene px = 0.5 cm),
    // a number every 50 cm on its own small printed tab (true minus sign, geom.mjs railNumbers). A tab that something stands in front of
    // (object picture, image, arrow, lamp, screen, optic, a drag-cue plate, a post) or whose printed number a ray crosses (the rays are drawn
    // over everything) moves below the ticks or is taken away rather than shown cut, so a half-hidden 「−150」 can never read 「150」
    // (geom.mjs placeTab / railPlan, tested; the rule of geometric-optics-basics). On a small display the tabs keep a readable size and
    // only every second one is used unless that leaves fewer than 3; in 「고정」 a tab the display's edge would cut is left out.
    // The tabs sit above the axis line and above the F / 2F markers, on the rail's upper band; the lower band is under the ticks
    // (the rail is 48 tall, axis at its middle).
    const RAIL_Z = -176, RAIL_H = 48, GRAD = 3000, SCALE_H = 18, TAB_Y = 7.5, TAB_DOWN_TOP = -9.5; // GRAD: graduated length each side, px
    mesh( new BoxGeometry( 12000, RAIL_H, 22 ), mat.satin, S, 0, 0, RAIL_Z );
    const scaleCol = col.surface.clone().lerp( col.metal, 0.25 );
    const scaleTex = canvasTexture( 2 * GRAD, SCALE_H, ( g, w, h ) => {
      g.fillStyle = hexOf( scaleCol ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hexOf( col.text );
      for ( let cm = -GRAD / LIGHT_PX; cm <= GRAD / LIGHT_PX; cm += 10 ) {
        const x = Math.round( cm * LIGHT_PX + GRAD ) + 0.5, major = cm % 50 === 0;
        g.lineWidth = major ? 1.6 : 1; g.beginPath(); g.moveTo( x, h ); g.lineTo( x, h - ( major ? 9 : 5 ) ); g.stroke();
      }
    } );
    own( scaleTex ); scaleTex.minFilter = NearestFilter; scaleTex.magFilter = NearestFilter; scaleTex.generateMipmaps = false;
    const scaleStrip = mesh( new PlaneGeometry( 2 * GRAD, SCALE_H ), own( new MeshBasicMaterial( { map: scaleTex, toneMapped: false } ) ), S, 0, 0, RAIL_Z + 11.2 ); noPick( scaleStrip );
    // number tabs: one atlas, plates per number (origin at the tab's bottom centre above the axis, top centre below the ticks)
    const LH = 12, LW = LH * 2.5, CELL_W = 80, CELL_H = 32, COLS = 8;
    const majors = railNumbers( GRAD / LIGHT_PX, 50, LIGHT_PX );
    const rows = Math.ceil( majors.length / COLS );
    // each number's printed ink, read back from the atlas pixels (geom.mjs inkBox / inkOnPlane, tab plane units at scale 1): a ray hides
    // a tab only when it crosses the printed number (minus sign included), not its blank plate
    const tabInk = [];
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
        tabInk[ i ] = inkOnPlane( inkBox( cell, CELL_W, CELL_H, [ cell[ 0 ], cell[ 1 ], cell[ 2 ] ] ), CELL_W, CELL_H, LW, LH ) ||
                     { x0: -LW / 2, x1: LW / 2, y0: 0, y1: LH };
      } );
    } ) );
    const atlasMat = own( new MeshBasicMaterial( { map: atlas, toneMapped: false } ) );
    // fixed plates per number, one above the axis and one below the ticks, and for an every-100 number the same pair stepped sideways by
    // each TAB_SHIFTS amount (railPlan, small displays): the frame loop shows at most one of them, nothing moves (V13 sees no unregistered mover)
    const railLabels = majors.map( ( t, i ) => {
      const plate = ( dy, y, sx ) => {
        const geo = new PlaneGeometry( LW, LH ); geo.translate( sx * LW, dy, 0 );
        const u0 = ( i % COLS ) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - Math.floor( i / COLS ) / rows, v0 = v1 - 1 / rows;
        const uv = geo.attributes.uv; for ( let j = 0; j < uv.count; j++ ) { uv.setXY( j, uv.getX( j ) ? u1 : u0, uv.getY( j ) ? v1 : v0 ); }
        const m = noPick( mesh( own( geo ), atlasMat, S, t.x, y, RAIL_Z + 11.4 ) ); m.name = 'railTab';
        // the printed ink in this plate's own frame, read by the scene-work rail probe (screen-space proof that no shown number is crossed)
        m.userData.ink = { x0: tabInk[ i ].x0 + sx * LW, x1: tabInk[ i ].x1 + sx * LW, y0: tabInk[ i ].y0 + dy - LH / 2, y1: tabInk[ i ].y1 + dy - LH / 2 };
        m.visible = false;
        return m;
      };
      const steps = t.cm % 100 === 0 ? [ 0, ...TAB_SHIFTS ] : [ 0 ];
      return { plates: steps.map( sx => ( { sx, up: plate( LH / 2, TAB_Y, sx ), down: plate( -LH / 2, TAB_DOWN_TOP, sx ) } ) ), tick: t, ink: tabInk[ i ] };
    } );
    const railTabs = railLabels.map( r => ( { x: r.tick.x, cm: r.tick.cm, ink: r.ink } ) );

    // ---- instanced stands (poles and carriers): their matrices never move, so the checks see no unregistered mover -------------------
    const poleCount = 24;
    const poles = kit.instances( own( new CylinderGeometry( 1, 1, 1, 12 ) ), mat.chrome, poleCount ); S.add( poles ); noPick( poles ); poles.userData.stand = true;
    const carriers = kit.instances( own( new BoxGeometry( 1, 1, 1 ) ), mat.dark, poleCount ); S.add( carriers ); noPick( carriers ); carriers.userData.stand = true;
    let nPoles = 0, nCarriers = 0;
    const poleRects = []; // this frame's poles as [ x, r, yTop ] (they hide the rail's number tabs behind them)
    const pole = ( x, yTop, z, r ) => { // a pole from yTop down to the bench top
      if ( nPoles >= poleCount ) { return; }
      poleRects.push( [ x, r, yTop ] );
      const len = yTop + TABLE; kit.setInstance( poles, nPoles++, x, yTop - len / 2, z, r, len, r );
      if ( nCarriers < poleCount ) { kit.setInstance( carriers, nCarriers++, x, -TABLE + 5, z, 40, 10, Math.max( 8, r * 2 + 4 ) ); }
    };

    // ---- the optic: a lens or mirror as a body of revolution about the optical axis, from PhET's own outline ---------------------------
    const opticGroup = new Group(); opticGroup.name = 'optic'; S.add( opticGroup );
    const opticAnchor = [ 0, 0, 0 ];
    let opticKey = '', opticPoleTop = -100, opticPoleX = 0;
    const opticParts = [];
    function clearOptic() { for ( const o of opticParts ) { opticGroup.remove( o ); if ( o.geometry ) { o.geometry.dispose(); } } opticParts.length = 0; }
    const lathe = ( prof, segs ) => { const g = new LatheGeometry( prof.map( p => new Vector2( Math.max( p.r, 0 ), p.x ) ), segs ); g.rotateZ( -Math.PI / 2 ); return g; };
    function buildOptic() {
      clearOptic();
      const node = kit.node( 'opticShape' );
      const segs = Math.max( 24, Math.round( 64 * detail() ) );
      let pts = sampleSegments( node.shape.subpaths[ 0 ].segments, 24 );
      const f0 = pts[ 0 ], fl = pts[ pts.length - 1 ];
      if ( Math.abs( f0.x - fl.x ) < 1e-9 && Math.abs( f0.y - fl.y ) < 1e-9 ) { pts = pts.slice( 0, -1 ); }
      let prof = thinProfile( upperProfile( pts ), 90 );
      const rim = rimExtent( prof );
      const first = prof.findIndex( p => p.r >= rim.r - 1e-6 );
      let last = first; prof.forEach( ( p, i ) => { if ( p.r >= rim.r - 1e-6 ) { last = i; } } );
      if ( !isMirror ) {
        // ground-edge glass: the PhET outline pushed outwards by 2 px on each side, with a rim band between front and back
        const E = 2;
        const front = prof.slice( 0, first + 1 ).map( p => ( { r: p.r, x: p.x - E } ) );
        const back = prof.slice( last ).map( p => ( { r: p.r, x: p.x + E } ) );
        const body = [ ...front, ...back ];
        const xa = rim.front - E - 2.5, xb = rim.back + E + 2.5;
        opticPoleX = ( xa + xb ) / 2; opticPoleTop = -( rim.r + 6 );
        // r3 (QA 2026-11-08): a lens thicker at its rim than on the axis (concave) seen straight from the front in 「고정」 showed only its
        // rim: the ground band and the collar, as wide as the rim is thick, covered the lens as an opaque chrome rectangle, and the hourglass
        // PhET draws (the section in the ray plane) was nowhere. In 「고정」 that lens is drawn as its section in the ray plane instead: PhET's
        // own outline (diameter and radius of curvature follow the sliders) as a clear glass plate with ground edges, the collar cut
        // through at the same plane (two clamps at the rim). 「돌려 보기」 shows the whole lens of revolution in its collar.
        if ( kit.mode === 'fixed' && rim.back - rim.front > prof[ prof.length - 1 ].x - prof[ 0 ].x + 0.5 ) { // rim thicker than the axis
          buildLensSection( body, rim, E, xa, xb );
          return;
        }
        const glass = new Mesh( lathe( body, segs ), glassMat ); glass.renderOrder = 3; glass.userData.noPick = false; opticGroup.add( glass ); opticParts.push( glass );
        const band = new Mesh( lathe( [ { r: rim.r, x: rim.front - E }, { r: rim.r, x: rim.back + E } ], segs ), mat.ground ); band.renderOrder = 4; opticGroup.add( band ); opticParts.push( band );
        const collar = new Mesh( lathe( [ { r: rim.r + 0.6, x: xa }, { r: rim.r + 6, x: xa }, { r: rim.r + 6, x: xb }, { r: rim.r + 0.6, x: xb }, { r: rim.r + 0.6, x: xa } ], segs ), mat.satin ); opticGroup.add( collar ); opticParts.push( collar );
      }
      else {
        const body = new Mesh( lathe( prof, segs ), phys( col.rubber.clone().lerp( col.negative, 0.25 ), { roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25, side: DoubleSide } ) ); opticGroup.add( body ); opticParts.push( body );
        const shell = new Mesh( lathe( prof.slice( 0, first + 1 ).map( p => ( { r: p.r, x: p.x - 0.4 } ) ), segs ), mat.mirrorSilver ); shell.renderOrder = 1; opticGroup.add( shell ); opticParts.push( shell );
        const xa = Math.min( rim.front, rim.back ) - 2, xb = Math.max( rim.front, rim.back ) + 12;
        const collar = new Mesh( lathe( [ { r: rim.r + 0.6, x: xa }, { r: rim.r + 6, x: xa }, { r: rim.r + 6, x: xb }, { r: rim.r + 0.6, x: xb }, { r: rim.r + 0.6, x: xa } ], segs ), mat.satin ); opticGroup.add( collar ); opticParts.push( collar );
        opticPoleX = ( xa + xb ) / 2; opticPoleTop = -( rim.r + 6 );
      }
    }
    /**
     * 「고정」 view of a lens thicker at the rim than on the axis: its section in the ray plane. `body` is the glass's upper profile { r, x }
     * (front edge from the axis to the rim, then the back edge back to the axis, already pushed out by E); mirrored about the axis it is
     * PhET's hourglass. A glass plate of that outline, its edge bevelled like ground glass, the collar cut through at the plate (two clamps).
     */
    function buildLensSection( body, rim, E, xa, xb ) {
      const B = 1.2, H = SECTION_HALF_DEPTH; // bevel (counted inside the outline: the plate is no larger than the lathe body), half depth
      const cx = ( rim.front + rim.back ) / 2, inset = p => ( { r: Math.max( 0, p.r - B ), x: p.x + ( p.x < cx ? B : -B ) } );
      const upper = body.map( inset ), lower = upper.slice( 1, -1 ).reverse().map( p => ( { r: -p.r, x: p.x } ) );
      const sh = new Shape();
      [ ...upper, ...lower ].forEach( ( p, i ) => ( i ? sh.lineTo( p.x, p.r ) : sh.moveTo( p.x, p.r ) ) );
      sh.closePath();
      const geo = new ExtrudeGeometry( sh, { depth: 2 * ( H - B ), bevelEnabled: true, bevelThickness: B, bevelSize: B, bevelSegments: 3, curveSegments: 1 } );
      geo.translate( 0, 0, -( H - B ) );
      const plate = new Mesh( geo, glassMat ); plate.renderOrder = 3; opticGroup.add( plate ); opticParts.push( plate );
      // the ground edge seen face-on: a band EDGE px wide just inside PhET's outline on the front face (where PhET strokes its outline)
      const ring = [ ...body, ...body.slice( 1, -1 ).reverse().map( p => ( { r: -p.r, x: p.x } ) ) ], n = ring.length, pos = [];
      const inward = i => { // unit normal into the outline at vertex i (average of the two edge normals), the outline runs clockwise
        const a = ring[ ( i - 1 + n ) % n ], b = ring[ i ], c = ring[ ( i + 1 ) % n ];
        const n1 = new Vector2( b.r - a.r, a.x - b.x ).normalize(), n2 = new Vector2( c.r - b.r, b.x - c.x ).normalize();
        const m = n1.add( n2 ); return m.lengthSq() > 1e-12 ? m.normalize() : new Vector2( 0, 0 );
      };
      const zf = H + 0.05, sign = signedArea( ring ) < 0 ? 1 : -1;
      const inner = ring.map( ( p, i ) => { const d = inward( i ).multiplyScalar( sign * EDGE ); return { x: p.x + d.x, r: p.r + d.y }; } );
      for ( let i = 0; i < n; i++ ) {
        const j = ( i + 1 ) % n, o0 = ring[ i ], o1 = ring[ j ], i0 = inner[ i ], i1 = inner[ j ];
        pos.push( o0.x, o0.r, zf, o1.x, o1.r, zf, i1.x, i1.r, zf, o0.x, o0.r, zf, i1.x, i1.r, zf, i0.x, i0.r, zf );
      }
      const eg = new BufferGeometry(); eg.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); eg.computeVertexNormals();
      const edge = new Mesh( eg, mat.glassEdge ); edge.renderOrder = 4; opticGroup.add( edge ); opticParts.push( edge );
      for ( const sgn of [ 1, -1 ] ) { // the collar cut through at the plate: a round clamp above and below the rim
        const clamp = new Mesh( new CylinderGeometry( 2.7, 2.7, xb - xa, 20 ).rotateZ( Math.PI / 2 ), mat.satin );
        clamp.position.set( ( xa + xb ) / 2, sgn * ( rim.r + 3.3 ), 0 ); opticGroup.add( clamp ); opticParts.push( clamp );
      }
    }
    kit.register( 'optic', opticGroup, { anchor: opticAnchor } );
    kit.onMode( () => { opticKey = ''; } ); // the lens section (「고정」) and the whole lens (「돌려 보기」) are different builds

    // ---- annotations in the ray plane: optical axis, principal plane, F and 2F markers -----------------------------------------------
    const dashTex = canvasTexture( 16, 4, ( g, w, h ) => { g.clearRect( 0, 0, w, h ); g.fillStyle = hexOf( col.text.clone().lerp( col.surface, 0.35 ) ); g.fillRect( 0, 0, 10, h ); } , true );
    dashTex.magFilter = NearestFilter; dashTex.repeat.set( 12000 / 16, 1 );
    const axis = mesh( new PlaneGeometry( 12000, 2.4 ), own( new MeshBasicMaterial( { map: dashTex, transparent: true, depthWrite: false, toneMapped: false } ) ), S, 0, 0, -0.6 ); axis.renderOrder = 4; noPick( axis );
    const vplane = mesh( new PlaneGeometry( 5, 4000 ), own( new MeshBasicMaterial( { color: col.accent, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false } ) ), S, 0, 0, 0.2 ); vplane.renderOrder = 4; noPick( vplane );
    function marker( id, r, fill, dot ) {
      const g = new Group();
      const disc = mesh( new CircleGeometry( r, 28 ), own( new MeshBasicMaterial( { color: fill, toneMapped: false } ) ), g, 0, 0, 0.4 ); disc.renderOrder = 5;
      const ring = mesh( new RingGeometry( r - 1.2, r, 28 ), own( new MeshBasicMaterial( { color: col.text, toneMapped: false } ) ), g, 0, 0, 0.5 ); ring.renderOrder = 6;
      if ( dot ) { mesh( new CircleGeometry( 2, 12 ), own( new MeshBasicMaterial( { color: col.text, toneMapped: false } ) ), g, 0, 0, 0.6 ).renderOrder = 7; }
      g.traverse( noPick ); S.add( g ); kit.register( id, g, { anchor: [ 0, 0, 0 ] } );
      return g;
    }
    const mk = {
      focalL: marker( 'focalL', 7, col.light.clone().lerp( col.surface, 0.1 ), true ), focalR: marker( 'focalR', 7, col.light.clone().lerp( col.surface, 0.1 ), true ),
      twoFL: marker( 'twoFL', 5, col.light.clone().lerp( col.surface, 0.1 ), false ), twoFR: marker( 'twoFR', 5, col.light.clone().lerp( col.surface, 0.1 ), false )
    };
    // the image pointer: a small flag on the axis where the thin-lens / mirror equation puts the image (derive.mjs imageDistance)
    const pointer = new Group();
    { const cone = mesh( new CylinderGeometry( 0, 6, 12, 14 ), own( new MeshBasicMaterial( { color: col.energy, toneMapped: false } ) ), pointer, 0, -14, 0.8 ); cone.renderOrder = 8;
      mesh( new BoxGeometry( 1.6, 8, 0.6 ), own( new MeshBasicMaterial( { color: col.energy, toneMapped: false } ) ), pointer, 0, -4, 0.8 ).renderOrder = 8; pointer.traverse( noPick ); }
    S.add( pointer );
    let pointerValue = 0;
    if ( !isMirror ) { kit.register( 'imagePointer', pointer, { anchor: [ 0, 0, 0 ], value: () => pointerValue } ); }

    // ---- rays: instanced thin cylinders (real: solid, virtual: dashed) read from the segments PhET draws ---------------------------------
    const RAY_MAX = 6000;
    const rayGeo = own( new CylinderGeometry( 1, 1, 1, 6, 1, true ) );
    const rayMats = [ own( new MeshBasicMaterial( { color: col.text, toneMapped: false } ) ), own( new MeshBasicMaterial( { color: col.positive, toneMapped: false } ) ) ];
    const rayMeshes = rayMats.map( m => { const r = kit.instances( rayGeo, m, RAY_MAX ); r.renderOrder = 9; noPick( r ); S.add( r ); return r; } );
    const rayCount = [ 0, 0 ];
    const rayM = new Matrix4(), rayUp = new Vector3( 0, 1, 0 ), rayDir = new Vector3(), rayPos = new Vector3(), rayS = new Vector3();
    let raySig = '';
    const RAY_R = 1.25;       // radius of a real ray (a virtual ray's dashes: 0.95)
    const raySegs = [];       // every drawn ray segment this frame as [ ax, ay, bx, by ] (S frame, y up; the whole segment of a dashed one too): rail tab occluders
    function rayInstance( idx, ax, ay, bx, by, radius ) {
      const m = rayMeshes[ idx ]; if ( rayCount[ idx ] >= RAY_MAX ) { return; }
      rayDir.set( bx - ax, by - ay, 0 ); const len = rayDir.length(); if ( len < 1e-3 ) { return; }
      rayDir.divideScalar( len ); rayPos.set( ( ax + bx ) / 2, ( ay + by ) / 2, 0 ); rayS.set( radius, len, radius );
      rayM.compose( rayPos, qFrom( rayUp, rayDir ), rayS );
      m.setMatrixAt( rayCount[ idx ]++, rayM );
    }
    const qTmp = new Mesh().quaternion;
    const qFrom = ( a, b ) => qTmp.setFromUnitVectors( a, b );
    /** the ray nodes of the shown scene: [ node, colour 0/1, virtual ] */
    const rayNodes = type => {
      if ( type === 'arrow' ) { return [ [ 'aReal1', 0, false ], [ 'aVirt1', 0, true ], [ 'aReal2', 1, false ], [ 'aVirt2', 1, true ] ]; }
      if ( type === 'light' && !isMirror ) { return [ [ 'lReal1', 0, false ], [ 'lReal2', 1, false ] ]; }
      return [ [ 'fReal1', 0, false ], [ 'fReal2', 1, false ], [ 'fVirt1', 0, true ], [ 'fVirt2', 1, true ] ];
    };
    function drawRays( type ) {
      const list = rayNodes( type ).map( ( [ id, c, v ] ) => ( { node: kit.node( id ), c, v } ) );
      let sig = type;
      const lines = list.map( ( { node, c, v } ) => { const on = isVis( node ); const ls = on ? node.children : []; for ( const l of ls ) { sig += `|${l.x1},${l.y1},${l.x2},${l.y2}`; } return { ls, c, v }; } );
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

    // ---- drag cues: PhET's green arrows next to a grabbable object are part of what a press grabs, so they are drawn as a handle plate in 3D ----------------------------------
    const cueIcon = both => canvasTexture( 128, 128, ( g, w, h ) => {
      g.fillStyle = hexOf( col.surface ); g.fillRect( 0, 0, w, h );
      g.fillStyle = hexOf( col.forceA ); g.strokeStyle = hexOf( col.text ); g.lineWidth = 4; g.lineJoin = 'round';
      const arrow = ( ang ) => { g.save(); g.translate( w / 2, h / 2 ); g.rotate( ang ); g.beginPath(); g.moveTo( 52, 0 ); g.lineTo( 22, -24 ); g.lineTo( 22, -9 ); g.lineTo( 8, -9 ); g.lineTo( 8, 9 ); g.lineTo( 22, 9 ); g.lineTo( 22, 24 ); g.closePath(); g.fill(); g.stroke(); g.restore(); };
      arrow( 0 ); arrow( Math.PI ); if ( both ) { arrow( Math.PI / 2 ); arrow( -Math.PI / 2 ); }
    } );
    const cueTex = { both: own( cueIcon( true ) ), horizontal: own( cueIcon( false ) ) };
    const toScene = ( node, pt ) => { // a point of `node` in the scenes layer, as stage coordinates (y up)
      const p = sceneNode.getLocalToGlobalMatrix().inverted().timesVector2( node.getLocalToGlobalMatrix().timesVector2( pt ) ); return { x: p.x, y: -p.y };
    };
    function makeCue( nodeId, holder ) {
      const node = kit.node( nodeId );
      const g = new Group(); g.userData.cueNode = node; holder.add( g );
      const plate = mesh( new BoxGeometry( 1, 1, 3 ), mat.dark, g, 0, 0, -1.5 );
      const face = mesh( new PlaneGeometry( 1, 1 ), own( new MeshStandardMaterial( { map: cueTex.both, roughness: 0.6 } ) ), g, 0, 0, 0.05 );
      return { group: g, place( zAbs ) {
        const b = node.localBounds, c = toScene( node, b.center ), size = [ b.width + 6, b.height + 6 ];
        g.visible = isVis( node );
        g.position.set( c.x - holder.position.x, c.y - holder.position.y, zAbs - holder.position.z );
        plate.scale.set( size[ 0 ], size[ 1 ], 1 ); face.scale.set( size[ 0 ] - 2, size[ 1 ] - 2, 1 );
        const both = b.height > 0.7 * b.width; if ( face.userData.both !== both ) { face.userData.both = both; face.material.map = both ? cueTex.both : cueTex.horizontal; face.material.needsUpdate = true; }
      } };
    }

    // ---- flat arrows (objects and ghost images) ---------------------------------------------------------------------------------------------
    const HEAD_W = 24, HEAD_H = 21, SHAFT_W = 16; // a blunt, stout arrow: what a press grabs (PhET's bounds plus 3 px) is what is seen
    const headShape = new Shape(); headShape.moveTo( -HEAD_W / 2, 0 ); headShape.lineTo( HEAD_W / 2, 0 ); headShape.lineTo( 5, HEAD_H ); headShape.lineTo( -5, HEAD_H ); headShape.closePath();
    const ghostMats = []; // [ material, base opacity ] updated every frame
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
    const ghostCopy = ( m, base, tag = '' ) => { const c = m.clone(); c.transparent = true; c.depthWrite = false; c.opacity = base; ghostMats.push( [ c, base, tag ] ); disposables.push( c ); return c; };
    const arrows = [];
    for ( const q of [ 1, 2 ] ) {
      const m = q === 1 ? mat.paintBlue : mat.paintRed;
      const obj = makeArrow( m, false ); obj.group.name = `arrowObj${q}`; S.add( obj.group ); obj.cue = makeCue( `aCue${q}`, obj.group );
      const img = makeArrow( ghostCopy( m, 0.5 ), true ); img.group.name = `arrowImg${q}`; S.add( img.group );
      arrows.push( { obj, img } );
      kit.register( `arrowObj${q}`, obj.group, { anchor: [ 0, 0, 0 ], draggable: true, node: `aObj${q}` } );
      kit.register( `arrowImg${q}`, img.group, { anchor: [ 0, 0, 0 ] } );
    }
    flag( 'arrowObj2On', () => arrows[ 1 ].obj.group.visible ); flag( 'arrowImg1On', () => arrows[ 0 ].img.group.visible ); flag( 'arrowImg2On', () => arrows[ 1 ].img.group.visible );

    // ---- framed pictures: a plate turned towards the lens; pencil / penguin / star painted on the canvas ---------------------------------------
    // plate width so the turned plate's whole silhouette (face + its thickness seen edge-on) is PhET's picture width, height, frame border (plate px)
    const PW = plateWidth( PICTURE.w - ( PLATE_D + 1 ) * Math.cos( PHI ), PHI ), PH = PICTURE.h, PB = 7;
    const ART_W = 214, ART_H = 418;                                                // canvas texels (2 per plate px)
    const tipY = PICTURE.tipFromTop * 2;
    const arts = {};
    const inkOf = c => hexOf( c );
    function artTexture( kind ) {
      if ( arts[ kind ] ) { return arts[ kind ]; }
      arts[ kind ] = own( canvasTexture( ART_W, ART_H, ( g, w, h ) => {
        const sky = col.water.clone().lerp( col.surface, 0.62 );
        g.fillStyle = inkOf( sky ); g.fillRect( 0, 0, w, h );
        const cx = w / 2;
        if ( kind === 'penguin' ) {
          g.fillStyle = inkOf( col.surface.clone().lerp( col.water, 0.15 ) ); g.beginPath(); g.ellipse( cx, h - 20, 100, 26, 0, 0, Math.PI * 2 ); g.fill();
          g.fillStyle = inkOf( col.rubber ); g.beginPath(); g.ellipse( cx, tipY + 150, 54, 150, 0, 0, Math.PI * 2 ); g.fill();     // body
          g.beginPath(); g.ellipse( cx + 6, tipY + 34, 32, 36, 0, 0, Math.PI * 2 ); g.fill();                                  // head, top at the point of interest
          g.fillStyle = inkOf( col.surface ); g.beginPath(); g.ellipse( cx + 14, tipY + 170, 36, 118, 0, 0, Math.PI * 2 ); g.fill(); // belly
          g.fillStyle = inkOf( col.energy ); g.beginPath(); g.moveTo( cx + 34, tipY + 30 ); g.lineTo( cx + 78, tipY + 42 ); g.lineTo( cx + 34, tipY + 52 ); g.closePath(); g.fill();
          g.beginPath(); g.ellipse( cx + 8, tipY + 296, 34, 9, 0, 0, Math.PI * 2 ); g.fill();
          g.fillStyle = inkOf( col.surface ); g.beginPath(); g.arc( cx + 20, tipY + 28, 4.5, 0, Math.PI * 2 ); g.fill();
        }
        else if ( kind === 'star' ) {
          const R = 100, cy = tipY + R; g.fillStyle = inkOf( col.light ); g.strokeStyle = inkOf( col.energy ); g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
          for ( let i = 0; i < 10; i++ ) { const r = i % 2 ? R * 0.42 : R, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo( cx + r * Math.cos( a ), cy + r * Math.sin( a ) ); }
          g.closePath(); g.fill(); g.stroke();
        }
        else { // pencil, sharp end up: the tip is the point of interest. Every length is PhET's own pencil (geom.mjs PENCIL, PNG pixels):
          // rows map 1:1 (ART_H texels = 418 PNG rows); a PNG column is 0.5 view px, so 0.5 / sin(PHI) plate px on the turned plate, at ART_W / PW texels per plate px
          const ky = h / 418, kx = ( w / PW ) * 0.5 / Math.sin( PHI ), Y = r => r * ky, hw = PENCIL.halfWidth * kx, gw = PENCIL.graphiteHalf * kx;
          const yTip = Y( PENCIL.tip ), yG = Y( PENCIL.graphite ), yC = Y( PENCIL.cone ), yW = Y( PENCIL.wood ), yB = Y( PENCIL.body ), yF = Y( PENCIL.ferrule ), yE = Y( PENCIL.end );
          g.fillStyle = inkOf( col.insulator ); g.beginPath(); g.moveTo( cx, yTip ); g.lineTo( cx + hw, yC ); g.lineTo( cx + hw, yW ); g.lineTo( cx - hw, yW ); g.lineTo( cx - hw, yC ); g.closePath(); g.fill(); // sharpened wood
          g.fillStyle = inkOf( col.rubber ); g.beginPath(); g.moveTo( cx, yTip ); g.lineTo( cx + gw, yG ); g.lineTo( cx - gw, yG ); g.closePath(); g.fill();                                    // graphite
          g.fillStyle = inkOf( col.energy ); g.fillRect( cx - hw, yW, 2 * hw, yB - yW );
          const sw = 2 * hw / 6; g.fillStyle = inkOf( col.energy.clone().lerp( col.rubber, 0.3 ) ); for ( const k of [ 0, 2, 4 ] ) { g.fillRect( cx - hw + k * sw, yW, sw, yB - yW ); }
          g.fillStyle = inkOf( col.metal ); g.fillRect( cx - hw, yB, 2 * hw, yF - yB );
          const er = Math.min( hw, ( yE - yF ) * 0.6 ); // eraser: straight, then a rounded end
          g.fillStyle = inkOf( col.positive.clone().lerp( col.surface, 0.35 ) ); g.beginPath(); g.moveTo( cx - hw, yF ); g.lineTo( cx + hw, yF ); g.lineTo( cx + hw, yE - er ); g.quadraticCurveTo( cx + hw, yE, cx, yE ); g.quadraticCurveTo( cx - hw, yE, cx - hw, yE - er ); g.closePath(); g.fill();
        }
      } ) );
      return arts[ kind ];
    }
    function makePicture( ghostBase ) {
      const g = new Group(), plate = new Group(); g.add( plate );
      const frameM = ghostBase ? ghostCopy( mat.satin, ghostBase, 'pic' ) : mat.satin, backM = ghostBase ? ghostCopy( mat.dark, ghostBase, 'pic' ) : mat.dark;
      const artM = own( new MeshStandardMaterial( { map: artTexture( 'pencil' ), roughness: 0.5, metalness: 0 } ) );
      if ( ghostBase ) { artM.transparent = true; artM.depthWrite = false; artM.opacity = ghostBase; ghostMats.push( [ artM, ghostBase, 'pic' ] ); }
      const ox = 0, oy = -PICTURE_CENTER_BELOW_TIP;
      const bar = ( w, h, x, y ) => mesh( new BoxGeometry( w, h, PLATE_D + 1 ), frameM, plate, ox + x, oy + y, 0 );
      bar( PW, PB, 0, PH / 2 - PB / 2 ); bar( PW, PB, 0, -PH / 2 + PB / 2 ); bar( PB, PH - 2 * PB, -PW / 2 + PB / 2, 0 ); bar( PB, PH - 2 * PB, PW / 2 - PB / 2, 0 );
      mesh( new BoxGeometry( PW - 2 * PB + 0.4, PH - 2 * PB + 0.4, 1.4 ), backM, plate, ox, oy, -PLATE_D / 2 + 0.2 );
      const canvasPlane = mesh( new PlaneGeometry( PW - 2 * PB, PH - 2 * PB ), artM, plate, ox, oy, -PLATE_D / 2 + 1.0 );
      const tex = map => { artM.map = map; artM.needsUpdate = true; };
      // the canvas shows the inner window of the full-plate drawing
      canvasPlane.geometry.attributes.uv.array.forEach( ( v, i, a ) => { a[ i ] = i % 2 ? ( PB + ( PH - 2 * PB ) * v ) / PH : ( PB + ( PW - 2 * PB ) * v ) / PW; } );
      canvasPlane.geometry.attributes.uv.needsUpdate = true;
      if ( ghostBase ) { g.traverse( noPick ); }
      return { group: g, plate, setArt( kind ) { tex( artTexture( kind ) ); } };
    }
    const picture = makePicture( 0 ); picture.group.name = 'framedObj'; S.add( picture.group ); const pictureCue = makeCue( 'fCue', picture.group );
    const pictureImg = makePicture( 0.6 ); pictureImg.group.name = 'framedImg'; S.add( pictureImg.group );
    const pictureAnchor = [ 0, -PICTURE_CENTER_BELOW_TIP, 0 ], pictureImgAnchor = [ 0, -PICTURE_CENTER_BELOW_TIP, 0 ];
    kit.register( 'framedObj', picture.group, { anchor: pictureAnchor, draggable: true, node: 'fObj' } );
    kit.register( 'framedImg', pictureImg.group, { anchor: pictureImgAnchor } );
    if ( !isMirror ) { flag( 'framedImgOn', () => pictureImg.group.visible ); }
    // the drawn size of the picture and its image in CSS px (world units), for the V13 width / height rows against PhET's own image nodes
    const sizeBox = new Box3();
    const sizeOf = ( obj, axis ) => () => { obj.updateWorldMatrix( true, true ); sizeBox.setFromObject( obj ); return sizeBox.max[ axis ] - sizeBox.min[ axis ]; };
    const sizeRow = ( id, obj, axis ) => { const g = new Group(); g.name = id; S.add( g ); kit.register( id, g, { anchor: [ 0, 0, 0 ], value: sizeOf( obj, axis ) } ); };
    sizeRow( 'framedObjW', picture.plate, 'x' ); sizeRow( 'framedObjH', picture.plate, 'y' ); sizeRow( 'framedImgW', pictureImg.plate, 'x' ); sizeRow( 'framedImgH', pictureImg.plate, 'y' );

    // ---- lamps and the projection screen (lens screen only) -------------------------------------------------------------------------------------
    const lamps = [];
    let screenGroup = null, screenTex = null, screenCtx = null, screenSpotSig = '';
    const SCR = { w: 84, h: 268, texW: 170, texH: 536 };
    let screenRect = null, screenAnchor = [ 0, 0, 0 ], screenCue = null, screenKnobY = 0;
    if ( !isMirror ) {
      const LW = 118, LH = 124;                                       // PhET light PNG, 0.5 cm per px, point of interest 62 px from the left and 40 from the top
      const lampCenter = [ LW / 2 - 62, -( LH / 2 - 40 ), 0 ];
      for ( const q of [ 1, 2 ] ) {
        const g = new Group(); g.name = `lamp${q}`;
        const slab = q === 1 ? -SLAB : 0;
        const accent = q === 1 ? mat.satin : mat.paintRed;
        const body = mesh( new BoxGeometry( LW, LH, PLATE_D ), mat.plastic, g, lampCenter[ 0 ], lampCenter[ 1 ], slab - 1.5 - PLATE_D / 2 );
        mesh( new BoxGeometry( LW - 10, LH - 10, 1.2 ), mat.dark, g, lampCenter[ 0 ], lampCenter[ 1 ], slab - 1.5 + 0.2 );
        for ( let i = 0; i < 4; i++ ) { mesh( new BoxGeometry( 38, 3.2, 1.4 ), mat.plastic, g, lampCenter[ 0 ] - 26, lampCenter[ 1 ] - 38 + i * 11, slab - 1.5 + 0.9 ); }
        const ring = mesh( new TorusGeometry( 15, 2.6, 10, 28 ), accent, g, 0, 0, slab - 1.0 );
        const lens = mesh( new CircleGeometry( 12.5, 24 ), q === 1 ? mat.emitter : mat.emitterRed, g, 0, 0, slab - 1.0 + 0.05 );
        g.userData = { slab, ring, lens, base: slab, cue: makeCue( `lCue${q}`, g ) };
        S.add( g ); lamps.push( g );
        kit.register( `lamp${q}`, g, { anchor: lampCenter, draggable: true, node: `lObj${q}` } );
      }
      flag( 'lamp2On', () => lamps[ 1 ].visible );
      // projection screen: the parts PhET draws (white screen, roller case, bottom bar, cord and knob), turned towards the lens. The pieces take the bounds of the
      // PhET nodes, so the place where a press grabs the screen is the place where the 3D screen is seen.
      const art = kit.node( 'lScreenArt' );
      const ab = art.localBounds;
      screenRect = { minX: ab.minX, maxX: ab.maxX, minY: -ab.maxY, maxY: -ab.minY }; // stage coordinates relative to the screen position
      screenGroup = new Group(); screenGroup.name = 'screen'; S.add( screenGroup ); screenCue = makeCue( 'lScreenCue', screenGroup );
      const turn = new Group(); turn.rotation.y = -YAW; screenGroup.add( turn );
      const sn = Math.sin( PHI );
      const part = ( b, m, depth, z ) => { const w = ( b.maxX - b.minX ) / sn; return mesh( new BoxGeometry( w, b.maxY - b.minY, depth ), m, turn, ( b.minX + b.maxX ) / 2 / sn, -( b.minY + b.maxY ) / 2, z ); };
      const kids = art.children; // cord, knob, top bar, bottom bar, screen (PhET ProjectionScreenNode)
      part( kids[ 2 ].bounds, mat.satin, 14, 2 ); part( kids[ 3 ].bounds, mat.satin, 10, 0 );
      { const c = kids[ 0 ].bounds; part( { minX: c.centerX - 1.5, maxX: c.centerX + 1.5, minY: c.minY, maxY: c.maxY }, mat.chrome, 3, 0 ); }
      { const kb = kids[ 1 ].bounds; mesh( new CylinderGeometry( kb.width / 2, kb.width / 2, 5, 18 ), mat.chrome, turn, kb.centerX / sn, -kb.centerY, 0 ).rotation.x = Math.PI / 2; screenKnobY = -kb.maxY; }
      // white screen: PhET's trapezoid (the far, left edge shorter), carrying the light spots
      const sw = SCR.w / 2, hl = 112, hr = 134;
      const trap = new Shape(); trap.moveTo( -sw / sn, hl ); trap.lineTo( sw / sn, hr ); trap.lineTo( sw / sn, -hr ); trap.lineTo( -sw / sn, -hl ); trap.closePath();
      screenTex = own( canvasTexture( SCR.texW, SCR.texH, () => {} ) );
      screenTex.repeat.set( 1 / ( 2 * sw / sn ), 1 / ( 2 * hr ) ); screenTex.offset.set( 0.5, 0.5 );
      screenCtx = screenTex.image.getContext( '2d' );
      const whiteGeo = own( new ExtrudeGeometry( trap, { depth: 4, bevelEnabled: false } ) );
      const white = new Mesh( whiteGeo, [ own( new MeshStandardMaterial( { map: screenTex, roughness: 0.8 } ) ), mat.dark ] ); white.position.z = -2; turn.add( white );
      kit.register( 'screen', screenGroup, { anchor: screenAnchor, draggable: true, node: 'lScreen' } );
    }
    function paintScreen( spots ) {
      const sig = JSON.stringify( spots );
      if ( sig === screenSpotSig ) { return; }
      screenSpotSig = sig;
      const g = screenCtx, w = SCR.texW, h = SCR.texH, kx = w / ( SCR.w / Math.sin( PHI ) ), ky2 = h / SCR.h;
      g.fillStyle = hexOf( col.surface ); g.fillRect( 0, 0, w, h );
      g.save(); g.beginPath(); // clip to the trapezoid (far left edge 112 px half-height, near right edge 134)
      { const ky = h / 268; g.moveTo( 0, h / 2 - 112 * ky ); g.lineTo( w, 0 ); g.lineTo( w, h ); g.lineTo( 0, h / 2 + 112 * ky ); g.closePath(); } g.clip();
      for ( const s of spots ) {
        if ( !s.on || s.intensity <= 0 ) { continue; }
        const x = w / 2, y = h / 2 - s.y * ky2, r = s.d; // a spot of diameter d cm has radius d px in the plate plane
        const base = s.c === 0 ? col.light : col.positive;
        g.fillStyle = withAlpha( base, Math.min( 1, s.intensity ) ); g.beginPath(); g.ellipse( x, y, Math.max( 1, r * kx ), Math.max( 1, r * ky2 ), 0, 0, Math.PI * 2 ); g.fill();
        g.setLineDash( [ 6, 6 ] ); g.lineWidth = 1.5; g.strokeStyle = withAlpha( col.text, Math.min( 1, Math.max( 0, 1 - 4 * s.intensity ) ) ); g.stroke(); g.setLineDash( [] );
      }
      g.restore();
      screenTex.needsUpdate = true;
    }

    // ---- per-frame --------------------------------------------------------------------------------------------------------
    let lastArt = '';
    const ARROW_Z = -1.5 - PLATE_D / 2;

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

        // scene key of the nodes that carry visibility for the annotations
        const sk = showA ? 'a' : showL ? 'l' : 'f';
        axis.visible = isVis( k.node( `${sk}Axis` ) );
        vplane.visible = isVis( k.node( 'opticVLine' ) ) && k.read( 'raysType' ) === 'principal';
        const pts = { focalL: P( 'leftF' ), focalR: P( 'rightF' ), twoFL: P( 'left2F' ), twoFR: P( 'right2F' ) };
        const nodeOf = { focalL: `${sk}F1`, focalR: `${sk}F2`, twoFL: `${sk}T1`, twoFR: `${sk}T2` };
        for ( const id of Object.keys( mk ) ) { const p = pts[ id ]; mk[ id ].position.set( p.x, p.y, 0 ); mk[ id ].visible = isVis( k.node( nodeOf[ id ] ) ); }

        // arrows
        arrows.forEach( ( a, i ) => {
          const q = i + 1, tip = P( `arrow${q}Pos` ), img = P( `arrowImg${q}Pos` );
          const slab = ( 1 - i ) * -SLAB, zc = slab + ARROW_Z;  // object 2 is above object 1 in PhET, so it takes the front slab
          const len = Math.max( Math.abs( tip.y ), 1 );
          a.obj.set( len ); a.obj.group.position.set( tip.x, tip.y / 2, zc ); a.obj.flip.rotation.z = tip.y < 0 ? Math.PI : 0; a.obj.cue.place( slab - 1.5 );
          a.obj.group.visible = showA && isVis( k.node( `aArrow${q}` ) );
          const ilen = Math.max( Math.abs( img.y ), 1e-3 );
          a.img.set( ilen ); a.img.group.position.set( img.x, img.y / 2, GHOST_Z - i * SLAB ); a.img.flip.rotation.z = img.y < 0 ? Math.PI : 0;
          a.img.group.visible = showA && isVis( k.node( `aImg${q}` ) ) && Math.abs( img.x ) < 4000 && Math.abs( img.y ) < 4000;
          if ( a.obj.group.visible ) { pole( tip.x, 0 + ( tip.y < 0 ? 0 : 0 ), slab - 1.5 - PLATE_D - 2.5, 2.5 ); }
        } );
        // framed picture and its image
        const choice = k.read( 'choiceName' ) || 'pencil';
        if ( choice !== lastArt ) { lastArt = choice; picture.setArt( choice ); pictureImg.setArt( choice ); }
        const fp = P( 'framedPos' ), fi = P( 'framedImgPos' ), m = k.read( 'framedImgM' ) || 0;
        picture.group.position.set( fp.x, fp.y, 0 ); picture.group.children[ 0 ].rotation.y = YAW;
        picture.group.visible = showF; pictureCue.place( -2 );
        if ( showF ) { pole( fp.x, fp.y - PICTURE_CENTER_BELOW_TIP - PH / 2 - 0.5, 0, 3 ); }
        const faceImg = fi.x < 0 ? 1 : -1;    // faces the optic (the lens/mirror is at x = 0)
        pictureImg.group.position.set( fi.x, fi.y, 0 );
        pictureImg.group.children[ 0 ].rotation.set( 0, faceImg * YAW, m < 0 ? Math.PI : 0, 'YXZ' );
        pictureImg.group.scale.setScalar( Math.max( Math.abs( m ), 1e-3 ) );
        pictureImg.group.visible = showF && isVis( k.node( 'fImg' ) ) && Math.abs( fi.x ) < 4000 && Math.abs( fi.y ) < 4000;
        pictureImgAnchor[ 1 ] = -PICTURE_CENTER_BELOW_TIP * ( m < 0 ? -1 : 1 ); // the group is scaled by |m| itself
        // the opacity PhET gives the picture image
        const gop = k.read( 'framedImgOpacity' ), real = k.read( 'framedImgType' ) === 'real';
        const imgOp = ( gop === null ? 0.5 : gop ) * ( real ? 1 : 0.8 );
        for ( const [ mt, , tag ] of ghostMats ) { if ( tag === 'pic' ) { mt.opacity = imgOp; } }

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
          const sc = sp.y;
          paintScreen( [ 1, 2 ].map( q => { const s = P( `spot${q}Pos` ), d = k.read( `spot${q}Diameter` ) || 0; return { c: q - 1, y: s.y - sc, d, intensity: k.read( `spot${q}Intensity` ) || 0, on: !!k.read( `spot${q}On` ) && isVis( k.node( `lSpot${q}` ) ) }; } ) );
        }

        // image pointer: where the thin-lens / mirror equation puts the image on the axis
        const f = k.read( 'opticF' ), a = k.read( 'framedObjDist' );
        const b = imageDistance( f, a );
        pointerValue = Number.isFinite( b ) ? b : 0;
        const sign = isMirror ? -1 : 1;
        pointer.visible = !isMirror && showF && Number.isFinite( b ) && Math.abs( b ) < 1500 && isVis( k.node( 'fImg' ) );
        if ( pointer.visible ) {
          // under the image's frame, pointing up at it (on the axis it sat inside the faint image and read as part of the pencil); same x: the equation's image distance
          const am = Math.max( Math.abs( m ), 1e-3 ), frameBottom = fi.y + ( m < 0 ? 1 : -1 ) * PICTURE_CENTER_BELOW_TIP * am - PH / 2 * am;
          pointer.position.set( sign * b * LIGHT_PX, Math.max( frameBottom - 4, POINTER_MIN_Y ), 0 );
        }

        drawRays( type );

        // rail number tabs: readable size; above the axis, below the ticks, or taken away (geom.mjs railPlan / placeTab, tested)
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
          const occ = showF ? [ 'fObjArt', 'fImgArt' ] : showA ? [ 'aArrow1', 'aArrow2', 'aImgArrow1', 'aImgArrow2' ] : showL ? [ 'lArt1', 'lArt2', 'lScreenArt' ] : [];
          for ( const n of [ ...occ, 'opticShape' ] ) { nodeRect( n ); }
          // (the turned picture plates match PhET's art node in drawn width and height: V13 framedObjW/H rows.) The 3D parts that reach past
          // PhET's art: the drag-cue plates (PhET's cue bounds + 3 on each side) and the poles
          for ( const n of showF ? [ 'fCue' ] : showA ? [ 'aCue1', 'aCue2' ] : showL ? [ 'lCue1', 'lCue2', 'lScreenCue' ] : [] ) { nodeRect( n, 4 ); }
          for ( const [ x, r, yTop ] of poleRects ) { covers.push( [ x - r - 2, x + r + 2, -TABLE, yTop ] ); }
          const view = [ -gm.m02() / sc, ( kit.view.W - gm.m02() ) / sc ];
          const plan = railPlan( { tabs: railTabs, ls, w: LW, h: LH, upY: TAB_Y, downTop: TAB_DOWN_TOP, pad: RAY_R, covers, segs: raySegs, sparse, view, clip: k.mode === 'fixed' } );
          railLabels.forEach( ( { plates }, i ) => {
            const { at, shift } = plan[ i ];
            for ( const { sx, up, down } of plates ) {
              up.scale.set( ls, ls, 1 ); down.scale.set( ls, ls, 1 );
              up.visible = at === 'up' && sx === shift; down.visible = at === 'down' && sx === shift;
            }
          } );
        }
        poles.count = nPoles; carriers.count = nCarriers; poles.instanceMatrix.needsUpdate = true; carriers.instanceMatrix.needsUpdate = true;
        for ( const [ g, v ] of flags ) { g.visible = v(); }
        S.updateMatrixWorld( true );
      },
      dispose() {
        kitScene.environment = null; for ( const [ l, v ] of rig ) { l.intensity = v; } renderer.shadowMap.type = PCFShadowMap;
        envTarget.dispose();
        clearOptic();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
        for ( const t of Object.values( arts ) ) { t.dispose(); }
      }
    };
  }
};
