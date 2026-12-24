// states-of-matter-basics as a real-time 3D lab (two screens: 상태, 상변화). FIXED 3D ONLY (truth.json orbit "none"): the particle
// model is two-dimensional, so turning the view would show the atoms lying on one flat sheet; the thermometer and the gauge are
// readings in the plane. The camera is orthographic, so depth never moves or scales anything: every atom lies exactly where PhET
// paints it.
// World units are layout px. Every frame root follows a 2D node (kit.follow: node-local x right, y DOWN, z toward the viewer), so all
// geometry below is written in PhET's own layout coordinates (y down). Read-only: the scene never writes the model.
//   - atoms: one glossy sphere per element of the model's particle list (MultipleParticleModel.scaledAtoms), centre and radius by
//     derive.atomView (PhET's model-view transform, the element's van der Waals radius), colour = the atom's own model colour.
//   - chamber: a glass cylinder (outer radius 145 px = PhET's container outline 290 px wide) on a steel base, a steel lip at the top
//     rim, four legs on the bench. The steel piston (lid) follows PhET's lid node (containerHeight); on 상변화 it carries the grip
//     plate PhET drags (lidHandleArea) and the handle.
//   - thermometer: glass tube and bulb with the red column of PhET's fluid rectangle (its height IS the reading), pushed through a
//     rubber grommet in the piston. The temperature text and its unit box stay 2D.
//   - pressure gauge (상변화): the chrome bezel, collar and pipe; PhET's dial face, needle and number stay 2D (readouts).
//   - heater/cooler: a steel pail; flame or ice inside when PhET shows its fire or ice picture (heatingCoolingAmount). The slider
//     stays 2D on its front.
// Kept 2D on purpose: panels, phase buttons, time controls, the temperature unit box, the gauge face, the pointing hand (it carries
// input: dragging it moves the piston), the bicycle pump with its hose and molecule bar (input and readout), the phase diagram.
// Depth (z, layout px; the model is a plane, depth is a drawing choice): atoms z = 0 (hydrogen 0.45 r behind, PhET paints it first),
// the thermometer z = +60 (atoms pass behind it, as in 2D where it is painted over them), the chamber wall r 141..145 around them.
// The 「고정」 view shows depth as an oblique parallax: a horizontal circle of radius r becomes PhET's ellipse r x 0.15 r (PhET's
// PERSPECTIVE_TILT_FACTOR), z = 0 stays on the 2D layout (SHEAR below, applied to the chamber, piston, pail and bench only).
import {
  Group, Mesh, Color, Vector2, Vector3, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, ShadowMaterial,
  CylinderGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, LatheGeometry, BoxGeometry, CanvasTexture, SRGBColorSpace,
  PMREMGenerator, DoubleSide, AdditiveBlending, InstancedBufferAttribute, DynamicDrawUsage
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { atomView, particleTransform } from './derive.mjs';

const SHEAR = 0.15;              // ParticleContainerNode PERSPECTIVE_TILT_FACTOR: rim ellipse height / width
const R_OUT = 145, R_IN = 141;   // glass wall (PhET's container is 290 px wide with its margins)
const TOP = 98;                  // layout y of the top rim (model containerHeight 10 000 pm, the start position of the lid)
// The model's floor is a soft wall: neon and water atoms rest 160-230 pm above model y = 0, oxygen atoms reach 20 pm above it
// (measured, sweep-atoms), so the steel floor is model y = 0 itself (a raised floor would cut the oxygen atoms).
const FLOOR_LIFT = 0;
const BASE_T = 10;               // steel base plate thickness
// The atoms reach up to 0.4 px above PhET's lid line (measured, oxygen gas), so the piston's underside IS the lid line and the piston
// is a thin plate above it (its top, where PhET's grip ellipse is, stays within 3.6 px of the 2D ellipse: inside the hitbox tolerance).
const LID_T = 2.4;
const THERMO_GAP = 9;            // thermometer lane: as far forward as the glass allows (r <= 141 - 9 at its x), so that the oblique
                                 // view does not hide its column behind the piston's front edge; on 상변화 also in front of the grip plate
const LEG = { dx: 92, dz: 105, r: 3.4 }; // four legs, clear of the pail (radius 47) and of the time controls (x <= 313)
const MAX_ATOMS = 1500;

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
  if ( v && typeof v === 'object' && v.r !== undefined ) { return new Color().setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ); }
  if ( typeof v === 'string' ) { const c = new Color(); try { c.setStyle( v ); return c; } catch ( e ) { return null; } }
  return null;
}

/** Matrix mapping `to`-local points into `from`-local points (both scenery nodes; read-only). */
function rel( from, to ) {
  const m = from.getGlobalToLocalMatrix().timesMatrix( to.getLocalToGlobalMatrix() );
  return ( x, y ) => ( { x: m.m00() * x + m.m01() * y + m.m02(), y: m.m10() * x + m.m11() * y + m.m12() } );
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), positive: C( T.physics.positive ),
      energy: C( T.physics.energy ), light: C( T.physics.light ), water: C( T.physics.water ), conductor: C( T.physics.conductor ),
      line: C( T.line ), canvasDark: C( T.canvasDark ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), text: C( T.text )
    };
    const has = id => { try { return !!kit.node( id ); } catch ( e ) { return false; } };
    const phase = has( 'lidHandleArea' ); // 상변화: grip, gauge, pump
    const detail = Math.max( 0.4, ( kit.quality && kit.quality.detail ) || 1 );
    const seg = n => Math.max( 8, Math.round( n * detail ) );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const scaleOf = n => { const g = n.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };

    // ---- reflections and light rig (restored on dispose) ----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights || {};
    let envTarget = null;
    const rig = [];
    let shadowBias = null;
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.6;
      pm.dispose();
      for ( const l of [ lights.ambient, lights.key, lights.fill ] ) { if ( l ) { rig.push( [ l, l.intensity, l.position.clone() ] ); } }
      if ( lights.ambient ) { lights.ambient.intensity *= 0.35; }
      if ( lights.fill ) { lights.fill.intensity *= 0.55; }
      if ( lights.key ) {
        lights.key.intensity *= 0.95; lights.key.position.set( -0.45, 0.8, 0.9 ).multiplyScalar( 700 );
        if ( lights.key.shadow ) { shadowBias = lights.key.shadow.bias; lights.key.shadow.bias = -0.0006; }
      }
    }

    // ---- materials ----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      steel: phys( col.metal, { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ),
      brushed: phys( col.metal.clone().multiplyScalar( 0.85 ), { metalness: 1, roughness: 0.42, envMapIntensity: 1 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.14, envMapIntensity: 1.3 } ),
      darkSteel: phys( col.conductor.clone().multiplyScalar( 0.45 ), { metalness: 0.9, roughness: 0.5, envMapIntensity: 0.6 } ),
      rubber: phys( col.rubber, { metalness: 0, roughness: 0.75 } ),
      gripPlate: phys( col.plastic.clone().lerp( col.metal, 0.5 ), { metalness: 0.6, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 } ),
      glass: phys( col.glass, { metalness: 0, roughness: 0.04, transparent: true, opacity: 0.11, envMapIntensity: 1.7, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      enamel: phys( col.plastic, { metalness: 0, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 } ),
      acrylic: phys( col.glass.clone().lerp( col.line, 0.55 ), { metalness: 0, roughness: 0.12, transparent: true, opacity: 0.42, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false } ),
      thermoGlass: phys( col.glass, { metalness: 0, roughness: 0.05, transparent: true, opacity: 0.3, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.04, depthWrite: false } ),
      fluid: phys( col.positive, { metalness: 0, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 } ),
      tick: own( new MeshStandardMaterial( { color: col.text, roughness: 0.6 } ) ),
      atoms: phys( new Color( 1, 1, 1 ), { metalness: 0, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1 } ),
      flameOuter: own( new MeshBasicMaterial( { color: col.energy, side: DoubleSide, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ),
      flameInner: own( new MeshBasicMaterial( { color: col.light, side: DoubleSide, transparent: true, opacity: 0.7, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ),
      flameCore: own( new MeshBasicMaterial( { color: col.emissive, side: DoubleSide, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ),
      ice: phys( col.water.clone().lerp( col.glass, 0.6 ), { metalness: 0, roughness: 0.08, transmission: 0, transparent: true, opacity: 0.82, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.4 } ),
      burner: phys( col.rubber.clone().multiplyScalar( 0.7 ), { metalness: 0.4, roughness: 0.6 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, x = 0, y = 0, z = 0 ) => { const o = shadowed( new Mesh( own( geo ), m ) ); o.position.set( x, y, z ); parent.add( o ); return o; };

    // ---- frames: a root that follows a 2D node (y down); a sheared stage for the oblique 「고정」 view -----------------------
    const frame = nodeId => { const root = new Group(); root.name = nodeId; kit.follow( root, nodeId ); return root; };
    const stage = parent => { const g = new Group(); g.matrixAutoUpdate = false; g.matrix.set( 1, 0, 0, 0, 0, 1, SHEAR, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); parent.add( g ); return g; };

    const viewNode = kit.node( 'view' );
    const lay = frame( 'view' );
    const S = stage( lay );
    const toView = n => rel( viewNode, n );
    const bodyC = ( () => { const b = kit.node( 'body' ); const p = rel( viewNode, b.parents[ 0 ] ); return p( b.bounds.centerX, b.bounds.centerY ); } )();
    // particle area: PhET's transform (the canvas node's own matrix when it has one, else derive's constants)
    const pc = kit.node( 'particles' );
    const tr = ( () => {
      const t = particleTransform(), m = pc && pc.modelViewTransform && pc.modelViewTransform.matrix;
      const toV = rel( viewNode, pc );
      if ( m && typeof m.m00 === 'function' ) {
        const o = toV( m.m02(), m.m12() ), e = toV( m.m02() + m.m00() * 1000, m.m12() + m.m11() * 1000 );
        return { sx: ( e.x - o.x ) / 1000, sy: ( e.y - o.y ) / 1000, ox: o.x, oy: o.y };
      }
      return t;
    } )();
    const X0 = tr.ox + tr.sx * 5000;           // container axis (layout x)
    const FLOOR = tr.oy - FLOOR_LIFT;          // inner floor (layout y)
    const heaterNode = kit.node( 'heater' );
    const benchY = toView( heaterNode )( 60, 93 ).y; // the pail stands on the bench (HeaterCoolerFront: bottom ellipse centre y = 93)

    // ---- studio: dark wall with a soft pool of light behind the chamber (light wall in projector mode), a bench --------------
    const wallMat = own( new MeshBasicMaterial( { toneMapped: false } ) );
    const wall = new Mesh( own( new PlaneGeometry( 9000, 5400 ) ), wallMat );
    wall.position.set( X0, 260, -700 ); wall.userData.noPick = true; wall.renderOrder = -9; lay.add( wall );
    let darkStudio = null;
    const setStudio = dark => {
      if ( dark === darkStudio ) { return; }
      darkStudio = dark;
      const edge = dark ? col.canvasDark.clone().multiplyScalar( 0.5 ) : col.bottom;
      const centre = dark ? col.canvasDark.clone().lerp( col.line, 0.12 ) : col.top;
      if ( wallMat.map ) { wallMat.map.dispose(); }
      wallMat.map = canvasTexture( 512, 308, ( g, w, h ) => {
        g.fillStyle = hex( edge ); g.fillRect( 0, 0, w, h );
        const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w * 0.09 );
        gr.addColorStop( 0, withAlpha( centre, 1 ) ); gr.addColorStop( 0.6, withAlpha( centre, 0.45 ) ); gr.addColorStop( 1, withAlpha( centre, 0 ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } );
      wallMat.needsUpdate = true;
      benchMat.map = canvasTexture( 256, 256, ( g, w, h ) => {
        const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
        const c = dark ? col.canvasDark.clone().lerp( col.line, 0.22 ) : col.bottom.clone().multiplyScalar( 0.92 );
        gr.addColorStop( 0, withAlpha( c, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( c, 0.55 ) ); gr.addColorStop( 1, withAlpha( c, 0 ) );
        g.fillStyle = gr; g.fillRect( 0, 0, w, h );
      } );
      benchMat.needsUpdate = true;
    };
    const benchMat = own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.85, metalness: 0, transparent: true, depthWrite: false, side: DoubleSide } ) );
    disposables.push( { dispose: () => { if ( wallMat.map ) { wallMat.map.dispose(); } if ( benchMat.map ) { benchMat.map.dispose(); } } } );
    const bench = new Mesh( own( new PlaneGeometry( 900, 420 ) ), benchMat );
    bench.rotation.x = Math.PI / 2; bench.position.set( X0, benchY + 0.5, -110 ); bench.userData.noPick = true; bench.renderOrder = -5; S.add( bench );
    const shadowCatcher = new Mesh( own( new PlaneGeometry( 900, 420 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.35, side: DoubleSide } ) ) );
    shadowCatcher.rotation.x = Math.PI / 2; shadowCatcher.position.set( X0, benchY + 0.3, -110 ); shadowCatcher.receiveShadow = true; shadowCatcher.userData.noPick = true; S.add( shadowCatcher );
    const titleNode = kit.node( 'moleculesTitle' );
    const isDarkScreen = () => { const c = paintColor( titleNode.fill ); return c ? luminance( c ) > 0.5 : true; }; // white panel title = dark screen
    setStudio( isDarkScreen() );

    // ---- chamber (sheared stage, layout coordinates) ------------------------------------------------------------------------
    const chamber = new Group(); S.add( chamber );
    const RS = seg( 96 );
    {
      const lathe = ( pts, m ) => { const g = new LatheGeometry( pts.map( ( [ r, y ] ) => new Vector2( r, y ) ), RS ); return mesh( g, m, chamber, X0, 0, 0 ); };
      // glass wall: 1 px into the steel at both ends (no coplanar faces)
      const glass = lathe( [ [ R_IN, FLOOR + 1 ], [ R_OUT, FLOOR + 1 ], [ R_OUT, TOP - 1 ], [ R_IN, TOP - 1 ], [ R_IN, FLOOR + 1 ] ], mat.glass );
      glass.castShadow = false; glass.renderOrder = 2;
      // steel base plate (its top is the floor the atoms rest on) and the clamping rings at the bottom and the top of the glass
      mesh( new CylinderGeometry( 152, 154, BASE_T, RS ), mat.brushed, chamber, X0, FLOOR + BASE_T / 2, 0 );
      lathe( [ [ R_OUT, FLOOR + 0.01 ], [ 151, FLOOR + 0.01 ], [ 151, FLOOR - 9 ], [ 149, FLOOR - 11 ], [ R_OUT, FLOOR - 11 ], [ R_OUT, FLOOR + 0.01 ] ], mat.steel );
      // a thin lip only: a tall band would hide the thermometer stem behind its front in the oblique view
      lathe( [ [ R_IN, TOP - 3 ], [ 149, TOP - 3 ], [ 150.5, TOP - 1.5 ], [ 150.5, TOP + 2 ], [ R_OUT, TOP + 2 ], [ R_OUT, TOP ], [ R_IN, TOP ], [ R_IN, TOP - 3 ] ], mat.steel );
      // four legs on the bench, rubber feet
      for ( const [ sx, sz ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ] ) {
        const x = X0 + sx * LEG.dx, z = sz * LEG.dz, y0 = FLOOR + BASE_T - 0.5, y1 = benchY - 3;
        mesh( new CylinderGeometry( LEG.r, LEG.r, y1 - y0, seg( 20 ) ), mat.chrome, chamber, x, ( y0 + y1 ) / 2, z );
        mesh( new CylinderGeometry( 5.5, 6, 3, seg( 20 ) ), mat.rubber, chamber, x, benchY - 1.5, z );
      }
      if ( phase && has( 'hoseEnd' ) ) { // the pump hose fitting on the glass (PhET's hose end, left side)
        const he = kit.node( 'hoseEnd' ), p = toView( he.parents[ 0 ] )( he.bounds.centerX, he.bounds.centerY );
        const nip = mesh( new CylinderGeometry( 3.6, 3.6, 12, seg( 20 ) ), mat.chrome, chamber, X0 - R_OUT - 4, p.y, 0 ); nip.rotation.z = Math.PI / 2;
        const nut = mesh( new CylinderGeometry( 7, 7, 3, 6 ), mat.steel, chamber, X0 - R_OUT - 1, p.y, 0 ); nut.rotation.z = Math.PI / 2;
      }
    }
    kit.register( 'chamber', lay, { anchor: [ bodyC.x, bodyC.y, 0 ] } );

    // ---- atoms: one instanced sphere per model atom, PhET's centre and radius, the model's colour ------------------------------
    const atomsGroup = new Group(); lay.add( atomsGroup );
    const sphere = own( new SphereGeometry( 1, seg( 18 ), seg( 12 ) ) );
    const atoms = kit.instances( sphere, mat.atoms, MAX_ATOMS );
    atoms.instanceColor = new InstancedBufferAttribute( new Float32Array( MAX_ATOMS * 3 ), 3 ).setUsage( DynamicDrawUsage );
    atoms.castShadow = false; atoms.receiveShadow = true; atomsGroup.add( atoms );
    const typeAt = [];
    const tmpC = new Color();
    let atom0x = null;
    // the drawn atom centres (atomsGroup coordinates) for the V13 list row atomSet (PhET paints the atoms on a canvas: no 2D node
    // per atom)
    const atomPts = [];
    const atomSet = new Group(); atomSet.name = 'atomSet'; atomsGroup.add( atomSet );
    const drawAtoms = list => {
      const n = list ? Math.min( list.length, MAX_ATOMS ) : 0;
      let colorsDirty = false, k = 0;
      for ( let i = 0; i < n; i++ ) {
        const a = list[ i ];
        if ( !a || !a.position ) { continue; }
        const v = atomView( a, tr );
        const name = a.atomType && a.atomType.name;
        const z = name === 'HYDROGEN' ? -0.45 * v.r : 0;
        kit.setInstance( atoms, i, v.x, v.y, z, v.r );
        if ( atomPts[ k ] ) { atomPts[ k ].set( v.x, v.y, z ); } else { atomPts[ k ] = new Vector3( v.x, v.y, z ); }
        k++;
        if ( typeAt[ i ] !== name && a.color ) {
          typeAt[ i ] = name;
          tmpC.setRGB( a.color.r / 255, a.color.g / 255, a.color.b / 255, SRGBColorSpace );
          atoms.setColorAt( i, tmpC ); colorsDirty = true;
        }
        if ( i === 0 ) { atom0x = v.x; }
      }
      atoms.count = n;
      atomPts.length = k;
      if ( colorsDirty ) { atoms.instanceColor.needsUpdate = true; }
      if ( !n ) { atom0x = null; }
    };
    kit.register( 'atomSet', atomSet, { anchor: [ 0, 0, 0 ], points: () => atomPts } );
    kit.register( 'particles', atomsGroup, { anchor: [ X0, ( TOP + FLOOR ) / 2, 0 ] } );
    kit.register( 'atom0', atomsGroup, { anchor: [ X0, ( TOP + FLOOR ) / 2, 0 ], value: () => atom0x } );

    // ---- piston (lid): follows PhET's lid ellipse (local: centre at (145, 0), the ellipse is the piston top) -----------------
    const lidNode = kit.node( 'lidEllipse' );
    const lidC = lidNode.localBounds.center;
    const lidRoot = frame( 'lidEllipse' );
    const lidStage = stage( lidRoot );
    const LX = lidC.x;
    // clear smoky acrylic (PhET's lid is translucent grey): the thermometer stem stays readable through it
    const piston = mesh( new CylinderGeometry( R_IN - 1.2, R_IN - 1.2, LID_T, RS ), mat.acrylic, lidStage, LX, -LID_T / 2, 0 );
    piston.castShadow = false; piston.renderOrder = 1;
    mesh( new TorusGeometry( R_IN - 2.2, 1, 6, RS ), mat.darkSteel, lidStage, LX, -LID_T / 2, 0 ).rotation.x = Math.PI / 2; // seal ring
    kit.register( 'lid', lidRoot, { anchor: [ lidC.x, lidC.y, 0 ] } );
    // thermometer grommet (placed every frame where the tube crosses the piston top)
    const grommet = new Group(); lidStage.add( grommet );
    mesh( new CylinderGeometry( 9.5, 10.5, 3, seg( 28 ) ), mat.rubber, grommet, 0, -LID_T - 1.5, 0 );
    mesh( new CylinderGeometry( 9, 9, 2, seg( 28 ) ), mat.rubber, grommet, 0, 1, 0 );
    // grip plate and handle (상변화; PhET's lidHandleArea is the drag target, its handle sits on it)
    let grip = null, pipeFlange = null;
    if ( phase ) {
      grip = new Group(); lidStage.add( grip );
      const area = kit.node( 'lidHandleArea' );
      const ab = area.localBounds; // the plate is PhET's handle-area ellipse (0.8 x the lid) as a circle
      const rPlate = ab.width / 2;
      mesh( new CylinderGeometry( rPlate, rPlate + 0.8, 1.2, RS ), mat.gripPlate, grip, LX, -LID_T - 0.6, 0 );
      // handle: two chrome posts and a rubber bar along x, centred like PhET's HandleNode
      const hb = kit.node( 'lidHandle' ).bounds, hw = hb.width, hx = hb.centerX;
      for ( const s of [ -1, 1 ] ) {
        mesh( new CylinderGeometry( 2.2, 2.6, 12, seg( 16 ) ), mat.chrome, grip, hx + s * ( hw / 2 - 5 ), -LID_T - 6, 0 );
        mesh( new CylinderGeometry( 4, 4.4, 1.6, seg( 16 ) ), mat.chrome, grip, hx + s * ( hw / 2 - 5 ), -LID_T - 1.9, 0 );
      }
      const bar = mesh( new CylinderGeometry( 3.6, 3.6, hw - 6, seg( 20 ) ), mat.rubber, grip, hx, -LID_T - 13, 0 ); bar.rotation.z = Math.PI / 2;
      kit.register( 'lidGrip', grip, { anchor: [ LX, 0, 0 ], draggable: true, node: 'lidHandleArea' } );
      pipeFlange = new Group(); lidStage.add( pipeFlange );
      mesh( new CylinderGeometry( 11, 12, 3, seg( 28 ) ), mat.steel, pipeFlange, 0, -LID_T - 1.5, 0 );
    }

    // ---- thermometer: glass tube and bulb, the red column of PhET's fluid rectangle ------------------------------------------
    const thermoNode = kit.node( 'thermometer' ), fluidNode = kit.node( 'thermoFluid' );
    // the fluid colour is PhET's own (the fluid rectangle's gradient, first stop = ThermometerNode's fluidMainColor), read at run time
    { const c = paintColor( fluidNode.fill ); if ( c ) { mat.fluid.color.copy( c ); } }
    const thermoRoot = frame( 'thermometer' );
    const thermoDx = rel( viewNode, thermoNode )( 0, 0 ).x - X0;
    let THERMO_Z = Math.sqrt( Math.max( 0, ( R_IN - THERMO_GAP ) ** 2 - thermoDx ** 2 ) );
    if ( phase ) { const rp = kit.node( 'lidHandleArea' ).localBounds.width / 2; THERMO_Z = Math.max( THERMO_Z, Math.sqrt( Math.max( 0, rp * rp - thermoDx * thermoDx ) ) + 8 ); }
    const thermo = new Group(); thermo.position.z = THERMO_Z; thermoRoot.add( thermo ); // the lane, in thermometer-local (= layout) px
    // ThermometerNode geometry (CompositeThermometerNode options): bulb diameter 23 at (0, 0), tube 13 wide, straight part up to y = -70
    // with a rounded top, glass 2.5 thick; fluid tube 9.8 wide, fluid bulb 19.8 across
    {
      const prof = [ [ 0, 11.5 ] ];
      for ( let k = 1; k <= 14; k++ ) { const a = Math.PI / 2 - ( k / 14 ) * ( Math.PI / 2 + Math.asin( 6.5 / 11.5 ) ); prof.push( [ 11.5 * Math.cos( a ), -11.5 * Math.sin( a ) ] ); }
      prof.push( [ 6.5, -70 ] );
      for ( let k = 1; k <= 8; k++ ) { const a = ( k / 8 ) * Math.PI / 2; prof.push( [ 6.5 * Math.cos( a ), -70 - 6.5 * Math.sin( a ) ] ); }
      const pts = prof.map( ( [ r, y ] ) => new Vector2( Math.max( 0.001, r ), y ) );
      // white enamel backing behind the column (PhET's backgroundFill), clear glass in front of it
      mesh( new LatheGeometry( pts.map( v => new Vector2( Math.max( 0.001, v.x - 0.5 ), v.y ) ), seg( 24 ), Math.PI / 2, Math.PI ), mat.enamel, thermo );
      const glassT = mesh( new LatheGeometry( pts, seg( 40 ) ), mat.thermoGlass, thermo ); glassT.castShadow = false; glassT.renderOrder = 3;
      mesh( new SphereGeometry( 9.9, seg( 28 ), seg( 20 ) ), mat.fluid, thermo );
      // ticks on the front of the tube (ThermometerNode: spacing 8, first at tubeFluidBottom - 8, minor 4 / major 8 long, from x = -6.5)
      const tubeFluidBottom = 9.9 * Math.sin( Math.PI + Math.acos( 4.9 / 9.9 ) );
      // no tick where the stem goes through the piston and its grommet: the piston is in the sheared stage, so at the thermometer's lane it
      // crosses the stem SHEAR * lane lower than PhET's lid line
      const lidLine = rel( thermoNode, lidNode )( LX, 0 ).y + SHEAR * THERMO_Z;
      for ( let i = 0; i * 8 + 8 <= 65 - 6.5 / 3; i++ ) {
        const ty = tubeFluidBottom - i * 8 - 8;
        if ( ty > lidLine - LID_T - 4.5 && ty < lidLine + 3.5 ) { continue; }
        const len = i % 2 === 0 ? 4 : 8, a1 = Math.acos( Math.min( 1, ( -6.5 + len ) / 6.6 ) );
        const t = mesh( new TorusGeometry( 6.6, 0.45, 4, 10, Math.PI - a1 ), mat.tick, thermo, 0, tubeFluidBottom - i * 8 - 8, 0 );
        t.rotation.x = -Math.PI / 2; t.rotation.z = a1; t.castShadow = false;
      }
    }
    const column = mesh( new CylinderGeometry( 4.9, 4.9, 1, seg( 20 ) ), mat.fluid, thermo );
    let columnH = 0;
    kit.register( 'thermometer', thermoRoot, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'thermoFluid', column, { anchor: [ 0, 0, 0 ], value: () => columnH * scaleOf( thermoNode ) } );

    // ---- heater/cooler: steel pail, burner flame or ice (HeaterCoolerFront geometry: top rim (60, 3) r 60, bottom (60, 93) r 48) --
    const heaterRoot = frame( 'heater' );
    const H = stage( heaterRoot );
    {
      const wallPts = [ [ 0.001, 88 ], [ 46, 88 ], [ 57, 4.5 ], [ 58.5, 1 ], [ 61.5, 1 ], [ 62.2, 4 ], [ 48.6, 93 ], [ 0.001, 93 ] ];
      const pail = mesh( new LatheGeometry( wallPts.map( ( [ r, y ] ) => new Vector2( r, y ) ), seg( 72 ) ), mat.brushed, H, 60, 0, 0 );
      mesh( new TorusGeometry( 60, 2.2, seg( 10 ), seg( 72 ) ), mat.steel, H, 60, 2.2, 0 ).rotation.x = Math.PI / 2;
      mesh( new CylinderGeometry( 40, 40, 1, seg( 60 ) ), mat.burner, H, 60, 87, 0 ); // burner plate on the inner bottom
    }
    const bucketNode = kit.node( 'bucket' );
    const bucketC = rel( heaterNode, bucketNode.parents[ 0 ] )( bucketNode.bounds.centerX, bucketNode.bounds.centerY );
    kit.register( 'heater', heaterRoot, { anchor: [ bucketC.x, bucketC.y, 0 ] } );
    // flame: nested glowing cones on the burner, up to just under the chamber base
    const toHeater = rel( heaterNode, viewNode );
    const flameTop = toHeater( X0, FLOOR + BASE_T + 4 ).y; // highest flame tip (heater-local y)
    const flame = new Group(); flame.position.set( 60, 86, 0 ); H.add( flame );
    const glows = new Group(); H.add( glows ); // heat or cold seen over the rim (the chamber base hides the flame tips in the oblique view)
    const cone = own( new CylinderGeometry( 1, 0, 1, seg( 24 ), 1, true ) ); cone.translate( 0, -0.5, 0 ); // y down: base (r 1) at y = 0, tip at y = -1 (up)
    const tongues = [];
    for ( const [ m, r, h, dx, dz ] of [ [ mat.flameOuter, 14, 1, 0, 0 ], [ mat.flameOuter, 11, 0.86, -22, -8 ], [ mat.flameOuter, 11, 0.9, 22, 6 ], [ mat.flameOuter, 10, 0.8, -10, 14 ], [ mat.flameOuter, 10, 0.82, 12, -15 ],
      [ mat.flameOuter, 9, 0.7, -32, 6 ], [ mat.flameOuter, 9, 0.72, 32, -4 ], [ mat.flameInner, 9, 0.75, -11, 0 ], [ mat.flameInner, 9, 0.78, 11, 2 ], [ mat.flameCore, 5, 0.5, 0, 4 ] ] ) {
      const o = new Mesh( cone, m ); o.position.set( dx, 0, dz ); o.userData = { r, h, noPick: true }; o.renderOrder = 4; flame.add( o ); tongues.push( o );
    }
    const glowTex = c => own( canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c, 1 ) ); gr.addColorStop( 0.45, withAlpha( c, 0.45 ) ); gr.addColorStop( 1, withAlpha( c, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const glowMat = c => own( new MeshBasicMaterial( { map: glowTex( c ), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide } ) );
    const heatMat = glowMat( col.energy ), coldMat = glowMat( col.water.clone().lerp( col.glass, 0.5 ) );
    const rimHeat = new Mesh( own( new PlaneGeometry( 116, 116 ) ), heatMat ); rimHeat.rotation.x = Math.PI / 2; rimHeat.position.set( 60, 3, 0 ); rimHeat.renderOrder = 5; glows.add( rimHeat );
    const rimCold = new Mesh( rimHeat.geometry, coldMat ); rimCold.rotation.x = Math.PI / 2; rimCold.position.set( 60, 3, 0 ); rimCold.renderOrder = 5; glows.add( rimCold );
    // a soft glow in front of everything, over the rim and the base edge (z beyond the base plate, so nothing occludes it)
    const frontZ = ( 154 + 12 ) / heaterNode.getScaleVector().x;
    const frontHeat = new Mesh( own( new PlaneGeometry( 190, 70 ) ), heatMat ); frontHeat.position.set( 60, -4, frontZ ); frontHeat.renderOrder = 6; glows.add( frontHeat );
    const frontCold = new Mesh( frontHeat.geometry, coldMat ); frontCold.position.set( 60, -4, frontZ ); frontCold.renderOrder = 6; glows.add( frontCold );
    // ice: a heap of translucent cubes that rises with the cooling amount
    const ice = new Group(); H.add( ice );
    const cubeGeo = own( new RoundedBoxGeometry( 15, 15, 15, 2, 2.5 ) );
    // three layers 17 px apart, neighbours 18 px apart (no two cubes touch), the lowest layer just above the burner plate (y 86.5)
    for ( const [ x, y, z, ry ] of [ [ -27, -9.5, -9, 0.3 ], [ -9, -9.5, 9, -0.2 ], [ 9, -9.5, -9, 0.5 ], [ 27, -9.5, 9, -0.4 ], [ -18, -26.5, 0, 0.7 ], [ 0, -26.5, 0, 0.1 ], [ 18, -26.5, 0, -0.6 ], [ -9, -43.5, 0, 0.4 ], [ 9, -43.5, 0, -0.3 ] ] ) {
      const c = shadowed( new Mesh( cubeGeo, mat.ice ), true, true ); c.position.set( 60 + x, 88 + y, z ); c.rotation.set( 0.05 * ry, ry, 0.04 ); ice.add( c );
    }
    const fireNode = kit.node( 'fire' ), iceNode = kit.node( 'ice' );
    kit.register( 'flame', flame, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'frost', ice, { anchor: [ 60, 60, 0 ] } );

    // ---- pressure gauge (상변화): chrome bezel and housing, collar, pipe to the piston -------------------------------------------
    let pipe = null;
    if ( phase ) {
      const dial = kit.node( 'gaugeDial' ), dc = dial.localBounds.center;
      const bez = frame( 'gaugeDial' ); // GaugeNode local units (radius 80 + stroke, scaled 0.5 by PhET)
      mesh( new TorusGeometry( 85.5, 5.5, seg( 16 ), seg( 72 ) ), mat.chrome, bez, dc.x, dc.y, -2 );
      const housing = mesh( new CylinderGeometry( 88, 88, 26, seg( 72 ) ), mat.darkSteel, bez, dc.x, dc.y, -16 ); housing.rotation.x = Math.PI / 2;
      kit.register( 'gaugeBezel', bez, { anchor: [ dc.x, dc.y, 0 ] } );
      const collarNode = kit.node( 'collar' ), cc = collarNode.localBounds.center;
      const col3 = frame( 'collar' );
      const cy = mesh( new CylinderGeometry( 12.5, 12.5, collarNode.localBounds.width + 6, seg( 32 ) ), mat.chrome, col3, cc.x - 3, cc.y, 0 ); cy.rotation.z = Math.PI / 2;
      kit.register( 'gaugeCollar', col3, { anchor: [ cc.x, cc.y, 0 ] } );
      // DialGaugeNode connector (local): arm along y = 3 from x = 0, elbow down at x = 63 (ELBOW_LENGTH 60 + ELBOW_WIDTH 6 / 2), 16 px thick
      pipe = frame( 'connector' );
      const PR = 7.6, EX = 63, EY = 3, ER = 8;
      const arm = mesh( new CylinderGeometry( PR, PR, EX - ER + 3, seg( 24 ) ), mat.chrome, pipe, ( EX - ER - 3 ) / 2, EY, 0 ); arm.rotation.z = Math.PI / 2;
      const elbow = mesh( new TorusGeometry( ER, PR, seg( 16 ), seg( 16 ), Math.PI / 2 ), mat.chrome, pipe, EX - ER, EY + ER, 0 ); elbow.rotation.z = -Math.PI / 2;
      const down = mesh( new CylinderGeometry( PR, PR, 1, seg( 24 ) ), mat.chrome, pipe, EX, 0, 0 );
      pipe.userData.down = down; pipe.userData.geo = { EX, EY, ER };
      kit.register( 'gaugePipe', pipe, { anchor: [ 0, 0, 0 ] } );
    }

    // ---- registrations done; per-frame placement ---------------------------------------------------------------------------
    let t = 0;
    return {
      update( k ) {
        t += 1;
        setStudio( isDarkScreen() );
        drawAtoms( k.read( 'atoms' ) );
        // thermometer column: PhET's fluid rectangle (thermometer-local), from its top to its bottom
        const fb = fluidNode.bounds; // in thermometer coordinates (the rectangle is its child)
        columnH = Math.max( 0, fb.height );
        column.visible = columnH > 0.01;
        column.scale.set( 1, Math.max( 0.001, columnH ), 1 ); column.position.set( 0, fb.minY + columnH / 2, 0 );
        // grommet where the tube crosses the piston top (lid-local x of the thermometer axis, the thermometer lane)
        const tp = rel( lidNode, thermoNode )( 0, 0 );
        grommet.position.set( tp.x, 0, THERMO_Z );
        // heater: flame / ice where PhET shows its fire / ice picture, size from the model's heating-cooling amount
        const hc = k.read( 'heatCool' ) || 0;
        flame.visible = !!fireNode.visible && hc > 0;
        if ( flame.visible ) {
          const reach = Math.max( 0, 86 - flameTop );
          for ( let i = 0; i < tongues.length; i++ ) {
            const o = tongues[ i ], f = 1 + 0.06 * Math.sin( t * 0.21 + i * 1.7 ) + 0.04 * Math.sin( t * 0.37 + i );
            const hgt = Math.max( 6, reach * hc * o.userData.h * f ), r = o.userData.r * ( 0.65 + 0.35 * hc );
            o.scale.set( r, hgt, r * 0.8 );
          }
        }
        heatMat.opacity = flame.visible ? 0.55 * Math.min( 1, hc ) * ( 0.92 + 0.08 * Math.sin( t * 0.3 ) ) : 0;
        ice.visible = !!iceNode.visible && hc < 0;
        coldMat.opacity = ice.visible ? 0.4 * Math.min( 1, -hc ) : 0;
        rimHeat.visible = frontHeat.visible = heatMat.opacity > 0; rimCold.visible = frontCold.visible = coldMat.opacity > 0;
        if ( ice.visible ) { ice.position.y = -Math.min( 1, -hc ) * 52; }
        // gauge pipe: down to the piston top (to PhET's elbow length when the lid has blown off)
        if ( pipe ) {
          const conn = kit.node( 'connector' ), ext = kit.node( 'connectorExt' );
          const { EX, EY, ER } = pipe.userData.geo;
          const exploded = !!k.read( 'exploded' );
          let bottom = EY + ( ext && ext.rectHeight ? ext.rectHeight : 30 ) + 6;
          if ( !exploded ) { bottom = rel( conn, lidNode )( LX, -LID_T - 1 ).y; }
          const y0 = EY + ER - 0.5, len = Math.max( 1, bottom - y0 + 0.5 );
          pipe.userData.down.scale.set( 1, len, 1 ); pipe.userData.down.position.set( EX, y0 + len / 2, 0 );
          const fp = rel( lidNode, conn )( EX, 0 );
          pipeFlange.position.set( fp.x, 0, 0 );
          pipeFlange.visible = !exploded;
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
