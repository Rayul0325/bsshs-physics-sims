// Rendered colour = PhET's colour. A lit, lacquered ball or board does not show its albedo: diffuse light scales it, reflections add
// to it and the brightest pixels clip (measured before this module: PhET's cyan -1 nC charge came out royal blue, the 10,10,10 panel
// 53,52,51, the projector sensor's 255,153,0 came out 248,161,86). So every paint that stands for a PhET fill is solved for: the scene
// renders the part's own geometry with its own material under the scene's own lights and environment into a tiny float target, once
// with a black and once with a white albedo. Each pixel is linear in the albedo (out = a * (W - S) + S), so per channel the albedo is
// found (bisection) whose screen colour — clipped to 1 and sRGB-encoded per pixel, as the canvas shows it — averages over the ball's
// body (bodyMask) or the board's face to PhET's own paint averaged over the same area. The materials skip tone mapping, so that is the
// screen. Where a black paint is not dark enough (white highlights add blue to a yellow ball) a ball's paint turns metallic (its
// reflections take its own colour), and where a white paint is not bright enough it glows a little in its own colour. Pure maths first (tested).
import { Scene, AmbientLight, DirectionalLight, OrthographicCamera, Mesh, WebGLRenderTarget, FloatType, RGBAFormat, NearestFilter, Color, SRGBColorSpace } from 'three';

/** sRGB transfer (IEC 61966-2-1), one channel 0..1. */
export const srgbToLinear = c => ( c <= 0.04045 ? c / 12.92 : ( ( c + 0.055 ) / 1.055 ) ** 2.4 );
export const linearToSrgb = c => ( c <= 0.0031308 ? c * 12.92 : 1.055 * c ** ( 1 / 2.4 ) - 0.055 );
const clamp01 = v => Math.min( 1, Math.max( 0, v ) );

/** The part of a ball one reads as its colour, in units of its radius: the four diagonal sectors inside 0.85 R (off a charge's sign
 * bars, inside the dark rim). The render (makePaintMatcher) and PhET's paint (gradientMeanSrgb) are averaged over the same region. */
export const bodyMask = ( dx, dy ) => Math.hypot( dx, dy ) <= 0.85 && Math.abs( dx ) >= 0.22 && Math.abs( dy ) >= 0.22;
/** The same disc without the sign-bar cut-out: a plain ball (the E-field sensor, a flat circle fill in PhET) is read over all of it,
 * centre highlight included — leaving the centre out let a bright highlight there pass while the rim made up the mean (QA r4: the
 * projector sensor read 255,169,1 over its disc against PhET's 255,153,0). */
export const discMask = ( dx, dy ) => Math.hypot( dx, dy ) <= 0.85;

/**
 * Mean screen colour (sRGB 0..1 per channel) of a disc of radius R painted with a concentric scenery RadialGradient (start/end radius
 * r0/r1, stops in sRGB 0..255, interpolated in sRGB as a canvas does), over bodyMask. PhET's charges: RadialGradient( 0, 0, 0.2 R, 0, 0, R ).
 * @param {{ ratio: number, rgb: number[] }[]} stops @param {number} r0 @param {number} r1 @param {number} R @param {number} [n] grid cells per side
 * @returns {number[]}
 */
export function gradientMeanSrgb( stops, r0, r1, R, n = 96 ) {
  const s = [ ...stops ].sort( ( a, b ) => a.ratio - b.ratio );
  const at = t => {
    if ( t <= s[ 0 ].ratio ) { return s[ 0 ].rgb; }
    for ( let i = 1; i < s.length; i++ ) {
      if ( t <= s[ i ].ratio ) { const a = s[ i - 1 ], b = s[ i ], u = ( t - a.ratio ) / ( b.ratio - a.ratio || 1 ); return a.rgb.map( ( v, k ) => v + ( b.rgb[ k ] - v ) * u ); }
    }
    return s[ s.length - 1 ].rgb;
  };
  const sum = [ 0, 0, 0 ];
  let w = 0;
  for ( let j = 0; j < n; j++ ) {
    for ( let i = 0; i < n; i++ ) {
      const dx = ( i + 0.5 ) / n * 2 - 1, dy = ( j + 0.5 ) / n * 2 - 1;
      if ( !bodyMask( dx, dy ) ) { continue; }
      const c = at( clamp01( ( Math.hypot( dx, dy ) * R - r0 ) / ( r1 - r0 ) ) );
      for ( let k = 0; k < 3; k++ ) { sum[ k ] += c[ k ] / 255; }
      w++;
    }
  }
  return sum.map( v => v / w );
}

/** Mean screen value (sRGB 0..1) of one channel for albedo a and emission e: per pixel min(1, a * (W - S) + S + e), encoded. */
export const screenMean = ( a, S, W, e = 0 ) => { let m = 0; for ( let i = 0; i < S.length; i++ ) { m += linearToSrgb( clamp01( a * ( W[ i ] - S[ i ] ) + S[ i ] + e ) ); } return m / Math.max( 1, S.length ); };

/** Bisection on a growing function f over [lo, hi] for f(x) = v. */
const bisect = ( f, v, lo, hi ) => { for ( let i = 0; i < 40; i++ ) { const m = ( lo + hi ) / 2; if ( f( m ) < v ) { lo = m; } else { hi = m; } } return ( lo + hi ) / 2; };

/**
 * Per channel: the albedo 0..1 whose screen mean equals the target t (sRGB 0..1), by bisection (the mean grows with the albedo), and
 * the screen mean it gives. S[k], W[k]: per-pixel linear renders of channel k with a black and a white albedo; e[k]: emission added.
 * @param {number[]} t @param {Float32Array[]|number[][]} S @param {Float32Array[]|number[][]} W @param {number[]} [e]
 * @returns {{ albedo: number[], out: number[], error: number }} error: worst channel in 8-bit levels
 */
export function solveAlbedo( t, S, W, e = [ 0, 0, 0 ] ) {
  const albedo = t.map( ( v, k ) => {
    if ( screenMean( 1, S[ k ], W[ k ], e[ k ] ) <= v ) { return 1; }
    if ( screenMean( 0, S[ k ], W[ k ], e[ k ] ) >= v ) { return 0; }
    return bisect( a => screenMean( a, S[ k ], W[ k ], e[ k ] ), v, 0, 1 );
  } );
  const out = albedo.map( ( a, k ) => screenMean( a, S[ k ], W[ k ], e[ k ] ) );
  return { albedo, out, error: Math.max( ...out.map( ( o, k ) => Math.abs( o - t[ k ] ) * 255 ) ) };
}

/**
 * The emission (linear, per channel, 0 where not needed) that lets a white paint reach the target in the channels it cannot reach by
 * light alone: the paint's own colour glowing a little, never white (a channel PhET leaves dark gets none).
 * @param {number[]} t @param {Float32Array[]|number[][]} S @param {Float32Array[]|number[][]} W
 */
export function emissionFor( t, S, W ) {
  return t.map( ( v, k ) => ( screenMean( 1, S[ k ], W[ k ] ) >= v ? 0 : bisect( e => screenMean( 1, S[ k ], W[ k ], e ), v, 0, 1 ) ) );
}

/**
 * The render side. `match( material, geometry, target, { disc } )` sets material.color (an albedo in the working colour space) and, for a
 * ball that cannot reach the target otherwise, its metalness and reflection strength. target: sRGB 0..1. Uses the kit's renderer, the
 * scene's environment and copies of the kit's three lights (their current colour, intensity and direction). Returns the solve (worst
 * error in 8-bit levels), or null when the renderer cannot read float pixels (then the target is used as the albedo, unsolved).
 * @param {any} kit
 */
export function makePaintMatcher( kit ) {
  const renderer = kit.renderer, main = kit.scene, L = kit.lights;
  const N = 32;
  const rt = new WebGLRenderTarget( N, N, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true } );
  const scene = new Scene();
  const amb = new AmbientLight(), key = new DirectionalLight(), fill = new DirectionalLight();
  scene.add( amb, key, fill, key.target, fill.target );
  const cam = new OrthographicCamera( -1, 1, 1, -1, -1000, 1000 );
  cam.position.set( 0, 0, 500 ); cam.lookAt( 0, 0, 0 );
  const buf = new Float32Array( N * N * 4 );
  let ok = true;
  const sync = () => {
    scene.environment = main.environment; scene.environmentIntensity = main.environmentIntensity;
    amb.color.copy( L.ambient.color ); amb.intensity = L.ambient.intensity;
    for ( const [ c, s ] of [ [ key, L.key ], [ fill, L.fill ] ] ) { c.color.copy( s.color ); c.intensity = s.intensity; c.position.copy( s.position ); c.target.position.copy( s.target.position ); c.castShadow = false; }
  };
  /** per channel, the linear values of the pixels inside the mask */
  const measure = ( disc, mask = bodyMask ) => {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget( rt );
    renderer.render( scene, cam );
    renderer.readRenderTargetPixels( rt, 0, 0, N, N, buf );
    renderer.setRenderTarget( prev );
    const ch = [ [], [], [] ];
    for ( let y = 0; y < N; y++ ) {
      for ( let x = 0; x < N; x++ ) {
        if ( disc && !mask( ( x + 0.5 ) / N * 2 - 1, ( y + 0.5 ) / N * 2 - 1 ) ) { continue; }
        const i = ( y * N + x ) * 4;
        ch[ 0 ].push( buf[ i ] ); ch[ 1 ].push( buf[ i + 1 ] ); ch[ 2 ].push( buf[ i + 2 ] );
      }
    }
    return ch;
  };
  const solveNow = ( material, target, disc, mask ) => {
    const e = material.emissive ? [ material.emissive.r, material.emissive.g, material.emissive.b ] : [ 0, 0, 0 ];
    if ( material.emissive ) { material.emissive.setRGB( 0, 0, 0 ); }
    material.color.setRGB( 0, 0, 0 ); const S = measure( disc, mask );
    material.color.setRGB( 1, 1, 1 ); const W = measure( disc, mask );
    if ( material.emissive ) { material.emissive.setRGB( ...e ); }
    return { ...solveAlbedo( target, S, W, e ), S, W };
  };
  const fallback = ( material, target ) => { material.color.setRGB( ...target.map( v => srgbToLinear( clamp01( v ) ) ) ); return null; };
  return {
    match( material, geometry, target, { disc = false, mask = bodyMask } = {} ) {
      if ( material.toneMapped ) { material.toneMapped = false; material.needsUpdate = true; }
      const pbr = typeof material.metalness === 'number'; // MeshStandardMaterial (a Lambert face has nothing to tune)
      // every solve starts from the material's own paint (a target solved before may have made it metallic)
      if ( pbr && !material.userData.base ) { material.userData.base = { metalness: material.metalness, emissive: material.emissive.clone(), emissiveIntensity: material.emissiveIntensity }; }
      if ( pbr ) { const b = material.userData.base; material.metalness = b.metalness; material.emissive.copy( b.emissive ); material.emissiveIntensity = b.emissiveIntensity; }
      if ( !ok || !renderer ) { return fallback( material, target ); }
      try {
        sync();
        geometry.computeBoundingBox();
        const b = geometry.boundingBox, hx = ( b.max.x - b.min.x ) / 2, hy = ( b.max.y - b.min.y ) / 2;
        cam.left = -hx; cam.right = hx; cam.top = hy; cam.bottom = -hy; cam.updateProjectionMatrix();
        const mesh = new Mesh( geometry, material );
        mesh.position.set( -( b.max.x + b.min.x ) / 2, -( b.max.y + b.min.y ) / 2, 0 );
        scene.add( mesh );
        let res = solveNow( material, target, disc, mask );
        // a ball: white highlights cannot be painted away (black paint still shows them), so the paint turns metallic — a metal's
        // reflections take its own colour; then, where a white metal is not bright enough, the paint glows a little in its own colour
        for ( let i = 0; disc && pbr && res.error > 4 && i < 3; i++ ) {
          const tooBright = res.albedo.some( ( a, k ) => a === 0 && res.out[ k ] > target[ k ] ), tooDim = res.albedo.some( ( a, k ) => a === 1 && res.out[ k ] < target[ k ] );
          if ( tooBright && material.metalness < 1 ) { material.metalness = Math.min( 1, material.metalness + 0.5 ); }
          else if ( tooDim && material.emissive.r + material.emissive.g + material.emissive.b === 0 ) { material.emissive.setRGB( ...emissionFor( target, res.S, res.W ) ); material.emissiveIntensity = 1; }
          else { break; }
          res = solveNow( material, target, disc, mask );
        }
        scene.remove( mesh );
        if ( res.out.some( v => !Number.isFinite( v ) ) ) { return fallback( material, target ); }
        material.color.setRGB( ...res.albedo );
        return { error: res.error, albedo: res.albedo, metalness: pbr ? material.metalness : null, emissive: pbr ? [ material.emissive.r, material.emissive.g, material.emissive.b ] : null };
      }
      catch ( e ) { ok = false; return fallback( material, target ); }
    },
    dispose() { rt.dispose(); }
  };
}

/** A css colour (as PhET writes it) as sRGB 0..1. */
export const cssSrgb = css => { const c = new Color(); c.setStyle( css ); const o = {}; c.getRGB( o, SRGBColorSpace ); return [ o.r, o.g, o.b ]; };
