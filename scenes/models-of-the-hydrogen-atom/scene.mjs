// models-of-the-hydrogen-atom as a real-time 3D lab bench: a light gun, a box of hydrogen with a window and a glass-fronted
// chamber (the zoomed-in box of PhET) with the atom model, the photons and the electron cloud inside. World units are layout
// pixels of the PhET screen (y up); everything that has a 2D counterpart follows that node (kit.follow), is read from the
// model (kit.read) or from the sim's own view nodes (the photon layer, the orbit drawing). Read-only: the scene never writes
// the model. Physics: derive.mjs (hydrogen orbital density, standing wave).
import {
  Group, Mesh, Color, Vector3, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointLight,
  CylinderGeometry, SphereGeometry, PlaneGeometry, BoxGeometry, LatheGeometry, ConeGeometry, CircleGeometry, TorusGeometry, EdgesGeometry, LineSegments, LineBasicMaterial,
  LineLoop, Line, LineDashedMaterial, BufferGeometry, Float32BufferAttribute, BufferAttribute, Points, PointsMaterial, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace,
  DoubleSide, BackSide, AdditiveBlending, NormalBlending, PMREMGenerator, MathUtils, Vector2, DynamicDrawUsage
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { sampleOrbital, standingWaveAmplitude, standingWaveWavelengths, MODEL_BOX_SIDE } from './derive.mjs';

const PHOTON_RADIUS = 15, MAX_WAVE_HEIGHT = 15, RADIAL_OFFSET_FACTOR = 0.45; // PhET constants of the pinned source (Photon.RADIUS, DeBroglie3DWaveNode, DeBroglieRadialDistanceNode)
const WAVE_SEGMENTS = 200;
const CLOUD_POINTS = 24000, CLOUD_PX = 6.5, CLOUD_MIN_OPACITY = 0.012;

const clean = s => String( s || '' ).replace( /[‪-‮⁦-⁩]/g, '' ).replace( /<[^>]*>/g, '' ).trim();
const nodeColor = f => {
  if ( f && typeof f === 'object' && 'value' in f && !( 'r' in f ) ) { f = f.value; }
  if ( f && typeof f === 'object' && 'r' in f ) { return new Color().setRGB( f.r / 255, f.g / 255, f.b / 255, SRGBColorSpace ); }
  return null;
};
const luminance = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}
/** White with alpha for canvas gradients (a gradient stop is a CSS string; no colour literal in the source). */
const white = a => `rgba(${[ 255, 255, 255 ].join( ',' )},${a})`;

/** A tube along a closed curve whose vertices are rewritten each frame (no allocation per frame). */
function makeTube( segments, sides, radius, material ) {
  const pos = new Float32Array( segments * sides * 3 ), nor = new Float32Array( segments * sides * 3 ), col = new Float32Array( segments * sides * 3 ).fill( 1 );
  const idx = [];
  for ( let i = 0; i < segments; i++ ) {
    const i2 = ( i + 1 ) % segments;
    for ( let j = 0; j < sides; j++ ) {
      const j2 = ( j + 1 ) % sides, a = i * sides + j, b = i2 * sides + j, c = i2 * sides + j2, d = i * sides + j2;
      idx.push( a, b, d, b, c, d );
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute( 'position', new BufferAttribute( pos, 3 ).setUsage( DynamicDrawUsage ) );
  geo.setAttribute( 'normal', new BufferAttribute( nor, 3 ).setUsage( DynamicDrawUsage ) );
  geo.setAttribute( 'color', new BufferAttribute( col, 3 ).setUsage( DynamicDrawUsage ) );
  geo.setIndex( idx );
  const mesh = new Mesh( geo, material );
  mesh.frustumCulled = false;
  const t = new Vector3(), n1 = new Vector3(), n2 = new Vector3(), up = new Vector3( 0, 0, 1 );
  return {
    mesh,
    /** @param {Float32Array} pts - segments x 3 centre line; @param {Float32Array} [colors] - segments x 3 */
    set( pts, colors ) {
      for ( let i = 0; i < segments; i++ ) {
        const p0 = ( ( i + segments - 1 ) % segments ) * 3, p1 = ( ( i + 1 ) % segments ) * 3;
        t.set( pts[ p1 ] - pts[ p0 ], pts[ p1 + 1 ] - pts[ p0 + 1 ], pts[ p1 + 2 ] - pts[ p0 + 2 ] ).normalize();
        n1.copy( up ).addScaledVector( t, -up.dot( t ) ).normalize();
        n2.crossVectors( t, n1 );
        for ( let j = 0; j < sides; j++ ) {
          const a = j / sides * Math.PI * 2, cx = Math.cos( a ), sx = Math.sin( a ), o = ( i * sides + j ) * 3;
          const nx = n1.x * cx + n2.x * sx, ny = n1.y * cx + n2.y * sx, nz = n1.z * cx + n2.z * sx;
          pos[ o ] = pts[ i * 3 ] + radius * nx; pos[ o + 1 ] = pts[ i * 3 + 1 ] + radius * ny; pos[ o + 2 ] = pts[ i * 3 + 2 ] + radius * nz;
          nor[ o ] = nx; nor[ o + 1 ] = ny; nor[ o + 2 ] = nz;
          if ( colors ) { col[ o ] = colors[ i * 3 ]; col[ o + 1 ] = colors[ i * 3 + 1 ]; col[ o + 2 ] = colors[ i * 3 + 2 ]; }
        }
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
      if ( colors ) { geo.attributes.color.needsUpdate = true; }
    }
  };
}

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      electron: C( T.physics.electron ), proton: C( T.physics.proton ), copper: C( T.physics.copper ), positive: C( T.physics.positive ),
      metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      glass: C( T.scene.material.glass.color ), emissive: C( T.scene.material.emissive.color ), textOnDark: C( T.surface ), text: C( T.text ), canvasDark: C( T.text ), line: C( T.line )
    };
    const view = kit.node( 'view' );
    const viewScale = () => { const g = view.getLocalToGlobalMatrix(); return Math.hypot( g.m00(), g.m10() ); };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const hasNode = id => !!kit.node( id );
    const layoutBounds = id => { const n = kit.node( id ); return view.globalToLocalBounds( n.localToGlobalBounds( n.localBounds ) ); };

    // ---- environment (reflections for the metal, glass and paint): kit.renderer / kit.scene / kit.lights, restored in dispose() --------
    const kitScene = kit.scene;
    const envBefore = { environment: kitScene.environment, intensity: kitScene.environmentIntensity };
    const pm = new PMREMGenerator( kit.renderer );
    const envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
    kitScene.environment = envTarget.texture;
    kitScene.environmentIntensity = 0.5;
    pm.dispose();
    const rig = [];
    for ( const l of Object.values( kit.lights ) ) {
      if ( l.isAmbientLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.35; }
      else if ( l.isDirectionalLight ) { rig.push( [ l, l.intensity ] ); l.intensity *= 0.6; }
    }

    // ---- materials ------------------------------------------------------------------------------------------------------
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
      brushed: phys( col.metal, { metalness: 1, roughness: 0.42, envMapIntensity: 0.9 } ),
      shell: phys( col.metal.clone().lerp( col.rubber, 0.55 ), { metalness: 0.9, roughness: 0.38, envMapIntensity: 0.55 } ),
      paint: phys( col.plastic.clone().lerp( col.metal, 0.45 ), { metalness: 0.2, roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.25 } ),
      rubber: phys( col.rubber, { metalness: 0, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 } ),
      button: phys( col.positive, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, emissive: col.positive, emissiveIntensity: 0.05 } ),
      glass: phys( col.glass, { roughness: 0.04, transparent: true, opacity: 0.035, envMapIntensity: 0.8, side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, depthWrite: false } ),
      lens: own( new MeshStandardMaterial( { color: col.rubber, metalness: 0.2, roughness: 0.2, emissive: col.emissive, emissiveIntensity: 0 } ) ),
      ball: phys( col.copper, { roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 } ),
      pudding: phys( col.proton, { roughness: 0.35, clearcoat: 0.6, transparent: true, opacity: 0.5, depthWrite: false } ),
      electron: phys( col.electron, { roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: col.electron, emissiveIntensity: 0.25 } ),
      proton: phys( col.proton, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, emissive: col.proton, emissiveIntensity: 0.18 } ),
      interior: own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.95, metalness: 0, side: BackSide, envMapIntensity: 0 } ) ),
      wave: own( new MeshStandardMaterial( { color: col.electron, emissive: col.electron, emissiveIntensity: 0.55, roughness: 0.4 } ) ),
      brightness: own( new MeshBasicMaterial( { vertexColors: true, toneMapped: false } ) ),
      backdrop: own( new MeshBasicMaterial( { color: col.canvasDark, toneMapped: false, depthWrite: false } ) )
    };
    const shadowed = m => m; // shadows are off in this scene: the chamber is closed and the bench is a plain backdrop
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };

    // ---- frames: followed nodes with y up ----------------------------------------------------------------------------------
    const flipMatrix = ( g, shear = 0 ) => { g.matrixAutoUpdate = false; g.matrix.set( 1, 0, 0, 0, 0, -1, shear, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); g.matrixWorldNeedsUpdate = true; };
    const frame = nodeId => { const root = new Group(); kit.follow( root, nodeId ); const stage = new Group(); flipMatrix( stage ); root.add( stage ); return { root, stage }; };
    const lay = frame( 'view' ), S = lay.stage;
    const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

    // backdrop: flat colour of the PhET screen (the 2D background rectangle is hidden), far behind everything
    const backdrop = mesh( new PlaneGeometry( 40000, 40000 ), mat.backdrop, null );
    backdrop.position.set( 0, 0, -3500 ); backdrop.renderOrder = -10; backdrop.userData.noPick = true; backdrop.frustumCulled = false;
    kit.add( backdrop );

    // ================= the chamber (PhET: the zoomed-in box) ========================================================================
    const zb = layoutBounds( 'zoomBg' );
    const ZLB = kit.node( 'zoomBg' ).localBounds;
    const SIDE = ZLB.width, HALF = SIDE / 2, K = SIDE / MODEL_BOX_SIDE; // K: view px per model unit
    const cf = frame( 'zoomBg' );
    const chamber = new Group(); chamber.name = 'chamber'; chamber.position.set( ZLB.centerX, -ZLB.centerY, 0 ); cf.stage.add( chamber );
    const WALL = 7;
    const IN = 0.4; // the interior surface sits just inside the walls (no coplanar faces)
    const cavity = mesh( new BoxGeometry( SIDE - 2 * IN, SIDE - 2 * IN, SIDE - 2 * IN ), mat.interior, chamber ); cavity.userData.noPick = true;
    const edgeMat = own( new LineBasicMaterial( { color: col.line, transparent: true, opacity: 0.14 } ) );
    const edges = new LineSegments( own( new EdgesGeometry( new BoxGeometry( SIDE - 2 * IN, SIDE - 2 * IN, SIDE - 2 * IN ) ) ), edgeMat ); edges.userData.noPick = true; chamber.add( edges );
    // walls run from the back plate to the bezel (z -207 .. 200), the bezel bars take over from z = 200 (no overlapping volumes, no coplanar faces)
    for ( const [ w, h, d, x, y, z ] of [
      [ SIDE + 2 * WALL, WALL, SIDE + WALL, 0, HALF + WALL / 2, -WALL / 2 ], [ SIDE + 2 * WALL, WALL, SIDE + WALL, 0, -HALF - WALL / 2, -WALL / 2 ],
      [ WALL, SIDE, SIDE + WALL, HALF + WALL / 2, 0, -WALL / 2 ], [ WALL, SIDE, SIDE + WALL, -HALF - WALL / 2, 0, -WALL / 2 ],
      [ SIDE, SIDE, WALL, 0, 0, -HALF - WALL / 2 ]
    ] ) { mesh( new BoxGeometry( w, h, d ), mat.shell, chamber, new Vector3( x, y, z ) ); }
    // front bezel: four bars around the opening, flush with the side walls, and the glass pane behind them
    for ( const [ w, h, x, y ] of [ [ SIDE + 2 * WALL, WALL, 0, HALF + WALL / 2 ], [ SIDE + 2 * WALL, WALL, 0, -HALF - WALL / 2 ], [ WALL, SIDE, HALF + WALL / 2, 0 ], [ WALL, SIDE, -HALF - WALL / 2, 0 ] ] ) {
      mesh( new BoxGeometry( w, h, WALL * 1.2 ), mat.shell, chamber, new Vector3( x, y, HALF + WALL * 0.6 ) );
    }
    for ( const sx of [ -1, 1 ] ) for ( const sy of [ -1, 1 ] ) {
      const screw = mesh( new CylinderGeometry( 2.4, 2.4, 1.6, 20 ), mat.rubber, chamber, new Vector3( sx * ( HALF + WALL / 2 ), sy * ( HALF + WALL / 2 ), HALF + WALL * 1.2 + 0.2 ) ); screw.rotation.x = Math.PI / 2;
    }
    const pane = mesh( new PlaneGeometry( SIDE, SIDE ), mat.glass, chamber, new Vector3( 0, 0, HALF + 1 ) ); pane.renderOrder = 8; pane.userData.noPick = true;
    kit.register( 'chamber', chamber, { anchor: [ 0, 0, 0 ] } );

    // atom room: the atom sits at the centre of the chamber; model units scale by K
    const atomRoot = new Group(); chamber.add( atomRoot );
    const toWorld = p => new Vector3( p.x * K, p.y * K, 0 ); // model (x right, y up) -> chamber

    // ---- readings of the sim's own drawing ---------------------------------------------------------------------------------
    const orbitRadii = nodeId => {
      if ( !hasNode( nodeId ) ) { return []; }
      return kit.node( nodeId ).shape.subpaths.filter( sp => sp.bounds && Number.isFinite( sp.bounds.width ) ).map( sp => sp.bounds.width / 2 ).sort( ( a, b ) => a - b );
    };
    const radii = orbitRadii( 'bohrOrbits' ); // view px: the sim's own orbit circles
    const sphereR = ( id, key = 'width' ) => kit.node( id ).bounds[ key ] / 2;
    const lineMat = own( new LineDashedMaterial( { color: col.textOnDark, dashSize: 3, gapSize: 3, transparent: true, opacity: 0.85 } ) );
    const makeRings = () => {
      const g = new Group();
      for ( const r of radii ) {
        const n = Math.max( 96, Math.round( r * 2 * Math.PI / 1.5 ) ), p = [];
        for ( let i = 0; i < n; i++ ) { const a = i / n * Math.PI * 2; p.push( r * Math.cos( a ), r * Math.sin( a ), 0 ); }
        const ring = new LineLoop( own( new BufferGeometry().setAttribute( 'position', new Float32BufferAttribute( p, 3 ) ) ), lineMat );
        ring.computeLineDistances(); ring.userData.noPick = true; g.add( ring );
      }
      return g;
    };
    const atomShown = id => hasNode( id ) && kit.node( id ).visible;
    const part = ( g, geo, m, name ) => { const o = mesh( geo, m, g ); o.name = name || ''; return o; };

    // billiard ball
    let billiard = null, billiardBall = null;
    if ( hasNode( 'billiard' ) ) {
      billiard = new Group(); atomRoot.add( billiard );
      billiardBall = part( billiard, new SphereGeometry( sphereR( 'billiardBall' ), 56, 40 ), mat.ball, 'billiardBall' );
      kit.register( 'billiardShown', billiard, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'billiardBall', billiardBall, { anchor: [ 0, 0, 0 ] } );
    }
    // plum pudding: translucent sphere of positive charge, the electron moves through it along a chord
    let pudding = null, puddingElectron = null;
    if ( hasNode( 'pudding' ) ) {
      pudding = new Group(); atomRoot.add( pudding );
      part( pudding, new SphereGeometry( sphereR( 'puddingImage', 'height' ), 56, 40 ), mat.pudding, 'puddingBody' ).renderOrder = 4;
      puddingElectron = part( pudding, new SphereGeometry( sphereR( 'puddingElectron' ), 28, 20 ), mat.electron, 'puddingElectron' );
      kit.register( 'puddingShown', pudding, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'puddingElectron', puddingElectron, { anchor: [ 0, 0, 0 ] } );
    }
    // classical solar system: electron spiralling into the proton, then the atom is destroyed
    let classical = null, classicalElectron = null, classicalProton = null, burst = null;
    const burstState = { t0: null, shards: [] };
    if ( hasNode( 'classical' ) ) {
      classical = new Group(); atomRoot.add( classical );
      classicalProton = part( classical, new SphereGeometry( sphereR( 'classicalProton' ), 40, 28 ), mat.proton, 'proton' );
      classicalElectron = part( classical, new SphereGeometry( sphereR( 'classicalElectron' ), 28, 20 ), mat.electron, 'electron' );
      burst = new Group(); classical.add( burst );
      const flashTex = canvasTexture( 128, 128, ( g, w, h ) => { const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 ); gr.addColorStop( 0, white( 1 ) ); gr.addColorStop( 0.3, white( 0.55 ) ); gr.addColorStop( 1, white( 0 ) ); g.fillStyle = gr; g.fillRect( 0, 0, w, h ); } );
      const flash = new Sprite( own( new SpriteMaterial( { map: flashTex, color: col.emissive, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false } ) ) );
      flash.name = 'flash'; burst.add( flash );
      const shardGeo = own( new ConeGeometry( 1.6, 6, 6 ) ), shardMat = own( new MeshStandardMaterial( { color: col.copper, emissive: col.emissive, emissiveIntensity: 0.9, roughness: 0.5 } ) );
      for ( let i = 0; i < 28; i++ ) {
        const a = i * 2.399963, u = ( ( i * 37 ) % 28 ) / 27 * 2 - 1, s = Math.sqrt( 1 - u * u ); // golden-angle directions, fixed
        const m = new Mesh( shardGeo, shardMat ); const dir = new Vector3( Math.cos( a ) * s, u, Math.sin( a ) * s );
        m.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), dir ); burstState.shards.push( { m, dir, reach: 26 + ( i % 5 ) * 9 } ); burst.add( m );
      }
      burst.visible = false;
      kit.register( 'classicalShown', classical, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'classicalElectron', classicalElectron, { anchor: [ 0, 0, 0 ] } );
    }
    // Bohr: the sim's six dashed orbits, one electron on the current one, the proton
    let bohr = null, bohrElectron = null;
    if ( hasNode( 'bohr' ) ) {
      bohr = new Group(); atomRoot.add( bohr );
      bohr.add( makeRings() );
      part( bohr, new SphereGeometry( sphereR( 'bohrProton' ), 40, 28 ), mat.proton, 'proton' );
      bohrElectron = part( bohr, new SphereGeometry( sphereR( 'bohrElectron' ), 28, 20 ), mat.electron, 'electron' );
      kit.register( 'bohrShown', bohr, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'bohrElectron', bohrElectron, { anchor: [ 0, 0, 0 ] } );
    }
    // de Broglie: the standing wave on the orbit of the current n, in the three representations of the sim
    let deB = null, dbWave = null, dbRings2D = null, dbRings3D = null, dbTilt = null, dbBright = null, dbWavelengths = 0;
    if ( hasNode( 'deBroglie' ) ) {
      deB = new Group(); atomRoot.add( deB );
      part( deB, new SphereGeometry( sphereR( 'dbProton' ), 40, 28 ), mat.proton, 'proton' );
      dbRings2D = makeRings(); deB.add( dbRings2D );
      dbTilt = new Group(); deB.add( dbTilt ); dbRings3D = makeRings(); dbTilt.add( dbRings3D );
      dbWave = makeTube( WAVE_SEGMENTS, 6, 1.3, mat.wave ); dbWave.mesh.name = 'wave'; dbTilt.add( dbWave.mesh );
      dbBright = makeTube( WAVE_SEGMENTS, 6, 3.4 * K * 0.8, mat.brightness ); dbBright.mesh.name = 'wave'; deB.add( dbBright.mesh );
      kit.register( 'deBroglieShown', deB, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'deBroglieWave', dbTilt, { anchor: [ 0, 0, 0 ], value: () => dbWavelengths } );
    }
    // Schroedinger: the electron cloud, sampled from |psi_nlm|^2 (derive.mjs), seen from any side; the nucleus
    let schr = null, cloud = null, cloudKey = '', cloudTex = null, cloudCalib = 1;
    const cloudMat = own( new PointsMaterial( { color: col.electron, size: CLOUD_PX, sizeAttenuation: true, transparent: true, opacity: 0.2, depthWrite: false, blending: AdditiveBlending, toneMapped: false } ) );
    if ( hasNode( 'schrodinger' ) ) {
      schr = new Group(); atomRoot.add( schr );
      part( schr, new SphereGeometry( sphereR( 'schProton' ), 40, 28 ), mat.proton, 'proton' );
      cloudTex = canvasTexture( 64, 64, ( g, w, h ) => { const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 ); gr.addColorStop( 0, white( 1 ) ); gr.addColorStop( 0.5, white( 0.5 ) ); gr.addColorStop( 1, white( 0 ) ); g.fillStyle = gr; g.fillRect( 0, 0, w, h ); } );
      cloudTex.colorSpace = SRGBColorSpace; cloudMat.map = cloudTex; own( cloudTex );
      const geo = new BufferGeometry(); geo.setAttribute( 'position', new Float32BufferAttribute( new Float32Array( CLOUD_POINTS * 3 ), 3 ).setUsage( DynamicDrawUsage ) );
      cloud = new Points( own( geo ), cloudMat ); cloud.frustumCulled = false; cloud.scale.setScalar( K ); cloud.userData.noPick = true; schr.add( cloud );
      // x and z axes of the orbital (PhET draws them in the corner; here they are real arrows that turn with the cloud)
      const ax = new Group(); chamber.add( ax );
      const axisMat = own( new MeshStandardMaterial( { color: col.textOnDark, roughness: 0.5, metalness: 0.2, emissive: col.textOnDark, emissiveIntensity: 0.2 } ) );
      const labelOf = ( id, fallback ) => ( hasNode( id ) ? clean( kit.node( id ).string ) : '' ) || fallback;
      const arrow = ( dir, len, label ) => {
        const g = new Group(); const shaft = mesh( new CylinderGeometry( 0.7, 0.7, len - 7, 10 ), axisMat, g, new Vector3( 0, ( len - 7 ) / 2, 0 ) );
        mesh( new ConeGeometry( 3, 7, 14 ), axisMat, g, new Vector3( 0, len - 3.5, 0 ) ); shaft.userData.noPick = false;
        const tex = canvasTexture( 64, 64, ( c, w, h ) => { c.fillStyle = `#${col.textOnDark.getHexString()}`; c.font = `italic 700 44px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText( label, w / 2, h / 2 ); } ); own( tex );
        const sp = new Sprite( own( new SpriteMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) ); sp.scale.set( 14, 14, 1 ); sp.position.set( 0, len + 7, 0 ); g.add( sp );
        g.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), dir ); return g;
      };
      if ( hasNode( 'schrAxesX' ) ) {
        const bx = layoutBounds( 'schrAxesX' ), bz = layoutBounds( 'schrAxesZ' ), bg0 = layoutBounds( 'zoomBg' );
        const origin = new Vector3( bx.minX - ( bg0.minX + bg0.maxX ) / 2, -( ( bx.minY + bx.maxY ) / 2 - ( bg0.minY + bg0.maxY ) / 2 ), 0 );
        const a1 = arrow( new Vector3( 1, 0, 0 ), bx.width, labelOf( 'schrAxesXText', 'x' ) ), a2 = arrow( new Vector3( 0, 1, 0 ), bz.height, labelOf( 'schrAxesZText', 'z' ) );
        a1.position.copy( origin ); a2.position.copy( origin ); ax.add( a1, a2 );
      }
      ax.name = 'schrodingerAxes'; schr.userData.axes = ax;
      kit.register( 'schrodingerShown', schr, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'schrodingerCloud', cloud, { anchor: [ 0, 0, 0 ] } );
    }
    const setCloud = ( n, l, m ) => {
      const key = `${n},${l},${Math.abs( m )}`;
      if ( key === cloudKey ) { return; }
      cloudKey = key;
      const orbitR = radii.length >= n ? radii[ n - 1 ] / K : 15 * n * n; // model units, read from the sim's drawing
      const a = orbitR / ( n * n ); // the sim's length scale of the state
      const pts = sampleOrbital( n, l, m, { a, count: CLOUD_POINTS } );
      const attr = cloud.geometry.attributes.position, arr = attr.array;
      arr.fill( 0 );
      const BIN = 8 / K, bins = Math.ceil( MODEL_BOX_SIDE / BIN ), cnt = new Uint32Array( bins * bins );
      for ( let i = 0; i < pts.length / 3; i++ ) {
        arr[ i * 3 ] = pts[ i * 3 ]; arr[ i * 3 + 1 ] = pts[ i * 3 + 2 ]; arr[ i * 3 + 2 ] = pts[ i * 3 + 1 ]; // model (x, y depth, z axis) -> chamber (x, y up = model z, z toward the viewer = model y)
        const bx = Math.min( bins - 1, Math.floor( ( pts[ i * 3 ] + MODEL_BOX_SIDE / 2 ) / BIN ) ), bz = Math.min( bins - 1, Math.floor( ( pts[ i * 3 + 2 ] + MODEL_BOX_SIDE / 2 ) / BIN ) );
        cnt[ bz * bins + bx ]++;
      }
      attr.needsUpdate = true; cloud.geometry.setDrawRange( 0, pts.length / 3 ); cloud.userData.count = pts.length / 3;
      // brightness: the densest 8 x 8 px cell of the picture reaches the electron colour, as in the sim's own image (opacity = column density)
      let peak = 1; for ( const c of cnt ) { if ( c > peak ) { peak = c; } }
      const overlap = peak / 64 * Math.PI * ( CLOUD_PX / 2 ) ** 2 * 0.55;
      cloudCalib = Math.min( 1, 1.1 / overlap );
    };

    // ================= photons (read from the sim's photon layer) =========================================================
    const photonRoot = new Group(); chamber.add( photonRoot );
    const haloTex = own( canvasTexture( 64, 64, ( g, w, h ) => { const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 ); gr.addColorStop( 0, white( 1 ) ); gr.addColorStop( 0.4, white( 1 ) ); gr.addColorStop( 1, white( 0 ) ); g.fillStyle = gr; g.fillRect( 0, 0, w, h ); } ) );
    const coreTex = own( canvasTexture( 128, 128, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w * 0.43 ); gr.addColorStop( 0.25, white( 0.85 ) ); gr.addColorStop( 1, white( 0.15 ) );
      g.fillStyle = gr; g.beginPath(); g.arc( w / 2, h / 2, w * 0.43, 0, Math.PI * 2 ); g.fill();
      g.fillStyle = white( 0.95 );
      for ( const rot of [ 18, 108, 63, 153 ] ) { g.save(); g.translate( w / 2, h / 2 ); g.rotate( rot * Math.PI / 180 ); g.beginPath(); g.ellipse( 0, 0, w * ( rot % 90 === 18 ? 0.5 : 0.35 ), h * 0.03, 0, 0, Math.PI * 2 ); g.fill(); g.restore(); }
    } ) );
    const pool = [];
    const poolSize = 70;
    for ( let i = 0; i < poolSize; i++ ) {
      const halo = new Sprite( own( new SpriteMaterial( { map: haloTex, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.9 } ) ) );
      const core = new Sprite( own( new SpriteMaterial( { map: coreTex, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false } ) ) );
      halo.scale.setScalar( 2 * PHOTON_RADIUS * K ); core.scale.setScalar( 2 * 0.575 * PHOTON_RADIUS * K );
      halo.visible = core.visible = false; photonRoot.add( halo, core ); pool.push( { halo, core } );
    }
    kit.register( 'photons', photonRoot, { anchor: [ 0, 0, 0 ] } );
    const photonLayer = kit.node( 'photons' );
    let lastPhotonCount = 0;

    // ================= experiment card ===================================================================================
    let card = null;
    if ( hasNode( 'experiment' ) ) {
      const eb = layoutBounds( 'experiment' ), side = eb.width;
      card = new Group(); card.position.set( ( eb.minX + eb.maxX ) / 2 - ( zb.minX + zb.maxX ) / 2, -( ( eb.minY + eb.maxY ) / 2 - ( zb.minY + zb.maxY ) / 2 ), 12 ); chamber.add( card );
      const plate = mesh( new RoundedBoxGeometry( side, side, 8, 3, 1.5 ), own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.6, metalness: 0.1 } ) ), card );
      const frameMat = own( new MeshStandardMaterial( { color: col.textOnDark, roughness: 0.35, metalness: 0.8 } ) );
      for ( const [ w, h, x, y ] of [ [ side + 2, 1.6, 0, side / 2 ], [ side + 2, 1.6, 0, -side / 2 ], [ 1.6, side, side / 2, 0 ], [ 1.6, side, -side / 2, 0 ] ] ) { mesh( new BoxGeometry( w, h, 9 ), frameMat, card, new Vector3( x, y, 0 ) ); }
      const q = clean( kit.node( 'experimentText' ).string ) || '?';
      const tex = own( canvasTexture( 256, 256, ( c, w, h ) => { c.fillStyle = `#${col.textOnDark.getHexString()}`; c.font = `700 150px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText( q, w / 2, h / 2 + 8 ); } ) );
      const mark = new Mesh( own( new PlaneGeometry( side * 0.7, side * 0.7 ) ), own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) ); mark.position.z = 4.2; mark.renderOrder = 6; card.add( mark ); plate.userData.noPick = false;
      kit.register( 'experimentCard', card, { anchor: [ 0, 0, 0 ] } );
      kit.register( 'experimentCardShown', card, { anchor: [ 0, 0, 0 ] } );
    }

    // ================= light gun (PhET: the lamp and its beam) ===========================================================
    const lampB = layoutBounds( 'lampBody' ), nozB = layoutBounds( 'lampNozzle' ), btnB = layoutBounds( 'lampButton' ), beamB = layoutBounds( 'beam' );
    const gun = new Group(); S.add( gun );
    const gx = ( lampB.minX + lampB.maxX ) / 2, bodyR = lampB.width / 2, bodyH = lampB.height;
    const bodyMid = -( lampB.minY + lampB.maxY ) / 2;
    const lamp = new Group(); lamp.name = 'lamp'; lamp.position.set( gx, bodyMid, 0 ); S.add( lamp );
    { // barrel: a turned aluminium cylinder with rounded ends and two rubber grip rings
      const pts = [ [ 0, -bodyH / 2 ], [ bodyR - 5, -bodyH / 2 ], [ bodyR - 1.6, -bodyH / 2 + 1.4 ], [ bodyR, -bodyH / 2 + 5 ], [ bodyR, bodyH / 2 - 5 ], [ bodyR - 1.6, bodyH / 2 - 1.4 ], [ bodyR - 5, bodyH / 2 ], [ 0, bodyH / 2 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
      mesh( new LatheGeometry( pts, 64 ), mat.brushed, lamp );
      for ( const y of [ -bodyH / 2 + 12, bodyH / 2 - 12 ] ) { mesh( new CylinderGeometry( bodyR + 0.8, bodyR + 0.8, 7, 64 ), mat.rubber, lamp, new Vector3( 0, y, 0 ) ); }
      // push button in a recessed collar on the front of the barrel
      const br = btnB.width / 2, bc = new Vector3( ( btnB.minX + btnB.maxX ) / 2 - gx, -( btnB.minY + btnB.maxY ) / 2 - bodyMid, 0 );
      const collar = mesh( new CylinderGeometry( br + 3.5, br + 3.5, 3, 40 ), mat.chrome, lamp, bc.clone().setZ( bodyR + 0.4 ) ); collar.rotation.x = Math.PI / 2;
      lamp.userData.button = mesh( new SphereGeometry( br, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2 ), mat.button, lamp, bc.clone().setZ( bodyR + 1.5 ) );
      lamp.userData.button.rotation.x = Math.PI / 2; lamp.userData.buttonRestZ = bodyR + 1.5; lamp.userData.buttonCentre = bc;
    }
    const nozMid = -( nozB.minY + nozB.maxY ) / 2, nozR = nozB.width / 2, nozTop = -nozB.minY;
    const nozzle = new Group(); nozzle.name = 'lamp'; nozzle.position.set( gx, nozMid, 0 ); S.add( nozzle );
    { // nozzle: a cone frustum into the barrel, a flange, and the lens that glows with the colour of the light
      const h = nozB.height;
      mesh( new CylinderGeometry( nozR - 3, nozR, h, 56 ), mat.chrome, nozzle );
      mesh( new CylinderGeometry( nozR + 0.6, nozR + 0.6, 3, 56 ), mat.rubber, nozzle, new Vector3( 0, h / 2 - 1.5, 0 ) );
      const lens = mesh( new CircleGeometry( nozR - 3.5, 56 ), mat.lens, nozzle, new Vector3( 0, h / 2 + 0.05, 0 ) ); lens.rotation.x = -Math.PI / 2; lens.userData.noPick = false;
    }
    const gunAll = [ lamp, nozzle ];
    kit.register( 'lamp', lamp, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'lampButton', lamp.userData.button, { anchor: [ 0, 0, 0 ] } );
    // beam: a soft translucent column from the lens up to the box of hydrogen (PhET: a 30 x 65 rectangle in the colour of the light)
    const beamTex = own( canvasTexture( 4, 64, ( g, w, h ) => { const gr = g.createLinearGradient( 0, 0, 0, h ); gr.addColorStop( 0, white( 0.85 ) ); gr.addColorStop( 1, white( 0.7 ) ); g.fillStyle = gr; g.fillRect( 0, 0, w, h ); } ) );
    const beamMat = own( new MeshBasicMaterial( { color: col.textOnDark, map: beamTex, transparent: true, opacity: 0.38, blending: AdditiveBlending, depthWrite: false, toneMapped: false, side: DoubleSide } ) );
    const beam = new Group(); S.add( beam );
    {
      const h = beamB.height, r = beamB.width / 2;
      const outer = mesh( new CylinderGeometry( r, r, h, 40, 1, true ), beamMat, beam, new Vector3( ( beamB.minX + beamB.maxX ) / 2, -( beamB.minY + beamB.maxY ) / 2, 0 ) ); outer.userData.noPick = true;
      const inner = mesh( new CylinderGeometry( r * 0.5, r * 0.5, h, 24, 1, true ), beamMat, beam, outer.position.clone() ); inner.userData.noPick = true;
    }
    kit.register( 'beam', beam, { anchor: [ ( beamB.minX + beamB.maxX ) / 2, -( beamB.minY + beamB.maxY ) / 2, 0 ] } );

    // ================= box of hydrogen with its window, and the zoom lines ===================================================
    const boxB = layoutBounds( 'boxH' ), tinyB = layoutBounds( 'tinyBox' ), dashB = layoutBounds( 'dashed' );
    const boxW = 50, boxFrontH = 40, boxD = 40, boxCx = ( boxB.minX + boxB.maxX ) / 2, boxFrontMid = -( boxB.maxY - 1 - boxFrontH / 2 );
    const boxStage = new Group(); S.add( boxStage ); // oblique 「고정」 shear: the top face shows like in the PhET picture while the front face stays on the 2D art
    const boxG = new Group(); boxG.name = 'box'; boxStage.add( boxG );
    {
      mesh( new RoundedBoxGeometry( boxW, boxFrontH, boxD, 4, 2 ), mat.paint, boxG, new Vector3( boxCx, boxFrontMid, -boxD / 2 ) );
      for ( const dy of [ -boxFrontH / 2 + 5, boxFrontH / 2 - 5 ] ) { mesh( new BoxGeometry( boxW + 0.8, 1.2, boxD + 0.8 ), mat.chrome, boxG, new Vector3( boxCx, boxFrontMid + dy, -boxD / 2 ) ); }
      const hs = clean( kit.node( 'boxHText' ).string ) || 'H';
      const tex = own( canvasTexture( 128, 128, ( c, w, h ) => { c.fillStyle = `#${col.text.getHexString()}`; c.font = `700 100px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText( hs, w / 2, h / 2 + 6 ); } ) );
      const decal = new Mesh( own( new PlaneGeometry( 32, 32 ) ), own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
      decal.position.set( boxB.minX + 1 + boxW / 3, boxFrontMid, 0.2 ); decal.renderOrder = 4; boxG.add( decal );
      // window (PhET: the tiny box) on the right third of the front face: metal rim, dark glass
      const wcx = ( tinyB.minX + tinyB.maxX ) / 2, wcy = -( tinyB.minY + tinyB.maxY ) / 2, ws = tinyB.width - 2;
      mesh( new RoundedBoxGeometry( ws + 4, ws + 4, 2.4, 3, 0.8 ), mat.chrome, boxG, new Vector3( wcx, wcy, 0.6 ) );
      const dark = mesh( new PlaneGeometry( ws, ws ), own( new MeshStandardMaterial( { color: col.canvasDark, roughness: 0.2, metalness: 0.3 } ) ), boxG, new Vector3( wcx, wcy, 1.85 ) ); dark.userData.noPick = false;
      boxG.userData.window = { x: wcx, y: wcy };
    }
    kit.register( 'boxOfHydrogen', boxG, { anchor: [ boxCx, -( boxB.minY + boxB.maxY ) / 2, 0 ] } );
    { // zoom lines from the window to the chamber, with a faint wedge between them
      const wx = tinyB.minX, x1 = dashB.maxX, yTop = -tinyB.minY, yBot = -tinyB.maxY;
      const zoomLineMat = own( new LineDashedMaterial( { color: col.textOnDark, dashSize: 5, gapSize: 5, transparent: true, opacity: 0.75 } ) );
      for ( const [ a, b ] of [ [ new Vector3( wx, yTop, 0 ), new Vector3( x1, -zb.minY + 1.5, 0 ) ], [ new Vector3( wx, yBot, 0 ), new Vector3( x1, -zb.maxY - 1.5, 0 ) ] ] ) {
        const line = new Line( own( new BufferGeometry().setFromPoints( [ a, b ] ) ), zoomLineMat ); line.computeLineDistances(); line.userData.noPick = true; S.add( line );
      }
      const wedgeGeo = own( new BufferGeometry().setFromPoints( [ new Vector3( wx, yTop, -1 ), new Vector3( wx, yBot, -1 ), new Vector3( x1, -zb.maxY - 1.5, -1 ), new Vector3( x1, -zb.minY + 1.5, -1 ) ] ) );
      wedgeGeo.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
      const wedge = new Mesh( wedgeGeo, own( new MeshBasicMaterial( { color: col.textOnDark, transparent: true, opacity: 0.05, side: DoubleSide, depthWrite: false, toneMapped: false } ) ) ); wedge.userData.noPick = true; S.add( wedge );
    }

    // ================= spectrometer housing (PhET: the accordion box with the chart) ============================================
    // The chart and its controls stay PhET's 2D widgets (they carry the measurement and the buttons); in 「고정」 a metal instrument case frames them,
    // following the box as it opens and closes. 「돌려 보기」 hides the chart (truth.json orbitHide), so the case goes with it.
    const spec = new Group(); spec.name = 'spectrometer'; S.add( spec );
    const specParts = {};
    for ( const [ k, geo, m ] of [ [ 'back', 0, mat.shell ], [ 'top', 1, mat.chrome ], [ 'bottom', 1, mat.chrome ], [ 'left', 1, mat.chrome ], [ 'right', 1, mat.chrome ] ] ) { specParts[ k ] = mesh( new BoxGeometry( 1, 1, 1 ), m, spec ); }
    const SPEC_M = 5, specCentre = new Group(); spec.add( specCentre );
    const fitSpectrometer = () => {
      const b = layoutBounds( kit.node( 'specBox' ).visible ? 'specBox' : 'specHeader' ), w = b.width, h = b.height, cx = ( b.minX + b.maxX ) / 2, cy = -( b.minY + b.maxY ) / 2;
      specParts.back.scale.set( w + 2 * SPEC_M, h + 2 * SPEC_M, 6 ); specParts.back.position.set( cx, cy, -6 );
      specParts.top.scale.set( w + 2 * SPEC_M, SPEC_M, 9 ); specParts.top.position.set( cx, cy + h / 2 + SPEC_M / 2, -1.5 );
      specParts.bottom.scale.set( w + 2 * SPEC_M, SPEC_M, 9 ); specParts.bottom.position.set( cx, cy - h / 2 - SPEC_M / 2, -1.5 );
      specParts.left.scale.set( SPEC_M, h, 9 ); specParts.left.position.set( cx - w / 2 - SPEC_M / 2, cy, -1.5 );
      specParts.right.scale.set( SPEC_M, h, 9 ); specParts.right.position.set( cx + w / 2 + SPEC_M / 2, cy, -1.5 );
      specCentre.position.set( cx, cy, 0 );
    };
    fitSpectrometer();
    kit.register( 'spectrometerCase', specCentre, { anchor: [ 0, 0, 0 ] } );

    // ---- per-frame state ---------------------------------------------------------------------------------------------------
    let shear = 1, last = performance.now(), lightMode = false;
    const applyShear = k => { boxStage.matrixAutoUpdate = false; boxStage.matrix.set( 1, 0, 0, 0, 0, 1, -0.25 * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); boxStage.matrixWorldNeedsUpdate = true; };
    applyShear( 1 );
    const v = new Vector3();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        const pxScale = viewScale();
        spec.visible = k.mode === 'fixed'; if ( spec.visible ) { fitSpectrometer(); }

        // colours the sim itself switches (its projector profile): backdrop, chamber interior, outline
        const bg = nodeColor( kit.node( 'bg' ).fill ), fill = nodeColor( kit.node( 'zoomBg' ).fill ) || col.canvasDark, stroke = nodeColor( kit.node( 'zoomOutline' ).stroke ) || col.textOnDark;
        if ( bg ) { mat.backdrop.color.copy( bg ); }
        mat.interior.color.copy( fill );
        const isLight = luminance( fill ) > 0.5;
        if ( isLight !== lightMode ) {
          lightMode = isLight;
          const blend = isLight ? NormalBlending : AdditiveBlending;
          for ( const m of [ cloudMat, beamMat ] ) { m.blending = blend; m.needsUpdate = true; }
          for ( const p of pool ) { p.halo.material.blending = blend; p.core.material.blending = blend; p.halo.material.needsUpdate = p.core.material.needsUpdate = true; }
          cloudMat.color.copy( isLight ? C( T.physics.negative ) : col.electron );
        }
        lineMat.color.copy( stroke ); edgeMat.color.copy( isLight ? col.text : col.line );

        // light gun
        const on = !!k.read( 'lightOn' ), lc = new Color().setRGB( k.read( 'lightR' ) / 255, k.read( 'lightG' ) / 255, k.read( 'lightB' ) / 255, SRGBColorSpace );
        beam.visible = on; beamMat.color.copy( lc );
        mat.lens.emissive.copy( lc ); mat.lens.emissiveIntensity = on ? 2.2 : 0.05;
        const bt = lamp.userData.button; bt.position.z = lamp.userData.buttonRestZ - ( on ? 1.6 : 0 ); mat.button.emissiveIntensity = on ? 0.02 : 0.12;

        // photons: the sim's own PhotonNodes (position in the box, colour from the wavelength mapping the sim drew)
        const kids = photonLayer.children;
        const nPh = Math.min( kids.length, Math.max( 12, Math.round( pool.length * Math.max( 0.5, k.quality.detail ) ) ) );
        for ( let i = 0; i < pool.length; i++ ) {
          const p = pool[ i ];
          if ( i >= nPh ) { p.halo.visible = p.core.visible = false; continue; }
          const pn = kids[ i ], tr = pn.translation;
          const halo = pn.children[ 0 ], stop = halo && halo.fill && halo.fill.stops && halo.fill.stops[ 0 ] && halo.fill.stops[ 0 ].color;
          const pc = stop && 'r' in stop ? new Color().setRGB( stop.r / 255, stop.g / 255, stop.b / 255, SRGBColorSpace ) : col.textOnDark;
          p.halo.visible = p.core.visible = true;
          p.halo.position.set( tr.x - ZLB.centerX, -( tr.y - ZLB.centerY ), 0 ); p.core.position.copy( p.halo.position );
          p.halo.material.color.copy( pc ); p.core.material.color.copy( pc ).lerp( isLight ? col.text : new Color( 1, 1, 1 ), isLight ? 0.2 : 0.55 );
        }
        lastPhotonCount = nPh;

        // atoms: which one the sim shows
        for ( const [ g, id ] of [ [ billiard, 'billiard' ], [ pudding, 'pudding' ], [ classical, 'classical' ], [ bohr, 'bohr' ], [ deB, 'deBroglie' ], [ schr, 'schrodinger' ] ] ) { if ( g ) { g.visible = atomShown( id ); } }
        if ( puddingElectron ) { const p = k.read( 'plumPos' ); puddingElectron.position.copy( toWorld( p ) ); }
        if ( classicalElectron ) {
          const destroyed = !!k.read( 'classicalDestroyed' );
          classicalElectron.position.copy( toWorld( k.read( 'classicalPos' ) ) );
          classicalElectron.visible = classicalProton.visible = !destroyed;
          burst.visible = destroyed;
          if ( destroyed ) {
            if ( burstState.t0 === null ) { burstState.t0 = now; }
            const t = ( now - burstState.t0 ) / 1000, e = 1 - Math.exp( -t * 3.2 );
            burst.getObjectByName( 'flash' ).scale.setScalar( 90 * ( 0.35 + e ) ); burst.getObjectByName( 'flash' ).material.opacity = 0.25 + 0.75 * Math.exp( -t * 1.6 );
            for ( const s of burstState.shards ) { s.m.position.copy( s.dir ).multiplyScalar( s.reach * e ); }
          }
          else { burstState.t0 = null; }
        }
        if ( bohrElectron ) { bohrElectron.position.copy( toWorld( k.read( 'bohrPos' ) ) ); }

        // de Broglie standing wave
        if ( deB ) {
          const n = k.read( 'dbN' ), phase = k.read( 'dbAngle' ), rep = k.read( 'dbRep' );
          const r = ( radii[ n - 1 ] || 0 ), pts = new Float32Array( WAVE_SEGMENTS * 3 );
          dbRings2D.visible = rep !== '3DHeight';
          dbRings3D.visible = rep === '3DHeight'; dbWave.mesh.visible = rep !== 'brightness'; dbBright.mesh.visible = rep === 'brightness';
          const pitch = rep === '3DHeight' && hasNode( 'db3d' ) && kit.node( 'db3d' ).pitchProperty ? kit.node( 'db3d' ).pitchProperty.value : 0;
          dbTilt.rotation.x = rep === '3DHeight' ? -pitch : 0;
          if ( rep === 'brightness' ) {
            const cols = new Float32Array( WAVE_SEGMENTS * 3 ), pos = new Color().copy( col.electron ), neg = new Color().copy( fill ), zero = new Color().copy( neg ).lerp( pos, 0.5 ), tmp = new Color();
            for ( let i = 0; i < WAVE_SEGMENTS; i++ ) {
              const a = 2 * Math.PI * i / WAVE_SEGMENTS, amp = standingWaveAmplitude( n, a, phase );
              pts[ i * 3 ] = r * Math.cos( a ); pts[ i * 3 + 1 ] = -r * Math.sin( a ); pts[ i * 3 + 2 ] = 0;
              if ( amp >= 0 ) { tmp.copy( zero ).lerp( pos, amp ); } else { tmp.copy( zero ).lerp( neg, -amp ); }
              cols[ i * 3 ] = tmp.r; cols[ i * 3 + 1 ] = tmp.g; cols[ i * 3 + 2 ] = tmp.b;
            }
            dbBright.set( pts, cols );
          }
          else {
            const off = RADIAL_OFFSET_FACTOR * ( radii[ 0 ] || 0 );
            for ( let i = 0; i < WAVE_SEGMENTS; i++ ) {
              const a = 2 * Math.PI * i / WAVE_SEGMENTS, amp = standingWaveAmplitude( n, a, phase );
              if ( rep === '3DHeight' ) { pts[ i * 3 ] = r * Math.cos( a ); pts[ i * 3 + 1 ] = -r * Math.sin( a ); pts[ i * 3 + 2 ] = MAX_WAVE_HEIGHT * amp; }
              else { const rr = r + off * amp; pts[ i * 3 ] = rr * Math.cos( a ); pts[ i * 3 + 1 ] = -rr * Math.sin( a ); pts[ i * 3 + 2 ] = 0; }
            }
            dbWave.set( pts );
          }
          dbWavelengths = standingWaveWavelengths( n );
        }

        // electron cloud
        if ( schr && schr.visible ) {
          setCloud( k.read( 'schN' ), k.read( 'schL' ), k.read( 'schM' ) );
          // three.js sizes perspective points as size * (height / 2) / distance, i.e. 1 / tan(fov / 2) too small against world units: undo that while the camera orbits (the 「고정」 ortho camera sizes them in px)
          const zoomOut = kit.view.orbiting ? 1 / Math.tan( MathUtils.degToRad( kit.tokens.scene.view.orbitFov ) / 2 ) : 1;
          cloudMat.size = CLOUD_PX * pxScale * zoomOut;
          // Fewer, brighter points when a point would add under about 3 of 255 levels: an 8-bit framebuffer rounds such an additive point to nothing, and the 1s cloud
          // (calibrated to about 0.002 per point at full detail) vanished. The sample order is random, so the first `keep` points are still a fair |ψ|² sample and the summed brightness is unchanged.
          const baseOpacity = ( isLight ? 0.5 : 1 ) * cloudCalib;
          const keep = Math.max( 2000, Math.round( ( cloud.userData.count || 0 ) * Math.min( Math.max( 0.35, k.quality.detail ), baseOpacity / CLOUD_MIN_OPACITY ) ) );
          cloud.geometry.setDrawRange( 0, keep );
          cloudMat.opacity = baseOpacity * ( cloud.userData.count || 1 ) / keep;
          schr.userData.axes.visible = true;
        }
        else if ( schr ) { schr.userData.axes.visible = false; }

        if ( card ) { card.visible = kit.node( 'experiment' ).visible; }
      },
      dispose() {
        kitScene.environment = envBefore.environment; kitScene.environmentIntensity = envBefore.intensity;
        for ( const [ l, v0 ] of rig ) { l.intensity = v0; }
        envTarget.dispose();
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
