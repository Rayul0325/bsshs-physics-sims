// circuit-construction-kit-ac-virtual-lab as a real lab bench. The sim has one screen, the AC kit's Lab screen (no non-contact
// ammeters); this scene is a copy of the AC sibling's, adapted to it (paths re-measured on this build). Every circuit part is created at run
// time from a toolbox, so every kind is a kit pool over its own PhetioGroup (truth.json `pools`): one 3D component per model element,
// placed from the model's vertex positions (pool records), drawn in the content frame of PhET's own lifelike picture so that the plan
// outline is where a press grabs it. Wires are copper rods between the vertices, vertices are tinned terminal pads. Electrons /
// conventional-current arrows come from the model's charge list. Bulb glow is PhET's brightness formula (derive.mjs) from the element
// current and its vertex voltages; capacitor plate charges are PhET's plate-charge count (derive.mjs) from the capacitance and the
// voltage across it, and the plate gap and inductor turns are read from PhET's own pictures. Read-only: the scene never writes the
// model. Values, meters, charts, highlights, the vertex cut button and the toolbox stay PhET 2D. The schematic view is a 2D symbol
// drawing, so while it is chosen the screen shows 2D.
import { Group, Mesh, Vector3, InstancedMesh, SphereGeometry, ConeGeometry, BoxGeometry, MeshStandardMaterial, Sprite, SpriteMaterial, PointLight, Color, Matrix4, Quaternion, Object3D, CanvasTexture, SRGBColorSpace, PlaneGeometry, MeshBasicMaterial } from 'three';
import { createStudio, flipGroup, Z, canvasTexture, withAlpha, hex } from './studio.mjs';
import { SIZE, buildBattery, buildResistor, setBands, buildFuse, buildSwitch, buildBulb, buildAmmeter, buildHousehold, buildPad, buildWire, wireGeometry, buildACSource, buildCapacitor, buildInductor } from './parts.mjs';
import { bulbBrightness, plateChargeCount } from './derive.mjs';
// Parts whose look tells them apart (high-voltage battery, high-resistance resistor, bulb bases, coin, pencils, eraser, bill) and the
// electrons are painted with PhET's own pictures of them (picture.mjs).
import { createPainter, paintPart, drawChargeSprite, drawPanel } from './picture.mjs';

// pool id -> part kind (the resistor group holds resistors, household objects and the dog: decided per element from its type)
const KIND = { wires: 'wire', batteries: 'battery', hvBatteries: 'hvBattery', acSources: 'acSource', resistors: 'resistorGroup', fuses: 'fuse',
  ammeters: 'ammeter', hrBulbs: 'bulb', capacitors: 'capacitor', inductors: 'inductor', switches: 'switch', bulbs: 'bulb', realBulbs: 'bulb' };
// Anchors are object-local (content frame, y up) centres of the element node's own bounds as PhET lays it out (picture plus the
// hidden flame picture of flammable parts: 80 % of the part's length wide, 0.711 x length high above it, FixedCircuitElementNode),
// measured in the pinned build with the part lying along +x (qa/ac2.mjs, qa/ac4.mjs).
const ANCHOR = { wire: [ 0, 0, 0 ], battery: [ 51, 28.23, 0 ], hvBattery: [ 51, 26.14, 0 ], acSource: [ 34, 10.18, 0 ], fuse: [ 55, 0, 0 ], switch: [ 0, 0, 0 ],
  ammeter: [ 60.5, 0, 0 ], bulb: [ 0, 49.6, 0 ], capacitor: [ 55, 0, 0 ], inductor: [ 57.5, 0, 0 ], resistorGroup: [ 0, 0, 0 ] };
// resistor-group types: picture y range (content y down) and the element-node bounds centre (x, y down; picture plus flame)
const RTYPE = {
  RESISTOR: [ null, -16.1, 16.1, 55, -31.04 ], HIGH_RESISTANCE_RESISTOR: [ null, -20.4, 20.4, 55, -28.94 ],
  COIN: [ 'COIN', -42.1, 42.1, 42.5, -9.18 ], PAPER_CLIP: [ 'PAPER_CLIP', -11.3, 11.3, 37.5, -21.03 ], PENCIL: [ 'PENCIL', -15.2, 15.2, 65, -38.6 ],
  ERASER: [ 'ERASER', -15.8, 15.8, 45, -24.08 ], HAND: [ 'HAND', -34, 53.8, 70, -22.87 ], DOLLAR_BILL: [ 'DOLLAR_BILL', -34.5, 34.5, 70, -32.52 ],
  // the dog's element node also holds its bark bubble, which PhET only moves while barking: its centre is the picture plus flame
  DOG: [ 'DOG', -85.4, 21.3, 85, -49.8 ]
};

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
/** First scenery Image at or below a node. */
const imageIn = ( n, d = 0 ) => { if ( !n || d > 4 ) { return null; } if ( n._image ) { return n; } for ( const c of n.children || [] ) { const i = imageIn( c, d + 1 ); if ( i ) { return i; } } return null; };
// The average colour of the opaque, non-white pixels of a PhET picture (the sprites of electrons, vertices and solder are images in
// this build, so their colour is read from the picture itself). Cached per picture; null until the picture has loaded.
const imageColours = new Map();
function imageColour( imgNode ) {
  const im = imgNode && ( imgNode.image || imgNode._image );
  if ( !im ) { return null; }
  if ( imageColours.has( im ) ) { return imageColours.get( im ); }
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
  if ( !w || !h || ( im.complete === false ) ) { return null; }
  try {
    const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
    const g = c.getContext( '2d', { willReadFrequently: true } ); g.drawImage( im, 0, 0 );
    const d = g.getImageData( 0, 0, w, h ).data;
    // the body colour: the darker half (by luminance) of the opaque pixels, leaving out the shading highlights and white signs
    const px = [];
    for ( let i = 0; i < d.length; i += 4 ) { if ( d[ i + 3 ] >= 200 ) { px.push( [ d[ i ], d[ i + 1 ], d[ i + 2 ], 0.3 * d[ i ] + 0.59 * d[ i + 1 ] + 0.11 * d[ i + 2 ] ] ); } }
    px.sort( ( u, v ) => u[ 3 ] - v[ 3 ] );
    const half = px.slice( 0, Math.max( 1, Math.ceil( px.length / 2 ) ) );
    let r = 0, gg = 0, b = 0;
    for ( const q of half ) { r += q[ 0 ]; gg += q[ 1 ]; b += q[ 2 ]; }
    const n = px.length ? half.length : 0;
    const out = n ? new Color( r / n / 255, gg / n / 255, b / n / 255 ).convertSRGBToLinear() : null;
    imageColours.set( im, out );
    return out;
  }
  catch ( e ) { imageColours.set( im, null ); return null; }
}

/** Bounding box of a part's meshes in the part group's own frame (content frame, y up, z up from the pad top). */
function localBox( group ) {
  group.updateMatrixWorld( true );
  const inv = new Matrix4().copy( group.matrixWorld ).invert(), m = new Matrix4(), v = new Vector3();
  const box = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  group.traverse( o => {
    if ( !o.isMesh || o.isInstancedMesh ) { return; }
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
    if ( kit.read( 'viewType' ) === 'schematic' ) { throw new Error( 'the screen opened in the schematic view (2D drawing)' ); }
    const st = createStudio( kit );
    const { mat, col } = st;
    const disposables = [];

    // ---- the circuit frame: follows the circuit layer (PhET's zoom and pan included), y up inside ----------------------------
    const boardRoot = new Group(); kit.follow( boardRoot, 'wireLayer' );
    const boardFlip = flipGroup(); boardRoot.add( boardFlip );
    st.board.position.z = Z.board; boardFlip.add( st.board );
    kit.register( 'board', boardRoot, { anchor: [ 0, 0, 0 ] } );

    // shared materials of the AC parts
    const acFaceTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      // PhET's own AC source symbol: a white disc, a black rim, one period of a sine, + above and - below (ACVoltageNode)
      g.fillStyle = hex( col.surface ); g.fillRect( 0, 0, w, h );
      g.strokeStyle = hex( col.text ); g.lineCap = 'round'; g.lineJoin = 'round';
      g.lineWidth = 9; g.beginPath(); g.arc( w / 2, h / 2, w / 2 - 12, 0, Math.PI * 2 ); g.stroke();
      g.lineWidth = 13; g.beginPath();
      for ( let i = 0; i <= 64; i++ ) { const t = i / 64, x = w * 0.2 + t * w * 0.6, y = h / 2 - Math.sin( t * Math.PI * 2 ) * h * 0.12; if ( i ) { g.lineTo( x, y ); } else { g.moveTo( x, y ); } }
      g.stroke();
      g.fillStyle = hex( col.text );
      g.fillRect( w / 2 - 18, h * 0.22 - 4.5, 36, 9 ); g.fillRect( w / 2 - 4.5, h * 0.22 - 18, 9, 36 ); // +
      g.fillRect( w / 2 - 18, h * 0.78 - 4.5, 36, 9 );                                                 // -
    } );
    acFaceTexture.center.set( 0.5, 0.5 ); acFaceTexture.rotation = Math.PI / 2; // the dial's + toward the picture's top, the sine along the axis
    const acFaceMat = new MeshStandardMaterial( { map: acFaceTexture, roughness: 0.35, metalness: 0 } );
    const markGeo = { bar: new BoxGeometry( 0.8, 6, 1.6 ), up: new BoxGeometry( 0.8, 1.6, 6 ) };
    const posMat = new MeshStandardMaterial( { color: col.positive, roughness: 0.4, emissive: col.positive, emissiveIntensity: 0.25 } );
    const negMat = new MeshStandardMaterial( { color: col.negative, roughness: 0.4, emissive: col.negative, emissiveIntensity: 0.25 } );
    disposables.push( acFaceTexture, acFaceMat, markGeo.bar, markGeo.up, posMat, negMat );

    // shader warm-up: one speck per material, so that the kit's precompile right after create() builds every program a part can
    // need (a part first dragged out must not stall the first frame it appears in; software GL compiles slowly)
    const warm = new Group(); warm.scale.setScalar( 0.001 ); warm.position.z = Z.board - 40; boardFlip.add( warm );
    const speck = new SphereGeometry( 1, 4, 3 ); disposables.push( speck );
    const painter = createPainter(); disposables.push( painter );
    const plainWarm = new MeshStandardMaterial( { roughness: 0.4 } ); disposables.push( plainWarm );
    const warmMats = [ ...Object.values( mat ).filter( m => m.visible !== false ), acFaceMat, posMat, negMat, plainWarm, ...[ mat.paintLacquer, mat.paintMetal, mat.paintMatte ].map( m => painter.warm( m ) ) ];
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
    const chargesOf = rec => plateChargeCount( rec.capacitanceProperty || 0, rec.voltageDifferenceProperty || 0 );
    const haloTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const c0 = col.light.clone().lerp( col.surface, 0.8 ), c1 = col.light;
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( c0, 0.95 ) ); gr.addColorStop( 0.18, withAlpha( c1, 0.55 ) ); gr.addColorStop( 0.5, withAlpha( c1, 0.16 ) ); gr.addColorStop( 1, withAlpha( c1, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    disposables.push( haloTexture );
    // overload fire: PhET's own fire picture (the element node's fireNode Image), copied once it is first shown, with PhET's image
    // opacity; each part's sprite stands with its bottom edge where PhET's picture has it (on the part), so it cannot drift off the part
    const flameMat = new SpriteMaterial( { transparent: true, depthWrite: false, toneMapped: false } ); disposables.push( flameMat );
    let fireKey = null;
    const fireMap = fire => {
      const im = fire._image, w = im && ( im.naturalWidth || im.width ), h = im && ( im.naturalHeight || im.height );
      if ( !w || !h || im.complete === false ) { return false; }
      const key = `${im.src ? im.src.length : 0}:${w}x${h}`;
      if ( key !== fireKey ) {
        fireKey = key;
        if ( flameMat.map ) { flameMat.map.dispose(); }
        flameMat.map = canvasTexture( w, h, g => g.drawImage( im, 0, 0, w, h ) ); flameMat.needsUpdate = true;
      }
      flameMat.opacity = typeof fire.imageOpacity === 'number' ? fire.imageOpacity : 1;
      return true;
    };
    const fireInv = new Matrix4(), fireAt = new Vector3();

    const typeOf = rec => ( rec && rec.resistorType && RTYPE[ rec.resistorType.name ] ? rec.resistorType.name : 'RESISTOR' );
    const makePart = ( kind, rec, info, local ) => {
      const L = rec.distanceBetweenVertices || 0;
      if ( kind === 'wire' ) { return buildWire( local, wireGeo ); }
      if ( kind === 'battery' || kind === 'hvBattery' ) { return buildBattery( local, kind === 'hvBattery' ); }
      if ( kind === 'acSource' ) { return buildACSource( local, acFaceMat ); }
      if ( kind === 'fuse' ) { return buildFuse( local ); }
      if ( kind === 'switch' ) { const p = buildSwitch( local ); p.centre = [ 56, 0 ]; return p; } // origin at the node-bounds centre (open/closed differ)
      if ( kind === 'ammeter' ) { return buildAmmeter( local ); }
      if ( kind === 'bulb' ) { return buildBulb( local ); }
      if ( kind === 'capacitor' ) { const p = buildCapacitor( local, markGeo, posMat, negMat ); p.setPlates( 41.5, 65.9 ); return p; }
      if ( kind === 'inductor' ) {
        const coilMat = local.own( mat.copper.clone() );
        const p = buildInductor( local, coilMat ); p.coilMat = coilMat; p.setTurns( 12 ); return p;
      }
      // resistor group: the element's type decides the object; its origin is put at the element-node bounds centre
      const t = RTYPE[ typeOf( rec ) ];
      const p = t[ 0 ] ? buildHousehold( local, t[ 0 ], { minX: 0, maxX: L, minY: t[ 1 ], maxY: t[ 2 ] } ) : buildResistor( local, typeOf( rec ) === 'HIGH_RESISTANCE_RESISTOR' );
      p.centre = [ t[ 3 ], -t[ 4 ] ]; // element-node bounds centre, content y up
      p.household = !!t[ 0 ];
      return p;
    };
    // plan footprint used for stacking (content frame, y up): the part's real extent between its two end pads (the ends sit on the pads)
    const footprint = ( kind, part, L ) => {
      const r = SIZE.padR, b = part.box;
      if ( kind === 'wire' ) { return [ -L / 2 + r, L / 2 - r, -SIZE.wireR, SIZE.wireR ]; }
      if ( kind === 'bulb' ) { return [ b.minX, b.maxX, SIZE.bulb.baseLow + 8, b.maxY ]; }
      return [ Math.max( b.minX, r ), Math.min( b.maxX, L - r ), b.minY, b.maxY ];
    };
    const refit = ( p, kind, L ) => { p.part.box = localBox( p.part.group ); p.height = p.part.box.maxZ; p.fp = footprint( kind, p.part, L ); };

    for ( const [ poolId, kind ] of Object.entries( KIND ) ) {
      if ( !( kit.entry.pools || [] ).some( p => p.id === poolId ) ) { continue; }
      kit.pool( poolId, {
        draggable: true,
        // resistor group (resistors, household objects, the dog): PhET grabs their pictures on the whole rectangle; the kit makes the
        // press area the object's own outline (a round coin, a paper clip, a hand are not rectangles)
        pickArea: kind === 'resistorGroup',
        anchor: ANCHOR[ kind ],
        follow: true,
        create( rec, info ) {
          const local = [];
          const part = makePart( kind, rec, info, ownLocal( local ) );
          const obj = new Group(); obj.scale.y = -1; obj.name = poolId;
          const inner = new Group(); inner.add( part.group ); obj.add( inner );
          if ( part.centre ) { inner.position.set( -part.centre[ 0 ], -part.centre[ 1 ], 0 ); } // resistor group: object origin at the node-bounds centre
          let halo = null, flame = null;
          if ( kind === 'bulb' ) {
            halo = new Sprite( new SpriteMaterial( { map: haloTexture, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) );
            halo.position.copy( part.glowAt ); halo.renderOrder = 20; halo.visible = false; part.group.add( halo ); local.push( halo.material );
          }
          if ( kind !== 'wire' ) { flame = new Sprite( flameMat ); flame.center.set( 0.5, 0 ); flame.visible = false; flame.renderOrder = 21; flame.userData.noPick = true; obj.add( flame ); }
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
          p.L = L; p.a = a; p.ang = ang;
          if ( kind === 'wire' ) { obj.position.set( ( a.x + b.x ) / 2, ( a.y + b.y ) / 2, 0 ); obj.rotation.z = ang; p.part.setLength( L ); }
          else if ( p.part.centre ) { // resistor group: origin at the node-bounds centre (content), placed from the start vertex
            const [ cx, cyUp ] = p.part.centre, c = Math.cos( ang ), s = Math.sin( ang );
            obj.position.set( a.x + c * cx - s * -cyUp, a.y + s * cx + c * -cyUp, 0 ); obj.rotation.z = ang;
          }
          else { obj.position.set( a.x, a.y, 0 ); obj.rotation.z = kind === 'bulb' ? ang + Math.PI / 4 : ang; }
          if ( !p.fp ) { p.fp = footprint( kind, p.part, L ); }
          // PhET's own pictures and the element's own state: band colours, switch blade, fuse wire, plate gap, coil turns, flame
          const node = info.node;
          const content = node && node.children[ 0 ];
          if ( kind === 'resistorGroup' && !p.part.household && content ) {
            const img = content.children[ 0 ];
            if ( img && img.children.length ) {
              const s = img.matrix.m00(), list = [];
              for ( const r of img.children ) {
                const f = r.fill;
                if ( !f || !r.visible ) { continue; }
                const lb = r.localBounds, t = r.matrix;
                const x0 = ( t.m02() + lb.minX ) * s, x1 = ( t.m02() + lb.maxX ) * s;
                list.push( { x: ( x0 + x1 ) / 2, w: x1 - x0, color: paintOf( r ) || col.text.getStyle() } );
              }
              const before = p.part.bandKey;
              setBands( st, p.part, list );
              if ( p.part.bandKey !== before ) { refit( p, kind, L ); }
            }
          }
          if ( kind === 'switch' ) {
            const angle = rec.closedProperty === false ? Math.PI / 4 : 0; // PhET turns the blade by -45 degrees (y down) when open
            if ( p.part.angle !== angle ) {
              p.part.angle = angle; p.part.setOpenAngle( angle ); refit( p, kind, L );
              // the element-node bounds (PhET's open / closed picture): content y -37.0..11.6 open, -11.6..11.6 closed (y down)
              p.part.centre = [ 56, angle ? 12.7 : 0 ]; p.inner.position.set( -p.part.centre[ 0 ], -p.part.centre[ 1 ], 0 );
              const [ cx, cyUp ] = p.part.centre, c = Math.cos( ang ), s = Math.sin( ang );
              obj.position.set( a.x + c * cx - s * -cyUp, a.y + s * cx + c * -cyUp, 0 );
            }
          }
          if ( kind === 'fuse' ) { p.part.setTripped( rec.isTrippedProperty === true ); }
          if ( kind === 'capacitor' && content ) {
            // the plates PhET draws: CapacitorNode (scale 0.45, quarter turn) holds the bottom plate, the field and the top plate
            const capNode = content.children[ 0 ] && content.children[ 0 ].children[ 0 ];
            const kids = capNode ? capNode.children : [];
            if ( kids.length >= 3 ) {
              const m = capNode.matrix, at = n => m.m01() * n.matrix.m12() + m.m00() * n.matrix.m02() + m.m02();
              const top = at( kids[ kids.length - 1 ] ), bottom = at( kids[ 0 ] ); // top plate (positive polarity) is the start-side one
              if ( p.part.setPlates( Math.min( top, bottom ), Math.max( top, bottom ) ) ) { refit( p, kind, L ); }
            }
            p.part.setCharges( chargesOf( rec ) );
          }
          if ( kind === 'inductor' && content ) {
            const pic = content.children[ 0 ], wrap = pic && pic.children[ 2 ];
            if ( wrap && wrap.children.length >= 2 ) {
              if ( p.part.setTurns( wrap.children.length / 2 ) ) { refit( p, kind, L ); }
              const css = paintOf( wrap.children[ 1 ] );
              if ( css && p.coilCss !== css ) { p.coilCss = css; p.part.coilMat.color.set( css ); }
            }
          }
          if ( p.flame ) {
            const fire = node && node.fireNode;
            p.flame.visible = !!( fire && fire.visible && fireMap( fire ) );
            if ( p.flame.visible ) {
              // the bottom-edge centre of PhET's fire picture, from its own matrix in the element node's frame (the frame the part is
              // placed in), into the part's frame; the sprite stands there on the part's top, PhET's picture size
              const b = fire.localBounds, m = fire.matrix, k = Math.hypot( m.m00(), m.m10() ), bx = ( b.minX + b.maxX ) / 2, by = b.maxY;
              obj.updateMatrix(); fireInv.copy( obj.matrix ).invert();
              fireAt.set( m.m00() * bx + m.m01() * by + m.m02(), m.m10() * bx + m.m11() * by + m.m12(), 0 ).applyMatrix4( fireInv );
              p.flame.position.set( fireAt.x, fireAt.y, p.height + 0.5 ); p.flame.scale.set( ( b.maxX - b.minX ) * k, ( b.maxY - b.minY ) * k, 1 );
            }
          }
          if ( kind === 'bulb' ) { p.brightness = brightnessOf( rec ); }
          // PhET's own picture of this element as the paint of the parts that carry its identity; a bulb's base is PhET's socket
          // picture, drawn in the socket layer by the element's LightBulbSocketNode in the same content frame (the picture can swap)
          if ( content && p.part.paint && p.part.paint.length && ( !p.painted || kind === 'bulb' ) ) {
            const sock = kind === 'bulb' && kit.node( 'socketLayer' ).children.find( c => c.circuitElement && c.circuitElement === node.circuitElement );
            if ( kind !== 'bulb' || sock ) { p.painted = paintPart( painter, p.part, kind === 'bulb' ? sock.children[ 0 ] : content ); }
          }
        },
        dispose( obj, info ) {
          const p = parts.get( info.id );
          if ( p ) {
            p.obj.traverse( o => { if ( o.isMesh && o.parent === p.part.bands ) { o.geometry.dispose(); o.material.dispose(); } } );
            if ( p.part.dispose ) { p.part.dispose(); }
            for ( const d of p.local ) { if ( d && d.dispose ) { d.dispose(); } }
            parts.delete( info.id );
          }
        },
        value: kind === 'bulb' ? rec => brightnessOf( rec ) : kind === 'capacitor' ? rec => chargesOf( rec ) : undefined
      } );
    }

    // vertices: tinned pads under the part ends, ring in PhET's vertex colour (red free end, dark joint)
    const pads = new Map();
    // solder colour: PhET's own solder picture (read once a joint exists)
    const solderMat = new MeshStandardMaterial( { color: col.metal, roughness: 0.35, metalness: 0.8 } ); disposables.push( solderMat );
    let solderSet = false;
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
        const p = pads.get( info.id ), img = node && imageIn( node ), c = img && imageColour( img );
        if ( p && c && p.ring.userData.img !== img.image ) { p.ring.userData.img = img.image; p.ring.material.color.copy( c ); }
        // PhET's SolderNode for this vertex is shown where two or more parts meet
        const solderNode = v && kit.node( 'solderLayer' ).children.find( q => Math.abs( q.translation.x - v.x ) < 0.5 && Math.abs( q.translation.y - v.y ) < 0.5 && q.visible );
        if ( p ) { p.setSoldered( !!solderNode ); }
        if ( solderNode && !solderSet ) { const sc = imageColour( imageIn( solderNode ) ); if ( sc ) { solderMat.color.copy( sc ); solderSet = true; } }
      },
      dispose( obj, info ) { const p = pads.get( info.id ); if ( p ) { p.dispose(); pads.delete( info.id ); } }
    } );

    // ---- charges: electrons (or conventional-current arrows) at the model's own charge positions ----------------------------
    const chargeRoot = new Group(); kit.follow( chargeRoot, 'chargeLayer' );
    const MAXQ = 1200;
    const eGeo = new SphereGeometry( 7.8, 24, 16 ), aGeo = new ConeGeometry( 6.5, 16, 14 ); aGeo.rotateZ( -Math.PI / 2 );
    // the electron is PhET's own sprite (its picture: shaded disc with the white minus bar) projected onto the ball from above (the
    // charge frame has y down); until the first charge exists it is the token's negative colour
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
    const aMat = new MeshStandardMaterial( { color: col.positive, roughness: 0.35, metalness: 0.1, emissive: col.positive, emissiveIntensity: 0.25, depthTest: false } );
    const electrons = new InstancedMesh( eGeo, eMat, MAXQ ), arrows = new InstancedMesh( aGeo, aMat, MAXQ );
    for ( const m of [ electrons, arrows ] ) { m.frustumCulled = false; m.renderOrder = 30; m.count = 0; m.userData.noPick = true; chargeRoot.add( m ); }
    disposables.push( eGeo, aGeo, eMat, aMat, electrons, arrows );
    let chargePoints = [];
    const painted = { electrons: null, conventional: null };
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
        const conventional = k.read( 'currentType' ) === 'conventional';
        // colours: PhET's own charge picture (electron sphere / arrow), read once it exists
        const first = layer && layer.children[ 0 ];
        const key = conventional ? 'conventional' : 'electrons';
        if ( first && !painted[ key ] ) {
          if ( conventional ) { const c = imageColour( imageIn( first ) ); if ( c ) { painted[ key ] = true; aMat.color.copy( c ); aMat.emissive.copy( c ); } }
          else if ( drawChargeSprite( first, spriteCanvas ) ) { painted[ key ] = true; eTex.needsUpdate = true; }
        }
        const byId = new Map();
        for ( const p of list ) { byId.set( p.id, p ); }
        let n = 0;
        chargePoints = [];
        const mesh = conventional ? arrows : electrons;
        for ( const c of q ) {
          if ( !c || c.visibleProperty === false || !c.matrix || !c.matrix.entries ) { continue; }
          const e = c.matrix.entries, x = e[ 6 ], y = e[ 7 ];
          const p = c.circuitElement && byId.get( c.circuitElement.id );
          // PhET clips the charges of a capacitor at its plates (no charge crosses the gap): those are drawn from PhET's clipped
          // charge pictures below
          if ( p && p.kind === 'capacitor' ) { continue; }
          chargePoints.push( { x, y, z: 0 } );
          if ( n >= MAXQ ) { continue; }
          const z = p ? Z.base + p.base + p.height / 2 : Z.base + 10;
          const turn = conventional && c.circuitElement && c.circuitElement.currentProperty > 0 ? Math.PI : 0; // ChargeNode turns arrows by pi
          q4.setFromAxisAngle( zAxis, conventional ? Math.atan2( e[ 1 ], e[ 0 ] ) + turn : 0 ); // PhET turns arrows along the wire, never the electron sprite
          m4.compose( pos.set( x, y, p && ( p.kind === 'capacitor' || p.kind === 'inductor' || p.kind === 'acSource' ) ? Z.base + p.base + 9 : z ), q4, one );
          mesh.setMatrixAt( n++, m4 );
        }
        // capacitor charges: the visible part of each clipped ChargeNode (fully clipped ones are gone, cut ones sit at their visible part)
        if ( shown && list.some( p => p.kind === 'capacitor' ) ) {
          for ( const cn of layer.children ) {
            if ( !cn.clipArea || !cn.visible ) { continue; }
            const bb = cn.bounds;
            if ( !bb.isFinite() || bb.width <= 0 || bb.height <= 0 ) { continue; } // wholly clipped (inverted bounds): not seen in 2D
            const x = ( bb.minX + bb.maxX ) / 2, y = ( bb.minY + bb.maxY ) / 2;
            chargePoints.push( { x, y, z: 0 } );
            if ( n >= MAXQ ) { continue; }
            q4.setFromAxisAngle( zAxis, conventional ? cn.rotation : 0 );
            m4.compose( pos.set( x, y, Z.base + 12 ), q4, one );
            mesh.setMatrixAt( n++, m4 );
          }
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
        for ( const p of parts.values() ) { if ( p.part.dispose ) { p.part.dispose(); } for ( const d of p.local ) { if ( d && d.dispose ) { d.dispose(); } } }
        for ( const p of pads.values() ) { p.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
        st.dispose();
      }
    };
  }
};
