// gravity-and-orbits in real-time 3D: the Sun, planets, moons and the space station as lit spheres (and a small spacecraft)
// in front of a procedural star field, the orbit paths as ribbons in the orbital plane. World units are CSS px of the PhET
// display; every body follows its own 2D BodyNode (kit.follow), its size is the model diameter through the scene's model-view
// transform (derive.viewDiameter), the paths are the model's path points through the same transform (derive.modelToView) with
// PhET's fade (derive.pathFade). Read-only: the scene never writes the model. Measuring tape, grid, vectors, mass readouts and
// labels stay PhET 2D (hidden while the camera turns). Colours: tokens, or read at run time from the model (body colours).
import {
  Group, Mesh, Color, Vector3, SphereGeometry, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, CanvasTexture, SRGBColorSpace,
  PointLight, BufferGeometry, BufferAttribute, Points, PointsMaterial, CylinderGeometry, AdditiveBlending, Sprite, SpriteMaterial, DoubleSide,
  NoColorSpace
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { modelToView, viewDiameter, pathFade } from './derive.mjs';

const SCENES = 4;                 // PhET scenes per screen: Sun-Earth, Sun-Earth-Moon, Earth-Moon, Earth-space station
const PATH_WIDTH = 3;             // PathsCanvasNode STROKE_WIDTH (px); the fading tail is drawn 0.7 as wide
const STAR_SKY_R = 3500;          // star sphere radius (world px): inside the orthographic depth range and the orbit camera's far plane
// the largest star dot is 3 px at layout scale 1; a body drawn smaller than twice that (the to-scale screen draws most bodies
// at PhET's 2 px floor) would read as one more star, so the star field is left out while any shown body is that small. The
// comparison is in PhET layout px (the body's view diameter, PhET zoom included, before the display's layout scale), so a
// 390 px phone and a 1280 px screen decide alike (model screen: stars; to-scale screen: none). The dots themselves shrink
// with the layout scale below 1, so in display px a shown body always stays at least twice the biggest dot
const STAR_FREE_BELOW = 6;
// PhET's space-station picture is 147 x 85 px with its panel axis tilted 17.7 degrees (measured on the image); the 3D craft is
// built in those image px and scaled so that its picture width is the view diameter, as PhET scales the image
const SAT_IMAGE_W = 147, SAT_TILT = 17.7 * Math.PI / 180;

// ---- seeded noise (no Math.random: the page's random stream must stay untouched) -------------------------------------------
function mulberry32( a ) { return () => { a |= 0; a = a + 1831565813 | 0; let t = Math.imul( a ^ a >>> 15, 1 | a ); t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t; return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296; }; }
function makeNoise( seed ) {
  const rnd = mulberry32( seed ), p = Array.from( { length: 256 }, ( _, i ) => i );
  for ( let i = 255; i > 0; i-- ) { const j = Math.floor( rnd() * ( i + 1 ) ); [ p[ i ], p[ j ] ] = [ p[ j ], p[ i ] ]; }
  const perm = new Uint8Array( 512 ), val = new Float32Array( 256 );
  for ( let i = 0; i < 512; i++ ) { perm[ i ] = p[ i & 255 ]; }
  for ( let i = 0; i < 256; i++ ) { val[ i ] = rnd(); }
  const h = ( x, y, z ) => val[ perm[ perm[ perm[ x & 255 ] + ( y & 255 ) ] + ( z & 255 ) ] ];
  const sm = t => t * t * ( 3 - 2 * t ), L = ( a, b, t ) => a + ( b - a ) * t;
  const n = ( x, y, z ) => {
    const X = Math.floor( x ), Y = Math.floor( y ), Z = Math.floor( z ), fx = sm( x - X ), fy = sm( y - Y ), fz = sm( z - Z );
    return L( L( L( h( X, Y, Z ), h( X + 1, Y, Z ), fx ), L( h( X, Y + 1, Z ), h( X + 1, Y + 1, Z ), fx ), fy ),
      L( L( h( X, Y, Z + 1 ), h( X + 1, Y, Z + 1 ), fx ), L( h( X, Y + 1, Z + 1 ), h( X + 1, Y + 1, Z + 1 ), fx ), fy ), fz );
  };
  return ( x, y, z, oct = 5 ) => { let a = 0.5, f = 1, s = 0, w = 0; for ( let o = 0; o < oct; o++ ) { s += a * n( x * f + 31.7, y * f + 17.3, z * f + 5.1 ); w += a; a *= 0.5; f *= 2.03; } return s / w; };
}

/** Equirectangular canvas filled per texel from the unit-sphere direction (u: longitude, v: north to south). */
function sphereCanvas( w, h, shade ) {
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  const g = c.getContext( '2d' ), img = g.createImageData( w, h ), d = img.data, rgb = [ 0, 0, 0 ];
  for ( let j = 0; j < h; j++ ) {
    const lat = Math.PI / 2 - ( j + 0.5 ) / h * Math.PI, cl = Math.cos( lat ), sl = Math.sin( lat );
    for ( let i = 0; i < w; i++ ) {
      const lon = ( i + 0.5 ) / w * Math.PI * 2;
      shade( cl * Math.cos( lon ), cl * Math.sin( lon ), sl, lat, rgb );
      const k = ( j * w + i ) * 4; d[ k ] = rgb[ 0 ] * 255; d[ k + 1 ] = rgb[ 1 ] * 255; d[ k + 2 ] = rgb[ 2 ] * 255; d[ k + 3 ] = 255;
    }
  }
  g.putImageData( img, 0, 0 );
  return c;
}
const CANVAS_CACHE = new Map(); // canvases survive screen switches (textures do not)
const cached = ( key, make ) => { if ( !CANVAS_CACHE.has( key ) ) { CANVAS_CACHE.set( key, make() ); } return CANVAS_CACHE.get( key ); };
const mixInto = ( out, a, b, t ) => { out[ 0 ] = a.r + ( b.r - a.r ) * t; out[ 1 ] = a.g + ( b.g - a.g ) * t; out[ 2 ] = a.b + ( b.b - a.b ) * t; return out; };
const clamp01 = v => Math.max( 0, Math.min( 1, v ) );
const smooth = ( a, b, v ) => { const t = clamp01( ( v - a ) / ( b - a ) ); return t * t * ( 3 - 2 * t ); };

export default {
  create( kit ) {
    const T = kit.tokens, C = s => new Color( s );
    const col = {
      water: C( T.physics.water ), land: C( T.physics.forceA ), desert: C( T.physics.insulator ), ice: C( T.surface ), deep: C( T.canvasDark ),
      rock: C( T.physics.neutron ), rockDark: C( T.scene.material.rubber.color ), metal: C( T.scene.material.metal.color ), dark: C( T.scene.material.rubber.color ),
      white: C( T.scene.material.plastic.color ), gold: C( T.physics.energy ), cell: C( T.physics.electron ), cellLight: C( T.physics.glass ),
      starWhite: C( T.textOnDark ), starWarm: C( T.physics.light ), starBlue: C( T.physics.electron ), sunlight: C( T.scene.light.key.color ), sky: C( T.canvasDark )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const detail = kit.quality.detail;
    const SEG = Math.round( 24 + 40 * detail );
    const unitSphere = own( new SphereGeometry( 0.5, SEG, Math.round( SEG * 0.66 ) ) );
    unitSphere.rotateX( Math.PI / 2 ); // poles on the view axis: the orbital plane is the screen, so the camera looks down on the north pole
    const tex = canvas => { const t = own( new CanvasTexture( canvas ) ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; };
    const noise = makeNoise( 7 );

    // ---- light: the Sun lights its planets (a point light at its centre); scenes without a star get the studio key light ---------
    const L0 = kit.lights, saved = [ [ L0.ambient, L0.ambient.intensity ], [ L0.key, L0.key.intensity ], [ L0.fill, L0.fill.intensity ] ];
    const keyShadow = L0.key.castShadow; L0.key.castShadow = false;
    const setLights = withStar => {
      L0.ambient.intensity = saved[ 0 ][ 1 ] * ( withStar ? 0.16 : 0.4 );
      L0.key.intensity = saved[ 1 ][ 1 ] * ( withStar ? 0.06 : 1.25 );
      L0.fill.intensity = saved[ 2 ][ 1 ] * ( withStar ? 0.05 : 0.35 );
    };

    // ---- star field: points on a sphere, always behind everything --------------------------------------------------------------
    const sky = new Group(); sky.userData.noPick = true; kit.add( sky );
    /** @type {{ pts: Points, size: number }[]} */
    const starLayers = [];
    let starScale = 1;
    {
      const rnd = mulberry32( 20261108 );
      const layers = [ { n: Math.round( 9000 * ( 0.4 + 0.6 * detail ) ), size: 1.3, a: 0.75 }, { n: Math.round( 1500 * ( 0.5 + 0.5 * detail ) ), size: 2.1, a: 0.95 }, { n: 160, size: 3, a: 1 } ];
      for ( const ly of layers ) {
        const pos = new Float32Array( ly.n * 3 ), cl = new Float32Array( ly.n * 3 ), tint = new Color();
        for ( let i = 0; i < ly.n; i++ ) {
          // uniform on the sphere, a third of the faint stars crowded into a tilted band (a Milky Way)
          let z = rnd() * 2 - 1, phi = rnd() * Math.PI * 2;
          if ( ly.size < 2 && rnd() < 0.33 ) { z = ( rnd() - 0.5 ) * 0.22 + ( rnd() - 0.5 ) * 0.1; }
          const r = Math.sqrt( 1 - z * z ), x = r * Math.cos( phi ), y = r * Math.sin( phi );
          const ty = y * Math.cos( 0.9 ) - z * Math.sin( 0.9 ), tz = y * Math.sin( 0.9 ) + z * Math.cos( 0.9 );
          pos.set( [ x * STAR_SKY_R, ty * STAR_SKY_R, tz * STAR_SKY_R ], i * 3 );
          const k = rnd();
          tint.copy( k < 0.12 ? col.starWarm : k < 0.24 ? col.starBlue : col.starWhite ).lerp( col.starWhite, 0.55 ).multiplyScalar( ly.a * ( 0.35 + 0.65 * rnd() ) );
          cl.set( [ tint.r, tint.g, tint.b ], i * 3 );
        }
        const g = own( new BufferGeometry() );
        g.setAttribute( 'position', new BufferAttribute( pos, 3 ) ); g.setAttribute( 'color', new BufferAttribute( cl, 3 ) );
        const pts = new Points( g, own( new PointsMaterial( { size: ly.size, sizeAttenuation: false, vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
        pts.renderOrder = -10; pts.frustumCulled = false; pts.userData.noPick = true; sky.add( pts );
        starLayers.push( { pts, size: ly.size } );
      }
    }

    // ---- surfaces (procedural, seeded) -------------------------------------------------------------------------------------
    const earthMap = () => tex( cached( 'earth', () => sphereCanvas( 1024, 512, ( x, y, z, lat, out ) => {
      const n = noise( x * 1.9, y * 1.9, z * 1.9, 6 ), dry = noise( x * 3.1 + 9, y * 3.1, z * 3.1, 4 ), cl = noise( x * 4.2 - 4, y * 4.2, z * 5.5, 5 );
      const land = smooth( 0.5, 0.515, n );
      const ocean = mixInto( [ 0, 0, 0 ], col.water, col.deep, 0.35 + 0.4 * smooth( 0.55, 0.3, n ) );
      const ground = mixInto( [ 0, 0, 0 ], col.land, col.desert, smooth( 0.48, 0.62, dry ) * smooth( 0.75, 0.3, Math.abs( lat ) * 1.4 ) );
      const ice = smooth( 1.2, 1.3, Math.abs( lat ) + 0.35 * ( n - 0.5 ) );
      for ( let c = 0; c < 3; c++ ) { out[ c ] = ocean[ c ] + ( ground[ c ] - ocean[ c ] ) * land; }
      const icy = Math.max( ice, smooth( 0.62, 0.75, n ) * 0.0 ), cloud = smooth( 0.56, 0.7, cl ) * 0.8;
      for ( const [ t ] of [ [ icy ], [ cloud ] ] ) { out[ 0 ] += ( col.ice.r - out[ 0 ] ) * t; out[ 1 ] += ( col.ice.g - out[ 1 ] ) * t; out[ 2 ] += ( col.ice.b - out[ 2 ] ) * t; }
    } ) ) );
    const craters = ( () => { const rnd = mulberry32( 1969 ), out = []; for ( let i = 0; i < 90; i++ ) { const z = rnd() * 2 - 1, ph = rnd() * Math.PI * 2, r = Math.sqrt( 1 - z * z ); out.push( [ r * Math.cos( ph ), r * Math.sin( ph ), z, 0.03 + 0.12 * rnd() ** 2.2 ] ); } return out; } )();
    const moonMap = () => tex( cached( 'moon', () => sphereCanvas( 512, 256, ( x, y, z, lat, out ) => {
      const m = noise( x * 1.6 + 3, y * 1.6, z * 1.6, 5 ), fine = noise( x * 9, y * 9, z * 9, 3 );
      let v = 0.78 - 0.32 * smooth( 0.47, 0.42, m ) + 0.18 * ( fine - 0.5 );
      for ( const [ cx, cy, cz, r ] of craters ) {
        const d = Math.acos( Math.max( -1, Math.min( 1, x * cx + y * cy + z * cz ) ) ) / r;
        if ( d < 1.25 ) { v += d < 0.85 ? -0.12 * ( 1 - d * d ) : 0.09 * ( 1 - Math.abs( d - 1 ) / 0.25 ); }
      }
      mixInto( out, col.rock.clone().multiplyScalar( 0.42 ), col.rock.clone().lerp( col.ice, 0.3 ), clamp01( v ) );
    } ) ) );
    // generic planet / moon (a mass other than the real body's): PhET's plain shaded sphere in the body colour; here a soft
    // banded surface multiplied with that colour (the map is grey, the material colour is the body colour read from the model)
    const genericMap = () => { const t = tex( cached( 'generic', () => sphereCanvas( 256, 128, ( x, y, z, lat, out ) => {
      const v = 0.82 + 0.18 * ( noise( x * 2.2, y * 2.2, z * 6, 4 ) - 0.5 ) * 2 + 0.06 * Math.sin( lat * 9 + 4 * noise( x * 3, y * 3, z * 3, 2 ) );
      out[ 0 ] = out[ 1 ] = out[ 2 ] = clamp01( v );
    } ) ) ); t.colorSpace = NoColorSpace; return t; };
    const sunGranules = () => { const t = tex( cached( 'sun', () => sphereCanvas( 512, 256, ( x, y, z, lat, out ) => {
      const g = noise( x * 22, y * 22, z * 22, 3 ), spots = smooth( 0.7, 0.76, noise( x * 3 + 11, y * 3, z * 3, 4 ) ) * smooth( 0.55, 0.15, Math.abs( lat ) );
      out[ 0 ] = out[ 1 ] = out[ 2 ] = clamp01( 0.25 + 1.2 * ( g - 0.5 ) + 0.55 - 0.7 * spots );
    } ) ) ); t.colorSpace = NoColorSpace; return t; };
    const glowTexture = ( inner, outer ) => tex( ( () => {
      const c = document.createElement( 'canvas' ); c.width = c.height = 128; const g = c.getContext( '2d' );
      const gr = g.createRadialGradient( 64, 64, 0, 64, 64, 64 );
      const w = a => `rgba(${Math.round( col.ice.r * 255 )}, ${Math.round( col.ice.g * 255 )}, ${Math.round( col.ice.b * 255 )}, ${a})`; // white (token), tinted by the sprite colour
      gr.addColorStop( 0, w( 0 ) ); gr.addColorStop( inner, w( 0.9 ) ); gr.addColorStop( outer, w( 0.18 ) ); gr.addColorStop( 1, w( 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, 128, 128 ); return c;
    } )() );

    // ---- bodies --------------------------------------------------------------------------------------------------------------
    /** @type {{ s: number, j: number, type: string, root: Group, lift: Group, spin: Group, real: any, generic: any, vd: number, x: number, y: number, defaultMass: number|null }[][]} */
    const bodies = [];
    const pathsRoots = [];
    const scale = id => { const m = kit.node( id ).getLocalToGlobalMatrix(); return Math.hypot( m.m00(), m.m10() ); };
    let sunLights = [];

    const makeSun = ( b, info ) => {
      const base = new Color( info.color.r / 255, info.color.g / 255, info.color.b / 255 ), hi = new Color( info.highlight.r / 255, info.highlight.g / 255, info.highlight.b / 255 );
      const mat = own( new ShaderMaterial( {
        uniforms: { map: { value: sunGranules() }, base: { value: base }, hi: { value: hi } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vN = normalize( normalMatrix * normal ); vV = projectionMatrix[ 2 ][ 3 ] == 0.0 ? vec3( 0.0, 0.0, 1.0 ) : normalize( -mv.xyz ); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 base; uniform vec3 hi; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float mu = clamp( abs( dot( normalize( vN ), normalize( vV ) ) ), 0.0, 1.0 ); float g = texture2D( map, vUv ).r; vec3 c = mix( base, hi, 0.5 * mu * mu * mu ) * ( 0.84 + 0.26 * g ) * ( 0.3 + 0.7 * pow( mu, 0.55 ) ); gl_FragColor = vec4( c, 1.0 ); }'
      } ) );
      const ball = new Mesh( unitSphere, mat ); b.spin.add( ball );
      const glow = new Sprite( own( new SpriteMaterial( { map: glowTexture( 0.36, 0.5 ), color: base, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ) );
      glow.userData.noPick = true; glow.userData.glow = 1.45; b.lift.add( glow ); b.glow = glow;
      const light = new PointLight( col.sunlight, 11, 0, 0 ); b.lift.add( light ); sunLights.push( light );
      return ball;
    };
    const makeRocky = ( b, info, kind ) => {
      const real = new Mesh( unitSphere, own( new MeshStandardMaterial( { map: kind === 'planet' ? earthMap() : moonMap(), roughness: kind === 'planet' ? 0.62 : 0.95, metalness: 0 } ) ) );
      const generic = new Mesh( unitSphere, own( new MeshStandardMaterial( { map: genericMap(), color: new Color( info.color.r / 255, info.color.g / 255, info.color.b / 255 ), roughness: 0.55, metalness: 0 } ) ) );
      b.spin.add( real, generic );
      if ( kind === 'planet' ) { // thin atmosphere: a faint additive rim (not solid, not grabbable)
        const halo = new Sprite( own( new SpriteMaterial( { map: glowTexture( 0.43, 0.47 ), color: col.water, transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false, toneMapped: false } ) ) );
        halo.userData.noPick = true; halo.userData.glow = 1.12; b.lift.add( halo ); b.glow = halo;
      }
      b.real = real; b.generic = generic;
      return real;
    };
    const makeStation = b => {
      const craft = new Group(); craft.rotation.z = SAT_TILT;
      const paint = ( c, o ) => own( new MeshStandardMaterial( { color: c, ...o } ) );
      const cellsCanvas = cached( 'cells', () => { // solar cells: a blue grid, lighter and darker cells like PhET's panels
        const c = document.createElement( 'canvas' ); c.width = 128; c.height = 128; const g = c.getContext( '2d' ), rnd = mulberry32( 5 );
        for ( let i = 0; i < 8; i++ ) { for ( let j = 0; j < 8; j++ ) { const t = rnd(); g.fillStyle = `#${col.cell.clone().lerp( col.cellLight, 0.35 + 0.5 * t ).lerp( col.white, 0.25 * t ).getHexString()}`; g.fillRect( i * 16 + 1, j * 16 + 1, 14, 14 ); } }
        return c;
      } );
      const cellTex = tex( cellsCanvas );
      const mPanel = paint( col.white, { map: cellTex, roughness: 0.28, metalness: 0.35 } ), mFrame = paint( col.metal, { roughness: 0.4, metalness: 0.7 } );
      const box = ( w, h, d, m, x, y, z = 0 ) => { const o = new Mesh( own( new RoundedBoxGeometry( w, h, d, 2, Math.min( w, h, d ) * 0.12 ) ), m ); o.position.set( x, y, z ); craft.add( o ); return o; };
      box( 22, 18, 22, paint( col.dark, { roughness: 0.45, metalness: 0.55 } ), 0, 9 );           // upper bus (grey in PhET's picture)
      box( 22.4, 18, 22.4, paint( col.gold, { roughness: 0.3, metalness: 0.85 } ), 0, -9 );      // gold foil lower bus
      for ( const sx of [ -1, 1 ] ) {
        box( 44, 40, 1.4, mPanel, sx * 46, 0 );
        box( 44.6, 1.6, 2, mFrame, sx * 46, 20.4 ); box( 44.6, 1.6, 2, mFrame, sx * 46, -20.4 );
        box( 1.2, 40, 1.9, mFrame, sx * 46, 0 );                                                  // the panel's centre spar
        for ( const sy of [ -1, 1 ] ) { // struts from the bus to the panel's inner corners
          const a = new Vector3( sx * 11, sy * 7, 0 ), e = new Vector3( sx * 24.5, sy * 17, 0 ), mid = a.clone().add( e ).multiplyScalar( 0.5 );
          const rod = new Mesh( own( new CylinderGeometry( 0.7, 0.7, a.distanceTo( e ), 8 ) ), mFrame );
          rod.position.copy( mid ); rod.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), e.clone().sub( a ).normalize() ); craft.add( rod );
        }
      }
      const holder = new Group(); holder.add( craft ); b.spin.add( holder ); b.craft = holder;
      return holder;
    };

    for ( let s = 0; s < SCENES; s++ ) {
      const infos = kit.read( `bodies${s}` ) || [];
      // paths: ribbons in the scene view's own coordinates (PhET's PathsCanvasNode draws there)
      const pr = new Group(); kit.follow( pr, `sv${s}` ); pr.name = `paths${s}`; pathsRoots.push( pr );
      const list = [];
      infos.forEach( ( info, j ) => {
        const k = `${s}${j}`;
        const root = new Group(); root.name = `body${k}`; kit.follow( root, `b${k}` );
        const up = new Group(); up.scale.y = -1; root.add( up );          // node coordinates are y down; inside `up` y points up
        const lift = new Group(); up.add( lift );
        const spin = new Group(); lift.add( spin );
        const b = { s, j, type: info.type, root, lift, spin, real: null, generic: null, vd: 2, x: 0, y: 0, defaultMass: typeof info.tickValue === 'number' ? info.tickValue : null, glow: null, craft: null, ribbon: null, color: new Color( info.color.r / 255, info.color.g / 255, info.color.b / 255 ), maxPath: info.maxPathLength, lastKey: '' };
        let sizeObj;
        if ( info.type === 'star' ) { sizeObj = makeSun( b, info ); }
        else if ( info.type === 'satellite' ) { sizeObj = makeStation( b ); }
        else { sizeObj = makeRocky( b, info, info.type ); }
        // path ribbon of this body (vertex alpha; rebuilt when the model path changes)
        const max = 6000, g = own( new BufferGeometry() );
        g.setAttribute( 'position', new BufferAttribute( new Float32Array( max * 2 * 3 ), 3 ) );
        g.setAttribute( 'color', new BufferAttribute( new Float32Array( max * 2 * 4 ), 4 ) );
        const idx = new Uint32Array( ( max - 1 ) * 6 );
        for ( let i = 0; i < max - 1; i++ ) { idx.set( [ 2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2 ], i * 6 ); }
        g.setIndex( new BufferAttribute( idx, 1 ) ); g.setDrawRange( 0, 0 );
        const ribbon = new Mesh( g, own( new MeshBasicMaterial( { vertexColors: true, transparent: true, side: DoubleSide, depthWrite: false, toneMapped: false } ) ) );
        ribbon.frustumCulled = false; ribbon.userData.noPick = true; ribbon.renderOrder = 1; pr.add( ribbon ); b.ribbon = ribbon;

        kit.register( `b${k}`, root, { anchor: [ 0, 0, 0 ], draggable: true, node: `b${k}`, value: () => b.x } );
        // press area in 「고정」: PhET's own BodyNode circle (radius viewDiameter / 2 + the body's touchDilation, around the renderer's
        // centre; an INTENTIONAL grab margin, declared per row as objects[].grabMargin in truth.json). Without this the hidden node's
        // children (the picture's square, its label's transparent anti-artifact rectangle) also take presses in 2D, far outside the body
        const td = typeof info.touchDilation === 'number' ? info.touchDilation : 0;
        let ring = null, ringKey = '';
        kit.pickArea( `b${k}`, n => {
          const rend = n.children.find( c => typeof c.setDiameter === 'function' ), c = rend ? rend.bounds.center : { x: 0, y: 0 };
          const R = b.vd / 2 + td, key = `${R.toFixed( 3 )}:${c.x.toFixed( 3 )}:${c.y.toFixed( 3 )}`;
          if ( key !== ringKey ) { // a 48-gon around the circle (never inside it)
            ringKey = key; const Rp = R / Math.cos( Math.PI / 48 );
            ring = [ Array.from( { length: 48 }, ( _, q ) => [ c.x + Rp * Math.cos( q * Math.PI / 24 ), c.y + Rp * Math.sin( q * Math.PI / 24 ) ] ) ];
          }
          return ring;
        } );
        kit.register( `b${k}Size`, sizeObj, { anchor: [ 0, 0, 0 ], value: () => b.vd * scale( `b${k}` ) } );
        kit.register( `b${k}On`, lift, { anchor: [ 0, 0, 0 ] } );
        if ( b.real ) { kit.register( `b${k}Real`, b.real, { anchor: [ 0, 0, 0 ] } ); }
        list.push( b );
      } );
      bodies.push( list );
      const planet = list.find( b => b.type === 'planet' ) || list[ 0 ];
      kit.register( `paths${s}`, pr, { anchor: [ 0, 0, 0 ], value: () => Math.abs( ( kit.read( `m${s}` ) || [ 0 ] )[ 0 ] * planet.maxPath ) } );
    }

    /** Rebuilds a body's ribbon from the model path (view px of the scene view, y down; PhET's 3 px stroke, 0.7 of it in the fade). */
    const buildRibbon = ( b, pts, m ) => {
      const g = b.ribbon.geometry, P = g.attributes.position.array, Cc = g.attributes.color.array;
      const n = pts ? pts.length : 0;
      // walk back from the newest point (the body) while the fade leaves something to draw
      const view = [], alpha = [];
      let dist = 0, prev = null;
      for ( let i = n - 1; i >= 0 && view.length < 6000; i-- ) {
        const v = modelToView( m, pts[ i ] );
        if ( prev ) { dist += Math.hypot( v.x - prev.x, v.y - prev.y ); }
        const a = pathFade( dist, b.maxPath, m );
        view.push( v ); alpha.push( a ); prev = v;
        if ( a <= 0 ) { break; }
      }
      const cnt = view.length;
      for ( let i = 0; i < cnt; i++ ) {
        const a = view[ Math.max( 0, i - 1 ) ], c = view[ Math.min( cnt - 1, i + 1 ) ];
        let tx = c.x - a.x, ty = c.y - a.y; const len = Math.hypot( tx, ty ) || 1; tx /= len; ty /= len;
        const w = ( alpha[ i ] >= 1 ? PATH_WIDTH : PATH_WIDTH * 0.7 ) / 2, p = view[ i ];
        P.set( [ p.x - ty * w, p.y + tx * w, 0, p.x + ty * w, p.y - tx * w, 0 ], i * 6 );
        Cc.set( [ b.color.r, b.color.g, b.color.b, alpha[ i ], b.color.r, b.color.g, b.color.b, alpha[ i ] ], i * 8 );
      }
      g.setDrawRange( 0, cnt > 1 ? ( cnt - 1 ) * 6 : 0 );
      g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true;
    };

    const clear = new Color();
    let lastStar = null;

    return {
      update( k ) {
        const showPath = !!k.read( 'showPath' );
        let active = -1, smallest = Infinity;
        const lay = scale( 'view' ) || 1; // the ScreenView's layout scale: display px per PhET layout px
        // the scene PhET shows (its scene view is the visible one; the model's scene activeProperty is not reliable after Reset All)
        for ( let s = 0; s < SCENES; s++ ) { if ( kit.node( `sv${s}` ).visible ) { active = s; } }
        const withStar = active >= 0 && bodies[ active ].some( b => b.type === 'star' );
        if ( withStar !== lastStar ) { setLights( withStar ); lastStar = withStar; }
        for ( let s = 0; s < SCENES; s++ ) {
          const on = s === active, m = k.read( `m${s}` );
          pathsRoots[ s ].visible = on && showPath;
          for ( const b of bodies[ s ] ) {
            const key = `${b.s}${b.j}`;
            b.root.visible = on && !k.read( `x${key}` );
            if ( !m ) { continue; }
            const d = k.read( `d${key}` ) || 0, p = k.read( `p${key}` ) || { x: 0, y: 0 };
            b.vd = viewDiameter( d, m );
            const v = modelToView( m, p ); b.x = v.x; b.y = v.y;
            if ( b.type === 'satellite' ) { b.craft.scale.setScalar( b.vd / SAT_IMAGE_W ); }
            else { b.spin.scale.setScalar( b.vd ); }
            if ( b.glow ) { b.glow.scale.setScalar( b.vd * b.glow.userData.glow ); }
            if ( b.root.visible ) { smallest = Math.min( smallest, b.vd * scale( `b${key}` ) / lay ); } // drawn size in layout px (zoom included): the same at every display width
            b.spin.rotation.z = -( k.read( `r${key}` ) || 0 ); // PhET turns the picture clockwise on screen (y down) for a positive angle
            if ( b.real ) { const real = b.defaultMass === null || k.read( `mass${key}` ) === b.defaultMass; b.real.visible = real; b.generic.visible = !real; }
            if ( on && showPath ) {
              const pts = k.read( `path${key}` );
              const sig = `${pts ? pts.length : 0}:${pts && pts.length ? pts[ pts.length - 1 ].x + ',' + pts[ pts.length - 1 ].y : ''}:${m[ 0 ]}:${m[ 6 ]}:${m[ 7 ]}`;
              if ( sig !== b.lastKey ) { b.lastKey = sig; buildRibbon( b, pts, m ); }
            }
          }
          // PhET lets a paused body be dragged onto another (the model only calls it a collision on the next step); 2D then
          // draws the later body on top. Here the later body rises toward the viewer just enough to rest on the earlier one,
          // so the spheres never pass through each other (in 「고정」 the orthographic view shows no shift at all)
          const list = bodies[ s ];
          for ( const b of list ) { b.lift.position.z = 0; }
          for ( let j = 1; j < list.length; j++ ) {
            const bj = list[ j ];
            for ( let i = 0; i < j; i++ ) {
              const bi = list[ i ], dd = Math.hypot( bj.x - bi.x, bj.y - bi.y ), rr = ( bi.vd + bj.vd ) / 2;
              if ( dd < rr && bi.root.visible && bj.root.visible ) { bj.lift.position.z = Math.max( bj.lift.position.z, bi.lift.position.z + Math.sqrt( rr * rr - dd * dd ) + 0.5 ); }
            }
          }
        }
        // projector mode paints the sim white: no star field on a white page; none either while a shown body is star-sized
        k.renderer.getClearColor( clear );
        sky.visible = clear.r * 0.2126 + clear.g * 0.7152 + clear.b * 0.0722 < 0.5 && smallest >= STAR_FREE_BELOW;
        // star dots are drawn in display px (sizeAttenuation off): on a small layout (a phone, layout scale ~0.5) they shrink
        // with it, so the smallest shown body keeps at least twice the biggest dot in display px as well
        const ss = Math.min( 1, lay );
        if ( Math.abs( ss - starScale ) > 0.01 ) { starScale = ss; for ( const ly of starLayers ) { ly.pts.material.size = ly.size * ss; } }
      },
      dispose() {
        for ( const [ l, v ] of saved ) { l.intensity = v; }
        L0.key.castShadow = keyShadow;
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
        sunLights = [];
      }
    };
  }
};
