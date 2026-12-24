// circuit-construction-kit-dc-virtual-lab as a real lab bench. The sim has one screen, the DC kit's Lab screen (more parts, the
// advanced settings, no non-contact ammeters); this scene is a copy of the DC sibling's, adapted to it. Every circuit part is created at run time from a
// toolbox, so every kind is a kit pool over its own PhetioGroup (truth.json `pools`): one 3D component per model element, placed
// from the model's vertex positions (pool records), drawn in the content frame of PhET's own lifelike picture so that the plan
// outline is where a press grabs it. Wires are copper rods between the vertices, vertices are tinned terminal pads. Electrons /
// conventional-current arrows come from the model's charge list. Bulb glow is PhET's brightness formula (derive.mjs) from the
// element current and its vertex voltages. Parts whose look tells them apart (high-voltage battery, extreme resistor, bulb bases,
// coin, pencils, eraser, bill) and the electrons are painted with PhET's own pictures of them (picture.mjs). Read-only: the scene
// never writes the model. Values, meters, highlights, the vertex cut button and the toolbox stay PhET 2D. The schematic view is a
// 2D symbol drawing, so while it is chosen the screen shows 2D.
import { Group, Mesh, Vector3, InstancedMesh, SphereGeometry, ConeGeometry, MeshStandardMaterial, Sprite, SpriteMaterial, PointLight, Color, Matrix4, Quaternion, Object3D, CanvasTexture, SRGBColorSpace, PlaneGeometry, MeshBasicMaterial } from 'three';
import { createStudio, flipGroup, Z, canvasTexture, withAlpha, hex } from './studio.mjs';
import { createPainter, paintPart, drawChargeSprite, drawPanel } from './picture.mjs';
import { SIZE, buildBattery, buildResistor, setBands, buildFuse, buildSwitch, buildBulb, buildAmmeter, buildHousehold, buildPad, buildWire, wireGeometry } from './parts.mjs';
import { bulbBrightness } from './derive.mjs';

// pool id -> part kind. Anchors are object-local (content frame, y up) centres of the element node's own bounds as PhET lays it
// out (picture plus the hidden flame picture of flammable parts), measured in the pinned build with the part lying along +x.
const KIND = { wires: 'wire', batteries: 'battery', hvBatteries: 'hvBattery', resistors: 'resistor', hrResistors: 'hrResistor', household: 'household',
  fuses: 'fuse', switches: 'switch', ammeters: 'ammeter', bulbs: 'bulb', hrBulbs: 'bulb', realBulbs: 'bulb' };
// (the flame picture of a flammable part sits above it: 80 % of the part's length wide, FixedCircuitElementNode.updateRender)
const ANCHOR = { wire: [ 0, 0, 0 ], battery: [ 51, 28.23, 0 ], hvBattery: [ 51, 26.14, 0 ], resistor: [ 55, 31.04, 0 ], hrResistor: [ 55, 28.94, 0 ],
  fuse: [ 55, 0, 0 ], switch: [ 56, 12.7, 0 ], ammeter: [ 60.5, 0, 0 ], bulb: [ 0, 49.6, 0 ], household: [ 0, 0, 0 ] };
// household pictures (image size -> name), the picture's y range and the element-node bounds centre y (picture plus flame), content y down
const HOUSEHOLD = { '200x198': [ 'COIN', -42.1, 42.1, -9.18 ], '193x58': [ 'PAPER_CLIP', -11.3, 11.3, -21.03 ], '209x49': [ 'PENCIL', -15.2, 15.2, -38.6 ],
  '209x36': [ 'THIN_PENCIL', -11.2, 11.2, -40.62 ], '213x75': [ 'ERASER', -15.8, 15.8, -24.08 ], '212x133': [ 'HAND', -34, 53.8, -22.87 ], '215x106': [ 'DOLLAR_BILL', -34.5, 34.5, -32.52 ] };

/** A paint PhET put on a node or its first painted descendant, as a CSS colour (gradients: their middle stop). */
function paintOf( n, depth = 0 ) {
  if ( !n || depth > 6 ) { return null; }
  const f = n.fill;
  const css = c => ( typeof c === 'string' ? c : c && typeof c.toCSS === 'function' ? c.toCSS() : c && c.value !== undefined ? css( c.value ) : null );
  if ( f ) {
    if ( f.stops && f.stops.length ) { return css( f.stops[ Math.floor( f.stops.length / 2 ) ].color ); }
    const s = css( f );
    if ( s && s !== 'white' && !/^rgba?\(\s*255,\s*255,\s*255/.test( s ) ) { return s; }
  }
  for ( const c of n.children || [] ) { const p = paintOf( c, depth + 1 ); if ( p ) { return p; } }
  return null;
}
const strokeOf = n => { for ( let q = n, d = 0; q && d < 4; q = q.children && q.children[ 0 ], d++ ) { if ( q.stroke ) { const s = q.stroke; return typeof s === 'string' ? s : s.toCSS ? s.toCSS() : null; } } return null; };

/** Bounding box of a part's meshes in the part group's own frame (content frame, y up, z up from the pad top). */
function localBox( group ) {
  group.updateMatrixWorld( true );
  const inv = new Matrix4().copy( group.matrixWorld ).invert(), m = new Matrix4(), v = new Vector3();
  const box = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  group.traverse( o => {
    if ( !o.isMesh ) { return; }
    for ( let q = o; q && q !== group; q = q.parent ) { if ( !q.visible ) { return; } }
    if ( !o.geometry.boundingBox ) { o.geometry.computeBoundingBox(); }
    const b = o.geometry.boundingBox;
    m.multiplyMatrices( inv, o.matrixWorld );
    for ( const x of [ b.min.x, b.max.x ] ) for ( const y of [ b.min.y, b.max.y ] ) for ( const z of [ b.min.z, b.max.z ] ) {
      v.set( x, y, z ).applyMatrix4( m );
      box.minX = Math.min( box.minX, v.x ); box.maxX = Math.max( box.maxX, v.x ); box.minY = Math.min( box.minY, v.y ); box.maxY = Math.max( box.maxY, v.y ); box.minZ = Math.min( box.minZ, v.z ); box.maxZ = Math.max( box.maxZ, v.z );
    }
  } );
  return box;
}

/** Separating-axis test of two convex quads (4 corners each, any order around). */
function quadsOverlap( a, b ) {
  for ( const poly of [ a, b ] ) {
    for ( let i = 0; i < 4; i++ ) {
      const p = poly[ i ], q = poly[ ( i + 1 ) % 4 ], nx = q.y - p.y, ny = p.x - q.x;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for ( const c of a ) { const d = c.x * nx + c.y * ny; a0 = Math.min( a0, d ); a1 = Math.max( a1, d ); }
      for ( const c of b ) { const d = c.x * nx + c.y * ny; b0 = Math.min( b0, d ); b1 = Math.max( b1, d ); }
      if ( a1 <= b0 + 1e-6 || b1 <= a0 + 1e-6 ) { return false; }
    }
  }
  return true;
}

export default {
  create( kit ) {
    // While the schematic view is chosen the scene steps aside (see update). Entering the screen in it is refused: PhET reorders the
    // circuit layers for the schematic view (fixed parts and solder swap places), so the baked layer paths would name each other.
    if ( kit.read( 'viewType' ) === 'SCHEMATIC' ) { throw new Error( 'the screen opened in the schematic view (2D drawing)' ); }
    const st = createStudio( kit );
    const { mat, col } = st;
    const disposables = [];

    // ---- the circuit frame: follows the circuit layer (PhET's zoom and pan included), y up inside ----------------------------
    const boardRoot = new Group(); kit.follow( boardRoot, 'wireLayer' );
    const boardFlip = flipGroup(); boardRoot.add( boardFlip );
    st.board.position.z = Z.board; boardFlip.add( st.board );
    kit.register( 'board', boardRoot, { anchor: [ 0, 0, 0 ] } );

    // shader warm-up: one speck per material, so that the kit's precompile right after create() builds every program a part can
    // need (a part first dragged out must not stall the first frame it appears in; software GL compiles slowly)
    const warm = new Group(); warm.scale.setScalar( 0.001 ); warm.position.z = Z.board - 40; boardFlip.add( warm );
    const speck = new SphereGeometry( 1, 4, 3 ); disposables.push( speck );
    const painter = createPainter();
    const warmMats = [ ...Object.values( mat ).filter( m => m.visible !== false ), new MeshStandardMaterial( { roughness: 0.4 } ), ...[ mat.paintLacquer, mat.paintMetal, mat.paintMatte ].map( m => painter.warm( m ) ) ];
    disposables.push( warmMats[ Object.values( mat ).filter( m => m.visible !== false ).length ] );
    for ( const m of warmMats ) { const o = new Mesh( speck, m ); o.userData.noPick = true; o.castShadow = false; warm.add( o ); }

    // ---- model state of this frame (filled at the top of every update and by the pool callbacks) -----------------------------
    let vertices = new Map(); // vertex index -> { x, y, v, attachable }
    const readVertices = () => {
      const list = kit.read( 'vertices' ) || [];
      const m = new Map();
      for ( const r of list ) { if ( r && r.positionProperty && typeof r.index === 'number' ) { m.set( r.index, { x: r.positionProperty.x, y: r.positionProperty.y, v: r.voltageProperty || 0, attachable: r.attachableProperty !== false } ); } }
      vertices = m;
    };
    readVertices();
    const ends = rec => {
      const a = rec && rec.startVertexProperty && vertices.get( rec.startVertexProperty.index ), b = rec && rec.endVertexProperty && vertices.get( rec.endVertexProperty.index );
      return a && b ? [ a, b ] : null;
    };
    const parts = new Map(); // pool instance id -> part record (stacking, charges, glow)

    // ---- pools: one per PhET group ------------------------------------------------------------------------------------------
    const wireGeo = wireGeometry( st );
    const ownLocal = list => ( { ...st, own: o => { list.push( o ); return o; } } );
    const brightnessOf = rec => { const e = ends( rec ); return e ? bulbBrightness( rec.currentProperty || 0, e[ 0 ].v - e[ 1 ].v ) : 0; };
    const haloTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const c0 = col.light.clone().lerp( col.surface, 0.8 ), c1 = col.light;
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c0, 0.95 ) ); gr.addColorStop( 0.18, withAlpha( c1, 0.55 ) ); gr.addColorStop( 0.5, withAlpha( c1, 0.16 ) ); gr.addColorStop( 1, withAlpha( c1, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const flameTexture = canvasTexture( 128, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h * 0.72, 4, w / 2, h * 0.62, h * 0.5 );
      gr.addColorStop( 0, withAlpha( col.light.clone().lerp( col.surface, 0.6 ), 1 ) ); gr.addColorStop( 0.3, withAlpha( col.energy, 0.9 ) ); gr.addColorStop( 0.7, withAlpha( col.positive, 0.5 ) ); gr.addColorStop( 1, withAlpha( col.positive, 0 ) );
      g.fillStyle = gr; g.beginPath(); g.ellipse( w / 2, h * 0.62, w * 0.46, h * 0.38, 0, 0, Math.PI * 2 ); g.fill();
    } );
    disposables.push( haloTexture, flameTexture );
    const flameMat = new SpriteMaterial( { map: flameTexture, transparent: true, depthWrite: false, toneMapped: false } ); disposables.push( flameMat );

    const makePart = ( kind, rec, info, local ) => {
      const L = rec.distanceBetweenVertices || 0;
      if ( kind === 'wire' ) { return buildWire( local, wireGeo ); }
      if ( kind === 'battery' || kind === 'hvBattery' ) { return buildBattery( local, kind === 'hvBattery' ); }
      if ( kind === 'resistor' || kind === 'hrResistor' ) { return buildResistor( local, kind === 'hrResistor' ); }
      if ( kind === 'fuse' ) { return buildFuse( local ); }
      if ( kind === 'switch' ) { return buildSwitch( local ); }
      if ( kind === 'ammeter' ) { return buildAmmeter( local ); }
      if ( kind === 'bulb' ) { return buildBulb( local ); }
      // household: which picture PhET shows decides the object
      const img = info.node && info.node.children[ 0 ] && info.node.children[ 0 ].children[ 0 ];
      const h = HOUSEHOLD[ img ? `${img.imageWidth}x${img.imageHeight}` : '' ] || HOUSEHOLD[ '213x75' ];
      const p = buildHousehold( local, h[ 0 ], { minX: 0, maxX: L, minY: h[ 1 ], maxY: h[ 2 ] } );
      p.centre = [ L / 2, -h[ 3 ] ]; // element-node bounds centre, content y up
      return p;
    };
    // plan footprint used for stacking (content frame, y up): the part's real extent between its two end pads (the ends sit on the pads)
    const footprint = ( kind, part, L ) => {
      const r = SIZE.padR, b = part.box;
      if ( kind === 'wire' ) { return [ -L / 2 + r, L / 2 - r, -SIZE.wireR, SIZE.wireR ]; }
      if ( kind === 'bulb' ) { return [ b.minX, b.maxX, SIZE.bulb.baseLow + 8, b.maxY ]; }
      return [ Math.max( b.minX, r ), Math.min( b.maxX, L - r ), b.minY, b.maxY ];
    };

    for ( const [ poolId, kind ] of Object.entries( KIND ) ) {
      if ( !( kit.entry.pools || [] ).some( p => p.id === poolId ) ) { continue; }
      kit.pool( poolId, {
        draggable: true,
        anchor: ANCHOR[ kind ],
        follow: true,
        // household objects: PhET grabs their pictures on the whole rectangle; the kit makes the press area the object's own outline
        pickArea: kind === 'household',
        create( rec, info ) {
          const local = [];
          const part = makePart( kind, rec, info, ownLocal( local ) );
          const obj = new Group(); obj.scale.y = -1; obj.name = poolId;
          const inner = new Group(); inner.add( part.group ); obj.add( inner );
          if ( part.centre ) { inner.position.set( -part.centre[ 0 ], -part.centre[ 1 ], 0 ); } // household: object origin at the node-bounds centre
          let halo = null, flame = null;
          if ( kind === 'bulb' ) {
            halo = new Sprite( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) );
            halo.position.copy( part.glowAt ); halo.renderOrder = 20; halo.visible = false; part.group.add( halo ); local.push( halo.material );
          }
          if ( kind !== 'wire' ) { flame = new Sprite( flameMat ); flame.visible = false; flame.renderOrder = 21; part.group.add( flame ); }
          if ( kind !== 'wire' ) { part.box = localBox( part.group ); part.height = part.box.maxZ; }
          parts.set( info.id, { kind, poolId, obj, inner, part, halo, flame, local, rec, info, base: 0, height: part.height, fp: null, brightness: 0, quad: null, id: rec.id } );
          return obj;
        },
        update( obj, rec, info ) {
          const p = parts.get( info.id );
          if ( !p ) { return; }
          p.rec = rec; p.info = info; p.id = rec.id;
          const e = ends( rec );
          if ( !e ) { obj.visible = false; return; }
          obj.visible = true;
          const [ a, b ] = e;
          const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot( dx, dy ) || 1, ang = Math.atan2( dy, dx );
          if ( kind === 'wire' ) { obj.position.set( ( a.x + b.x ) / 2, ( a.y + b.y ) / 2, 0 ); obj.rotation.z = ang; p.part.setLength( L ); }
          else if ( p.part.centre ) { // household: origin at the node-bounds centre (content), placed from the start vertex
            const [ cx, cyUp ] = p.part.centre, c = Math.cos( ang ), s = Math.sin( ang );
            obj.position.set( a.x + c * cx - s * -cyUp, a.y + s * cx + c * -cyUp, 0 ); obj.rotation.z = ang;
          }
          else { obj.position.set( a.x, a.y, 0 ); obj.rotation.z = kind === 'bulb' ? ang + Math.PI / 4 : ang; }
          p.fp = footprint( kind, p.part, L );
          // PhET's own pictures carry the part's state: band colours, switch blade, fuse wire, flame
          const node = info.node;
          const content = node && node.children[ 0 ];
          if ( kind === 'resistor' && content ) {
            const img = content.children[ 0 ], bandNode = img && img.children[ 0 ];
            if ( bandNode ) {
              const s = img.matrix.m00(), list = [];
              for ( const r of bandNode.children ) {
                const f = r.fill;
                if ( !f || !r.visible ) { continue; }
                const lb = r.localBounds, t = r.matrix;
                const x0 = ( t.m02() + lb.minX ) * s, x1 = ( t.m02() + lb.maxX ) * s;
                list.push( { x: ( x0 + x1 ) / 2, w: x1 - x0, color: paintOf( r ) || col.text.getStyle() } );
              }
              const before = p.part.bandKey;
              setBands( st, p.part, list );
              if ( p.part.bandKey !== before ) { p.part.box = localBox( p.part.group ); p.height = p.part.box.maxZ; p.fp = footprint( kind, p.part, L ); }
            }
          }
          if ( kind === 'switch' && content ) {
            const life = content.children[ 0 ], img = life && life.children[ 0 ], blade = img && img.children[ 2 ];
            const angle = blade ? -blade.rotation : 0; // PhET turns the blade by -45 degrees (y down) when open
            if ( p.part.angle !== angle ) { p.part.angle = angle; p.part.setOpenAngle( angle ); p.part.box = localBox( p.part.group ); p.height = p.part.box.maxZ; p.fp = footprint( kind, p.part, L ); }
          }
          if ( kind === 'fuse' && content ) {
            const pic = content.children[ 0 ], glass = pic && pic.children[ 1 ];
            const fill = glass ? paintOf( glass ) : null;
            p.part.setTripped( !!fill && new Color( fill ).getHSL( { h: 0, s: 0, l: 0 } ).l < 0.25 );
          }
          if ( p.flame ) {
            const fire = node && node.fireNode;
            p.flame.visible = !!( fire && fire.visible );
            if ( p.flame.visible ) { const W = Math.max( 30, Math.min( 110, L ) ); p.flame.scale.set( W, W * 1.6, 1 ); p.flame.position.set( L / 2, 0, p.height + W * 0.55 ); }
          }
          if ( kind === 'bulb' ) { p.brightness = brightnessOf( rec ); }
          // PhET's own picture of this element as the paint of the parts that carry its identity (the bulb's picture can swap)
          // (a bulb's base is PhET's socket picture, drawn in the socket layer by the element's LightBulbSocketNode, same content frame)
          if ( content && p.part.paint && p.part.paint.length && ( !p.painted || kind === 'bulb' ) ) {
            const sock = kind === 'bulb' && kit.node( 'socketLayer' ).children.find( c => c.circuitElement && c.circuitElement === node.circuitElement );
            if ( kind !== 'bulb' || sock ) { p.painted = paintPart( painter, p.part, kind === 'bulb' ? sock.children[ 0 ] : content ); }
          }
        },
        dispose( obj, info ) {
          const p = parts.get( info.id );
          if ( p ) {
            p.obj.traverse( o => { if ( o.isMesh && o.parent === p.part.bands ) { o.geometry.dispose(); o.material.dispose(); } } );
            for ( const d of p.local ) { if ( d && d.dispose ) { d.dispose(); } }
            parts.delete( info.id );
          }
        },
        value: kind === 'bulb' ? rec => brightnessOf( rec ) : undefined
      } );
    }

    // vertices: tinned pads under the part ends, ring in PhET's vertex colour (red free end, dark joint)
    const pads = new Map();
    // solder colour: PhET's own solder disc (read once a joint exists)
    const solderMat = new MeshStandardMaterial( { color: col.metal, roughness: 0.35, metalness: 0.8 } ); disposables.push( solderMat );
    let solderCss = null;
    kit.pool( 'vertices', {
      draggable: true, anchor: [ 0, 0, 0 ], follow: true,
      create( rec, info ) {
        const local = [];
        const p = buildPad( ownLocal( local ), solderMat );
        const d0 = p.dispose; p.dispose = () => { d0(); for ( const d of local ) { if ( d && d.dispose ) { d.dispose(); } } };
        const obj = new Group(); obj.scale.y = -1; obj.add( p.group ); obj.name = 'vertex';
        pads.set( info.id, p );
        return obj;
      },
      update( obj, rec, info ) {
        const v = rec.positionProperty; // the followed VertexNode already sits at the vertex position
        obj.position.set( 0, 0, Z.base );
        const node = info.node;
        obj.visible = !!v && rec.attachableProperty !== false && !!node && node.visible;
        const p = pads.get( info.id ), s = node && strokeOf( node );
        if ( p && s && p.ring.userData.css !== s ) { p.ring.userData.css = s; p.ring.material.color.set( s ); }
        // PhET's SolderNode for this vertex is shown where two or more parts meet
        const solderNode = v && kit.node( 'solderLayer' ).children.find( c => Math.abs( c.translation.x - v.x ) < 0.5 && Math.abs( c.translation.y - v.y ) < 0.5 );
        if ( p ) { p.setSoldered( !!solderNode && solderNode.visible ); }
        if ( solderNode && !solderCss ) { solderCss = paintOf( solderNode ); if ( solderCss ) { solderMat.color.set( solderCss ); } }
      },
      dispose( obj, info ) { const p = pads.get( info.id ); if ( p ) { p.dispose(); pads.delete( info.id ); } }
    } );

    // ---- charges: electrons (or conventional-current arrows) at the model's own charge positions ----------------------------
    const chargeRoot = new Group(); kit.follow( chargeRoot, 'chargeLayer' );
    const MAXQ = 1200;
    const eGeo = new SphereGeometry( 7.8, 24, 16 ), aGeo = new ConeGeometry( 6.5, 16, 14 ); aGeo.rotateZ( -Math.PI / 2 );
    // the electron is PhET's own sprite (shaded disc, white minus bar, outline ring) drawn from its ChargeNode and projected onto
    // the ball from above (the charge frame has y down); until the first charge exists it is the token's negative colour
    {
      const pos = eGeo.attributes.position, uv = eGeo.attributes.uv;
      for ( let i = 0; i < pos.count; i++ ) { uv.setXY( i, 0.5 + pos.getX( i ) / 15.6, 0.5 - pos.getY( i ) / 15.6 ); }
      uv.needsUpdate = true;
    }
    const spriteCanvas = document.createElement( 'canvas' ); spriteCanvas.width = spriteCanvas.height = 128;
    { const g = spriteCanvas.getContext( '2d' ); g.fillStyle = hex( col.negative ); g.fillRect( 0, 0, 128, 128 ); }
    const eTex = new CanvasTexture( spriteCanvas ); eTex.colorSpace = SRGBColorSpace; eTex.anisotropy = 4;
    const eMat = new MeshStandardMaterial( { map: eTex, emissiveMap: eTex, emissive: new Color( 1, 1, 1 ), emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.1, depthTest: false } );
    disposables.push( eTex );
    let spritePainted = false;
    const aMat = new MeshStandardMaterial( { color: col.positive, roughness: 0.35, metalness: 0.1, emissive: col.positive, emissiveIntensity: 0.25, depthTest: false } );
    const electrons = new InstancedMesh( eGeo, eMat, MAXQ ), arrows = new InstancedMesh( aGeo, aMat, MAXQ );
    for ( const m of [ electrons, arrows ] ) { m.frustumCulled = false; m.renderOrder = 30; m.count = 0; m.userData.noPick = true; chargeRoot.add( m ); }
    disposables.push( eGeo, aGeo, eMat, aMat, electrons, arrows );
    let chargePoints = [];
    let paintKey = '';
    painter.dispose && disposables.push( painter );
    kit.register( 'electrons', chargeRoot, { anchor: [ 0, 0, 0 ], points: () => chargePoints } );

    // ---- bulb light: three shared point lights go to the brightest bulbs -----------------------------------------------------
    // (they hang under the charge frame, a registered object, and are placed in its local coordinates)
    // ---- the series ammeter's readout in 「돌려 보기」: PhET's 2D panel would float away from the turned 3D case, so it is hidden
    // there (orbitHide ammeterFront) and drawn instead ON the case top, from PhET's own panel (its texts, colours and fonts)
    const readoutRoot = new Group(); kit.follow( readoutRoot, 'ammeterFront' );
    const readoutGeo = new PlaneGeometry( 1, 1 );
    { const uv = readoutGeo.attributes.uv; for ( let i = 0; i < uv.count; i++ ) { uv.setY( i, 1 - uv.getY( i ) ); } } // the followed frame has y down
    disposables.push( readoutGeo );
    const readouts = new Map(); // PhET panel node -> { mesh, canvas, tex, key }
    const dropReadout = ( panel, r ) => { readoutRoot.remove( r.mesh ); r.tex.dispose(); r.mesh.material.dispose(); readouts.delete( panel ); };
    const rm = new Matrix4(), rl = new Matrix4();
    const syncReadouts = ( k, list ) => {
      const layer = k.node( 'ammeterFront' );
      const panels = k.mode === 'orbit' && layer ? layer.children.filter( c => c.visible ) : [];
      for ( const [ panel, r ] of readouts ) { if ( !panels.includes( panel ) ) { dropReadout( panel, r ); } }
      for ( const panel of panels ) {
        let r = readouts.get( panel );
        if ( !r ) {
          const canvas = document.createElement( 'canvas' ), tex = new CanvasTexture( canvas ); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
          const mesh = new Mesh( readoutGeo, new MeshBasicMaterial( { map: tex, toneMapped: false, depthTest: false } ) );
          // over the charges, as PhET layers its ammeter fronts above the charge layer
          mesh.matrixAutoUpdate = false; mesh.userData.noPick = true; mesh.renderOrder = 31; readoutRoot.add( mesh );
          r = { mesh, canvas, tex, key: null }; readouts.set( panel, r );
        }
        const lb = panel.localBounds;
        const drawn = drawPanel( panel, r.canvas, 4 );
        if ( drawn === null ) { r.mesh.visible = false; continue; }
        const key = `${drawn}|${lb.minX.toFixed( 1 )},${lb.minY.toFixed( 1 )},${lb.width.toFixed( 1 )},${lb.height.toFixed( 1 )}`;
        if ( key !== r.key ) { r.key = key; r.tex.dispose(); r.tex.needsUpdate = true; }
        // on top of the ammeter case it belongs to (the series ammeter whose plan outline holds the panel centre)
        const m = panel.matrix, cx = ( lb.minX + lb.maxX ) / 2, cy = ( lb.minY + lb.maxY ) / 2;
        const px = m.m00() * cx + m.m01() * cy + m.m02(), py = m.m10() * cx + m.m11() * cy + m.m12();
        const dot = [ { x: px - 0.5, y: py - 0.5 }, { x: px + 0.5, y: py - 0.5 }, { x: px + 0.5, y: py + 0.5 }, { x: px - 0.5, y: py + 0.5 } ];
        const host = list.find( p => p.kind === 'ammeter' && p.quad && quadsOverlap( p.quad, dot ) );
        const z = Z.base + ( host ? host.base + host.height : 26 ) + 0.4;
        rm.set( m.m00(), m.m01(), 0, m.m02(), m.m10(), m.m11(), 0, m.m12(), 0, 0, 1, z, 0, 0, 0, 1 );
        rl.makeScale( lb.width, lb.height, 1 ).setPosition( cx, cy, 0 );
        r.mesh.matrix.multiplyMatrices( rm, rl ); r.mesh.visible = true;
      }
    };

    const bulbLights = [ 0, 1, 2 ].map( () => { const l = new PointLight( col.light, 0, 900, 1.5 ); chargeRoot.add( l ); return l; } );

    const m4 = new Matrix4(), q4 = new Quaternion(), zAxis = new Vector3( 0, 0, 1 ), one = new Vector3( 1, 1, 1 ), pos = new Vector3(), tmp = new Object3D();
    const corner = ( p, x, yUp ) => { const o = p.obj, c = Math.cos( o.rotation.z ), s = Math.sin( o.rotation.z ), ix = x + p.inner.position.x, iy = -( yUp + p.inner.position.y ); return { x: o.position.x + c * ix - s * iy, y: o.position.y + s * ix + c * iy }; };

    return {
      update( k ) {
        readVertices();

        // stacking: PhET's paint order (wires below fixed parts, each layer in its child order); a part that overlaps an earlier one
        // between their end pads rests on top of it, so no two parts ever pass through each other
        const list = [ ...parts.values() ].filter( p => p.obj.visible && p.fp );
        for ( const p of list ) { const [ x0, x1, y0, y1 ] = p.fp; p.quad = [ corner( p, x0, y0 ), corner( p, x1, y0 ), corner( p, x1, y1 ), corner( p, x0, y1 ) ]; }
        list.sort( ( a, b ) => ( ( a.kind === 'wire' ? 0 : 1 ) - ( b.kind === 'wire' ? 0 : 1 ) ) || ( a.info.order - b.info.order ) );
        for ( let i = 0; i < list.length; i++ ) {
          let base = 0;
          for ( let j = 0; j < i; j++ ) { if ( list[ j ].base + list[ j ].height > base && quadsOverlap( list[ i ].quad, list[ j ].quad ) ) { base = list[ j ].base + list[ j ].height; } }
          list[ i ].base = base;
          list[ i ].obj.position.z = Z.base + base;
        }

        // charges
        const layer = k.node( 'chargeLayer' );
        const shown = !!layer && layer.visible;
        const q = shown ? ( k.read( 'charges' ) || [] ) : [];
        const conventional = k.read( 'currentType' ) === 'CONVENTIONAL';
        // colours: PhET's own charge picture (electron sphere / arrow), read once it exists
        const first = layer && layer.children[ 0 ];
        if ( first && conventional ) {
          const css = paintOf( first );
          if ( css && css !== paintKey ) { paintKey = css; aMat.color.set( css ); aMat.emissive.set( css ); }
        }
        if ( first && !conventional && !spritePainted && drawChargeSprite( first, spriteCanvas ) ) { spritePainted = true; eTex.needsUpdate = true; }
        const zOf = new Map();
        for ( const p of list ) { zOf.set( p.id, Z.base + p.base + p.height / 2 ); }
        let n = 0;
        chargePoints = [];
        const mesh = conventional ? arrows : electrons;
        for ( const c of q ) {
          if ( !c || c.visibleProperty === false || !c.matrix || !c.matrix.entries ) { continue; }
          const e = c.matrix.entries, x = e[ 6 ], y = e[ 7 ];
          const z = ( c.circuitElement && zOf.get( c.circuitElement.id ) ) ?? Z.base + 10;
          chargePoints.push( { x, y, z: 0 } );
          if ( n >= MAXQ ) { continue; }
          q4.setFromAxisAngle( zAxis, conventional ? Math.atan2( e[ 1 ], e[ 0 ] ) : 0 ); // PhET turns arrows along the wire, never the electron sprite
          m4.compose( pos.set( x, y, z ), q4, one );
          mesh.setMatrixAt( n++, m4 );
        }
        mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
        ( conventional ? electrons : arrows ).count = 0;

        // bulbs: halo, filament and the shared lights follow PhET's brightness
        const bulbs = list.filter( p => p.kind === 'bulb' ).sort( ( a, b ) => b.brightness - a.brightness );
        let li = 0;
        for ( const p of bulbs ) {
          const b = p.brightness;
          p.halo.visible = b > 0;
          p.halo.scale.setScalar( SIZE.bulb.globeR * ( 2.2 + 5 * b ) );
          p.halo.material.opacity = Math.min( 1, 0.25 + 1.1 * b );
          p.part.tungsten.emissiveIntensity = 0.1 + 3.4 * b; p.part.tungsten.color.copy( col.rubber ).lerp( col.light, b * 0.6 );
          if ( li < bulbLights.length && b > 0 ) { p.part.group.updateMatrixWorld( true ); tmp.position.copy( p.part.glowAt ); p.part.group.localToWorld( tmp.position ); chargeRoot.updateMatrixWorld( true ); bulbLights[ li ].position.copy( chargeRoot.worldToLocal( tmp.position ) ); bulbLights[ li ].intensity = 2600 * b; li++; }
        }
        for ( ; li < bulbLights.length; li++ ) { bulbLights[ li ].intensity = 0; }

        syncReadouts( k, list );
      },
      dispose() {
        for ( const [ panel, r ] of [ ...readouts ] ) { dropReadout( panel, r ); }
        for ( const l of bulbLights ) { l.parent && l.parent.remove( l ); l.dispose && l.dispose(); }
        for ( const p of parts.values() ) { for ( const d of p.local ) { if ( d && d.dispose ) { d.dispose(); } } }
        for ( const p of pads.values() ) { p.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
        st.dispose();
      }
    };
  }
};
