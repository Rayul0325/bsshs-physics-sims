// Field-related parts of the magnet-and-compass scene (adapted from scenes/faradays-electromagnetic-lab/field.mjs, copied, not
// imported): the grid of compass needles (read from PhET's FieldNode), the draggable compass and the bar magnet.
import {
  Group, Mesh, Color, Matrix4, Vector3, Quaternion, Euler, MeshStandardMaterial, MeshBasicMaterial, InstancedMesh, DynamicDrawUsage,
  ConeGeometry, TorusGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Z, canvasTexture, hex } from './env.mjs';

const NEEDLE = { length: 25 }; // CompassNeedleNode default: length 25, waist = length * 7 / 25

/** A compass needle as two flattened cones (north +x, south -x), `length` tip to tip, waist length * 7 / 25 (CompassNeedleNode). */
function needleGeometries( length, thin = 0.34 ) {
  const h = length / 2, r = length * 7 / 25 / 2;
  const north = new ConeGeometry( r, h, 4 ); north.rotateZ( -Math.PI / 2 ); north.translate( h / 2, 0, 0 ); north.scale( 1, 1, thin );
  const south = new ConeGeometry( r, h, 4 ); south.rotateZ( Math.PI / 2 ); south.translate( -h / 2, 0, 0 ); south.scale( 1, 1, thin );
  return { north, south };
}

/**
 * The needle grid. Positions, angles and opacities come from the sprite instances of PhET's FieldNode (it calls Magnet.getFieldVector
 * at every grid point, 40 px apart), so the 3D grid is the model's own in-plane field: angle = rotation of the instance matrix,
 * opacity = instance alpha (FieldNode.normalizeMagnitude). A needle's opacity is shown by blending its colour with the wall.
 */
export function createNeedleField( env, fieldNodeId, max = 3000 ) {
  const { kit, col } = env;
  const g = needleGeometries( NEEDLE.length );
  const mN = env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.45, metalness: 0.2 } ) );
  const mS = env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.45, metalness: 0.2 } ) );
  const north = new InstancedMesh( env.own( g.north ), mN, max ), south = new InstancedMesh( env.own( g.south ), mS, max );
  const group = new Group(); group.name = 'needleField';
  for ( const m of [ north, south ] ) { m.frustumCulled = false; m.instanceMatrix.setUsage( DynamicDrawUsage ); m.count = 0; m.userData.noPick = true; m.receiveShadow = false; group.add( m ); }
  env.flat.add( group );
  const bg = col.top.clone().lerp( col.bottom, 0.5 );
  const mtx = new Matrix4(), q = new Quaternion(), e = new Euler(), v = new Vector3(), one = new Vector3( 1, 1, 1 ), c = new Color();
  const node = kit.node( fieldNodeId );
  let shown = 0;
  return {
    group,
    get count() { return shown; },
    update( visible ) {
      group.visible = visible;
      if ( !visible ) { return; }
      const list = node.spriteInstances || node._spriteInstances || [];
      const n = Math.min( list.length, max );
      for ( let i = 0; i < n; i++ ) {
        const s = list[ i ], m = s.matrix;
        const ang = Math.atan2( m.m10(), m.m00() );
        e.set( 0, 0, -ang ); q.setFromEuler( e ); v.set( s.position.x, -s.position.y, Z.needles );
        mtx.compose( v, q, one );
        north.setMatrixAt( i, mtx ); south.setMatrixAt( i, mtx );
        const a = Math.max( 0.06, Math.min( 1, s.alpha ) );
        north.setColorAt( i, c.copy( col.north ).lerp( bg, 1 - a ) );
        south.setColorAt( i, c.copy( col.rubber ).lerp( bg, 1 - a ) );
      }
      shown = n;
      north.count = south.count = n;
      north.instanceMatrix.needsUpdate = south.instanceMatrix.needsUpdate = true;
      if ( north.instanceColor ) { north.instanceColor.needsUpdate = south.instanceColor.needsUpdate = true; }
    }
  };
}

/**
 * Draggable compass (PhET CompassNode: a ring of outer radius 40 with eight marks and a 55 px needle) under a glass cover. It lies in
 * the plane of the screen in its lane behind the magnet (Z.compass, half depth Z.compassHalf). Needle angle, position and visibility
 * are the model's (compass.needleAngleProperty, positionProperty, visibleProperty).
 */
export function createCompass( env ) {
  const { mat } = env;
  const g = new Group(); g.name = 'compass';
  env.mesh( new TorusGeometry( 35, 5, 16, 64 ), mat.chrome, g );                                       // bezel, z -5 .. 5
  env.mesh( new CylinderGeometry( 35, 35, 5, 48 ), mat.plasticLight, g ).rotation.x = Math.PI / 2;    // dial, z -2.5 .. 2.5
  for ( let i = 0; i < 8; i++ ) {
    const a = i * Math.PI / 4, d = env.mesh( new CylinderGeometry( 2.4, 2.4, 2, 12 ), mat.dark, g, new Vector3( 30 * Math.cos( a ), 30 * Math.sin( a ), 3 ) );
    d.rotation.x = Math.PI / 2; d.castShadow = false;
  }
  const needle = new Group(); g.add( needle ); needle.position.z = 4.2;
  const ng = needleGeometries( 55, 0.2 );
  env.mesh( ng.north, mat.jacketRed, needle ).castShadow = false;
  env.mesh( ng.south, mat.needleWhite, needle ).castShadow = false;
  env.mesh( new SphereGeometry( 3, 16, 12 ), mat.brass, needle ).castShadow = false;                  // pivot cap
  const cover = new Mesh( env.own( new CylinderGeometry( 33.5, 33.5, 0.8, 48 ) ), mat.glass );           // glass, z 7 .. 7.8 (inside the half depth 8)
  cover.rotation.x = Math.PI / 2; cover.position.z = 7.4; cover.renderOrder = 3; cover.userData.noPick = true; g.add( cover );
  return {
    group: g,
    update( pos, angle, visible ) { g.visible = visible; g.position.set( pos.x, -pos.y, Z.compass ); needle.rotation.z = -angle; }
  };
}

const letterMaterial = ( env, ch ) => env.own( new MeshBasicMaterial( {
  map: canvasTexture( 128, 128, ( g, w, h ) => { g.fillStyle = hex( env.col.surface ); g.font = `700 100px ${env.T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( ch, w / 2, h / 2 + 4 ); } ),
  transparent: true, depthWrite: false, toneMapped: false } ) );

/**
 * Bar magnet 250 x 50 (BarMagnet size; 50 deep, a choice: the sim is planar) with the north half at +x, painted in the pole colours.
 * Position and rotation come from the model. `seeInside` turns the body translucent and shows the 14 needles that PhET draws inside
 * (FieldInsideBarMagnetNode: 2 rows of 7, all pointing to the north pole). Their centres are read from PhET's own node at start, so they
 * sit exactly where the 2D needles are; their shade is `share` = strength / strength max (the 2D node's opacity, derive.mjs).
 * @param {any} insideNode - PhET FieldInsideBarMagnetNode (child of the magnet node; its children are the 14 needle nodes)
 */
export function createBarMagnet( env, insideNode, size = { w: 250, h: 50, d: 2 * Z.magnetHalf } ) {
  const { mat, col } = env;
  const g = new Group(); g.name = 'magnet';
  const half = () => new RoundedBoxGeometry( size.w / 2 - 0.2, size.h, size.d, 5, 4 );
  const mats = [ mat.paintN.clone(), mat.paintS.clone() ];
  for ( const m of mats ) { env.own( m ); }
  env.mesh( half(), mats[ 0 ], g, new Vector3( size.w / 4, 0, 0 ) );
  env.mesh( half(), mats[ 1 ], g, new Vector3( -size.w / 4, 0, 0 ) );
  for ( const [ ch, sx ] of [ [ 'N', 1 ], [ 'S', -1 ] ] ) {
    const dm = letterMaterial( env, ch );
    for ( const [ rot, pos ] of [ [ [ 0, 0, 0 ], [ sx * 99, 0, size.d / 2 + 0.15 ] ], [ [ 0, Math.PI, 0 ], [ sx * 99, 0, -size.d / 2 - 0.15 ] ] ] ) {
      const d = new Mesh( env.own( new PlaneGeometry( 40, 40 ) ), dm ); d.rotation.set( ...rot ); d.position.set( ...pos ); d.renderOrder = 4; d.userData.noPick = true; g.add( d );
    }
  }
  // the 14 inner needles, at the centres of PhET's needle nodes (magnet-node coordinates, y down -> y up)
  const inside = new Group(); inside.name = 'insideNeedles'; g.add( inside ); inside.visible = false;
  const ng = needleGeometries( NEEDLE.length );
  const kids = insideNode.children;
  const inN = new InstancedMesh( env.own( ng.north ), env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.4 } ) ), kids.length );
  const inS = new InstancedMesh( env.own( ng.south ), env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.4 } ) ), kids.length );
  {
    const m = new Matrix4();
    kids.forEach( ( k, i ) => {
      const c = insideNode.localToParentPoint( k.center );
      m.makeTranslation( c.x, -c.y, 0 ); inN.setMatrixAt( i, m ); inS.setMatrixAt( i, m );
    } );
  }
  for ( const m of [ inN, inS ] ) { m.userData.noPick = true; m.castShadow = false; inside.add( m ); }
  let seeThrough = false;
  return {
    group: g,
    inside,
    update( pos, rotation, share, seeInside ) {
      g.position.set( pos.x, -pos.y, 0 ); g.rotation.z = -rotation;
      if ( seeInside !== seeThrough ) {
        seeThrough = seeInside;
        for ( const m of mats ) { m.transparent = seeInside; m.opacity = seeInside ? 0.3 : 1; m.depthWrite = !seeInside; m.needsUpdate = true; }
      }
      inside.visible = seeInside;
      if ( seeInside ) {
        const a = Math.max( 0.06, Math.min( 1, share ) );
        inN.material.color.copy( col.north ).lerp( col.surface, 1 - a ); inS.material.color.copy( col.rubber ).lerp( col.surface, 1 - a );
      }
    }
  };
}
