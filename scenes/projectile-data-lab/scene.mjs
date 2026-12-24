// projectile-data-lab as a real-time 3D launch range: a turf field on a concrete apron under PhET's own sky, and the launcher
// as a real cannon on a steel yoke and post. Read-only: the scene never writes the model.
//
// - Field: PhET draws the field as a perspective trapezoid. The 3D turf is a ground strip laid along the direction of its
//   vanishing point (ground.mjs), so under the 「고정」 camera it covers EXACTLY that trapezoid at every window size, and its
//   texture is painted from PhET's own field paths (per-metre lines, 10 m lines, border, centre dashes) mapped onto the ground:
//   the metres the markings stand for are PhET's. The landed projectiles, paths, sign, histogram and tools stay PhET 2D on top.
// - Launcher: every part is built from PhET's launcher node at run time: the barrel is turned (lathe) from the silhouette of
//   PhET's barrel paths and carries PhET's own pattern / mechanism pictures and number badge as a decal; the yoke, spokes, dish
//   and post are PhET's frame shapes given depth. Colours are read from those nodes (mystery launchers 1-6, custom spring /
//   pressure / explosion), so each launcher looks like its 2D self. The barrel and the whole launcher take the matrices of PhET's
//   nodes (angle and raised height come from the model through them). The field lies on a concrete platform whose front wall
//   drops from the field's front edge (where PhET shows sky with the distance numbers) to a lower floor. The launcher stands on that
//   floor in front of the wall: it is moved toward the camera along the camera rays (a homothety about the camera, so its picture
//   stays exactly on the 2D one) until its back face clears the wall, and its post runs down to the floor, as PhET draws the post
//   running down out of the field.
// - Rotation is off on every screen (truth.json orbitReason): landing distances are read in the plane against the field
//   markings and the histogram.
import {
  Group, Mesh, Color, Vector2, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, BufferGeometry, BufferAttribute,
  LatheGeometry, ExtrudeGeometry, Shape, CylinderGeometry, BoxGeometry, CanvasTexture, SRGBColorSpace, DoubleSide, PMREMGenerator,
  VSMShadowMap, PCFShadowMap, ClampToEdgeWrapping
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { barrelElevationDeg } from './derive.mjs';
import { vanishingPoint, groundPoint, groundOfPoint, depthOfFraction } from './ground.mjs';

const FIELD_MARGIN = { u: 0.006, w: 0.04 };   // the turf mesh reaches past the trapezoid so PhET's border stroke (half outside) is kept
const APRON = { uMin: -1.6, uMax: 2.6, tNear: -0.8, tFar: 0.75, fadeFrom: 0.03, fadeTo: 0.42 }; // concrete apron, fades into the sky behind
const FLOOR_BELOW_FRONT = 150;                 // field-local px from the field's front edge down to the floor the launcher stands on
const LAYER = { th: 3, gap: 1.1, clear: 2 };   // frame plates: thickness, gap between plates, clearance from the barrel
const POST_EXTEND = 1000;                      // the 2D post is cut at the node bounds; the 3D post goes on down into the floor

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      floor: C( T.scene.backdrop.floor ), rubber: C( T.scene.material.rubber.color ), metal: C( T.scene.material.metal.color ),
      text: C( T.text ), surface: C( T.surface ), glass: C( T.scene.material.glass.color )
    };
    const PhetColor = window.phet && window.phet.scenery && window.phet.scenery.Color;
    const own = [];
    const keep = o => { own.push( o ); return o; };
    const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

    // ---- PhET paint -> colour / alpha (read at run time from PhET's nodes; no colour is written in this file) ------------------
    const parse = p => {
      if ( p === null || p === undefined ) { return null; }
      if ( typeof p === 'object' && 'value' in p && !( 'r' in p ) && !p.stops ) { return parse( p.value ); } // a Property
      if ( typeof p === 'object' && typeof p.r === 'number' ) { return { r: p.r, g: p.g, b: p.b, a: typeof p.a === 'number' ? p.a : 1 }; }
      if ( typeof p === 'string' && PhetColor ) { try { const c = new PhetColor( p ); return { r: c.r, g: c.g, b: c.b, a: c.a }; } catch { return null; } }
      return null;
    };
    /** A paint as { color (linear three Color), css, alpha }; a gradient gives its lightest stop (3D lighting does the shading). */
    const paintInfo = p => {
      if ( !p ) { return null; }
      const stops = p.stops || p._stops;
      let c = null;
      if ( stops && stops.length ) {
        for ( const s of stops ) { const q = parse( s.color ); if ( q && ( !c || q.r + q.g + q.b > c.r + c.g + c.b ) ) { c = q; } }
      }
      else { c = parse( p ); }
      if ( !c ) { return null; }
      const css = `rgba(${Math.round( c.r )}, ${Math.round( c.g )}, ${Math.round( c.b )}, ${c.a})`;
      return { color: new Color().setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ), css, alpha: c.a };
    };

    // ---- PhET shapes -> polygons (segments sampled), and PhET matrices --------------------------------------------------
    const polysOf = n => {
      const s = n.shape;
      if ( !s || !s.subpaths ) { return []; }
      const out = [];
      for ( const sp of s.subpaths ) {
        const pts = [];
        for ( const seg of sp.segments ) {
          const b = seg.bounds, straight = seg.start && seg.end && Math.abs( seg.positionAt( 0.5 ).x - ( seg.start.x + seg.end.x ) / 2 ) + Math.abs( seg.positionAt( 0.5 ).y - ( seg.start.y + seg.end.y ) / 2 ) < 1e-6;
          const k = straight ? 1 : Math.max( 2, Math.min( 20, Math.ceil( ( b.width + b.height ) / 8 ) ) );
          for ( let i = 0; i < k; i++ ) { const q = seg.positionAt( i / k ); pts.push( { x: q.x, y: q.y } ); }
        }
        if ( pts.length >= 3 ) { out.push( pts ); }
      }
      return out;
    };
    /** Affine map node-local -> base-local as a function. */
    const relOf = ( node, base ) => {
      const m = base.getLocalToGlobalMatrix().inverted().timesMatrix( node.getLocalToGlobalMatrix() );
      const a = m.m00(), b = m.m01(), c = m.m02(), d = m.m10(), e = m.m11(), f = m.m12();
      const fn = p => ( { x: a * p.x + b * p.y + c, y: d * p.x + e * p.y + f } );
      fn.m = [ a, b, c, d, e, f ];
      return fn;
    };
    /** What kit.follow does: node-local (x right, y down, z toward the viewer scaled by the node scale) -> world. */
    const followM = ( node, out ) => {
      const G = node.getLocalToGlobalMatrix(), s = Math.hypot( G.m00(), G.m10() ) || 1, W = kit.view.W, H = kit.view.H;
      return out.set( G.m00(), G.m01(), 0, G.m02() - W / 2, -G.m10(), -G.m11(), 0, -( G.m12() - H / 2 ), 0, 0, s, 0, 0, 0, 0, 1 );
    };
    const FLIP = new Matrix4().makeScale( 1, -1, 1 );
    const camDistance = () => kit.view.H / ( 2 * Math.tan( T.scene.view.fov * Math.PI / 360 ) );

    // ---- light and reflections (restored on dispose) ---------------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      pm.dispose();
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.55;
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
    }
    if ( lights ) {
      if ( lights.ambient ) { rig.push( [ lights.ambient, lights.ambient.intensity ] ); lights.ambient.intensity *= 0.45; }
      if ( lights.fill ) { rig.push( [ lights.fill, lights.fill.intensity ] ); lights.fill.intensity *= 0.5; }
      if ( lights.key ) {
        const l = lights.key;
        rig.push( [ l, l.intensity, l.position.clone(), l.shadow.radius, l.shadow.blurSamples, l.shadow.bias ] );
        l.intensity *= 0.95; l.position.set( -0.45, 1, 0.55 ).multiplyScalar( 1200 );
        l.shadow.radius = 6; l.shadow.blurSamples = 16; l.shadow.bias = -0.0005;
      }
    }

    const fieldNode = kit.node( 'field' ), launcherNode = kit.node( 'launcher' ), barrelNode = kit.node( 'barrel' ), skyNode = kit.node( 'sky' );
    const dashNode = kit.node( 'fieldDashes' );

    // ---- sky: PhET's own sky gradient (read from the hidden sky rectangle), far behind everything ------------------------
    const skyGeo = keep( new BufferGeometry() );
    skyGeo.setAttribute( 'position', new BufferAttribute( new Float32Array( 8 * 3 ), 3 ) );
    skyGeo.setAttribute( 'color', new BufferAttribute( new Float32Array( 8 * 3 ), 3 ) );
    skyGeo.setIndex( [ 0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 4, 6, 5, 5, 6, 7 ] );
    const sky = new Mesh( skyGeo, keep( new MeshBasicMaterial( { vertexColors: true, toneMapped: false, depthWrite: false, side: DoubleSide } ) ) );
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    const skyStops = () => {
      const f = skyNode.fill, stops = f && ( f.stops || f._stops );
      if ( !stops || !stops.length ) { const q = paintInfo( f ) || { color: col.surface }; return { stops: [ [ 0, q.color ], [ 1, q.color ] ], a: { x: 0, y: 0 }, b: { x: 0, y: 1 } }; }
      return { stops: stops.map( s => [ s.ratio, ( paintInfo( s.color ) || { color: col.surface } ).color ] ), a: f.start, b: f.end };
    };
    function updateSky() {
      const W = kit.view.W, H = kit.view.H, D = camDistance(), Zs = 4 * D, k = ( D + Zs ) / D;
      const { stops, a, b } = skyStops();
      const G = skyNode.getLocalToGlobalMatrix();
      const syA = G.m10() * a.x + G.m11() * a.y + G.m12(), syB = G.m10() * b.x + G.m11() * b.y + G.m12();
      const c0 = stops[ 0 ][ 1 ], c1 = stops[ stops.length - 1 ][ 1 ];
      // rows (display y): above the gradient the first colour, below it the last (PhET's pad mode)
      const rows = [ [ -0.2 * H, c0 ], [ Math.min( syA, syB ), syA <= syB ? c0 : c1 ], [ Math.max( syA, syB ), syA <= syB ? c1 : c0 ], [ 1.2 * H, c1 ] ];
      const p = skyGeo.attributes.position.array, cl = skyGeo.attributes.color.array, hw = 0.6 * W * k + 10;
      rows.forEach( ( [ sy, c ], r ) => {
        const y = ( H / 2 - sy ) * k;
        for ( let j = 0; j < 2; j++ ) { const i = ( r * 2 + j ) * 3; p[ i ] = j ? hw : -hw; p[ i + 1 ] = y; p[ i + 2 ] = -Zs; cl[ i ] = c.r; cl[ i + 1 ] = c.g; cl[ i + 2 ] = c.b; }
      } );
      skyGeo.attributes.position.needsUpdate = true; skyGeo.attributes.color.needsUpdate = true;
    }

    // ---- field, platform, wall and floor: geometry on the ground of ground.mjs, in field-node coordinates ----------------------------
    const fieldRoot = new Group(); fieldRoot.matrixAutoUpdate = false; kit.add( fieldRoot );
    const corners = polysOf( fieldNode.children[ 0 ] )[ 0 ];
    // PhET's trapezoid: top edge (smaller y) and front edge; order the corners [tl, tr, br, bl]
    const ys = corners.map( q => q.y ), yTop = Math.min( ...ys ), yFront = Math.max( ...ys );
    const topPts = corners.filter( q => Math.abs( q.y - yTop ) < 0.5 ), frontPts = corners.filter( q => Math.abs( q.y - yFront ) < 0.5 );
    const tl = topPts.reduce( ( m, q ) => ( q.x < m.x ? q : m ) ), tr = topPts.reduce( ( m, q ) => ( q.x > m.x ? q : m ) );
    const bl = frontPts.reduce( ( m, q ) => ( q.x < m.x ? q : m ) ), br = frontPts.reduce( ( m, q ) => ( q.x > m.x ? q : m ) );
    const VP = vanishingPoint( [ tl, tr, br, bl ] );
    const frontY = yFront, xL = bl.x, xR = br.x;
    const tBack = depthOfFraction( ( frontY - yTop ) / ( frontY - VP.y ) );
    const uvOf = p => { const g = groundOfPoint( p, VP, frontY ); return { u: ( g.xFront - xL ) / ( xR - xL ), w: g.t / tBack }; };

    // turf texture: PhET's field colour and every marking path, mapped to (u = along the front edge, w = ground depth)
    const TW = 4096, TH = 512;
    const toTex = ( u, w ) => [ ( u + FIELD_MARGIN.u ) / ( 1 + 2 * FIELD_MARGIN.u ) * TW, ( 1 - ( w + FIELD_MARGIN.w ) / ( 1 + 2 * FIELD_MARGIN.w ) ) * TH ];
    const turfCache = new Map();
    const markingNodes = () => [ ...fieldNode.children.slice( 1 ), ...( dashNode ? [ dashNode ] : [] ) ];
    function turfTexture() {
      const base = paintInfo( fieldNode.children[ 0 ].fill );
      const key = base ? base.css : 'none';
      if ( turfCache.has( key ) ) { return turfCache.get( key ); }
      const cv = document.createElement( 'canvas' ); cv.width = TW; cv.height = TH;
      const g = cv.getContext( '2d' );
      const [ x0, y0 ] = toTex( 0, 1 ), [ x1, y1 ] = toTex( 1, 0 );
      g.fillStyle = base ? base.css : withAlpha( col.floor, 1 ); g.fillRect( x0, y0, x1 - x0, y1 - y0 );
      // mown bands every 5 m and fine grain (deterministic xorshift hash, the page random stream is never touched), kept faint so PhET's markings stay the markings
      g.save(); g.beginPath(); g.rect( x0, y0, x1 - x0, y1 - y0 ); g.clip();
      for ( let m = 0; m < 100; m += 5 ) { const [ a ] = toTex( m / 100, 0 ), [ b ] = toTex( ( m + 5 ) / 100, 0 ); g.fillStyle = ( m / 5 ) % 2 ? withAlpha( col.text, 0.035 ) : withAlpha( col.surface, 0.035 ); g.fillRect( a, y0, b - a, y1 - y0 ); }
      let h = 2166136261;
      const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ( ( h >>> 0 ) % 100000 ) / 100000; };
      for ( let i = 0; i < 26000; i++ ) { const x = x0 + rnd() * ( x1 - x0 ), y = y0 + rnd() * ( y1 - y0 ), dark = rnd() < 0.55; g.fillStyle = dark ? withAlpha( col.text, 0.07 ) : withAlpha( col.surface, 0.06 ); g.fillRect( x, y, 1 + rnd() * 2, 2 + rnd() * 5 ); }
      g.restore();
      for ( const n of markingNodes() ) {
        const pi = paintInfo( n.fill );
        if ( !pi || !n.visible ) { continue; }
        const rel = relOf( n, fieldNode );
        g.fillStyle = pi.css; g.beginPath();
        for ( const poly of polysOf( n ) ) {
          poly.forEach( ( q, i ) => { const { u, w } = uvOf( rel( q ) ); const [ x, y ] = toTex( u, w ); if ( i ) { g.lineTo( x, y ); } else { g.moveTo( x, y ); } } );
          g.closePath();
        }
        g.fill( 'nonzero' );
      }
      const tex = new CanvasTexture( cv );
      tex.colorSpace = SRGBColorSpace; tex.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
      tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
      turfCache.set( key, tex );
      return tex;
    }
    const turfMat = keep( new MeshStandardMaterial( { map: turfTexture(), roughness: 0.93, metalness: 0, envMapIntensity: 0.35, toneMapped: false, alphaTest: 0.5, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 } ) );
    let turfKey = '';
    const NU = 96, NW = 8;
    const turfGeo = keep( new BufferGeometry() );
    {
      const uv = new Float32Array( ( NU + 1 ) * ( NW + 1 ) * 2 ), idx = [];
      for ( let j = 0; j <= NW; j++ ) {
        for ( let i = 0; i <= NU; i++ ) {
          const u = -FIELD_MARGIN.u + ( 1 + 2 * FIELD_MARGIN.u ) * i / NU, w = -FIELD_MARGIN.w + ( 1 + 2 * FIELD_MARGIN.w ) * j / NW;
          const [ x, y ] = toTex( u, w ); uv.set( [ x / TW, 1 - y / TH ], ( j * ( NU + 1 ) + i ) * 2 );
          if ( i < NU && j < NW ) { const a = j * ( NU + 1 ) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push( a, c, b, b, c, d ); }
        }
      }
      turfGeo.setAttribute( 'position', new BufferAttribute( new Float32Array( ( NU + 1 ) * ( NW + 1 ) * 3 ), 3 ) );
      turfGeo.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
      turfGeo.setIndex( idx );
    }
    // the painted turf is PhET's own colour; its lit brightness (sun + sky + reflections, no tone mapping) is brought back to that colour
    turfMat.color.setScalar( 0.5 );
    const turf = new Mesh( turfGeo, turfMat ); turf.receiveShadow = true; turf.frustumCulled = false; turf.name = 'turf'; fieldRoot.add( turf );

    // platform top: a grid over (u, t >= 0) without the field cells, fading out into the sky behind the field. In front of the field the
    // platform drops as a wall in the z = 0 plane (where PhET shows sky under the field, with the distance numbers on it) to a lower floor;
    // the launcher stands in front of that wall, so nothing of the ground is ever between the camera and the launcher.
    const apronMat = keep( new MeshStandardMaterial( { color: col.floor, roughness: 0.95, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide } ) );
    const apron = new Mesh( keep( new BufferGeometry() ), apronMat ); apron.receiveShadow = true; apron.frustumCulled = false; apron.name = 'apron'; apron.renderOrder = -4; fieldRoot.add( apron );
    const wallMat = keep( new MeshStandardMaterial( { color: col.floor, roughness: 0.9, metalness: 0, side: DoubleSide } ) );
    const wall = new Mesh( keep( new BufferGeometry() ), wallMat ); wall.receiveShadow = true; wall.frustumCulled = false; wall.name = 'wall'; fieldRoot.add( wall );
    const floorMat = keep( new MeshStandardMaterial( { color: col.floor, roughness: 0.95, metalness: 0, side: DoubleSide } ) );
    const floor = new Mesh( keep( new BufferGeometry() ), floorMat ); floor.receiveShadow = true; floor.frustumCulled = false; floor.name = 'floor'; fieldRoot.add( floor );
    const lip = new Mesh( keep( new BufferGeometry() ), keep( new MeshStandardMaterial( { color: col.metal, roughness: 0.4, metalness: 0.8 } ) ) );
    lip.castShadow = false; lip.receiveShadow = true; lip.frustumCulled = false; lip.name = 'lip'; fieldRoot.add( lip );
    const grid = ( mesh, rows, cols, at ) => { // rows x cols vertices from at( i, j )
      const pos = [], idx = [];
      for ( let j = 0; j < rows; j++ ) { for ( let i = 0; i < cols; i++ ) { const q = at( i, j ); pos.push( q.x, q.y, q.z ); } }
      for ( let j = 0; j < rows - 1; j++ ) { for ( let i = 0; i < cols - 1; i++ ) { const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1; idx.push( a, c, b, b, c, d ); } }
      const geo = mesh.geometry;
      geo.setAttribute( 'position', new BufferAttribute( new Float32Array( pos ), 3 ) ); geo.setIndex( idx ); geo.computeVertexNormals(); geo.computeBoundingSphere();
    };

    function layGround( g, floorY ) {
      // turf
      const P = turfGeo.attributes.position.array;
      for ( let j = 0; j <= NW; j++ ) {
        for ( let i = 0; i <= NU; i++ ) {
          const u = -FIELD_MARGIN.u + ( 1 + 2 * FIELD_MARGIN.u ) * i / NU, w = -FIELD_MARGIN.w + ( 1 + 2 * FIELD_MARGIN.w ) * j / NW;
          const q = groundPoint( xL + u * ( xR - xL ), w * tBack, g ); P.set( [ q.x, q.y, q.z ], ( j * ( NU + 1 ) + i ) * 3 );
        }
      }
      turfGeo.attributes.position.needsUpdate = true; turfGeo.computeVertexNormals(); turfGeo.computeBoundingSphere();
      // platform top: the field edges are grid lines, so every cell is wholly turf or apron
      const us = new Set( [ APRON.uMin, APRON.uMax, 0, 1 ] );
      for ( let u = APRON.uMin; u < APRON.uMax; u += 0.05 ) { us.add( Math.round( u * 1000 ) / 1000 ); }
      const ts = new Set( [ 0, tBack, APRON.tFar ] );
      for ( let t = 0; t < APRON.tFar; t += 0.025 ) { ts.add( Math.round( t * 10000 ) / 10000 ); }
      const U = [ ...us ].sort( ( a, b ) => a - b ), Tt = [ ...ts ].sort( ( a, b ) => a - b );
      const pos = [], colr = [], idx = [];
      const fade = t => ( t <= APRON.fadeFrom ? 1 : t >= APRON.fadeTo ? 0 : 1 - ( ( t - APRON.fadeFrom ) / ( APRON.fadeTo - APRON.fadeFrom ) ) ** 0.8 );
      const sideFade = u => Math.min( 1, Math.max( 0, ( u - APRON.uMin ) / 0.5 ), Math.max( 0, ( APRON.uMax - u ) / 0.5 ) );
      for ( const t of Tt ) { for ( const u of U ) { const q = groundPoint( xL + u * ( xR - xL ), t, g ); pos.push( q.x, q.y, q.z ); colr.push( 1, 1, 1, fade( t ) * sideFade( u ) ); } }
      const nu = U.length;
      for ( let j = 0; j < Tt.length - 1; j++ ) {
        for ( let i = 0; i < nu - 1; i++ ) {
          const um = ( U[ i ] + U[ i + 1 ] ) / 2, tm = ( Tt[ j ] + Tt[ j + 1 ] ) / 2;
          if ( um > 0 && um < 1 && tm > 0 && tm < tBack ) { continue; } // the turf
          const a = j * nu + i, b = a + 1, c = a + nu, d = c + 1; idx.push( a, c, b, b, c, d );
        }
      }
      const ag = apron.geometry;
      ag.setAttribute( 'position', new BufferAttribute( new Float32Array( pos ), 3 ) );
      ag.setAttribute( 'color', new BufferAttribute( new Float32Array( colr ), 4 ) );
      ag.setIndex( idx ); ag.computeVertexNormals(); ag.computeBoundingSphere();
      // front wall (z = 0) from the platform edge down to the floor, and the floor toward the camera
      const x0 = xL + APRON.uMin * ( xR - xL ), x1 = xL + APRON.uMax * ( xR - xL ), cols = 25;
      grid( wall, 2, cols, ( i, j ) => ( { x: x0 + ( x1 - x0 ) * i / ( cols - 1 ), y: j ? floorY : frontY, z: 0 } ) );
      const fr = 10;
      grid( floor, fr, cols, ( i, j ) => { const t = APRON.tNear * j / ( fr - 1 ), x = x0 + ( x1 - x0 ) * i / ( cols - 1 ); return { x: x + t * ( g.vp.x - g.cam.x ), y: floorY + t * ( g.vp.y - g.cam.y ), z: -t * g.ds }; } );
      // a steel lip along the platform edge (the turf and the wall meet there), lying in the wall plane just under the field's border
      grid( lip, 2, cols, ( i, j ) => ( { x: x0 + ( x1 - x0 ) * i / ( cols - 1 ), y: frontY + ( j ? 2.4 : 0.6 ), z: 0.3 } ) );
    }

    // ---- launcher, rebuilt from PhET's launcher node whenever its look changes ---------------------------------------------
    const launcherRoot = new Group(); launcherRoot.matrixAutoUpdate = false; launcherRoot.name = 'launcher'; kit.add( launcherRoot );
    const lStage = new Group(); lStage.matrixAutoUpdate = false; lStage.matrix.copy( FLIP ); launcherRoot.add( lStage );
    const barrelRoot = new Group(); barrelRoot.matrixAutoUpdate = false; barrelRoot.name = 'barrel'; kit.add( barrelRoot );
    const bStage = new Group(); bStage.matrixAutoUpdate = false; bStage.matrix.copy( FLIP ); barrelRoot.add( bStage );
    const baseOpacity = new WeakMap(); // PhET's own opacities, seen before the kit hides the launcher art
    ( function remember( n ) { baseOpacity.set( n, n.opacity ); n.children.forEach( remember ); } )( launcherNode );
    const opacityOf = n => { const o = baseOpacity.has( n ) ? baseOpacity.get( n ) : n.opacity; return o === 0 && !baseOpacity.has( n ) ? 1 : o; };
    let built = [];
    let zBackLocal = -30, zFrontLocal = 30; // launcher-local depth range of the 3D launcher (for the camera homothety)
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const paintMat = ( pi, kind ) => {
      const alpha = pi ? pi.alpha : 1, c = pi ? pi.color : col.metal;
      if ( kind === 'translucent' || alpha < 0.95 ) {
        return new MeshPhysicalMaterial( { color: c, roughness: 0.08, metalness: 0, transparent: true, opacity: Math.max( 0.16, alpha ), clearcoat: 1, envMapIntensity: 1.3, depthWrite: false, side: DoubleSide } );
      }
      return kind === 'barrel' ? new MeshPhysicalMaterial( { color: c, roughness: 0.4, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.25, envMapIntensity: 0.9 } )
        : new MeshStandardMaterial( { color: c, roughness: 0.45, metalness: 0.3, envMapIntensity: 0.9 } );
    };
    const signature = () => {
      const parts = [];
      ( function walk( n ) { if ( !n.visible ) { return; } const f = paintInfo( n.fill ); parts.push( ( f ? f.css : '' ) + ( n._image ? `i${n._image.width}x${n._image.height}${( n._image.src || '' ).length}` : '' ) + ( n.children.length ) ); n.children.forEach( walk ); } )( launcherNode );
      return parts.join( '|' );
    };

    function buildLauncher() {
      for ( const o of built ) { if ( o.dispose ) { o.dispose(); } }
      built = [];
      lStage.clear(); bStage.clear();
      const mk = o => { built.push( o ); return o; };
      const add = ( geo, mat, parent, z = 0 ) => { const m = shadowed( new Mesh( mk( geo ), mk( mat ) ) ); m.position.z = z; parent.add( m ); return m; };

      // ---- barrel parts (barrel-local, y up in the stage) ----
      const bodies = [], decals = [], badges = [];
      ( function walk( n, inBadge ) {
        if ( !n.visible ) { return; }
        const hasText = n.children.some( c => 'stringProperty' in c || '_string' in c );
        if ( n._image ) { decals.push( n ); }
        else if ( n.shape && n.fill ) {
          const pi = paintInfo( n.fill );
          if ( pi && pi.alpha > 0 ) { ( inBadge ? badges : bodies ).push( { n, pi } ); }
        }
        n.children.forEach( c => walk( c, inBadge || hasText ) );
      } )( barrelNode, false );
      const prof = []; // { minX, maxX, r(x) } per body
      let reach = 0, R = 0, muzzle = { x: -Infinity, r: 0 };
      for ( const b of bodies ) {
        const rel = relOf( b.n, barrelNode );
        const poly = polysOf( b.n ).flat().map( rel );
        if ( poly.length < 3 ) { continue; }
        const minX = Math.min( ...poly.map( q => q.x ) ), maxX = Math.max( ...poly.map( q => q.x ) );
        const minY = Math.min( ...poly.map( q => q.y ) ), maxY = Math.max( ...poly.map( q => q.y ) );
        if ( Math.abs( minY + maxY ) > Math.max( 2, 0.15 * ( maxY - minY ) ) ) { continue; } // not centred on the bore axis: not a turned part
        const edges = poly.map( ( q, i ) => [ q, poly[ ( i + 1 ) % poly.length ] ] );
        const rAt = x => { let r = 0; for ( const [ a, c ] of edges ) { if ( ( a.x - x ) * ( c.x - x ) <= 0 && a.x !== c.x ) { const y = a.y + ( c.y - a.y ) * ( x - a.x ) / ( c.x - a.x ); r = Math.max( r, Math.abs( y ) ); } } return r; };
        const N = 24, pts = [ new Vector2( 0, minX ) ];
        for ( let i = 0; i <= N; i++ ) { const x = minX + ( maxX - minX ) * ( 0.002 + 0.996 * i / N ); pts.push( new Vector2( rAt( x ), x ) ); }
        pts.push( new Vector2( 0, maxX ) );
        const geo = new LatheGeometry( pts, 32 ); geo.rotateZ( -Math.PI / 2 );
        add( geo, paintMat( b.pi, 'barrel' ), bStage );
        prof.push( { minX, maxX, rAt, area: ( maxX - minX ) * ( maxY - minY ) } );
        R = Math.max( R, ( maxY - minY ) / 2 );
        for ( const q of poly ) { reach = Math.max( reach, Math.hypot( q.x, q.y ) ); }
        if ( maxX > muzzle.x ) { muzzle = { x: maxX, r: rAt( maxX - 0.01 ) }; }
      }
      // bore: a dark mouth at the muzzle, where PhET's projectiles leave
      if ( prof.length && muzzle.r > 0 ) {
        const bore = new CylinderGeometry( muzzle.r * 0.5, muzzle.r * 0.5, 0.8, 32 ); bore.rotateZ( -Math.PI / 2 );
        const m = add( bore, new MeshStandardMaterial( { color: col.rubber, roughness: 0.6, metalness: 0.4 } ), bStage ); m.position.x = muzzle.x + 0.25;
      }
      // decal: PhET's pattern / mechanism pictures and the number badge, painted over the front half of the main body
      const main = prof.slice().sort( ( a, b ) => b.area - a.area )[ 0 ];
      if ( main && ( decals.length || badges.length ) ) {
        const lb = barrelNode.localBounds, pad = 2, K = 8;
        const bx0 = lb.minX - pad, by0 = lb.minY - pad, bw = lb.width + 2 * pad, bh = lb.height + 2 * pad;
        const cv = document.createElement( 'canvas' ); cv.width = Math.ceil( bw * K ); cv.height = Math.ceil( bh * K );
        const g = cv.getContext( '2d' );
        for ( const n of decals ) {
          const [ a, b, c, d, e, f ] = relOf( n, barrelNode ).m, lbn = n.localBounds;
          g.setTransform( K * a, K * d, K * b, K * e, K * ( c - bx0 ), K * ( f - by0 ) );
          try { g.drawImage( n._image, 0, 0, lbn.width, lbn.height ); } catch { /* an image not decoded yet: drawn at the next rebuild */ }
        }
        for ( const { n, pi } of badges ) {
          const rel = relOf( n, barrelNode ), lbn = n.localBounds, c0 = rel( { x: lbn.centerX, y: lbn.centerY } );
          const r = Math.hypot( rel.m[ 0 ], rel.m[ 3 ] ) * Math.min( lbn.width, lbn.height ) / 2;
          g.setTransform( K, 0, 0, K, -K * bx0, -K * by0 );
          g.beginPath(); g.arc( c0.x, c0.y, r, 0, Math.PI * 2 ); g.fillStyle = pi.css; g.fill();
          const st = paintInfo( n.stroke ); if ( st ) { g.lineWidth = n.lineWidth || 1; g.strokeStyle = st.css; g.stroke(); }
        }
        const tex = mk( new CanvasTexture( cv ) ); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
        const pts = [ new Vector2( 0, main.minX ) ];
        for ( let i = 0; i <= 28; i++ ) { const x = main.minX + ( main.maxX - main.minX ) * ( 0.002 + 0.996 * i / 28 ); pts.push( new Vector2( main.rAt( x ) + 0.25, x ) ); }
        pts.push( new Vector2( 0, main.maxX ) );
        const shell = new LatheGeometry( pts, 18, -Math.PI / 2, Math.PI ); shell.rotateZ( -Math.PI / 2 );
        const p = shell.attributes.position, uv = shell.attributes.uv;
        for ( let i = 0; i < p.count; i++ ) { const x = p.getX( i ), yDown = -p.getY( i ); uv.setXY( i, ( x - bx0 ) / bw, 1 - ( yDown - by0 ) / bh ); }
        uv.needsUpdate = true;
        const dm = new MeshPhysicalMaterial( { map: tex, transparent: true, depthWrite: false, roughness: 0.4, metalness: 0.1, clearcoat: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 } );
        const s = add( shell, dm, bStage ); s.castShadow = false; s.renderOrder = 2;
      }

      // ---- frame (launcher-local, y up in the stage): every other PhET path of the launcher, given depth by paint order ----
      const back = [], front = [], gears = [];
      let post = null, phase = 'back';
      ( function walk( n ) {
        if ( !n.visible ) { return; }
        if ( n === barrelNode ) { phase = 'front'; return; }
        if ( n._image ) { if ( n !== launcherNode ) { gears.push( n ); } }
        else if ( n.shape && n.fill && n !== launcherNode ) {
          const pi = paintInfo( n.fill );
          if ( pi && pi.alpha > 0 ) {
            const rel = relOf( n, launcherNode ), polys = polysOf( n ).map( p => p.map( rel ) );
            const all = polys.flat(), minX = Math.min( ...all.map( q => q.x ) ), maxX = Math.max( ...all.map( q => q.x ) ), minY = Math.min( ...all.map( q => q.y ) ), maxY = Math.max( ...all.map( q => q.y ) );
            const op = opacityOf( n ) * ( n.parents[ 0 ] && n.parents[ 0 ] !== launcherNode ? opacityOf( n.parents[ 0 ] ) : 1 );
            const item = { n, pi: { ...pi, alpha: pi.alpha * op }, polys, minX, maxX, minY, maxY, minR: Math.min( ...all.map( q => Math.hypot( q.x, q.y ) ) ) };
            if ( !post && maxY - minY > 3 * ( maxX - minX ) && maxY > 150 ) { post = item; }
            else { ( phase === 'back' ? back : front ).push( item ); }
          }
        }
        n.children.forEach( walk );
      } )( launcherNode );
      const zIn = R + LAYER.clear, step = LAYER.th + LAYER.gap;
      const thin = it => !( it.minR > reach + 2 && it.pi.alpha > 0.95 ); // a band outside the barrel's swing may run through the whole depth
      const backThin = back.filter( thin ), frontThin = front.filter( thin );
      zBackLocal = -( zIn + Math.max( 1, backThin.length ) * step ); zFrontLocal = zIn + Math.max( 1, frontThin.length ) * step;
      const shapeOf = poly => { const s = new Shape(); poly.forEach( ( q, i ) => ( i ? s.lineTo( q.x, -q.y ) : s.moveTo( q.x, -q.y ) ) ); s.closePath(); return s; };
      const extrude = ( it, z0, z1 ) => {
        for ( const poly of it.polys ) {
          const bev = Math.min( 0.8, ( z1 - z0 ) / 4 );
          const geo = new ExtrudeGeometry( shapeOf( poly ), { depth: Math.max( 0.2, z1 - z0 - 2 * bev ), bevelEnabled: true, bevelThickness: bev, bevelSize: Math.min( 0.6, bev ), bevelSegments: 1, curveSegments: 2 } );
          const m = add( geo, paintMat( it.pi ), lStage, z0 + bev );
          if ( it.pi.alpha < 0.95 ) { m.castShadow = false; m.renderOrder = 3; }
        }
      };
      backThin.forEach( ( it, i ) => { const zTop = -zIn - ( backThin.length - 1 - i ) * step; extrude( it, zTop - LAYER.th, zTop ); } );
      frontThin.forEach( ( it, j ) => { const z0 = zIn + j * step; extrude( it, z0, z0 + LAYER.th ); } );
      for ( const it of [ ...back, ...front ].filter( it => !thin( it ) ) ) { extrude( it, zBackLocal, zFrontLocal ); }
      if ( post ) { // a square steel column under the frame, running down to the floor
        const w = post.maxX - post.minX;
        // the column stands in the barrel's depth lane: its top stays out of the barrel's swing (circle of radius `reach` about the pivot)
        const minAbsX = post.minX <= 0 && post.maxX >= 0 ? 0 : Math.min( Math.abs( post.minX ), Math.abs( post.maxX ) );
        const safeTop = Math.sqrt( Math.max( 0, ( reach + 1.5 ) ** 2 - minAbsX ** 2 ) );
        const top = Math.max( post.minY, safeTop );
        const polys = [ [ { x: post.minX, y: top }, { x: post.maxX, y: top }, { x: post.maxX, y: post.maxY + POST_EXTEND }, { x: post.minX, y: post.maxY + POST_EXTEND } ] ];
        extrude( { ...post, polys }, -w / 2, w / 2 );
        // brackets from the column to the frame plates in front of and behind it, only where a plate is there to hold
        const inPoly = ( poly, x, y ) => { let c = false; for ( let i = 0, j = poly.length - 1; i < poly.length; j = i++ ) { const a = poly[ i ], b = poly[ j ]; if ( ( a.y > y ) !== ( b.y > y ) && x < ( b.x - a.x ) * ( y - a.y ) / ( b.y - a.y ) + a.x ) { c = !c; } } return c; };
        const bx = ( post.minX + post.maxX ) / 2, by = top + 4;
        const covered = list => list.some( it => it.pi.alpha > 0.95 && it.polys.some( p => inPoly( p, bx, by ) ) );
        for ( const [ z0, z1, list ] of [ [ w / 2 - 0.5, zIn + 0.5, frontThin ], [ -zIn - 0.5, -w / 2 + 0.5, backThin ] ] ) {
          if ( z1 <= z0 || !covered( list ) ) { continue; }
          const m = add( new BoxGeometry( w * 0.7, 8, z1 - z0 ), paintMat( post.pi ), lStage, ( z0 + z1 ) / 2 ); m.position.x = bx; m.position.y = -by;
        }
      }
      // trunnion pin from the barrel's skin at the pivot back to the spokes behind it (the barrel turns about the launcher origin)
      if ( backThin.length && main ) {
        const r0 = main.rAt( 0 ) || R, z0 = -( r0 + 0.6 ), z1 = -( zIn + LAYER.th * 0.5 );
        if ( z1 < z0 ) {
          const pin = new CylinderGeometry( 4, 4, z0 - z1, 20 ); pin.rotateX( Math.PI / 2 );
          add( pin, new MeshStandardMaterial( { color: col.metal, metalness: 0.9, roughness: 0.3 } ), lStage, ( z0 + z1 ) / 2 );
        }
      }
      // gears (PhET pictures outside the barrel): real toothed wheels in front of the frame
      for ( const n of gears ) {
        const rel = relOf( n, launcherNode ), lbn = n.localBounds, c0 = rel( { x: lbn.centerX, y: lbn.centerY } );
        const r = Math.hypot( rel.m[ 0 ], rel.m[ 3 ] ) * Math.min( lbn.width, lbn.height ) / 2 * 0.92;
        const s = new Shape(), teeth = 10;
        for ( let i = 0; i < teeth * 4; i++ ) { const a = i / ( teeth * 4 ) * Math.PI * 2, rr = i % 4 < 2 ? r : r * 0.76; if ( i ) { s.lineTo( c0.x + rr * Math.cos( a ), -c0.y + rr * Math.sin( a ) ); } else { s.moveTo( c0.x + rr * Math.cos( a ), -c0.y + rr * Math.sin( a ) ); } }
        s.closePath();
        const geo = new ExtrudeGeometry( s, { depth: 3, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 2 } );
        add( geo, new MeshPhysicalMaterial( { color: col.metal, metalness: 0.9, roughness: 0.32, envMapIntensity: 1.1 } ), lStage, zFrontLocal + 0.6 );
        const hub = new CylinderGeometry( r * 0.32, r * 0.32, 5.5, 20 ); hub.rotateX( Math.PI / 2 );
        const h = add( hub, new MeshPhysicalMaterial( { color: col.rubber, metalness: 0.6, roughness: 0.35 } ), lStage, zFrontLocal + 2.6 ); h.position.x = c0.x; h.position.y = -c0.y;
      }
      if ( gears.length ) { zFrontLocal += 6; }
    }

    // ---- registration (V13 rows: field, launcher, barrel) ------------------------------------------------------------------
    const center = n => { const b = n.localBounds; return [ b.centerX, b.centerY, 0 ]; };
    const fieldAnchor = center( fieldNode ), launcherAnchor = center( launcherNode ), barrelAnchor = center( barrelNode );
    let elevation = NaN;
    kit.register( 'field', fieldRoot, { anchor: fieldAnchor } );
    kit.register( 'launcher', launcherRoot, { anchor: launcherAnchor } );
    kit.register( 'barrel', barrelRoot, { anchor: barrelAnchor, value: () => elevation } );

    // ---- per frame -----------------------------------------------------------------------------------------------------
    const Mf = new Matrix4(), Mh = new Matrix4(), Mtmp = new Matrix4();
    let groundKey = '', lookKey = '', frame = 0;
    buildLauncher(); lookKey = signature();
    const apply = () => {
      const D = camDistance();
      const Gf = fieldNode.getLocalToGlobalMatrix(), s = Math.hypot( Gf.m00(), Gf.m10() ) || 1;
      // camera homothety for the launcher: its back face moves just in front of the wall and of the turf's front margin (which carries
      // the outer half of PhET's front border and so reaches a little past z = 0)
      const Gl = launcherNode.getLocalToGlobalMatrix(), sl = Math.hypot( Gl.m00(), Gl.m10() ) || 1;
      const gap = FIELD_MARGIN.w * tBack * D + 1.5;
      const kH = ( D - gap ) / ( D - zBackLocal * sl );
      Mh.set( kH, 0, 0, 0, 0, kH, 0, 0, 0, 0, kH, D * ( 1 - kH ), 0, 0, 0, 1 );
      // ground (rebuilt only when the view or the layout moves)
      const key = [ kit.view.W, kit.view.H, Gf.m00(), Gf.m02(), Gf.m12() ].map( v => v.toFixed( 3 ) ).join( ',' );
      if ( key !== groundKey ) {
        groundKey = key;
        const inv = Gf.inverted(), cx = kit.view.W / 2, cy = kit.view.H / 2;
        const cam = { x: inv.m00() * cx + inv.m01() * cy + inv.m02(), y: inv.m10() * cx + inv.m11() * cy + inv.m12() };
        // the floor in front lies below the 2D layout (PhET's screen ends with the launch controls under the field)
        layGround( { vp: VP, frontY, cam, ds: D / s }, frontY + FLOOR_BELOW_FRONT );
      }
      followM( fieldNode, fieldRoot.matrix ); fieldRoot.matrixWorldNeedsUpdate = true;
      launcherRoot.matrix.multiplyMatrices( Mh, followM( launcherNode, Mtmp ) ); launcherRoot.matrixWorldNeedsUpdate = true;
      barrelRoot.matrix.multiplyMatrices( Mh, followM( barrelNode, Mf ) ); barrelRoot.matrixWorldNeedsUpdate = true;
      const e = barrelRoot.matrix.elements;
      elevation = barrelElevationDeg( e[ 0 ], e[ 1 ] );
      const lc = center( launcherNode ), bc = center( barrelNode );
      launcherAnchor[ 0 ] = lc[ 0 ]; launcherAnchor[ 1 ] = lc[ 1 ]; barrelAnchor[ 0 ] = bc[ 0 ]; barrelAnchor[ 1 ] = bc[ 1 ];
      updateSky();
    };
    apply();

    return {
      update() {
        frame++;
        if ( frame % 12 === 0 ) {
          const sig = signature();
          if ( sig !== lookKey ) { lookKey = sig; buildLauncher(); groundKey = ''; }
          const tex = turfTexture();
          if ( turfMat.map !== tex ) { turfMat.map = tex; turfMat.needsUpdate = true; }
        }
        apply();
      },
      dispose() {
        for ( const o of built ) { if ( o.dispose ) { o.dispose(); } }
        for ( const o of own ) { if ( o.dispose ) { o.dispose(); } }
        for ( const t of turfCache.values() ) { t.dispose(); }
        for ( const [ l, v, pos, radius, samples, bias ] of rig ) {
          l.intensity = v;
          if ( pos ) { l.position.copy( pos ); l.shadow.radius = radius; l.shadow.blurSamples = samples; l.shadow.bias = bias; }
        }
        if ( renderer ) { renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.needsUpdate = true; }
        if ( scene3 ) { scene3.environment = null; }
        if ( envTarget ) { envTarget.dispose(); }
      }
    };
  }
};
