// A Bloch sphere as a 3D object that follows PhET's (hidden) BlochSphereNode. The state vector, angle guides and
// projections are built in the sphere's own (model) frame, x y z = the Bloch axes, and the whole frame is turned by the
// exact rotation blochToView() (derive.mjs) so that with the fixed camera it looks like PhET's picture (+Z up, +Y right,
// +X toward the viewer, yaw 20 deg, pitch 10 deg) and in 「돌려 보기」 it is a real 3D ball.
import {
  Group, Mesh, Line, Vector3, Quaternion, Matrix4, SphereGeometry, TorusGeometry, CylinderGeometry, ConeGeometry, BufferGeometry,
  Float32BufferAttribute, LineDashedMaterial, MeshPhysicalMaterial
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blochVector, blochToView } from './derive.mjs';
import { frame, labelSprite, shadowed } from './common.mjs';

export const R = 100; // sphere radius in BlochSphereNode units (BlochSphereNode.sphereRadius)

/** True when the node and all its ancestors are visible. @param {any} n */
export const nodeShown = n => { for ( let a = n; a; a = a.parents && a.parents[ 0 ] ) { if ( !a.visible ) { return false; } } return true; };

/** @param {any} n @returns {string} the string a scenery Text/RichText shows right now */
const textOf = n => { const s = n && n.string; return typeof s === 'string' ? s.replace( /<\/?b>/g, '' ) : ''; };

const rotationOfView = () => {
  const cx = blochToView( { x: 1, y: 0, z: 0 } ), cy = blochToView( { x: 0, y: 1, z: 0 } ), cz = blochToView( { x: 0, y: 0, z: 1 } );
  return new Matrix4().set( cx.right, cy.right, cz.right, 0, cx.up, cy.up, cz.up, 0, cx.toward, cy.toward, cz.toward, 0, 0, 0, 0, 1 );
};

/**
 * @param {any} kit
 * @param {{ T: any, col: any, mats: any, own: (o: any) => any }} ctx
 * @param {{ id: string, node: string, polar: string, az: string, arrow?: string, labels?: Record<string, string>,
 *           indicators?: boolean, vec?: number, projections?: { x: string, z: string, gate: string }, axis?: { polar: string, az: string, label?: string },
 *           shown?: () => boolean, ball?: boolean }} o
 */
export function buildBloch( kit, ctx, o ) {
  const { T, col, mats, own } = ctx;
  const { root, stage } = frame( kit, o.node );
  root.name = o.id;
  const sphere = new Group(); sphere.name = `${o.id}-sphere`; stage.add( sphere );
  const rig = new Group(); rig.matrixAutoUpdate = false; rig.matrix.copy( rotationOfView() ); rig.matrixWorldNeedsUpdate = true; sphere.add( rig );
  const vs = o.vec || 1;

  // glass ball (two shells so the inside reads through it)
  const ballGeo = own( new SphereGeometry( R, 64, 48 ) );
  const back = new Mesh( ballGeo, mats.glassBack ), front = new Mesh( ballGeo, mats.glassFront );
  back.renderOrder = 8; front.renderOrder = 9; back.userData.noPick = front.userData.noPick = false;
  sphere.add( back, front );

  // painted great circles and axis rods (equator, XZ and YZ meridians)
  const lineMat = own( new MeshPhysicalMaterial( { color: col.text, transparent: true, opacity: 0.55, roughness: 0.6, metalness: 0, depthWrite: false } ) );
  const ringGeo = own( new TorusGeometry( R, 0.7, 8, 120 ) );
  const equator = new Mesh( ringGeo, lineMat );                       // lies in the XY plane
  const merXZ = new Mesh( ringGeo, lineMat ); merXZ.rotation.x = Math.PI / 2;
  const merYZ = new Mesh( ringGeo, lineMat ); merYZ.rotation.y = Math.PI / 2;
  for ( const m of [ equator, merXZ, merYZ ] ) { m.userData.noPick = true; m.renderOrder = 7; rig.add( m ); }
  const rodGeo = own( new CylinderGeometry( 0.9, 0.9, 2 * R + 14, 12 ) ), coneGeo = own( new ConeGeometry( 3.2, 9, 14 ) );
  const rodMat = own( new MeshPhysicalMaterial( { color: col.text, transparent: true, opacity: 0.75, roughness: 0.5, metalness: 0, depthWrite: false } ) );
  const axes = [ [ new Vector3( 1, 0, 0 ) ], [ new Vector3( 0, 1, 0 ) ], [ new Vector3( 0, 0, 1 ) ] ];
  for ( const [ d ] of axes ) {
    const q = new Quaternion().setFromUnitVectors( new Vector3( 0, 1, 0 ), d );
    const rod = new Mesh( rodGeo, rodMat ); rod.quaternion.copy( q ); rod.position.copy( d.clone().multiplyScalar( 3.5 ) ); rod.renderOrder = 7; rod.userData.noPick = true;
    const tip = new Mesh( coneGeo, rodMat ); tip.quaternion.copy( q ); tip.position.copy( d.clone().multiplyScalar( R + 9 ) ); tip.renderOrder = 7; tip.userData.noPick = true;
    rig.add( rod, tip );
  }

  // measurement axis (the basis chosen in the sim, read from the model): a thin DASHED line through the whole sphere with an equal
  // ring at each end, so it reads as an axis and not as a second state vector (that one is the solid dark arrow with a head), and,
  // when `o.axis.label` names the sim's own caption node (「스핀 측정 축」), that caption at the line's - end
  let axisMarker = null, axisLabel = null;
  if ( o.axis ) {
    axisMarker = new Group(); axisMarker.visible = false; rig.add( axisMarker );
    const m = own( new MeshPhysicalMaterial( { color: col.accent, roughness: 0.35, metalness: 0.1, clearcoat: 0.6, transparent: true, opacity: 0.9, depthWrite: false } ) );
    const DASH = 7, GAP = 5, dashes = [];
    for ( let y = -R; y + DASH <= R + 0.01; y += DASH + GAP ) { const d = new CylinderGeometry( 1.25, 1.25, DASH, 10 ); d.translate( 0, y + DASH / 2, 0 ); dashes.push( d ); }
    const bar = new Mesh( own( mergeGeometries( dashes ) ), m ); bar.renderOrder = 7; bar.userData.noPick = true;
    dashes.forEach( d => d.dispose() );
    const ringGeo = own( new TorusGeometry( 4.2, 1.1, 8, 24 ) );
    for ( const y of [ R, -R ] ) { const ring = new Mesh( ringGeo, m ); ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.renderOrder = 7; ring.userData.noPick = true; axisMarker.add( ring ); }
    axisMarker.add( bar );
    if ( o.axis.label ) {
      const node = kit.node( o.axis.label );
      const L = labelSprite( T, col.accent, textOf( node ), 22 * ( o.labelScale || 1 ), own );
      L.sprite.position.set( 0, -( R + 20 ), 0 ); axisMarker.add( L.sprite );
      axisLabel = { ...L, node };
    }
  }

  // state vector: dark glossy arrow from the centre to the surface, built along +Z of its own group and turned to the Bloch vector
  const arrow = new Group(); arrow.name = `${o.id}-vector`; rig.add( arrow );
  const shaftLen = R - 14;
  const shaft = shadowed( new Mesh( own( new CylinderGeometry( 1.6 * vs, 1.6 * vs, shaftLen, 16 ) ), mats.black ), true, false );
  shaft.rotation.x = Math.PI / 2; shaft.position.z = shaftLen / 2; shaft.renderOrder = 10;
  const head = shadowed( new Mesh( own( new ConeGeometry( 5.5 * vs, 14, 20 ) ), mats.black ), true, false );
  head.rotation.x = Math.PI / 2; head.position.z = R - 7; head.renderOrder = 10;
  arrow.add( shaft, head );

  // dashed guides (polar arc, projection on the equator plane, drop line) and component projections (spin screen)
  const dashMat = own( new LineDashedMaterial( { color: col.text, transparent: true, opacity: 0.7, dashSize: 3, gapSize: 3 } ) );
  const makeLine = ( n, mat = dashMat ) => {
    const g = own( new BufferGeometry() ); g.setAttribute( 'position', new Float32BufferAttribute( new Float32Array( n * 3 ), 3 ) );
    const l = new Line( g, mat ); l.frustumCulled = false; l.userData.noPick = true; l.renderOrder = 11; rig.add( l ); return l;
  };
  const setLine = ( line, pts ) => {
    const p = line.geometry.attributes.position;
    for ( let i = 0; i < p.count; i++ ) { const q = pts[ Math.min( i, pts.length - 1 ) ]; p.setXYZ( i, q.x, q.y, q.z ); }
    p.needsUpdate = true; line.computeLineDistances(); line.geometry.setDrawRange( 0, pts.length );
  };
  const ARC = 28;
  const arc = o.indicators ? makeLine( ARC + 1 ) : null, proj = o.indicators ? makeLine( 2 ) : null, drop = o.indicators ? makeLine( 2 ) : null;
  let projX = null, projZ = null;
  if ( o.projections ) {
    const mx = own( new LineDashedMaterial( { color: col.positive, dashSize: 3, gapSize: 2 } ) ), mz = own( new LineDashedMaterial( { color: col.negative, dashSize: 3, gapSize: 2 } ) );
    projX = makeLine( 2, mx ); projZ = makeLine( 2, mz );
  }

  // labels (strings are read from the sim's own text nodes, so the terms are the sim's)
  const labelNodes = o.labels || {};
  const labels = {};
  const place = { x: [ R + 6, 0, 0 ], y: [ 0, R + 6, 0 ], z: [ 0, 0, R + 4 ], up: [ 0, 0, R + 26 ], down: [ 0, 0, -( R + 26 ) ] };
  const anchorOf = { x: [ -0.1, 0.9 ], y: [ -0.1, 0.1 ], z: [ 1.1, 0.4 ], up: [ 0.5, 0.5 ], down: [ 0.5, 0.5 ] }; // sprite anchors: keep +Z left of its axis, +X below-right
  for ( const [ key, nodeId ] of Object.entries( labelNodes ) ) {
    if ( key === 'title' ) { continue; }
    const sc = ( ( key === 'up' || key === 'down' ) ? 22 : 17 ) * ( o.labelScale || 1 ), L = labelSprite( T, col.text, textOf( kit.node( nodeId ) ) || key, sc, own );
    L.sprite.position.set( ...place[ key ] ); L.sprite.center.set( ...anchorOf[ key ] ); rig.add( L.sprite ); labels[ key ] = { ...L, node: kit.node( nodeId ) };
  }
  if ( labelNodes.title ) {
    const L = labelSprite( T, col.text, textOf( kit.node( labelNodes.title ) ) || '', 24, own );
    L.sprite.position.set( 0, R + 56, 0 ); sphere.add( L.sprite ); labels.title = { ...L, node: kit.node( labelNodes.title ) };
  }

  const arrowNode = o.arrow ? kit.node( o.arrow ) : null;
  const q = new Quaternion(), zAxis = new Vector3( 0, 0, 1 );
  const api = {
    root, sphere, arrow,
    /** z component (Bloch axes) of the drawn arrow, from the mesh itself (V14 trend). */
    drawnZ: () => zAxis.clone().applyQuaternion( arrow.quaternion ).z,
    update( k ) {
      const shown = ( !o.shown || o.shown() );
      sphere.visible = shown;
      const polar = k.read( o.polar ), az = k.read( o.az );
      const v = blochVector( polar, az );
      const dir = new Vector3( v.x, v.y, v.z );
      arrow.quaternion.copy( q.setFromUnitVectors( zAxis, dir ) ); // kept current even while the sphere is hidden
      if ( !shown ) { return; }
      arrow.visible = arrowNode ? nodeShown( arrowNode ) : true;
      if ( axisMarker ) {
        const ap = k.read( o.axis.polar ), aa = k.read( o.axis.az ), ad = blochVector( ap, aa );
        axisMarker.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), new Vector3( ad.x, ad.y, ad.z ) );
        axisMarker.visible = true;
        if ( axisLabel ) { axisLabel.set( textOf( axisLabel.node ) ); }
      }
      if ( o.indicators ) {
        const has = Math.abs( Math.sin( 2 * polar ) ) > 1e-5;
        arc.visible = proj.visible = drop.visible = has && arrow.visible;
        if ( has ) {
          const pts = [];
          for ( let i = 0; i <= ARC; i++ ) { const a = polar * i / ARC; pts.push( new Vector3( R / 2 * Math.sin( a ) * Math.cos( az ), R / 2 * Math.sin( a ) * Math.sin( az ), R / 2 * Math.cos( a ) ) ); }
          setLine( arc, pts );
          const p0 = new Vector3( R * v.x, R * v.y, 0 );
          setLine( proj, [ new Vector3(), p0 ] ); setLine( drop, [ p0, new Vector3( R * v.x, R * v.y, R * v.z ) ] );
        }
      }
      if ( projX ) {
        const custom = !!k.read( o.projections.gate );
        projX.visible = custom && !!k.read( o.projections.x ) && Math.abs( v.x ) > 1e-5;
        projZ.visible = custom && !!k.read( o.projections.z ) && Math.abs( v.z ) > 1e-5;
        setLine( projX, [ new Vector3(), new Vector3( R * v.x, 0, 0 ) ] ); setLine( projZ, [ new Vector3(), new Vector3( 0, 0, R * v.z ) ] );
      }
      for ( const l of Object.values( labels ) ) { l.set( textOf( l.node ) || '' ); l.sprite.visible = l.node.visible; }
    }
  };
  return api;
}
