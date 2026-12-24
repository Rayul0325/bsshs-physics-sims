// energy-skate-park-basics (소개, 마찰, 트랙 놀이터) as a real-time 3D skate park. World units are CSS px; inside every stage the units
// are PhET layout px (x right, y UP = -layout y, z toward the viewer). Read-only: the scene never writes the model.
//   - tracks: steel-edged decks whose riding surface is the model's own spline (deck.mjs + derive.splineAt on Track.xSpline /
//     ySpline), on square steel posts down to the ground. 소개/마찰: PhET's three premade tracks (one shown per scene choice).
//     놀이터: the tracks the user drags out are a kit pool; each gets its own depth lane and red knobs where PhET's control points are.
//   - skater: a jointed mannequin on a skateboard (figure.mjs) that takes the matrix of PhET's SkaterNode, so position, angle,
//     direction and mass (size) are the model's. On a track it rides at that track's lane; off the track (ground, air, being
//     dragged) it is in the lane in front of every deck, so it can stand under a deck without passing through it.
//   - 「고정」 is exact: every lane object is scaled about the camera axis by (D - z) / D, so it projects where the 2D node is; the
//     compensation eases out in 「돌려 보기」 (observation only, measuring tools hidden), where the true depths show.
//   - PhET 2D on top: energy bar graph, pie chart and legend, grid, speedometer, every control and readout.
import {
  Group, Mesh, Color, Vector3, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, SphereGeometry, PlaneGeometry,
  BoxGeometry, CylinderGeometry, LatheGeometry, ExtrudeGeometry, Shape, Vector2, CanvasTexture, SRGBColorSpace, RepeatWrapping, BackSide,
  DoubleSide, PMREMGenerator, PCFShadowMap, BufferAttribute, MathUtils, Quaternion
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { splineAt } from './derive.mjs';
import { IMAGE, BOARD, WHEEL, PLATES, PRIMS, boardProfile, halfDepth, boardLift, characterLook, regionOf, FIGURE_TOP, SOLE_Y } from './figure.mjs';
import { MVT, trackSamples, upNormals, deckGeometry, centreLineGeometry, postSpots, roadBox, portraitOrbitTarget, isTallView } from './deck.mjs';

// ---- depth lanes (layout px) -------------------------------------------------------------------------------------------------------
const DECK_W = 18;           // deck half width (0.59 m wide at 61.4 px per m)
const DECK_T = 4;            // deck thickness under the riding surface
const MAX_SKATER_SCALE = 0.614; // SkaterNode massToScale at the heaviest mass (100 kg)
const SKATER_HALF = halfDepth() * MAX_SKATER_SCALE;          // the skater's half depth at its largest (about 15 px)
const POST = { half: 2, inset: 4, foot: 4.5 };              // square steel posts under the deck edges, on 9 x 9 px foot plates
const FOOT_FRONT = DECK_W - POST.inset + POST.foot;          // front edge of the front row's foot plates (18.5 px)
// off-track lane (the skater on the ground, in the air, being dragged): a clear step in front of the posts and their foot plates, so in
// 「돌려 보기」 the board never meets a foot plate and the skater stands in front of the ramp's supports, not among them (24 px gap)
const Z_OFF = FOOT_FRONT + SKATER_HALF + 24;
const KNOB = { r: 17, z0: -DECK_W - 6, z1: -DECK_W - 2 };    // ControlPointNode radius 17; red knob discs just behind the deck
const LANE = 2 * DECK_W + 8;                                 // playground lane spacing: knobs of one lane clear the next deck

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A colour PhET paints with (CSS string, scenery Color or a colour Property), as a three Color; `fallback` when there is none. */
function phetColor( fill, fallback ) {
  let f = fill && typeof fill === 'object' && 'value' in fill && typeof fill.link === 'function' ? fill.value : fill;
  if ( typeof f === 'string' ) { try { return new Color().setStyle( f ); } catch ( e ) { return fallback.clone(); } }
  if ( f && typeof f.r === 'number' && typeof f.g === 'number' ) { return new Color().setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
  return fallback.clone();
}

/** Tapered capsule (convex hull of two spheres) from a (radius ra) to b (radius rb), stage px. */
function capsuleGeometry( a, b, ra, rb, seg = 14 ) {
  const ab = new Vector3().subVectors( b, a ), L = ab.length();
  if ( L < 1e-6 ) { const g = new SphereGeometry( ra, seg + 4, seg ); g.translate( a.x, a.y, a.z ); return g; }
  const c = MathUtils.clamp( ( ra - rb ) / L, -0.999, 0.999 ), beta = Math.acos( c ), prof = [];
  const nA = Math.max( 4, Math.round( seg * ( Math.PI - beta ) / Math.PI ) ), nB = Math.max( 3, Math.round( seg * beta / Math.PI ) );
  for ( let i = 0; i <= nA; i++ ) { const th = Math.PI - ( Math.PI - beta ) * i / nA; prof.push( new Vector2( Math.max( 1e-4, ra * Math.sin( th ) ), ra * Math.cos( th ) ) ); }
  for ( let i = 1; i <= nB; i++ ) { const th = beta - beta * i / nB; prof.push( new Vector2( Math.max( 1e-4, rb * Math.sin( th ) ), L + rb * Math.cos( th ) ) ); }
  const g = new LatheGeometry( prof, seg + 4 );
  g.applyQuaternion( new Quaternion().setFromUnitVectors( new Vector3( 0, 1, 0 ), ab.normalize() ) );
  g.translate( a.x, a.y, a.z );
  return g;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      text: C( T.text ), surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const screen = kit.screenIndex, playground = !!kit.entry.pools;
    const viewNode = kit.node( 'view' );
    const layout = viewNode.layoutBounds;
    const origin = { x0: layout.width / 2, y0: layout.height - MVT.earth };    // layout px of the model origin
    const GROUND = -origin.y0;                                                   // stage y of the ground (model y = 0)

    // ---- PhET's own colours, read from the (hidden) 2D art --------------------------------------------------------------------
    const earthCol = phetColor( kit.node( 'earth' ).fill, col.floor );
    const skyFill = kit.node( 'sky' ).fill;
    const skyStops = skyFill && Array.isArray( skyFill.stops ) && skyFill.stops.length >= 2 ? skyFill.stops.map( s => phetColor( s.color, col.top ) ) : [ col.top, col.bottom ];
    const cementFill = kit.node( 'cement' ).fill;
    const cementImage = cementFill && cementFill.image && cementFill.image.complete !== false ? cementFill.image : null;
    // the road and the dashed centre line of a TrackNode (a premade track, or the toolbox icon in 놀이터), the control point fill
    const trackArt = kit.node( 'track0' ) || kit.node( 'trackIcon' );
    const roadCol = trackArt ? phetColor( trackArt.children[ 0 ].fill, col.metal ) : col.metal.clone();
    const centreCol = trackArt && trackArt.children[ 1 ] ? phetColor( trackArt.children[ 1 ].stroke, col.text ) : col.text.clone();
    const knobCol = kit.node( 'cpIcon' ) ? phetColor( kit.node( 'cpIcon' ).fill, col.rubber ) : col.rubber.clone();

    // ---- environment and light rig (restored on dispose) ------------------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const savedEnv = { env: scene3.environment, ei: scene3.environmentIntensity, shadow: renderer.shadowMap.type };
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.5;
    renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.needsUpdate = true;
    const rig = [];
    for ( const [ l, f ] of [ [ kit.lights.ambient, 0.45 ], [ kit.lights.fill, 0.55 ], [ kit.lights.key, 1.05 ] ] ) {
      if ( !l ) { continue; }
      rig.push( [ l, l.intensity, l.position.clone(), l.shadow ? [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] : null ] );
      l.intensity *= f;
    }
    if ( kit.lights.key ) { const k = kit.lights.key; k.position.set( -0.35, 1, 0.55 ).multiplyScalar( 900 ); if ( k.shadow ) { k.shadow.radius = 6; k.shadow.blurSamples = 16; k.shadow.bias = -0.0005; } }

    // ---- materials ----------------------------------------------------------------------------------------------------------------
    // standard materials (no clearcoat pass) except the mannequin shell: the scene runs on software GL in school labs
    const phys = ( color, o ) => { const { clearcoat, clearcoatRoughness, sheen, ...rest } = o; return own( new MeshStandardMaterial( { color, ...rest } ) ); };
    const mat = {
      deck: phys( roadCol, { roughness: 0.55, metalness: 0.05, clearcoat: 0.25, clearcoatRoughness: 0.5, side: DoubleSide } ),
      steel: phys( col.metal, { metalness: 0.9, roughness: 0.32 } ),
      post: phys( col.metal.clone().lerp( col.rubber, 0.25 ), { metalness: 0.75, roughness: 0.45 } ),
      line: own( new MeshBasicMaterial( { color: centreCol, side: DoubleSide } ) ),
      knob: phys( knobCol, { roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 } ),
      shell: own( new MeshPhysicalMaterial( { color: col.plastic, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.4 } ) ),
      joint: phys( col.plastic.clone().lerp( col.metal, 0.55 ), { roughness: 0.3, metalness: 0.55 } ),
      grip: phys( col.rubber, { roughness: 0.92 } ),
      truck: phys( col.metal, { metalness: 0.95, roughness: 0.25 } ),
      wheel: phys( col.plastic.clone().lerp( col.surface, 0.5 ), { roughness: 0.38, clearcoat: 0.4 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // ---- frames: the view node's matrix, and the lane compensation --------------------------------------------------------------
    const tmpF = new Matrix4(), tmpC = new Matrix4(), FLIP = new Matrix4().makeScale( 1, -1, 1 );
    /** world <- node-local (x right, y down) like kit.follow. */
    const followMatrix = ( node, out ) => {
      const G = node.getLocalToGlobalMatrix(), s = Math.hypot( G.m00(), G.m10() ) || 1, W = kit.view.W, H = kit.view.H;
      return out.set( G.m00(), G.m01(), 0, G.m02() - W / 2, -G.m10(), -G.m11(), 0, -( G.m12() - H / 2 ), 0, 0, s, 0, 0, 0, 0, 1 );
    };
    const viewScale = () => { const G = viewNode.getLocalToGlobalMatrix(); return Math.hypot( G.m00(), G.m10() ) || 1; };
    const camD = () => kit.view.H / ( 2 * Math.tan( T.scene.view.fov * Math.PI / 360 ) );
    let comp = 1; // 1 in 「고정」, eases to 0 in 「돌려 보기」
    /** Sets obj.matrix = Comp(lane) * follow(node) * FLIP * extra: the object sits `laneLayout` px toward the viewer and, in 「고정」, projects where the node is. */
    const placeOnLane = ( obj, node, laneLayout, extra ) => {
      followMatrix( node, tmpF );
      const zw = laneLayout * viewScale(), k = 1 - comp * zw / camD();
      tmpC.set( k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1, zw, 0, 0, 0, 1 );
      obj.matrixAutoUpdate = false;
      obj.matrix.multiplyMatrices( tmpC, tmpF ).multiply( FLIP );
      if ( extra ) { obj.matrix.multiply( extra ); }
      obj.matrixWorldNeedsUpdate = true;
    };

    // layout stage (lane 0, no compensation needed): ground, premade tracks
    const stage = new Group(); stage.matrixAutoUpdate = false; kit.add( stage );
    const placeStage = () => placeOnLane( stage, viewNode, 0, null );
    placeStage();

    // ---- sky and ground -----------------------------------------------------------------------------------------------------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 40, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      const last = skyStops.length - 1;
      for ( let i = 0; i < p.count; i++ ) {
        const t = MathUtils.clamp( 1 - p.getY( i ) / 9000 / 0.35, 0, 1 ) * last; // zenith: PhET's first stop, horizon band: its last
        const j = Math.min( last - 1, Math.floor( t ) );
        tmp.copy( skyStops[ j ] ).lerp( skyStops[ j + 1 ], t - j );
        colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 );
      }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

    // ground: PhET's earth colour under a concrete pad textured with PhET's own cement pattern, fading into the distance. Painted like
    // the backdrop (no depth test): a deck whose body reaches below the ground line (a track lying on the ground) is never cut by it.
    const GW = 5200, GD = 2000, GZ = -GD / 2 + 520;
    const groundTex = canvasTexture( 1024, 512, ( g, w, h ) => {
      g.fillStyle = withAlpha( earthCol, 1 ); g.fillRect( 0, 0, w, h );
      if ( cementImage ) {
        try {
          const pat = g.createPattern( cementImage, 'repeat' );
          g.save(); g.globalAlpha = 0.85; g.fillStyle = pat; g.fillRect( w * 0.12, h * 0.38, w * 0.76, h * 0.5 ); g.restore();
        } catch ( e ) { /* no pattern: plain earth */ }
      }
      const fade = g.createLinearGradient( 0, 0, 0, h * 0.45 ); // far edge (top of the texture) fades into the horizon colour
      fade.addColorStop( 0, withAlpha( skyStops[ skyStops.length - 1 ], 1 ) ); fade.addColorStop( 1, withAlpha( skyStops[ skyStops.length - 1 ], 0 ) );
      g.fillStyle = fade; g.fillRect( 0, 0, w, h * 0.45 );
    } );
    own( groundTex );
    const ground = new Mesh( own( new PlaneGeometry( GW, GD ) ), own( new MeshStandardMaterial( { map: groundTex, roughness: 0.95, metalness: 0, depthTest: false, depthWrite: false } ) ) );
    ground.rotation.x = -Math.PI / 2; ground.position.set( origin.x0, GROUND, GZ ); ground.receiveShadow = true; ground.renderOrder = -8; ground.userData.noPick = true;
    stage.add( ground );

    // ---- track builder (one deck: riding surface, steel edge rails, PhET's centre line, posts) ------------------------------------
    /** @returns {{ group: Group, solid: Group, decor: Group, box: any, pts: any[], normals: any[], sign: number, dispose(): void }} */
    function buildTrack( rec, dashed, knobs ) {
      const pts = trackSamples( rec, origin );
      const { normals, sign } = upNormals( pts );
      const group = new Group(), solid = new Group(), decor = new Group();
      group.add( solid, decor );
      const geos = [];
      const g = ( geo ) => { geos.push( geo ); return geo; };
      solid.add( shadowed( new Mesh( g( deckGeometry( pts, normals, DECK_W, DECK_T ) ), mat.deck ) ) );
      // edge rails: steel tubes along both top edges (inside the deck width, 1.4 px above the riding surface)
      for ( const z of [ DECK_W - 1.6, -DECK_W + 1.6 ] ) {
        const railGeos = [];
        for ( let i = 0; i < pts.length - 1; i++ ) {
          const a = new Vector3( pts[ i ].x, pts[ i ].y, z ), b = new Vector3( pts[ i + 1 ].x, pts[ i + 1 ].y, z );
          const L = a.distanceTo( b ); if ( L < 1e-3 ) { continue; }
          const c = new CylinderGeometry( 1.4, 1.4, L + 0.6, 8, 1, true );
          c.applyQuaternion( new Quaternion().setFromUnitVectors( new Vector3( 0, 1, 0 ), b.clone().sub( a ).normalize() ) ); c.translate( ( a.x + b.x ) / 2, ( a.y + b.y ) / 2, z );
          railGeos.push( c );
        }
        if ( railGeos.length ) { solid.add( shadowed( new Mesh( g( mergeGeometries( railGeos ) ), mat.steel ) ) ); railGeos.forEach( x => x.dispose() ); }
      }
      solid.add( new Mesh( g( centreLineGeometry( pts, normals, 0.8, 0.12, dashed ) ), mat.line ) );
      // knobs where PhET draws the control points (놀이터): red discs on the deck's back, radius 17 like ControlPointNode
      if ( knobs ) {
        const n = rec.x.length;
        for ( let i = 0; i < n; i++ ) {
          const kx = origin.x0 + MVT.scale * rec.x[ i ], ky = -( origin.y0 - MVT.scale * rec.y[ i ] );
          const disc = new CylinderGeometry( KNOB.r, KNOB.r, KNOB.z1 - KNOB.z0, 36 ); disc.rotateX( Math.PI / 2 ); disc.translate( kx, ky, ( KNOB.z0 + KNOB.z1 ) / 2 );
          solid.add( shadowed( new Mesh( g( disc ), mat.knob ) ) );
        }
      }
      // posts: square steel tubes from the deck underside to the ground, a foot plate, a cross brace (decoration, not pickable)
      const postGeos = [];
      for ( const s of postSpots( pts, normals, DECK_T, GROUND ) ) {
        const h = s.top - GROUND + 0.5;
        for ( const z of [ DECK_W - POST.inset, -DECK_W + POST.inset ] ) {
          const p = new BoxGeometry( 2 * POST.half, h, 2 * POST.half ); p.translate( s.x, GROUND + h / 2 - 0.25, z ); postGeos.push( p );
          const f = new BoxGeometry( 2 * POST.foot, 1.2, 2 * POST.foot ); f.translate( s.x, GROUND + 0.6, z ); postGeos.push( f );
        }
        if ( h > 40 ) { const br = new BoxGeometry( 2.4, 2.4, 2 * ( DECK_W - POST.inset ) ); br.translate( s.x, GROUND + h * 0.45, 0 ); postGeos.push( br ); }
      }
      if ( postGeos.length ) {
        const m = shadowed( new Mesh( g( mergeGeometries( postGeos ) ), mat.post ) ); m.userData.noPick = true; decor.add( m );
        postGeos.forEach( x => x.dispose() );
      }
      return { group, solid, decor, box: roadBox( pts, normals ), pts, normals, sign, dispose() { geos.forEach( x => x.dispose() ); } };
    }

    // ---- premade tracks (소개, 마찰) ---------------------------------------------------------------------------------------------------
    const premade = [];
    if ( !playground ) {
      const recs = kit.read( 'tracks' ) || [];
      for ( let i = 0; i < 3; i++ ) {
        const rec = recs[ i ];
        if ( !rec || !rec.xSpline ) { continue; }
        const t = buildTrack( rec, true, false );
        t.group.name = `track${i}`; stage.add( t.group );
        t.rec = rec;
        premade.push( t );
        kit.register( `track${i}`, t.group, { anchor: [ t.box.cx, t.box.cy, 0 ] } );
        kit.register( `track${i}vis`, t.group, { anchor: [ t.box.cx, t.box.cy, 0 ] } );
      }
    }

    // ---- playground tracks: a pool, one depth lane per track --------------------------------------------------------------------
    const lanes = new Map(); // pool key -> lane index
    const live = new Map();  // pool key -> { built, sig, lane, obj }
    const laneZ = k => -k * LANE;
    let stick = true;
    if ( playground ) {
      const sigOf = rec => JSON.stringify( [ rec.xSpline && rec.xSpline.yl, rec.ySpline && rec.ySpline.yl, rec.x, rec.y ] );
      const rebuild = ( obj, rec, entry ) => {
        if ( entry.built ) { obj.remove( entry.built.group ); entry.built.dispose(); }
        entry.built = buildTrack( rec, stick, true );
        // the pool anchor is the object origin: put the road box centre there
        entry.built.group.position.set( -entry.built.box.cx, -entry.built.box.cy, 0 );
        obj.add( entry.built.group );
        entry.sig = sigOf( rec ) + stick;
      };
      kit.pool( 'tracks', {
        draggable: true, follow: false,
        create( rec, info ) {
          let k = 0; const used = new Set( lanes.values() ); while ( used.has( k ) ) { k++; }
          lanes.set( info.key, k );
          const obj = new Group(); obj.name = 'track';
          const entry = { built: null, sig: '', lane: k, obj, rec };
          live.set( info.key, entry );
          if ( rec.xSpline ) { rebuild( obj, rec, entry ); }
          return obj;
        },
        update( obj, rec, info ) {
          const entry = live.get( info.key );
          entry.rec = rec;
          if ( rec.xSpline && sigOf( rec ) + stick !== entry.sig ) { rebuild( obj, rec, entry ); }
          const extra = entry.built ? new Matrix4().makeTranslation( entry.built.box.cx, entry.built.box.cy, 0 ) : null;
          placeOnLane( obj, viewNode, laneZ( entry.lane ), extra );
        },
        dispose( obj, info ) {
          const entry = live.get( info.key );
          if ( entry && entry.built ) { entry.built.dispose(); }
          live.delete( info.key ); lanes.delete( info.key );
        }
      } );
    }

    // ---- the skater: mannequin on a skateboard, in PhET's skater image px ------------------------------------------------------------
    const skaterNode = kit.node( 'skater' );
    const skaterRoot = new Group(); skaterRoot.name = 'skater'; skaterRoot.matrixAutoUpdate = false; kit.add( skaterRoot );
    const mirror = new Group(); skaterRoot.add( mirror ); // x -> w - x for PhET's "right" image (w: that character's picture width)
    const figure = new Group(); mirror.add( figure );     // shifted so the board's centre is on the picture's model point (w / 2)
    const body = new Group(); body.matrixAutoUpdate = false; figure.add( body ); // the mannequin, scaled to the character's height
    // the mannequin's shell per body region, coloured like the character PhET shows (characterLook on its picture, read at run time)
    const tint = { skin: own( mat.shell.clone() ), torso: own( mat.shell.clone() ), legs: own( mat.shell.clone() ), feet: own( mat.shell.clone() ) };
    {
      const P = v => new Vector3( v[ 0 ], -v[ 1 ], v[ 2 ] ); // image px (y down) -> stage (y up)
      const groups = {};
      for ( const p of PRIMS ) {
        const key = p.part === 'body' ? regionOf( p ) : p.part;
        ( groups[ key ] = groups[ key ] || [] ).push( capsuleGeometry( P( p.a ), P( p.b ), p.ra, p.rb, p.part === 'body' ? 16 : 12 ) );
      }
      const groupMat = { ...tint, joint: mat.joint, truck: mat.truck };
      for ( const [ key, list ] of Object.entries( groups ) ) {
        const merged = own( mergeGeometries( list ) ); list.forEach( x => x.dispose() );
        ( key === 'truck' ? figure : body ).add( shadowed( new Mesh( merged, groupMat[ key ] ) ) );
      }
      // deck: the side profile extruded across the board
      const sh = new Shape(); boardProfile().forEach( ( [ x, y ], i ) => ( i ? sh.lineTo( x, -y ) : sh.moveTo( x, -y ) ) ); sh.closePath();
      const deckGeo = own( new ExtrudeGeometry( sh, { depth: 2 * BOARD.halfWidth - 1.2, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.6, bevelSegments: 2, curveSegments: 4 } ) );
      deckGeo.translate( 0, 0, -BOARD.halfWidth + 0.6 );
      figure.add( shadowed( new Mesh( deckGeo, mat.grip ) ) );
      const plates = PLATES.map( pl => { const b = new BoxGeometry( 2 * pl.halfX, pl.y1 - pl.y0, 2 * pl.halfZ ); b.translate( pl.cx, -( pl.y0 + pl.y1 ) / 2, 0 ); return b; } );
      figure.add( shadowed( new Mesh( own( mergeGeometries( plates ) ), mat.truck ) ) ); plates.forEach( x => x.dispose() );
      const wheels = [];
      for ( const x of WHEEL.xs ) { for ( const z of [ WHEEL.z, -WHEEL.z ] ) { const w = new CylinderGeometry( WHEEL.r, WHEEL.r, 2 * WHEEL.halfWidth, 22 ); w.rotateX( Math.PI / 2 ); w.translate( x, -WHEEL.cy, z ); wheels.push( w ); } }
      figure.add( shadowed( new Mesh( own( mergeGeometries( wheels ) ), mat.wheel ) ) ); wheels.forEach( x => x.dispose() );
    }
    const MIRROR = new Matrix4();
    mirror.matrixAutoUpdate = false;
    // The character PhET shows (the skater buttons): eight pictures, six people 180 px wide and a cat and a dog 240 px wide, all 242 px
    // tall with the model point at the bottom centre. The mannequin follows the picture: the board is centred on the model point, the
    // body is scaled about the soles to the character's height (top of its picture down to the grip tape: a cat stands about half as
    // tall as a person) and each region takes the character's colour (skin, shirt, trousers, shoes). The figure stays a jointed
    // mannequin (owner decision: no face, no clothing pattern); only its size and colours follow the character.
    const imageNode = kit.node( 'skaterLeft' );
    // V13 anchor (the kit reads this array each time): the centre of the SkaterNode's bounds, i.e. of the picture (picW / 2 across) plus
    // PhET's model-point dot, 3.5 view px below the wheels
    const skaterAnchor = [ IMAGE.px, -( IMAGE.h / 2 + 1.75 / 0.46 ), 0 ];
    let lookOf = null, picW = IMAGE.w;
    const looks = new WeakMap(); // picture element -> its look (each of the eight pictures is read once)
    const srgb = ( c, rgb ) => c.setRGB( rgb[ 0 ] / 255, rgb[ 1 ] / 255, rgb[ 2 ] / 255, SRGBColorSpace );
    const followCharacter = () => {
      const im = imageNode && imageNode.image;
      if ( !im || im === lookOf || !( im.naturalWidth || im.width ) || im.complete === false ) { return; }
      lookOf = im;
      let look = looks.get( im );
      if ( look === undefined ) {
        look = null;
        try {
          const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, c = document.createElement( 'canvas' ); c.width = w; c.height = h;
          const g = c.getContext( '2d', { willReadFrequently: true } ); g.drawImage( im, 0, 0 );
          look = { w, ...( characterLook( g.getImageData( 0, 0, w, h ).data, w, h ) || {} ) };
        } catch ( e ) { /* unreadable picture: the plain mannequin */ }
        looks.set( im, look );
      }
      picW = look && look.w ? look.w : IMAGE.w;
      figure.position.x = picW / 2 - IMAGE.px;
      skaterAnchor[ 0 ] = picW / 2;
      MIRROR.makeTranslation( picW, 0, 0 ).multiply( new Matrix4().makeScale( -1, 1, 1 ) );
      const k = look && Number.isFinite( look.top ) ? MathUtils.clamp( ( SOLE_Y - look.top ) / ( SOLE_Y - FIGURE_TOP ), 0.3, 1.1 ) : 1;
      const pivot = new Vector3( IMAGE.px, -SOLE_Y, 0 );
      body.matrix.makeTranslation( pivot.x, pivot.y, 0 ).multiply( new Matrix4().makeScale( k, k, k ) ).multiply( new Matrix4().makeTranslation( -pivot.x, -pivot.y, 0 ) );
      body.matrixWorldNeedsUpdate = true;
      for ( const key of Object.keys( tint ) ) { if ( look && look[ key ] ) { srgb( tint[ key ].color, look[ key ] ); } else { tint[ key ].color.copy( col.plastic ); } }
    };
    followCharacter();
    let skaterValue = null;
    // pickArea: in 「고정」 the SkaterNode takes presses on the figure's outline as the fixed camera sees it (PhET's picture rectangle is mostly
    // empty around the rider), with holes where a PhET control is drawn over the skater (truth pickYield)
    kit.register( 'skater', skaterRoot, { anchor: skaterAnchor, draggable: true, node: 'skater', pickArea: true, value: () => skaterValue } );

    // ---- per frame -------------------------------------------------------------------------------------------------------------------
    let last = performance.now();
    let laneNow = Z_OFF;
    let orbitKey = null; // display size and tracks the portrait turn centre was worked out for
    const tmpE = new Matrix4();
    // The skater is ON a deck when its model point lies on that deck's curve and it is turned like the curve there (riding, or held
    // there by a drag that snapped it on: PhET keeps the old track while the user drags, so trackProperty alone does not say it).
    const skaterTrack = ( a ) => {
      const sp = kit.read( 'skaterPos' ); if ( !sp ) { return null; }
      const sx = origin.x0 + MVT.scale * sp.x, sy = -( origin.y0 - MVT.scale * sp.y );
      let best = null, bd = 2.5;
      const tryOne = ( t, lane ) => {
        if ( !t ) { return; }
        for ( let i = 0; i < t.pts.length - 1; i++ ) {
          const p = t.pts[ i ], q = t.pts[ i + 1 ], dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy || 1;
          const f = Math.max( 0, Math.min( 1, ( ( sx - p.x ) * dx + ( sy - p.y ) * dy ) / l2 ) );
          const d = Math.hypot( p.x + f * dx - sx, p.y + f * dy - sy );
          if ( d < bd && Math.abs( Math.sin( a - Math.atan2( -dy, dx ) ) ) < 0.2 ) { bd = d; best = { t, lane, i: f < 0.5 ? i : i + 1 }; }
        }
      };
      if ( playground ) { for ( const e of live.values() ) { if ( e.built ) { tryOne( e.built, laneZ( e.lane ) ); } } }
      else { premade.forEach( t => { if ( t.group.visible ) { tryOne( t, 0 ); } } ); }
      return best;
    };

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        comp = Math.abs( want - comp ) < 1e-3 ? want : comp + ( want - comp ) * Math.min( 1, dt * 9 );
        placeStage();
        stick = playground ? k.read( 'stick' ) !== false : true;

        // premade tracks: the one the scene choice made physical
        premade.forEach( ( t, i ) => { t.group.visible = !!k.read( `trackOn${i}` ); } );

        // 돌려 보기 on a tall phone display: turn about the middle of the tracks shown (deck.mjs portraitOrbitTarget), worked out only while
        // orbiting and again only when the display size or the tracks change
        if ( k.view.orbiting ) {
          const tall = isTallView( k.view );
          const boxes = !tall ? [] : playground ? [ ...live.values() ].filter( e => e.built ).map( e => e.built.box ) : premade.filter( t => t.group.visible ).map( t => t.box );
          const key = tall ? `${k.view.W}x${k.view.H}|${playground ? [ ...live.values() ].map( e => e.sig ).join( ';' ) : premade.map( t => t.group.visible ).join( ',' )}` : 'wide';
          if ( key !== orbitKey ) {
            orbitKey = key;
            if ( !tall ) { k.setOrbitTarget( null ); }
            else {
              const V2 = viewNode.translation.constructor;
              const layoutBoxes = boxes.map( b => ( { minX: b.minX, maxX: b.maxX, minY: -b.maxY } ) ); // stage (y up) -> layout (y down)
              k.setOrbitTarget( ...portraitOrbitTarget( layoutBoxes, -GROUND, origin.x0, ( x, y ) => viewNode.localToGlobalPoint( new V2( x, y ) ), k.view.W, k.view.H ) );
            }
          }
        }

        // skater lane: on a track -> that track's lane; otherwise in front of every deck
        const onTrack = k.read( 'skaterOnTrack' ) === true;
        const angle = k.read( 'skaterAngle' ) || 0;
        const st = skaterTrack( angle );
        const targetLane = st ? st.lane : Z_OFF;
        laneNow = Math.abs( targetLane - laneNow ) < 0.05 ? targetLane : laneNow + ( targetLane - laneNow ) * Math.min( 1, dt * 14 );
        followCharacter();
        const dir = k.read( 'skaterDir' ) === 'right' ? 'right' : 'left';
        mirror.matrix.copy( dir === 'right' ? MIRROR : tmpE.identity() ); mirror.matrixWorldNeedsUpdate = true;
        // inside a loop the skater rides the deck's underside: lift it off the deck body by the deck's thickness (along its own up)
        let extra = null;
        if ( st ) {
          // a rigid board on a curved deck: on a dip the wheels (or the tail) touch and PhET's model point between them floats; inside a loop
          // the skater rides the deck's underside, so it also clears the deck body. Both lift the figure along its own up.
          const up = { x: Math.sin( angle ), y: Math.cos( angle ) }, along = { x: Math.cos( angle ), y: -Math.sin( angle ) }; // stage terms (y up)
          const n = st.t.normals[ st.i ], onUp = up.x * n.x + up.y * n.y >= 0;
          const s = ( skaterNode.getScaleVector ? skaterNode.getScaleVector().x : 0.46 ) || 0.46;
          const sp = k.read( 'skaterPos' ), cx = origin.x0 + MVT.scale * sp.x, cy = -( origin.y0 - MVT.scale * sp.y ), reach = 60 * s;
          const local = [];
          const pts = st.t.pts, push = p => { const dx = p.x - cx, dy = p.y - cy; local.push( [ dx * along.x + dy * along.y, ( dx * up.x + dy * up.y ) * ( onUp ? 1 : -1 ) ] ); };
          for ( const dir of [ -1, 1 ] ) { // the deck on both sides of the contact, as far as the board reaches along it
            let arc = 0; for ( let j = st.i; j >= 0 && j < pts.length && arc < reach; j += dir ) { push( pts[ j ] ); const q = pts[ j + dir ]; if ( q ) { arc += Math.hypot( q.x - pts[ j ].x, q.y - pts[ j ].y ); } }
          }
          const lift = boardLift( local, s ) + ( onUp ? 0 : DECK_T );
          if ( lift > 0 ) { extra = new Matrix4().makeTranslation( 0, lift / s, 0 ); }
        }
        placeOnLane( skaterRoot, skaterNode, laneNow, extra ); // the figure is built in stage terms (y up) of the image px
        skaterRoot.visible = skaterNode.visible;

        // V14: height of the deck surface under the skater (the visible track's model spline at the skater's parameter)
        skaterValue = null;
        if ( onTrack && !playground ) {
          const t = premade.find( x => x.group.visible ), u = k.read( 'skaterU' );
          if ( t && typeof u === 'number' ) { skaterValue = splineAt( t.rec.ySpline, u ); }
        }

      },
      dispose() {
        scene3.environment = savedEnv.env; scene3.environmentIntensity = savedEnv.ei; renderer.shadowMap.type = savedEnv.shadow === undefined ? PCFShadowMap : savedEnv.shadow;
        for ( const [ l, v, pos, sh ] of rig ) { l.intensity = v; l.position.copy( pos ); if ( sh && l.shadow ) { [ l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] = sh; } }
        envTarget.dispose();
        premade.forEach( t => t.dispose() );
        for ( const e of live.values() ) { if ( e.built ) { e.built.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
