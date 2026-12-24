// build-an-atom (screens 「원자 만들기」 and 「기호」) as a real-time 3D tabletop: glossy protons, neutrons and electrons at PhET's sizes,
// three painted metal pails, the atom with its two electron shells (「궤도」) or its electron cloud (「구름」). World units are layout px of
// the PhET screen (y up). Read-only: every particle place comes from the model (kit.read of the particle lists, mapped by the screen's
// own model-view transform), the shell radii and the bucket geometry too. The fixed view is orthographic (truth projection "ortho"):
// depth never moves a sphere on screen, so the nucleus can be packed in 3D (pack.mjs) and still sit on PhET's discs to the pixel.
//
// Hidden 2D nodes and what is drawn instead: the particle views (bucket layer + the eight atom layers), the bucket holes and fronts
// (their labels stay), the shell circles and the 2D cloud. Grabbing works as in 2D: the press goes to the hidden PhET nodes.
// Two grabbable objects (V15 hitbox): 'buckets' (the three pail fronts + every particle PhET keeps in the bucket layer: a press on a
// pail front takes the nearest particle out, as in 2D) and 'atom' (every particle in the atom's layers + the cloud, which hands out an
// electron when pressed).
import {
  Group, Mesh, Color, Vector3, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial,
  SphereGeometry, CylinderGeometry, LatheGeometry, TorusGeometry, PlaneGeometry, CapsuleGeometry, InstancedMesh, Matrix4, Quaternion,
  CanvasTexture, SRGBColorSpace, BackSide, FrontSide, DoubleSide, PMREMGenerator, BufferAttribute, MathUtils, Vector2
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { cloudRadius } from './derive.mjs';
import { packNucleus, stackForward, behind, separation } from './pack.mjs';

const HOLE_PROPORTION = 0.25; // phetcommon Bucket HOLE_ELLIPSE_HEIGHT_PROPORTION (pinned 5d5598a): hole ellipse height / bucket height
const LAYERS = 8;             // shred AtomNode INITIAL_NUMBER_OF_PARTICLE_LAYERS (pinned fa857e5): layer 0 = front (electrons, dragged)
const USED_LAYERS = 6;        // build-an-atom BAAModel: nucleons have maxZLayer 5, so AtomNode layers 6 and 7 always stay empty
const DRAG_Z = 90;            // a particle being dragged rides in front of everything (PhET draws it in the atom's front layer, above the pails)
const ROW_DZ = 2;             // bucket rows: each row 2 px nearer the viewer (adjacent rows touch on screen: 2r apart exactly)
const MEAN_WEIGHT = 0.7;     // sphere albedo: legend colour moved this far toward PhET's 2D gradient average (see the materials)
const DASH = 4, DASH_GAP = 5, DASH_R = 0.8; // shred ElectronShellView: lineDash [ 4, 5 ], line width 1.5

const clean = s => String( s || '' ).replace( /[‪-‮⁦-⁩]/g, '' ).trim();
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
const hex = c => `#${c.getHexString()}`;

/** A scenery paint stop colour (Color, Property of one, CSS string) as sRGB 0..255 [ r, g, b ], or null. */
function stopRGB( c ) {
  let v = c;
  if ( v && typeof v === 'object' && v.r === undefined && 'value' in v ) { v = v.value; }
  if ( v && typeof v === 'object' && typeof v.r === 'number' ) { return [ v.r, v.g, v.b ]; }
  if ( typeof v === 'string' ) { const k = new Color(), o = {}; try { k.setStyle( v ); } catch ( e ) { return null; } k.getRGB( o, SRGBColorSpace ); return [ o.r * 255, o.g * 255, o.b * 255 ]; }
  return null;
}

/**
 * The average colour PhET's 2D particle shows: its sphere node's radial gradient (highlight stop -> main stop), averaged over the disc
 * the node fills, in sRGB as the canvas blends it. Read at run time from one particle view (null when no gradient is found).
 * COLOUR-FROM-PICTURE RULE (shared with balloons-and-static-electricity scene.mjs pictureColor and energy-skate-park-basics figure.mjs
 * characterLook): a sampled pixel counts when alpha >= 200 and it is not outline ink (luma 0.3 r + 0.59 g + 0.11 b < 40); a white
 * highlight (min channel > 215) is dropped only where the picture has one that is not the object's colour. This sampler reads no
 * pixels: it integrates PhET's gradient between its stops analytically (every point of the disc is opaque paint, no ink, and the
 * highlight stop IS part of the colour the canvas shows), so none of the cut-offs apply here.
 * @param {any} particleView a scenery node that draws one particle (the gradient-filled circle is it or a descendant)
 */
function sphereMean( particleView ) {
  const find = n => ( n.fill && Array.isArray( n.fill.stops ) && n.fill.stops.length > 1 ? n : n.children.map( find ).find( Boolean ) || null );
  const node = particleView && find( particleView );
  if ( !node ) { return null; }
  const g = node.fill, stops = g.stops.map( st => ( { t: st.ratio, c: stopRGB( st.color ) } ) );
  if ( stops.some( st => !st.c ) || !g.start || !g.end ) { return null; }
  const b = node.localBounds, R = Math.min( b.width, b.height ) / 2, cx = b.centerX, cy = b.centerY;
  const c0 = g.start, d = { x: g.end.x - g.start.x, y: g.end.y - g.start.y }, r0 = g.startRadius || 0, dr = ( g.endRadius || 0 ) - r0;
  const ratioAt = ( x, y ) => { // canvas two-circle radial gradient: the largest t with |p - c(t)| = r(t), r(t) >= 0
    const qx = x - c0.x, qy = y - c0.y, A = d.x * d.x + d.y * d.y - dr * dr, B = -2 * ( qx * d.x + qy * d.y + r0 * dr ), C = qx * qx + qy * qy - r0 * r0;
    const ts = Math.abs( A ) < 1e-9 ? [ -C / B ] : ( () => { const D = B * B - 4 * A * C; if ( D < 0 ) { return []; } const s = Math.sqrt( D ); return [ ( -B + s ) / ( 2 * A ), ( -B - s ) / ( 2 * A ) ]; } )();
    const ok = ts.filter( t => r0 + t * dr >= 0 );
    return ok.length ? Math.min( 1, Math.max( 0, Math.max( ...ok ) ) ) : 1;
  };
  const colourAt = t => {
    let i = 0; while ( i < stops.length - 2 && t > stops[ i + 1 ].t ) { i++; }
    const a = stops[ i ], z = stops[ i + 1 ], u = z.t > a.t ? Math.min( 1, Math.max( 0, ( t - a.t ) / ( z.t - a.t ) ) ) : 1;
    return a.c.map( ( v, k ) => v + ( z.c[ k ] - v ) * u );
  };
  const sum = [ 0, 0, 0 ]; let n = 0;
  for ( let i = 0; i < 41; i++ ) {
    for ( let j = 0; j < 41; j++ ) {
      const x = cx + R * ( i / 20 - 1 ), y = cy + R * ( j / 20 - 1 );
      if ( ( x - cx ) ** 2 + ( y - cy ) ** 2 > R * R ) { continue; }
      const c = colourAt( ratioAt( x, y ) ); sum[ 0 ] += c[ 0 ]; sum[ 1 ] += c[ 1 ]; sum[ 2 ] += c[ 2 ]; n++;
    }
  }
  return n ? new Color().setRGB( sum[ 0 ] / n / 255, sum[ 1 ] / n / 255, sum[ 2 ] / n / 255, SRGBColorSpace ) : null;
}

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      proton: C( T.physics.proton ), neutron: C( T.physics.neutron ), electron: C( T.physics.electron ),
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), text: C( T.text ), textOnDark: C( T.textOnDark ),
      surface: C( T.surface ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor ), canvasDark: C( T.canvasDark )
    };
    // particle colours: PhET's own (each particle's colorProperty, the colour of the 2D count panel and the 2D pails), read from the
    // model at runtime; the physics tokens are only the fallback when a colour cannot be read
    const modelColour = c => ( c && typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number' ? new Color().setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ) : null );
    for ( const rec of [ ...( kit.read( 'nucleons' ) || [] ), ...( kit.read( 'electrons' ) || [] ) ] ) {
      const c = modelColour( rec.colorProperty );
      if ( c && !col[ `${rec.typeProperty}Model` ] ) { col[ rec.typeProperty ] = c; col[ `${rec.typeProperty}Model` ] = true; }
    }
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };

    // ---- environment and light rig (restored on dispose) ---------------------------------------------------------------
    let envTarget = null;
    { const pm = new PMREMGenerator( kit.renderer ); envTarget = pm.fromScene( new RoomEnvironment(), 0.04 ); pm.dispose(); }
    const envBefore = kit.scene.environment, envIntensityBefore = kit.scene.environmentIntensity;
    kit.scene.environment = envTarget.texture; kit.scene.environmentIntensity = 0.55;
    const { ambient, key, fill } = kit.lights;
    const rig = [ [ ambient, ambient.intensity ], [ key, key.intensity ], [ fill, fill.intensity ] ];
    ambient.intensity *= 0.25; key.intensity *= 0.95; fill.intensity *= 0.45;

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const ball = c => phys( c, { roughness: 0.26, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.95 } );
    // sphere colour per type: PhET paints each particle as a radial gradient from a white highlight to its legend colour (the model
    // colour: the neutron is a near-black grey, 12 of 255), so the 2D particle reads as its gradient's average (mid grey for the neutron) while a plain
    // albedo of the legend colour renders near black. The 3D albedo is the legend colour moved MEAN_WEIGHT of the way to the average
    // of PhET's own gradient (read at run time from a particle view in PhET's bucket layer; the rest of the lightening comes from the
    // 3D highlight). MEAN_WEIGHT was set by measuring the average pixel colour of each pile in 2D and 3D (scene-work/build-an-atom/fix/
    // sample.py): the model colour alone gave neutron 46 against PhET's 106. Model colour alone when no gradient can be read.
    const views = kit.node( 'particleLayer' ).children;
    const sphereColour = type => {
      const m = sphereMean( views.find( v => v.particle && v.particle.typeProperty && v.particle.typeProperty.value === type ) );
      return m ? col[ type ].clone().lerp( m, MEAN_WEIGHT ) : col[ type ];
    };
    const mat = { proton: ball( sphereColour( 'proton' ) ), neutron: ball( sphereColour( 'neutron' ) ), electron: ball( sphereColour( 'electron' ) ) };
    const paint = c => phys( c.clone().lerp( col.text, 0.38 ), { roughness: 0.34, metalness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.14, envMapIntensity: 0.8 } );
    const inside = c => phys( c.clone().lerp( col.text, 0.78 ), { roughness: 0.75, metalness: 0.1, side: BackSide, envMapIntensity: 0.25 } );
    const chrome = phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } );
    const shellMat = own( new MeshStandardMaterial( { color: col.electron, roughness: 0.45, metalness: 0.1, emissive: col.electron, emissiveIntensity: 0.25 } ) );

    // ---- frame: the screen view, y up, layout px --------------------------------------------------------------------------
    const root = new Group(); kit.follow( root, 'view' );
    const S = new Group(); S.matrixAutoUpdate = false; S.matrix.set( 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); root.add( S );
    // the screen's model-view transform (BAAScreenView: single point, scale 1, y inverted, model origin at 30 % / 45 % of the layout)
    const lb = view.layoutBounds;
    const OX = lb.minX + lb.width * 0.3, OY = lb.minY + lb.height * 0.45;
    const toLayout = p => ( { x: OX + p.x, y: OY - p.y } );

    // ---- seamless studio backdrop ------------------------------------------------------------------------------------------
    const SKY = 3600;
    const sky = new Mesh( own( new SphereGeometry( SKY, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 1400, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );

    // ---- pails: phetcommon Bucket geometry seen from slightly above, as PhET draws it --------------------------------------
    // The hole ellipse (height = 0.25 x bucket height, width = bucket width) is the rim circle tilted by alpha toward the viewer:
    // sin(alpha) = hole half-height / hole half-width. The front's straight sides run from the rim ends to +-0.4 w at 0.8 x the
    // container height, so a frustum (rim radius w/2, bottom radius 0.4 w) of axis length 0.8 hc / cos(alpha), tilted by alpha, has
    // PhET's outline (top edge = lower half of the hole, bottom edge = the tilted bottom circle, within 0.7 px of PhET's cubic).
    const bw = kit.read( 'bucketWidth' ), bh = kit.read( 'bucketHeight' );
    const RT = bw / 2, RB = 0.4 * bw, HOLE_RY = bh * HOLE_PROPORTION / 2;
    const ALPHA = Math.asin( HOLE_RY / RT ), CA = Math.cos( ALPHA ), SA = Math.sin( ALPHA );
    const HC = bh * ( 1 - HOLE_PROPORTION / 2 ), AXIS = 0.8 * HC / CA;
    const FRONT_CENTRE_Y = ( 0.8 * HC + bh * HOLE_PROPORTION * 0.6 * 0.75 ) / 2; // centre of the 2D front's bounds below the rim centre (0 .. bottom of its cubic)
    const LIP = 0.9;
    const bucketsGroup = new Group(); bucketsGroup.name = 'buckets'; S.add( bucketsGroup );
    const backGroup = new Group(); backGroup.name = 'bucketBacks'; S.add( backGroup );
    const profile = [ new Vector2( RT, 0 ), new Vector2( RB, -AXIS ) ];
    const halfLathe = front => own( new LatheGeometry( profile, 48, front ? -Math.PI / 2 : Math.PI / 2, Math.PI ) );
    const geo = {
      frontWall: halfLathe( true ), backWall: halfLathe( false ),
      lipHalf: own( new TorusGeometry( RT, LIP, 10, 48, Math.PI ) ),
      bottom: own( new CylinderGeometry( RB, RB, 0.8, 40 ) )
    };
    const tilt = g => { g.rotation.x = ALPHA; return g; };
    const buckets = {};
    const bucketDefs = [ [ 'proton', 'protonBucket', 'protonBucketPos', 'protonLabel', 'protonRadius' ], [ 'neutron', 'neutronBucket', 'neutronBucketPos', 'neutronLabel', 'neutronRadius' ], [ 'electron', 'electronBucket', 'electronBucketPos', 'electronLabel', 'electronRadius' ] ];
    for ( const [ type, id, posName, labelName, radiusName ] of bucketDefs ) {
      const bp = toLayout( kit.read( posName ) ), r = kit.read( radiusName );
      const c = col[ type ], outer = paint( c ), inner = inside( c );
      // front half: grabbable with the particles (PhET's BucketFront forwards a press to the nearest particle)
      const pivot = new Group(); pivot.position.set( bp.x, -bp.y, 0 ); bucketsGroup.add( pivot );
      const front = tilt( new Group() ); pivot.add( front );
      front.add( new Mesh( geo.frontWall, outer ), new Mesh( geo.frontWall, inner ) );
      const lipF = new Mesh( geo.lipHalf, chrome ); lipF.rotation.x = Math.PI / 2; front.add( lipF ); // half torus over z >= 0 (front)
      // back half, inside and false bottom: not grabbable (PhET's BucketHole has no input)
      const bpivot = new Group(); bpivot.position.set( bp.x, -bp.y, 0 ); backGroup.add( bpivot );
      const back = tilt( new Group() ); bpivot.add( back );
      back.add( new Mesh( geo.backWall, outer ), new Mesh( geo.backWall, inner ) );
      const lipB = new Mesh( geo.lipHalf, chrome ); lipB.rotation.x = -Math.PI / 2; back.add( lipB );
      const bottom = new Mesh( geo.bottom, inner.clone() ); own( bottom.material ); bottom.material.side = FrontSide; bottom.position.y = -AXIS + 0.4; back.add( bottom );
      // the stack rests on a raised floor just under PhET's bottom row (bottom row centre: 0.4 r below the rim centre, phetcommon SphereBucket)
      const floorY = -0.4 * r * CA - r - 0.3;
      const floorR = RT - ( RT - RB ) * ( -floorY / AXIS ) - 0.6;
      const floorMesh = new Mesh( own( new CylinderGeometry( floorR, floorR, 0.8, 40 ) ), inner.clone() ); own( floorMesh.material ); floorMesh.material.side = FrontSide;
      floorMesh.position.y = floorY - 0.4; back.add( floorMesh );
      // label on the pail (shown while turning, when PhET's flat label is put away): the model's own caption string
      const label = clean( kit.read( labelName ) );
      const tex = own( canvasTexture( 512, 128, ( g, w, h ) => {
        let fs = Math.round( h * 0.78 );
        g.font = `600 ${fs}px ${T.fontStack}`;
        const tw = g.measureText( label ).width;
        if ( tw > w * 0.92 ) { fs = Math.floor( fs * w * 0.92 / tw ); g.font = `600 ${fs}px ${T.fontStack}`; }
        g.fillStyle = hex( col.textOnDark ); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( label, w / 2, h / 2 + 4 );
      } ) );
      const decalMat = own( new MeshBasicMaterial( { map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: DoubleSide } ) );
      const t0 = 0.18, t1 = 0.78; // band of the wall height carrying the text
      const decalProfile = [ new Vector2( RT - ( RT - RB ) * t1 + 0.35, -AXIS * t1 ), new Vector2( RT - ( RT - RB ) * t0 + 0.35, -AXIS * t0 ) ];
      const decal = new Mesh( own( new LatheGeometry( decalProfile, 32, -0.8, 1.6 ) ), decalMat ); decal.renderOrder = 4; decal.userData.noPick = true; front.add( decal );
      // soft contact shadow on the floor under the pail
      buckets[ type ] = { pivot, front, bp, r, floorY, decalMat };
      kit.register( id, pivot, { anchor: [ 0, -FRONT_CENTRE_Y, 0 ] } );
    }
    // floor shadows: one soft blob per pail on the (tilted) floor plane through the pail bottoms
    const blobTexture = own( canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.text, 0.42 ) ); gr.addColorStop( 0.6, withAlpha( col.text, 0.14 ) ); gr.addColorStop( 1, withAlpha( col.text, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const blobMat = own( new MeshBasicMaterial( { map: blobTexture, transparent: true, depthWrite: false, toneMapped: false } ) );
    for ( const b of Object.values( buckets ) ) {
      const bpv = new Group(); bpv.position.set( b.bp.x, -b.bp.y, 0 ); backGroup.add( bpv );
      const fl = tilt( new Group() ); bpv.add( fl );
      const blob = new Mesh( own( new PlaneGeometry( RB * 2.9, RB * 2.2 ) ), blobMat ); blob.rotation.x = -Math.PI / 2; blob.position.set( 0, -AXIS - 0.6, 4 );
      blob.renderOrder = -5; blob.userData.noPick = true; fl.add( blob );
    }

    // ---- atom: shells (dashed rings), cloud, particles ---------------------------------------------------------------------
    const atomGroup = new Group(); atomGroup.name = 'atom'; S.add( atomGroup );
    const innerR = kit.read( 'innerShellRadius' ), outerR = kit.read( 'outerShellRadius' );
    const atomCentre = () => toLayout( kit.read( 'atomPos' ) || { x: 0, y: 0 } );
    const shells = new Group(); shells.name = 'shells'; S.add( shells );
    const dashGeo = own( new CapsuleGeometry( DASH_R, DASH - 2 * DASH_R, 3, 8 ) ); // along y
    const dashes = [];
    for ( const R of [ innerR, outerR ] ) { const n = Math.round( 2 * Math.PI * R / ( DASH + DASH_GAP ) ); for ( let i = 0; i < n; i++ ) { dashes.push( { R, a: ( i + 0.5 ) / n * Math.PI * 2 } ); } }
    const dashMesh = new InstancedMesh( dashGeo, shellMat, dashes.length ); dashMesh.frustumCulled = false; dashMesh.userData.noPick = true; shells.add( dashMesh );
    const m4 = new Matrix4(), q = new Quaternion(), zAxis = new Vector3( 0, 0, 1 ), one = new Vector3( 1, 1, 1 ), zero = new Vector3( 0, 0, 0 ), v3 = new Vector3();
    kit.register( 'shells', shells, { anchor: [ 0, 0, 0 ] } );

    // the 「구름」 cloud: a sphere whose back faces carry a soft density falling to 0 at its edge (drawn behind the nucleus, as in 2D)
    const cloudMat = own( new ShaderMaterial( {
      uniforms: { color: { value: col.electron.clone() }, strength: { value: 0.8 } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vP = mv.xyz; vN = normalize( normalMatrix * normal ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 color; uniform float strength; varying vec3 vN; varying vec3 vP; void main(){ vec3 v = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( -vP ); float c = abs( dot( normalize( vN ), v ) ); float rho = sqrt( max( 0.0, 1.0 - c * c ) ); float a = strength * pow( max( 0.0, 1.0 - rho / 0.95 ), 1.15 ); gl_FragColor = vec4( color, a ); }',
      transparent: true, depthWrite: false, side: BackSide
    } ) );
    const cloud = new Mesh( own( new SphereGeometry( 1, 48, 32 ) ), cloudMat ); cloud.renderOrder = 2; atomGroup.add( cloud );
    let cloudDiameter = 0;
    kit.register( 'cloudSize', cloud, { anchor: [ 0, 0, 0 ], value: () => cloudDiameter } );
    kit.register( 'cloudOn', cloud, { anchor: [ 0, 0, 0 ] } );

    // particles: one glossy sphere per model particle (the sim makes all 33 at start; they move between pails and atom)
    const unitSphere = own( new SphereGeometry( 1, 40, 28 ) );
    const parts = new Map(); // id -> { mesh, layer, visible }
    const partFor = rec => {
      let p = parts.get( rec.id );
      if ( !p ) {
        const m = new Mesh( unitSphere, mat[ rec.typeProperty ] || mat.neutron );
        m.scale.setScalar( rec.radius ); m.name = rec.typeProperty;
        p = { mesh: m, layer: null, visible: true };
        parts.set( rec.id, p );
      }
      return p;
    };

    // empty stand-ins for V13: the screen places of the spheres PhET keeps in each 2D layer (8 atom layers + the bucket layer)
    const layerOf = new Map(); // layer key -> Vector3[]
    const pointsHolder = key => { const g = new Group(); S.add( g ); kit.register( key, g, { points: () => layerOf.get( key ) || [] } ); };
    for ( let k = 0; k < USED_LAYERS; k++ ) { pointsHolder( `layer${k}` ); }
    pointsHolder( 'bucketSet' );

    kit.register( 'buckets', bucketsGroup, { draggable: true, node: [ 'particleLayer', 'bucketFronts' ], anchor: [ 0, 0, 0 ] } );
    kit.register( 'atom', atomGroup, { draggable: true, node: [ 'cloud', ...Array.from( { length: LAYERS }, ( _, k ) => `layer${k}` ) ], anchor: [ 0, 0, 0 ] } );

    const isAtom = c => !!c && typeof c === 'object' && 'nucleonRadius' in c;
    const isBucket = c => !!c && typeof c === 'object' && '_sphereRadius' in c;
    let decalAlpha = 0, last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const recs = [ ...( k.read( 'nucleons' ) || [] ), ...( k.read( 'electrons' ) || [] ) ];
        const cloudMode = !!kit.node( 'cloud' ).visible, shellMode = !!kit.node( 'shellView' ).visible;
        const ac = atomCentre();
        // classify every particle the way InteractiveSchematicAtom / AtomNode place its view
        const nucleus = [], atomElectrons = [], dragged = [], inBuckets = [];
        for ( const rec of recs ) {
          const p = partFor( rec );
          const c = rec.containerProperty, dragging = !!rec.isDraggingProperty, type = rec.typeProperty;
          const lp = toLayout( rec.positionProperty );
          const item = { rec, p, x: lp.x, y: lp.y, r: rec.radius, type };
          const inAtomNode = isAtom( c ) || dragging;
          p.layer = inAtomNode ? ( type === 'electron' ? 0 : Math.max( 0, Math.min( LAYERS - 1, rec.zLayerProperty | 0 ) ) ) : 'bucket';
          p.visible = !( type === 'electron' && isAtom( c ) && !dragging && cloudMode ); // AtomNode hides electrons in the cloud model
          p.mesh.visible = p.visible;
          if ( dragging ) { dragged.push( item ); }
          else if ( isAtom( c ) ) { ( type === 'electron' ? atomElectrons : nucleus ).push( item ); }
          else { item.bucket = buckets[ type ]; item.home = isBucket( c ); inBuckets.push( item ); }
          const parent = inAtomNode ? atomGroup : bucketsGroup;
          if ( p.mesh.parent !== parent ) { parent.add( p.mesh ); }
        }
        // depths: nucleus packed and centred on the atom plane; electrons in front of any nucleon they overlap; dragged ones in front
        const nz = packNucleus( nucleus.map( n => ( { x: n.x, y: n.y, r: n.r, layer: n.p.layer } ) ), ac );
        nucleus.forEach( ( n, i ) => { n.z = nz[ i ]; } );
        const placed = nucleus.map( n => ( { x: n.x, y: n.y, r: n.r, z: n.z } ) );
        const ez = stackForward( atomElectrons.filter( e => e.p.visible ).map( e => ( { x: e.x, y: e.y, r: e.r, base: 0 } ) ), placed );
        atomElectrons.filter( e => e.p.visible ).forEach( ( e, i ) => { e.z = ez[ i ]; placed.push( { x: e.x, y: e.y, r: e.r, z: e.z } ); } );
        atomElectrons.filter( e => !e.p.visible ).forEach( e => { e.z = 0; } );
        const dz = stackForward( dragged.map( d => ( { x: d.x, y: d.y, r: d.r, base: DRAG_Z } ) ), placed );
        dragged.forEach( ( d, i ) => { d.z = dz[ i ]; } );
        // bucket layer: rows of the SphereBucket stack (row 0 = bottom, 0.4 r below the rim centre, rows 2 r x 0.866 apart)
        const resting = [];
        for ( const b of inBuckets ) {
          const bk = b.bucket, row0 = bk.bp.y + 0.4 * bk.r, row = Math.round( ( row0 - b.y ) / ( 2 * bk.r * 0.866 ) );
          b.z = ROW_DZ * MathUtils.clamp( row, 0, 4 );
          const dest = toLayout( b.rec.destinationProperty );
          b.flying = Math.hypot( dest.x - b.x, dest.y - b.y ) > 1e-6 || !b.home; // PhET snaps a particle onto its destination at the end of a move
          if ( !b.flying ) { resting.push( { x: b.x, y: b.y, r: b.r, z: b.z } ); }
        }
        // on their way back: over the resting stack and over the ones that left earlier, under the atom (PhET's layer order:
        // the bucket layer is below the atom's layers); a flyer pushed under the atom also clears the flyers already placed
        const atomish = [ ...placed, ...dragged.map( d => ( { x: d.x, y: d.y, r: d.r, z: d.z } ) ) ], flown = [];
        for ( const b of inBuckets.filter( x => x.flying ).sort( ( u, w ) => u.rec.id - w.rec.id ) ) {
          const me = { x: b.x, y: b.y, r: b.r };
          let z = stackForward( [ { ...me, base: b.z } ], [ ...resting, ...flown ] )[ 0 ];
          if ( atomish.some( a => separation( me, a, 0.2 ) > Math.abs( z - a.z ) ) ) { z = behind( { ...me, base: z }, [ ...atomish, ...flown ] ); }
          b.z = z; flown.push( { ...me, z } );
        }
        const pts = new Map( Array.from( { length: LAYERS }, ( _, i ) => [ `layer${i}`, [] ] ) ); pts.set( 'bucketSet', [] );
        for ( const it of [ ...nucleus, ...atomElectrons, ...dragged, ...inBuckets ] ) {
          it.p.mesh.position.set( it.x, -it.y, it.z );
          if ( it.p.visible ) { pts.get( it.p.layer === 'bucket' ? 'bucketSet' : `layer${it.p.layer}` ).push( new Vector3( it.x, -it.y, it.z ) ); }
        }
        for ( const [ key2, list ] of pts ) { layerOf.set( key2, list ); }

        // cloud: the sim's radius rule (derive.mjs), centred on the atom
        const n = k.read( 'atomElectrons' ) || 0, R = cloudRadius( n, innerR, outerR );
        cloud.visible = cloudMode;
        cloud.position.set( ac.x, -ac.y, 0 ); cloud.scale.setScalar( Math.max( R, 1e-3 ) );
        cloudDiameter = 2 * R * viewScale();

        // shell dashes: PhET's dashed circles, a gap wherever a sphere sits on the circle (no wire through a ball)
        shells.visible = shellMode;
        if ( shellMode ) {
          const balls = [ ...atomElectrons.filter( e => e.p.visible ), ...nucleus, ...dragged, ...inBuckets ];
          dashes.forEach( ( d, i ) => {
            const x = ac.x + d.R * Math.cos( d.a ), y = ac.y - d.R * Math.sin( d.a );
            const hit = balls.some( b => Math.hypot( b.x - x, b.y - y, b.z ) < b.r + DASH / 2 + DASH_R + 0.6 );
            v3.set( x, -y, 0 ); q.setFromAxisAngle( zAxis, d.a );
            m4.compose( v3, q, hit ? zero : one ); dashMesh.setMatrixAt( i, m4 );
          } );
          dashMesh.instanceMatrix.needsUpdate = true;
        }
        // pail labels: on the pails only while turning (PhET's own flat labels are put away then)
        const want = k.mode === 'orbit' ? 1 : 0;
        decalAlpha += ( want - decalAlpha ) * Math.min( 1, dt * 8 );
        for ( const b of Object.values( buckets ) ) { b.decalMat.opacity = decalAlpha; b.decalMat.visible = decalAlpha > 0.01; }
      },
      dispose() {
        kit.scene.environment = envBefore; kit.scene.environmentIntensity = envIntensityBefore;
        for ( const [ l, v ] of rig ) { l.intensity = v; }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};

