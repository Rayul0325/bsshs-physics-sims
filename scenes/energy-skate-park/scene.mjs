// energy-skate-park as a real-time 3D skate park. Four screens share this file (소개, 측정, 그래프, 놀이터). World units are
// layout pixels of the PhET screen (y up inside each stage); everything follows a 2D node (kit.follow, kit.pool) or is read from
// the model (kit.read). Read-only: the scene never writes the model.
//   - ramps: one per model track (pool `tracks`, created and removed with the model list, so the playground's toolbox tracks
//     work too). The riding line is the model's own spline (derive.splineAt on the coefficients the model holds), sampled the way
//     PhET's road is; the deck is a plywood plank 2 H thick around that line with steel side channels, D deep. Control points of
//     configurable tracks are red knobs exactly where PhET's 17 px circles are (their colour read from PhET's own node).
//   - supports: steel posts under every ramp down to the floor or to the next deck below, rebuilt when a track changes.
//   - skater: a jointed mannequin on a skateboard (owner decision: no face, no clothing pattern), placed by PhET's SkaterNode
//     matrix (model position, angle, mass scale and direction) and standing on the deck surface, H above the model line.
//   - PhET 2D on top: control panels, energy bar graph, pie chart, speedometer, graphs, measuring tape, stopwatch, reference
//     height, grid, the skater's model point (red dot) and the path samples; the planar tools hide in 돌려 보기 (orbitHide).
import {
  Group, Mesh, Color, Vector3, Vector2, Matrix4, MeshStandardMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute,
  CylinderGeometry, SphereGeometry, PlaneGeometry, CapsuleGeometry, TorusGeometry, LatheGeometry, ExtrudeGeometry, Shape,
  CanvasTexture, SRGBColorSpace, RepeatWrapping, BackSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils, Fog, Plane
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MVT, toLayout, splineAt, trackCenterline } from './derive.mjs';
import { portraitOrbitTarget, isTallView } from '../energy-skate-park-basics/deck.mjs'; // the portrait 돌려 보기 turn centre, shared
import { characterLook } from '../energy-skate-park-basics/figure.mjs'; // the character's colours and height read from PhET's picture, shared

// ---- dimensions (layout px; 61.4 px = 1 m) -----------------------------------------------------------------------------
const H = 6;                     // half thickness of a deck around the model's track line (PhET's road is 12 px wide); the skater stands H above that line
const D = 38;                    // deck depth (z). Board and wheels are at most 28.2 px wide (100 kg, mass scale 0.614): they ride inside |z| < 14.1
const FLOOR = MVT.originY - H;   // floor surface: model ground y = 0 is H below it, as the track line is H below a deck surface
const KNOB_R = 17, KNOB_T = 6;   // ControlPointNode: Circle radius 17, stroke 2 (the rim)
const FRONT_LANE = D / 2 + KNOB_T + 15; // the skater off any track, overlapping a deck in the picture, passes in front of decks and knobs
const LEG_R = 1.8, LEG_STEP = 84, LEG_Z = D / 2 - 2.5; // posts clear the wheels (|z| < 14.1) when the skater rides inside a loop
const CORK = D / 2 + 4;          // a track that crosses itself (the loop) is led backward so its two passes are 2 CORK apart in z
const SKATER = { w: 180, h: 242 }; // PhET skater image size (all eight characters): the SkaterNode matrix maps this rectangle
const SAG_MAX = 9;               // largest lift for a curved deck (layout px)
const WHEEL_BASE = 47, WHEEL_R = 7; // half distance of the two trucks and wheel radius on the 3D board (skater-image px)
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
/** Deterministic hash noise in [0, 1) (scenes may not use Math.random). */
const noise = ( i, j ) => { const s = Math.sin( i * 127.1 + j * 311.7 ) * 43758.5453; return s - Math.floor( s ); };

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Arc length along a polyline of {x, y}. */
function arcLengths( line ) {
  const s = new Float64Array( line.length );
  for ( let i = 1; i < line.length; i++ ) { s[ i ] = s[ i - 1 ] + Math.hypot( line[ i ].x - line[ i - 1 ].x, line[ i ].y - line[ i - 1 ].y ); }
  return s;
}

/** First self-crossing of a polyline (segments i and j, j > i + 2): arc lengths at the crossing, or null. */
function selfCrossing( line, s ) {
  const n = line.length;
  for ( let i = 0; i < n - 1; i++ ) {
    const a = line[ i ], b = line[ i + 1 ];
    for ( let j = i + 3; j < n - 1; j++ ) {
      const c = line[ j ], d = line[ j + 1 ];
      const den = ( b.x - a.x ) * ( d.y - c.y ) - ( b.y - a.y ) * ( d.x - c.x );
      if ( Math.abs( den ) < 1e-9 ) { continue; }
      const t = ( ( c.x - a.x ) * ( d.y - c.y ) - ( c.y - a.y ) * ( d.x - c.x ) ) / den;
      const v = ( ( c.x - a.x ) * ( b.y - a.y ) - ( c.y - a.y ) * ( b.x - a.x ) ) / den;
      if ( t >= 0 && t <= 1 && v >= 0 && v <= 1 ) { return { s1: s[ i ] + t * ( s[ i + 1 ] - s[ i ] ), s2: s[ j ] + v * ( s[ j + 1 ] - s[ j ] ) }; }
    }
  }
  return null;
}

const smooth = t => { const x = MathUtils.clamp( t, 0, 1 ); return x * x * ( 3 - 2 * x ); };

/**
 * z of the deck centre along the track: 0, except a track that crosses itself (the loop): from its first pass through the crossing
 * on, it is led backward to -2 CORK, so the second pass runs a deck width plus 8 px behind the first, and the exit stays there. It
 * never comes forward of z = 0, so the front lane of the skater (FRONT_LANE) stays clear of every deck and knob.
 */
function depthProfile( s, crossing ) {
  const z = new Float64Array( s.length );
  if ( !crossing ) { return z; }
  const { s1, s2 } = crossing;
  for ( let i = 0; i < s.length; i++ ) {
    const si = s[ i ];
    if ( si <= s1 ) { z[ i ] = 0; }
    else if ( si <= s2 ) { z[ i ] = -2 * CORK * smooth( ( si - s1 ) / ( s2 - s1 ) ); }
    else { z[ i ] = -2 * CORK; } // the exit runs on behind: a skater on it reaches up past the loop's lower half
  }
  return z;
}

/** Value of a per-sample array at arc length `at` (linear). */
function atArc( s, arr, at ) {
  if ( at <= s[ 0 ] ) { return arr[ 0 ]; }
  for ( let i = 1; i < s.length; i++ ) { if ( s[ i ] >= at ) { const t = ( at - s[ i - 1 ] ) / ( s[ i ] - s[ i - 1 ] || 1 ); return arr[ i - 1 ] + t * ( arr[ i ] - arr[ i - 1 ] ); } }
  return arr[ arr.length - 1 ];
}

/** Arc length of parameter u on a sampled line (samples carry their u). */
function arcOfU( line, s, u ) {
  if ( u <= line[ 0 ].u ) { return 0; }
  for ( let i = 1; i < line.length; i++ ) { if ( line[ i ].u >= u ) { const t = ( u - line[ i - 1 ].u ) / ( line[ i ].u - line[ i - 1 ].u || 1 ); return s[ i - 1 ] + t * ( s[ i ] - s[ i - 1 ] ); } }
  return s[ s.length - 1 ];
}

/**
 * Deck geometry in stage coordinates (y up): a plank of thickness 2 H around the riding line, depth D around z(s). Two groups:
 * 0 = the two riding faces (plywood, u = arc length / 19 px for the lane line), 1 = side channels and end caps (steel).
 */
function deckGeometry( line, s, zs ) {
  const n = line.length, pos = [], nor = [], uv = [], idx = [[], []];
  const P = line.map( p => new Vector3( p.x, -p.y, 0 ) );
  const T = P.map( ( p, i ) => P[ Math.min( n - 1, i + 1 ) ].clone().sub( P[ Math.max( 0, i - 1 ) ] ).normalize() );
  const N = T.map( t => new Vector3( -t.y, t.x, 0 ) );
  const vert = ( p, nn, u, v ) => { pos.push( p.x, p.y, p.z ); nor.push( nn.x, nn.y, nn.z ); uv.push( u, v ); return pos.length / 3 - 1; };
  const at = ( i, side, zSide ) => new Vector3( P[ i ].x + N[ i ].x * H * side, P[ i ].y + N[ i ].y * H * side, zs[ i ] + zSide * D / 2 );
  // a quad a-b-c-d facing `want` (the order is chosen so the triangle normal agrees with `want`)
  const quad = ( g, a, b, c, d, want ) => {
    const pa = new Vector3().fromArray( pos, a * 3 ), pb = new Vector3().fromArray( pos, b * 3 ), pc = new Vector3().fromArray( pos, c * 3 );
    const f = pb.sub( pa ).cross( pc.sub( pa ) );
    if ( f.dot( want ) >= 0 ) { idx[ g ].push( a, b, c, a, c, d ); } else { idx[ g ].push( a, c, b, a, d, c ); }
  };
  const strip = ( g, side0, z0, side1, z1, normalOf, vOf, uScale ) => {
    const base = pos.length / 3;
    for ( let i = 0; i < n; i++ ) { const nn = normalOf( i ); vert( at( i, side0, z0 ), nn, s[ i ] / uScale, vOf( 0 ) ); vert( at( i, side1, z1 ), nn, s[ i ] / uScale, vOf( 1 ) ); }
    for ( let i = 0; i < n - 1; i++ ) { const a = base + 2 * i; quad( g, a, a + 2, a + 3, a + 1, normalOf( i ) ); }
  };
  const ZP = new Vector3( 0, 0, 1 ), ZM = new Vector3( 0, 0, -1 );
  strip( 0, 1, -1, 1, 1, i => N[ i ], v => v, 19 );                         // riding face on the +N side
  strip( 0, -1, -1, -1, 1, i => N[ i ].clone().negate(), v => v, 19 );      // riding face on the -N side
  strip( 1, 1, 1, -1, 1, () => ZP, v => v, 40 );                            // front side channel
  strip( 1, 1, -1, -1, -1, () => ZM, v => v, 40 );                          // back side channel
  for ( const [ i, t ] of [ [ 0, T[ 0 ].clone().negate() ], [ n - 1, T[ n - 1 ] ] ] ) { // end caps
    const a = vert( at( i, 1, -1 ), t, 0, 0 ), b = vert( at( i, 1, 1 ), t, 1, 0 ), c = vert( at( i, -1, 1 ), t, 1, 1 ), d = vert( at( i, -1, -1 ), t, 0, 1 );
    quad( 1, a, b, c, d, t );
  }
  const g = new BufferGeometry();
  g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
  g.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
  g.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) );
  g.setIndex( [ ...idx[ 0 ], ...idx[ 1 ] ] );
  g.addGroup( 0, idx[ 0 ].length, 0 ); g.addGroup( idx[ 0 ].length, idx[ 1 ].length, 1 );
  g.computeBoundingSphere();
  return g;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      text: C( T.text ), surface: C( T.surface ), line: C( T.line ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      wood: C( T.physics.insulator ), copper: C( T.physics.copper ), energy: C( T.physics.energy )
    };
    col.concrete = col.line.clone().lerp( col.text, 0.22 );
    col.plywood = col.wood.clone().lerp( col.surface, 0.18 );
    col.maple = col.wood.clone().lerp( col.copper, 0.32 );
    col.mannequin = col.wood.clone().lerp( col.surface, 0.42 );
    col.joint = col.wood.clone().lerp( col.surface, 0.12 );
    col.urethane = col.plastic.clone().lerp( col.energy, 0.18 );
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    // plain PBR only: fewer shader programs under software GL
    const std = ( color, o ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const detail = kit.quality && kit.quality.detail !== undefined ? kit.quality.detail : 1;
    const seg = n => Math.max( 6, Math.round( n * ( 0.5 + 0.5 * detail ) ) );

    // ---- reflections, light rig and distance haze (restored on dispose) --------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    const fogWas = scene3 ? scene3.fog : null;
    const clipWas = renderer ? renderer.localClippingEnabled : false;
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
      ambient.intensity *= 0.4; fill.intensity *= 0.55; key.intensity *= 0.95;
      key.position.set( -0.35, 0.85, 0.75 ).multiplyScalar( 900 ); key.shadow.radius = 5; key.shadow.blurSamples = 12; key.shadow.bias = -0.0005;
      scene3.fog = new Fog( col.bottom.clone(), 3200, 9000 );
      renderer.localClippingEnabled = true; // decks are cut at the floor (floorClip); restored in dispose under the same condition
    }

    // ---- stages: followed frames with y up (no oblique shear: the fixed view is a true perspective, so a skater that steps in
    // front of a deck still stands on the same floor) ------------------------------------------------------------------------
    const frame = nodeId => {
      const root = new Group(); kit.follow( root, nodeId );
      const stage = new Group(); stage.matrixAutoUpdate = false; stage.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( stage );
      return { root, stage };
    };
    const lay = frame( 'view' );
    const S = lay.stage;

    // ---- studio sky and a concrete floor that fades into the haze ---------------------------------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false, fog: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    const concrete = own( canvasTexture( 256, 256, ( g, w, h ) => {
      g.fillStyle = hex( col.concrete ); g.fillRect( 0, 0, w, h );
      for ( let j = 0; j < h; j += 2 ) { for ( let i = 0; i < w; i += 2 ) { const v = noise( i, j ); g.fillStyle = withAlpha( v > 0.5 ? col.surface : col.text, Math.abs( v - 0.5 ) * 0.16 ); g.fillRect( i, j, 2, 2 ); } }
      g.fillStyle = withAlpha( col.text, 0.22 ); g.fillRect( 0, 0, w, 2 ); g.fillRect( 0, 0, 2, h ); // expansion joints, one per tile
    } ) );
    concrete.wrapS = concrete.wrapT = RepeatWrapping; concrete.repeat.set( 4200 / 246, 6000 / 246 ); // a joint every 4 m
    const floorMat = std( col.surface, { map: concrete, roughness: 0.92, metalness: 0 } );
    // the floor is painted first and writes no depth: nothing that stands on it is sliced by it. What would reach below its surface
    // (the bottom of a deck whose riding line touches the ground) is cut away at the floor plane instead (floorClip on the deck
    // materials), so a deck rests on the floor and never comes out through the slab's front edge. A control-point knob at ground
    // level stays whole: PhET draws that circle over the earth band and it is what a press grabs.
    const FLOOR_SPLIT = D / 2 + KNOB_T + 2;
    floorMat.depthWrite = false;
    const floor = mesh( new PlaneGeometry( 4200, 6000 ), floorMat, S, L( 512, FLOOR, FLOOR_SPLIT - 3000 ) );
    floor.rotation.x = -Math.PI / 2; floor.castShadow = false; floor.renderOrder = -8; floor.userData.noPick = true;
    const stripMat = own( floorMat.clone() );
    const strip = mesh( new PlaneGeometry( 4200, 100 - FLOOR_SPLIT ), stripMat, S, L( 512, FLOOR, ( 100 + FLOOR_SPLIT ) / 2 ) );
    strip.rotation.x = -Math.PI / 2; strip.castShadow = false; strip.renderOrder = -7; strip.userData.noPick = true;
    const frontMat = std( col.concrete.clone().lerp( col.text, 0.12 ), { roughness: 0.95 } );
    const slabFront = mesh( new PlaneGeometry( 4200, 400 ), frontMat, S, L( 512, FLOOR + 200, 100 ) );
    // the slab's front face is the earth band of the 2D picture: drawn first and without depth, so what PhET draws over the earth
    // (the bottom of a ramp that touches the ground, the knob of a control point at ground level) is not cut off by it
    frontMat.depthWrite = false; slabFront.renderOrder = -7;
    slabFront.castShadow = false; slabFront.receiveShadow = false; slabFront.userData.noPick = true;

    // ---- materials of the park ---------------------------------------------------------------------------------------------
    const laneTexture = dashed => own( canvasTexture( 64, 64, ( g, w, h ) => { // one period: 11 px dash + 8 px gap of PhET's centre line
      g.fillStyle = hex( col.plywood ); g.fillRect( 0, 0, w, h );
      for ( let j = 0; j < h; j += 4 ) { g.fillStyle = withAlpha( col.maple, 0.08 + 0.1 * noise( 3, j ) ); g.fillRect( 0, j, w, 2 ); } // grain along the deck
      g.fillStyle = withAlpha( col.text, 0.75 );
      g.fillRect( 0, h * 0.47, dashed ? w * 11 / 19 : w, h * 0.06 );
    } ) );
    const lanes = { dashed: laneTexture( true ), solid: laneTexture( false ) };
    for ( const t of Object.values( lanes ) ) { t.wrapS = RepeatWrapping; }
    const mat = {
      deck: std( col.surface, { map: lanes.dashed, roughness: 0.62, metalness: 0 } ),
      steel: std( col.metal.clone().lerp( col.text, 0.42 ), { roughness: 0.4, metalness: 0.6 } ),
      galv: std( col.metal.clone().lerp( col.line, 0.3 ), { roughness: 0.45, metalness: 0.8 } ),
      mannequin: std( col.mannequin, { roughness: 0.48, metalness: 0 } ),
      joint: std( col.joint, { roughness: 0.42, metalness: 0 } ),
      maple: std( col.maple, { roughness: 0.55 } ),
      grip: std( col.rubber, { roughness: 0.95 } ),
      truck: std( col.metal, { roughness: 0.28, metalness: 0.95 } ),
      urethane: std( col.urethane, { roughness: 0.5 } ),
      rim: std( col.text, { roughness: 0.5 } )
    };
    // world-space plane of the floor surface (normal up), refreshed each frame from the stage's world matrix; it keeps what is above
    const floorClip = new Plane();
    const placeFloorClip = () => {
      S.updateWorldMatrix( true, false );
      floorClip.setFromNormalAndCoplanarPoint( new Vector3( 0, 1, 0 ), new Vector3( 0, -FLOOR - 0.4, 0 ) ).applyMatrix4( S.matrixWorld );
    };
    placeFloorClip();
    mat.deck.clippingPlanes = [ floorClip ]; mat.steel.clippingPlanes = [ floorClip ];
    // control-point knobs take PhET's own fill (ControlPointNode fill and its darker highlight), read from the node at run time
    const knobMat = std( col.surface, { roughness: 0.35, metalness: 0.05 } );
    let knobFill = null;
    const syncKnobColour = () => {
      const layer = kit.node( 'trackLayer' );
      for ( const tn of layer.children ) {
        for ( const c of tn.children ) {
          if ( c.controlPoint && c.fill ) { if ( c.fill !== knobFill ) { knobFill = c.fill; knobMat.color.set( knobFill ); } return; }
        }
      }
    };

    // ---- ramps: one per model track ----------------------------------------------------------------------------------------
    const tracks = new Map(); // pool key -> { line, s, z, visible, sig }
    let supportsDirty = true;
    const configurable = !!kit.read( 'tracksConfigurable' ), draggable = !!kit.read( 'tracksDraggable' );
    const knobGeo = own( new CylinderGeometry( KNOB_R, KNOB_R, KNOB_T, seg( 40 ) ) ); knobGeo.rotateX( Math.PI / 2 );
    const rimGeo = own( new TorusGeometry( KNOB_R, 1, 8, seg( 40 ) ) );
    // shape of a model track (riding line, arc length, z profile), cached by its spline coefficients (both pools use it)
    const shapes = new Map();
    const shapeOf = rec => {
      if ( !rec.xSpline || !rec.ySpline ) { return null; }
      const sig = `${rec.xSpline.yl.join( ',' )}|${rec.ySpline.yl.join( ',' )}|${rec.xSpline.kl.join( ',' )}|${rec.ySpline.kl.join( ',' )}`;
      let sh = shapes.get( sig );
      if ( !sh ) {
        const line = trackCenterline( rec.xSpline, rec.ySpline ), s = arcLengths( line );
        sh = { sig, line, s, z: depthProfile( s, selfCrossing( line, s ) ) };
        if ( shapes.size > 64 ) { shapes.clear(); }
        shapes.set( sig, sh );
      }
      return sh;
    };
    const flipStage = o => { const st = new Group(); st.matrixAutoUpdate = false; st.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); o.add( st ); return st; };
    // knobs on the deck's front side, centred on PhET's control-point circles (the press goes to those circles)
    const buildKnobs = ( group, rec, sh ) => {
      for ( const k of [ ...group.children ] ) { group.remove( k ); }
      const n = rec.x.length;
      for ( let i = 0; i < n; i++ ) {
        const cp = rec.controlPoints && rec.controlPoints[ i ];
        if ( cp && cp.visible === false ) { continue; }
        const p = toLayout( { x: rec.x[ i ], y: rec.y[ i ] } ), zc = atArc( sh.s, sh.z, arcOfU( sh.line, sh.s, i / n ) );
        const k = new Group(); k.position.copy( L( p.x, p.y, zc + D / 2 + KNOB_T / 2 ) );
        k.add( shadowed( new Mesh( knobGeo, knobMat ), true, false ) );
        const rim = new Mesh( rimGeo, mat.rim ); rim.position.z = KNOB_T / 2 - 0.5; k.add( rim );
        group.add( k );
      }
      return group.children.map( k => [ k.position.x, -k.position.y, k.position.z ] );
    };
    const visibleOf = rec => !!( rec.physicalProperty || rec.draggingProperty );
    // 놀이터: the whole track is grabbed by its road (TrackDragHandler) and its knobs, so deck and knobs are one draggable object.
    // 측정, 그래프: the road takes no press (no listener: scenery's hit test passes it), only the control points do, so the knobs are a
    // draggable pool of their own and the deck is not draggable. 소개: no knobs, nothing to grab.
    const knobsInTrack = configurable && draggable;
    kit.pool( 'tracks', {
      draggable,
      anchor: [ 0, 0, 0 ],
      create() {
        const o = new Group(); o.name = 'track';
        const st = flipStage( o );
        const deck = shadowed( new Mesh( new BufferGeometry(), [ mat.deck, mat.steel ] ) ); deck.name = 'deck'; st.add( deck );
        const knobs = new Group(); knobs.name = 'knobs'; st.add( knobs );
        o.userData = { deck, knobs };
        return o;
      },
      update( o, rec, info ) {
        const visible = visibleOf( rec ), sh = shapeOf( rec );
        if ( !sh ) { o.visible = false; return; }
        let t = tracks.get( info.key );
        if ( !t || t.sig !== sh.sig ) {
          const { deck, knobs } = o.userData;
          deck.geometry.dispose(); deck.geometry = deckGeometry( sh.line, sh.s, sh.z );
          if ( knobsInTrack ) { buildKnobs( knobs, rec, sh ); }
          t = { ...sh, visible, rec: { xSpline: rec.xSpline, ySpline: rec.ySpline } };
          tracks.set( info.key, t );
          supportsDirty = true;
        }
        if ( t.visible !== visible ) { t.visible = visible; supportsDirty = true; }
        o.visible = visible;
      },
      dispose( o, info ) { tracks.delete( info.key ); supportsDirty = true; }
    } );
    if ( configurable && !draggable ) {
      kit.pool( 'knobs', {
        draggable: true,
        anchor: [ 0, 0, 0 ],
        create() { const o = new Group(); o.name = 'trackKnobs'; const st = flipStage( o ); const g = new Group(); st.add( g ); o.userData = { g, sig: '' }; return o; },
        update( o, rec ) {
          const sh = shapeOf( rec );
          if ( !sh ) { o.visible = false; return; }
          if ( o.userData.sig !== sh.sig ) { o.userData.sig = sh.sig; buildKnobs( o.userData.g, rec, sh ); }
          o.visible = visibleOf( rec );
        }
      } );
    }

    // ---- supports: steel posts under the decks ---------------------------------------------------------------------------
    const supports = new Group(); supports.name = 'supports'; S.add( supports );
    let supportMesh = null, plateMesh = null, postSpans = [];
    const legGeo = own( new CylinderGeometry( LEG_R, LEG_R, 1, seg( 12 ) ) ), plateGeo = own( new CylinderGeometry( 5.5, 6, 2, seg( 20 ) ) );
    function rebuildSupports() {
      supportsDirty = false;
      for ( const m of [ supportMesh, plateMesh ] ) { if ( m ) { supports.remove( m ); m.geometry.dispose(); } }
      supportMesh = plateMesh = null;
      const live = [ ...tracks.values() ].filter( t => t.visible );
      // the deck surfaces a post can stand on: every visible deck's upper face where it crosses x (layout y of that face)
      const surfacesAt = ( x, skip ) => {
        const out = [];
        for ( const t of live ) {
          for ( let i = 0; i < t.line.length - 1; i++ ) {
            if ( t === skip.t && Math.abs( t.s[ i ] - skip.s ) < 40 ) { continue; }
            const a = t.line[ i ], b = t.line[ i + 1 ];
            if ( ( a.x - x ) * ( b.x - x ) > 0 || a.x === b.x ) { continue; }
            const y = a.y + ( b.y - a.y ) * ( x - a.x ) / ( b.x - a.x ), slope = Math.abs( ( b.y - a.y ) / ( b.x - a.x ) );
            out.push( { t, y: y - H * Math.sqrt( 1 + slope * slope ) } );
          }
        }
        return out;
      };
      const legs = [], plates = [];
      for ( const t of live ) {
        const total = t.s[ t.s.length - 1 ], stops = [];
        for ( let at = LEG_STEP / 2; at < total - LEG_STEP / 4; at += LEG_STEP ) { stops.push( at ); }
        stops.push( Math.min( 10, total / 2 ), Math.max( total - 10, total / 2 ) ); // the two ends, where a ramp would otherwise hang free
        for ( const at of stops ) {
          let i = 1; while ( i < t.s.length - 1 && t.s[ i ] < at ) { i++; }
          const a = t.line[ i - 1 ], b = t.line[ Math.min( t.line.length - 1, i + 1 ) ];
          const tx = b.x - a.x, ty = b.y - a.y, len = Math.hypot( tx, ty ) || 1;
          let nx = ty / len, ny = -tx / len;          // unit normal in layout px (y down)
          if ( ny < 0 ) { nx = -nx; ny = -ny; }        // the face that looks down
          if ( ny < 0.2 ) { continue; }                 // nearly vertical: carried by the posts above and below
          const p = t.line[ i ], x = p.x + H * nx, face = p.y + H * ny;
          const top = face - LEG_R * Math.abs( nx / ny ) - 1; // start inside the deck so the post's whole top is covered by the plank
          if ( face >= FLOOR - 6 ) { continue; }
          const below = surfacesAt( x, { t, s: t.s[ i ] } ).filter( b => b.y > face + 4 );
          const first = below.reduce( ( m, b ) => ( !m || b.y < m.y ? b : m ), null );
          if ( first && first.t === t ) { continue; } // a loop carries itself: no post through its own inside
          const end = first ? first.y : FLOOR;
          if ( end - face < 8 ) { continue; }
          for ( const side of [ -1, 1 ] ) {
            legs.push( { x, y0: top, y1: end, z: t.z[ i ] + side * LEG_Z } );
            if ( end === FLOOR ) { plates.push( { x, z: t.z[ i ] + side * LEG_Z } ); }
          }
        }
      }
      postSpans = legs.filter( ( l, k ) => k % 2 === 0 ).map( l => ( { x: l.x, y0: l.y0, y1: l.y1 } ) );
      if ( legs.length ) {
        supportMesh = shadowed( new Mesh( mergeGeometries( legs.map( l => { const g = legGeo.clone(); g.scale( 1, l.y1 - l.y0, 1 ); g.translate( l.x, -( l.y0 + l.y1 ) / 2, l.z ); return g; } ) ), mat.galv ) );
        supports.add( supportMesh );
      }
      if ( plates.length ) {
        plateMesh = shadowed( new Mesh( mergeGeometries( plates.map( p => { const g = plateGeo.clone(); g.translate( p.x, -FLOOR + 1, p.z ); return g; } ) ), mat.galv ) );
        supports.add( plateMesh );
      }
    }
    kit.register( 'supports', supports, { anchor: [ 0, 0, 0 ] } );

    // ---- skater: jointed mannequin on a skateboard ------------------------------------------------------------------------
    // Built in skater-image px (the SkaterNode maps the 180 x 242 image rectangle; wheels touch its bottom edge, the model point
    // is the middle of that edge). Inside `fig`: x from the image centre, y up from the bottom edge, z toward the viewer.
    const sf = frame( 'skater' );
    const lift = new Group(); lift.name = 'skater'; sf.stage.add( lift );
    const mirror = new Group(); mirror.position.set( SKATER.w / 2, -SKATER.h, 0 ); lift.add( mirror );
    const fig = new Group(); mirror.add( fig );
    const V = ( x, y, z = 0 ) => new Vector3( x, y, z );
    let host = fig; // the board parts go on `fig`, the mannequin on `body` (scaled to the character's height about the soles)
    const limb = ( a, b, r, m ) => {
      const d = b.clone().sub( a ), g = new CapsuleGeometry( r, Math.max( 0.1, d.length() ), 6, seg( 14 ) );
      const o = mesh( g, m, host, a.clone().add( b ).multiplyScalar( 0.5 ) );
      o.quaternion.setFromUnitVectors( V( 0, 1, 0 ), d.normalize() );
      return o;
    };
    const ball = ( p, r, m = mat.joint, sx = 1, sy = 1, sz = 1 ) => { const o = mesh( new SphereGeometry( r, seg( 20 ), seg( 14 ) ), m, host, p ); o.scale.set( sx, sy, sz ); return o; };
    { // skateboard: maple deck with kicktails, grip tape on top, two trucks, four urethane wheels
      const prof = new Shape(), pts = [];
      for ( let k = 0; k <= 40; k++ ) { const x = -78 + 156 * k / 40, e = Math.max( 0, ( Math.abs( x ) - 52 ) / 26 ); pts.push( [ x, 31 + 9 * e * e ] ); }
      pts.forEach( ( [ x, y ], k ) => ( k ? prof.lineTo( x, y ) : prof.moveTo( x, y ) ) );
      for ( let k = 40; k >= 0; k-- ) { const [ x, y ] = pts[ k ]; prof.lineTo( x, y + 4.5 ); }
      prof.closePath();
      const board = new ExtrudeGeometry( prof, { depth: 36, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.2, bevelSegments: 2, curveSegments: 4 } );
      board.translate( 0, 0, -18 );
      mesh( board, mat.maple, fig );
      const gp = new Shape(); pts.forEach( ( [ x, y ], k ) => ( k ? gp.lineTo( x * 0.985, y + 4.5 ) : gp.moveTo( x * 0.985, y + 4.5 ) ) );
      for ( let k = 40; k >= 0; k-- ) { const [ x, y ] = pts[ k ]; gp.lineTo( x * 0.985, y + 5.6 ); }
      gp.closePath();
      const grip = new ExtrudeGeometry( gp, { depth: 37, bevelEnabled: false, curveSegments: 4 } ); grip.translate( 0, 0, -18.5 );
      mesh( grip, mat.grip, fig );
      for ( const tx of [ -47, 47 ] ) {
        mesh( new RoundedBoxGeometry( 20, 4, 16, 2, 1 ), mat.truck, fig, V( tx, 29, 0 ) );
        const king = mesh( new CylinderGeometry( 3.2, 4, 12, seg( 14 ) ), mat.truck, fig, V( tx, 22, 0 ) ); king.rotation.z = tx > 0 ? 0.25 : -0.25;
        const axle = mesh( new CylinderGeometry( 2.6, 2.6, 46, seg( 12 ) ), mat.truck, fig, V( tx, 7, 0 ) ); axle.rotation.x = Math.PI / 2;
        mesh( new RoundedBoxGeometry( 12, 8, 30, 2, 2 ), mat.truck, fig, V( tx, 12, 0 ) );
        for ( const wz of [ -19, 19 ] ) { const w = mesh( new CylinderGeometry( 7, 7, 8, seg( 22 ) ), mat.urethane, fig, V( tx, 7, wz ) ); w.rotation.x = Math.PI / 2; }
      }
    }
    // the mannequin's shell per body region, coloured like the character PhET shows (characterLook on its picture, read at run time:
    // skin = head, neck, hands; torso = chest, arms; legs = pelvis, thighs, shins; feet); joints keep the mannequin's joint colour
    const tint = { skin: std( col.mannequin, { roughness: 0.48, metalness: 0 } ), torso: std( col.mannequin, { roughness: 0.48, metalness: 0 } ),
      legs: std( col.mannequin, { roughness: 0.48, metalness: 0 } ), feet: std( col.mannequin, { roughness: 0.48, metalness: 0 } ) };
    const body = new Group(); body.name = 'mannequin'; body.matrixAutoUpdate = false; fig.add( body );
    host = body;
    { // mannequin: feet across the board (skaters stand sideways, facing the viewer), knees bent, arms out for balance
      const sh = { l: V( -21, 165, 0 ), r: V( 21, 165, 0 ) }, el = { l: V( -39, 139, 4 ), r: V( 38, 141, 4 ) }, wr = { l: V( -51, 113, 8 ), r: V( 49, 116, 8 ) };
      const hip = { l: V( -12, 113, 0 ), r: V( 12, 113, 0 ) }, kn = { l: V( -27, 80, 8 ), r: V( 25, 80, 8 ) }, an = { l: V( -33, 47, 1 ), r: V( 31, 47, 1 ) };
      for ( const s of [ 'l', 'r' ] ) {
        limb( sh[ s ], el[ s ], 5.4, tint.torso ); limb( el[ s ], wr[ s ], 4.6, tint.torso );
        limb( hip[ s ], kn[ s ], 8, tint.legs ); limb( kn[ s ], an[ s ], 6.2, tint.legs );
        ball( sh[ s ], 6.6 ); ball( el[ s ], 5.3 ); ball( wr[ s ], 4.3 ); ball( kn[ s ], 7.2 ); ball( an[ s ], 5.4 ); ball( hip[ s ], 8.2 );
        ball( wr[ s ].clone().add( V( s === 'l' ? -2.5 : 2.5, -7, 1.5 ) ), 4.4, tint.skin, 0.9, 1.5, 0.75 );    // hand
        mesh( new RoundedBoxGeometry( 11, 8.5, 25, 3, 3.5 ), tint.feet, body, an[ s ].clone().add( V( 0, -6.3, 5 ) ) ); // foot on the grip
      }
      const torso = new LatheGeometry( [ [ 0, 0 ], [ 13, 2 ], [ 14.5, 12 ], [ 16.5, 28 ], [ 19.5, 44 ], [ 17, 54 ], [ 8, 60 ], [ 0, 61 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) ), seg( 28 ) );
      const t = mesh( torso, tint.torso, body, V( 0, 112, 0 ) ); t.scale.set( 1, 1, 0.62 );
      ball( V( 0, 117, 0 ), 12, tint.legs, 1.85, 1, 1.1 );                     // pelvis
      limb( V( 0, 170, 0 ), V( 0, 182, 1 ), 5.6, tint.skin ); ball( V( 0, 172, 0 ), 6.2 ); // neck
      ball( V( 0, 196, 2 ), 16, tint.skin, 1, 1.18, 1.05 );                    // head (smooth egg, no face)
    }
    host = fig;
    fig.traverse( o => { if ( o.isMesh ) { o.castShadow = true; o.receiveShadow = true; } } );
    const skaterImage = kit.node( 'skaterLeft' ).localBounds;
    // V13 anchor (the kit reads this array each time): the bottom centre of the character's picture (followCharacter keeps it current)
    const anchor = [ skaterImage.width / 2, skaterImage.height, 0 ];
    // The character PhET shows (the eight skater buttons): six people 180 px wide and a cat and a dog 240 px wide, all 242 px tall with
    // the model point at the bottom centre. The mannequin follows the picture: board and body centred on the model point (picW / 2), the
    // body scaled about its soles so its head reaches the top of the picture (a cat stands about half as tall as a person), and each
    // region takes the character's colour. The figure stays a jointed mannequin (owner decision: no face, no clothing pattern).
    const FIG_SOLE = SKATER.h - 36.45;        // the mannequin's soles in picture px (y down): the grip tape top, 36.45 above the bottom edge
    const FIG_TOP = SKATER.h - ( 196 + 16 * 1.18 ); // its head top (the head ball: centre 196 up, radius 16, 1.18 tall)
    const skaterImageNodes = [ kit.node( 'skaterLeft' ), kit.node( 'skaterRight' ) ];
    let lookOf = null, picW = SKATER.w;
    const looks = new WeakMap(); // picture element -> its look (each of the eight pictures is read once)
    const followCharacter = () => {
      const node = skaterImageNodes.find( n => n && n.visible && n.image ) || skaterImageNodes[ 0 ];
      const im = node && node.image;
      if ( !im || im === lookOf || !( im.naturalWidth || im.width ) || im.complete === false ) { return; }
      lookOf = im;
      let look = looks.get( im );
      if ( look === undefined ) {
        look = null;
        try {
          const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, c = document.createElement( 'canvas' ); c.width = w; c.height = h;
          const g = c.getContext( '2d', { willReadFrequently: true } ); g.drawImage( im, 0, 0 );
          look = { w, h, ...( characterLook( g.getImageData( 0, 0, w, h ).data, w, h ) || {} ) };
        } catch ( e ) { /* unreadable picture: the plain mannequin */ }
        looks.set( im, look );
      }
      picW = look && look.w ? look.w : SKATER.w;
      mirror.position.x = picW / 2;
      anchor[ 0 ] = picW / 2;
      const k = look && Number.isFinite( look.top ) ? MathUtils.clamp( ( FIG_SOLE - look.top ) / ( FIG_SOLE - FIG_TOP ), 0.3, 1.2 ) : 1;
      const sole = SKATER.h - FIG_SOLE; // y up in `fig`
      body.matrix.makeTranslation( 0, sole, 0 ).multiply( new Matrix4().makeScale( k, k, k ) ).multiply( new Matrix4().makeTranslation( 0, -sole, 0 ) );
      body.matrixWorldNeedsUpdate = true;
      characterScale = k;
      for ( const key of Object.keys( tint ) ) {
        const rgb = look && look[ key ];
        if ( rgb ) { tint[ key ].color.setRGB( rgb[ 0 ] / 255, rgb[ 1 ] / 255, rgb[ 2 ] / 255, SRGBColorSpace ); } else { tint[ key ].color.copy( col.mannequin ); }
      }
    };
    let characterScale = 1;
    followCharacter();
    kit.register( 'skater', sf.root, { anchor } );
    kit.register( 'skaterShown', sf.root, { anchor } );
    // the model point as drawn by the 3D deck: the riding line at the skater's parameter on its track (V13 against PhET's dot,
    // V14 trend against the model's skater height); while the skater is off every track it is the model point itself
    const deckMark = new Group(); deckMark.name = 'deckAtSkater'; S.add( deckMark );
    let deckHeight = null;
    kit.register( 'deckAtSkater', deckMark, { anchor: [ 0, 0, 0 ], value: () => deckHeight } );
    // probe circles of the mannequin, board and wheels (image px, y down) for the lane choice
    const PROBES = [ [ 90, 46, 20 ], [ 90, 95, 20 ], [ 90, 125, 16 ], [ 64, 162, 9 ], [ 116, 162, 9 ], [ 40, 128, 7 ], [ 140, 126, 7 ], [ 60, 182, 8 ], [ 120, 182, 8 ],
      [ 57, 200, 9 ], [ 121, 200, 9 ], [ 20, 206, 8 ], [ 160, 206, 8 ], [ 45, 232, 8 ], [ 135, 232, 8 ] ];
    const skaterNode = kit.node( 'skater' );
    let lane = 0, last = performance.now();
    let orbitKey = null; // display size and ramps the portrait turn centre was worked out for

    // the track the skater is on: the visible track whose riding line at the skater's parameter is the skater's model point
    function trackUnderSkater( pos, u ) {
      let best = null;
      if ( u === null || !pos ) { return null; }
      for ( const t of tracks.values() ) {
        if ( !t.visible || !t.rec ) { continue; }
        const x = splineAt( t.rec.xSpline, u ), y = splineAt( t.rec.ySpline, u ), d = Math.hypot( x - pos.x, y - pos.y );
        if ( d < 1e-3 && ( !best || d < best.d ) ) { best = { t, x, y, d }; }
      }
      return best;
    }

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        placeFloorClip();
        if ( supportsDirty ) { rebuildSupports(); }
        // 돌려 보기 on a tall phone display: turn about the middle of the ramps shown (shared helper portraitOrbitTarget), worked out only
        // while orbiting and again only when the display size or the ramps change; truth.orbitView.portrait brings the camera closer
        if ( k.view.orbiting ) {
          const tall = isTallView( k.view ), live = [ ...tracks.values() ].filter( t => t.visible );
          const key = tall ? `${k.view.W}x${k.view.H}|${live.map( t => t.sig ).join( ';' )}` : 'wide';
          if ( key !== orbitKey ) {
            orbitKey = key;
            if ( !tall ) { k.setOrbitTarget( null ); }
            else {
              const boxes = live.map( t => t.box || ( t.box = { minX: Math.min( ...t.line.map( q => q.x ) ), maxX: Math.max( ...t.line.map( q => q.x ) ), minY: Math.min( ...t.line.map( q => q.y ) ) } ) );
              const V2 = view.translation.constructor;
              k.setOrbitTarget( ...portraitOrbitTarget( boxes, FLOOR, 512, ( x, y ) => view.localToGlobalPoint( new V2( x, y ) ), k.view.W, k.view.H ) );
            }
          }
        }
        if ( configurable ) { syncKnobColour(); }
        const sticking = !!k.read( 'sticking' );
        const want = sticking ? lanes.dashed : lanes.solid;
        if ( mat.deck.map !== want ) { mat.deck.map = want; mat.deck.needsUpdate = true; }

        // skater: PhET's node matrix places the image rectangle; the figure stands H above the model line (on the deck surface)
        sf.root.visible = skaterNode.visible;
        followCharacter();
        const m = skaterNode.matrix, ms = Math.hypot( m.m00(), m.m10() ) || 1;
        const dir = k.read( 'skaterDir' );
        mirror.scale.x = dir === 'right' ? -1 : 1;
        const pos = k.read( 'skaterPos' ), attached = k.read( 'attached' ) !== null;
        const on = attached ? trackUnderSkater( pos, k.read( 'skaterU' ) ) : null;
        let target = 0, sag = 0;
        if ( on ) {
          const sAt = arcOfU( on.t.line, on.t.s, k.read( 'skaterU' ) );
          target = atArc( on.t.s, on.t.z, sAt );
          // wheels on a curved deck: the trucks are WHEEL_BASE apart, so on a hollow the wheels would sink below the surface by the
          // sagitta of that chord and on a hump they would float; the figure is raised or lowered by it so the wheels touch the deck
          const a = WHEEL_BASE * ms, ln = on.t.line, ss = on.t.s;
          const pt = at => ( { x: atArc( ss, ln.map( q => q.x ), at ), y: atArc( ss, ln.map( q => q.y ), at ) } );
          const p0 = pt( sAt ), pm = pt( sAt - a ), pp = pt( sAt + a );
          const ux = -m.m01(), uy = -m.m11(), ul = Math.hypot( ux, uy ) || 1; // the skater's up in layout px
          // the higher of the two deck points under the trucks decides (the other wheel may float a little where the curvature changes)
          sag = Math.max( ( pm.x - p0.x ) * ux / ul + ( pm.y - p0.y ) * uy / ul, ( pp.x - p0.x ) * ux / ul + ( pp.y - p0.y ) * uy / ul );
          sag = MathUtils.clamp( sag, -12 * ms, SAG_MAX );
          // then make sure each wheel (radius WHEEL_R) clears the plank: its centre at least H + radius from the riding line
          const rx = m.m00() / ms, ry = m.m10() / ms, wr = WHEEL_R * ms;
          for ( let it = 0; it < 3; it++ ) {
            let deficit = 0;
            for ( const side of [ -1, 1 ] ) {
              const cx = p0.x + ux / ul * ( H + sag + wr ) + rx * side * a, cy = p0.y + uy / ul * ( H + sag + wr ) + ry * side * a;
              let d = Infinity;
              for ( let i = 0; i < ln.length - 1; i++ ) {
                const A = ln[ i ], B = ln[ i + 1 ], bx = B.x - A.x, by = B.y - A.y, l2 = bx * bx + by * by;
                const tt = l2 ? MathUtils.clamp( ( ( cx - A.x ) * bx + ( cy - A.y ) * by ) / l2, 0, 1 ) : 0;
                d = Math.min( d, Math.hypot( cx - A.x - tt * bx, cy - A.y - tt * by ) );
              }
              deficit = Math.max( deficit, H + wr - d );
            }
            if ( deficit <= 0.05 ) { break; }
            sag += deficit + 0.1;
          }
          // a hollow tighter than the board (radius below about the wheel base) cannot hold it: the lift stays bounded there
          sag = Math.min( sag, SAG_MAX );
        }
        else {
          // off every track: step in front of the decks, knobs and posts while the body overlaps one in the picture (dragged or flying
          // past). A deck at or below the wheels (about to land, rolling off an end) does not count, so a landing skater is not pushed aside.
          let hit = false;
          const ux = -m.m01() / ms, uy = -m.m11() / ms, ox = m.m00() * picW / 2 + m.m01() * SKATER.h + m.m02(), oy = m.m10() * picW / 2 + m.m11() * SKATER.h + m.m12();
          const grounded = !!pos && pos.y < 1e-6; // standing on the ground: a deck lying there is an obstacle, not a landing
          const above = q => grounded || ( q.x - ox ) * ux + ( q.y - oy ) * uy > H + 8;
          for ( const [ px0, py0, r0 ] of PROBES ) {
            // probes are drawn for the 180 px picture at scale 1: the body ones (above the soles) move with the character's scale
            const body0 = py0 < FIG_SOLE, kk = body0 ? characterScale : 1;
            const px = picW / 2 + ( px0 - SKATER.w / 2 ) * kk, py = body0 ? FIG_SOLE - ( FIG_SOLE - py0 ) * kk : py0, r = r0 * kk;
            const x = m.m00() * px + m.m01() * py + m.m02(), y = m.m10() * px + m.m11() * py + m.m12(), rr = r * ms + H + 2;
            const rk = configurable ? rr + KNOB_R - H : rr; // knobs reach KNOB_R from the line
            for ( const t of tracks.values() ) {
              if ( !t.visible ) { continue; }
              for ( let i = 0; i < t.line.length; i++ ) { const q = t.line[ i ]; if ( Math.abs( q.x - x ) < rk && Math.abs( q.y - y ) < rk && above( q ) ) { hit = true; break; } }
              if ( hit ) { break; }
            }
            if ( hit ) { break; }
            for ( const q of postSpans ) { if ( Math.abs( q.x - x ) < rr && y > q.y0 - rr && y < q.y1 + rr ) { hit = true; break; } }
            if ( hit ) { break; }
          }
          target = hit ? FRONT_LANE : 0;
        }
        lane += ( target - lane ) * Math.min( 1, dt * 10 );
        if ( Math.abs( target - lane ) < 0.05 ) { lane = target; }
        lift.position.set( 0, ( H + sag ) / ms, lane / ms );
        // deck mark and its value
        if ( on ) { const p = toLayout( { x: on.x, y: on.y } ); deckMark.position.copy( L( p.x, p.y ) ); deckHeight = on.y; }
        else if ( pos ) { const p = toLayout( pos ); deckMark.position.copy( L( p.x, p.y ) ); deckHeight = null; }
      },
      dispose() {
        if ( renderer && scene3 && lights ) {
          renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; scene3.fog = fogWas; renderer.localClippingEnabled = clipWas;
          for ( const [ l, v, p ] of rig ) { l.intensity = v; l.position.copy( p ); }
        }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const m of [ supportMesh, plateMesh ] ) { if ( m ) { m.geometry.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
