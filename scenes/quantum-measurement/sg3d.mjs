// A Stern-Gerlach magnet, a particle-source housing and the particle meshes, in the frame of the experiment area
// (stage units = layout px, model position * 180). The magnet has two pole pieces, N with a knife edge and S with a groove, on the
// measurement axis the model sets (SternGerlach.isZOrientedProperty): for SGz above and below the beam (Bloch +Z = up, as in PhET's
// Bloch picture), for SGx in front of and behind the beam (Bloch +X points at the viewer in PhET's Bloch picture), the field gradient
// running from S to the N knife edge. The front N pole of SGx is drawn as translucent paint so the particles stay visible through it.
// End plates carry ports where the model puts the entrance and the two exits (PhET draws its exits above and below for both
// orientations: the upper exit is the + result), and a glass front keeps the inside visible. No curved beam is drawn.
import {
  Group, Mesh, Shape, ExtrudeGeometry, BoxGeometry, CylinderGeometry, TorusGeometry, Path, Matrix4, Quaternion, Vector3,
  SphereGeometry, ConeGeometry, LatheGeometry, Vector2
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { labelDecal, shadowed, shadowCatcher } from './common.mjs';

export const SCALE = 180;               // model -> layout px (SpinMeasurementArea modelViewTransform)
export const SG = Object.freeze( { w: 150 / 200 * SCALE, h: 100 / 200 * SCALE, hole: 5 / 200 * SCALE, holeH: 20 / 200 * SCALE } ); // SternGerlach constants
export const SOURCE = Object.freeze( { w: 120 / 200 * SCALE, h: 120 / 200 * SCALE } );                                        // ParticleSourceModel constants
export const BALL = 7.5;                // ShadedSphereNode( 15 ) particle diameter in ParticleSprites

/** Extrudes a (depth, y) outline along x. */
function poleGeometry( pts, length ) {
  const sh = new Shape(); sh.moveTo( pts[ 0 ][ 0 ], pts[ 0 ][ 1 ] ); for ( const p of pts.slice( 1 ) ) { sh.lineTo( p[ 0 ], p[ 1 ] ); } sh.closePath();
  const g = new ExtrudeGeometry( sh, { depth: length, bevelEnabled: true, bevelThickness: 1.2, bevelSize: 1.2, bevelSegments: 2 } );
  g.rotateY( Math.PI / 2 ); g.translate( -length / 2, 0, 0 );
  return g;
}

/** End plate (in the y-z plane) with round ports at the given heights. */
function plateGeometry( depth, h, thickness, ports, r ) {
  const sh = new Shape(); sh.moveTo( -depth / 2, -h / 2 ); sh.lineTo( depth / 2, -h / 2 ); sh.lineTo( depth / 2, h / 2 ); sh.lineTo( -depth / 2, h / 2 ); sh.closePath();
  for ( const y of ports ) { const p = new Path(); p.absarc( 0, y, r, 0, Math.PI * 2, true ); sh.holes.push( p ); }
  const g = new ExtrudeGeometry( sh, { depth: thickness, bevelEnabled: false, curveSegments: 20 } );
  g.rotateY( Math.PI / 2 ); // extrusion along +x
  return g;
}

/**
 * Font size of a PhET text node in the units of `frameNode` (the stage of this module): the node's font size times its scale
 * relative to the frame. Null when either node or the size cannot be read.
 * @param {any} textNode @param {any} frameNode @returns {number|null}
 */
export function labelFontPx( textNode, frameNode ) {
  if ( !textNode || !frameNode ) { return null; }
  const f = textNode._font || textNode.font;
  const size = f ? parseFloat( f.size !== undefined ? f.size : f._size !== undefined ? f._size : String( f ) ) : NaN;
  const sc = n => { const m = n.getLocalToGlobalMatrix(); return Math.hypot( m.m00(), m.m10() ); };
  const k = sc( textNode ) / sc( frameNode );
  return Number.isFinite( size ) && size > 0 && Number.isFinite( k ) && k > 0 ? size * k : null;
}

/**
 * @param {any} kit @param {{ T: any, col: any, mats: any, own: (o: any) => any }} ctx @param {any} parent
 * @param {{ labelNode: string }} o
 */
export function buildMagnet( kit, ctx, parent, o ) {
  const { T, col, mats, own } = ctx;
  const g = new Group(); parent.add( g );
  const W = SG.w, H = SG.h, D = 52, PORT = 14, plateT = 3.5, PG = 3; // PG: the end plates stand 3 px outside the box ends so a particle that overshoots the swap point never touches them
  const add = ( geo, m, x, y, z, cast = true ) => { const mesh = shadowed( new Mesh( own( geo ), m ), cast, true ); mesh.position.set( x, y, z ); g.add( mesh ); return mesh; };
  // back plate and yoke
  add( new RoundedBoxGeometry( W + 2 * ( plateT + PG ), H, 7, 4, 2.5 ), mats.dark, 0, 0, -D / 2 + 1 );
  // pole pieces, outlines in (depth, y): SGz top = north (knife edge toward the beam), bottom = south (groove)
  const L = W - 20;
  const N_OUT = [ [ -22, 45 ], [ 22, 45 ], [ 22, 38 ], [ 6, 29 ], [ -6, 29 ], [ -22, 38 ] ];
  const S_OUT = [ [ -22, -45 ], [ 22, -45 ], [ 22, -30 ], [ 7, -30 ], [ 0, -37 ], [ -7, -30 ], [ -22, -30 ] ];
  const poleZ = new Group(), poleX = new Group(); g.add( poleZ, poleX );
  const addTo = ( grp, geo, m, cast = true ) => { const mesh = shadowed( new Mesh( own( geo ), m ), cast, true ); grp.add( mesh ); return mesh; };
  addTo( poleZ, poleGeometry( N_OUT, L ), mats.paintN ); addTo( poleZ, poleGeometry( S_OUT, L ), mats.paintS );
  // SGx: the same pole profiles turned onto the depth axis (N in front of the beam, S behind it), squeezed to the housing depth:
  // |y| 29..45 of the SGz profile -> depth 14.5..24 (a particle with its spin arrow stays inside |z| < 12), depth -> height x 1.5
  const toX = ( [ d, y ] ) => [ -Math.sign( y ) * ( 14.5 + ( Math.abs( y ) - 29 ) * 0.594 ), d * 1.5 ];
  const ghostN = own( mats.paintN.clone() ); ghostN.transparent = true; ghostN.opacity = 0.4; ghostN.depthWrite = false;
  const nX = addTo( poleX, poleGeometry( N_OUT.map( toX ), L ), ghostN, false ); nX.renderOrder = 5; nX.userData.noPick = true;
  addTo( poleX, poleGeometry( S_OUT.map( toX ), L ), mats.paintS );
  // pole letters on the faces that look at the viewer (N on the front pole, S on the beam face of the back pole, seen through N),
  // at the font size of PhET's own SG label (read from the sim's label node, in stage px); no readable size -> no letters
  const labelNode = kit.node( o.labelNode );
  const letterPx = labelFontPx( labelNode, kit.node( 'expArea' ) );
  if ( letterPx ) {
    const h = letterPx * 1.5; // labelDecal: the texture is 1.5 font sizes tall
    const nTag = labelDecal( T, col.surface, 'N', h, own ); nTag.mesh.position.set( -L / 2 + 6 + letterPx * 0.5, 33 - letterPx * 0.6, 25.6 ); poleX.add( nTag.mesh );
    // S sits a letter lower and two letters further along than N: from the 「돌려 보기」 start view (camera above and to the left) the
    // back pole's face shows about a letter higher and a letter further left than the front one, so an S level with N was cut by the
    // front pole's top face and one only lower hid behind the N (QA round 4)
    const sTag = labelDecal( T, col.surface, 'S', h, own ); sTag.mesh.position.set( -L / 2 + 10 + letterPx * 3.2, 33 - letterPx * 1.6, -13.5 ); poleX.add( sTag.mesh );
  }
  poleX.visible = false;
  // end plates with ports at the model's entrance (y = 0) and exits (y = +-H/4)
  add( plateGeometry( D, H, plateT, [ 0 ], PORT ), mats.steel, -W / 2 - PG - plateT, 0, 0 );
  add( plateGeometry( D, H, plateT, [ H / 4, -H / 4 ], PORT ), mats.steel, W / 2 + PG, 0, 0 );
  for ( const [ x, y ] of [ [ -W / 2 - PG - plateT, 0 ], [ W / 2 + PG + plateT, H / 4 ], [ W / 2 + PG + plateT, -H / 4 ] ] ) { // port rings
    const ring = add( new TorusGeometry( PORT, 1.6, 10, 36 ), mats.brushed, x, y, 0 ); ring.rotation.y = Math.PI / 2;
  }
  // glass front with a thin steel frame
  const glass = add( new BoxGeometry( W + 2 * ( plateT + PG ), H, 1.5 ), mats.glassFront, 0, 0, D / 2 + 1, false ); glass.renderOrder = 6; glass.userData.noPick = true;
  for ( const [ x, y, w, h ] of [ [ 0, H / 2 - 1.5, W + 2 * ( plateT + PG ), 3 ], [ 0, -H / 2 + 1.5, W + 2 * ( plateT + PG ), 3 ], [ -W / 2 - plateT - PG + 1.5, 0, 3, H ], [ W / 2 + plateT + PG - 1.5, 0, 3, H ] ] ) {
    add( new RoundedBoxGeometry( w, h, 4, 2, 1 ), mats.steel, x, y, D / 2 + 1.5 );
  }
  // label plate: the sim's own text (SG with subscript Z or X) on a dark tag
  const tag = add( new RoundedBoxGeometry( 40, 22, 2.4, 3, 1 ), mats.black, -W / 2 + 28, -H / 2 + 17, D / 2 + 2.9, false );
  const label = labelDecal( T, col.surface, '', 16, own );
  label.mesh.position.set( -W / 2 + 28, -H / 2 + 17, D / 2 + 4.3 ); g.add( label.mesh );
  // shadow catcher right behind the yoke
  shadowCatcher( own, g, W + 2 * ( plateT + PG ) + 60, H + 60, -D / 2 - 6, col, 10, -10 );
  return {
    group: g, poleZ, poleX,
    /** @param {boolean} zOriented - the model's SternGerlach.isZOrientedProperty */
    update( zOriented ) {
      poleZ.visible = zOriented !== false; poleX.visible = zOriented === false;
      const s = labelNode && labelNode.string; label.set( typeof s === 'string' ? s.replace( /<\/?b>/g, '' ) : '' );
    }
  };
}

export const NOZZLE = 15.3; // the 2D barrel (a square of W/5 turned by 45 degrees) sticks out of the body by its half diagonal

/**
 * Particle source housing: a box whose front plate has a bore, and a short nozzle tube that ends where the model emits (the exit
 * position, NOZZLE px in front of the body's right edge). The group's origin is the centre of the body rectangle (the 2D body path),
 * which is the model position minus NOZZLE / 2 (PhET centres body plus barrel on the position).
 */
export function buildSource( kit, ctx, parent ) {
  const { mats, own } = ctx;
  const g = new Group(); parent.add( g );
  const W = SOURCE.w, H = SOURCE.h, D = 56, PORT = 14, front = 6;
  const add = ( geo, m, x, y, z ) => { const mesh = shadowed( new Mesh( own( geo ), m ), true, true ); mesh.position.set( x, y, z ); g.add( mesh ); return mesh; };
  add( new RoundedBoxGeometry( W - front - 6, H, D, 5, 8 ), mats.brushed, -( front + 6 ) / 2, 0, 0 ); // the body ends 6 px behind the front plate: a cavity for the particle's start
  add( plateGeometry( D, H, front, [ 0 ], PORT ), mats.steel, W / 2 - front, 0, 0 );
  shadowCatcher( own, g, W + 70, H + 60, -D / 2 - 6, ctx.col, 10, -10 );
  const tube = add( new LatheGeometry( [ [ PORT, 0 ], [ PORT + 3, 0 ], [ PORT + 3, NOZZLE ], [ PORT, NOZZLE ], [ PORT, 0 ] ].map( ( [ r, a ] ) => new Vector2( r, a ) ), 40 ), mats.steel, W / 2, 0, 0 ); tube.rotation.z = -Math.PI / 2;
  return { group: g };
}

/** Instanced particles of the model (big balls with a spin arrow in single mode, small dots in continuous mode). */
export function buildParticles( kit, ctx, parent, particleMaterial ) {
  const { mats, own } = ctx;
  const big = kit.instances( own( new SphereGeometry( BALL, 20, 14 ) ), particleMaterial, 50 ); big.name = 'particles-single';
  const small = kit.instances( own( new SphereGeometry( 1.7, 6, 4 ) ), particleMaterial, 1250 ); small.name = 'particles-many';
  for ( const m of [ big, small ] ) { m.userData.noPick = true; shadowed( m, false, false ); parent.add( m ); }
  // spin arrow: shaft + head along +Y
  const shaft = new CylinderGeometry( 1.1, 1.1, 14, 8 ); shaft.translate( 0, 7, 0 );
  const head = new ConeGeometry( 3.4, 7, 12 ); head.translate( 0, 17.5, 0 );
  const arrowGeo = own( mergeGeometries( [ shaft, head ] ) );
  const arrows = kit.instances( arrowGeo, mats.black, 50 ); arrows.name = 'particles-spin'; arrows.userData.noPick = true; arrows.renderOrder = 4; parent.add( arrows );
  const m4 = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3( 1, 1, 1 ), up = new Vector3( 0, 1, 0 );
  return {
    big, small, arrows,
    /** @param {{ x: number, y: number, dx: number, dy: number, dz: number }[]} list - single particles (stage px, spin direction in stage axes) */
    setSingles( list ) {
      big.count = arrows.count = list.length;
      list.forEach( ( p, i ) => {
        m4.makeTranslation( p.x, p.y, 0 ); big.setMatrixAt( i, m4 );
        v.set( p.dx, p.dy, p.dz ); if ( v.lengthSq() < 1e-12 ) { v.set( 0, 1, 0 ); } v.normalize(); q.setFromUnitVectors( up, v );
        m4.compose( new Vector3( p.x - v.x * 9, p.y - v.y * 9, -v.z * 9 ), q, s ); arrows.setMatrixAt( i, m4 );
      } );
      big.instanceMatrix.needsUpdate = arrows.instanceMatrix.needsUpdate = true;
    },
    setMany( xs, ys, n ) {
      small.count = n;
      for ( let i = 0; i < n; i++ ) { m4.makeTranslation( xs[ i ], ys[ i ], 0 ); small.setMatrixAt( i, m4 ); }
      small.instanceMatrix.needsUpdate = true;
    }
  };
}
