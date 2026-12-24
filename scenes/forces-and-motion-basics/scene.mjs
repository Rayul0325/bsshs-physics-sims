// forces-and-motion-basics as a real-time 3D scene, four screens: 줄다리기 (net force), 운동, 마찰, 가속. World units are the
// PhET screen's layout px; everything that has a 2D counterpart follows that node (kit.follow / pools) or is read from the
// model (kit.read). Read-only: the scene never writes the model; it reads PhET's own view nodes (picture size, which picture
// is shown, the gauge needle, the water polygon) and samples PhET's pictures for their colours.
//
// 「고정」 is an orthographic front view (truth projection "ortho"): objects stand exactly on their 2D pictures and their depth
// lanes do not move them on screen. Only the ground (field / road top) carries an oblique shear about its front edge so its
// surface shows as a band behind the objects; the shear eases to zero while the camera turns.
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PlaneGeometry, BufferGeometry, Float32BufferAttribute,
  CylinderGeometry, TorusGeometry, SphereGeometry, ConeGeometry, Shape, ExtrudeGeometry, PMREMGenerator, VSMShadowMap, PCFShadowMap, InstancedMesh,
  Matrix4, DoubleSide, SRGBColorSpace, RepeatWrapping, CanvasTexture, CircleGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { rollAngle, surfaceTilt } from './derive.mjs';
import { POSES, pullerPose, pushFrame, mirrorPose } from './poses.mjs';
import { buildFigure } from './figure.mjs';
import {
  colourOf, paletteOf, seeded, canvasTexture, cssOf, boxPx, buildCart, buildWheel, buildRope, buildCrate, buildFridge, buildTrash, buildGift, buildBucket,
  waterGeometry, buildSkateboard, buildTray, buildMountains, buildCloud, buildIcicles, CART
} from './props.mjs';

const SHEAR_K = 0.1;           // 「고정」: the ground surface rises 0.1 px per px of depth behind its front edge
const NET = Object.freeze( { ground: 375, soilZ: 60, farZ: -320, trayBack: 62, trayFront: 140, homeLane: 104, dragLane: 180, ropeLane: 32 } );
const PUSHER_LANE = Object.freeze( { board: 42, fallen: 56, clear: 22 } ); // world px in front of the stack (see the pusher update)
const MOTION = Object.freeze( { ground: 362, soilZ: 120, farZ: -300, trayBack: 125, trayFront: 280, homeLane: 200, dragLane: 330, horizonLift: 44 } );
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );
const strip = s => String( s || '' ).replace( /[‪-‮]/g, '' );

/** A PhET paint (string, Color, or gradient stop colour) as a three Color, else the fallback. */
function paintColour( p, fallback ) {
  try {
    if ( typeof p === 'string' ) { return new Color( p ); }
    if ( p && typeof p.toCSS === 'function' ) { const c = p.toCSS(); return new Color( c.replace( /^rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)$/, 'rgb($1,$2,$3)' ) ); }
  } catch { /* unknown paint: fall back */ }
  return fallback.clone();
}

/** Every node below `n` (depth first). */
function* nodesBelow( n ) { for ( const c of n.children ) { yield c; yield* nodesBelow( c ); } }

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), surface: C( T.surface ), text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      floor: C( T.scene.backdrop.floor ), water: C( T.physics.water ), line: C( T.line )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const phys = ( color, o = {} ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const std = ( color, o = {} ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const shade = ( c, k ) => c.clone().multiplyScalar( k );

    // ---- light: room reflections for paint, chrome and glass; the kit's flat-colour rig scaled down (restored on dispose) ----
    const renderer = kit.renderer, scene = kit.scene;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene.environment = envTarget.texture; scene.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap; renderer.shadowMap.needsUpdate = true;
    }
    if ( kit.lights ) {
      const { ambient, key, fill } = kit.lights;
      if ( ambient ) { rig.push( [ ambient, ambient.intensity ] ); ambient.intensity *= 0.45; }
      if ( fill ) { rig.push( [ fill, fill.intensity ] ); fill.intensity *= 0.55; }
      if ( key ) {
        rig.push( [ key, key.intensity, key.position.clone() ] ); key.intensity *= 0.95; key.position.set( -0.35, 1, 0.6 ).multiplyScalar( 900 );
        if ( key.shadow ) { key.shadow.radius = 6; key.shadow.blurSamples = 12; key.shadow.bias = -0.0005; }
      }
    }

    // ---- stages: followed frames, y up; ground stages carry the 「고정」 shear about their front edge ---------------------
    const stages = [];
    const makeStage = ( parent, k = 0, zf = 0 ) => { const g = new Group(); g.matrixAutoUpdate = false; g.userData.sh = { k, zf }; parent.add( g ); stages.push( g ); return g; };
    let shear = 1;
    const applyShear = s => { for ( const g of stages ) { const { k, zf } = g.userData.sh; g.matrix.set( 1, 0, 0, 0, 0, -1, k * s, -k * s * zf, 0, 0, 1, 0, 0, 0, 0, 1 ); g.matrixWorldNeedsUpdate = true; } };
    const follow = id => { const root = new Group(); kit.follow( root, id ); return root; };
    const lay = follow( 'view' );
    const flat = makeStage( lay );
    const view = kit.node( 'view' );
    const detail = kit.quality ? kit.quality.detail : 1;
    const isNet = kit.screenIndex === 0;
    const G = isNet ? NET : MOTION;
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };

    // ---- sky: PhET's own gradient (read from the hidden sky rectangle), far behind -------------------------------------
    const skyNode = kit.node( 'sky' );
    const skyFill = skyNode && skyNode.fill;
    const stops = skyFill && ( skyFill.stops || skyFill._stops );
    const skyTop = stops && stops.length ? paintColour( stops[ 0 ].color, col.top ) : col.top.clone();
    const skyBottom = stops && stops.length ? paintColour( stops[ stops.length - 1 ].color, col.bottom ) : col.bottom.clone();
    const gy0 = skyFill && skyFill.start ? skyFill.start.y : 0, gy1 = skyFill && skyFill.end ? skyFill.end.y : G.ground;
    {
      const ys = [ -20000, gy0, gy1, 20000 ], cs = [ skyTop, skyTop, skyBottom, skyBottom ], pos = [], colr = [], idx = [];
      ys.forEach( ( y, i ) => { for ( const x of [ -30000, 30000 ] ) { pos.push( x, -y, -2800 ); colr.push( cs[ i ].r, cs[ i ].g, cs[ i ].b ); } } );
      for ( let i = 0; i < 3; i++ ) { const a = 2 * i; idx.push( a, a + 2, a + 1, a + 1, a + 2, a + 3 ); }
      const geo = own( new BufferGeometry() ); geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); geo.setAttribute( 'color', new Float32BufferAttribute( colr, 3 ) ); geo.setIndex( idx );
      const sky = new Mesh( geo, own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false, depthWrite: false, side: DoubleSide } ) ) );
      sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; flat.add( sky );
    }

    // ---- ground colours and textures (PhET's ground rectangle colour; soil noise) ------------------------------------------
    const soilColour = paintColour( kit.node( 'ground' ) && kit.node( 'ground' ).fill, col.floor );
    const noiseTex = ( base, amp, seed, w = 256, h = 256, specks = 2600 ) => own( canvasTexture( w, h, ( g ) => {
      g.fillStyle = cssOf( base ); g.fillRect( 0, 0, w, h );
      const rnd = seeded( seed );
      for ( let i = 0; i < specks; i++ ) { const k = 1 + ( rnd() - 0.5 ) * amp; g.fillStyle = cssOf( shade( base, k ), 0.55 ); g.fillRect( rnd() * w, rnd() * h, 1 + rnd() * 2.5, 1 + rnd() * 2 ); }
    }, true ) );
    const soilTex = noiseTex( soilColour, 0.45, 3 ); soilTex.repeat.set( 18, 6 );
    const soilMat = std( new Color( 1, 1, 1 ), { map: soilTex, roughness: 0.95 } );

    /** Haze-faded ground top in a sheared stage: plane at layout y, depth zFar..zFront, colour lerps to the sky near the far edge. */
    const groundTop = ( parent, y, zFar, zFront, x0, x1, mat ) => {
      const nz = 6, pos = [], colr = [], uv = [], idx = [];
      for ( let j = 0; j <= nz; j++ ) {
        const t = j / nz, z = zFar + ( zFront - zFar ) * t, haze = Math.pow( 1 - t, 2.2 ) * 0.85;
        const c = new Color( 1, 1, 1 ).lerp( skyBottom.clone().multiplyScalar( 1.15 ), haze );
        for ( const x of [ x0, x1 ] ) { pos.push( x, -y, z ); colr.push( c.r, c.g, c.b ); uv.push( x / 256, z / 256 ); }
      }
      for ( let j = 0; j < nz; j++ ) { const a = 2 * j; idx.push( a, a + 2, a + 1, a + 1, a + 2, a + 3 ); }
      const geo = own( new BufferGeometry() );
      geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); geo.setAttribute( 'color', new Float32BufferAttribute( colr, 3 ) ); geo.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) ); geo.setIndex( idx ); geo.computeVertexNormals();
      const m = new Mesh( geo, mat ); m.receiveShadow = true; m.userData.noPick = true; parent.add( m );
      return m;
    };

    let screenPart;
    if ( isNet ) { screenPart = netForce(); } else { screenPart = motion(); }
    applyShear( 1 );
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        screenPart.update( k, dt );
      },
      dispose() {
        if ( screenPart.dispose ) { screenPart.dispose(); }
        if ( renderer ) { renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.needsUpdate = true; }
        if ( scene ) { scene.environment = null; }
        for ( const [ l, v, p ] of rig ) { l.intensity = v; if ( p ) { l.position.copy( p ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };

    // =====================================================================================================================
    // shared: mannequin figures (geometry cached per pose key, two materials per colour)
    // =====================================================================================================================
    function figureKit() {
      const geos = new Map(), mats = new Map();
      const geometry = ( key, make ) => { if ( !geos.has( key ) ) { const f = buildFigure( make(), { detail } ); own( f.body ); own( f.joints ); geos.set( key, f ); } return geos.get( key ); };
      const materials = ( colour, kind ) => {
        const key = `${kind}:${colour.getHexString()}`;
        if ( !mats.has( key ) ) {
          const body = kind === 'wood' ? phys( colour, { roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.2 } )
            : kind === 'paint' ? phys( colour, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35 } )
              : phys( colour, { roughness: 0.28, clearcoat: 0.85, clearcoatRoughness: 0.15 } ); // glossy plastic
          const joint = phys( shade( colour, 0.38 ), { roughness: 0.45, clearcoat: 0.4 } );
          mats.set( key, { body, joint } );
        }
        return mats.get( key );
      };
      /** A figure object: two meshes whose geometry is swapped when the pose changes. */
      const make = () => {
        const g = new Group();
        const body = shadowed( new Mesh( undefined, undefined ) ), joints = shadowed( new Mesh( undefined, undefined ) );
        body.visible = joints.visible = false;
        g.add( body, joints );
        g.userData.set = ( f, m ) => { body.geometry = f.body; joints.geometry = f.joints; body.material = m.body; joints.material = m.joint; body.visible = joints.visible = true; };
        return g;
      };
      return { geometry, materials, make };
    }

    // =====================================================================================================================
    // 줄다리기 (net force)
    // =====================================================================================================================
    function netForce() {
      const updates = [];
      // field: grass top (sheared), grass lip, soil face
      const grassImg = kit.node( 'grass0' ) && kit.node( 'grass0' ).image;
      const grass = colourOf( grassImg, [ 0, 0.2, 1, 0.8 ], col.floor, { minS: 0.2 } );
      const grassTex = own( canvasTexture( 256, 256, g => {
        g.fillStyle = cssOf( grass ); g.fillRect( 0, 0, 256, 256 );
        const rnd = seeded( 11 );
        for ( let i = 0; i < 5000; i++ ) { g.strokeStyle = cssOf( shade( grass, 0.6 + 0.8 * rnd() ), 0.6 ); g.lineWidth = 1; const x = rnd() * 256, y = rnd() * 256; g.beginPath(); g.moveTo( x, y ); g.lineTo( x + ( rnd() - 0.5 ) * 3, y - 2 - 3 * rnd() ); g.stroke(); }
      }, true ) );
      const fieldMat = std( new Color( 1, 1, 1 ), { map: grassTex, vertexColors: true, roughness: 0.95 } );
      const fieldStage = makeStage( lay, SHEAR_K, NET.soilZ );
      groundTop( fieldStage, NET.ground, NET.farZ, NET.soilZ, -3000, 4000, fieldMat );
      const lipMat = std( new Color( 1, 1, 1 ), { map: grassTex, roughness: 0.95 } );
      const lip = boxPx( -3000, NET.ground - 5, 4000, NET.ground + 3, NET.soilZ - 6, NET.soilZ, lipMat, 2 ); lip.userData.noPick = true; flat.add( lip );
      const soil = new Mesh( own( new PlaneGeometry( 7000, 2400 ) ), soilMat ); soil.position.copy( L( 500, NET.ground + 1200, NET.soilZ ) ); soil.receiveShadow = true; soil.userData.noPick = true; flat.add( soil );

      // cart stoppers: concrete wedges where PhET draws them
      const concrete = std( paintColour( kit.node( 'stopperL' ).fill, col.metal ), { roughness: 0.9 } );
      for ( const [ id, dir ] of [ [ 'stopperL', 1 ], [ 'stopperR', -1 ] ] ) {
        const b = kit.node( id ).bounds;
        const sh = new Shape(), x0 = b.minX, x1 = b.maxX, yT = b.minY, yB = NET.ground + 1, top = 11;
        if ( dir > 0 ) { sh.moveTo( x0, -yB ); sh.lineTo( x1, -yB ); sh.lineTo( x0 + top, -yT ); sh.lineTo( x0, -yT ); }
        else { sh.moveTo( x0, -yB ); sh.lineTo( x1, -yB ); sh.lineTo( x1, -yT ); sh.lineTo( x1 - top, -yT ); }
        sh.closePath();
        // behind every puller lane (pullers stand on both sides of the rope, |z| < 62): the people never walk through the buffer stops
        const geo = own( new ExtrudeGeometry( sh, { depth: 28, bevelEnabled: true, bevelThickness: 2, bevelSize: 1.5, bevelSegments: 2 } ) ); geo.translate( 0, 0, -96 );
        const stop = shadowed( new Mesh( geo, concrete ) ); stop.name = 'stopper'; flat.add( stop );
      }

      // toolboxes: trays standing in front of the soil face
      for ( const id of [ 'toolboxL', 'toolboxR' ] ) {
        const n = kit.node( id ), b = n.bounds;
        const tray = buildTray( b.minX + 0.5, b.minY + 0.5, b.maxX - 0.5, b.maxY - 0.5, b.maxY - 6.8, NET.trayBack, NET.trayFront, phys( paintColour( n.fill, col.plastic ), { roughness: 0.5, clearcoat: 0.3 } ) );
        tray.name = 'tray'; flat.add( tray );
      }

      // ---- cart ------------------------------------------------------------------------------------------------------
      const cartNode = kit.node( 'cart' ), cartImg = cartNode.image;
      const cm = {
        binPaint: phys( colourOf( cartImg, [ 0.3, 0.35, 0.7, 0.65 ], col.rubber ), { roughness: 0.5, metalness: 0.35, clearcoat: 0.4 } ),
        steel: phys( col.metal, { metalness: 1, roughness: 0.32 } ),
        steelLight: phys( colourOf( cartImg, [ 0.3, 0.79, 0.7, 0.86 ], col.metal ), { metalness: 0.8, roughness: 0.35 } ),
        rubber: phys( colourOf( cartImg, [ 0.17, 0.88, 0.2, 0.97 ], col.rubber, { minL: 0.02 } ), { roughness: 0.85 } ),
        candy: phys( new Color( 1, 1, 1 ), { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 } )
      };
      const candies = paletteOf( cartImg, [ 0.05, 0, 0.95, 0.18 ], 6, col.plastic );
      const cartRoot = follow( 'cart' ); cartRoot.name = 'cart';
      const cartFlip = new Group(); cartFlip.scale.y = -1; cartRoot.add( cartFlip );
      const cart = buildCart( cm, candies, detail );
      cartFlip.add( cart.group );
      const cb = cartNode.localBounds;
      kit.register( 'cart', cartRoot, { anchor: [ cb.centerX, cb.centerY, 0 ] } );
      let wheelTurn = 0;
      kit.register( 'cartWheels', cart.wheels, { anchor: [ cb.centerX, -cb.centerY, 0 ], value: () => wheelTurn } );

      // speedometer on the cart's front: PhET's GaugeNode read, not recomputed (needle angle, label, visibility)
      const gaugeNode = kit.node( 'cartGauge' );
      const gb = gaugeNode.bounds, R = gb.width / 2, gcx = gb.centerX, gcy = gb.centerY;
      let needleNode = null, labelText = '';
      for ( const n of nodesBelow( gaugeNode ) ) {
        if ( !needleNode && n._shape && String( n.stroke ) === 'red' ) { needleNode = n; }
        if ( !labelText && typeof n.string === 'string' && n.string ) { labelText = strip( n.string ); }
      }
      const gauge = new Group(); gauge.position.set( gcx, -gcy, CART.depth / 2 + 0.5 );
      cart.group.add( gauge );
      {
        const span = Math.PI + Math.PI / 4, ticks = 21, per = span / ticks, total = ( ticks - 1 ) * per, start = -Math.PI / 2 - total / 2;
        const face = own( canvasTexture( 256, 256, g => {
          const k = 128 / R;
          g.fillStyle = cssOf( col.surface ); g.beginPath(); g.arc( 128, 128, 127, 0, Math.PI * 2 ); g.fill();
          g.strokeStyle = cssOf( col.text ); g.lineCap = 'round';
          for ( let i = 0; i < ticks; i++ ) {
            const a = start + i * per, len = ( i % 2 === 0 ? 8 : 4 ) * k;
            g.lineWidth = ( i % 2 === 0 ? 1.4 : 1 ) * k;
            g.beginPath(); g.moveTo( 128 + Math.cos( a ) * ( 124 - len ), 128 + Math.sin( a ) * ( 124 - len ) ); g.lineTo( 128 + Math.cos( a ) * 124, 128 + Math.sin( a ) * 124 ); g.stroke();
          }
          g.fillStyle = cssOf( col.text ); g.font = `${Math.round( 13 * k )}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText( labelText, 128, 128 - 128 / 3 );
        } ) );
        const dial = new Mesh( own( new CylinderGeometry( R, R, 1.5, 48 ) ), cm.steel ); dial.rotation.x = Math.PI / 2; dial.position.z = 0.8; gauge.add( dial );
        const dialFace = new Mesh( own( new CircleGeometry( R - 0.5, 48 ) ), own( new MeshBasicMaterial( { map: face, toneMapped: false } ) ) ); dialFace.position.z = 1.6; gauge.add( dialFace );
        const bezel = shadowed( new Mesh( own( new TorusGeometry( R, 2.2, 10, 48 ) ), cm.steel ) ); bezel.position.z = 1.6; gauge.add( bezel );
        const needle = new Group(); needle.position.z = 2.4; gauge.add( needle );
        const nm = std( paintColour( needleNode && needleNode.stroke, col.text ), { roughness: 0.4 } );
        const bar = new Mesh( own( new RoundedBoxGeometry( R - 4, 2.4, 1.2, 2, 0.5 ) ), nm ); bar.position.x = ( R - 4 ) / 2; needle.add( bar );
        const pin = new Mesh( own( new CylinderGeometry( 2.6, 2.6, 2, 16 ) ), cm.steel ); pin.rotation.x = Math.PI / 2; needle.add( pin );
        const cover = new Mesh( own( new CylinderGeometry( R, R, 0.6, 48 ) ), phys( col.glass, { transparent: true, opacity: 0.12, roughness: 0.05, clearcoat: 1, depthWrite: false } ) );
        cover.rotation.x = Math.PI / 2; cover.position.z = 3.6; cover.renderOrder = 3; gauge.add( cover );
        gauge.userData.needle = needle;
        gauge.userData.start = start; gauge.userData.total = total;
      }
      kit.register( 'cartGauge', gauge, { anchor: [ 0, 0, 0 ] } );

      // ---- rope (follows PhET's rope picture; rope-local layout px: centre line 12 px below the picture top) ------------
      const ropeNode = kit.node( 'rope' ), rs = ropeNode.getScaleVector().x;
      const ropeRoot = follow( 'rope' ); ropeRoot.name = 'rope';
      const ropeIn = new Group(); ropeIn.scale.set( 1 / rs, -1 / rs, 1 / rs ); ropeRoot.add( ropeIn );
      const ropeColour = colourOf( ropeNode.image, [ 0.1, 0.3, 0.9, 0.7 ], col.floor, { minS: 0.15 } );
      const ropeTex = own( canvasTexture( 64, 32, g => {
        g.fillStyle = cssOf( ropeColour ); g.fillRect( 0, 0, 64, 32 );
        for ( let i = -2; i < 8; i++ ) { g.fillStyle = cssOf( shade( ropeColour, 0.62 ), 0.9 ); g.beginPath(); g.moveTo( i * 10, 0 ); g.lineTo( i * 10 + 4, 0 ); g.lineTo( i * 10 + 16, 32 ); g.lineTo( i * 10 + 12, 32 ); g.fill(); }
      }, true ) );
      ropeTex.repeat.set( 1, 40 );
      const ropeMat = std( new Color( 1, 1, 1 ), { map: ropeTex, roughness: 0.85 } );
      const rel = cartNode.x - ropeNode.x; // the cart picture sits 361 px right of the rope picture (both follow the cart position)
      const cartLeft = rel + cartWallX( CART.ropeY, -1 ), cartRight = rel + cartWallX( CART.ropeY, 1 );
      const knotsAt = [ 62, 142, 222, 302, 680, 760, 840, 920 ].map( x => x - 51 ); // NetForceModel knot x at cart 0, minus the rope picture's x (51)
      const rope = buildRope( [ [ 3, cartLeft + 1 ], [ cartRight - 1, ropeNode.localBounds.width * rs - 3 ] ], knotsAt, 3.6, { rope: ropeMat } );
      rope.position.y = -( 285 - 273 );
      ropeIn.add( rope );
      kit.register( 'rope', ropeRoot, { anchor: [ ropeNode.localBounds.centerX, ropeNode.localBounds.centerY, 0 ] } );

      // ---- pullers: two pools (blue / red team groups), mannequins in PhET's pose and place ------------------------------
      const figs = figureKit();
      for ( const [ poolId, nodeId ] of [ [ 'pullersL', 'pullersL' ], [ 'pullersR', 'pullersR' ] ] ) {
        kit.pool( poolId, {
          create: rec => {
            const o = new Group(), inner = new Group(); inner.scale.y = -1; o.add( inner );
            o.name = `${poolId}:${rec.type}-${rec.size}-${JSON.stringify( rec.descriptionIndex )}`;
            const fig = figs.make(); inner.add( fig );
            o.userData = { inner, fig, z: null, key: '' };
            return o;
          },
          update: ( o, rec ) => {
            const n = kit.node( nodeId ).children.find( c => c.puller && c.puller.type === rec.type && c.puller.size === rec.size && JSON.stringify( c.puller.descriptionIndex ) === JSON.stringify( rec.descriptionIndex ) );
            if ( !n ) { return; }
            const w = n.imageWidth, h = n.imageHeight, lean = n.image === n.pullImage, red = rec.type !== 'blue';
            const mode = rec.modeProperty || {}, attached = mode.type === 'attached', s = n.getScaleVector().x;
            const lane = attached ? ( mode.knotIndex % 2 === 0 ? 1 : -1 ) * NET.ropeLane : mode.type === 'home' ? NET.homeLane : NET.dragLane;
            const laneLocal = lane / s;
            const key = `${rec.size}:${lean}:${w}x${h}:${red}:${attached ? Math.sign( lane ) : 0}`;
            const ud = o.userData;
            if ( key !== ud.key ) {
              ud.key = key;
              const f = figs.geometry( key, () => {
                let p = pullerPose( rec.size, lean, w, h );
                if ( attached ) { // hands on the rope (world z = 0) while the body stands beside it
                  p = { ...p, armN: p.armN.map( q => [ q[ 0 ], q[ 1 ] ] ), armF: p.armF.map( q => [ q[ 0 ], q[ 1 ] ] ) };
                  const zs = p.chest.l * 0.92;
                  p.armN = [ [ ...p.armN[ 0 ], zs ], [ ...p.armN[ 1 ], ( zs - laneLocal ) / 2 ], [ ...p.armN[ 2 ], -laneLocal + 2 ] ];
                  p.armF = [ [ ...p.armF[ 0 ], -zs ], [ ...p.armF[ 1 ], ( -zs - laneLocal ) / 2 ], [ ...p.armF[ 2 ], -laneLocal - 2 ] ];
                }
                return red ? mirrorPose( p ) : p;
              } );
              const colour = colourOf( n.image, [ 0, 0, 1, 1 ], col.plastic, { minL: 0.12, maxL: 0.9, minS: 0.3 } );
              ud.fig.userData.set( f, figs.materials( colour, 'plastic' ) );
            }
            const cx = w / 2, cy = h / 2;
            o.position.set( cx, cy, 0 );
            ud.z = ud.z === null ? laneLocal : ud.z + ( laneLocal - ud.z ) * Math.min( 1, ( ud.dt || 0.016 ) * 12 );
            ud.inner.position.set( -cx, -cy, ud.z );
          }
        } );
      }

      return {
        update( k, dt ) {
          const x = k.read( 'cartX' ) || 0;
          wheelTurn = rollAngle( x, CART.wheelR );
          for ( const w of cart.wheels.children ) { w.rotation.z = -wheelTurn; }
          // gauge: PhET's needle angle (2D, y down) mirrored into y up; shown with PhET's gauge, hidden while turning
          gauge.visible = gaugeNode.visible && k.mode !== 'orbit';
          if ( needleNode ) { const m = needleNode.matrix; gauge.userData.needle.rotation.z = -Math.atan2( m.m10(), m.m00() ); }
          for ( const u of updates ) { u( k, dt ); }
        }
      };
    }

    // =====================================================================================================================
    // 운동 / 마찰 / 가속 (motion screens)
    // =====================================================================================================================
    function motion() {
      const updates = [];
      const hasIce = !!kit.node( 'iceOverlay' );
      const groundNode = kit.node( 'groundImage' );
      const tileImg = groundNode.image;
      const brick = colourOf( tileImg, [ 0.25, 0.3, 0.45, 0.7 ], soilColour, { minL: 0.15 } );
      const mortar = colourOf( tileImg, [ 0, 0, 1, 0.1 ], shade( soilColour, 0.5 ), { minL: 0.02 } );
      // road (follows PhET's scrolling ground picture: local px, tile period 120): brick face, soil below, sheared top
      const groundRoot = follow( 'groundImage' );
      const gIn = new Group(); gIn.scale.y = -1; groundRoot.add( gIn );
      const tileW = 120, X0 = -1560, X1 = 3240, top = MOTION.ground - groundNode.y; // road surface (local y), PhET's floor 362
      const bandH = groundNode.localBounds.maxY - top;
      const mortarTex = own( canvasTexture( 64, 32, g => { g.fillStyle = cssOf( mortar ); g.fillRect( 0, 0, 64, 32 ); }, true ) );
      const face = new Mesh( own( new PlaneGeometry( X1 - X0, bandH ) ), std( mortar, { roughness: 0.95, map: mortarTex } ) );
      face.position.set( ( X0 + X1 ) / 2, -( top + bandH / 2 ), MOTION.soilZ ); face.receiveShadow = true; face.userData.noPick = true; gIn.add( face );
      const nB = Math.round( ( X1 - X0 ) / tileW ) * 2;
      const brickGeo = own( new RoundedBoxGeometry( tileW / 2 - 5, bandH - 9, 10, 2, 2 ) );
      const bricks = new InstancedMesh( brickGeo, phys( brick, { roughness: 0.82, clearcoat: 0.1 } ), nB );
      { const M = new Matrix4(); for ( let i = 0; i < nB; i++ ) { M.makeTranslation( X0 + ( i + 0.5 ) * tileW / 2, -( top + bandH / 2 ), MOTION.soilZ - 2 ); bricks.setMatrixAt( i, M ); } }
      bricks.receiveShadow = true; bricks.userData.noPick = true; gIn.add( bricks );
      const soilFace = new Mesh( own( new PlaneGeometry( X1 - X0, 2400 ) ), soilMat ); soilFace.position.set( ( X0 + X1 ) / 2, -( top + bandH + 1200 ), MOTION.soilZ ); soilFace.receiveShadow = true; soilFace.userData.noPick = true; gIn.add( soilFace );
      // road top: packed sand in PhET's ground colour, gravel specks by PhET's own rule (speck count proportional to friction)
      const sand = soilColour.clone().lerp( col.surface, 0.18 );
      const roadCanvas = document.createElement( 'canvas' ); roadCanvas.width = 240; roadCanvas.height = 240;
      const roadTex = own( new CanvasTexture( roadCanvas ) ); roadTex.colorSpace = SRGBColorSpace; roadTex.wrapS = roadTex.wrapT = RepeatWrapping; roadTex.anisotropy = 4;
      let specks = -1;
      const paintRoad = mu => {
        const n = hasIce ? Math.max( 0, Math.round( ( mu - 0.05 ) / ( 0.5 - 0.05 ) * 400 ) ) : 0; // PhET MovingBackgroundNode: linear(0.1 * MAX, MAX, 0, 400, mu)
        if ( n === specks ) { return; }
        specks = n;
        const g = roadCanvas.getContext( '2d' ), rnd = seeded( 5 );
        g.fillStyle = cssOf( sand ); g.fillRect( 0, 0, 240, 240 );
        for ( let i = 0; i < 900; i++ ) { g.fillStyle = cssOf( shade( sand, 0.85 + 0.3 * rnd() ), 0.5 ); g.fillRect( rnd() * 240, rnd() * 240, 2, 2 ); }
        for ( let i = 0; i < n * 2; i++ ) { const k = i % 10 === 0 ? 1.6 : i % 2 ? 0.25 : 0.55; g.fillStyle = cssOf( shade( sand, k ) ); g.beginPath(); g.arc( rnd() * 240, rnd() * 240, 1 + rnd() * 1.4, 0, Math.PI * 2 ); g.fill(); }
        roadTex.needsUpdate = true;
      };
      paintRoad( kit.read( 'friction' ) || 0 );
      const roadStage = makeStage( groundRoot, SHEAR_K, MOTION.soilZ );
      const roadMat = std( new Color( 1, 1, 1 ), { map: roadTex, vertexColors: true, roughness: 0.92 } );
      roadTex.repeat.set( 1, 1 );
      const road = groundTop( roadStage, top, MOTION.farZ, MOTION.soilZ, X0, X1, roadMat );
      { const uv = road.geometry.attributes.uv; for ( let i = 0; i < uv.count; i++ ) { uv.setX( i, uv.getX( i ) * 256 / tileW ); uv.setY( i, uv.getY( i ) * 256 / 240 ); } }
      kit.register( 'ground', groundRoot, { anchor: [ groundNode.localBounds.centerX, groundNode.localBounds.centerY, 0 ] } );

      // ice (friction 0): glaze on the road top and the brick face, icicles hanging from the edge (PhET's own switch)
      let ice = null, icicleRoot = null;
      if ( hasIce ) {
        const iceMat = phys( col.glass, { transparent: true, opacity: 0.55, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false } );
        ice = new Group();
        const sheet = new Mesh( own( new PlaneGeometry( X1 - X0, MOTION.soilZ - MOTION.farZ ) ), iceMat ); sheet.rotation.x = -Math.PI / 2; sheet.position.set( ( X0 + X1 ) / 2, -top + 0.6, ( MOTION.soilZ + MOTION.farZ ) / 2 ); sheet.userData.noPick = true;
        const iceStage = makeStage( groundRoot, SHEAR_K, MOTION.soilZ ); iceStage.add( sheet );
        const glaze = new Mesh( own( new PlaneGeometry( X1 - X0, bandH + 2 ) ), iceMat ); glaze.position.set( ( X0 + X1 ) / 2, -( top + bandH / 2 ), MOTION.soilZ + 3.5 ); glaze.userData.noPick = true; ice.add( glaze );
        ice.userData.sheet = sheet; gIn.add( ice );
        kit.register( 'ice', ice, { anchor: [ groundNode.localBounds.centerX, -groundNode.localBounds.centerY, 0 ] } );
        const iceLayer = kit.node( 'iceLayer' );
        icicleRoot = follow( 'iceLayer' );
        const icIn = new Group(); icIn.scale.y = -1; icicleRoot.add( icIn );
        const icMat = phys( col.glass, { transparent: true, opacity: 0.7, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.5, depthWrite: false } );
        iceLayer.children.forEach( ( c, i ) => { const b = c.bounds; const g = buildIcicles( b.width, b.height, icMat, 21 + i ); g.position.set( b.minX, -b.minY, MOTION.soilZ + 4 ); icIn.add( g ); } );
        kit.register( 'icicles', icicleRoot, { anchor: [ 0, 0, 0 ] } );
      }

      // mountains and clouds (PhET's parallax layer); mountain feet lifted onto the 「고정」 horizon, eased off while turning
      const layer = kit.node( 'mountains' );
      const sceneryRoot = follow( 'mountains' );
      const scIn = new Group(); scIn.scale.y = -1; sceneryRoot.add( scIn );
      const lift = new Group(); scIn.add( lift );
      const mtImg = layer.children[ 0 ].image, cloudImg = layer.children[ 3 ].image;
      const mm = { rock: std( colourOf( mtImg, [ 0, 0.5, 1, 1 ], col.metal, { maxL: 0.85 } ), { roughness: 0.95, flatShading: true } ), snow: std( col.surface, { roughness: 0.6, flatShading: true } ) };
      const cloudMat = std( colourOf( cloudImg, [ 0.2, 0.2, 0.8, 0.8 ], col.surface, { minL: 0.6 } ), { roughness: 1, emissive: col.surface, emissiveIntensity: 0.25 } );
      layer.children.forEach( ( c, i ) => {
        const b = c.bounds;
        if ( i < 3 ) { const g = buildMountains( b.width, b.height, mm, 31 + i ); g.position.set( b.minX, -b.maxY, MOTION.farZ - 30 ); g.traverse( o => { o.userData.noPick = true; } ); lift.add( g ); }
        else { const g = buildCloud( b.width, b.height, cloudMat, 41 + i ); g.position.set( b.minX, -b.minY, MOTION.farZ - 60 ); g.traverse( o => { o.userData.noPick = true; } ); scIn.add( g ); }
      } );
      kit.register( 'scenery', sceneryRoot, { anchor: [ 0, 0, 0 ] } );

      // toolboxes: trays in front of the soil face (PhET's two toolbox rectangles)
      const trayMat = phys( paintColour( kit.node( 'toolboxes' ).children[ 0 ].fill, col.plastic ), { roughness: 0.5, clearcoat: 0.3 } );
      for ( const r of kit.node( 'toolboxes' ).children ) {
        const b = r.bounds;
        flat.add( buildTray( b.minX + 0.5, b.minY + 0.5, b.maxX - 0.5, b.maxY - 0.5, 583, MOTION.trayBack, MOTION.trayFront, trayMat ) );
      }

      // ---- skateboard (운동 screen) --------------------------------------------------------------------------------------
      let board = null, boardTurn = 0;
      if ( kit.node( 'skateboard' ) ) {
        const sn = kit.node( 'skateboard' ), s = sn.getScaleVector().x, lb = sn.localBounds;
        const img = sn.image;
        const sm = {
          deck: phys( colourOf( img, [ 0.3, 0.05, 0.7, 0.3 ], col.rubber, { minL: 0.03 } ), { roughness: 0.6, clearcoat: 0.3 } ),
          grip: std( col.rubber, { roughness: 1 } ), truck: phys( col.metal, { metalness: 1, roughness: 0.3 } ),
          wheel: phys( colourOf( img, [ 0.1, 0.6, 0.3, 1 ], col.plastic, { minS: 0.3 } ), { roughness: 0.4, clearcoat: 0.6 } )
        };
        const root = follow( 'skateboard' ); root.name = 'skateboard';
        const inn = new Group(); inn.scale.y = -1; root.add( inn );
        board = buildSkateboard( lb.width, lb.height, ( 334 - sn.y ) / s, sm );
        board.scale = s;
        inn.add( board.group );
        kit.register( 'skateboard', root, { anchor: [ lb.centerX, lb.centerY, 0 ] } );
        kit.register( 'skateWheels', inn, { anchor: [ lb.centerX, -lb.centerY, 0 ], value: () => boardTurn } );
      }

      // ---- the pusher (PhET's 65 pictures: straight on, fallen, 31 push frames each way) ---------------------------------
      const figs = figureKit();
      const pusherNode = kit.node( 'pusher' );
      const pusherRoot = follow( 'pusher' ); pusherRoot.name = 'pusher';
      const pusherMat = new Group(); pusherMat.matrixAutoUpdate = false; pusherRoot.add( pusherMat );
      const pFlip = new Group(); pFlip.scale.y = -1; pusherMat.add( pFlip );
      const pusherFig = figs.make(); pFlip.add( pusherFig );
      const wood = colourOf( pusherNode.children[ 0 ].image, [ 0, 0, 1, 1 ], col.floor, { minS: 0.45, minL: 0.4 } );
      let pusherKey = '', pusherCentre = new Vector3();
      kit.register( 'pusher', pusherRoot, { anchor: [ 0, 0, 0 ], points: () => [ pusherCentre.clone() ] } );

      // ---- items: two pools over the model's item list (in the toolboxes / on the stack) ----------------------------------
      const itemGeo = new Map(), halfDepth = new WeakMap(); // view node of an item -> half its 3D depth (world px)
      const labelMat = phys( col.surface, { roughness: 0.6 } );
      const waterMat = phys( col.water, { transparent: true, opacity: 0.8, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.2 } );
      const nodeOfItem = ( parent, rec ) => {
        const p = rec.positionProperty;
        return p ? parent.children.find( c => Math.abs( c.translation.x - p.x ) < 1e-6 && Math.abs( c.translation.y - p.y ) < 1e-6 ) || null : null;
      };
      const buildItem = ( name, img, w, h ) => {
        const key = `${name}:${w}x${h}`;
        if ( itemGeo.has( key ) ) { return itemGeo.get( key ); }
        let made;
        if ( name.startsWith( 'crate' ) ) {
          const lightW = colourOf( img, [ 0.3, 0.3, 0.7, 0.7 ], col.floor ), darkW = colourOf( img, [ 0.02, 0.02, 0.98, 0.06 ], shade( col.floor, 0.6 ) );
          const plankTex = own( canvasTexture( 128, 128, g => { g.fillStyle = cssOf( lightW ); g.fillRect( 0, 0, 128, 128 ); for ( let i = 0; i < 5; i++ ) { g.fillStyle = cssOf( shade( lightW, 0.62 ) ); g.fillRect( i * 25.6, 0, 1.6, 128 ); } const rnd = seeded( 9 ); for ( let i = 0; i < 260; i++ ) { g.fillStyle = cssOf( shade( lightW, 0.85 + 0.25 * rnd() ), 0.5 ); g.fillRect( rnd() * 128, rnd() * 128, 0.8, 6 + 12 * rnd() ); } } ) );
          made = buildCrate( w, h, { planks: phys( new Color( 1, 1, 1 ), { map: plankTex, roughness: 0.8 } ), frame: phys( darkW, { roughness: 0.75 } ) } );
        }
        else if ( name === 'fridge' ) { made = buildFridge( w, h, { paint: phys( colourOf( img, [ 0.3, 0.6, 0.7, 0.9 ], col.plastic ), { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 } ), chrome: phys( col.metal, { metalness: 1, roughness: 0.15 } ), dark: std( col.rubber, { roughness: 0.8 } ) } ); }
        else if ( name === 'trash' ) { made = buildTrash( w, h, { galv: phys( colourOf( img, [ 0.2, 0.3, 0.8, 0.9 ], col.metal ).lerp( col.metal, 0.5 ), { metalness: 0.9, roughness: 0.38 } ) } ); }
        else if ( name === 'mystery' ) { made = buildGift( w, h, { paper: phys( colourOf( img, [ 0.08, 0.6, 0.3, 0.95 ], col.plastic ), { roughness: 0.55, clearcoat: 0.3 } ), ribbon: phys( colourOf( img, [ 0.44, 0.65, 0.56, 0.95 ], col.plastic, { minS: 0.4 } ), { roughness: 0.35, sheen: 1, clearcoat: 0.4 } ) } ); }
        else if ( name === 'bucket' ) {
          made = buildBucket( w, h, { shell: phys( colourOf( img, [ 0.2, 0.3, 0.8, 0.9 ], col.glass ), { transparent: true, opacity: 0.38, roughness: 0.15, clearcoat: 1, depthWrite: false, side: DoubleSide } ), shellRim: phys( col.metal, { metalness: 0.9, roughness: 0.3 } ), water: waterMat } );
        }
        itemGeo.set( key, made || null );
        return made || null;
      };
      const PEOPLE = new Set( [ 'girl', 'man' ] );
      const makeItemPool = poolId => kit.pool( poolId, {
        create: rec => {
          const o = new Group(), inner = new Group(); inner.scale.y = -1; o.add( inner );
          o.name = `${poolId}:${rec.name}`;
          o.userData = { inner, key: '', z: null, prop: null, fig: null, label: null, labelKey: '' };
          return o;
        },
        update: ( o, rec, info, k ) => {
          const parent = kit.node( poolId === 'toolItems' ? 'itemToolbox' : 'stackGroup' );
          const n = nodeOfItem( parent, rec );
          const ud = o.userData;
          if ( !n ) { return; }
          const im = n.normalImageNode || n.children.find( c => c._image );
          const w = im.imageWidth, h = im.imageHeight, flipped = im.matrix.m00() < 0, s = n.getScaleVector().x;
          const name = rec.name;
          const mode = rec.modeProperty;
          const lane = mode === 'onStack' || mode === 'animatingToStack' ? 0 : mode === 'inToolbox' || mode === 'animatingToToolbox' ? MOTION.homeLane : MOTION.dragLane;
          let pose = 'prop';
          if ( PEOPLE.has( name ) ) { pose = h / w > 2 ? 'Stand' : n.sittingImageNode && im.image === n.sittingImageNode.image ? 'Sit' : 'Hold'; }
          const key = `${name}:${w}x${h}:${pose}:${flipped}`;
          if ( key !== ud.key ) {
            ud.key = key;
            ud.inner.clear();
            if ( PEOPLE.has( name ) ) {
              if ( !ud.colour ) { ud.colour = colourOf( im.image, pose === 'Stand' ? [ 0.25, 0.33, 0.75, 0.47 ] : [ 0.55, 0.5, 0.9, 0.7 ], col.plastic, { minS: 0.25 } ); }
              const fig = figs.make(); ud.inner.add( fig );
              const f = figs.geometry( `${name}${pose}:${w}x${h}:${flipped}`, () => { const base = POSES[ `${name}${pose}` ]; const p = scaleTo( base, w, h ); return flipped ? mirrorPose( p ) : p; } );
              fig.userData.set( f, figs.materials( ud.colour, 'paint' ) );
              ud.depth = POSES[ `${name}${pose}` ].chest.l * 2.4;
            }
            else {
              const made = buildItem( name, im.image, w, h );
              if ( made ) {
                const g = made.group.clone( true );
                if ( flipped ) { g.scale.x = -1; g.position.x = w; }
                ud.inner.add( g ); ud.depth = made.depth;
                ud.water = made.water ? findClone( g, made.group, made.water ) : null;
                if ( ud.water ) { ud.water.geometry = new BufferGeometry(); ud.waterWalls = made.walls; ud.waterKey = ''; }
              }
            }
            ud.inner.traverse( m => { if ( m.isMesh && !m.userData.noShadow ) { m.castShadow = true; m.receiveShadow = true; } } );
          }
          // place: anchor at the node's box centre (V13), the picture in node px below a y flip, depth lane by the item's mode
          const lb = n.localBounds;
          halfDepth.set( n, ( ud.depth || 60 ) * s / 2 );
          o.position.set( lb.centerX, lb.centerY, 0 );
          const target = lane / s;
          ud.z = ud.z === null ? target : ud.z + ( target - ud.z ) * Math.min( 1, ( ud.dt || 0.016 ) * 10 );
          ud.inner.position.set( -lb.centerX, -lb.centerY, ud.z );
          // PhET's mass label: a white card behind the 2D text (the label's own background is hidden with the art)
          const label = n.labelNode;
          if ( label && label.visible && k.mode === 'fixed' ) {
            const b = label.bounds, lk = `${b.width.toFixed( 1 )}x${b.height.toFixed( 1 )}`;
            if ( lk !== ud.labelKey ) {
              ud.labelKey = lk;
              if ( ud.label ) { ud.label.removeFromParent(); ud.label.geometry.dispose(); }
              ud.label = new Mesh( new RoundedBoxGeometry( b.width, b.height, 1.5, 2, Math.min( b.height / 2 - 0.1, 10 / s ) ), labelMat );
              o.add( ud.label );
            }
            ud.label.visible = true;
            ud.label.position.set( b.centerX - lb.centerX, b.centerY - lb.centerY, ud.z + ( ud.depth || 60 ) / 2 + 2 );
          }
          else if ( ud.label ) { ud.label.visible = false; }
          // the bucket's water: PhET's own water polygon (its two surface corners) turned into the 3D surface
          if ( ud.water ) {
            const path = n.children.find( c => c._shape && c !== im && c !== label );
            const pts = path && path.shape && path.shape.subpaths[ 0 ] && path.shape.subpaths[ 0 ].points;
            if ( pts && pts.length >= 4 ) {
              const W = ud.waterWalls, a = pts[ 0 ], b = pts[ 3 ];
              const wk = `${a.y.toFixed( 2 )}:${b.y.toFixed( 2 )}`;
              if ( wk !== ud.waterKey ) {
                ud.waterKey = wk;
                ud.water.geometry.dispose();
                ud.water.geometry = waterGeometry( W, { x: a.x - W.cx, y: a.y }, { x: b.x - W.cx, y: b.y } );
                ud.water.position.x = W.cx;
                ud.tilt = surfaceTilt( a, b ).angle;
              }
            }
          }
        }
      } );
      makeItemPool( 'toolItems' );
      makeItemPool( 'stackItems' );

      return {
        update( k, dt ) {
          const x = k.read( 'position' ) || 0;
          if ( board ) { boardTurn = rollAngle( x * 10, board.wheelR * board.scale ); for ( const w of board.wheels ) { w.rotation.z = -boardTurn; } }
          if ( hasIce ) {
            paintRoad( k.read( 'friction' ) || 0 );
            ice.visible = kit.node( 'iceOverlay' ).visible; ice.userData.sheet.visible = ice.visible;
            icicleRoot.visible = kit.node( 'iceLayer' ).visible;
          }
          lift.position.y = MOTION.horizonLift * shear;
          // pusher: the picture PhET shows now, its matrix, and the matching pose
          const kids = pusherNode.children;
          const idx = kids.findIndex( c => c.visible );
          if ( idx >= 0 ) {
            const c = kids[ idx ], m = c.matrix, w = c.imageWidth, h = c.imageHeight;
            // depth lane: on the skateboard screen the pusher walks beside the board (PhET lets his feet overlap its picture) and
            // reaches in to the load; a fallen pusher (legs spread along the floor) lies in front of the stack
            const sz = Math.hypot( m.m00(), m.m10() );
            const fallen = idx === 1 || idx === 2;
            let laneW = fallen ? PUSHER_LANE.fallen : board ? PUSHER_LANE.board : 0;
            { // a load item above the one he pushes that reaches over his picture (a wide box on the girl): he steps in front of it
              const pb = c.bounds, kidsS = kit.node( 'stackGroup' ).children;
              const bottom = kidsS.reduce( ( a, q ) => ( !a || q.bounds.maxY > a.bounds.maxY ? q : a ), null );
              for ( const q of kidsS ) {
                const qb = q.bounds;
                if ( ( q === bottom && !fallen ) || qb.maxX < pb.minX + 2 || qb.minX > pb.maxX - 2 || qb.maxY < pb.minY + 2 || qb.minY > pb.maxY - 2 ) { continue; }
                laneW = Math.max( laneW, Math.round( ( halfDepth.get( q ) || 40 ) + PUSHER_LANE.clear ) );
              }
            }
            const laneL = laneW / sz, reach = Math.max( 4, laneW - 34 ) / sz;
            const key = `${idx}:${w}x${h}:${laneW}`;
            if ( key !== pusherKey ) {
              pusherKey = key;
              const f = figs.geometry( `pusher:${key}`, () => {
                const p = idx === 0 ? scaleTo( POSES.pushStraight, w, h ) : fallen ? scaleTo( POSES.pushFallen, w, h ) : pushFrame( Math.floor( ( idx - 3 ) / 2 ), w, h );
                if ( !laneL || fallen || idx === 0 ) { return p; }
                const zs = p.chest.l * 0.92; // hands reach back in depth to the load's side face
                return { ...p, armN: [ [ ...p.armN[ 0 ].slice( 0, 2 ), zs ], [ ...p.armN[ 1 ].slice( 0, 2 ), ( zs - laneL + reach + 6 / sz ) / 2 ], [ ...p.armN[ 2 ].slice( 0, 2 ), -laneL + reach + 6 / sz ] ],
                  armF: [ [ ...p.armF[ 0 ].slice( 0, 2 ), -zs ], [ ...p.armF[ 1 ].slice( 0, 2 ), ( -zs - laneL + reach - 6 / sz ) / 2 ], [ ...p.armF[ 2 ].slice( 0, 2 ), -laneL + reach - 6 / sz ] ] };
              } );
              pusherFig.userData.set( f, figs.materials( wood, 'wood' ) );
            }
            pFlip.position.z = laneL;
            pusherMat.matrix.set( m.m00(), m.m01(), 0, m.m02(), m.m10(), m.m11(), 0, m.m12(), 0, 0, sz, 0, 0, 0, 0, 1 );
            pusherMat.matrixWorldNeedsUpdate = true;
            const b = c.bounds; pusherCentre.set( b.centerX, b.centerY, 0 );
          }
        }
      };
    }

    /** A pose at another picture size (the people's pictures differ a little between PhET's regions). */
    function scaleTo( p, w, h ) {
      if ( Math.abs( p.w - w ) < 0.01 && Math.abs( p.h - h ) < 0.01 ) { return p; }
      const sx = w / p.w, sy = h / p.h, s = Math.sqrt( sx * sy );
      const f = q => ( q.length === 3 ? [ q[ 0 ] * sx, q[ 1 ] * sy, q[ 2 ] * s ] : [ q[ 0 ] * sx, q[ 1 ] * sy ] );
      const out = { ...p, w, h, size: p.size * sy, head: { ...p.head, c: f( p.head.c ), a: p.head.a * s, b: p.head.b * s }, neck: p.neck.map( f ), chest: { ...p.chest, c: f( p.chest.c ), a: p.chest.a * s, s: p.chest.s * s, l: p.chest.l * s }, pelvis: { ...p.pelvis, c: f( p.pelvis.c ), a: p.pelvis.a * s, s: p.pelvis.s * s, l: p.pelvis.l * s }, waist: f( p.waist ) };
      for ( const k of [ 'armN', 'armF', 'legN', 'legF' ] ) { out[ k ] = p[ k ].map( f ); }
      return out;
    }
    /** The mesh of a deep clone that corresponds to `target` in the original group. */
    function findClone( clone, original, target ) {
      const a = [], b = [];
      original.traverse( o => a.push( o ) ); clone.traverse( o => b.push( o ) );
      const i = a.indexOf( target );
      return i >= 0 ? b[ i ] : null;
    }
    function cartWallX( y, side ) {
      const t = ( y - CART.binTop ) / ( CART.binBottom - CART.binTop );
      return side < 0 ? CART.rimL + ( CART.botL - CART.rimL ) * t : CART.rimR + ( CART.botR - CART.rimR ) * t;
    }
  }
};
