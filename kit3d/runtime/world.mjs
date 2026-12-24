// The three.js side of the kit: renderer, camera, lights, token materials, node followers, instancing and line
// helpers, auto quality. World units are CSS pixels of the sim display with the origin at the display centre,
// x right, y up, z towards the viewer. A 2D node's global matrix maps into this space (`follow`), so zoom, resize
// and rotation of the 2D layout move the 3D object with it and the camera never needs the sim's own transform.
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, Group, AmbientLight, DirectionalLight, Color, MeshStandardMaterial,
  InstancedMesh, LineSegments, LineBasicMaterial, BufferGeometry, Float32BufferAttribute, DynamicDrawUsage, Matrix4, Vector3,
  SRGBColorSpace, LinearSRGBColorSpace, NeutralToneMapping, PCFShadowMap, DoubleSide, MeshBasicMaterial, WebGLRenderTarget
} from 'three';

/**
 * The CSS text of a colour value: a string as is, a scenery `Color` (or anything with `toCSS()`) through toCSS. Anything else is null.
 * @param {any} v @returns {string|null}
 */
export function cssTextOf( v ) {
  if ( typeof v === 'string' ) { return v.trim(); }
  if ( v && typeof v === 'object' && typeof v.toCSS === 'function' ) { const t = v.toCSS(); return typeof t === 'string' ? t.trim() : null; }
  return null;
}

/**
 * A three.js Color out of what a scene or the sim holds as a colour: CSS text, a scenery `Color` (it has `toCSS()`; its `toString()` is
 * not CSS) or an object with numeric r, g, b (0..255). Anything else gives `fallback` without calling three.js, so no "Unknown color"
 * warning is logged on every frame.
 * @param {string|{ toCSS?: () => string, r?: number, g?: number, b?: number }} css @param {Color} fallback
 */
export function parseCssColor( css, fallback ) {
  try {
    const c = new Color();
    const text = cssTextOf( css );
    if ( text === null ) {
      if ( css && typeof css === 'object' && [ css.r, css.g, css.b ].every( n => typeof n === 'number' && Number.isFinite( n ) ) ) { return c.setRGB( css.r / 255, css.g / 255, css.b / 255, SRGBColorSpace ); }
      return fallback;
    }
    // scenery colors arrive as functional notation with 3 or 4 numbers, as a 6-digit hex string or as a name
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec( text );
    if ( m ) { c.setRGB( Number( m[ 1 ] ) / 255, Number( m[ 2 ] ) / 255, Number( m[ 3 ] ) / 255, SRGBColorSpace ); return c; }
    if ( !/^(#[0-9a-f]{3,8}|[a-z]+)$/i.test( text ) ) { return fallback; }
    c.set( text );
    return c;
  }
  catch { return fallback; }
}

/**
 * @param {{ tokens: any, webgl?: boolean, minPixelRatio?: number }} o - tokens: { scene, physics, canvas, ... } (theme/tokens.json `sim` group);
 *   minPixelRatio: the scene's floor (truth `quality.minPixelRatio`): the auto quality never draws below it (capped by the start ratio)
 * @returns {object} world; throws when WebGL is not available (the caller falls back to 2D)
 */
/**
 * World px (css px at the z = 0 plane) around the world origin that the perspective camera's far plane always reaches (round 14): the
 * scenes' studio backdrops are BackSide spheres of radius 9000 centred there (kit3d/AGENTS.md 「장면 모듈」).
 */
export const BACKDROP_RADIUS = 9000;

export function createWorld( { tokens, minPixelRatio = null } ) {
  const S = tokens.scene;
  // probe first: three.js logs a console error when it cannot get a context, and "no WebGL" must be a quiet fallback
  const probe = document.createElement( 'canvas' );
  const probeGl = probe.getContext( 'webgl2' ) || probe.getContext( 'webgl' );
  if ( !probeGl ) { throw new Error( 'no WebGL context' ); }
  const loser = probeGl.getExtension( 'WEBGL_lose_context' );
  if ( loser ) { loser.loseContext(); } // the probe context is not kept
  const renderer = new WebGLRenderer( { antialias: true, alpha: false, powerPreference: 'high-performance' } );
  if ( !renderer.getContext() ) { throw new Error( 'no WebGL context' ); }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = S.light.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute( 'data-bsshs-kit', 'canvas' );
  canvas.setAttribute( 'aria-hidden', 'true' );

  const scene = new Scene();
  const root = new Group(); // everything a scene draws; nothing else is ever reported as "moving scene object"
  root.name = 'bsshs-root';
  scene.add( root );

  const ambient = new AmbientLight( new Color( S.light.ambient.color ), S.light.ambient.intensity );
  const key = new DirectionalLight( new Color( S.light.key.color ), S.light.key.intensity );
  key.position.set( S.light.key.x, S.light.key.y, S.light.key.z ).multiplyScalar( 600 );
  key.castShadow = true;
  const fill = new DirectionalLight( new Color( S.light.fill.color ), S.light.fill.intensity );
  fill.position.set( S.light.fill.x, S.light.fill.y, S.light.fill.z ).multiplyScalar( 600 );
  scene.add( ambient, key, fill );

  const mat = ( m, extra = {} ) => new MeshStandardMaterial( { color: new Color( m.color ), roughness: m.roughness, metalness: m.metalness, ...extra } );
  const materials = {
    metal: mat( S.material.metal ),
    plastic: mat( S.material.plastic ),
    glass: mat( S.material.glass, { transparent: true, opacity: S.material.glass.opacity, side: DoubleSide, depthWrite: false } ),
    rubber: mat( S.material.rubber ),
    emissive: new MeshStandardMaterial( { color: new Color( S.material.emissive.color ), emissive: new Color( S.material.emissive.color ), emissiveIntensity: S.material.emissive.intensity } ),
    /** A plastic-like material of a physics token (`sim.physics.copper`, ...). @param {string} name */
    physics: name => {
      if ( !( name in tokens.physics ) ) { throw new Error( `unknown physics token ${name}` ); }
      return mat( { color: tokens.physics[ name ], roughness: S.material.plastic.roughness, metalness: S.material.plastic.metalness } );
    }
  };

  // ---- cameras ----------------------------------------------------------------------------------------------------
  const persp = new PerspectiveCamera( S.view.fov, 1, 1, 10000 );
  const ortho = new OrthographicCamera( -1, 1, 1, -1, -5000, 5000 );
  const view = { W: 1, H: 1, left: 0, top: 0, projection: 'perspective', yaw: 0, pitch: 0, zoom: 1, targetX: 0, targetY: 0, orbiting: false };
  let camera = persp;

  const quality = {
    level: 0, pixelRatio: Math.min( window.devicePixelRatio || 1, S.quality.maxPixelRatio ), shadows: true, detail: 1,
    forcedCostMs: 0, frameMs: 0, history: []
  };
  const LEVELS = [
    { scale: 1, shadows: true, detail: 1 }, { scale: 0.85, shadows: true, detail: 0.75 }, { scale: 0.7, shadows: false, detail: 0.5 },
    { scale: 0.55, shadows: false, detail: 0.35 }, { scale: 0.4, shadows: false, detail: 0.2 }
  ];
  const basePixelRatio = quality.pixelRatio;
  const applyQuality = () => {
    const L = LEVELS[ quality.level ];
    // a cheap scene that copies PhET's thin line art sets a floor (truth quality.minPixelRatio): shadows and detail still step down, the
    // sharpness does not (never above the start ratio: the floor does not sharpen a display the token cap already limits)
    const floor = Math.max( S.quality.minPixelRatio * 0.5, minPixelRatio === null ? 0 : Math.min( basePixelRatio, minPixelRatio ) );
    quality.pixelRatio = Math.max( floor, Math.min( basePixelRatio, basePixelRatio * L.scale ) );
    quality.shadows = L.shadows;
    quality.detail = L.detail;
    renderer.setPixelRatio( quality.pixelRatio );
    renderer.shadowMap.enabled = L.shadows;
    key.castShadow = L.shadows;
    sizeKey = '';
  };
  let sizeKey = '';

  /** Match the canvas to the display rectangle; recomputes the cameras (resize, zoom of the page, phone rotation). */
  function setViewport( rect ) {
    const W = Math.max( 1, Math.round( rect.width ) ), H = Math.max( 1, Math.round( rect.height ) );
    const k = `${W}x${H}@${quality.pixelRatio}`;
    view.left = rect.left; view.top = rect.top;
    if ( k === sizeKey && view.W === W && view.H === H ) { return; }
    sizeKey = k; view.W = W; view.H = H;
    renderer.setSize( W, H, false );
  }

  /** The key light's shadow frustum covers the display area; every camera branch sizes it (also the orthographic one). */
  function sizeShadow() {
    const { W, H } = view;
    key.shadow.mapSize.set( S.quality.shadowMapSize, S.quality.shadowMapSize );
    key.shadow.camera.left = -W; key.shadow.camera.right = W; key.shadow.camera.top = H; key.shadow.camera.bottom = -H;
    key.shadow.camera.near = 1; key.shadow.camera.far = 3000; key.shadow.camera.updateProjectionMatrix();
  }

  function placeCamera() {
    const { W, H } = view;
    if ( view.projection === 'ortho' && !view.orbiting ) {
      ortho.left = -W / 2; ortho.right = W / 2; ortho.top = H / 2; ortho.bottom = -H / 2; ortho.position.set( 0, 0, 1000 ); ortho.lookAt( 0, 0, 0 );
      ortho.updateProjectionMatrix(); ortho.updateMatrixWorld(); camera = ortho; // matrixWorld(+Inverse) of this frame: afterCamera projects with it
      sizeShadow();
      return;
    }
    const fov = view.orbiting ? S.view.orbitFov : S.view.fov;
    const D = H / ( 2 * Math.tan( fov * Math.PI / 360 ) ); // distance at which the z=0 plane is exactly 1 world unit per CSS px
    persp.fov = fov; persp.aspect = W / H; persp.near = D * 0.03; persp.far = D * 12; // near 3% of D: at the closest allowed orbit (zoom 0.45, yaw 1.35) scene parts pass within 5% of D
    const dist = D * view.zoom, cp = Math.cos( view.pitch );
    persp.position.set( view.targetX + dist * Math.sin( view.yaw ) * cp, view.targetY + dist * Math.sin( view.pitch ), dist * Math.cos( view.yaw ) * cp );
    persp.lookAt( view.targetX, view.targetY, 0 ); // targetX/targetY: world point the orbit turns around (0, 0 = the display centre; a scene may centre its apparatus)
    // round 14: the far plane also reaches everything within BACKDROP_RADIUS of the world origin (the scenes' studio sky spheres, radius 9000):
    // far = 12 D alone cut the back of the sphere on a display under ~350 px high (568x320 「고정」: D 753, far 9032 < 753 + 9000), and the
    // display showed the sphere's faceted rim with the clear colour around it (gravity-force-lab-basics, gases-intro); 667x375 had D 882
    persp.far = Math.max( persp.far, persp.position.length() + BACKDROP_RADIUS * 1.02 );
    persp.updateProjectionMatrix(); persp.updateMatrixWorld(); camera = persp; // matrixWorld(+Inverse) now, not at render: afterCamera projects with it
    sizeShadow();
  }

  // ---- followers: a 2D node's matrix drives a 3D object -----------------------------------------------------------
  /** @type {{ obj: any, node: any, z: number }[]} */
  const followers = [];
  const tmp = new Matrix4();
  function updateFollowers() {
    const { W, H } = view;
    for ( const f of followers ) {
      const G = f.node.getLocalToGlobalMatrix();
      const s = Math.hypot( G.m00(), G.m10() ) || 1;
      // node-local (x right, y down, z toward viewer, scaled by s) -> world (centre origin, y up)
      tmp.set( G.m00(), G.m01(), 0, G.m02() - W / 2,
               -G.m10(), -G.m11(), 0, -( G.m12() - H / 2 ),
               0, 0, s, f.z,
               0, 0, 0, 1 );
      f.obj.matrixAutoUpdate = false;
      f.obj.matrix.copy( tmp );
      f.obj.matrixWorldNeedsUpdate = true;
    }
  }

  const v3 = new Vector3();
  /** Client pixel of a world point under the current camera. @param {Vector3} p */
  function project( p ) {
    camera.updateMatrixWorld();
    v3.copy( p ).project( camera );
    return { x: view.left + ( v3.x + 1 ) / 2 * view.W, y: view.top + ( 1 - v3.y ) / 2 * view.H };
  }

  // ---- instancing and lines ---------------------------------------------------------------------------------------
  const scratch = new Matrix4();
  /** InstancedMesh with frustumCulled=false (its bounding sphere is the one of the single geometry, so culling would hide instances). */
  function instances( geometry, material, max ) {
    const m = new InstancedMesh( geometry, material, max );
    m.frustumCulled = false;
    m.instanceMatrix.setUsage( DynamicDrawUsage );
    m.count = 0;
    return m;
  }
  /** @param {InstancedMesh} m @param {number} i */
  function setInstance( m, i, x, y, z, sx = 1, sy = sx, sz = sx ) {
    scratch.makeScale( sx, sy, sz ).setPosition( x, y, z );
    m.setMatrixAt( i, scratch ); m.instanceMatrix.needsUpdate = true;
  }
  /** One LineSegments object for many segments: call begin(), segment()..., end() per frame. */
  function lineBatch( maxSegments, colorHex ) {
    const pos = new Float32Array( maxSegments * 6 );
    const geo = new BufferGeometry();
    geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ).setUsage( DynamicDrawUsage ) );
    const lines = new LineSegments( geo, new LineBasicMaterial( { color: new Color( colorHex ) } ) );
    lines.frustumCulled = false;
    let n = 0;
    return {
      object: lines,
      begin() { n = 0; },
      segment( ax, ay, az, bx, by, bz ) { if ( n >= maxSegments ) { return; } pos.set( [ ax, ay, az, bx, by, bz ], n * 6 ); n++; },
      end() { geo.setDrawRange( 0, n * 2 ); geo.attributes.position.needsUpdate = true; },
      get count() { return n; }
    };
  }

  // ---- id buffer (checks and kit.idRender) ------------------------------------------------------------------------------------
  /**
   * Which object is SEEN at each cell of a grid over the canvas: the `meshes` are drawn flat-coloured by `idOf(mesh)`
   * (1..255, 0 = nothing) into a small target, depth-tested against each other and against nothing else (everything that
   * is not in `meshes` is hidden for this one pass). Rows run top to bottom. Used by the checks (pickMap, pickArea) and by scenes
   * (kit.idRender / kit.idAt, e.g. in afterCamera): it leaves the renderer, the camera, the clear colour and the shadow map as it found them.
   * @param {any[]} meshes @param {(m: any) => number} idOf @param {number} step - css px per cell
   */
  const planeIds = new WeakMap();
  let nextPlane = 0;
  const planeKey = ( planes, inter ) => `${inter ? 'i' : 'u'}:${planes.map( q => { if ( !planeIds.has( q ) ) { planeIds.set( q, ++nextPlane ); } return planeIds.get( q ); } ).join( ',' )}`;
  // fine: samples per cell side (1 = one sample at each cell; k = the cell is the OR of k x k samples, its id the most frequent non-empty one,
  // so a part thinner than a cell still marks the cells it crosses)
  // region (client px { left, top, right, bottom }, optional): only the cells of the full grid that this box touches are drawn and read
  // (the camera's view offset picks that window of the same projection: the cells are the very cells of a full-canvas pass); the map's
  // left / top / cols / rows then describe that window. A region off the canvas gives null.
  function idBuffer( meshes, idOf, step, fine = 1, region = null ) {
    const allCols = Math.max( 1, Math.ceil( view.W / step ) ), allRows = Math.max( 1, Math.ceil( view.H / step ) );
    const cw = view.W / allCols, ch = view.H / allRows;
    let i0 = 0, j0 = 0, cols = allCols, rows = allRows;
    if ( region ) {
      i0 = Math.max( 0, Math.floor( ( region.left - view.left ) / cw ) ); j0 = Math.max( 0, Math.floor( ( region.top - view.top ) / ch ) );
      const i1 = Math.min( allCols, Math.ceil( ( region.right - view.left ) / cw ) ), j1 = Math.min( allRows, Math.ceil( ( region.bottom - view.top ) / ch ) );
      if ( !( i1 > i0 && j1 > j0 ) ) { return null; }
      cols = i1 - i0; rows = j1 - j0;
    }
    const k = Math.max( 1, Math.round( fine ) ), fc = cols * k, fr = rows * k;
    const rt = new WebGLRenderTarget( fc, fr, { depthBuffer: true } );
    const chosen = new Set( meshes );
    const mats = new Map();
    const saved = [];
    scene.traverse( o => {
      if ( chosen.has( o ) ) {
        const id = idOf( o );
        // a mesh clipped by its material's planes (a trajectory drawn up to the projectile) is picked as drawn: the id material takes the
        // same planes (one id material per id and plane set; the planes are the mesh's own objects, so a moving plane is followed)
        const real = Array.isArray( o.material ) ? o.material[ 0 ] : o.material;
        const planes = real && Array.isArray( real.clippingPlanes ) && real.clippingPlanes.length ? real.clippingPlanes : null;
        const key = planes ? `${id}|${planeKey( planes, real.clipIntersection )}` : `${id}`;
        if ( !mats.has( key ) ) {
          mats.set( key, new MeshBasicMaterial( { color: new Color().setRGB( id / 255, 0, 0, LinearSRGBColorSpace ), toneMapped: false, side: DoubleSide,
            ...( planes ? { clippingPlanes: planes, clipIntersection: !!real.clipIntersection } : {} ) } ) );
        }
        saved.push( [ o, o.material, o.visible ] ); o.material = mats.get( key );
      }
      else if ( o.isMesh || o.isSprite || o.isLine || o.isPoints ) { saved.push( [ o, o.material, o.visible ] ); o.visible = false; }
    } );
    const clear = renderer.getClearColor( new Color() ), clearAlpha = renderer.getClearAlpha(), bg = scene.background, env = scene.environment;
    scene.background = null; scene.environment = null;
    // no shadow pass for the id pass: it would draw the shadow map from the id scene (only `meshes` visible) and use up a scene's pending
    // shadowMap.needsUpdate (autoUpdate off), so the next frame for the user would keep the wrong shadows
    const sm = renderer.shadowMap, smAuto = sm.autoUpdate, smNeeds = sm.needsUpdate;
    sm.autoUpdate = false; sm.needsUpdate = false;
    renderer.setClearColor( new Color().setRGB( 0, 0, 0, LinearSRGBColorSpace ), 1 ); // id 0 = nothing
    renderer.setRenderTarget( rt );
    root.updateMatrixWorld( true );
    // a region: the same projection, its window only (the aspect stays the camera's own: setViewOffset would set it to the grid's)
    // (the kit's cameras carry no view offset of their own: scenes read kit.camera, they do not move it)
    const windowed = !!region && ( cols !== allCols || rows !== allRows ), aspectWas = camera.aspect;
    if ( windowed ) {
      camera.setViewOffset( allCols * k, allRows * k, i0 * k, j0 * k, fc, fr );
      if ( camera.isPerspectiveCamera ) { camera.aspect = aspectWas; camera.updateProjectionMatrix(); }
    }
    try { renderer.render( scene, camera ); }
    finally { if ( windowed ) { camera.clearViewOffset(); } }
    const px = new Uint8Array( fc * fr * 4 );
    renderer.readRenderTargetPixels( rt, 0, 0, fc, fr, px );
    renderer.setRenderTarget( null );
    renderer.setClearColor( clear, clearAlpha ); scene.background = bg; scene.environment = env;
    sm.autoUpdate = smAuto; sm.needsUpdate = smNeeds;
    for ( const [ o, m, v ] of saved ) { o.material = m; o.visible = v; }
    for ( const m of mats.values() ) { m.dispose(); }
    rt.dispose();
    const ids = new Uint8Array( cols * rows );
    if ( k === 1 ) { for ( let j = 0; j < rows; j++ ) { for ( let i = 0; i < cols; i++ ) { ids[ j * cols + i ] = px[ ( ( rows - 1 - j ) * cols + i ) * 4 ]; } } }
    else {
      const count = new Map();
      for ( let j = 0; j < rows; j++ ) {
        for ( let i = 0; i < cols; i++ ) {
          count.clear();
          let best = 0, most = 0;
          for ( let b = 0; b < k; b++ ) {
            const row = fr - 1 - ( j * k + b );
            for ( let a = 0; a < k; a++ ) {
              const v = px[ ( row * fc + i * k + a ) * 4 ];
              if ( v ) { const n = ( count.get( v ) || 0 ) + 1; count.set( v, n ); if ( n > most ) { most = n; best = v; } }
            }
          }
          ids[ j * cols + i ] = best;
        }
      }
    }
    return { cols, rows, cw, ch, left: view.left + i0 * cw, top: view.top + j0 * ch, ids };
  }

  // ---- auto quality ----------------------------------------------------------------------------------------------
  /**
   * Feeds one frame interval (ms). Degrades one level after `slowFramesToDegrade` slow frames in a row. The renderer takes the new level at
   * the START of the next render, not here: noteFrame runs after the frame was drawn, and setPixelRatio resizes (clears) the drawing buffer,
   * which would show one all-black frame (a second or more on a slow machine) before the next render.
   */
  let slow = 0;
  let pendingLevel = false;
  function noteFrame( dtMs ) {
    quality.frameMs = quality.frameMs ? quality.frameMs * 0.9 + dtMs * 0.1 : dtMs;
    slow = dtMs > S.quality.frameBudgetMs ? slow + 1 : 0;
    if ( slow >= S.quality.slowFramesToDegrade && quality.level < LEVELS.length - 1 ) { quality.level++; slow = 0; pendingLevel = true; return true; }
    return false;
  }
  /** Back to the start level (full detail): a check that forces slow frames starts from the same level whatever the machine load did before. */
  function resetQuality() { quality.level = 0; slow = 0; quality.frameMs = 0; quality.history.length = 0; pendingLevel = false; applyQuality(); }
  applyQuality();

  return {
    renderer, canvas, scene, root, materials, quality, resetQuality, view, followers, project,
    lights: Object.freeze( { ambient, key, fill } ), instances, setInstance, lineBatch, noteFrame, idBuffer,
    get camera() { return camera; },
    setViewport, placeCamera, updateFollowers,
    /** @param {any} obj @param {any} node @param {{ z?: number }} [o] - z: extra offset toward the viewer in world units (the object floats above the node's plane) */
    follow( obj, node, o = {} ) { followers.push( { obj, node, z: o.z || 0 } ); root.add( obj ); return obj; },
    unfollow( obj ) { const i = followers.findIndex( f => f.obj === obj ); if ( i >= 0 ) { followers.splice( i, 1 ); } },
    /** Compiles the shader programs of what the scene holds now, so the first visible frame does not stall. Never throws. */
    precompile() { try { renderer.compile( scene, camera ); } catch { /* the first render compiles them anyway */ } },
    setClear( color ) { renderer.setClearColor( color, 1 ); },
    render() {
      if ( pendingLevel ) { pendingLevel = false; applyQuality(); } // the level noteFrame chose, applied right before drawing (no cleared buffer on screen)
      if ( quality.forcedCostMs ) { const t = performance.now(); while ( performance.now() - t < quality.forcedCostMs ) { /* test hook: burn frame time */ } }
      renderer.render( scene, camera );
    },
    dispose() {
      scene.traverse( o => { if ( o.geometry ) { o.geometry.dispose(); } } );
      for ( const m of Object.values( materials ) ) { if ( m && m.dispose ) { m.dispose(); } }
      renderer.dispose();
    }
  };
}
