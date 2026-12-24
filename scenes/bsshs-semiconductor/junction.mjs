// 「PN 접합」 screen: the junction as a glassy crystal block (p and n sides tinted, the depletion layer clear) between aluminium contacts,
// wired through a 1 kΩ axial resistor to a cell that turns round with the sign of V_s; carriers and fixed ions inside the block;
// below it the energy-band diagram as thin slabs. World units are the view units of each followed 2D node (y up in the stages).
// Read-only: the model through kit.read, the 2D drawing (carrier sites, wire electrons, band carriers) through the nodes' own
// translations, so the 3D shows exactly the sim's picture. Physics drawn: depletion edges and band bending (derive.mjs, tested).
import {
  Group, Mesh, Object3D, Vector2, Vector3, BoxGeometry, SphereGeometry, TorusGeometry, CylinderGeometry, LatheGeometry, BufferGeometry,
  Float32BufferAttribute, FrontSide, Matrix4
} from 'three';
import { depletionEdges, bandEdgeDrop, CRYSTAL, BAND } from './derive.mjs';
import { L, paintColor } from './common.mjs';

const D = 26;                 // crystal block depth (front face z = 0, back z = -D)
const ZC = -D / 2;            // plane of the carriers, ions, wire, cell and resistor axis
const WIRE_Y = 30, CONTACT_W = 10;
const WIRE_R = 1.8, LEAD_R = 0.8, E_R = 3;
const RES = { x0: 116, x1: 184, body: 22, cx: 150 }; // resistor leads from the 2D zigzag ends, body half length 22
const CELL = { cx: 360, half: 15, r: 10, tab: 2.5 };    // the cell (a fat C-size can, not a slim axial part), its terminals reach the wire at cx -+ (half + tab)
const CARRIER_R = 4.5, GAP_P = 2, GAP_N = 4; // carrier radius (2D: 4.5); kept this far off the p / n contact faces, see clampX
const BAND_D = 10;            // depth of the band slabs (z -BAND_D .. 0)
const EDGE_HALF = 1.25;       // half the 2D band edge line width (2.5)
const SITES = 150, INJECTED = 24, BAND_CARRIERS = 9;
const dashMatrix = new Matrix4();

/** Thin slab between two curves yTop(x) <= yBot(x) (layout y, DOWN), from z0 to z1, as one BufferGeometry with flat-shaded sides. */
function stripGeometry( xs, yTop, yBot, z0, z1 ) {
  const pos = [], nor = [];
  const quad = ( a, b, c, d, n ) => { for ( const p of [ a, b, c, a, c, d ] ) { pos.push( p.x, p.y, p.z ); nor.push( n.x, n.y, n.z ); } };
  const P = ( x, y, z ) => new Vector3( x, -y, z );
  for ( let i = 0; i + 1 < xs.length; i++ ) {
    const x0 = xs[ i ], x1 = xs[ i + 1 ];
    if ( x1 - x0 < 1e-9 ) { continue; }
    const t0 = yTop[ i ], t1 = yTop[ i + 1 ], b0 = yBot[ i ], b1 = yBot[ i + 1 ];
    quad( P( x0, t0, z1 ), P( x0, b0, z1 ), P( x1, b1, z1 ), P( x1, t1, z1 ), new Vector3( 0, 0, 1 ) );   // front
    quad( P( x0, b0, z0 ), P( x0, t0, z0 ), P( x1, t1, z0 ), P( x1, b1, z0 ), new Vector3( 0, 0, -1 ) );  // back
    const nt = new Vector3( t1 - t0, x1 - x0, 0 ).normalize(); // outward normal of the top edge (stage y up)
    quad( P( x0, t0, z0 ), P( x0, t0, z1 ), P( x1, t1, z1 ), P( x1, t1, z0 ), nt );
    const nb = new Vector3( -( b1 - b0 ), -( x1 - x0 ), 0 ).normalize();
    quad( P( x0, b0, z1 ), P( x0, b0, z0 ), P( x1, b1, z0 ), P( x1, b1, z1 ), nb );
  }
  const n = xs.length - 1;
  quad( P( xs[ 0 ], yTop[ 0 ], z0 ), P( xs[ 0 ], yBot[ 0 ], z0 ), P( xs[ 0 ], yBot[ 0 ], z1 ), P( xs[ 0 ], yTop[ 0 ], z1 ), new Vector3( -1, 0, 0 ) );
  quad( P( xs[ n ], yTop[ n ], z0 ), P( xs[ n ], yTop[ n ], z1 ), P( xs[ n ], yBot[ n ], z1 ), P( xs[ n ], yBot[ n ], z0 ), new Vector3( 1, 0, 0 ) );
  const g = new BufferGeometry();
  g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
  g.setAttribute( 'normal', new Float32BufferAttribute( nor, 3 ) );
  return g;
}

export function createJunction( kit, look ) {
  const { col, mat, own, mesh, frame, shadowWall, roundedTube, phys } = look;
  const crystalNode = kit.node( 'crystal' );
  const nodeScale = n => { const m = n.getLocalToGlobalMatrix(); return Math.hypot( m.m00(), m.m10() ); };

  // colours of the sim's own legend (electron, hole, ion outline) and its conducting-diode glow are read from the 2D nodes
  const cElectron = paintColor( kit.node( 'legendElectron' ).fill, col.electron );
  const cHole = paintColor( kit.node( 'legendHole' ).stroke, col.positive );
  const cIon = paintColor( kit.node( 'legendDonorRing' ).stroke, col.conductor );
  const white = col.surface;

  // ---- materials of this screen ----------------------------------------------------------------------------------------
  const glassy = tint => phys( tint, { transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.3, depthWrite: false, side: FrontSide } );
  const m = {
    pSide: glassy( cHole.clone().lerp( white, 0.62 ) ),
    nSide: glassy( cElectron.clone().lerp( white, 0.62 ) ),
    depletion: glassy( col.glass.clone().lerp( white, 0.75 ) ),
    electron: phys( cElectron, { roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: cElectron, emissiveIntensity: 0.18 } ),
    hole: phys( cHole, { roughness: 0.3, clearcoat: 0.8, emissive: cHole, emissiveIntensity: 0.12 } ),
    ion: phys( cIon.clone().lerp( white, 0.35 ), { metalness: 0.35, roughness: 0.42, clearcoat: 0.4 } ),
    plusSign: phys( cElectron, { roughness: 0.35, emissive: cElectron, emissiveIntensity: 0.2 } ),
    minusSign: phys( cHole, { roughness: 0.35, emissive: cHole, emissiveIntensity: 0.15 } ),
    line: phys( col.text, { roughness: 0.6 } ),
    muted: phys( col.text.clone().lerp( white, 0.45 ), { roughness: 0.6 } ),
    cbFill: phys( cElectron.clone().lerp( white, 0.7 ), { transparent: true, opacity: 0.55, roughness: 0.2, clearcoat: 0.8, depthWrite: false, side: FrontSide } ),
    vbFill: phys( cHole.clone().lerp( white, 0.7 ), { transparent: true, opacity: 0.55, roughness: 0.2, clearcoat: 0.8, depthWrite: false, side: FrontSide } ),
    bandEdge: phys( col.text, { roughness: 0.35, clearcoat: 0.6 } ),
    fermi: phys( col.text.clone().lerp( white, 0.3 ), { roughness: 0.5 } )
  };

  // ---- the crystal stage (JunctionCrystalNode coordinates) -----------------------------------------------------------------
  const cf = frame( 'crystal' ), S = cf.stage;
  shadowWall( S, 280, 120, 760, 420, -48, 0.06 ); // close and faint: the crystal's shadow must not grey the W label and legend below it
  const crystal = new Group(); crystal.name = 'crystal'; S.add( crystal );
  const c = CRYSTAL, H = c.barBottom - c.barTop, CY = ( c.barTop + c.barBottom ) / 2;
  const unitBox = own( new BoxGeometry( 1, 1, 1 ) );
  const block = ( material, name ) => { const b = new Mesh( unitBox, material ); b.name = name; b.castShadow = true; b.renderOrder = 4; crystal.add( b ); return b; };
  const pBox = block( m.pSide, 'pSide' ), dBox = block( m.depletion, 'depletion' ), nBox = block( m.nSide, 'nSide' );
  const placeBox = ( b, x0, x1 ) => { const w = Math.max( 0, x1 - x0 ); b.visible = w > 0.05; b.scale.set( Math.max( w, 1e-3 ), H, D ); b.position.set( ( x0 + x1 ) / 2, -CY, -D / 2 ); };
  // metallurgical junction and the depletion edges, drawn on the front face as in 2D
  const junctionLine = mesh( new BoxGeometry( 0.9, H, 0.3 ), m.line, crystal, L( c.junctionX, CY, 0.16 ) ); junctionLine.castShadow = false;
  const edgeGeo = own( new BoxGeometry( 0.8, H, 0.3 ) );
  const edges = [ 0, 1 ].map( () => { const e = new Mesh( edgeGeo, m.muted ); e.position.z = 0.17; crystal.add( e ); return e; } );
  // aluminium contacts on both ends (2D: 10 px wide, 4 px taller than the bar at both ends)
  for ( const x of [ c.barLeft - CONTACT_W / 2, c.barRight + CONTACT_W / 2 ] ) {
    mesh( new BoxGeometry( CONTACT_W, H + 8, D + 6 ), mat.aluminium, crystal, L( x, CY, -D / 2 ) );
  }
  kit.register( 'crystal', crystal, { anchor: [ c.junctionX, -CY, 0 ] } );
  let depletionWidthPx = 0;
  const depletionMarker = new Object3D(); crystal.add( depletionMarker );
  kit.register( 'depletion', depletionMarker, { anchor: [ 0, 0, 0 ], value: () => depletionWidthPx } );

  // carriers and ions (instanced; positions are the 2D sites' own, depth ZC inside the block)
  const coinGeo = own( new CylinderGeometry( 5.2, 5.2, 3, 28 ) ); coinGeo.rotateX( Math.PI / 2 );
  const carriers = new Group(); carriers.name = 'carriers'; S.add( carriers );
  const inst = ( geo, material, max ) => { const im = kit.instances( own( geo ), material, max ); im.castShadow = true; carriers.add( im ); return im; };
  const electrons = inst( new SphereGeometry( 4.5, 18, 12 ), m.electron, SITES + INJECTED );
  const holes = inst( new TorusGeometry( 3.15, 1.35, 12, 28 ), m.hole, SITES + INJECTED );
  const ions = kit.instances( coinGeo, m.ion, SITES ); ions.castShadow = true; carriers.add( ions );
  const plusH = inst( new BoxGeometry( 6, 1.5, 0.9 ), m.plusSign, SITES ), plusV = inst( new BoxGeometry( 1.5, 6, 0.9 ), m.plusSign, SITES );
  const minus = inst( new BoxGeometry( 6, 1.5, 0.9 ), m.minusSign, SITES );
  kit.register( 'carriers', carriers, { anchor: [ c.junctionX, -CY, 0 ] } );

  // ---- circuit: wire, resistor, cell ----------------------------------------------------------------------------------------
  const circuit = new Group(); circuit.name = 'circuit'; S.add( circuit );
  const top = c.barTop - 4; // contact top (2D: BAR_TOP - 4)
  const xL = c.barLeft - CONTACT_W / 2, xR = c.barRight + CONTACT_W / 2;
  circuit.add( roundedTube( [ L( xL, top, ZC ), L( xL, WIRE_Y, ZC ), L( RES.x0, WIRE_Y, ZC ) ], 12, WIRE_R, mat.jacket ) );
  circuit.add( roundedTube( [ L( RES.x1, WIRE_Y, ZC ), L( CELL.cx - CELL.half - CELL.tab, WIRE_Y, ZC ) ], 12, WIRE_R, mat.jacket ) );
  circuit.add( roundedTube( [ L( CELL.cx + CELL.half + CELL.tab, WIRE_Y, ZC ), L( xR, WIRE_Y, ZC ), L( xR, top, ZC ) ], 12, WIRE_R, mat.jacket ) );
  // axial carbon-film resistor: dog-bone body, colour bands brown-black-red-gold (1 kΩ ±5 %), tinned leads
  const resistor = new Group(); resistor.name = 'resistor'; resistor.position.copy( L( RES.cx, WIRE_Y, ZC ) ); circuit.add( resistor );
  {
    const b = RES.body;
    const prof = [ [ 0, -b ], [ 3.6, -b ], [ 5.9, -b + 1.4 ], [ 6.7, -b + 4.5 ], [ 6.4, -b + 8.5 ], [ 5.6, -b + 11 ], [ 5.6, b - 11 ], [ 6.4, b - 8.5 ], [ 6.7, b - 4.5 ], [ 5.9, b - 1.4 ], [ 3.6, b ], [ 0, b ] ];
    const g = new LatheGeometry( prof.map( ( [ r, a ] ) => new Vector2( r, a ) ), 40 ); g.rotateZ( -Math.PI / 2 );
    mesh( g, mat.ceramic, resistor );
    const band = ( x, material, r = 5.75 ) => { const bg = new CylinderGeometry( r, r, 2.3, 40, 1, true ); bg.rotateZ( Math.PI / 2 ); mesh( bg, material, resistor, new Vector3( x, 0, 0 ) ); };
    band( -b + 4.5, mat.paintCopper, 6.82 ); band( -7, mat.paintBlack ); band( -2.5, mat.paintRed ); band( 7.5, mat.gold );
    for ( const s of [ -1, 1 ] ) { const lg = new CylinderGeometry( LEAD_R, LEAD_R, RES.x1 - RES.cx - b + 1, 10 ); lg.rotateZ( Math.PI / 2 ); mesh( lg, mat.tin, resistor, new Vector3( s * ( b + ( RES.x1 - RES.cx - b ) / 2 - 0.5 ), 0, 0 ) ); }
  }
  kit.register( 'resistor', resistor, { anchor: [ 0, 0, -ZC ] } );
  // the cell: a fat dry cell (C size proportions, length 1.75 x diameter, so it never reads as a slim axial diode): a gold wrapper band
  // with an embossed + at the positive end, a black wrapper with a − towards the negative end, crimped chrome rims, a raised + button
  // and a flat − end plate. The positive end is on the side the 2D long plate is on.
  const cellFlip = new Group(); cellFlip.name = 'cell'; cellFlip.position.copy( L( CELL.cx, WIRE_Y, ZC ) ); circuit.add( cellFlip );
  const cell = new Group(); cellFlip.add( cell );
  {
    const R = CELL.r, h = CELL.half, band = 11; // band: length of the gold wrapper at the positive end
    const tube = ( r, x0, x1, material, open = false ) => { const g = new CylinderGeometry( r, r, x1 - x0, 48, 1, open ); g.rotateZ( Math.PI / 2 ); return mesh( g, material, cell, new Vector3( ( x0 + x1 ) / 2, 0, 0 ) ); };
    tube( R, -h + 1, -h + band, mat.gold );
    tube( R, -h + band, h - 1, mat.jacket );
    tube( R + 0.12, -h + band - 0.5, -h + band + 0.5, mat.chrome, true ); // seam between the two wrapper colours
    for ( const s of [ -1, 1 ] ) { const cap = new CylinderGeometry( R - 0.7, R - 0.1, 1, 48 ); cap.rotateZ( -s * Math.PI / 2 ); mesh( cap, mat.chrome, cell, new Vector3( s * ( h - 0.5 ), 0, 0 ) ); }
    const nub = new CylinderGeometry( 3.6, 4, CELL.tab, 28 ); nub.rotateZ( Math.PI / 2 ); mesh( nub, mat.chrome, cell, new Vector3( -h - CELL.tab / 2, 0, 0 ) );
    const plate = new CylinderGeometry( R - 2.2, R - 2.2, CELL.tab, 40 ); plate.rotateZ( Math.PI / 2 ); mesh( plate, mat.tin, cell, new Vector3( h + CELL.tab / 2, 0, 0 ) );
    // embossed signs on the face towards the viewer (the cell turns about z, so they keep facing the viewer)
    const sign = ( x, w, hgt, material ) => mesh( new BoxGeometry( w, hgt, 1.2 ), material, cell, new Vector3( x, 0, R - 0.1 ) );
    const px = -h + band / 2 + 0.5; sign( px, 5.4, 1.4, mat.paintBlack ); sign( px, 1.4, 5.4, mat.paintBlack );
    sign( h - 5.5, 5.4, 1.4, mat.tin );
  }
  // anchor: the 2D long (+) plate, 6 px from the cell centre on the positive side; it turns with the cell
  kit.register( 'cell', cellFlip, { anchor: [ -6, 0, -ZC ] } );

  // wire electrons (the 2D dots, drifting against the conventional current)
  const wireElectrons = kit.instances( own( new SphereGeometry( E_R, 14, 10 ) ), m.electron, 40 ); wireElectrons.castShadow = true;
  const wireGroup = new Group(); wireGroup.name = 'wireElectrons'; wireGroup.add( wireElectrons ); S.add( wireGroup );
  kit.register( 'wireElectrons', wireGroup, { anchor: [ 0, 0, 0 ] } );
  const insideBody = ( x, y ) => ( Math.abs( y - WIRE_Y ) < 12 && ( ( x > RES.cx - RES.body - E_R && x < RES.cx + RES.body + E_R ) || ( x > CELL.cx - CELL.half - CELL.tab - E_R && x < CELL.cx + CELL.half + CELL.tab + E_R ) ) ) || y > top - E_R;

  // ---- band diagram stage (BandDiagramNode coordinates) -------------------------------------------------------------------
  const bf = frame( 'bandNode' ), B = bf.stage;
  const bandGroup = new Group(); bandGroup.name = 'bandDiagram'; B.add( bandGroup );
  const bandMeshes = { cb: null, vb: null, ec: null, ev: null };
  const fermiDashes = kit.instances( own( new BoxGeometry( 6, 1.5, 1.5 ) ), m.fermi, 80 ); bandGroup.add( fermiDashes );
  const bandElectrons = kit.instances( own( new SphereGeometry( 4, 16, 12 ) ), m.electron, BAND_CARRIERS ); bandGroup.add( bandElectrons );
  const bandHoles = kit.instances( own( new TorusGeometry( 2.8, 1.2, 10, 24 ) ), m.hole, BAND_CARRIERS ); bandGroup.add( bandHoles );
  const ecMarker = new Object3D(), evMarker = new Object3D(); bandGroup.add( ecMarker, evMarker );
  let barrierPx = 0;
  kit.register( 'bandDiagram', bf.root, { anchor: [ 0, 0, 0 ], value: () => barrierPx } ); // the followed root: it moves when the sim lays the diagram out again
  kit.register( 'ecLevel', ecMarker, { anchor: [ 0, 0, 0 ] } );
  kit.register( 'evLevel', evMarker, { anchor: [ 0, 0, 0 ] } );
  const X0 = c.barLeft - 12, X1 = c.barRight + 12; // the 2D content is clipped to this span

  function rebuildBands( eg, barrier, xpM, xnM, pDepth, nHeight ) {
    const xp = xpM * 1e6, xn = xnM * 1e6;
    const ys = x => BAND.topEc + bandEdgeDrop( ( x - c.junctionX ) / c.pxPerUm, xp, xn, barrier ) * BAND.pxPerEv;
    const xs = [];
    for ( let i = 0; i <= 240; i++ ) { xs.push( X0 + ( X1 - X0 ) * i / 240 ); }
    for ( const x of [ c.junctionX - xp * c.pxPerUm, c.junctionX + xn * c.pxPerUm, c.junctionX ] ) { if ( x > X0 && x < X1 ) { xs.push( x ); } }
    xs.sort( ( a, b ) => a - b );
    const ec = xs.map( ys ), ev = ec.map( y => y + eg * BAND.pxPerEv );
    const T = BAND.thickness, E = EDGE_HALF;
    const build = ( key, top, bot, z0, z1, material, order ) => {
      if ( bandMeshes[ key ] ) { bandMeshes[ key ].geometry.dispose(); bandGroup.remove( bandMeshes[ key ] ); }
      const mm = new Mesh( stripGeometry( xs, top, bot, z0, z1 ), material ); mm.renderOrder = order; mm.castShadow = order === 0; mm.receiveShadow = true;
      bandMeshes[ key ] = mm; bandGroup.add( mm );
    };
    build( 'cb', ec.map( y => y - T ), ec.map( y => y - E ), -BAND_D, 0, m.cbFill, 5 );
    build( 'vb', ev.map( y => y + E ), ev.map( y => y + T ), -BAND_D, 0, m.vbFill, 5 );
    build( 'ec', ec.map( y => y - E ), ec.map( y => y + E ), -BAND_D - 0.4, 0.4, m.bandEdge, 0 );
    build( 'ev', ev.map( y => y - E ), ev.map( y => y + E ), -BAND_D - 0.4, 0.4, m.bandEdge, 0 );
    // Fermi levels, dashed 6/4 as in 2D, in front of the slabs: p side from x = 30 to the layer's left edge, n side from its right edge to 530
    const yFp = BAND.topEc + ( eg / 2 + pDepth ) * BAND.pxPerEv;
    const yFn = BAND.topEc + ( barrier + eg / 2 - nHeight ) * BAND.pxPerEv;
    const lEdge = c.junctionX - xp * c.pxPerUm, rEdge = c.junctionX + xn * c.pxPerUm;
    let k = 0;
    const dashes = ( a, b, y ) => {
      for ( let x = a; x < b && k < 80; x += 10 ) {
        const w = Math.min( 6, b - x );
        if ( w <= 0.2 ) { break; }
        fermiDashes.setMatrixAt( k++, dashMatrix.makeScale( w / 6, 1, 1 ).setPosition( x + w / 2, -y, 1.6 ) );
      }
    };
    dashes( c.barLeft - 10, lEdge, yFp );
    dashes( rEdge, c.barRight + 10, yFn );
    fermiDashes.count = k; fermiDashes.instanceMatrix.needsUpdate = true;
    // V13 markers: the 2D E_c path's lowest point (n side) and the E_v path's highest point (p side), stroke included, at its centre x
    ecMarker.position.set( c.junctionX, -( BAND.topEc + barrier * BAND.pxPerEv + E ), 0 );
    evMarker.position.set( ecMarker.position.x, -( BAND.topEc + eg * BAND.pxPerEv - E ), 0 );
    barrierPx = ( bandEdgeDrop( xn + 1, xp, xn, barrier ) - bandEdgeDrop( -xp - 1, xp, xn, barrier ) ) * BAND.pxPerEv;
  }

  // ---- per frame -------------------------------------------------------------------------------------------------------
  const siteLayer = kit.node( 'siteLayer' ), injectedLayer = kit.node( 'injectedLayer' ), dotLayer = kit.node( 'wireDots' );
  const bandNode = kit.node( 'bandNode' ), bandCarrierLayer = kit.node( 'bandCarriers' );
  let bandKey = '', cellAngle = 0, lastEdges = '';
  // The 2D draws the carriers under a clip to the bar (JunctionCrystalNode clipArea), so a jiggling carrier in the last column (site
  // x 512 + up to 2.6 * sqrt(T / 300) + radius 4.5) is cut at the contact. A sphere cannot be cut without looking broken, so the 3D keeps
  // each carrier clear of the aluminium faces instead. The 「고정」 shear (0.16 px per depth px) shows the n contact's inner face behind
  // the carrier plane as a 2.5 px strip to the LEFT of the face, so that side needs 4 px to read as clear (the p side's strip falls away
  // from its carriers): at most ~3 px of the outermost electron column's jiggle at 300 K, nothing elsewhere.
  const clampX = x => Math.min( c.barRight - CARRIER_R - GAP_N, Math.max( c.barLeft + CARRIER_R + GAP_P, x ) );
  return {
    update( k, dt ) {
      // depletion layer: derive.mjs edges from the model's x_p, x_n
      const xp = k.read( 'xp' ) || 0, xn = k.read( 'xn' ) || 0;
      const e = depletionEdges( xp, xn );
      const ek = `${e.left.toFixed( 4 )}|${e.right.toFixed( 4 )}`;
      if ( ek !== lastEdges ) {
        lastEdges = ek;
        placeBox( pBox, c.barLeft, e.left ); placeBox( dBox, e.left, e.right ); placeBox( nBox, e.right, c.barRight );
        edges[ 0 ].position.x = e.left; edges[ 1 ].position.x = e.right; edges[ 0 ].position.y = edges[ 1 ].position.y = -CY;
        edges[ 0 ].visible = edges[ 1 ].visible = e.right - e.left > 0.5;
        depletionMarker.position.set( ( e.left + e.right ) / 2, -CY, 0 );
      }
      depletionWidthPx = ( e.right - e.left ) * nodeScale( crystalNode );

      // carriers and ions at the 2D sites (children alternate ion, carrier)
      let ne = 0, nh = 0, ni = 0, np = 0, nm = 0;
      const ch = siteLayer.children;
      for ( let i = 0; i + 1 < ch.length; i += 2 ) {
        const ion = ch[ i ], car = ch[ i + 1 ];
        const pSide = ion.translation.x < c.junctionX;
        if ( car.visible ) {
          const t = car.translation;
          if ( pSide ) { kit.setInstance( holes, nh++, clampX( t.x ), -t.y, ZC ); } else { kit.setInstance( electrons, ne++, clampX( t.x ), -t.y, ZC ); }
        }
        if ( ion.visible ) {
          const t = ion.translation;
          kit.setInstance( ions, ni++, t.x, -t.y, ZC );
          if ( pSide ) { kit.setInstance( minus, nm++, t.x, -t.y, ZC + 1.95 ); }
          else { kit.setInstance( plusH, np, t.x, -t.y, ZC + 1.95 ); kit.setInstance( plusV, np++, t.x, -t.y, ZC + 1.95 ); }
        }
      }
      // injected minority carriers (children alternate electron, hole); the 2D fade becomes a shrink (recombination)
      injectedLayer.children.forEach( ( n, i ) => {
        if ( !n.visible || n.opacity <= 0.02 ) { return; }
        const t = n.translation, s = Math.max( 0.2, n.opacity );
        if ( i % 2 === 0 ) { kit.setInstance( electrons, ne++, clampX( t.x ), -t.y, ZC, s ); } else { kit.setInstance( holes, nh++, clampX( t.x ), -t.y, ZC, s ); }
      } );
      electrons.count = ne; holes.count = nh; ions.count = ni; minus.count = nm; plusH.count = plusV.count = np;
      for ( const im of [ electrons, holes, ions, minus, plusH, plusV ] ) { im.instanceMatrix.needsUpdate = true; }

      // wire electrons
      let nw = 0;
      for ( const d of dotLayer.children ) {
        if ( !d.visible ) { continue; }
        const t = d.translation;
        if ( insideBody( t.x, t.y ) ) { continue; }
        kit.setInstance( wireElectrons, nw++, t.x, -t.y, ZC );
      }
      wireElectrons.count = nw; wireElectrons.instanceMatrix.needsUpdate = true;
      wireGroup.visible = dotLayer.children.length > 0 && dotLayer.children[ 0 ].visible;

      // the cell is turned round with the sign of V_s (the 2D long plate is on the left for V_s >= 0)
      const vs = k.read( 'sourceVoltage' ) || 0;
      // instant, as the 2D plates swap: a turning cell would sweep through the wire ends
      cellAngle = vs >= 0 ? 0 : Math.PI;
      cellFlip.rotation.z = cellAngle; // turns in the plane, so the anchor stays on z = 0

      // band diagram: rebuilt when the model changes; shown in 「고정」 while the 2D shows the band view (not the I-V curve)
      const eg = k.read( 'bandGap' ), barrier = k.read( 'barrier' ), pD = k.read( 'pFermiDepth' ), nH = k.read( 'nFermiHeight' );
      const key = [ eg, barrier, xp, xn, pD, nH ].map( v => ( v || 0 ).toPrecision( 9 ) ).join( '|' );
      if ( key !== bandKey ) { bandKey = key; rebuildBands( eg || 0, barrier || 0, xp, xn, pD || 0, nH || 0 ); }
      bf.root.visible = bandNode.visible && k.mode === 'fixed';
      let be = 0, bh = 0;
      bandCarrierLayer.children.forEach( ( n, i ) => {
        if ( !n.visible ) { return; }
        const t = n.translation;
        if ( i % 2 === 0 ) { kit.setInstance( bandElectrons, be++, t.x, -t.y, -BAND_D / 2 ); } else { kit.setInstance( bandHoles, bh++, t.x, -t.y, -BAND_D / 2 ); }
      } );
      bandElectrons.count = be; bandHoles.count = bh; bandElectrons.instanceMatrix.needsUpdate = true; bandHoles.instanceMatrix.needsUpdate = true;
    },
    dispose() { for ( const key of Object.keys( bandMeshes ) ) { if ( bandMeshes[ key ] ) { bandMeshes[ key ].geometry.dispose(); } } }
  };
}
