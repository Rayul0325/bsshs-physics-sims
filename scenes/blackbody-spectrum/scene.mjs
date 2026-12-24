// blackbody-spectrum in 3D: only the two things that are objects become 3D, the rest of the screen (the spectrum graph with its
// curves, saved curves, axes, zoom buttons and labels, the 청/녹/적 indicators, the temperature text, the thermometer's label marks
// and its slider thumb, the control panel) stays PhET 2D on top of the canvas.
//   - the glowing ball where PhET draws its star: emission colour = the star node's fill, halo radius and opacity = the halo
//     circle's, both computed by PhET's BlackbodyBodyModel from the Planck law and read from the 2D nodes every frame;
//   - a glass thermometer where PhET draws its ThermometerNode: the liquid column from derive.mjs (PhET's own scale, compared with
//     the hidden 2D fluid node by V13), the tick marks from the sim's outline path, the liquid colours from the sim's fluid gradient.
// Read-only: the scene never writes the model. World units are layout pixels; followed frames are flipped to y up.
import {
  Group, Mesh, Color, Vector2, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, SphereGeometry, LatheGeometry,
  TubeGeometry, CatmullRomCurve3, CanvasTexture, SRGBColorSpace, BackSide, FrontSide, PMREMGenerator, BufferAttribute, MathUtils, Sprite, SpriteMaterial
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { thermometerColumn } from './derive.mjs';

const BALL_R = 27;      // ball radius (layout px): between the 2D star's inner (20) and outer (35) radius, clear of the 청/녹/적 circles
const TICK_R = 1.2;     // tick mark thickness (radius of the enamel line, px): PhET strokes them 3 px wide
const ARC = 28;         // points per quarter circle in the lathe profiles

/** A scenery paint (Color, ColorProperty, CSS string, or a gradient's stop `i`) as a three.js Color, or null. */
function paintColor( paint, i = 0 ) {
  let p = paint;
  if ( p && Array.isArray( p.stops ) && p.stops.length ) { p = p.stops[ Math.min( i, p.stops.length - 1 ) ].color; }
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  if ( typeof p === 'string' ) { try { return new Color( p ); } catch ( e ) { return null; } }
  if ( p && typeof p === 'object' && typeof p.r === 'number' && typeof p.g === 'number' && typeof p.b === 'number' ) { return new Color().setRGB( p.r / 255, p.g / 255, p.b / 255, SRGBColorSpace ); }
  return null;
}
/** Alpha of a scenery Color (or ColorProperty), 1 when it has none. */
function paintAlpha( paint ) {
  let p = paint;
  if ( p && typeof p === 'object' && typeof p.link === 'function' && 'value' in p ) { p = p.value; }
  return p && typeof p.a === 'number' ? p.a : 1;
}

const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

/** Points (r, y) of a circle arc of radius `rad` centred on the axis at height `cy`, from angle a0 to a1 (0 = equator, pi/2 = top). */
function arc( rad, cy, a0, a1, n = ARC ) {
  const out = [];
  for ( let i = 0; i <= n; i++ ) { const a = a0 + ( a1 - a0 ) * i / n; out.push( new Vector2( Math.max( 0, rad * Math.cos( a ) ), cy + rad * Math.sin( a ) ) ); }
  return out;
}

/** Lathe profile (y up, bulb centre at 0) of a thermometer wall of bulb radius rb, tube radius rt, straight part up to yStraight, round top. */
function wallProfile( rb, rt, yStraight ) {
  const join = Math.asin( Math.sqrt( rb * rb - rt * rt ) / rb ); // where the bulb circle reaches the tube radius
  return [ ...arc( rb, 0, -Math.PI / 2, join ), ...arc( rt, yStraight, 0, Math.PI / 2 ).slice( 0 ) ];
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      glass: C( T.scene.material.glass.color ), rubber: C( T.scene.material.rubber.color ), metal: C( T.scene.material.metal.color ),
      bottom: C( T.scene.backdrop.bottom )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const globalScale = id => { const g = kit.node( id ).getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ) || 1; };

    // ---- environment (reflections on the glass and the ball) and light rig, restored on dispose ---------------------------
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture;
    kit.scene.environmentIntensity = 0.55;
    const rig = [ [ kit.lights.ambient, kit.lights.ambient.intensity ], [ kit.lights.key, kit.lights.key.intensity ], [ kit.lights.fill, kit.lights.fill.intensity ] ];
    kit.lights.ambient.intensity *= 0.35; kit.lights.key.intensity *= 0.75; kit.lights.fill.intensity *= 0.5;

    // ---- dark studio backdrop: PhET draws this screen's text and graph in light colours on its black background, so the backdrop
    // is the screen's own colour (the kit's clear colour, read every frame), lifted only slightly toward the bottom ------------
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    const skyColors = new Float32Array( sky.geometry.attributes.position.count * 3 );
    sky.geometry.setAttribute( 'color', new BufferAttribute( skyColors, 3 ) );
    let skyKey = '';
    const paintSky = clear => {
      const key = clear.getHexString();
      if ( key === skyKey ) { return; }
      skyKey = key;
      const p = sky.geometry.attributes.position, tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) {
        const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000 / 0.5, 0, 1 );
        tmp.copy( clear ).lerp( col.bottom, 0.045 * MathUtils.smoothstep( t, 0.5, 1 ) );
        skyColors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 );
      }
      sky.geometry.attributes.color.needsUpdate = true;
    };
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );

    // ---- followed frames, y up ------------------------------------------------------------------------------------------
    const frame = nodeId => { const root = new Group(); kit.follow( root, nodeId ); const stage = new Group(); stage.scale.y = -1; root.add( stage ); return { root, stage }; };

    // ---- glass thermometer ------------------------------------------------------------------------------------------------
    const th = frame( 'thermometer' );
    const G = thermometerColumn( 200 );
    const yStraight = -G.straightTop;                    // straight part ends here (y up)
    const glassMat = ( side, opacity ) => own( new MeshPhysicalMaterial( {
      color: col.glass, metalness: 0, roughness: 0.04, transparent: true, opacity, side, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, depthWrite: false
    } ) );
    const glass = new Group(); glass.name = 'thermometerGlass'; th.stage.add( glass );
    const outer = new Mesh( own( new LatheGeometry( wallProfile( G.glassOuterBulb, G.glassOuterTube, yStraight ), 64 ) ), glassMat( FrontSide, 0.17 ) );
    const inner = new Mesh( own( new LatheGeometry( wallProfile( G.glassInnerBulb, G.glassInnerTube, yStraight ), 64 ) ), glassMat( BackSide, 0.1 ) );
    outer.renderOrder = 4; inner.renderOrder = 3;
    glass.add( inner, outer );
    // liquid: PhET's fluid gradient colours (main at the edges, highlight in the middle), glossy
    const fluidNode = kit.node( 'thermoFluid' );
    const fluidMain = paintColor( fluidNode.fill, 0 ) || col.rubber, fluidHi = paintColor( fluidNode.fill, 1 ) || fluidMain;
    const liquidMat = own( new MeshPhysicalMaterial( { color: fluidMain.clone().lerp( fluidHi, 0.3 ), roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.7 } ) );
    const bulbLiquid = new Mesh( own( new SphereGeometry( G.bulbFluidRadius, 48, 32 ) ), liquidMat );
    th.stage.add( bulbLiquid );
    const column = new Mesh( new LatheGeometry( [ new Vector2( 0, 0 ), new Vector2( 1, 0 ) ], 4 ), liquidMat ); column.name = 'thermoColumn';
    th.stage.add( column );
    const columnTop = new Group(); columnTop.name = 'thermoColumnTop'; th.stage.add( columnTop );
    let columnKey = NaN, columnValue = 0;
    const buildColumn = top => {
      const yTop = -top, r = G.boreRadius, pts = [ new Vector2( 0, 0 ), new Vector2( r, 0 ) ];
      pts.push( new Vector2( r, Math.min( yTop, yStraight ) ) );
      if ( yTop > yStraight ) { // into the bore's rounded top: the radius follows the dome
        const n = 16;
        for ( let i = 1; i <= n; i++ ) { const y = yStraight + ( yTop - yStraight ) * i / n; pts.push( new Vector2( Math.sqrt( Math.max( 0, r * r - ( y - yStraight ) ** 2 ) ), y ) ); }
      }
      pts.push( new Vector2( 0, yTop ) );
      column.geometry.dispose();
      column.geometry = new LatheGeometry( pts, 40 );
      columnTop.position.set( 0, yTop, 0 );
    };
    // tick marks: the sim's own tick sub-paths of the outline (horizontal lines starting at the tube's left wall), drawn as enamel
    // lines on the outer glass surface; seen from the front each spans the same x range as in 2D
    {
      const outline = kit.node( 'thermoOutline' );
      const tickColor = paintColor( outline.stroke ) || col.metal;
      const rT = G.glassOuterTube + 0.2;
      const geos = [];
      for ( const sp of ( outline.shape && outline.shape.subpaths ) || [] ) {
        const p = sp.points || [];
        if ( p.length !== 2 || Math.abs( p[ 0 ].y - p[ 1 ].y ) > 1e-6 ) { continue; }
        const xa = Math.min( p[ 0 ].x, p[ 1 ].x ), xb = Math.max( p[ 0 ].x, p[ 1 ].x );
        if ( xa > -G.glassInnerTube || xb > 0.5 ) { continue; } // only marks that start at the left wall
        const a0 = Math.acos( Math.min( 1, -xa / rT ) ), a1 = Math.acos( Math.min( 1, Math.max( 0, -xb ) / rT ) );
        const pts = [];
        for ( let i = 0; i <= 10; i++ ) { const a = a0 + ( a1 - a0 ) * i / 10; pts.push( new Vector3( -rT * Math.cos( a ), -p[ 0 ].y, rT * Math.sin( a ) ) ); }
        geos.push( new TubeGeometry( new CatmullRomCurve3( pts ), 12, TICK_R, 6, false ) );
        for ( const q of [ pts[ 0 ], pts[ pts.length - 1 ] ] ) { const s = new SphereGeometry( TICK_R, 8, 6 ); s.translate( q.x, q.y, q.z ); geos.push( s ); }
      }
      if ( geos.length ) {
        const ticks = new Mesh( own( mergeGeometries( geos.map( g => ( g.index ? g.toNonIndexed() : g ) ) ) ), own( new MeshStandardMaterial( { color: tickColor, roughness: 0.55, metalness: 0 } ) ) );
        ticks.name = 'thermometerTicks'; ticks.renderOrder = 5; glass.add( ticks );
        geos.forEach( g => g.dispose() );
      }
    }
    const thOutline = kit.node( 'thermoOutline' ).bounds; // thermometer-node coordinates
    kit.register( 'thermometer', th.root, { anchor: [ thOutline.centerX, thOutline.centerY, 0 ] } );
    kit.register( 'thermoColumn', column, { anchor: [ 0, 0, 0 ], value: () => columnValue } );
    kit.register( 'thermoColumnTop', columnTop, { anchor: [ 0, 0, 0 ] } );

    // ---- the glowing ball (PhET's star) -----------------------------------------------------------------------------------
    const bf = frame( 'bgrStar' );
    const starB = kit.node( 'star' ).bounds; // BGRAndStarDisplay coordinates (y down)
    const ball = new Group(); ball.name = 'ball'; ball.position.set( starB.centerX, -starB.centerY, 0 ); bf.stage.add( ball );
    // a near-black body: soot-matte when cold (only the environment's soft rim shows it on the dark backdrop), PhET's star colour as
    // its emission when hot. Not tone-mapped, so the emitted colour is the colour PhET computes (a uniform disc, as a Lambertian
    // emitter looks)
    const ballMat = own( new MeshStandardMaterial( { color: col.rubber.clone().multiplyScalar( 0.25 ), roughness: 0.62, metalness: 0, emissive: new Color(), emissiveIntensity: 1, envMapIntensity: 0.6, toneMapped: false } ) );
    const ballMesh = new Mesh( own( new SphereGeometry( BALL_R, 64, 48 ) ), ballMat ); ball.add( ballMesh );
    const haloTexture = own( ( () => {
      const c = document.createElement( 'canvas' ); c.width = c.height = 256;
      const g = c.getContext( '2d' ), white = new Color( 1, 1, 1 );
      const gr = g.createRadialGradient( 128, 128, 0, 128, 128, 128 );
      gr.addColorStop( 0, withAlpha( white, 1 ) ); gr.addColorStop( 0.55, withAlpha( white, 0.9 ) ); gr.addColorStop( 0.85, withAlpha( white, 0.45 ) ); gr.addColorStop( 1, withAlpha( white, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, 256, 256 );
      const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; return t;
    } )() );
    const haloGroup = new Group(); haloGroup.name = 'ballHalo'; haloGroup.position.copy( ball.position ); bf.stage.add( haloGroup );
    const halo = new Sprite( own( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) ) );
    halo.renderOrder = 20; halo.userData.noPick = true; haloGroup.add( halo );
    let haloValue = 0;
    kit.register( 'ball', ball, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'ballHalo', haloGroup, { anchor: [ 0, 0, 0 ], value: () => haloValue } );

    const clearNow = new Color();
    return {
      update( k ) {
        paintSky( k.renderer.getClearColor( clearNow ) );
        // thermometer column: PhET's scale from the model temperature (V13 compares it with the hidden 2D fluid node)
        const temp = k.read( 'temperature' );
        if ( typeof temp === 'number' ) {
          const c = thermometerColumn( temp );
          if ( c.top !== columnKey ) { columnKey = c.top; buildColumn( c.top ); }
          columnValue = ( c.visibleBottom - c.top ) * globalScale( 'thermometer' );
        }
        // ball: PhET's star colour and halo, read from the 2D nodes
        const starColor = paintColor( k.node( 'star' ).fill );
        if ( starColor ) { ballMat.emissive.copy( starColor ); }
        const hn = k.node( 'starHalo' ), hc = paintColor( hn.fill ), r = typeof hn.radius === 'number' ? hn.radius : 0;
        if ( hc ) { halo.material.color.copy( hc ); }
        halo.material.opacity = paintAlpha( hn.fill );
        halo.visible = halo.material.opacity > 0.001;
        halo.scale.set( 2 * r, 2 * r, 1 );
        haloValue = 2 * r * globalScale( 'bgrStar' );
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        envTarget.dispose();
        column.geometry.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
