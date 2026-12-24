// atomic-interactions as a real-time 3D view (one screen, 원자간 상호작용). FIXED 3D ONLY (truth.json orbit "none"): the distance
// between the atoms and the potential graph are readings in the plane, so the view never turns. The camera is orthographic, so
// depth never moves or scales anything: every ball lies exactly on PhET's circle and every arrow on PhET's arrow.
// World units are layout px (y up inside each frame); everything follows a 2D node (kit.follow) or is read from the model
// (kit.read). Read-only: the scene never writes the model.
//   - atoms: glossy balls centred on PhET's circles, sized by derive.drawnAtomRadius (the ratio of the two model radii, scaled so
//     the balls only touch at PhET's drag limit 0.9 sigma: PhET's own 1.25x circles overlap even at the potential minimum, the 3D
//     balls never do; 「개념도」 label), in PhET's atom colour (read from the 2D circle's gradient, so it matches the atom names in the
//     control panel); a steel push pin holds the fixed atom where PhET draws its pin picture (updatePushPinPosition). The movable
//     atom's hidden 2D node is grabbed by the ball's own outline (kit pickArea), not by PhET's larger circle.
//   - force arrows: derive.forceArrows of the model's attractiveForce / repulsiveForce, shown for the model's force display mode, in
//     the colours of PhET's own arrows (the legend in the 힘 box uses the same colours).
// Kept as PhET 2D on purpose: the potential graph with its marker, the pointing hand (it carries input: dragging it moves the atom),
// the panels, the time controls and the reset button.
// Depth lanes (layout px; the PhET model is a line, depth is a drawing choice), front to back: movable atom's arrows, the movable
// atom (|z| <= its radius, it is what the user drags), the fixed atom's arrows, the push pin, the fixed atom, the backdrop. PhET
// draws the movable atom over the fixed atom and the fixed atom's arrows, the same order. The lanes follow the radii every frame.
import {
  Group, Mesh, Color, Vector3, MeshPhysicalMaterial, MeshBasicMaterial, CylinderGeometry, ConeGeometry, SphereGeometry, PlaneGeometry,
  LatheGeometry, Vector2, CanvasTexture, SRGBColorSpace, PMREMGenerator
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { drawnAtomRadius, forceArrows, ARROW } from './derive.mjs';

const GAP = 3;                         // px between neighbouring lanes
const HEAD_R = ARROW.headWidth / 2;    // widest arrow part (radius)
const PIN = { rise: 22, len: 27, tilt: new Vector3( -15, 17, 16 ).normalize() }; // pin: max height above the ball's front, length, direction tip -> head
/** Atom ball paint (r3 colour fit, see ballMat): light compensation (linear factor on PhET's colour), clear coat, specular, reflections. */
const ATOM_PAINT = { gain: 0.55, clearcoat: 0.3, specular: 0.05, env: 0.6 };
// force arrows painted to land on PhET's arrow (r4, measured on the O–O pair in components mode: PhET draws each arrow in its fill at
// node opacity 0.7, the near pair's arrows over each other; the 3D shaft's median colour within 8/255 of PhET's on both sides): a matt
// paint (a glossy sheen added up to 57/255 of white to PhET's magenta and orange), not tone-mapped, the key light's over-exposure taken
// back by gain (an albedo factor), and PhET's own node opacity
const ARROW_PAINT = { gain: 0.62, roughness: 0.8, specular: 0.1, env: 0.05 };
const WALL_Z = -460;                   // backdrop (behind the deepest fixed atom: radius 78 + lanes)

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const luminance = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A scenery paint (Color, Property of one, CSS string, or a gradient: its first stop) as a three.js colour, or null. */
function paintColor( p ) {
  let v = p;
  if ( v && typeof v === 'object' && v.stops && v.stops.length ) { v = v.stops[ 0 ].color; }
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  // scenery colours are sRGB bytes: without the colour space three.js would take them as linear and lift them (r3: oxygen 255,85,0 drew as 255,156,0)
  if ( v && typeof v === 'object' && v.r !== undefined ) { return new Color().setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ); }
  if ( typeof v === 'string' ) { const c = new Color(); try { c.setStyle( v ); return c; } catch ( e ) { return null; } }
  return null;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      positive: C( T.physics.positive ), metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ),
      text: C( T.text ), line: C( T.line ), canvasDark: C( T.canvasDark ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      forceA: C( T.physics.forceA ), forceB: C( T.physics.forceB ), energy: C( T.physics.energy ), neutron: C( T.physics.neutron )
    };
    const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- reflections and light rig (restored on dispose) ----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights || {};
    let envTarget = null;
    const rig = [];
    let shadowBias = null;
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.55;
      pm.dispose();
      // the kit's PCF shadows are kept (VSM's blur passes cost more than the small pin and arrow shadows are worth in software GL)
      for ( const l of [ lights.ambient, lights.key, lights.fill ] ) { if ( l ) { rig.push( [ l, l.intensity, l.position.clone() ] ); } }
      if ( lights.ambient ) { lights.ambient.intensity *= 0.35; }
      if ( lights.fill ) { lights.fill.intensity *= 0.5; }
      if ( lights.key ) {
        lights.key.intensity *= 0.95; lights.key.position.set( -0.4, 0.65, 1 ).multiplyScalar( 600 );
        if ( lights.key.shadow ) { shadowBias = lights.key.shadow.bias; lights.key.shadow.bias = -0.0006; }
      }
    }

    // ---- materials ----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    // atom balls are painted to land on PhET's atom colour (r3, measured: median ball pixel within 15/255 of PhET's circle colour): not tone-mapped
    // (the tone curve pulls a bright saturated red-orange toward pale orange), the key light's over-exposure taken back by ATOM_PAINT.gain
    // (applied in tint), and only a thin clear coat (a strong one greys the whole ball through the sRGB curve) that keeps the highlights
    const ballMat = () => phys( col.neutron.clone(), { metalness: 0, roughness: 0.2, clearcoat: ATOM_PAINT.clearcoat, clearcoatRoughness: 0.08, specularIntensity: ATOM_PAINT.specular,
      envMapIntensity: ATOM_PAINT.env, toneMapped: false } );
    // c: PhET's fill colour; node: the PhET arrow node, whose opacity (times the fill's own alpha) is the paint's opacity
    const arrowMat = ( c, node ) => {
      const fill = node && node.fill, alpha = fill && typeof fill === 'object' && Number.isFinite( fill.a ) ? Math.min( 1, Math.max( 0, fill.a ) ) : 1;
      const opacity = ( node && Number.isFinite( node.opacity ) ? node.opacity : 1 ) * alpha;
      return phys( c.multiplyScalar( ARROW_PAINT.gain ), { metalness: 0, roughness: ARROW_PAINT.roughness, specularIntensity: ARROW_PAINT.specular, envMapIntensity: ARROW_PAINT.env,
        toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 } );
    };
    const mat = {
      steel: phys( col.metal, { metalness: 1, roughness: 0.18, envMapIntensity: 1.2 } ),
      pinHead: phys( col.positive, { metalness: 0, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.12 } ),
      // PhET's arrow colours (the 힘 legend shows the same), token colours only as a fallback
      attractive: arrowMat( paintColor( kit.node( 'fixedAttr' ).fill ) || col.forceB.clone(), kit.node( 'fixedAttr' ) ),
      repulsive: arrowMat( paintColor( kit.node( 'fixedRep' ).fill ) || col.energy.clone(), kit.node( 'fixedRep' ) ),
      total: arrowMat( paintColor( kit.node( 'fixedTotal' ).fill ) || col.forceA.clone(), kit.node( 'fixedTotal' ) )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // ---- frames: a root that follows a 2D node, with a y-up child (layout px) -------------------------------------------
    const frame = nodeId => { const root = new Group(); root.name = nodeId; kit.follow( root, nodeId ); const flat = new Group(); flat.scale.set( 1, -1, 1 ); root.add( flat ); return { root, flat }; };

    // ---- backdrop: a dark studio wall with a soft pool of light behind the atoms (light wall in projector mode) -----------
    const lay = frame( 'view' );
    const wallMat = own( new MeshBasicMaterial( { toneMapped: false } ) );
    const wall = new Mesh( own( new PlaneGeometry( 9000, 5400 ) ), wallMat );
    wall.position.set( 300, -330, WALL_Z ); wall.userData.noPick = true; wall.renderOrder = -9; lay.flat.add( wall );
    let darkStudio = null;
    const setStudio = dark => {
      if ( dark === darkStudio ) { return; }
      darkStudio = dark;
      const edge = dark ? col.canvasDark.clone().multiplyScalar( 0.55 ) : col.bottom;
      const centre = dark ? col.canvasDark.clone().lerp( col.line, 0.1 ) : col.top;
      if ( wallMat.map ) { wallMat.map.dispose(); }
      // the pool is centred on the atoms (layout 300, 330): texture u = 0.5 there; 9000 x 5400 px wall, pool radius ~ 700 px
      wallMat.map = canvasTexture( 512, 308, ( g, w, h ) => {
        g.fillStyle = hex( edge ); g.fillRect( 0, 0, w, h );
        const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w * 0.085 );
        gr.addColorStop( 0, withAlpha( centre, 1 ) ); gr.addColorStop( 0.6, withAlpha( centre, 0.45 ) ); gr.addColorStop( 1, withAlpha( centre, 0 ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } );
      wallMat.needsUpdate = true;
    };
    disposables.push( { dispose: () => { if ( wallMat.map ) { wallMat.map.dispose(); } } } );
    const isDarkScreen = () => { const c = paintColor( kit.node( 'xLabel' ).fill ); return c ? luminance( c ) > 0.5 : true; }; // white axis label = dark screen
    setStudio( isDarkScreen() );

    // ---- atoms ----------------------------------------------------------------------------------------------------------
    const sphereGeo = own( new SphereGeometry( 1, 72, 54 ) );
    const makeAtom = ( nodeId, circleId ) => {
      const f = frame( nodeId );
      const lane = new Group(); f.flat.add( lane );
      const m = ballMat();
      const ball = shadowed( new Mesh( sphereGeo, m ) ); ball.name = nodeId; lane.add( ball );
      return { ...f, lane, ball, m, node: kit.node( nodeId ), circle: kit.node( circleId ), fill: null, R: 1 };
    };
    const fixed = makeAtom( 'fixedAtom', 'fixedCircle' ), movable = makeAtom( 'movableAtom', 'movableCircle' );

    // push pin (steel needle, red plastic head) on the fixed atom, placed from PhET's pin picture every frame (see update)
    const pinMark = new Group(); fixed.flat.add( pinMark ); // placed at the pin picture's centre every frame (V13 row "pushPin")
    const pin = new Group(); pinMark.add( pin );
    {
      const needle = shadowed( new Mesh( own( new CylinderGeometry( 0.65, 0.65, 13, 12 ) ), mat.steel ) ); needle.position.y = 2 + 6.5; pin.add( needle );
      const tip = shadowed( new Mesh( own( new ConeGeometry( 0.65, 2, 12 ) ), mat.steel ) ); tip.rotation.x = Math.PI; tip.position.y = 1; pin.add( tip );
      const prof = [ [ 0, 0 ], [ 4.2, 0 ], [ 4.6, 0.8 ], [ 3, 2.2 ], [ 2.5, 6.4 ], [ 4.9, 8.4 ], [ 5.2, 9.8 ], [ 4.7, 11 ], [ 2.5, 11.7 ], [ 0, 11.9 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
      const head = shadowed( new Mesh( own( new LatheGeometry( prof, 40 ) ), mat.pinHead ) ); head.position.y = 15; pin.add( head );
      pin.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), PIN.tilt ); // pin axis y -> tip-to-head direction
    }

    // ---- force arrows: a unit tail (x 0..1) and a unit head (base at 0, point at 1), scaled per frame --------------------
    const tailGeo = own( new CylinderGeometry( 1, 1, 1, 36, 1 ) ); tailGeo.rotateZ( -Math.PI / 2 ); tailGeo.translate( 0.5, 0, 0 );
    const headGeo = own( new ConeGeometry( 1, 1, 48, 1 ) ); headGeo.rotateZ( -Math.PI / 2 ); headGeo.translate( 0.5, 0, 0 );
    const makeArrow = ( parent, m, name ) => {
      const g = new Group(); g.name = name; parent.add( g );
      const tail = shadowed( new Mesh( tailGeo, m ) ), head = shadowed( new Mesh( headGeo, m ) );
      g.add( tail, head );
      const a = { g, tail, head, tip: 0 };
      a.set = ( shape, z ) => {
        a.tip = shape ? shape.tip : 0;
        tail.visible = head.visible = !!shape;
        if ( !shape ) { return; }
        const L = shape.length, hh = shape.headHeight, inset = Math.min( 0.5, hh / 2 ); // the tail ends inside the head (no coplanar caps)
        g.position.set( 0, 0, z ); g.scale.set( Math.sign( shape.tip ), 1, 1 );
        tail.scale.set( L - hh + inset, shape.tailWidth / 2, shape.tailWidth / 2 );
        head.position.x = L - hh; head.scale.set( hh, shape.headWidth / 2, shape.headWidth / 2 );
      };
      return a;
    };
    const arrowSet = nodeId => {
      const f = frame( nodeId );
      return { ...f, node: kit.node( nodeId ), attractive: makeArrow( f.flat, mat.attractive, 'attractive' ), repulsive: makeArrow( f.flat, mat.repulsive, 'repulsive' ), total: makeArrow( f.flat, mat.total, 'total' ) };
    };
    const arrows = { fixed: arrowSet( 'fixedAtom' ), movable: arrowSet( 'movableAtom' ) };

    // ---- registrations (truth.json objects) -------------------------------------------------------------------------------
    kit.register( 'fixedAtom', fixed.root, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'fixedSize', fixed.ball, { anchor: [ 0, 0, 0 ], value: () => 2 * fixed.R * scaleOf( fixed.node ) } );
    kit.register( 'pushPin', pinMark, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'fixedArrows', arrows.fixed.root, { anchor: [ 0, 0, 0 ] } );     // the arrow frames follow the atoms (own roots:
    kit.register( 'movableArrows', arrows.movable.root, { anchor: [ 0, 0, 0 ] } ); // not part of the movable atom's grab outline)
    kit.register( 'movableAtom', movable.root, { anchor: [ 0, 0, 0 ], draggable: true, node: 'movableAtom', pickArea: true, value: () => kit.read( 'movablePos' ).x } );
    kit.register( 'movableSize', movable.ball, { anchor: [ 0, 0, 0 ], value: () => 2 * movable.R * scaleOf( movable.node ) } );
    for ( const atom of [ 'fixed', 'movable' ] ) {
      const set = arrows[ atom ], s = () => scaleOf( set.node );
      kit.register( `${atom}Attr`, set.attractive.g, { anchor: [ 0, 0, 0 ], value: () => Math.abs( set.attractive.tip ) * s() } );
      kit.register( `${atom}AttrOn`, set.attractive.g, { anchor: [ 0, 0, 0 ] } );
      kit.register( `${atom}Rep`, set.repulsive.g, { anchor: [ 0, 0, 0 ], value: () => Math.abs( set.repulsive.tip ) * s() } );
      kit.register( `${atom}RepOn`, set.repulsive.g, { anchor: [ 0, 0, 0 ] } );
      kit.register( `${atom}Total`, set.total.g, { anchor: [ 0, 0, 0 ], value: () => set.total.tip * s() } ); // signed (+ = right), V14 trend
    }

    const pinNode = kit.node( 'pin' );
    const tint = ( a ) => { // PhET's atom colour: the centre stop of the 2D circle's radial gradient (changes with the atom type)
      const f = a.circle.fill;
      if ( f !== a.fill ) { a.fill = f; const c = paintColor( f ); if ( c ) { a.m.color.copy( c ).multiplyScalar( ATOM_PAINT.gain ); } }
    };

    return {
      update( k ) {
        setStudio( isDarkScreen() );
        // atoms: PhET's drawn radius, colour, lanes
        const rf = k.read( 'fixedRadius' ), rm = k.read( 'movableRadius' ), pair = { sigma: k.read( 'sigma' ), sumPm: rf + rm };
        fixed.R = drawnAtomRadius( rf, pair ); movable.R = drawnAtomRadius( rm, pair );
        fixed.ball.scale.setScalar( fixed.R ); movable.ball.scale.setScalar( movable.R );
        tint( fixed ); tint( movable );
        const zMovArrows = movable.R + HEAD_R + GAP, zFixArrows = -zMovArrows;
        const zFixed = zFixArrows - HEAD_R - GAP - PIN.rise - GAP - fixed.R;
        movable.lane.position.z = 0; fixed.lane.position.z = zFixed;
        // pin: where PhET draws its pin picture (AtomicInteractionsScreenView.updatePushPinPosition: bottom-right corner at
        // (-radius/2, -radius/2) in the model); the needle enters the ball at that corner, 2 px deep, the mark sits at the picture's centre
        const Rf = fixed.R, pb = pinNode.bounds, ft = fixed.node.translation; // both in the view's layout px
        let cx = pb.maxX - ft.x, cy = -( pb.maxY - ft.y );                   // needle point, y up, from the ball centre
        // PhET's corner is at half the MODEL radius; the 3D ball can be smaller than that (oxygen pair: sigma 200 pm < 2 x 152 pm),
        // so the needle point is pulled in to 80 % of the drawn radius and always enters the ball (never floats beside it)
        const reach = Math.hypot( cx, cy ), maxReach = 0.8 * Rf;
        if ( reach > maxReach ) { cx *= maxReach / reach; cy *= maxReach / reach; }
        const zs = zFixed + Math.sqrt( Math.max( 0, Rf * Rf - cx * cx - cy * cy ) );
        const nrm = new Vector3( cx, cy, zs - zFixed ).normalize();
        pinMark.position.set( pb.centerX - ft.x, -( pb.centerY - ft.y ), 0 );
        pin.position.set( cx, cy, zs ).addScaledVector( nrm, -2 ).sub( pinMark.position );
        // force arrows: model forces, PhET's arrows, the model's display mode
        const mode = k.read( 'forceMode' );
        const A = k.read( 'attractive' ) || 0, Rp = k.read( 'repulsive' ) || 0;
        for ( const atom of [ 'fixed', 'movable' ] ) {
          const sh = forceArrows( { attractive: A, repulsive: Rp, atom } ), set = arrows[ atom ], z = atom === 'fixed' ? zFixArrows : zMovArrows;
          set.attractive.set( sh.attractive, z ); set.repulsive.set( sh.repulsive, z ); set.total.set( sh.total, z );
          set.attractive.g.visible = set.repulsive.g.visible = mode === 'COMPONENTS';
          set.total.g.visible = mode === 'TOTAL';
        }
      },
      dispose() {
        if ( scene3 ) { scene3.environment = null; }
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); }
        if ( shadowBias !== null ) { lights.key.shadow.bias = shadowBias; }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
