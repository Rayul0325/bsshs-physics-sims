// keplers-laws: the sun and the planet as spheres in space, seen straight down on the orbital plane (orthographic 「고정」 only:
// rotation is off on every screen, see truth.json orbitReason). World units are CSS px of the PhET display; the sun and the planet
// follow their 2D BodyNodes (kit.follow: the model position through PhET's own transform). The scene never writes the model.
// What carries physics: body positions (BodyNode), body radii (derive.bodyViewRadius: the radius BodyNode draws; a display size,
// 「개념도」), body colours (the model's colorProperty), the lit side of the planet (a light at the sun). The orbit ellipse, swept-area
// sectors, axes, foci and markers are PhET's own drawings copied 1:1 into the 3D layer under the spheres (mirror.mjs); text, panels,
// graphs, vectors, the period timer and the velocity handle stay PhET 2D on top.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshBasicMaterial, SphereGeometry, BufferGeometry, BufferAttribute,
  Points, PointsMaterial, CanvasTexture, SRGBColorSpace, NoColorSpace, PointLight, Sprite, SpriteMaterial
} from 'three';
import { bodyViewRadius } from './derive.mjs';
import { createMirror } from './mirror.mjs';

// No grab ring: PhET's 2D planet is the dot and its cueing arrows only. PhET's own grab margin (BodyNode mouseArea = touchArea =
// circle of radius + 10) is declared to V15 as truth.json objects[planet].grabMargin "phet-dilation" (measured by the kit).
const SKY_R = 3500;      // star sphere radius (world px), inside the orthographic depth range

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
  const lerp = ( a, b, t ) => a + ( b - a ) * t;
  const base = ( x, y, z ) => {
    const xi = Math.floor( x ), yi = Math.floor( y ), zi = Math.floor( z ), xf = s( x - xi ), yf = s( y - yi ), zf = s( z - zi );
    return lerp( lerp( lerp( h( xi, yi, zi ), h( xi + 1, yi, zi ), xf ), lerp( h( xi, yi + 1, zi ), h( xi + 1, yi + 1, zi ), xf ), yf ),
      lerp( lerp( h( xi, yi, zi + 1 ), h( xi + 1, yi, zi + 1 ), xf ), lerp( h( xi, yi + 1, zi + 1 ), h( xi + 1, yi + 1, zi + 1 ), xf ), yf ), zf );
  };
  return ( x, y, z, oct = 4 ) => { let sum = 0, amp = 0.5, f = 1, norm = 0; for ( let o = 0; o < oct; o++ ) { sum += amp * base( x * f, y * f, z * f ); norm += amp; amp *= 0.5; f *= 2.03; } return sum / norm; };
}

const canvas = ( w, h ) => { const c = document.createElement( 'canvas' ); c.width = w; c.height = h; return c; };

export default {
  create( kit ) {
    const T = kit.tokens, C = s => new Color( s );
    const col = { starWhite: C( T.textOnDark ), starWarm: C( T.physics.light ), starBlue: C( T.physics.electron ) };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const detail = kit.quality.detail;
    const isHidden = n => kit.isHidden( n ); // the kit hides this 2D node (a hide row): the mirror copies exactly those paints
    const sunNode = kit.node( 'sun' ), planetNode = kit.node( 'planet' ), cueNode = kit.node( 'cue' ), viewNode = kit.node( 'view' );
    const orbitLayer = kit.node( 'orbitLayer' ), ellipseNode = kit.node( 'ellipse' ), sectorsNode = kit.node( 'sectors' );
    const white = new Color( 1, 1, 1 ), black = new Color( 0, 0, 0 );

    // ---- light: the planet is lit by the sun (a light at the sun's centre, in the orbital plane, no fall-off), a faint fill from
    // the viewer keeps its night side readable; the kit's studio rig is turned down and restored on dispose
    const L0 = kit.lights;
    const saved = [ [ L0.ambient, L0.ambient.intensity ], [ L0.key, L0.key.intensity ], [ L0.fill, L0.fill.intensity ] ];
    const keyShadow = L0.key.castShadow;
    L0.key.castShadow = false;
    L0.ambient.intensity *= 0.35; L0.key.intensity *= 0.06; L0.fill.intensity *= 0.12;
    const sunLight = new PointLight( white, 5.5, 0, 0 );
    kit.add( sunLight );

    // ---- star field: points on a far sphere, drawn first (decoration, not data) -----------------------------------------------
    const sky = new Group(); sky.userData.noPick = true; kit.add( sky );
    // round, soft-edged star dots (point sprites are squares without a map; on a phone's high pixel ratio they show as squares)
    const dotCanvas = canvas( 32, 32 );
    { const g = dotCanvas.getContext( '2d' ), gr = g.createRadialGradient( 16, 16, 0, 16, 16, 16 ); gr.addColorStop( 0, 'white' ); gr.addColorStop( 0.45, 'white' ); gr.addColorStop( 1, 'transparent' ); g.fillStyle = gr; g.fillRect( 0, 0, 32, 32 ); }
    const dotTex = own( new CanvasTexture( dotCanvas ) );
    {
      const rnd = mulberry32( 1609 );
      const layers = [ { n: Math.round( 6000 * ( 0.4 + 0.6 * detail ) ), size: 1.1, a: 0.55 }, { n: Math.round( 900 * ( 0.5 + 0.5 * detail ) ), size: 1.8, a: 0.8 }, { n: 90, size: 2.5, a: 0.95 } ];
      for ( const ly of layers ) {
        const pos = new Float32Array( ly.n * 3 ), cl = new Float32Array( ly.n * 3 ), tint = new Color();
        for ( let i = 0; i < ly.n; i++ ) {
          let z = rnd() * 2 - 1;
          const phi = rnd() * Math.PI * 2;
          if ( ly.size < 1.5 && rnd() < 0.35 ) { z = ( rnd() - 0.5 ) * 0.22; } // a faint band (the galactic plane seen edge-on)
          const r = Math.sqrt( 1 - z * z ), x = r * Math.cos( phi ), y = r * Math.sin( phi );
          const ty = y * Math.cos( 0.7 ) - z * Math.sin( 0.7 ), tz = y * Math.sin( 0.7 ) + z * Math.cos( 0.7 );
          pos.set( [ x * SKY_R, ty * SKY_R, tz * SKY_R ], i * 3 );
          const k = rnd();
          tint.copy( k < 0.1 ? col.starWarm : k < 0.2 ? col.starBlue : col.starWhite ).lerp( col.starWhite, 0.6 ).multiplyScalar( ly.a * ( 0.3 + 0.7 * rnd() ) );
          cl.set( [ tint.r, tint.g, tint.b ], i * 3 );
        }
        const g = own( new BufferGeometry() );
        g.setAttribute( 'position', new BufferAttribute( pos, 3 ) ); g.setAttribute( 'color', new BufferAttribute( cl, 3 ) );
        const pts = new Points( g, own( new PointsMaterial( { size: ly.size * 1.6 * Math.min( 2, kit.renderer.getPixelRatio() ), map: dotTex, transparent: true, sizeAttenuation: false, vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
        pts.renderOrder = -10; pts.frustumCulled = false; pts.userData.noPick = true; sky.add( pts );
      }
    }

    // ---- sun: a self-luminous sphere. The camera never turns, so the visible hemisphere is fixed: its texture is mapped straight
    // down (planar u, v from x, y) and carries limb darkening I(mu) = 1 - 0.6 (1 - mu) and a granulation pattern, tinted from the
    // model colour (white-hot centre, model colour, darker limb: the order of PhET's own sphere shading, white - colour - black)
    const SEG = Math.round( 32 + 32 * detail );
    const sunGeo = own( new SphereGeometry( 1, SEG, Math.round( SEG * 0.7 ) ) );
    { const p = sunGeo.attributes.position, uv = sunGeo.attributes.uv; for ( let i = 0; i < p.count; i++ ) { uv.setXY( i, p.getX( i ) * 0.5 + 0.5, p.getY( i ) * 0.5 + 0.5 ); } }
    const sunCanvas = canvas( 256, 256 ), sunTex = own( new CanvasTexture( sunCanvas ) ); sunTex.colorSpace = SRGBColorSpace; sunTex.anisotropy = 4;
    const granule = makeNoise( 77 );
    const paintSun = c => {
      const W = 256, g = sunCanvas.getContext( '2d' ), img = g.createImageData( W, W ), tmp = new Color(), hot = c.clone().lerp( white, 0.55 ), limb = c.clone().lerp( black, 0.45 );
      for ( let j = 0; j < W; j++ ) {
        for ( let i = 0; i < W; i++ ) {
          const x = ( i + 0.5 ) / W * 2 - 1, y = 1 - ( j + 0.5 ) / W * 2, rho2 = x * x + y * y;
          const mu = Math.sqrt( Math.max( 0, 1 - Math.min( 1, rho2 ) ) );
          const I = 1 - 0.6 * ( 1 - mu );
          const gr = granule( x * 9, y * 9, 0.5, 3 ), cells = 0.88 + 0.24 * gr;
          if ( mu > 0.5 ) { tmp.copy( c ).lerp( hot, ( mu - 0.5 ) * 2 ); } else { tmp.copy( limb ).lerp( c, mu * 2 ); }
          tmp.multiplyScalar( I * cells );
          const o = ( j * W + i ) * 4;
          const sr = tmp.clone().convertLinearToSRGB();
          img.data[ o ] = Math.min( 255, Math.round( sr.r * 255 ) ); img.data[ o + 1 ] = Math.min( 255, Math.round( sr.g * 255 ) ); img.data[ o + 2 ] = Math.min( 255, Math.round( sr.b * 255 ) ); img.data[ o + 3 ] = 255;
        }
      }
      g.putImageData( img, 0, 0 );
      sunTex.needsUpdate = true;
    };
    const sunMat = own( new MeshBasicMaterial( { map: sunTex, toneMapped: false } ) );
    const sunHolder = new Group(); sunHolder.name = 'sun'; kit.follow( sunHolder, 'sun' );
    const sunFlip = new Group(); sunFlip.scale.y = -1; sunHolder.add( sunFlip ); // y up inside (the node's local y points down)
    const sunSphere = new Mesh( sunGeo, sunMat ); sunSphere.name = 'sunSphere'; sunFlip.add( sunSphere );
    // corona: a soft glow in the model colour, BEHIND the copied orbit drawings (they write depth), so it never tints them
    const glowCanvas = canvas( 128, 128 ), glowTex = own( new CanvasTexture( glowCanvas ) ); glowTex.colorSpace = SRGBColorSpace;
    const paintGlow = c => {
      const g = glowCanvas.getContext( '2d' ), gr = g.createRadialGradient( 64, 64, 0, 64, 64, 64 );
      const css = a => `rgba(${Math.round( c.clone().convertLinearToSRGB().r * 255 )}, ${Math.round( c.clone().convertLinearToSRGB().g * 255 )}, ${Math.round( c.clone().convertLinearToSRGB().b * 255 )}, ${a})`;
      g.clearRect( 0, 0, 128, 128 );
      gr.addColorStop( 0, css( 0.55 ) ); gr.addColorStop( 0.3, css( 0.42 ) ); gr.addColorStop( 0.45, css( 0.16 ) ); gr.addColorStop( 0.7, css( 0.05 ) ); gr.addColorStop( 1, css( 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, 128, 128 );
      glowTex.needsUpdate = true;
    };
    const glow = new Sprite( own( new SpriteMaterial( { map: glowTex, transparent: true, depthWrite: false, depthTest: true, toneMapped: false } ) ) );
    glow.userData.noPick = true; glow.renderOrder = -6; sunFlip.add( glow );
    let sunDiameter = 0;
    kit.register( 'sun', sunHolder, { anchor: [ 0, 0, 0 ], value: () => sunDiameter } );
    kit.register( 'sunShown', sunHolder, { anchor: [ 0, 0, 0 ] } );

    // ---- planet: a sphere with a seeded mottled surface multiplied by the model colour, lit from the sun -----------------------
    const planetGeo = own( new SphereGeometry( 1, SEG, Math.round( SEG * 0.7 ) ) );
    planetGeo.rotateX( Math.PI / 2 ); // pole toward the viewer: we look down on the orbital plane
    const planetTex = ( () => {
      const noise = makeNoise( 31 ), W = 256, H = 128, c = canvas( W, H ), g = c.getContext( '2d' ), img = g.createImageData( W, H );
      for ( let j = 0; j < H; j++ ) {
        const lat = ( 0.5 - ( j + 0.5 ) / H ) * Math.PI, cl = Math.cos( lat ), sl = Math.sin( lat );
        for ( let i = 0; i < W; i++ ) {
          const lon = ( ( i + 0.5 ) / W ) * Math.PI * 2, x = cl * Math.cos( lon ), y = cl * Math.sin( lon ), z = sl;
          const big = noise( x * 1.8, y * 1.8, z * 1.8, 5 ), fine = noise( x * 8, y * 8, z * 8 + 3, 3 );
          const land = big > 0.52 ? 0.12 * Math.min( 1, ( big - 0.52 ) * 8 ) : 0;
          const v = Math.min( 1, Math.max( 0, 0.8 - land + 0.08 * ( fine - 0.5 ) + 0.05 * Math.sin( lat * 6 + 4 * big ) ) );
          const o = ( j * W + i ) * 4; img.data[ o ] = img.data[ o + 1 ] = img.data[ o + 2 ] = Math.round( v * 255 ); img.data[ o + 3 ] = 255;
        }
      }
      g.putImageData( img, 0, 0 );
      const t = own( new CanvasTexture( c ) ); t.colorSpace = NoColorSpace; t.anisotropy = 4;
      return t;
    } )();
    const planetMat = own( new MeshStandardMaterial( { map: planetTex, roughness: 0.78, metalness: 0 } ) );
    const planetHolder = new Group(); planetHolder.name = 'planet'; kit.follow( planetHolder, 'planet' );
    const planetFlip = new Group(); planetFlip.scale.y = -1; planetHolder.add( planetFlip );
    const planetSphere = new Mesh( planetGeo, planetMat ); planetSphere.name = 'planetSphere'; planetFlip.add( planetSphere );
    // cueing arrows (PhET draws them around the planet until the first interaction): PhET's own arrow shape, copied; they are part
    // of the planet PhET drags (its CueingArrowsNode child), so the copies count as the planet's seen cells (pickable)
    const cueGroup = new Group(); cueGroup.name = 'cueArrows'; planetHolder.add( cueGroup );
    const cueMirror = createMirror( { rootNode: cueNode, frameNode: planetNode, group: cueGroup, isHidden, renderOrder: 2, pickable: true } );
    let planetX = 0, planetR = 1;
    kit.register( 'planet', planetHolder, { anchor: [ 0, 0, 0 ], draggable: true, node: 'planet', value: () => planetX } );
    kit.register( 'planetShown', planetHolder, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'cueArrows', cueGroup, { anchor: [ 0, 0, 0 ] } );

    // ---- PhET's orbit layer (ellipse, sectors, axes, foci, markers, target orbit, distance arrows) copied under the spheres --------
    const viewRoot = new Group(); viewRoot.name = 'viewFrame'; kit.follow( viewRoot, 'view' );
    const orbitGroup = new Group(); orbitGroup.name = 'orbitArt'; viewRoot.add( orbitGroup );
    const orbitMirror = createMirror( { rootNode: orbitLayer, frameNode: viewNode, group: orbitGroup, isHidden, selfHidden: new Set( [ ellipseNode ] ), renderOrder: -5,
      collectPoints: n => ( n._parents || n.parents || [] )[ 0 ] === sectorsNode, boxNodes: new Set( [ ellipseNode ] ) } );
    kit.register( 'orbitArt', orbitGroup, { anchor: [ 0, 0, 0 ], value: () => orbitMirror.count } );
    // V13 rows for the copies (registered only where truth.json has the row): the sectors' shown flag (its value, the mean drawn
    // sector area in AU^2, is the V14 trend against engine.segmentArea) and the ellipse copy's centre. No box rows against the sector
    // nodes: PhET's area paths report bounds larger than their drawn arcs once the orbit changes (measured: node 172 px wide, sampled
    // shape 76 px), so the node box is not the drawn sector; the drawn geometry is checked by area instead (areas.test.mjs, qa-areas).
    const rowIds = new Set( ( kit.entry.objects || [] ).map( r => r.id ) );
    const viewScale = () => { const g = viewNode.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const span = ( b, axis ) => ( b[ `${axis}1` ] > b[ `${axis}0` ] ? ( b[ `${axis}1` ] - b[ `${axis}0` ] ) * viewScale() : 0 );
    const meanSectorAU2 = () => { const a = orbitMirror.areas(), z = kit.read( 'zoom' ) || 100; return a.length ? a.reduce( ( s, v ) => s + v, 0 ) / a.length / ( z * z ) : 0; };
    const extra = {
      sectorShown: { value: meanSectorAU2 }, // mean drawn sector area in AU^2 (frame px^2 / zoom^2): V14 trend against engine.segmentArea
      ellipseArt: { value: () => span( orbitMirror.boxes().tracked, 'x' ) }
    };
    // a copy group that is shown only while it really draws something of its node (the shown flag of the sector / ellipse rows)
    const sectorGroup = new Group(); sectorGroup.name = 'sectorFlag'; orbitGroup.add( sectorGroup );
    // the ellipse copy's centre (centre of its drawn stroke box, frame px): V13 compares it with the EllipticalOrbitNode's origin
    const ellipseGroup = new Group(); ellipseGroup.name = 'ellipseCentre'; viewRoot.add( ellipseGroup );
    const holderOf = { sectorShown: sectorGroup, ellipseArt: ellipseGroup };
    // every other copied lesson item (axes, string, focal distance, semi-major axis, period tracker, apsis marks): a shown flag (the
    // copy draws something of that node) and its width / height in CSS px from the copy's own triangles, against the hidden node
    const items = [ 'axis', 'semiMinor', 'string', 'focal', 'semiMajor', 'tracker', 'periapsis', 'apoapsis' ].filter( id => kit.node( id ) );
    const itemFlags = {};
    for ( const id of items ) {
      const n = kit.node( id );
      if ( rowIds.has( `${id}Shown` ) ) { itemFlags[ id ] = new Group(); itemFlags[ id ].name = `${id}Flag`; orbitGroup.add( itemFlags[ id ] ); kit.register( `${id}Shown`, itemFlags[ id ], { anchor: [ 0, 0, 0 ] } ); }
      if ( rowIds.has( `${id}W` ) ) { extra[ `${id}W` ] = { value: () => span( orbitMirror.measure( n ), 'x' ) }; }
      if ( rowIds.has( `${id}H` ) ) { extra[ `${id}H` ] = { value: () => span( orbitMirror.measure( n ), 'y' ) }; }
    }
    for ( const [ id, opts ] of Object.entries( extra ) ) {
      if ( rowIds.has( id ) ) { kit.register( id, holderOf[ id ] || orbitGroup, { anchor: [ 0, 0, 0 ], ...opts } ); }
    }
    const shownChain = n => { for ( let a = n; a && a !== viewNode; a = ( a._parents || [] )[ 0 ] ) { if ( !a.visible ) { return false; } } return true; };

    const sunColor = new Color(), planetColor = new Color(), clear = new Color(), wp = new Vector3();
    let sunKey = '', glowKey = '';
    const readColor = ( k, pre, out ) => { const r = k.read( `${pre}R` ), g = k.read( `${pre}G` ), b = k.read( `${pre}B` ); if ( typeof r === 'number' ) { out.setRGB( r / 255, g / 255, b / 255, SRGBColorSpace ); } return out; };

    return {
      update( k ) {
        // projector mode paints the sim white: no star field on a white page
        k.renderer.getClearColor( clear );
        sky.visible = clear.r * 0.2126 + clear.g * 0.7152 + clear.b * 0.0722 < 0.5;
        const zoom = k.read( 'zoom' ) || 100;
        // node units are layout px; both BodyNodes have the view's scale, so lanes in node units are lanes in layout px
        const rs = bodyViewRadius( k.read( 'sunRadius' ) || 0, zoom ), rp = bodyViewRadius( k.read( 'planetRadius' ) || 0, zoom );
        planetR = rp;
        // depth lanes (orthographic: depth never moves anything on screen): planet |z| < rp, the sun right behind it (the model
        // lets the planet be dragged over the sun: they must not pass through each other), the copied orbit drawings behind the sun,
        // the corona behind those
        const zSun = -( rp + 1 + rs ), zOrbit = zSun - rs - 2;
        planetSphere.scale.setScalar( Math.max( rp, 0.01 ) );
        sunSphere.scale.setScalar( Math.max( rs, 0.01 ) ); sunSphere.position.z = zSun;
        glow.scale.setScalar( rs * 3.4 ); glow.position.z = zOrbit - 4;
        orbitGroup.position.z = zOrbit;
        sunDiameter = 2 * rs;
        // colours from the model (PhET's BodyNode main colour)
        readColor( k, 'sun', sunColor ); readColor( k, 'planet', planetColor );
        const sk = sunColor.getHexString();
        if ( sk !== sunKey ) { sunKey = sk; paintSun( sunColor ); }
        if ( sk !== glowKey ) { glowKey = sk; paintGlow( sunColor ); }
        planetMat.color.copy( planetColor );
        // shown exactly when PhET would show the 2D bodies
        sunHolder.visible = sunNode.visible;
        planetHolder.visible = planetNode.visible;
        cueGroup.visible = cueNode.visible;
        // the light sits at the sun's centre in the orbital plane
        sunHolder.getWorldPosition( wp ); sunLight.position.copy( wp );
        planetHolder.getWorldPosition( wp ); sunLight.position.z = wp.z;
        cueMirror.update(); orbitMirror.update();
        sectorGroup.visible = orbitMirror.areas().length > 0;
        for ( const [ id, g ] of Object.entries( itemFlags ) ) { g.visible = orbitMirror.draws( kit.node( id ) ); }
        { const b = orbitMirror.boxes().tracked, has = b.x1 > b.x0; ellipseGroup.visible = has && shownChain( ellipseNode ); if ( has ) { ellipseGroup.position.set( ( b.x0 + b.x1 ) / 2, ( b.y0 + b.y1 ) / 2, zOrbit ); } }
        viewRoot.updateMatrixWorld(); planetHolder.getWorldPosition( wp ); viewRoot.worldToLocal( wp ); planetX = wp.x; // view px
      },
      dispose() {
        L0.ambient.intensity = saved[ 0 ][ 1 ]; L0.key.intensity = saved[ 1 ][ 1 ]; L0.fill.intensity = saved[ 2 ][ 1 ];
        L0.key.castShadow = keyShadow;
        if ( sunLight.parent ) { sunLight.parent.remove( sunLight ); }
        sunLight.dispose();
        cueMirror.dispose(); orbitMirror.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
