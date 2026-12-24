// balancing-act as a real-time 3D playground: a wooden plank hanging from two pins on painted steel A-frames, support posts,
// and the masses (bricks, wrapped presents, a fire extinguisher, a trash can, jointed mannequins) standing on a lawn. World
// units are layout px of the PhET screen (y up inside the stage). Everything is placed from the model (kit.read): the plank pose
// from its tilt (derive.mjs plankPose), every mass from its position, rotation and height. Read-only: the scene never writes the
// model. In 「고정」 (orthographic front view) the z of an object does not move it on screen, so masses get depth lanes that
// keep them out of each other and out of the frame (see LANES).
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PlaneGeometry, BoxGeometry, CylinderGeometry,
  CanvasTexture, SRGBColorSpace, RepeatWrapping, PMREMGenerator, VSMShadowMap, PCFShadowMap, Shape as TShape, ExtrudeGeometry, BufferGeometry,
  Float32BufferAttribute, DoubleSide
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { plankPose } from './derive.mjs';
import { buildMass } from './objects.mjs';
import { geometriesByMaterial, outlines, primBounds } from './prims.mjs';

const PLANK_DEPTH = 132;          // board depth (px). The model is planar; deep enough for three lanes of seated people
const LANE_PLANK = [ 0, 41, -41 ]; // z of the mass lanes on the board (an object is at most 40 px deep)
const FRAME_Z = 75, FRAME_T = 10;  // A-frames stand in front of and behind the board (inner faces 70, the board's faces 66)
const LANE_GROUND = [ 100, 134, 168 ]; // masses on the lawn stand in front of the whole balance (the plank can come down to the lawn)
const SOIL_Z = 190;               // front of the lawn's soil section
const LANE_DRAG = 215;            // held or flying masses: in front of everything (the model lets them go anywhere, even under the lawn)
const TICKS = 17, TICK_STEP = 0.25; // Plank NUM_SNAP_TO_POSITIONS, INTER_SNAP_TO_MARKER_DISTANCE (m)
const LABEL_PX = { image: 16, bricks: 30 }; // height of PhET's mass label above the picture (Text 12 px; brick stacks: value + kg)

const strip = s => String( s || '' ).replace( /[‪-‮]/g, '' );

/** A PhET paint (string, Color, gradient) as a three Color, else the fallback. */
function paintColour( p, fallback ) {
  try {
    if ( p && ( p.stops || p._stops ) ) { const st = p.stops || p._stops; return paintColour( st[ Math.floor( st.length / 2 ) ].color, fallback ); }
    if ( typeof p === 'string' ) { return new Color( p.replace( /^rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)$/, 'rgb($1,$2,$3)' ).replace( /\s+/g, '' ) ); }
    if ( p && typeof p.toCSS === 'function' ) { return paintColour( p.toCSS(), fallback ); }
  } catch { /* unknown paint */ }
  return fallback.clone();
}
const stopsOf = p => ( p && ( p.stops || p._stops ) ) || null;
const cssOf = ( c, a = 1 ) => `rgba(${Math.round( c.r * 255 )},${Math.round( c.g * 255 )},${Math.round( c.b * 255 )},${a})`;
/** Seeded random (the scene never uses Math.random). */
const seeded = seed => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

/** Dominant colours of a picture (PhET's own art): the most common saturated colour, a second one of another hue, the dark parts. */
function pictureColours( img ) {
  try {
    const w = 48, h = 48, c = document.createElement( 'canvas' ); c.width = w; c.height = h;
    const g = c.getContext( '2d' ); g.drawImage( img, 0, 0, w, h );
    const d = g.getImageData( 0, 0, w, h ).data;
    const bins = new Map(), dark = [ 0, 0, 0, 0 ], all = [ 0, 0, 0, 0 ];
    for ( let i = 0; i < d.length; i += 4 ) {
      const r = d[ i ], gg = d[ i + 1 ], b = d[ i + 2 ], a = d[ i + 3 ];
      if ( a < 200 ) { continue; }
      all[ 0 ] += r; all[ 1 ] += gg; all[ 2 ] += b; all[ 3 ]++;
      const mx = Math.max( r, gg, b ), mn = Math.min( r, gg, b );
      if ( mx < 60 ) { dark[ 0 ] += r; dark[ 1 ] += gg; dark[ 2 ] += b; dark[ 3 ]++; continue; }
      if ( mn > 215 || mx - mn < 40 ) { continue; }
      const k = `${r >> 5},${gg >> 5},${b >> 5}`;
      const e = bins.get( k ) || [ 0, 0, 0, 0 ]; e[ 0 ] += r; e[ 1 ] += gg; e[ 2 ] += b; e[ 3 ]++; bins.set( k, e );
    }
    const toC = e => new Color().setRGB( e[ 0 ] / e[ 3 ] / 255, e[ 1 ] / e[ 3 ] / 255, e[ 2 ] / e[ 3 ] / 255, SRGBColorSpace );
    const sorted = [ ...bins.values() ].sort( ( a, b ) => b[ 3 ] - a[ 3 ] );
    const hsl = e => toC( e ).getHSL( {} );
    const first = sorted[ 0 ];
    const second = first && sorted.find( e => e !== first && Math.min( Math.abs( hsl( e ).h - hsl( first ).h ), 1 - Math.abs( hsl( e ).h - hsl( first ).h ) ) > 0.1 );
    return { main: first ? toC( first ) : null, second: second ? toC( second ) : null, dark: dark[ 3 ] ? toC( dark ) : null, mean: all[ 3 ] ? toC( all ) : null };
  } catch { return { main: null, second: null, dark: null, mean: null }; }
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      surface: C( T.surface ), text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor ),
      positive: C( T.physics.positive ), insulator: C( T.physics.insulator ), forceA: C( T.physics.forceA )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const phys = ( color, o = {} ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const shade = ( c, k ) => c.clone().multiplyScalar( k );
    const detail = kit.quality ? kit.quality.detail : 1;
    const canvasTexture = ( w, h, draw ) => { const c = document.createElement( 'canvas' ); c.width = w; c.height = h; draw( c.getContext( '2d' ), w, h ); const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return own( t ); };

    // ---- light: room reflections, the kit's flat-colour rig scaled down (restored on dispose) -----------------------------
    const renderer = kit.renderer, scene3 = kit.scene;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    }
    if ( kit.lights ) {
      const { ambient, key, fill } = kit.lights;
      if ( ambient ) { rig.push( [ ambient, ambient.intensity ] ); ambient.intensity *= 0.5; }
      if ( fill ) { rig.push( [ fill, fill.intensity ] ); fill.intensity *= 0.55; }
      if ( key ) {
        rig.push( [ key, key.intensity, key.position.clone() ] ); key.intensity *= 1.0; key.position.set( -0.35, 1, 0.55 ).multiplyScalar( 1200 );
        if ( key.shadow ) { key.shadow.radius = 5; key.shadow.blurSamples = 12; key.shadow.bias = -0.0005; }
      }
    }

    // ---- frames: the stage follows the screen view (layout px), y up inside -------------------------------------------------
    const root = new Group(); kit.follow( root, 'view' );
    const S = new Group(); S.matrixAutoUpdate = false; S.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( S );
    const view = kit.node( 'view' );
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // model -> layout: the plank rectangle (layout px) is the model's unrotated plank shape (m) through PhET's transform
    const rect = kit.node( 'plankRect' );
    const mb = { minX: kit.read( 'plankMinX' ), maxX: kit.read( 'plankMaxX' ), minY: kit.read( 'plankMinY' ), maxY: kit.read( 'plankMaxY' ) };
    const rb = Number.isFinite( rect.rectWidth ) ? { minX: rect.rectX, maxX: rect.rectX + rect.rectWidth, minY: rect.rectY, maxY: rect.rectY + rect.rectHeight }
      : { minX: rect.localBounds.minX + 0.5, maxX: rect.localBounds.maxX - 0.5, minY: rect.localBounds.minY + 0.5, maxY: rect.localBounds.maxY - 0.5 };
    const s = ( rb.maxX - rb.minX ) / ( mb.maxX - mb.minX ); // px per metre
    const ox = rb.minX - s * mb.minX, oy = rb.maxY + s * mb.minY; // layout of model (0, 0)
    const lay = ( x, y ) => ( { x: ox + s * x, y: oy - s * y } );
    const P = ( x, y, z = 0 ) => new Vector3( ox + s * x, s * y - oy, z ); // model metres -> stage
    const pivot = kit.read( 'pivot' );
    const groundY = -oy; // stage y of the lawn

    // ---- sky and lawn (PhET's own sky and ground colours) -------------------------------------------------------------------
    const skyNode = kit.node( 'sky' ), skyFill = skyNode.fill, skyStops = stopsOf( skyFill );
    // PhET's sky gradient, stop by stop at its own layout heights (SkyNode's LinearGradient start -> end)
    const band = [];
    if ( skyStops && skyFill.start && skyFill.end ) {
      const vinv = view.getLocalToGlobalMatrix().inverted(), V = view.translation.constructor;
      for ( const st of skyStops ) {
        const t = st.ratio, pt = new V( skyFill.start.x + ( skyFill.end.x - skyFill.start.x ) * t, skyFill.start.y + ( skyFill.end.y - skyFill.start.y ) * t );
        band.push( [ vinv.timesVector2( skyNode.localToGlobalPoint( pt ) ).y, paintColour( st.color, col.top ) ] );
      }
      band.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
    }
    if ( !band.length ) { band.push( [ 0, paintColour( skyFill, col.top ) ], [ oy, paintColour( skyFill, col.bottom ) ] ); }
    const grassC = paintColour( kit.node( 'ground' ).fill, col.forceA );
    const woodC = paintColour( rect.fill, col.insulator );
    const soilC = woodC.clone().lerp( col.rubber, 0.35 ).multiplyScalar( 0.85 );
    {
      // z -1450: the 「고정」 orthographic camera sees z down to -4000 world units, i.e. -1450 layout px up to a view scale of 2.7
      const rows = [ [ band[ 0 ][ 0 ] - 6000, band[ 0 ][ 1 ] ], ...band, [ oy + 600, band[ band.length - 1 ][ 1 ] ] ];
      const pos = [], colr = [], idx = [];
      rows.forEach( ( [ ly, c ] ) => { for ( const x of [ -20000, 20000 ] ) { pos.push( x, -ly, -1450 ); colr.push( c.r, c.g, c.b ); } } );
      for ( let i = 0; i < rows.length - 1; i++ ) { const a = 2 * i; idx.push( a, a + 2, a + 1, a + 1, a + 2, a + 3 ); }
      const geo = own( new BufferGeometry() ); geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); geo.setAttribute( 'color', new Float32BufferAttribute( colr, 3 ) ); geo.setIndex( idx );
      const sky = new Mesh( geo, own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false, depthWrite: false, side: DoubleSide } ) ) );
      sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; S.add( sky );
    }
    const rnd = seeded( 7 );
    const noiseTex = ( base, amp, w, h, specks, streak ) => canvasTexture( w, h, g => {
      g.fillStyle = cssOf( base ); g.fillRect( 0, 0, w, h );
      for ( let i = 0; i < specks; i++ ) {
        const k = 1 + ( rnd() - 0.5 ) * amp; g.fillStyle = cssOf( shade( base, k ), 0.6 );
        if ( streak ) { const x = rnd() * w, y = rnd() * h; g.strokeStyle = g.fillStyle; g.lineWidth = 1; g.beginPath(); g.moveTo( x, y ); g.lineTo( x + ( rnd() - 0.5 ) * 3, y - 2 - 3 * rnd() ); g.stroke(); }
        else { g.fillRect( rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1 + rnd() * 2 ); }
      }
    } );
    const grassTex = noiseTex( grassC, 0.5, 256, 256, 5000, true ); grassTex.wrapS = grassTex.wrapT = RepeatWrapping; grassTex.repeat.set( 60, 20 );
    const soilTex = noiseTex( soilC, 0.5, 256, 256, 2600, false ); soilTex.wrapS = soilTex.wrapT = RepeatWrapping; soilTex.repeat.set( 28, 8 );
    {
      const lawn = shadowed( new Mesh( own( new PlaneGeometry( 16000, 1600 ) ), own( new MeshStandardMaterial( { map: grassTex, roughness: 0.95 } ) ) ), false, true );
      lawn.rotation.x = -Math.PI / 2; lawn.position.set( 400, groundY, SOIL_Z - 800 ); lawn.userData.noPick = true; S.add( lawn );
      const lip = shadowed( new Mesh( own( new BoxGeometry( 16000, 9, 9 ) ), own( new MeshStandardMaterial( { map: grassTex, roughness: 0.95 } ) ) ), false, true );
      lip.position.set( 400, groundY - 4.5, SOIL_Z - 4.5 ); lip.userData.noPick = true; S.add( lip );
      const soil = shadowed( new Mesh( own( new PlaneGeometry( 16000, 2400 ) ), own( new MeshStandardMaterial( { map: soilTex, roughness: 0.97 } ) ) ), false, true );
      soil.position.set( 400, groundY - 9 - 1200, SOIL_Z ); soil.userData.noPick = true; S.add( soil );
    }

    // ---- A-frames: PhET's fulcrum outline (Fulcrum.js, 1 m x 0.85 m, legs 0.09 m) extruded, one in front, one behind ---------
    const steelYellow = phys( paintColour( kit.node( 'fulcrumPath' ).fill, col.positive ), { roughness: 0.42, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.25 } );
    const steel = phys( paintColour( kit.node( 'attachBar' ).children[ 0 ].fill, col.metal ), { roughness: 0.3, metalness: 0.9 } );
    const darkSteel = phys( col.rubber, { roughness: 0.45, metalness: 0.7 } );
    const fulcrum = new Group(); fulcrum.name = 'fulcrum'; S.add( fulcrum );
    {
      const w = 1, h = 0.85, lt = 0.09 * w; // Fulcrum( Dimension2( 1, FULCRUM_HEIGHT ) ), LEG_THICKNESS_FACTOR 0.09
      const pts = [ [ -w / 2, 0 ], [ -lt * 0.67, h + lt / 2 ], [ lt * 0.67, h + lt / 2 ], [ w / 2, 0 ], [ w / 2 - lt, 0 ], [ 0, h - lt * 0.2 ], [ -w / 2 + lt, 0 ] ];
      const sh = new TShape(); pts.forEach( ( [ x, y ], i ) => { const p = P( x, y ); if ( i ) { sh.lineTo( p.x, p.y ); } else { sh.moveTo( p.x, p.y ); } } ); sh.closePath();
      const geo = own( new ExtrudeGeometry( sh, { depth: FRAME_T, bevelEnabled: false } ) );
      for ( const zc of [ FRAME_Z, -FRAME_Z ] ) {
        const m = shadowed( new Mesh( geo, steelYellow ) ); m.position.z = zc - FRAME_T / 2; fulcrum.add( m );
        // feet: steel shoes under both legs
        for ( const sx of [ -1, 1 ] ) { const f = shadowed( new Mesh( own( new BoxGeometry( lt * s * 1.6, 3, FRAME_T + 6 ) ), darkSteel ) ); const p = P( sx * ( w / 2 - lt / 2 ), 0 ); f.position.set( p.x, groundY + 1.5, zc ); fulcrum.add( f ); }
      }
      // bearing blocks at the apex (PhET's pivot circle, radius 5 px) and the pins into the board's brackets
      const pv = P( pivot.x, pivot.y );
      for ( const zc of [ FRAME_Z, -FRAME_Z ] ) {
        const b = shadowed( new Mesh( own( new CylinderGeometry( 5, 5, FRAME_T + 4, 28 ) ), steel ) ); b.rotation.x = Math.PI / 2; b.position.set( pv.x, pv.y, zc ); fulcrum.add( b );
        const pin = shadowed( new Mesh( own( new CylinderGeometry( 2.2, 2.2, FRAME_Z - FRAME_T / 2 - PLANK_DEPTH / 2 + 4, 16 ) ), steel ) ); pin.rotation.x = Math.PI / 2;
        pin.position.set( pv.x, pv.y, Math.sign( zc ) * ( PLANK_DEPTH / 2 + ( FRAME_Z - FRAME_T / 2 - PLANK_DEPTH / 2 ) / 2 ) ); fulcrum.add( pin );
        const cap = shadowed( new Mesh( own( new CylinderGeometry( 1.2, 1.2, FRAME_T + 5, 12 ) ), darkSteel ) ); cap.rotation.x = Math.PI / 2; cap.position.set( pv.x, pv.y, zc + 0.01 ); fulcrum.add( cap );
      }
    }
    const fulcrumCentre = P( 0, ( 0.85 + 0.045 ) / 2 );
    kit.register( 'fulcrum', fulcrum, { anchor: [ fulcrumCentre.x, fulcrumCentre.y, 0 ] } );

    // ---- support posts (LevelSupportColumn at +-1.625 m): two posts with base discs under each end of the board --------------
    const concreteC = paintColour( kit.node( 'columnL' ).children[ 0 ].fill, col.metal );
    const concrete = own( new MeshStandardMaterial( { color: concreteC, roughness: 0.82, metalness: 0.05, map: noiseTex( new Color( 1, 1, 1 ), 0.18, 128, 128, 1400, false ) } ) );
    const columns = {};
    for ( const [ id, nodeId ] of [ [ 'columnL', 'columnL' ], [ 'columnR', 'columnR' ] ] ) {
      const n = kit.node( nodeId ), body = n.children[ 0 ], base = n.children[ 1 ];
      const bb = body.localBounds, ba = base.localBounds; // column-local px (PhET's column is translated to its place)
      const cx = n.x + ( bb.minX + bb.maxX ) / 2, bodyR = ( bb.width - 1 ) / 2, baseR = ( ba.width - 1 ) / 2, baseH = ba.height - 1;
      const topY = oy - s * mb.minY; // layout y of the board's bottom (the post's top)
      const g = new Group(); g.name = id; S.add( g );
      for ( const zc of [ 40, -40 ] ) {
        const post = shadowed( new Mesh( own( new CylinderGeometry( bodyR, bodyR, oy - baseH - topY, 36 ) ), concrete ) ); post.position.set( cx, -( topY + oy - baseH ) / 2, zc ); g.add( post );
        const foot = shadowed( new Mesh( own( new CylinderGeometry( baseR, baseR + 0.5, baseH, 40 ) ), concrete ) ); foot.position.set( cx, groundY + baseH / 2, zc ); g.add( foot );
        const head = shadowed( new Mesh( own( new CylinderGeometry( bodyR + 1.5, bodyR + 1.5, 2.5, 36 ) ), darkSteel ) ); head.position.set( cx, -topY - 1.25, zc ); g.add( head );
      }
      columns[ id ] = g;
      kit.register( id, g, { anchor: [ cx, -( topY + oy ) / 2, 0 ], value: () => ( g.visible ? 1 : 0 ) } );
      kit.register( `${id}Pos`, g, { anchor: [ cx, -( topY + oy ) / 2, 0 ] } );
    }

    // ---- the plank: wood board with PhET's 17 snap marks (bold every other one), drop highlights, steel brackets to the pins --
    const pv = P( pivot.x, pivot.y );
    const plankTurn = new Group(); plankTurn.name = 'plank'; plankTurn.position.copy( pv ); S.add( plankTurn );
    const L = s * ( mb.maxX - mb.minX ), TH = s * ( mb.maxY - mb.minY );
    const yBot = s * ( mb.minY - pivot.y ), yTopB = s * ( mb.maxY - pivot.y ); // board, relative to the pivot (stage px)
    const xL = s * ( mb.minX - pivot.x );
    const tickX = i => xL + s * ( ( i + 1 ) * TICK_STEP );
    const woodTex = ( w, h, ticksAcross ) => canvasTexture( w, h, g => {
      g.fillStyle = cssOf( woodC ); g.fillRect( 0, 0, w, h );
      const r2 = seeded( ticksAcross ? 11 : 5 );
      for ( let i = 0; i < 140; i++ ) { // grain: long wavy streaks along the board
        const y = r2() * h, a = 0.08 + r2() * 0.18; g.strokeStyle = cssOf( shade( woodC, 0.62 + r2() * 0.25 ), a ); g.lineWidth = 0.6 + r2() * 1.6;
        g.beginPath(); g.moveTo( 0, y ); for ( let x = 0; x <= w; x += 32 ) { g.lineTo( x, y + Math.sin( x / ( 90 + r2() * 40 ) + i ) * ( 1 + r2() * 2.5 ) ); } g.stroke();
      }
      const ink = cssOf( shade( col.text, 0.9 ), 0.92 );
      for ( let i = 0; i < TICKS; i++ ) { // PhET PlankNode: tick i at (i + 1) * 0.25 m, 3 px for even i, 1 px for odd
        const x = ( ( i + 1 ) * TICK_STEP / ( mb.maxX - mb.minX ) ) * w, lw = ( i % 2 === 0 ? 3 : 1 ) * w / L;
        g.fillStyle = ink; g.fillRect( x - lw / 2, 0, lw, h );
      }
    } );
    const woodSide = phys( woodC, { roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 } );
    const woodFront = phys( new Color( 1, 1, 1 ), { map: woodTex( 2048, 32, false ), roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5 } );
    const woodTop = phys( new Color( 1, 1, 1 ), { map: woodTex( 2048, 256, true ), roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5 } );
    const board = shadowed( new Mesh( own( new BoxGeometry( L, TH, PLANK_DEPTH ) ), [ woodSide, woodSide, woodTop, woodSide, woodFront, woodFront ] ) );
    board.position.set( xL + L / 2, ( yBot + yTopB ) / 2, 0 ); plankTurn.add( board );
    // brackets: PhET's attachment bar (7.5 px wide, from the board's bottom up to the pivot) as steel straps on both faces
    for ( const zc of [ PLANK_DEPTH / 2 + 1.2, -PLANK_DEPTH / 2 - 1.2 ] ) {
      const strap = shadowed( new Mesh( own( new BoxGeometry( 7.5, -yBot + 5, 2.4 ) ), steel ) ); strap.position.set( 0, ( yBot + 5 ) / 2, zc ); plankTurn.add( strap );
      const eye = shadowed( new Mesh( own( new CylinderGeometry( 5, 5, 2.4, 28 ) ), steel ) ); eye.rotation.x = Math.PI / 2; eye.position.set( 0, 0, zc ); plankTurn.add( eye );
      for ( const by of [ yBot + 2.5, yTopB - 1.2 ] ) { const bolt = new Mesh( own( new CylinderGeometry( 1.1, 1.1, 1.2, 10 ) ), darkSteel ); bolt.rotation.x = Math.PI / 2; bolt.position.set( 0, by, zc + Math.sign( zc ) * 1.6 ); plankTurn.add( bolt ); }
    }
    // drop highlights: PhET's white 12 px bands at the marks where a held mass would land (plank.activeDropPositions)
    const glow = own( new MeshBasicMaterial( { color: col.surface, toneMapped: false } ) );
    const highlights = [];
    for ( let i = 0; i < TICKS; i++ ) {
      const g = new Group(); g.visible = false;
      const top = new Mesh( own( new PlaneGeometry( 12, PLANK_DEPTH ) ), glow ); top.rotation.x = -Math.PI / 2; top.position.set( tickX( i ), yTopB + 0.2, 0 ); g.add( top );
      const front = new Mesh( own( new PlaneGeometry( 12, TH ) ), glow ); front.position.set( tickX( i ), ( yBot + yTopB ) / 2, PLANK_DEPTH / 2 + 0.2 ); g.add( front );
      for ( const m of [ top, front ] ) { m.userData.noPick = true; }
      plankTurn.add( g ); highlights.push( g );
    }
    let plankValue = 0, plankHeight = 0;
    const plankCentre = new Vector3( xL + L / 2, ( yBot + yTopB ) / 2, 0 );
    kit.register( 'plank', plankTurn, { anchor: [ plankCentre.x, plankCentre.y, 0 ], value: () => plankValue } );
    kit.register( 'plankTilt', plankTurn, { anchor: [ plankCentre.x, plankCentre.y, 0 ], value: () => plankHeight } );

    // ---- masses ----------------------------------------------------------------------------------------------------------------
    const massesGroup = new Group(); massesGroup.name = 'masses'; S.add( massesGroup );
    const brickBase = col.positive.clone();
    const matCache = new Map(); // material name + colour key -> material
    const material = ( name, c ) => {
      const key = `${name}|${c ? c.getHexString() : ''}`;
      if ( matCache.has( key ) ) { return matCache.get( key ); }
      let m;
      if ( name === 'brick' ) { m = phys( new Color( 1, 1, 1 ), { map: brickTexture( c || brickBase ), roughness: 0.88 } ); }
      else if ( name === 'wrap' ) { m = phys( c || col.plastic, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.3 } ); }
      else if ( name === 'ribbon' ) { m = phys( c || col.surface, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, sheen: 0.6, sheenRoughness: 0.3 } ); }
      else if ( name === 'paint' ) { m = phys( c || col.positive, { roughness: 0.3, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.12 } ); }
      else if ( name === 'paper' ) { m = phys( col.surface, { roughness: 0.75 } ); }
      else if ( name === 'chrome' ) { m = phys( col.metal, { roughness: 0.18, metalness: 1 } ); }
      else if ( name === 'black' ) { m = phys( col.rubber, { roughness: 0.6, metalness: 0 } ); }
      else if ( name === 'steel' ) { m = phys( c ? c.clone().lerp( col.metal, 0.55 ) : col.metal, { roughness: 0.38, metalness: 0.8, map: steelTex } ); } // galvanised: PhET's grey, lifted toward bare metal
      else if ( name === 'skin' ) { m = phys( col.plastic.clone().lerp( woodC, 0.25 ), { roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.4 } ); }
      else if ( name === 'joint' ) { m = phys( shade( col.plastic.clone().lerp( woodC, 0.25 ), 0.72 ), { roughness: 0.4, clearcoat: 0.4 } ); }
      else { m = phys( woodC, { roughness: 0.7 } ); }
      matCache.set( key, m );
      return m;
    };
    function brickTexture( base ) { // fired clay: mottled colour, darker arrises, small pores
      return canvasTexture( 128, 64, g => {
        g.fillStyle = cssOf( base ); g.fillRect( 0, 0, 128, 64 );
        const r2 = seeded( 23 );
        for ( let i = 0; i < 900; i++ ) { g.fillStyle = cssOf( shade( base, 0.7 + r2() * 0.5 ), 0.35 ); g.fillRect( r2() * 128, r2() * 64, 1 + r2() * 4, 1 + r2() * 3 ); }
        for ( let i = 0; i < 120; i++ ) { g.fillStyle = cssOf( shade( base, 0.45 ), 0.5 ); g.beginPath(); g.arc( r2() * 128, r2() * 64, 0.6 + r2(), 0, 7 ); g.fill(); }
        const edge = g.createLinearGradient( 0, 0, 0, 64 ); edge.addColorStop( 0, cssOf( shade( base, 0.7 ), 0.5 ) ); edge.addColorStop( 0.12, cssOf( base, 0 ) ); edge.addColorStop( 0.88, cssOf( base, 0 ) ); edge.addColorStop( 1, cssOf( shade( base, 0.6 ), 0.55 ) );
        g.fillStyle = edge; g.fillRect( 0, 0, 128, 64 );
      } );
    }
    const steelTex = noiseTex( new Color( 1, 1, 1 ), 0.12, 128, 128, 900, false );
    const tagTex = new Map();
    const letterTexture = ch => {
      if ( tagTex.has( ch ) ) { return tagTex.get( ch ); }
      const t = canvasTexture( 64, 64, g => {
        g.fillStyle = cssOf( col.surface ); g.strokeStyle = cssOf( col.text ); g.lineWidth = 4;
        g.beginPath(); g.roundRect( 4, 4, 56, 56, 9 ); g.fill(); g.stroke();
        g.fillStyle = cssOf( col.text ); g.font = `700 40px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( ch, 32, 35 );
      } );
      tagTex.set( ch, t ); return t;
    };

    /** live: key -> { obj, inner, build, rec, lane, z } */
    const live = new Map();
    let labelsVisible = true;
    const geoCache = new Map(); // shape key -> Map(material name -> geometry), shared by masses of one shape

    function makeObject( b, colours ) {
      const g = new Group(); g.name = 'mass';
      let geos = geoCache.get( b.key );
      if ( !geos ) { geos = geometriesByMaterial( b.prims, detail ); for ( const x of geos.values() ) { own( x ); } geoCache.set( b.key, geos ); }
      for ( const [ name, geo ] of geos ) {
        const c = name === 'brick' ? colours.brick : name === 'wrap' || name === 'paint' ? colours.main : name === 'ribbon' ? colours.second : name === 'steel' ? colours.mean : null;
        g.add( shadowed( new Mesh( geo, material( name, c ) ) ) );
      }
      if ( b.tag && colours.letter ) {
        const d = new Mesh( own( new PlaneGeometry( b.tag.size, b.tag.size ) ), own( new MeshBasicMaterial( { map: letterTexture( colours.letter ), transparent: true, toneMapped: false } ) ) );
        d.position.set( 0, b.tag.y, b.tag.z ); d.userData.noPick = true; d.userData.orbitOnly = true; g.add( d ); // PhET's own tag is drawn over it in 「고정」
      }
      return g;
    }

    // ---- pairing a mass record with its hidden 2D node (PhET keeps the pair only in the view's map, so: by place) -----------
    const massesNode = kit.node( 'masses' );
    const V2 = view.translation.constructor;
    const ShapeK = kit.node( 'fulcrumPath' ).shape.constructor; // kite Shape of this build
    const viewM = () => view.getLocalToGlobalMatrix();
    const artOf = n => n.imageNode || n.children[ n.children.length - 1 ];
    const artAnchor = ( n, vinv ) => { const a = artOf( n ), b = a.localBounds; return vinv.timesVector2( a.localToGlobalPoint( new V2( ( b.minX + b.maxX ) / 2, b.maxY ) ) ); };

    // ---- grab areas: in 「고정」 a press grabs what is drawn (the union of the outlines), never PhET's picture rectangle ----------
    const controlIds = [ 'showPanel', 'positionPanel', 'columnControl', 'resetAll', ...( kit.screenIndex === 1 ? [ 'carousel' ] : [] ) ].filter( id => { try { return !!kit.node( id ); } catch { return false; } } );
    const saved = new Map(); // node -> { mouseArea, touchArea, kids, setMouse, setTouch, key }
    const restoreNode = n => { const o = saved.get( n ); if ( !o ) { return; } n.mouseArea = o.mouseArea; n.touchArea = o.touchArea; for ( const [ c, p ] of o.kids ) { c.pickable = p; } saved.delete( n ); };
    const restoreAll = () => { for ( const n of [ ...saved.keys() ] ) { restoreNode( n ); } };
    /** Where a control takes a press (global boxes): its parts that carry input listeners, inside the clip of their ancestors (a
     *  carousel's other pages are clipped away). A panel's plain background takes no press, so a mass under it stays grabbable there. */
    function pressable( root ) {
      const out = [];
      const walk = ( n, clip ) => {
        if ( !n.visible || n.pickable === false ) { return; }
        let c = clip;
        if ( n.clipArea ) { const cb = n.localToGlobalBounds( n.clipArea.bounds ); c = c ? c.intersection( cb ) : cb; }
        if ( ( n._inputListeners || [] ).length || n.pickable === true ) {
          let b = n.localToGlobalBounds( n.localBounds );
          if ( c ) { b = b.intersection( c ); }
          if ( b.isFinite() && !b.isEmpty() ) { out.push( b ); }
          return;
        }
        for ( const k of n.children ) { walk( k, c ); }
      };
      walk( root, null );
      return out;
    }
    /** PhET's touch area of a mass node in its own coordinates (BrickStackNode keeps it on its bricks child). */
    const touchBase = ( n, own ) => {
      if ( own ) { return own; }
      let b = null;
      for ( const k of n.children ) { const a = k.touchArea, kb = a ? k.localToParentBounds( a.bounds || a ) : k.bounds; if ( kb.isFinite() ) { b = b ? b.union( kb ) : kb; } }
      return b ? ShapeK.bounds( b ) : null;
    };
    function applyArea( n, e, vm ) {
      let o = saved.get( n );
      if ( o && ( n.mouseArea !== o.setMouse || n.touchArea !== o.setTouch ) ) { o.mouseArea = n.mouseArea === o.setMouse ? o.mouseArea : n.mouseArea; o.touchArea = n.touchArea === o.setTouch ? o.touchArea : n.touchArea; o.key = null; } // PhET set new areas (a person sat down)
      const ctrl = controlIds.flatMap( id => pressable( kit.node( id ) ) );
      const nodeG = n.localToGlobalBounds( n.localBounds );
      const holesG = ctrl.filter( b => b.intersectsBounds( nodeG.dilated( 12 ) ) );
      const key = `${e.build.key}|${e.rec.positionProperty.x.toFixed( 4 )},${e.rec.positionProperty.y.toFixed( 4 )}|${( e.rec.rotationAngleProperty || 0 ).toFixed( 4 )}|${holesG.map( b => b.toString() ).join( ';' )}|${vm.toString()}`;
      if ( o && o.key === key ) { return; }
      if ( !o ) { o = { mouseArea: n.mouseArea, touchArea: n.touchArea, kids: n.children.map( c => [ c, c.pickable ] ) }; saved.set( n, o ); }
      const toNode = n.getGlobalToLocalMatrix().timesMatrix( vm );
      const th = e.rec.rotationAngleProperty || 0, c = Math.cos( th ), sn = Math.sin( th );
      const p = lay( e.rec.positionProperty.x, e.rec.positionProperty.y );
      const sh = new ShapeK();
      for ( const poly of e.outlines ) {
        poly.forEach( ( [ x, y ], i ) => {
          const lx = p.x + c * x - sn * y, ly = p.y - ( sn * x + c * y ); // local (y up) -> layout (y down)
          const q = toNode.timesVector2( new V2( lx, ly ) );
          if ( i ) { sh.lineTo( q.x, q.y ); } else { sh.moveTo( q.x, q.y ); }
        } );
        sh.close();
      }
      let mouse = sh, touch = touchBase( n, o.touchArea );
      if ( holesG.length ) {
        const holes = new ShapeK(); for ( const b of holesG ) { const lb = n.globalToLocalBounds( b ); holes.rect( lb.minX, lb.minY, lb.width, lb.height ); }
        try { mouse = sh.shapeDifference( holes ); } catch { mouse = sh; }
        try { const tb = touch ? ( touch.bounds || touch ) : n.localBounds.dilated( 10 ); touch = ShapeK.bounds( tb ).shapeDifference( holes ); } catch { /* keep PhET's */ }
      }
      for ( const [ k ] of o.kids ) { k.pickable = false; }
      n.mouseArea = mouse; n.touchArea = touch;
      o.setMouse = n.mouseArea; o.setTouch = n.touchArea; o.key = key;
    }

    // force arrows PhET appends to the non-mass layer while the sim runs are hidden in 「돌려 보기」 by the truth's orbitHide row
    // { node: "nonMass", fromChild: 11 }; PhET's grab areas go back in the deactivate hook (the kit calls no update() in 2D).

    // ---- lanes: masses on the board never share x room within a lane (seated people are wider than the 0.25 m marks) --------
    function assignLanes( list, lanes ) {
      const placed = [];
      for ( const e of list.sort( ( a, b ) => a.u - b.u ) ) {
        const prev = lanes.indexOf( e.lane );
        const order = prev >= 0 ? [ prev, ...lanes.keys() ].filter( ( v, i, a ) => a.indexOf( v ) === i ) : [ ...lanes.keys() ];
        let best = order[ 0 ], bestOver = Infinity;
        for ( const li of order ) {
          const over = placed.filter( q => q.li === li ).reduce( ( m, q ) => Math.max( m, Math.min( q.x1, e.x1 ) - Math.max( q.x0, e.x0 ) + 1 ), 0 );
          if ( over <= 0 ) { best = li; bestOver = 0; break; }
          if ( over < bestOver ) { best = li; bestOver = over; }
        }
        placed.push( { li: best, x0: e.x0, x1: e.x1 } );
        e.lane = lanes[ best ];
      }
    }

    applyPlank( kit );
    function applyPlank( k ) {
      const tilt = k.read( 'tilt' ) || 0;
      plankTurn.rotation.z = tilt;
      const pose = plankPose( { tilt, pivot, bounds: mb } );
      plankValue = pose.rightTop.y;
      // PhET's rotated plank rectangle (its local box carries a 1 px outline) spans this height on screen
      const ys = pose.corners.map( q => q.y );
      plankHeight = ( ( Math.max( ...ys ) - Math.min( ...ys ) ) * s + Math.abs( Math.sin( tilt ) ) + Math.abs( Math.cos( tilt ) ) ) * viewScale();
    }
    function viewScale() { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); }

    kit.register( 'masses', massesGroup, {
      anchor: [ 0, 0, 0 ], draggable: true, node: 'masses',
      points: () => {
        const out = [];
        for ( const e of live.values() ) {
          const r = e.rec, th = r.rotationAngleProperty || 0, c = Math.cos( th ), sn = Math.sin( th );
          const lab = labelsVisible ? ( e.build.kind === 'bricks' ? LABEL_PX.bricks : LABEL_PX.image ) : 0;
          const cx = e.build.ic, cy = ( e.build.height + lab ) / 2; // PhET's node box: picture plus label above it, turned about the model position
          const p = P( r.positionProperty.x, r.positionProperty.y );
          out.push( new Vector3( p.x + c * cx - sn * cy, p.y + sn * cx + c * cy, e.obj.position.z ) );
        }
        return out;
      }
    } );

    return {
      update( k ) {
        applyPlank( k );
        const colState = strip( k.read( 'columns' ) );
        for ( const g of Object.values( columns ) ) { g.visible = colState === 'DOUBLE_COLUMNS'; }
        const drops = k.read( 'drops' ) || [];
        const on = new Set( drops.map( d => Math.round( ( d + ( mb.maxX - mb.minX ) / 2 ) * ( ( TICKS + 1 ) / ( mb.maxX - mb.minX ) ) ) - 1 ) );
        highlights.forEach( ( h, i ) => { h.visible = on.has( i ); } );

        // masses: one object per model record, keyed by phetioID (+ occurrence: people share a placeholder id)
        const recs = k.read( 'masses' ) || [];
        const seen = new Map(), keep = new Set();
        const entries = [];
        for ( const rec of recs ) {
          if ( !rec || !rec.positionProperty ) { continue; }
          const base = `${rec.phetioID || ''}|${rec.massValue}|${rec.numBricks ?? ''}|${rec.mysteryMassId ?? ''}`;
          const n = ( seen.get( base ) || 0 ) + 1; seen.set( base, n );
          const key = `${base}#${n}`;
          keep.add( key );
          const build = buildMass( rec, s );
          let e = live.get( key );
          if ( e && e.build.key !== build.key ) { massesGroup.remove( e.obj ); e = null; } // a person sat down or stood up: new shape
          if ( !e ) {
            e = { key, rec, build, obj: null, lane: null, outlines: outlines( build.prims ), bounds: primBounds( build.prims ), colours: { brick: null, main: null, second: null, mean: null, letter: rec.labelTextProperty ? strip( rec.labelTextProperty ) : null }, painted: false, node: null };
            e.obj = makeObject( build, e.colours ); massesGroup.add( e.obj ); live.set( key, e );
          }
          e.rec = rec;
          entries.push( e );
        }
        for ( const [ key, e ] of [ ...live ] ) { if ( !keep.has( key ) ) { massesGroup.remove( e.obj ); live.delete( key ); } }

        // pair records with PhET's nodes (by the picture's bottom centre), take colours from PhET's pictures
        const vm = viewM(), vinv = vm.inverted();
        const nodes = massesNode.children.filter( n => n.visible );
        const anchors = nodes.map( n => artAnchor( n, vinv ) );
        const used = new Set();
        labelsVisible = true;
        for ( const e of entries ) {
          const r = e.rec, th = r.rotationAngleProperty || 0;
          const p = lay( r.positionProperty.x, r.positionProperty.y );
          const want = { x: p.x + Math.cos( th ) * e.build.ic, y: p.y - Math.sin( th ) * e.build.ic };
          let bi = -1, bd = 6;
          anchors.forEach( ( a, i ) => { if ( used.has( i ) ) { return; } const d = Math.hypot( a.x - want.x, a.y - want.y ); if ( d < bd ) { bd = d; bi = i; } } );
          e.node = bi >= 0 ? nodes[ bi ] : null;
          if ( bi >= 0 ) { used.add( bi ); const lab = e.node.children[ 0 ]; if ( lab !== artOf( e.node ) && !lab.visible ) { labelsVisible = false; } }
          if ( e.node && !e.painted ) {
            e.painted = true;
            const art = artOf( e.node );
            if ( e.build.kind === 'bricks' ) { e.colours.brick = paintColour( art.fill, brickBase ); }
            else if ( art.image ) { const pc = pictureColours( art.image ); Object.assign( e.colours, { main: pc.main, second: pc.second || pc.mean, mean: pc.mean } ); }
            massesGroup.remove( e.obj ); e.obj = makeObject( e.build, e.colours ); massesGroup.add( e.obj );
          }
        }

        // places, turns and lanes
        const onBoard = [], onGround = [];
        for ( const e of entries ) {
          const r = e.rec, held = r.userControlledProperty || r.animatingProperty;
          const x0 = e.bounds.minX, x1 = e.bounds.maxX;
          if ( !held && r.onPlankProperty ) { onBoard.push( Object.assign( e, { u: r.positionProperty.x, x0: r.positionProperty.x * s + x0, x1: r.positionProperty.x * s + x1 } ) ); }
          else if ( !held && Math.abs( r.positionProperty.y ) < 1e-6 ) { onGround.push( Object.assign( e, { u: r.positionProperty.x, x0: r.positionProperty.x * s + x0, x1: r.positionProperty.x * s + x1 } ) ); }
          else { e.lane = LANE_DRAG; }
          const p = P( r.positionProperty.x, r.positionProperty.y );
          e.obj.position.set( p.x, p.y, 0 );
          e.obj.rotation.z = r.rotationAngleProperty || 0;
          for ( const m of e.obj.children ) { m.castShadow = !held; }
        }
        assignLanes( onBoard, LANE_PLANK );
        assignLanes( onGround, LANE_GROUND );
        for ( const e of entries ) { e.obj.position.z = e.lane ?? LANE_DRAG; for ( const m of e.obj.children ) { if ( m.userData.orbitOnly ) { m.visible = k.mode !== 'fixed'; } } }

        // grab areas and readouts by view mode
        if ( k.mode === 'fixed' ) {
          const pairedNodes = new Set();
          for ( const e of entries ) { if ( e.node && e.node.pickable !== false ) { applyArea( e.node, e, vm ); pairedNodes.add( e.node ); } }
          for ( const n of [ ...saved.keys() ] ) { if ( !pairedNodes.has( n ) ) { restoreNode( n ); } }
        }
        else { restoreAll(); }
      },
      deactivate() { restoreAll(); },
      dispose() {
        restoreAll();
        if ( renderer ) { renderer.shadowMap.type = PCFShadowMap; }
        if ( scene3 ) { scene3.environment = null; }
        for ( const [ l, v, pos ] of rig ) { l.intensity = v; if ( pos ) { l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
