// friction as a real-time 3D scene. World units are layout px of the PhET screen (y up in the stages). Two parts:
//  - the bench: two cloth-bound hardcover books lying flat, spine to the viewer, following PhET's CoverNodes. PhET draws them in its
//    own cabinet projection (CoverNode: depth 75 px drawn at 15 degrees); in 「고정」 the book stages carry exactly that shear under
//    the orthographic camera, so the hidden 2D books lie on the 3D ones; while the camera turns the shear eases to zero.
//  - the magnifier: PhET's zoom window as a deep framed case. Inside, the model's atoms (FrictionModel.atoms positions, read every
//    frame) as glossy balls, the bulk of each book as a coloured slab clipped to the window, broken-off atoms in their own lane.
// Read-only: the scene never writes the model. Physics drawn: atom positions and jiggle (model), the gap between the books
// (derive.macroGap of the model's distance), atom depth layers (derive.atomDepth, 「개념도」).
import {
  Group, Mesh, Color, Vector3, Matrix4, Shape, Path, ExtrudeGeometry, ShapeGeometry, BoxGeometry, PlaneGeometry, SphereGeometry,
  InstancedMesh, DynamicDrawUsage, MeshStandardMaterial, MeshLambertMaterial, MeshBasicMaterial, ShadowMaterial, CanvasTexture,
  SRGBColorSpace, RepeatWrapping, BufferGeometry, Float32BufferAttribute, PMREMGenerator, VSMShadowMap, PCFShadowMap, BackSide,
  BufferAttribute, MathUtils, DoubleSide
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { macroGap, atomDepth, FLY_LANES, FRICTION } from './derive.mjs';
import { WINDOW, windowRegion, windowDistance, bumpReach, latticeSites } from './geom.mjs';

// CoverNode (friction 1.6): binding 200 x 30 px (the spine, facing the viewer), cover 75 px deep drawn at 15 degrees

/** A scenery Color (0..255 channels; or a Property / ColorProperty holding one) as a three.js Color, or null. */
function sceneryColor( v ) {
  const c = v && typeof v.r !== 'number' && v.value !== undefined ? v.value : v;
  return c && typeof c.r === 'number' && typeof c.g === 'number' && typeof c.b === 'number' ? new Color().setRGB( c.r / 255, c.g / 255, c.b / 255, SRGBColorSpace ) : null;
}
const BOOK = Object.freeze( { length: 200, thick: 30, depth: 75, angle: Math.PI / 12 } );
// 「고정」 shear of the book stages: a point at depth z (toward the viewer) is drawn shifted by z (cos 15, sin 15) back-up-right for -z
const SH = { x: -Math.cos( BOOK.angle ), y: -Math.sin( BOOK.angle ) };
const BOARD = 2.4, SPINE = 3;           // board thickness, spine bulge (px)
const BENCH = 480;                       // layout y of the bench top (bottom face of the lower book: CoverNode y 225 + 225 + 30)
const LOWER_TOP = 450;                   // layout y of the lower book's top face (the upper book rests on it at contact)
// Depth lanes of the magnifier case (px, toward the viewer): lattice atoms |z| <= 42 (derive.atomDepth), broken-off atoms up to
// FLY_LANES.right + 7 = 70, the slabs behind every atom, the front lip in front of every atom, the walls outside every atom's reach.
const SLAB_FRONT = -46, SLAB_DEPTH = 10, BACK_FRONT = -60, LIP_Z = 72, CASE_BACK = -66;
const LIP_IN = 8, WALL_IN = 8, WALL_OUT = 16; // lip covers [window - 8, window + 16]; walls stand at window + 8 .. + 16
const WALL_Z = -420;                     // studio wall behind everything (layout px)
const L = ( x, ly, z = 0 ) => new Vector3( x, -ly, z );

const hex = c => `#${c.getHexString()}`;

function canvasTexture( w, h, draw ) {
  const c = document.createElement( 'canvas' );
  c.width = w; c.height = h;
  draw( c.getContext( '2d' ), w, h );
  const t = new CanvasTexture( c );
  t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Rounded rectangle path (y up) from (x0, y0) to (x1, y1), corner radius r, counter-clockwise. */
function roundedRect( target, x0, y0, x1, y1, r ) {
  target.moveTo( x0 + r, y0 );
  target.lineTo( x1 - r, y0 ); target.absarc( x1 - r, y0 + r, r, -Math.PI / 2, 0, false );
  target.lineTo( x1, y1 - r ); target.absarc( x1 - r, y1 - r, r, 0, Math.PI / 2, false );
  target.lineTo( x0 + r, y1 ); target.absarc( x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false );
  target.lineTo( x0, y0 + r ); target.absarc( x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false );
  return target;
}
/** The magnifier window grown by g (y up: the window spans y -300 .. 0 in its stage). */
const windowShape = ( g, T = Shape ) => roundedRect( new T(), -g, -WINDOW.h - g, WINDOW.w + g, g, WINDOW.r + g );

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      text: C( T.text ), surface: C( T.surface ), line: C( T.line ), rubber: C( T.scene.material.rubber.color ),
      plastic: C( T.scene.material.plastic.color ), paper: C( T.surface ).lerp( C( T.physics.insulator ), 0.14 ),
      top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ),
      // fallbacks only (same hue families from the tokens); the colours used are PhET's own, read below
      clothTop: C( T.physics.water ).lerp( C( T.surface ), 0.38 ), clothBottom: C( T.physics.forceA ).lerp( C( T.surface ), 0.5 ),
      atomTop: C( T.physics.water ), atomBottom: C( T.physics.forceA )
    };
    col.slabTop = col.clothTop.clone(); col.slabBottom = col.clothBottom.clone();
    // PhET's colours (friction 1.6 FrictionConstants, read at run time): the books on the bench (*_MACRO), the magnified book
    // backgrounds (the fills of the magnifier's own bump circles) and the atoms (the main colour of AtomCanvasNode's shaded spheres:
    // cyan on the upper book, green on the lower one)
    {
      const FC = ( window.phet && window.phet.friction && window.phet.friction.FrictionConstants ) || {};
      const take = ( key, v ) => { const c = sceneryColor( v ); if ( c ) { col[ key ].copy( c ); } };
      take( 'clothTop', FC.TOP_BOOK_COLOR_MACRO ); take( 'clothBottom', FC.BOTTOM_BOOK_COLOR_MACRO );
      take( 'atomTop', FC.TOP_BOOK_ATOMS_COLOR ); take( 'atomBottom', FC.BOTTOM_BOOK_ATOMS_COLOR );
      const bump = id => { const n = kit.node( id ); return n && ( n.fill || ( n.children[ 0 ] && n.children[ 0 ].fill ) ); };
      take( 'slabTop', bump( 'topCircle0' ) || FC.TOP_BOOK_COLOR ); take( 'slabBottom', bump( 'bottomBg' ) || FC.BOTTOM_BOOK_COLOR );
    }
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    // plain PBR only (no clearcoat/sheen variants): fewer shader programs to compile when the kit switches shadows on or off under
    // software GL, and less per-pixel work
    const std = ( color, o ) => own( new MeshStandardMaterial( { color, ...o } ) );
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } if ( parent ) { parent.add( o ); } return o; };
    const view = kit.node( 'view' );

    // ---- reflections and light rig (restored on dispose) -----------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 && lights ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.45;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = lights;
      for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
      ambient.intensity *= 0.34; fill.intensity *= 0.5; key.intensity *= 0.9;
      key.position.set( -0.3, 0.6, 1 ).multiplyScalar( 600 ); key.shadow.radius = 6; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
    }

    // ---- stages: followed frames, y up; `sh` = the 「고정」 shear (px of shift per px of depth toward the viewer) ---------------
    const stages = [];
    let shear = 1;
    const applyShear = k => {
      for ( const s of stages ) { const sh = s.userData.shear; s.matrix.set( 1, 0, sh.x * k, 0, 0, -1, -sh.y * k, 0, 0, 0, 1, 0, 0, 0, 0, 1 ); s.matrixWorldNeedsUpdate = true; }
    };
    const frame = ( nodeId, sh = { x: 0, y: 0 } ) => {
      const root = new Group(); kit.follow( root, nodeId );
      const stage = new Group(); stage.matrixAutoUpdate = false; stage.userData.shear = sh; root.add( stage ); stages.push( stage );
      applyShear( shear );
      return { root, stage };
    };
    const lay = frame( 'view', SH );

    // ---- studio: gradient wall (fixed view) and gradient sphere (rotating view), contact shadows on an invisible bench --------
    const gradient = canvasTexture( 4, 256, ( g, w, h ) => {
      const gr = g.createLinearGradient( 0, 0, 0, h );
      gr.addColorStop( 0.3, hex( col.top ) ); gr.addColorStop( 0.7, hex( col.bottom ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    own( gradient );
    const wall = new Mesh( own( new PlaneGeometry( 9000, 3600 ) ), own( new MeshBasicMaterial( { map: gradient, toneMapped: false } ) ) );
    wall.userData.noPick = true; wall.renderOrder = -9; kit.add( wall );
    const sky = new Mesh( own( new SphereGeometry( 9000, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 9000, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 1800, 400 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.2 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 300, BENCH, -50 ) ); floor.receiveShadow = true; floor.userData.noPick = true; lay.stage.add( floor );

    // ---- books ---------------------------------------------------------------------------------------------------------------
    const paperLines = canvasTexture( 8, 256, ( g, w, h ) => { // page edges: fine lines parallel to the boards
      g.fillStyle = hex( col.paper ); g.fillRect( 0, 0, w, h );
      for ( let y = 0; y < h; y += 8 ) { g.fillStyle = hex( col.line ); g.globalAlpha = 0.55 + 0.35 * ( ( y / 8 ) % 3 === 0 ); g.fillRect( 0, y, w, 2 ); }
      g.globalAlpha = 1;
    } );
    own( paperLines );
    paperLines.wrapS = paperLines.wrapT = RepeatWrapping; paperLines.repeat.set( 1, 2.6 );
    const paperEdge = std( col.paper, { map: paperLines, roughness: 0.85 } ), paperHidden = std( col.paper, { roughness: 0.9 } );
    const titleOf = id => {
      const n = kit.node( id );
      const s = n && ( n.stringProperty ? n.stringProperty.value : n.string );
      return String( s || '' ).replace( /[‪-‮⁦-⁩]/g, '' );
    };
    /** One hardcover lying flat: x 0..200, y -30..0 (y up), z -75..0; spine (with the printed title) at z = 0. */
    function buildBook( cloth, title ) {
      const g = new Group(); g.name = 'book';
      const clothMat = std( cloth, { roughness: 0.72 } );
      const z0 = -BOOK.depth, z1 = -SPINE; // boards and page block run from the fore-edge to the spine's root
      for ( const yc of [ -BOARD / 2, -BOOK.thick + BOARD / 2 ] ) {
        mesh( new RoundedBoxGeometry( BOOK.length, BOARD, z1 - z0, 2, 0.8 ), clothMat, g, new Vector3( BOOK.length / 2, yc, ( z0 + z1 ) / 2 ) );
      }
      const block = mesh( new BoxGeometry( BOOK.length - 4, BOOK.thick - 2 * BOARD - 0.2, z1 - z0 - 2 ), [ paperEdge, paperEdge, paperHidden, paperHidden, paperHidden, paperEdge ], g,
        new Vector3( BOOK.length / 2, -BOOK.thick / 2, ( z0 + 2 + z1 ) / 2 - 0.5 ) );
      block.castShadow = true;
      // spine: a shallow round from the top board to the bottom board, cloth with the title printed on it
      const segs = 24, pos = [], uv = [], idx = [];
      for ( let s = 0; s <= segs; s++ ) {
        const t = Math.PI * s / segs, y = -BOOK.thick / 2 + ( BOOK.thick / 2 ) * Math.cos( t ), z = -SPINE + SPINE * Math.sin( t );
        for ( const [ x, u ] of [ [ 0, 0 ], [ BOOK.length, 1 ] ] ) { pos.push( x, y, z ); uv.push( u, 1 - s / segs ); }
      }
      for ( let s = 0; s < segs; s++ ) { const a = s * 2; idx.push( a, a + 2, a + 1, a + 1, a + 2, a + 3 ); } // outward (toward the viewer)
      const spineGeo = new BufferGeometry();
      spineGeo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); spineGeo.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) );
      spineGeo.setIndex( idx ); spineGeo.computeVertexNormals();
      const label = canvasTexture( 1024, 160, ( c, w, h ) => {
        c.fillStyle = hex( cloth ); c.fillRect( 0, 0, w, h );
        c.fillStyle = hex( col.text ); c.font = `500 ${Math.round( h * 22 / 31 )}px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText( title, w / 2, h / 2 + 4 );
      } );
      own( label );
      const spineMat = std( col.surface, { map: label, roughness: 0.72 } ); // the texture carries the cloth colour
      mesh( spineGeo, spineMat, g );
      // spine end caps (the round seen at the head and tail)
      const cap = new Shape();
      cap.moveTo( -SPINE - 0.5, 0 );
      for ( let s = 0; s <= segs; s++ ) { const t = Math.PI * s / segs; cap.lineTo( -SPINE + SPINE * Math.sin( t ), -BOOK.thick / 2 + ( BOOK.thick / 2 ) * Math.cos( t ) ); }
      cap.lineTo( -SPINE - 0.5, -BOOK.thick );
      const capMat = std( cloth, { roughness: 0.72, side: DoubleSide } );
      for ( const x of [ 0, BOOK.length ] ) {
        const m = mesh( new ShapeGeometry( cap ), capMat, g, new Vector3( x, 0, 0 ) );
        m.rotation.y = -Math.PI / 2; // shape x -> stage z, shape y -> y (both caps; double-sided)
        m.castShadow = false;
      }
      return { g, clothMat };
    }

    const lower = frame( 'bottomCover', SH );
    const lowerBook = buildBook( col.clothBottom, titleOf( 'bottomTitle' ) );
    lower.stage.add( lowerBook.g );
    const upper = frame( 'topCover', SH );
    const upperBook = buildBook( col.clothTop, titleOf( 'topTitle' ) );
    upper.stage.add( upperBook.g );
    // V13 anchor: the centre of PhET's cover drawing, carried along with the 3D book's own small vertical correction (see update)
    const cb = kit.node( 'topCover' ).localBounds, lb = kit.node( 'bottomCover' ).localBounds;
    const upperAnchor = [ cb.centerX, cb.centerY, 0 ];
    let gap = macroGap( kit.read( 'distance' ) || 0 );
    kit.register( 'topBook', upper.root, { anchor: upperAnchor, draggable: true, node: 'topCover', value: () => gap } );
    kit.register( 'bottomBook', lower.root, { anchor: [ lb.centerX, lb.centerY, 0 ] } );

    // ---- magnifier case ------------------------------------------------------------------------------------------------------
    const mag = frame( 'magnifier' ), M = mag.stage;
    const frameMat = std( col.rubber, { roughness: 0.38, metalness: 0.15 } );
    const wallMat = std( col.rubber.clone().lerp( col.surface, 0.18 ), { roughness: 0.6 } );
    const backMat = own( new MeshBasicMaterial( { color: col.surface.clone().lerp( col.line, 0.25 ) } ) ); // flat light back wall: unlit is enough and costs least
    { // front lip
      const s = windowShape( WALL_OUT - 2 ); s.holes.push( windowShape( -( LIP_IN - 2 ), Path ) );
      const geo = new ExtrudeGeometry( s, { depth: 6, bevelEnabled: true, bevelThickness: 2, bevelSize: 2, bevelSegments: 3, curveSegments: 12 } );
      geo.translate( 0, 0, LIP_Z + 2 );
      shadowed( mesh( geo, frameMat, M ), false, false );
    }
    { // walls and back plate
      const s = windowShape( WALL_OUT ); s.holes.push( windowShape( WALL_IN, Path ) );
      const geo = new ExtrudeGeometry( s, { depth: LIP_Z - CASE_BACK, bevelEnabled: false, curveSegments: 12 } );
      geo.translate( 0, 0, CASE_BACK );
      shadowed( mesh( geo, wallMat, M ), false, false );
      const back = new ExtrudeGeometry( windowShape( WALL_IN ), { depth: BACK_FRONT - CASE_BACK, bevelEnabled: false, curveSegments: 12 } );
      back.translate( 0, 0, CASE_BACK );
      shadowed( mesh( back, backMat, M ), false, false );
    }
    // book slabs: the bulk of each book behind its atoms, clipped to the window (the skirt behind fills up to the walls)
    const slabMat = { top: own( new MeshLambertMaterial( { color: col.slabTop } ) ), bottom: own( new MeshLambertMaterial( { color: col.slabBottom } ) ) }; // matte, cheap
    const slabGeometry = ( polys, dx, dy, zFront ) => {
      const shapes = polys.map( poly => { const s = new Shape(); poly.forEach( ( p, i ) => ( i ? s.lineTo( p.x - dx, -( p.y - dy ) ) : s.moveTo( p.x - dx, -( p.y - dy ) ) ) ); return s; } );
      const geo = new ExtrudeGeometry( shapes, { depth: SLAB_DEPTH, bevelEnabled: false } );
      geo.translate( 0, 0, zFront - SLAB_DEPTH );
      return geo;
    };
    // lower book (static): MagnifierNode bottomBookBackground, top edge y = 2 H / 3 - 2 with bumps of radius 7 every 20 px from x = -10
    const lowEdge = x => 198 - bumpReach( x, -10, FRICTION.spacing, FRICTION.atomRadius );
    shadowed( mesh( slabGeometry( windowRegion( { lo: lowEdge } ), 0, 0, SLAB_FRONT ), slabMat.bottom, M ), false, false );
    shadowed( mesh( slabGeometry( windowRegion( { g: WALL_IN, lo: lowEdge, step: 2.5 } ), 0, 0, SLAB_FRONT - 0.6 ), slabMat.bottom, M ), false, false );
    // upper book: moves with topBookPosition (MagnifierNode topBookBackground), bottom edge y = H / 3 - 25 with bumps from x = -690
    const upperMag = new Group(); upperMag.name = 'magnifiedUpperBook'; M.add( upperMag );
    const upperSkirt = new Group(); M.add( upperSkirt ); // stays put (rebuilt in magnifier px): only the registered book moves
    const upperSlab = shadowed( new Mesh( undefined, slabMat.top ), false, false ); upperMag.add( upperSlab );
    const upperSkirtMesh = shadowed( new Mesh( undefined, slabMat.top ), false, false ); upperSkirt.add( upperSkirtMesh );
    let slabAt = null;
    const placeUpperSlab = ( ox, oy ) => {
      if ( slabAt && Math.abs( slabAt.x - ox ) < 0.05 && Math.abs( slabAt.y - oy ) < 0.05 ) { return; }
      slabAt = { x: ox, y: oy };
      const hi = x => WINDOW.h / 3 - 25 + oy + bumpReach( x, -WINDOW.w + ox, FRICTION.spacing, FRICTION.atomRadius );
      for ( const [ m, g, z, local ] of [ [ upperSlab, 0, SLAB_FRONT, true ], [ upperSkirtMesh, WALL_IN, SLAB_FRONT - 0.6, false ] ] ) {
        if ( m.geometry ) { m.geometry.dispose(); }
        m.geometry = slabGeometry( windowRegion( { g, hi, step: local ? 1.5 : 2.5 } ), local ? ox : 0, local ? oy : 0, z );
      }
    };

    // ---- atoms ---------------------------------------------------------------------------------------------------------------
    const sites = latticeSites();
    for ( const [ i, name ] of [ [ 0, 'init0' ], [ 120, 'init120' ], [ 121, 'init121' ], [ 206, 'init206' ] ] ) { // the row tables still match the model
      const p = kit.read( name );
      if ( !p || Math.abs( p.x - sites[ i ].x ) > 1e-6 || Math.abs( p.y - sites[ i ].y ) > 1e-6 ) { throw new Error( `atom ${i} is not at the lattice site the scene expects` ); }
    }
    const depth = sites.map( s => atomDepth( s.x, s.row, s.top ) );
    const nTop = sites.filter( s => s.top ).length;
    const detail = kit.quality.detail;
    const ball = own( new SphereGeometry( FRICTION.atomRadius, Math.round( 12 + 6 * detail ), Math.round( 8 + 4 * detail ) ) );
    const atomMat = {
      top: std( col.atomTop, { roughness: 0.18, metalness: 0.05, envMapIntensity: 1.25 } ),
      bottom: std( col.atomBottom, { roughness: 0.18, metalness: 0.05, envMapIntensity: 1.25 } )
    };
    // no shadows inside the case: a ball's shadow would land on the bench far below the floating magnifier
    const balls = ( m, n, parent ) => { const im = new InstancedMesh( ball, m, n ); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage( DynamicDrawUsage ); shadowed( im, false, false ); parent.add( im ); return im; };
    const attached = balls( atomMat.top, nTop, upperMag );   // part of the dragged book
    const flyingGroup = new Group(); flyingGroup.name = 'flyingAtoms'; M.add( flyingGroup );
    const flying = balls( atomMat.top, nTop, flyingGroup );   // broken off: no longer part of the book
    const lowerGroup = new Group(); lowerGroup.name = 'lowerAtoms'; M.add( lowerGroup );
    const lowerBalls = balls( atomMat.bottom, sites.length - nTop, lowerGroup );
    const flyFrom = new Map(); // atom index -> where it broke off (it keeps its lattice depth until it has left that spot)
    const tmp = new Matrix4();
    let flyingShown = 0;
    // not registered as draggable: PhET's press area for the magnified book (MagnifierNode atomDragArea) is a 604 x 120 px rectangle
    // with no fill around the atom rows (plus the slab); the atoms cover only part of it, so in the 2D page too most of what grabs the
    // book there is empty space (measured with this registration as draggable: 9-23 % of cells grabbable but not drawn, all of it
    // PhET's empty rectangle). A press there still drags the book exactly as in 2D (the hidden node keeps its listener). The book on the
    // bench, whose picture is PhET's press shape, is the registered draggable.
    kit.register( 'magnifiedBook', upperMag, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'lowerAtoms', lowerGroup, { anchor: [ 0, 0, 0 ] } );
    kit.register( 'flyingAtoms', flyingGroup, { anchor: [ 0, 0, 0 ], value: () => flyingShown } );

    applyShear( 1 );
    let last = performance.now();

    return {
      update( k ) {
        const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
        const want = k.mode === 'fixed' ? 1 : 0;
        if ( Math.abs( want - shear ) > 1e-3 ) { shear += ( want - shear ) * Math.min( 1, dt * 9 ); applyShear( shear ); } else if ( shear !== want ) { shear = want; applyShear( shear ); }
        const s = Math.abs( lay.root.matrix.elements[ 10 ] ) || 1;
        wall.position.z = WALL_Z * s;

        // bench: the upper book rests on the lower one when the model has them in contact, and floats by the model's gap otherwise.
        // PhET's node sits at 448 + 0.025 y (y = topBookPosition.y); the 3D book's bottom face goes to 450 - gap.
        const bp = k.read( 'bookPos' ) || { x: 0, y: 0 }, d = k.read( 'distance' ) || 0;
        gap = macroGap( d );
        const nodeBottom = kit.node( 'topCover' ).translation.y + kit.node( 'topBookNode' ).translation.y + BOOK.thick;
        const dy = ( LOWER_TOP - gap ) - nodeBottom; // layout px, down
        upperBook.g.position.y = -dy;
        upperAnchor[ 1 ] = cb.centerY + dy;

        // magnifier: the upper book's slab and atoms follow topBookPosition (MagnifierNode links it to the background's translation)
        upperMag.position.set( bp.x, -bp.y, 0 );
        placeUpperSlab( bp.x, bp.y );
        let na = 0, nf = 0, nl = 0;
        for ( let i = 0; i < sites.length; i++ ) {
          const p = k.read( `a${i}` );
          if ( !p ) { continue; }
          const inside = windowDistance( p.x, p.y ) <= -1; // past that the lip hides the ball anyway (it covers 8 px inside the window)
          if ( !sites[ i ].top ) {
            if ( inside ) { tmp.makeTranslation( p.x, -p.y, depth[ i ] ); lowerBalls.setMatrixAt( nl++, tmp ); }
            continue;
          }
          const off = i >= 30 && k.read( `s${i}` ) === true;
          if ( !off ) {
            flyFrom.delete( i );
            if ( inside ) { tmp.makeTranslation( p.x - bp.x, -( p.y - bp.y ), depth[ i ] ); attached.setMatrixAt( na++, tmp ); }
            continue;
          }
          if ( !flyFrom.has( i ) ) { flyFrom.set( i, { x: p.x, y: p.y } ); }
          // still on its site (the model has not moved it yet): lattice depth; once it moves: straight into its direction's lane (no
          // in-between depth, which could cross a neighbour's layer)
          const f = flyFrom.get( i ), moved = Math.abs( p.x - f.x ) > 1 + ( k.read( 'amplitude' ) || 1 ); // beyond any jiggle (at most the amplitude)
          const z = moved ? ( p.x > f.x ? FLY_LANES.right : FLY_LANES.left ) : depth[ i ];
          if ( inside ) { tmp.makeTranslation( p.x, -p.y, z ); flying.setMatrixAt( nf++, tmp ); }
        }
        for ( const [ im, n ] of [ [ attached, na ], [ flying, nf ], [ lowerBalls, nl ] ] ) { im.count = n; im.instanceMatrix.needsUpdate = true; }
        flyingShown = nf;
      },
      dispose() {
        if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const m of [ upperSlab, upperSkirtMesh ] ) { if ( m.geometry ) { m.geometry.dispose(); } }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
