// collision-lab as an air table seen from above. World units are CSS px of the PhET display; every 3D part follows a 2D node
// (kit.follow) and the scene never writes the model. Gravity points into the screen (-z): the table top is the play area, the
// pucks glide on it with their top faces in the 2D plane (z = 0), the table body is behind it.
// What carries physics: puck position (the PhET ball node), puck radius (derive.mjs ballRadius of the model mass, the same radius
// PhET draws), the reflecting rail (the model's reflecting-border switch). Vectors, paths, centre of mass, kinetic energy, the grid,
// the border line and the scale bar stay PhET's 2D readouts (hidden while the camera turns).
import {
  Group, Mesh, Color, Vector3, Vector2, Plane, Matrix4, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  SphereGeometry, PlaneGeometry, LatheGeometry, CanvasTexture, SRGBColorSpace, BackSide, DoubleSide,
  PMREMGenerator, VSMShadowMap, PCFShadowMap, BufferAttribute, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ballRadius } from './derive.mjs';

// Layout px (the PhET screen view's units; z is scaled with the view like x and y).
const PUCK_H = 11;     // puck thickness: every puck has the same height, so two pucks touch rim to rim exactly when the
                       // model's discs touch (centre distance r1 + r2), whatever their radii
const AIR = 0.4;       // air cushion between the puck bottom and the table top
const DOME = 1.2;      // rise of the puck's top face in its centre (glossy highlight from above)
const RAIL_W = 5;      // rail width outside the play area: 5 px clears PhET's scale bar (play area left - 5) and the controls beside it
const RAIL_TOP = 3;    // rail top above the puck tops (z)
const TABLE_T = 24, APRON_D = 34;
const TABLE_Z = -PUCK_H - AIR; // table top surface

/** A scenery colour value (Color with 0..255 channels, or a CSS string) as a three.js colour; null when there is none. */
function colorOf( v, out ) {
  if ( !v ) { return null; }
  if ( typeof v === 'string' ) { if ( v === 'transparent' ) { return null; } out.setStyle( v ); return out; }
  if ( typeof v.r === 'number' ) { out.setRGB( v.r / 255, v.g / 255, v.b / 255, SRGBColorSpace ); return out; }
  if ( v.value !== undefined ) { return colorOf( v.value, out ); }
  return null;
}
const fillOf = n => ( n.getFillValue ? n.getFillValue() : n.fill );
const strokeOf = n => ( n.getStrokeValue ? n.getStrokeValue() : n.stroke );
const textOf = n => String( n.string ?? n.text ?? n._text ?? n._string ?? '' );
const css = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      rubber: C( T.scene.material.rubber.color ), plastic: C( T.scene.material.plastic.color ),
      text: C( T.text ), surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const canvasTexture = ( w, h, draw ) => { const c = document.createElement( 'canvas' ); c.width = w; c.height = h; draw( c.getContext( '2d' ), w, h ); const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return own( t ); };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // ---- light: room reflections for the glossy pucks and the painted rail, the kit's flat-colour rig toned down (restored on dispose)
    const renderer = kit.renderer, scene3 = kit.scene;
    const saved = { env: scene3.environment, envI: scene3.environmentIntensity, clip: renderer.localClippingEnabled, shadowType: renderer.shadowMap.type };
    const pm = new PMREMGenerator( renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    pm.dispose();
    scene3.environment = envTarget.texture; scene3.environmentIntensity = 0.5;
    renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    renderer.localClippingEnabled = true; // pucks are clipped to the play area, as PhET clips the ball circles (clipArea)
    const rig = [];
    {
      const { ambient, key, fill } = kit.lights;
      rig.push( [ ambient, ambient.intensity ], [ fill, fill.intensity ], [ key, key.intensity, key.position.clone() ] );
      ambient.intensity *= 0.45; fill.intensity *= 0.55;
      key.position.set( -0.3, 0.45, 1 ).multiplyScalar( 1400 ); // above the table (+z), a little to the upper left: short contact shadows
      if ( key.shadow ) { rig.push( [ key.shadow, key.shadow.radius, null, key.shadow.bias, key.shadow.blurSamples ] ); key.shadow.radius = 4; key.shadow.blurSamples = 8; key.shadow.bias = -0.0004; }
    }

    // ---- table: follows the play-area background rectangle (layout px), y up inside ---------------------------------------
    const bgNode = kit.node( 'playBg' );
    const rx0 = bgNode.rectX, ry0 = bgNode.rectY, rw = bgNode.rectWidth, rh = bgNode.rectHeight;
    const pxPerM = rw / ( kit.read( 'paMaxX' ) - kit.read( 'paMinX' ) ); // PhET's model-view scale (152 px per m)
    const root = new Group(); kit.follow( root, 'playBg' );
    const S = new Group(); S.matrixAutoUpdate = false; S.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( S );
    const cx = rx0 + rw / 2, cy = -( ry0 + rh / 2 ); // stage coordinates of the play-area centre
    const tableColor = colorOf( fillOf( bgNode ), new Color() ) || col.surface.clone(); // PhET's play-area colour

    // the table top: PhET's play-area colour with the air holes of an air table (one every 0.1 m, half a cell off the grid lines)
    const TW = rw + 2 * RAIL_W, TH = rh + 2 * RAIL_W;
    const holes = canvasTexture( Math.round( TW * 2 ), Math.round( TH * 2 ), ( g, w, h ) => {
      g.fillStyle = css( tableColor ); g.fillRect( 0, 0, w, h );
      const step = 0.1 * pxPerM * 2, dark = tableColor.clone().lerp( col.rubber, 0.5 );
      g.fillStyle = withAlpha( dark, 0.4 );
      for ( let y = ( RAIL_W + 0.05 * pxPerM ) * 2; y < h - RAIL_W * 2; y += step ) {
        for ( let x = ( RAIL_W + 0.05 * pxPerM ) * 2; x < w - RAIL_W * 2; x += step ) { g.beginPath(); g.arc( x, y, 1.1 * 2, 0, Math.PI * 2 ); g.fill(); }
      }
    } );
    const topMat = own( new MeshStandardMaterial( { map: holes, roughness: 0.3, metalness: 0, envMapIntensity: 0.6 } ) ); // no clearcoat: it covers the whole table, the costliest pixels
    topMat.color.setScalar( 1 );
    const top = shadowed( new Mesh( own( new RoundedBoxGeometry( TW, TH, TABLE_T, 3, 2 ) ), topMat ), false, true );
    top.name = 'tableTop'; top.position.set( cx, cy, TABLE_Z - TABLE_T / 2 ); S.add( top );
    // under it (seen only while the camera turns): a painted steel apron. No legs or floor: 「돌려 보기」 turns about the screen's
    // vertical axis (the kit's camera keeps world y up), so for this top view the table's own up (+z) leans with the camera and
    // legs would point up the screen whenever the camera rises; a floor would also show its shadow around the table in 「고정」
    const paint = own( new MeshPhysicalMaterial( { color: col.rubber, roughness: 0.45, metalness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.3 } ) );
    const apronZ = TABLE_Z - TABLE_T;
    const apron = shadowed( new Mesh( own( new RoundedBoxGeometry( TW - 30, TH - 30, APRON_D, 3, 4 ) ), paint ) );
    apron.name = 'apron'; apron.position.set( cx, cy, apronZ - APRON_D / 2 ); S.add( apron );
    // seamless studio behind everything (seen only while the camera turns: the fixed view is orthographic, square to the table)
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );

    // ---- reflecting rail: stands on the table just outside the play area, painted in PhET's reflecting-border colour; there only
    // while the model's border reflects (a non-reflecting border lets the balls leave: no rail to pass through)
    const railMat = own( new MeshPhysicalMaterial( { color: col.rubber, roughness: 0.35, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.18 } ) );
    const rail = new Group(); rail.name = 'rail'; S.add( rail );
    {
      const H = RAIL_TOP - TABLE_Z, zc = ( RAIL_TOP + TABLE_Z ) / 2;
      const x0 = rx0, x1 = rx0 + rw, yT = -ry0, yB = -( ry0 + rh );
      const seg = ( w, h, x, y ) => { const m = shadowed( new Mesh( own( new RoundedBoxGeometry( w, h, H, 2, 1.6 ) ), railMat ) ); m.position.set( x, y, zc ); rail.add( m ); };
      seg( rw + 2 * RAIL_W, RAIL_W, cx, yT + RAIL_W / 2 );
      seg( rw + 2 * RAIL_W, RAIL_W, cx, yB - RAIL_W / 2 );
      seg( RAIL_W, rh - 0.2, x0 - RAIL_W / 2, cy );
      seg( RAIL_W, rh - 0.2, x1 + RAIL_W / 2, cy );
    }

    // ---- play-area clip (PhET clips each ball to the play area: a ball leaving through a non-reflecting border disappears there)
    const localPlanes = [
      new Plane( new Vector3( 1, 0, 0 ), -( rx0 - 0.5 ) ), new Plane( new Vector3( -1, 0, 0 ), rx0 + rw + 0.5 ),
      new Plane( new Vector3( 0, -1, 0 ), -ry0 + 0.5 ), new Plane( new Vector3( 0, 1, 0 ), ry0 + rh + 0.5 )
    ];
    const clipPlanes = localPlanes.map( p => p.clone() );
    const M = new Matrix4();
    const updateClip = () => { M.multiplyMatrices( root.matrix, S.matrix ); localPlanes.forEach( ( p, i ) => clipPlanes[ i ].copy( p ).applyMatrix4( M ) ); };

    // ---- pucks: one per PhET ball node (PhET makes every possible ball up front and shows the ones in play) ------------------
    // Identity: a ball node's label is the ball's number (BallNode labelNode = ball.index), so the model mass is read for THAT ball,
    // whatever order PhET has put the nodes in (a dragged ball moves to the front).
    const capProfile = rc => { const pts = []; for ( let i = 0; i <= 14; i++ ) { const t = i / 14; pts.push( new Vector2( rc * t, DOME * ( 1 - t * t ) ) ); } return pts; };
    const rimProfile = ( rc, r ) => {
      const e = 2.6, pts = [];
      for ( let i = 0; i <= 8; i++ ) { const a = i / 8 * Math.PI / 2; pts.push( new Vector2( rc + ( r - rc ) * Math.sin( a ), -e + e * Math.cos( a ) ) ); }
      pts.push( new Vector2( r, -PUCK_H + 2 ), new Vector2( r - 1.4, -PUCK_H + 0.3 ), new Vector2( r - 2.2, -PUCK_H ), new Vector2( 0, -PUCK_H ) );
      return pts;
    };
    const lathe = pts => { const g = new LatheGeometry( pts, 64 ); g.rotateX( Math.PI / 2 ); return g; }; // lathe axis (y) -> z
    const tmpC = new Color();
    const pucks = [];
    const ballCount = Object.keys( kit.entry.nodes ).filter( k => /^ball\d+$/.test( k ) ).length;
    for ( let i = 0; i < ballCount; i++ ) {
      const circle = kit.node( `ball${i}` ), label = kit.node( `label${i}` ), ballNode = kit.node( `ballNode${i}` );
      const holder = new Group(); holder.name = `ball${i}`; kit.follow( holder, `ball${i}` );
      const body = new Group(); body.scale.y = -1; holder.add( body ); // y up inside, the circle's centre is the origin
      const capMat = own( new MeshPhysicalMaterial( { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.9, side: DoubleSide, clippingPlanes: clipPlanes } ) );
      const rimMat = own( new MeshPhysicalMaterial( { roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3, side: DoubleSide, clippingPlanes: clipPlanes } ) );
      const cap = shadowed( new Mesh( undefined, capMat ) ), rimMesh = shadowed( new Mesh( undefined, rimMat ) );
      body.add( cap, rimMesh );
      const num = textOf( label );
      const decalTex = canvasTexture( 128, 128, ( g, w, h ) => {
        g.font = `700 80px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 6; g.strokeStyle = css( colorOf( strokeOf( label ), tmpC ) || col.text ); g.strokeText( num, w / 2, h / 2 + 4 );
        g.fillStyle = css( colorOf( fillOf( label ), tmpC ) || col.surface ); g.fillText( num, w / 2, h / 2 + 4 );
      } );
      const decal = new Mesh( own( new PlaneGeometry( 32, 32 ) ), own( new MeshBasicMaterial( { map: decalTex, transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: clipPlanes } ) ) );
      decal.position.z = DOME + 0.15; decal.renderOrder = 3; body.add( decal );
      const p = { i, circle, label, ballNode, holder, body, cap, rimMesh, capMat, rimMat, decal, ballIndex: Math.max( 0, parseInt( num, 10 ) - 1 ) || 0, key: '', diameter: 0 };
      pucks.push( p );
      kit.register( `ball${i}`, holder, { anchor: [ 0, 0, 0 ], draggable: true, node: `ball${i}` } );
      kit.register( `ball${i}Size`, holder, { anchor: [ 0, 0, 0 ], value: () => p.diameter } );
      kit.register( `ball${i}Shown`, holder, { anchor: [ 0, 0, 0 ] } );
    }
    const viewScale = () => { const g = bgNode.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const shownChain = n => { for ( let a = n; a; a = a.parents[ 0 ] ) { if ( !a.visible ) { return false; } } return true; };
    const centre = new Vector3();

    return {
      update( k ) {
        const constant = !!k.read( 'constantSize' );
        const vs = viewScale();
        for ( const p of pucks ) {
          const shown = shownChain( p.ballNode );
          p.holder.visible = shown;
          const mass = k.read( `mass${p.ballIndex}` );
          const r = ballRadius( typeof mass === 'number' ? mass : 1, constant ) * pxPerM; // outer radius, layout px (PhET: circle radius + half its stroke)
          const lw = Math.max( 0.5, p.circle.lineWidth || 1 );
          const key = `${r.toFixed( 3 )}|${lw.toFixed( 3 )}`;
          if ( key !== p.key ) {
            p.key = key;
            if ( p.cap.geometry ) { p.cap.geometry.dispose(); p.rimMesh.geometry.dispose(); }
            p.cap.geometry = lathe( capProfile( r - lw ) );
            p.rimMesh.geometry = lathe( rimProfile( r - lw, r ) );
            p.decal.scale.setScalar( Math.min( 1, ( r - lw ) * 1.5 / 32 ) );
          }
          p.diameter = 2 * r * vs;
          // colours from PhET's own ball circle (fill brightens with mass in the constant-size mode; the stroke is its outline)
          if ( colorOf( fillOf( p.circle ), tmpC ) ) { p.capMat.color.copy( tmpC ); }
          if ( colorOf( strokeOf( p.circle ), tmpC ) ) { p.rimMat.color.copy( tmpC ); }
          // the number: PhET's label in 「고정」, a decal on the puck while the camera turns (the label turns with the ball, inelastic screen)
          p.decal.visible = k.mode !== 'fixed';
          p.decal.rotation.z = -( p.label.rotation || 0 );
        }
        const reflecting = !!k.read( 'reflecting' );
        rail.visible = reflecting;
        if ( reflecting && colorOf( strokeOf( k.node( 'border' ) ), tmpC ) ) { railMat.color.copy( tmpC ); }
        updateClip();
        // 「돌려 보기」 turns around the middle of the table
        centre.set( rx0 + rw / 2, ry0 + rh / 2, 0 ).applyMatrix4( root.matrix );
        if ( k.setOrbitTarget ) { k.setOrbitTarget( centre.x, centre.y ); }
      },
      dispose() {
        scene3.environment = saved.env; scene3.environmentIntensity = saved.envI;
        renderer.localClippingEnabled = saved.clip;
        renderer.shadowMap.type = saved.shadowType === undefined ? PCFShadowMap : saved.shadowType;
        for ( const [ o, v, pos, bias, blur ] of rig ) {
          if ( o.isLight ) { o.intensity = v; if ( pos ) { o.position.copy( pos ); } }
          else { o.radius = v; o.bias = bias; o.blurSamples = blur; }
        }
        envTarget.dispose();
        for ( const p of pucks ) { if ( p.cap.geometry ) { p.cap.geometry.dispose(); p.rimMesh.geometry.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
