// masses-and-springs-basics as a real-time 3D lab bench. World units are layout px of the PhET screen. Every 3D part has a 2D
// counterpart and is placed from it: the coil springs from PhET's spring nodes and the model (length, natural length, wire
// thickness), the hooked weights follow their MassNodes (size, colour and label read from the node every frame), the support bar
// and shelves stand where PhET draws them. Read-only: the scene never writes the model. Physics drawn: spring length and thickness
// (model), the coil laid over that length (derive.springCoil, independently tested), mass size and position (model through PhET's
// nodes). Measuring tools (ruler, stopwatch, reference lines, period trace) and the force/velocity arrows stay PhET 2D.
//
// 「고정」 view: orthographic, front on, exactly PhET's picture. PhET draws the weights flat from the front (no top face) and the
// spring with ellipse loops (ParametricSpringNode aspect ratio 4: a point at depth z is drawn z / 4 higher for z behind); the
// spring stage carries that same oblique shear, the weights none, so every hidden 2D node lies on its 3D object. While the camera
// turns the shear eases to zero (true 3D).
//
// Depth lanes (z, layout px): springs and hung weights on the spring axis plane z = 0 (coil radius 26 + wire up to 15); a weight
// that is carried, falling or sliding home owns the front lane z = FRONT (clear of every coil, hung weight and shelf); weights
// resting on a shelf take slots behind one another in PhET's own drawing order wherever two of them overlap (PhET draws them
// overlapping); the shelves are deep enough for every slot; the support bar's stand is behind everything.
import {
  Group, Mesh, Color, Vector2, Vector3, Matrix4, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial, BufferGeometry, BufferAttribute,
  DynamicDrawUsage, CylinderGeometry, SphereGeometry, TorusGeometry, PlaneGeometry, LatheGeometry, TubeGeometry, CatmullRomCurve3,
  CanvasTexture, SRGBColorSpace, BackSide, PMREMGenerator, VSMShadowMap, PCFShadowMap, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { springCoil, PHET_SPRING } from './derive.mjs';

const FRONT = 84;                 // lane of a carried / falling / sliding weight: |z - 84| <= 33 stays clear of z <= 41 (thickest coil)
const SLOT_GAP = 4;               // clearance between two resting weights in depth
const SHELF_FRONT = 44, SHELF_BACK = -136; // shelf board depth: holds every resting slot, stays behind the front lane
const BAR_DEPTH = 44;             // support bar depth (z +-22): above the coils, clear of the front lane
const STAND_Z = -112;             // stand rod and foot behind every coil and weight
const WALL_Z = -420;              // studio wall
const HOOK_TUBE = 1.4;            // weight hook wire radius: covers PhET's 1.5 px stroke wherever a press can grab it
const EYE = { rho: 3.3, tube: 0.9 }; // spring end eye around the weight hook (clearance 1 px around the hook wire)
const RADIAL = 10;                // coil wire cross-section segments
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );
const clean = s => String( s || '' ).replace( /[‪-‮⁦-⁩]/g, '' ).trim();
const sc = c => new Color().setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ); // a scenery Color read from a PhET node
/** A PhET paint read at run time (scenery Color or CSS colour string), or null. */
const paint = p => ( p && typeof p.r === 'number' ? sc( p ) : typeof p === 'string' && p !== 'transparent' ? new Color().setStyle( p ) : null );
const hex = c => `#${c.getHexString()}`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A tube whose centre line is rewritten every frame (parallel-transport frames), up to `maxRings` rings. */
function dynamicTube( maxRings, radial ) {
  const ringV = radial + 1, count = maxRings * ringV;
  const pos = new Float32Array( count * 3 ), nor = new Float32Array( count * 3 ), uv = new Float32Array( count * 2 ), rgb = new Float32Array( count * 3 ).fill( 1 );
  const idx = [];
  for ( let i = 0; i < maxRings - 1; i++ ) {
    for ( let j = 0; j < radial; j++ ) {
      const a = i * ringV + j, b = a + ringV;
      idx.push( a, a + 1, b, b, a + 1, b + 1 ); // outward faces
    }
  }
  for ( let i = 0; i < maxRings; i++ ) { for ( let j = 0; j <= radial; j++ ) { uv.set( [ i / ( maxRings - 1 ), j / radial ], ( i * ringV + j ) * 2 ); } }
  const geo = new BufferGeometry();
  geo.setIndex( idx );
  geo.setAttribute( 'position', new BufferAttribute( pos, 3 ).setUsage( DynamicDrawUsage ) );
  geo.setAttribute( 'normal', new BufferAttribute( nor, 3 ).setUsage( DynamicDrawUsage ) );
  geo.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
  geo.setAttribute( 'color', new BufferAttribute( rgb, 3 ).setUsage( DynamicDrawUsage ) );
  const T = new Vector3(), N = new Vector3(), B = new Vector3(), P = new Vector3(), tmp = new Vector3();
  return {
    geo,
    /**
     * @param {{x,y,z}[]} pts - at least 2, at most maxRings @param {number} r - tube radius
     * @param {( k: number ) => Color} [colourAt] - colour of the wire at centre-line point k (vertex colours; default white)
     */
    set( pts, r, colourAt ) {
      const n = Math.min( pts.length, maxRings );
      for ( let i = 0; i < maxRings; i++ ) {
        const k = Math.min( i, n - 1 ), p = pts[ k ];
        const a = pts[ Math.max( 0, k - 1 ) ], c = pts[ Math.min( n - 1, k + 1 ) ];
        T.set( c.x - a.x, c.y - a.y, c.z - a.z ).normalize();
        if ( i === 0 ) { tmp.set( Math.abs( T.y ) < 0.9 ? 0 : 1, Math.abs( T.y ) < 0.9 ? 1 : 0, 0 ); N.crossVectors( T, tmp ).normalize(); }
        else if ( i < n ) { N.addScaledVector( T, -N.dot( T ) ).normalize(); }
        B.crossVectors( T, N );
        for ( let j = 0; j <= radial; j++ ) {
          const ang = j / radial * Math.PI * 2, cs = Math.cos( ang ), sn = Math.sin( ang );
          P.set( N.x * cs + B.x * sn, N.y * cs + B.y * sn, N.z * cs + B.z * sn );
          const o = ( i * ( radial + 1 ) + j ) * 3;
          pos[ o ] = p.x + P.x * r; pos[ o + 1 ] = p.y + P.y * r; pos[ o + 2 ] = p.z + P.z * r;
          nor[ o ] = P.x; nor[ o + 1 ] = P.y; nor[ o + 2 ] = P.z;
        }
        if ( colourAt ) { const c = colourAt( k ); for ( let j = 0; j <= radial; j++ ) { rgb.set( [ c.r, c.g, c.b ], ( i * ( radial + 1 ) + j ) * 3 ); } }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      geo.setDrawRange( 0, ( n - 1 ) * radial * 6 );
      geo.computeBoundingSphere();
    }
  };
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      metal: C( T.scene.material.metal.color ), rubber: C( T.scene.material.rubber.color ), text: C( T.text ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const si = kit.screenIndex;
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    /** Bounds of a PhET node in layout (ScreenView) coordinates. */
    const layoutBounds = id => view.globalToLocalBounds( kit.node( id ).globalBounds );

    // ---- reflections and light rig (restored on dispose) -----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 && lights ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = lights;
      for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
      ambient.intensity *= 0.35; fill.intensity *= 0.5; key.intensity *= 0.9;
      key.position.set( -0.35, 0.8, 0.9 ).multiplyScalar( 700 ); key.shadow.radius = 6; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
    }

    // ---- materials -----------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      steel: phys( col.metal, { metalness: 1, roughness: 0.28, envMapIntensity: 1.1 } ),
      darkSteel: phys( col.rubber, { metalness: 0.85, roughness: 0.35, envMapIntensity: 0.9 } ),
      foot: phys( col.rubber, { metalness: 0, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.3 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };

    // ---- stages: followed frames, y up; `shear.y` = PhET's spring ellipse (px of rise per px of depth behind) ---------------
    const stages = [];
    let shear = 1;
    const applyShear = k => {
      for ( const s of stages ) { const sy = s.userData.shearY; s.matrix.set( 1, 0, 0, 0, 0, -1, -sy * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; }
    };
    const frame = ( nodeId, shearY = 0 ) => {
      const root = new Group(); kit.follow( root, nodeId );
      const stage = new Group(); stage.matrixAutoUpdate = false; stage.userData.shearY = shearY; root.add( stage ); stages.push( stage );
      return { root, stage };
    };
    const lay = frame( 'view' );          // layout coordinates, y up, no shear
    const S = lay.stage;

    // ---- studio: gradient wall (fixed view), gradient sphere (rotating view), contact shadows on the bench ------------------
    const shelfIds = si < 2 ? [ 'shelf1', 'shelf2' ] : [ 'shelf1' ];
    const shelfB = shelfIds.map( layoutBounds );
    const BENCH = shelfB[ 0 ].maxY; // the shelves stand on the bench
    const gradient = own( canvasTexture( 4, 256, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, 0, h );
      gr.addColorStop( 0.25, hex( col.top ) ); gr.addColorStop( 0.75, hex( col.bottom ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } ) );
    const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false } ) ) );
    wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 2600, 900 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.18 } ) ) );
    // the shadow-catching bench plane lies 2 px under the shelves' and the stand foot's bottom faces: exactly at them it z-fought
    // their rounded bottom edges (a dotted, serrated front edge on both shelves while turning); 2 px is below a screen pixel there
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 512, BENCH + 2, -100 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );

    // ---- shelves: varnished boards in PhET's shelf colour, deep enough for every resting slot -------------------------------
    for ( let k = 0; k < shelfIds.length; k++ ) {
      const b = shelfB[ k ];
      const wood = paint( kit.node( shelfIds[ k ] ).fill ) || col.floor;
      const m = phys( wood, { roughness: 0.78, clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.35 } );
      const w = b.width - 1, h = b.height - 1, d = SHELF_FRONT - SHELF_BACK;
      const board = mesh( new RoundedBoxGeometry( w, h, d, 2, 1.2 ), m, S, L( b.centerX, b.centerY, ( SHELF_FRONT + SHELF_BACK ) / 2 ) );
      board.name = 'shelf';
    }

    // ---- support bar on a stand, with PhET's spring numbers on its front --------------------------------------------------
    const barB = layoutBounds( 'hanger' );
    const barW = barB.width - 1, barH = barB.height - 1;
    const hangerFill = paint( kit.node( 'hanger' ).fill );
    const barMat = hangerFill ? phys( hangerFill, { metalness: 1, roughness: 0.3, envMapIntensity: 1.1 } ) : mat.steel;
    const bar = mesh( new RoundedBoxGeometry( barW, barH, BAR_DEPTH, 3, 3 ), barMat, S, L( barB.centerX, barB.centerY ) );
    bar.name = 'bar';
    if ( si < 2 ) {
      for ( const t of kit.node( 'hangerLabels' ).children ) {
        const tb = view.globalToLocalBounds( t.globalBounds );
        const txt = clean( t.text ), fc = paint( t.fill ) || col.text;
        const k = 6, W = Math.ceil( tb.width + 6 ), H = Math.ceil( tb.height + 4 );
        const tex = own( canvasTexture( W * k, H * k, ( g, w, h ) => {
          const size = Math.round( ( tb.height ) * 0.92 * k );
          g.fillStyle = hex( fc ); g.font = `700 ${size}px ${T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( txt, w / 2, h / 2 + k * 0.6 );
        } ) );
        const decal = new Mesh( own( new PlaneGeometry( W, H ) ), own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
        decal.position.copy( L( tb.centerX, tb.centerY, BAR_DEPTH / 2 + 0.2 ) ); decal.renderOrder = 4; S.add( decal );
      }
    }
    { // stand: foot on the bench behind the apparatus, rod, boom forward to a clamp on the bar's back. With two springs the rod
      // stands between them; with one it stands beside it (behind the spring's axis it would read as a guide rod through the coil)
      // the clamp grips the bar's back between the springs, or (one spring) the bar's end, clear of a thick wire's top arm
      const ry = barB.centerY, rx = si < 2 ? barB.centerX : barB.maxX + 46;
      mesh( new CylinderGeometry( 4, 4, BENCH - ry, 24 ), mat.steel, S, L( rx, ( BENCH + ry ) / 2, STAND_Z ) );
      mesh( new RoundedBoxGeometry( 92, 7, 70, 2, 2.5 ), mat.foot, S, L( rx, BENCH - 3.5, STAND_Z ) );
      const from = L( rx, ry, STAND_Z ), to = si < 2 ? L( barB.centerX, ry, -BAR_DEPTH / 2 - 3.5 ) : L( barB.maxX + 3.5, ry, 0 );
      const boom = mesh( new CylinderGeometry( 3, 3, from.distanceTo( to ), 18 ), mat.steel, S, from.clone().add( to ).multiplyScalar( 0.5 ) );
      boom.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), to.clone().sub( from ).normalize() );
      mesh( new RoundedBoxGeometry( 16, 16, 16, 2, 3 ), mat.darkSteel, S, from );
      mesh( si < 2 ? new RoundedBoxGeometry( 14, barH + 6, 8, 2, 2 ) : new RoundedBoxGeometry( 8, barH + 6, 24, 2, 2 ), mat.darkSteel, S, to ); // 0.5 px into the bar
    }

    // ---- weights: steel (grey in PhET) or painted (coloured mystery weights) cylinders with PhET's hook and label -----------
    const nMass = si < 2 ? 9 : 4;
    const hookA = ( kit.node( 'm0hook' ).localBounds.width - 1.5 ) / 2; // PhET hook arc radius (3.67 px)
    const masses = [];
    for ( let i = 0; i < nMass; i++ ) {
      const nodeId = `mass${i}`, massNode = kit.node( nodeId ), bodyNode = kit.node( `m${i}body` ), hookNode = kit.node( `m${i}hook` ), labelNode = kit.node( `m${i}label` );
      const root = new Group(); root.name = 'weight'; kit.follow( root, nodeId );
      const flip = new Group(); flip.matrixAutoUpdate = false; flip.matrix.makeScale( 1, -1, 1 ); root.add( flip ); // node-local, y up
      const lane = new Group(); flip.add( lane );
      const stops = bodyNode.fill && bodyNode.fill.stops ? bodyNode.fill.stops.map( s => s.color ) : null;
      const base = stops ? sc( stops[ stops.length - 1 ] ) : col.metal.clone(), hi = stops ? sc( stops[ 1 ] ) : col.metal.clone();
      const grey = stops && Math.abs( stops[ 2 ].r - stops[ 2 ].g ) < 4 && Math.abs( stops[ 2 ].g - stops[ 2 ].b ) < 4;
      const bodyMat = grey ? phys( base.clone().lerp( hi, 0.55 ), { metalness: 1, roughness: 0.3, envMapIntensity: 1.15 } )
                           : phys( base, { metalness: 0.25, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.15, envMapIntensity: 0.8 } );
      const body = shadowed( new Mesh( new BufferGeometry(), bodyMat ) ); lane.add( body );
      // hook: PhET's own hook path (a 270 degree arc and a stem), as round wire
      const hpts = [];
      for ( const sp of hookNode.shape.subpaths ) {
        for ( const sg of sp.segments ) { for ( let t = 0; t <= 1.0001; t += 1 / 24 ) { const q = sg.positionAt( Math.min( 1, t ) ); hpts.push( new Vector3( q.x + hookNode.translation.x, -( q.y + hookNode.translation.y ), 0 ) ); } }
      }
      const bodyTop0 = bodyNode.localBounds.minY + 0.25;
      hpts.push( new Vector3( 0, -( bodyTop0 + 2 ), 0 ) ); // the stem goes 2 px into the body
      const dedup = hpts.filter( ( p, k ) => k === 0 || p.distanceTo( hpts[ k - 1 ] ) > 1e-3 );
      mesh( new TubeGeometry( new CatmullRomCurve3( dedup, false, 'catmullrom', 0.1 ), 96, HOOK_TUBE, 8, false ), mat.steel, lane );
      mesh( new SphereGeometry( HOOK_TUBE, 10, 8 ), mat.steel, lane, dedup[ 0 ] );
      // label: PhET's text painted on the front of the cylinder (the 2D text is hidden so weights in front cover it, as in PhET)
      const label = new Mesh( new BufferGeometry(), own( new MeshBasicMaterial( { transparent: true, depthWrite: false, toneMapped: false } ) ) );
      label.renderOrder = 3; lane.add( label );
      const anchor = [ 0, 0, 0 ];
      kit.register( nodeId, root, { draggable: true, node: nodeId, anchor } );
      if ( si === 2 && i === 0 ) { kit.register( 'mass0Width', root, { anchor, value: () => masses[ 0 ].width * viewScale() } ); } // the adjustable weight's size
      masses.push( { i, root, lane, body, label, anchor, massNode, bodyNode, labelNode, dims: '', text: '', tex: null, z: 0, width: 0 } );
    }
    const buildBody = m => {
      const lb = m.bodyNode.localBounds; // rectangle with a 0.5 px stroke
      const r = ( lb.width - 0.5 ) / 2, top = lb.minY + 0.25, bot = lb.maxY - 0.25, h = bot - top;
      const key = `${r.toFixed( 2 )}:${h.toFixed( 2 )}:${top.toFixed( 2 )}`;
      m.anchor[ 1 ] = ( top + bot ) / 2;
      m.r = r; m.width = lb.width;
      if ( key === m.dims ) { return; }
      m.dims = key;
      const c = Math.min( 1.6, r * 0.08 ); // chamfered edges
      const prof = [ [ 0, 0 ], [ r - c, 0 ], [ r, c ], [ r, h - c ], [ r - c, h ], [ 0, h ] ].map( ( [ x, y ] ) => new Vector2( x, y ) );
      const g = new LatheGeometry( prof, 64, -Math.PI, Math.PI * 2 );
      g.translate( 0, -bot, 0 ); // y up: bottom at -bot, top at -top
      m.body.geometry.dispose(); m.body.geometry = g;
      m.text = ''; // the label band follows the radius
    };
    const buildLabel = m => {
      const txt = clean( m.labelNode.text );
      if ( txt === m.text ) { return; }
      m.text = txt;
      const tb = m.labelNode.bounds; // MassNode coordinates
      const rr = m.r + 0.15, half = Math.min( Math.PI * 0.45, ( tb.width / 2 + 3 ) / rr ), hh = tb.height + 4;
      const g = new CylinderGeometry( rr, rr, hh, 32, 1, true, -half, 2 * half );
      g.translate( 0, -tb.centerY, 0 );
      m.label.geometry.dispose(); m.label.geometry = g;
      const fc = paint( m.labelNode.fill ) || col.text;
      const k = 6, W = Math.ceil( 2 * half * rr * k ), H = Math.ceil( hh * k );
      const fontPx = ( /([\d.]+)px/.exec( String( m.labelNode.font || '' ) ) || [ 0, tb.height * 0.8 ] )[ 1 ];
      const bold = /bold|[6-9]00/.test( String( m.labelNode.font || '' ) );
      if ( m.tex ) { m.tex.dispose(); }
      m.tex = canvasTexture( W, H, ( gx, w, h ) => {
        gx.fillStyle = hex( fc ); gx.font = `${bold ? 700 : 400} ${Number( fontPx ) * k}px ${T.fontStack}`; gx.textAlign = 'center'; gx.textBaseline = 'middle';
        gx.fillText( txt, w / 2, h / 2 + k * 0.5 );
      } );
      m.label.material.map = m.tex; m.label.material.needsUpdate = true;
      m.label.visible = txt.length > 0;
    };
    for ( const m of masses ) { buildBody( m ); buildLabel( m ); }

    // ---- springs: one painted steel wire: a helix over the model's length, its ends bent to the axis (as PhET draws the legs),
    // at the top straight up into the bar, at the bottom into a small fitting with an eye bolt whose eye holds the weight hook ----
    const springIds = si < 2 ? [ 1, 2 ] : [ 1 ];
    const sst = frame( 'view', -0.25 ); // PhET's ellipse loops (back half drawn higher); set from the node's aspect ratio below
    const eyeTop = hookA + EYE.rho + EYE.tube; // above the spring's bottom end (= the hung weight's hook centre)
    /** Polyline with its corners replaced by quadratic arcs of radius r (sampled). */
    const rounded = ( pts, r ) => {
      const out = [ pts[ 0 ] ];
      for ( let i = 1; i < pts.length - 1; i++ ) {
        const a = pts[ i - 1 ], b = pts[ i ], c = pts[ i + 1 ];
        const d1 = b.clone().sub( a ), d2 = c.clone().sub( b );
        const rr = Math.min( r, d1.length() / 2, d2.length() / 2 );
        const p1 = b.clone().sub( d1.setLength( rr ) ), p2 = b.clone().add( d2.setLength( rr ) );
        for ( let k = 0; k <= 6; k++ ) { const t = k / 6; out.push( p1.clone().multiplyScalar( ( 1 - t ) * ( 1 - t ) ).addScaledVector( b, 2 * t * ( 1 - t ) ).addScaledVector( p2, t * t ) ); }
      }
      out.push( pts[ pts.length - 1 ] );
      return out;
    };
    const springs = springIds.map( j => {
      const g = new Group(); g.name = 'spring'; sst.stage.add( g );
      const coatMat = phys( new Color( 1, 1, 1 ), { vertexColors: true, metalness: 0.2, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.15, envMapIntensity: 0.8 } );
      const tube = dynamicTube( PHET_SPRING.loops * 28 + 40, RADIAL ); own( tube.geo );
      const coil = shadowed( new Mesh( tube.geo, coatMat ) ); coil.frustumCulled = false; g.add( coil );
      const capGeo = own( new SphereGeometry( 1, 14, 10 ) ), unitCyl = own( new CylinderGeometry( 1, 1, 1, 24 ) );
      const fitting = shadowed( new Mesh( capGeo, mat.steel ) ), shank = shadowed( new Mesh( unitCyl, mat.steel ) );
      g.add( fitting, shank );
      const eye = mesh( new TorusGeometry( EYE.rho, EYE.tube, 10, 28 ), mat.steel, g ); eye.rotation.y = Math.PI / 2; // ring in the y-z plane
      const anchorTop = [ 0, 0, 0 ];
      const rec = { j, g, tube, coil, fitting, shank, eye, coatMat, anchorTop, key: '', height: 0, width: 0, colorKey: '', front: col.metal.clone(), back: col.metal.clone() };
      kit.register( `spring${j}`, g, { anchor: anchorTop, value: () => rec.height } );
      kit.register( `spring${j}Top`, g, { anchor: anchorTop } );
      kit.register( `spring${j}Width`, g, { anchor: anchorTop, value: () => rec.width } );
      return rec;
    } );
    const updateSpring = ( s, k ) => {
      const node = kit.node( `spring${s.j}` ), inner = node.children[ 0 ], path = inner && inner.children[ 0 ], front = inner && inner.children[ 1 ];
      const b = node.bounds, lw = path ? path.lineWidth : 3, w = lw / 2;
      const ax = b.centerX, yT = b.minY + w, yB = b.maxY - w, R = b.width / 2 - w, len = yB - yT;
      if ( ![ ax, yT, yB, R, w ].every( Number.isFinite ) || len <= 0 || R <= 0 ) { s.g.visible = false; return; } // PhET's node is not drawable either
      s.g.visible = true;
      const aspect = inner && inner.aspectRatioProperty ? inner.aspectRatioProperty.value : PHET_SPRING.aspectRatio;
      sst.stage.userData.shearY = -1 / aspect;
      const vs = viewScale();
      s.height = ( len + lw ) * vs; s.width = ( 2 * R + lw ) * vs;
      s.anchorTop[ 0 ] = ax; s.anchorTop[ 1 ] = -( yT - w ); s.anchorTop[ 2 ] = 0;
      // colour: PhET's two strokes, each a gradient across the line (edge, middle, edge). The front half of every loop takes the
      // mean of the front gradient's edge and middle stops (the lights and the clear coat add the cylinder shading PhET's gradient
      // paints; the middle stop alone rendered the grey Lab spring near-white, the edge stop alone rendered it the same mid grey as
      // the back strand, so the two strands of a loop merged into one bar), the back half takes the back gradient's middle stop
      // (the darkest colour, what PhET's back loops read as), so the coil reads as a helix (light front over dark back) as PhET's does
      const stops = n => ( n && n.stroke && n.stroke.stops ? n.stroke.stops.map( x => x.color ) : null );
      const st = stops( front ), bst = stops( path );
      const ck = [ st, bst ].map( a => ( a ? a.map( c => `${c.r},${c.g},${c.b}` ).join( '|' ) : '' ) ).join( '/' );
      if ( st && ck !== s.colorKey ) {
        s.colorKey = ck; s.front.copy( sc( st[ 0 ] ) ).lerp( sc( st[ Math.floor( st.length / 2 ) ] ), 0.5 );
        s.back.copy( bst ? sc( bst[ Math.floor( bst.length / 2 ) ] ) : s.front );
      }
      const lenM = k.read( `len${s.j}` ), natM = k.read( `nat${s.j}` );
      const rest = lenM && natM ? len * natM / lenM : len;
      const key = `${ax.toFixed( 2 )}|${yT.toFixed( 2 )}|${yB.toFixed( 3 )}|${R.toFixed( 2 )}|${lw}|${rest.toFixed( 1 )}|${aspect}|${s.colorKey}`;
      if ( key === s.key ) { return; }
      s.key = key;
      // where PhET draws the coil, unless a thick wire would reach the hung weight's top (7.35 px under the bottom end) or the bar
      const barBottom = len - ( barB.maxY - 0.5 - yT ); // bar's lower face, above the bottom end
      const start = Math.max( PHET_SPRING.firstCrossing - R / aspect, w - 5.3 );
      const endGap = Math.max( PHET_SPRING.topLeg + R / aspect, len - barBottom + w + 1.5 );
      const c = springCoil( { length: len, radius: R, wire: w, restLength: rest, start, endGap, phase: Math.PI } ); // starts at the back, as PhET's path
      const base = -yB; // world y of the bottom end
      const V = ( x, y, z ) => new Vector3( x, y, z );
      const helix = c.points.map( p => V( ax - p.x, base + p.y, p.z ) ); // PhET's coil turns toward +x from the back
      const fitY = base + eyeTop + Math.max( 1.6, w ) + 0.4;          // centre of the bottom fitting on the axis
      const armTopY = base + len - PHET_SPRING.topLeg;                 // the top arm reaches the axis where PhET's top leg starts
      const bottomArm = rounded( [ V( ax, fitY, 0 ), V( ax, fitY, -R * 0.55 ), helix[ 0 ] ], Math.max( 2 * w, 4 ) );
      const topEnd = base + barBottom + barH * 0.55; // the wire ends inside the bar (its open end face is hidden there)
      const topArm = rounded( [ helix[ helix.length - 1 ], V( ax, Math.max( armTopY, helix[ helix.length - 1 ].y + w ), -R * 0.4 ), V( ax, topEnd, 0 ) ], Math.max( 2 * w, 5 ) );
      const pts = [ ...bottomArm.slice( 0, -1 ), ...helix, ...topArm.slice( 1 ) ];
      const tmpC = new Color();
      s.tube.set( pts, w, k2 => tmpC.copy( s.front ).lerp( s.back, MathUtils.smoothstep( -pts[ k2 ].z / R, -0.15, 0.6 ) ) );
      const fr = Math.max( 1.6, w ) + 0.4;
      s.fitting.position.set( ax, fitY, 0 ); s.fitting.scale.setScalar( fr );
      const eyeC = base + hookA, shTop = fitY, shBot = eyeC + EYE.rho;
      s.eye.position.set( ax, eyeC, 0 );
      s.shank.scale.set( 1.2, shTop - shBot + 0.5, 1.2 ); s.shank.position.set( ax, ( shTop + shBot - 0.5 ) / 2, 0 );
    };

    // ---- per frame: lanes of the weights ------------------------------------------------------------------------------------
    const layer = kit.node( 'massLayer' );
    const laneOf = ( m, k ) => {
      const att = k.read( `m${m.i}att` ), uc = k.read( `m${m.i}uc` ), anim = k.read( `m${m.i}anim` ), shelf = k.read( `m${m.i}shelf` );
      if ( att !== null && att !== undefined ) { return 0; }
      if ( uc || anim || !shelf ) { return FRONT; }
      return null; // resting: a shelf slot
    };
    const rect = m => { const t = m.massNode.translation, lb = m.bodyNode.localBounds; return { x0: t.x + lb.minX, x1: t.x + lb.maxX, y0: t.y + lb.minY, y1: t.y + lb.maxY }; };
    const overlaps = ( a, b ) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

    applyShear( 1 );
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        else { applyShear( shear ); } // the spring stage's ratio follows PhET's aspect ratio
        const s = Math.abs( lay.root.matrix.elements[ 10 ] ) || 1;
        wall.position.z = WALL_Z * s;

        for ( const sp of springs ) { updateSpring( sp, k ); }
        for ( const m of masses ) { buildBody( m ); buildLabel( m ); }
        // resting weights: front-most in PhET's drawing order first, each one behind every resting weight it overlaps
        const resting = [];
        for ( const m of masses ) { const z = laneOf( m, k ); if ( z === null ) { resting.push( m ); } else { m.z = z; } }
        resting.sort( ( a, b ) => layer.children.indexOf( b.massNode ) - layer.children.indexOf( a.massNode ) );
        const placed = [];
        for ( const m of resting ) {
          const r = rect( m );
          let z = 0;
          for ( const p of placed ) { if ( overlaps( r, p.rect ) ) { z = Math.min( z, p.m.z - p.m.r - m.r - SLOT_GAP ); } }
          m.z = z; placed.push( { m, rect: r } );
        }
        for ( const m of masses ) { m.lane.position.z = m.z; }
      },
      dispose() {
        if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const m of masses ) { m.body.geometry.dispose(); m.label.geometry.dispose(); if ( m.tex ) { m.tex.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
