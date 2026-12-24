// my-solar-system as bodies in space seen from above the orbital plane. World units are CSS px of the PhET display; every body
// follows its 2D BodyNode (kit.follow: the model position through PhET's own transform) and the scene never writes the model.
// What carries physics: body position (the BodyNode), body radius (derive.bodyRadius of the model mass times the transform scale,
// the radius PhET draws; a display size, labelled 「개념도」 through derive.sizeExaggeration), body colour (the model's colorProperty),
// orbit paths (the model's pathPoints through derive.modelToView, PhET's fade derive.pathFade). Velocity and gravity vectors, the
// velocity handles, the centre-of-mass cross, the grid, the measuring tape, the values panel and the speed labels stay PhET's 2D
// readouts (hidden while the camera turns). PhET's BodyNode grabs a circle of the body radius + 10 px (its mouse/touch area, an
// intentional grab margin); nothing is drawn for it: truth.json declares it as objects[].grabMargin "phet-dilation" for V15.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshBasicMaterial, SphereGeometry, BufferGeometry, BufferAttribute,
  Points, PointsMaterial, CanvasTexture, SRGBColorSpace, NoColorSpace, DoubleSide
} from 'three';
import { modelToView, bodyRadius, pathFade } from './derive.mjs';

const PATH_WIDTH = 3;        // PathsCanvasNode STROKE_WIDTH (view px); the fading tail is drawn 0.7 as wide
const MAX_PATH_VERTS = 6000; // path points drawn per body (PhET keeps at most 5800, MAX_PATH_POINTS)
const STAR_SKY_R = 3500;     // star sphere radius (world px), inside the orthographic depth range and the orbit camera's far plane

/** Deterministic PRNG (the kit forbids Math.random). @param {number} seed */
function mulberry32( seed ) {
  let a = seed >>> 0;
  return () => { a = ( a + 0x6D2B79F5 ) >>> 0; let t = a; t = Math.imul( t ^ ( t >>> 15 ), t | 1 ); t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 ); return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; };
}

/** Seeded 3D value noise with fractal octaves, 0..1. @param {number} seed */
function makeNoise( seed ) {
  const rnd = mulberry32( seed ), perm = new Uint8Array( 512 ), val = new Float32Array( 256 );
  for ( let i = 0; i < 256; i++ ) { perm[ i ] = i; val[ i ] = rnd(); }
  for ( let i = 255; i > 0; i-- ) { const j = Math.floor( rnd() * ( i + 1 ) ); const t = perm[ i ]; perm[ i ] = perm[ j ]; perm[ j ] = t; }
  for ( let i = 0; i < 256; i++ ) { perm[ 256 + i ] = perm[ i ]; }
  const h = ( x, y, z ) => val[ perm[ ( perm[ ( perm[ x & 255 ] + y ) & 255 ] + z ) & 255 ] ];
  const s = t => t * t * ( 3 - 2 * t );
  const base = ( x, y, z ) => {
    const xi = Math.floor( x ), yi = Math.floor( y ), zi = Math.floor( z ), xf = s( x - xi ), yf = s( y - yi ), zf = s( z - zi );
    const l = ( a, b, t ) => a + ( b - a ) * t;
    return l( l( l( h( xi, yi, zi ), h( xi + 1, yi, zi ), xf ), l( h( xi, yi + 1, zi ), h( xi + 1, yi + 1, zi ), xf ), yf ),
      l( l( h( xi, yi, zi + 1 ), h( xi + 1, yi, zi + 1 ), xf ), l( h( xi, yi + 1, zi + 1 ), h( xi + 1, yi + 1, zi + 1 ), xf ), yf ), zf );
  };
  return ( x, y, z, oct = 4 ) => { let sum = 0, amp = 0.5, f = 1, norm = 0; for ( let o = 0; o < oct; o++ ) { sum += amp * base( x * f, y * f, z * f ); norm += amp; amp *= 0.5; f *= 2.03; } return sum / norm; };
}

export default {
  create( kit ) {
    const T = kit.tokens, C = s => new Color( s );
    const col = { starWhite: C( T.textOnDark ), starWarm: C( T.physics.light ), starBlue: C( T.physics.electron ) };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const detail = kit.quality.detail;
    const viewNode = kit.node( 'view' );
    const bodyCount = Object.keys( kit.entry.nodes ).filter( k => /^body\d+$/.test( k ) ).length;

    // ---- light: one key light from the upper left, as PhET shades its spheres (highlight at -0.4 r, -0.4 r); no room reflections
    const L0 = kit.lights;
    const saved = [ [ L0.ambient, L0.ambient.intensity ], [ L0.key, L0.key.intensity, L0.key.position.clone() ], [ L0.fill, L0.fill.intensity ] ];
    const keyShadow = L0.key.castShadow;
    L0.key.castShadow = false;
    L0.ambient.intensity *= 0.28; L0.fill.intensity *= 0.18; L0.key.intensity *= 1.05;
    L0.key.position.set( -0.45, 0.45, 1 ).multiplyScalar( 2000 );

    // ---- star field: points on a sphere, always behind everything (decoration, not data) --------------------------------------
    const sky = new Group(); sky.userData.noPick = true; kit.add( sky );
    {
      const rnd = mulberry32( 20261108 );
      const layers = [ { n: Math.round( 7000 * ( 0.4 + 0.6 * detail ) ), size: 1.2, a: 0.6 }, { n: Math.round( 1200 * ( 0.5 + 0.5 * detail ) ), size: 1.9, a: 0.85 }, { n: 120, size: 2.6, a: 0.95 } ];
      for ( const ly of layers ) {
        const pos = new Float32Array( ly.n * 3 ), cl = new Float32Array( ly.n * 3 ), tint = new Color();
        for ( let i = 0; i < ly.n; i++ ) {
          let z = rnd() * 2 - 1;
          const phi = rnd() * Math.PI * 2;
          if ( ly.size < 1.5 && rnd() < 0.3 ) { z = ( rnd() - 0.5 ) * 0.2 + ( rnd() - 0.5 ) * 0.1; } // a faint band (a galaxy seen edge-on)
          const r = Math.sqrt( 1 - z * z ), x = r * Math.cos( phi ), y = r * Math.sin( phi );
          const ty = y * Math.cos( 1.1 ) - z * Math.sin( 1.1 ), tz = y * Math.sin( 1.1 ) + z * Math.cos( 1.1 );
          pos.set( [ x * STAR_SKY_R, ty * STAR_SKY_R, tz * STAR_SKY_R ], i * 3 );
          const k = rnd();
          tint.copy( k < 0.1 ? col.starWarm : k < 0.2 ? col.starBlue : col.starWhite ).lerp( col.starWhite, 0.6 ).multiplyScalar( ly.a * ( 0.3 + 0.7 * rnd() ) );
          cl.set( [ tint.r, tint.g, tint.b ], i * 3 );
        }
        const g = own( new BufferGeometry() );
        g.setAttribute( 'position', new BufferAttribute( pos, 3 ) ); g.setAttribute( 'color', new BufferAttribute( cl, 3 ) );
        const pts = new Points( g, own( new PointsMaterial( { size: ly.size, sizeAttenuation: false, vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
        pts.renderOrder = -10; pts.frustumCulled = false; pts.userData.noPick = true; sky.add( pts );
      }
    }

    // ---- body surfaces: seeded grey noise (mottled clouds and darker patches), multiplied by the body colour from the model ----
    const SEG = Math.round( 28 + 36 * detail );
    const unitSphere = own( new SphereGeometry( 1, SEG, Math.round( SEG * 0.66 ) ) );
    unitSphere.rotateX( Math.PI / 2 ); // poles on the view axis: the camera looks down on the orbital plane
    const surface = seed => {
      const noise = makeNoise( seed ), W = 256, H = 128;
      const c = document.createElement( 'canvas' ); c.width = W; c.height = H;
      const g = c.getContext( '2d' ), img = g.createImageData( W, H );
      for ( let j = 0; j < H; j++ ) {
        const lat = ( 0.5 - ( j + 0.5 ) / H ) * Math.PI, cl = Math.cos( lat ), sl = Math.sin( lat );
        for ( let i = 0; i < W; i++ ) {
          const lon = ( ( i + 0.5 ) / W ) * Math.PI * 2, x = cl * Math.cos( lon ), y = cl * Math.sin( lon ), z = sl;
          const big = noise( x * 1.7 + seed, y * 1.7, z * 1.7, 5 ), fine = noise( x * 7, y * 7, z * 7 + seed, 3 );
          const band = 0.5 + 0.5 * Math.sin( lat * 7 + 5 * ( big - 0.5 ) );
          const v = Math.min( 1, Math.max( 0, 0.74 + 0.22 * ( big - 0.5 ) * 2 + 0.07 * band + 0.06 * ( fine - 0.5 ) ) );
          const o = ( j * W + i ) * 4; img.data[ o ] = img.data[ o + 1 ] = img.data[ o + 2 ] = Math.round( v * 255 ); img.data[ o + 3 ] = 255;
        }
      }
      g.putImageData( img, 0, 0 );
      const t = own( new CanvasTexture( c ) ); t.colorSpace = NoColorSpace; t.anisotropy = 4;
      return t;
    };

    // ---- bodies: one per BodyNode (PhET makes all of them up front and shows the active ones) ----------------------------------
    // holder follows the BodyNode (origin = model position, node units = view px); lift raises a body toward the viewer only while
    // it lies on an earlier body (a paused drag may put one on another; the model calls it a collision on its next step only)
    const bodies = [];
    for ( let i = 0; i < bodyCount; i++ ) {
      const holder = new Group(); holder.name = `body${i}`; kit.follow( holder, `body${i}` );
      const flip = new Group(); flip.scale.y = -1; holder.add( flip ); // y up inside (the node's local y points down)
      const lift = new Group(); flip.add( lift );
      const mat = own( new MeshStandardMaterial( { map: surface( 11 + 17 * i ), roughness: 0.82, metalness: 0 } ) );
      const sphere = new Mesh( unitSphere, mat ); sphere.name = `sphere${i}`; lift.add( sphere );
      const b = { i, holder, lift, sphere, mat, r: 1, x: 0, y: 0, ribbon: null, pathKey: '', diameter: 0, active: false };
      bodies.push( b );
      kit.register( `body${i}`, holder, { anchor: [ 0, 0, 0 ], draggable: true, node: `body${i}`, value: () => b.viewX } );
      kit.register( `body${i}Sphere`, holder, { anchor: [ 0, 0, 0 ], value: () => b.diameter } ); // shown flag (V13) and drawn diameter (V14)
    }

    // ---- paths: ribbons in the screen view's own coordinates (PathsCanvasNode draws there; y down, z toward the viewer) ---------
    const viewRoot = new Group(); viewRoot.name = 'viewFrame'; kit.follow( viewRoot, 'view' );
    const pathsGroup = new Group(); pathsGroup.name = 'paths'; viewRoot.add( pathsGroup );
    const quadIndex = ( () => { const idx = new Uint16Array( ( MAX_PATH_VERTS - 1 ) * 6 ); for ( let k = 0; k < MAX_PATH_VERTS - 1; k++ ) { idx.set( [ 2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 1, 2 * k + 3, 2 * k + 2 ], k * 6 ); } return idx; } )();
    for ( const b of bodies ) {
      const g = own( new BufferGeometry() );
      g.setAttribute( 'position', new BufferAttribute( new Float32Array( MAX_PATH_VERTS * 2 * 3 ), 3 ) );
      g.setAttribute( 'color', new BufferAttribute( new Float32Array( MAX_PATH_VERTS * 2 * 4 ), 4 ) );
      g.setIndex( new BufferAttribute( quadIndex, 1 ) );
      g.setDrawRange( 0, 0 );
      const m = new Mesh( g, own( new MeshBasicMaterial( { vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false } ) ) );
      m.position.z = -0.3 * b.i; m.renderOrder = 1 + b.i; m.frustumCulled = false; m.userData.noPick = true;
      b.ribbon = m; pathsGroup.add( m );
    }
    let pathLength = 0;
    kit.register( 'paths', pathsGroup, { anchor: [ 0, 0, 0 ], value: () => pathLength } );

    /** Rebuilds a body's ribbon from the model path (newest point last), PhET's 3 px stroke and 0.7 of it in the fade. */
    const buildRibbon = ( b, pts, e ) => {
      const g = b.ribbon.geometry, P = g.attributes.position.array, Cc = g.attributes.color.array;
      const n = pts ? pts.length : 0, view = [], alpha = [];
      let dist = 0, prev = null;
      for ( let k = n - 1; k >= 0 && view.length < MAX_PATH_VERTS; k-- ) {
        const v = modelToView( e, pts[ k ] );
        if ( prev ) { dist += Math.hypot( v.x - prev.x, v.y - prev.y ); }
        const a = pathFade( dist, e[ 0 ] );
        view.push( v ); alpha.push( a ); prev = v;
        if ( a <= 0 ) { break; }
      }
      const cnt = view.length, c = b.color;
      for ( let k = 0; k < cnt; k++ ) {
        const p0 = view[ Math.max( 0, k - 1 ) ], p1 = view[ Math.min( cnt - 1, k + 1 ) ];
        let tx = p1.x - p0.x, ty = p1.y - p0.y; const len = Math.hypot( tx, ty ) || 1; tx /= len; ty /= len;
        const w = ( alpha[ k ] >= 1 ? PATH_WIDTH : PATH_WIDTH * 0.7 ) / 2, p = view[ k ];
        P.set( [ p.x - ty * w, p.y + tx * w, 0, p.x + ty * w, p.y - tx * w, 0 ], k * 6 );
        Cc.set( [ c.r, c.g, c.b, alpha[ k ], c.r, c.g, c.b, alpha[ k ] ], k * 8 );
      }
      g.setDrawRange( 0, cnt > 1 ? ( cnt - 1 ) * 6 : 0 );
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    };

    const clear = new Color(), wp = new Vector3();
    return {
      update( k ) {
        const vm = viewNode.modelViewTransformProperty && viewNode.modelViewTransformProperty.value;
        const e = vm ? vm.matrix.entries : [ k.read( 'scale' ) || 85, 0, 0, 0, -( k.read( 'scale' ) || 85 ), 0, 0, 0, 1 ];
        const scale = Math.abs( e[ 0 ] );
        const fixed = k.mode === 'fixed';
        // projector mode paints the sim white: no star field on a white page
        k.renderer.getClearColor( clear );
        sky.visible = clear.r * 0.2126 + clear.g * 0.7152 + clear.b * 0.0722 < 0.5;
        const showPaths = !!k.read( 'addingPaths' );
        pathsGroup.visible = showPaths;
        pathLength = scale * 20 * 3 / 5; // the drawn path length (view px) at which pathFade reaches 0
        let maxR = 0;
        for ( const b of bodies ) {
          b.active = !!k.read( `active${b.i}` );
          b.holder.visible = b.active;
          const mass = k.read( `mass${b.i}` ), pos = k.read( `pos${b.i}` ) || { x: 0, y: 0 };
          b.r = bodyRadius( typeof mass === 'number' ? mass : 1 ) * scale; // view px, the radius BodyNode draws
          const v = modelToView( e, pos ); b.x = v.x; b.y = v.y;
          b.sphere.scale.setScalar( b.r );
          b.diameter = 2 * b.r;
          if ( !b.color ) { b.color = new Color(); }
          const cr = k.read( `cr${b.i}` ), cg = k.read( `cg${b.i}` ), cb = k.read( `cb${b.i}` );
          if ( typeof cr === 'number' ) { b.color.setRGB( cr / 255, cg / 255, cb / 255, SRGBColorSpace ); b.mat.color.copy( b.color ); }
          if ( b.active ) { maxR = Math.max( maxR, b.r ); }
          if ( showPaths && b.active ) {
            const pts = k.read( `path${b.i}` );
            const last = pts && pts.length ? pts[ pts.length - 1 ] : null;
            const sig = `${pts ? pts.length : 0}:${last ? last.x + ',' + last.y : ''}:${e[ 0 ]}:${e[ 6 ]}:${e[ 7 ]}:${b.color.getHex()}`;
            if ( sig !== b.pathKey ) { b.pathKey = sig; buildRibbon( b, pts, e ); }
          }
          b.ribbon.visible = b.active;
          b.holder.getWorldPosition( wp ); viewRoot.worldToLocal( wp ); b.viewX = wp.x; // the 3D body's centre in view px
        }
        // a paused drag may put a body on an earlier one (2D then draws the later on top): the later body rises toward the viewer just
        // enough to rest on the earlier one, so the spheres never pass through each other (the orthographic 「고정」 shows no shift)
        for ( const b of bodies ) { b.lift.position.z = 0; }
        for ( let j = 1; j < bodies.length; j++ ) {
          const bj = bodies[ j ];
          for ( let i = 0; i < j; i++ ) {
            const bi = bodies[ i ], dd = Math.hypot( bj.x - bi.x, bj.y - bi.y ), rr = bi.r + bj.r;
            if ( bi.active && bj.active && dd < rr ) { bj.lift.position.z = Math.max( bj.lift.position.z, bi.lift.position.z + Math.sqrt( rr * rr - dd * dd ) + 0.5 ); }
          }
        }
        // paths lie below every sphere in 「고정」 (the orthographic view does not move anything on screen for depth); while the camera
        // turns they come back into the orbital plane.
        pathsGroup.position.z = fixed ? -( maxR + 2 ) : -0.5;
        // 「돌려 보기」 turns around the model origin (the sim's centre of the orbits)
        wp.set( e[ 6 ], e[ 7 ], 0 ).applyMatrix4( viewRoot.matrixWorld );
        if ( k.setOrbitTarget ) { k.setOrbitTarget( wp.x, wp.y ); }
      },
      dispose() {
        L0.ambient.intensity = saved[ 0 ][ 1 ]; L0.key.intensity = saved[ 1 ][ 1 ]; L0.key.position.copy( saved[ 1 ][ 2 ] ); L0.fill.intensity = saved[ 2 ][ 1 ];
        L0.key.castShadow = keyShadow;
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
