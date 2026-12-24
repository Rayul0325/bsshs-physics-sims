// diffusion as a real-time 3D bench: an acrylic-and-steel diffusion box (steel side walls and floor, acrylic front and lid, a dark
// painted back panel) with a sliding partition: a plate that runs front to back in guide channels, with a pull tab through a slot in
// the front glass; removing the divider withdraws it backwards through a slot in the back panel. PhET's divider button stays the
// control; the plate follows the model's container.isDividedProperty.
// World units are layout pixels of the PhET screen (y up in the stage). Read-only: every place and size comes from the model
// (kit.read) times the sim's own model-view scale; the scene never writes the model.
// The particle model is two-dimensional: the spheres take PhET's positions and radii (particles1 / particles2); each particle keeps
// one fixed depth inside the box (derive.mjs particleDepth, a 「개념도」 choice) and they are painted far to near, so two spheres PhET
// lets overlap read as one in front of the other instead of cutting into each other. Colour: each particle's own colorProperty (the
// colour PhET paints its canvas particles and the species icons in its panels with). The 「고정」 view is the only 3D view
// (rotation off): its oblique depth cue is VERTICAL only (SHEAR_Y), so every horizontal position at the front plane stays PhET's.
// Readouts stay PhET 2D (data box, settings, centre of mass markers, flow-rate arrows, scale, stopwatch, the dashed divider line).
import {
  Group, Mesh, Color, SRGBColorSpace, MeshPhysicalMaterial, MeshBasicMaterial, BoxGeometry, SphereGeometry,
  BackSide, BufferAttribute, PMREMGenerator, MathUtils
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { particleViewRadius, particleDepth } from './derive.mjs';

const SHEAR_Y = -0.2;      // 「고정」: a point `z` px behind the front plane is drawn 0.2 z px higher (a view from slightly above, no sideways shift)
const SLOT = 0.5;          // clearance of the plate in the front-glass and back-panel slots (px)
const TAB_H = 40, TAB_LEN = 9; // pull tab: height (px) and how far it reaches forward of the plate's front edge (px)
const CHANNEL = 3;         // guide channel cheek width (px)
const CLEAR = 0.2;         // gap between the plate and its channel cheeks / between touching parts (px)
const SLIDE_FRAMES = 8;    // the plate slides in at most this many frames (or 350 ms, whichever is first)

/** A scenery paint (Color, ColorProperty, gradient) as a three.js Color, or null. */
function paintColor( paint ) {
  let p = paint;
  if ( p && Array.isArray( p.stops ) && p.stops.length ) { p = p.stops[ Math.round( 0.5 * ( p.stops.length - 1 ) ) ].color; }
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( p && typeof p === 'object' && typeof p.r === 'number' && typeof p.g === 'number' && typeof p.b === 'number' ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  return null;
}

/** A particle record's colorProperty (a detached copy: a Color, or { value: Color }) as a three.js Color, or null. */
function recordColor( rec ) {
  const c = rec && rec.colorProperty;
  const v = c && typeof c.r === 'number' ? c : c && c.value && typeof c.value.r === 'number' ? c.value : null;
  return v ? new Color().setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ) : null;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), glass: C( T.scene.material.glass.color ),
      dark: C( T.canvasDark ), bottom: C( T.scene.backdrop.bottom )
    };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) || 1; };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ----------------------------------------------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.5;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.35; kit.lights.key.intensity *= 0.8; kit.lights.fill.intensity *= 0.5;

    // ---- materials ------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    // the partition takes the colour PhET draws its divider line with (DividerNode stroke)
    const plateColor = paintColor( kit.node( 'dividerSolid' ).stroke ) || col.metal;
    const mat = {
      steel: phys( col.metal, { metalness: 1, roughness: 0.34, envMapIntensity: 1.1 } ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.14, envMapIntensity: 1.2 } ),
      pocket: phys( col.dark.clone().multiplyScalar( 0.6 ), { metalness: 0, roughness: 0.9 } ),
      backPanel: phys( col.dark.clone().lerp( col.metal, 0.06 ), { metalness: 0, roughness: 0.72, clearcoat: 0.3, clearcoatRoughness: 0.5 } ),
      acrylic: phys( col.glass, { roughness: 0.05, transparent: true, opacity: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4, depthWrite: false } ),
      lid: phys( col.glass, { roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4, depthWrite: false } ),
      plate: phys( plateColor, { metalness: 0.55, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.15, envMapIntensity: 1 } ),
      grip: phys( col.rubber, { roughness: 0.6, clearcoat: 0.3 } )
    };
    const unitBox = own( new BoxGeometry( 1, 1, 1 ) );
    /** Axis-aligned slab in the stage: x0..x1, layout y0..y1 (y down), z0..z1. */
    const placeSlab = ( m, x0, x1, y0, y1, z0, z1 ) => {
      const w = Math.max( 1e-3, x1 - x0 ), h = Math.max( 1e-3, y1 - y0 ), d = Math.max( 1e-3, z1 - z0 );
      m.position.set( ( x0 + x1 ) / 2, -( y0 + y1 ) / 2, ( z0 + z1 ) / 2 ); m.scale.set( w, h, d );
    };
    const slab = ( m, parent, name, ...box ) => { const o = new Mesh( unitBox, m ); o.name = name; placeSlab( o, ...box ); parent.add( o ); return o; };

    // ---- stage: the followed screen view, y up, with the vertical oblique shear (the plane z = 0 stays on the 2D art) ----
    const root = new Group(); kit.follow( root, 'view' );
    const S = new Group(); S.matrixAutoUpdate = false;
    S.matrix.set( 1, 0, 0, 0, 0, -1, -SHEAR_Y, 0, 0, 0, 1, 0, 0, 0, 0, 1 );
    root.add( S );

    // ---- seamless dark studio backdrop: PhET draws this screen's labels (time speed, data box title) in white on its black
    // background, so the backdrop stays dark (canvasDark, lifted slightly toward the floor) to keep that text readable --------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.dark ).lerp( col.bottom, 0.1 * t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );

    // ---- the box: every length is a model length times the sim's model-view scale ----------------------------------------
    // The model's box is fixed (no resize handle, no lid in this sim): read once.
    const e = kit.read( 'mvt' ), k = e[ 0 ], pos = kit.read( 'containerPos' ) || { x: 0, y: 0 };
    const xR = k * pos.x + e[ 6 ], yB = e[ 4 ] * pos.y + e[ 7 ];               // inner right / bottom faces (layout px)
    const innerW = kit.read( 'containerWidth' ) * k, innerH = kit.read( 'containerHeight' ) * k;
    const xL = xR - innerW, yT = yB - innerH;                                   // inner left / top faces: the bounds the particles bounce off
    const w = kit.read( 'wallThickness' ) * k, D = kit.read( 'containerDepth' ) * k;
    const dx = k * kit.read( 'dividerX' ) + e[ 6 ], th = kit.read( 'dividerThickness' ) * k;
    const px0 = dx - th / 2, px1 = dx + th / 2;                                 // the plate's faces = the model's left/right halves' inner faces
    const ZL = -D / 2;                                                          // middle of the box (the particle group's anchor)
    const SPECIES2 = 500;                                                       // species 2 continues the depth sequence after this offset

    const box = new Group(); box.name = 'box'; S.add( box );
    // walls lie outside the inner bounds; no two slabs overlap (no z-fighting at corners)
    slab( mat.steel, box, 'wallBottom', xL - w, xR + w, yB, yB + w, -D, 0 );
    slab( mat.steel, box, 'wallLeft', xL - w, xL, yT - w, yB, -D, 0 );
    slab( mat.steel, box, 'wallRight', xR, xR + w, yT - w, yB, -D, 0 );
    // back panel with the slot the partition is withdrawn through, and a shallow dark pocket strip behind the slot
    slab( mat.backPanel, box, 'backPanel', xL - w, px0 - SLOT, yT - w, yB + w, -D - 2.5, -D );
    slab( mat.backPanel, box, 'backPanel', px1 + SLOT, xR + w, yT - w, yB + w, -D - 2.5, -D );
    slab( mat.backPanel, box, 'backPanel', px0 - SLOT, px1 + SLOT, yT - w, yT, -D - 2.5, -D );
    slab( mat.backPanel, box, 'backPanel', px0 - SLOT, px1 + SLOT, yB, yB + w, -D - 2.5, -D );
    slab( mat.pocket, box, 'pocket', px0 - SLOT - 2, px1 + SLOT + 2, yT - w, yB + w, -D - 6, -D - 2.5 );
    // lid: steel edge bars front and back, acrylic between them
    slab( mat.steel, box, 'lidBarFront', xL, xR, yT - w, yT, -w, 0 );
    slab( mat.steel, box, 'lidBarBack', xL, xR, yT - w, yT, -D, -D + w );
    const lid = slab( mat.lid, box, 'lid', xL, xR, yT - w, yT, -D + w, -w );
    lid.renderOrder = 5; lid.userData.noPick = true;
    // guide channels the plate runs in: on the back panel and inside the front glass (clear of the particle layer at z = -D/2)
    for ( const [ z0, z1 ] of [ [ -D, -D + 6 ], [ -6.6, -0.6 ] ] ) {
      slab( mat.steel, box, 'channel', px0 - CLEAR - CHANNEL, px0 - CLEAR, yT, yB, z0, z1 );
      slab( mat.steel, box, 'channel', px1 + CLEAR, px1 + CLEAR + CHANNEL, yT, yB, z0, z1 );
    }
    // front glass, split at the slot the partition's pull tab comes through
    for ( const [ x0, x1 ] of [ [ xL, px0 - SLOT ], [ px1 + SLOT, xR ] ] ) {
      const g = slab( mat.acrylic, box, 'frontGlass', x0, x1, yT, yB, -0.6, 0 );
      g.renderOrder = 6; g.userData.noPick = true;
    }
    let boxValue = 0;
    kit.register( 'container', box, { anchor: [ ( xL + xR ) / 2, -( yT + yB ) / 2, 0 ], value: () => boxValue } );

    // ---- the sliding partition -------------------------------------------------------------------------------------------
    // A plate as tall as the gas space (lid to floor) and as thick as the model's divider, running front to back in the guide
    // channels, with a rubber-gripped pull tab through the front slot. Removing the divider withdraws it BACKWARDS through the slot in
    // the back panel into the pocket behind it: nothing of it ever leaves the box outline, so it never leaves the display or passes
    // behind a PhET panel. The part behind the back panel is not drawn (it would only show as a sliver above the panel in the oblique
    // view). The BLADE (plate inside the gas space) is what PhET's solid divider line stands for: visible exactly while divided.
    const pzBack = -D + 0.5, pzFront = -1.0, plateLen = pzFront - pzBack;     // lowered plate depth range
    const tabY0 = ( yT + yB ) / 2 - TAB_H / 2, tabY1 = ( yT + yB ) / 2 + TAB_H / 2;
    const bladeGroup = new Group(); bladeGroup.name = 'dividerBlade'; S.add( bladeGroup );
    const blade = new Mesh( unitBox, mat.plate ); blade.name = 'blade'; bladeGroup.add( blade );
    const tabGroup = new Group(); tabGroup.name = 'dividerTab'; S.add( tabGroup );
    const tab = new Group(); tab.name = 'pullTab'; tabGroup.add( tab );
    slab( mat.plate, tab, 'tabPlate', px0, px1, tabY0, tabY1, pzFront, pzFront + TAB_LEN - 3 );
    slab( mat.grip, tab, 'tabGrip', px0, px1, tabY0 - 1, tabY1 + 1, pzFront + TAB_LEN - 3, pzFront + TAB_LEN );
    kit.register( 'divider', bladeGroup, { anchor: [ dx, -( yT + yB ) / 2, 0 ] } );
    kit.register( 'dividerFace', bladeGroup, { anchor: [ dx, -( yT + yB ) / 2, 0 ] } );
    kit.register( 'dividerHandle', tabGroup, { anchor: [ dx, -( yT + yB ) / 2, pzFront + TAB_LEN / 2 ] } );
    let slide = null, lastT = null;
    const placePlate = s => {                                                   // s: how far (px) the plate has been withdrawn
      const front = pzFront - s, back = Math.max( pzBack - s, -D );           // clipped at the back panel's inner face
      bladeGroup.visible = front - back > 1;
      if ( bladeGroup.visible ) { placeSlab( blade, px0, px1, yT, yB, back, front ); }
      tab.position.z = -s;
    };
    // ---- particles: glossy spheres from the model lists, coloured like PhET's own particles --------------------------
    const detail = kit.quality.detail;
    const sphereGeo = own( new SphereGeometry( 1, detail > 0.6 ? 18 : 10, detail > 0.6 ? 12 : 8 ) );
    // one instanced mesh for both species (per-instance colour), filled far to near each frame. The spheres do not write depth, so a
    // nearer sphere paints over a farther one whole (instances draw in order within the one draw call) and two spheres PhET lets
    // overlap never show a cut seam; they still depth-test against the box, the partition and the glass (drawn before / after them).
    const ballMat = phys( col.metal.clone().setScalar( 1 ), { roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9, depthWrite: false } );
    const particleGroup = new Group(); particleGroup.name = 'particles'; S.add( particleGroup );
    const MAX = 800;
    const speciesColor = [ col.metal.clone(), col.metal.clone() ];
    const speciesColorInit = () => speciesColor[ 0 ];
    const balls = kit.instances( sphereGeo, ballMat, MAX ); balls.userData.noPick = true; balls.count = 0; balls.renderOrder = 3; particleGroup.add( balls );
    balls.setColorAt( 0, speciesColorInit() ); // allocate the per-instance colour before the kit precompiles the shaders
    const draw = []; // { x, y, z, r, s } reused
    const fill = ( p1, p2, rMax ) => {
      let n = 0;
      [ p1, p2 ].forEach( ( list, s ) => {
        const c = list && list.length ? recordColor( list[ 0 ] ) : null;
        if ( c ) { speciesColor[ s ].copy( c ); }
        ( list || [] ).forEach( ( rec, i ) => {
          if ( n >= MAX || typeof rec._x !== 'number' ) { return; }
          const d = draw[ n ] || ( draw[ n ] = {} );
          d.x = k * rec._x + e[ 6 ]; d.y = -( e[ 4 ] * rec._y + e[ 7 ] ); d.r = particleViewRadius( rec._radius, k ); d.s = s;
          d.z = particleDepth( i + s * SPECIES2, D, rMax );
          n++;
        } );
      } );
      const order = draw.slice( 0, n ).sort( ( a, b ) => a.z - b.z );
      order.forEach( ( d, j ) => { kit.setInstance( balls, j, d.x, d.y, d.z, d.r ); balls.setColorAt( j, speciesColor[ d.s ] ); } );
      balls.count = n; balls.instanceMatrix.needsUpdate = true;
      if ( balls.instanceColor ) { balls.instanceColor.needsUpdate = true; }
    };
    let firstRadius = null;
    kit.register( 'particles', particleGroup, { anchor: [ ( xL + xR ) / 2, -( yT + yB ) / 2, ZL ], value: () => firstRadius } );

    return {
      update( kt ) {
        boxValue = ( innerW + 2 * w ) * viewScale();
        // partition: in the box while the model is divided. Putting it back slides it in from the back pocket in at most SLIDE_FRAMES
        // frames / 350 ms (a view animation only; PhET restarts the particles on their own sides, clear of the plate). Removing it is
        // immediate: the model frees the particles at once, and a plate still sliding out would have them pass through it.
        const target = kt.read( 'divided' ) ? 0 : 1;
        const now = performance.now(), dt = lastT === null ? 0 : now - lastT;
        lastT = now;
        if ( slide === null ) { slide = target; }
        else if ( slide !== target ) {
          const step = target > slide ? 1 : Math.max( 1 / SLIDE_FRAMES, dt / 350 );
          slide = target > slide ? Math.min( target, slide + step ) : Math.max( target, slide - step );
        }
        placePlate( plateLen * slide * slide * ( 3 - 2 * slide ) );
        const p1 = kt.read( 'p1' ), p2 = kt.read( 'p2' );
        const rMax = Math.max( kt.read( 'radiusMax1' ) || 250, kt.read( 'radiusMax2' ) || 250 ) * k; // the radius spinners' upper end
        fill( p1, p2, rMax );
        firstRadius = p1 && p1.length && typeof p1[ 0 ]._radius === 'number' ? particleViewRadius( p1[ 0 ]._radius, k ) : null;
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
