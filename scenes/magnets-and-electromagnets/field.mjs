// Field-related parts shared by the screens: the grid of compass needles (read from PhET's FieldNode), the draggable compass and the bar magnet.
import {
  Group, Mesh, Color, Matrix4, Vector3, Quaternion, Euler, MeshStandardMaterial, MeshBasicMaterial, InstancedMesh, DynamicDrawUsage,
  ConeGeometry, TorusGeometry, CylinderGeometry, SphereGeometry, PlaneGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Z, L, canvasTexture, hex } from './env.mjs';

const NEEDLE = { length: 25, waist: 7 }; // CompassNeedleNode: length 25, waist = length * 7 / 25

/** A compass needle as two flattened cones (north +x, south -x), `length` tip to tip. */
function needleGeometries( length, thin = 0.34 ) {
  const h = length / 2, r = length * 7 / 25 / 2;
  const north = new ConeGeometry( r, h, 4 ); north.rotateZ( -Math.PI / 2 ); north.translate( h / 2, 0, 0 ); north.scale( 1, 1, thin );
  const south = new ConeGeometry( r, h, 4 ); south.rotateZ( Math.PI / 2 ); south.translate( -h / 2, 0, 0 ); south.scale( 1, 1, thin );
  return { north, south };
}

/**
 * The needle grid. Positions, angles and opacities come from the sprite instances of PhET's FieldNode (it calls Magnet.getFieldVector at
 * every grid point), so the 3D grid is the model's own: angle = rotation of the instance matrix, opacity = instance alpha (magnitude, FieldNode.normalizeMagnitude).
 * A needle's opacity is shown by blending its colour with the wall (instance colours cannot carry alpha).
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
  // PhET fades a weak needle into its black canvas; here the wall is light, so a faded needle would vanish into it. Weak needles fade
  // toward a grey a little darker than the wall instead, and keep at least a quarter of their colour (display only: the order of
  // opacities, PhET's FieldNode.normalizeMagnitude, is kept: shown = 0.25 + 0.75 * alpha).
  const bg = col.top.clone().lerp( col.bottom, 0.5 ).lerp( col.text, 0.28 );
  const mtx = new Matrix4(), q = new Quaternion(), e = new Euler(), v = new Vector3(), one = new Vector3( 1, 1, 1 ), c = new Color();
  const node = kit.node( fieldNodeId );
  let shown = 0;
  return {
    group,
    get count() { return shown; },
    update( visible ) {
      group.visible = visible;
      const list = node.spriteInstances || node._spriteInstances || [];
      const n = Math.min( list.length, max );
      for ( let i = 0; i < n; i++ ) {
        const s = list[ i ], m = s.matrix;
        const ang = Math.atan2( m.m10(), m.m00() );
        e.set( 0, 0, -ang ); q.setFromEuler( e ); v.set( s.position.x, -s.position.y, Z.needles );
        mtx.compose( v, q, one );
        north.setMatrixAt( i, mtx ); south.setMatrixAt( i, mtx );
        const a = 0.25 + 0.75 * Math.max( 0, Math.min( 1, s.alpha ) );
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
 * Draggable compass (PhET CompassNode: a ring of outer radius 40 with eight marks and a 55 px needle). It lies in the plane of the
 * screen behind the magnet, like in 2D. Needle angle, position and visibility are the model's (compass.needleAngleProperty, positionProperty, visibleProperty).
 */
export function createCompass( env ) {
  const { mat, col } = env;
  const g = new Group(); g.name = 'compass';
  env.mesh( new TorusGeometry( 35, 5, 16, 64 ), mat.chrome, g );
  env.mesh( new CylinderGeometry( 35, 35, 5, 48 ), mat.plasticLight, g ).rotation.x = Math.PI / 2;
  for ( let i = 0; i < 8; i++ ) {
    const a = i * Math.PI / 4, d = env.mesh( new CylinderGeometry( 2.4, 2.4, 2, 12 ), mat.dark, g, new Vector3( 35 * Math.cos( a ), 35 * Math.sin( a ), 3.6 ) );
    d.rotation.x = Math.PI / 2; d.castShadow = false;
  }
  const needle = new Group(); g.add( needle ); needle.position.z = 4;
  const ng = needleGeometries( 55, 0.2 );
  env.mesh( ng.north, mat.jacketRed, needle ).castShadow = false;
  env.mesh( ng.south, env.own( new MeshStandardMaterial( { color: col.surface, roughness: 0.4, metalness: 0.1 } ) ), needle ).castShadow = false;
  env.mesh( new SphereGeometry( 3.2, 16, 12 ), mat.chrome, needle ).castShadow = false;
  return {
    group: g,
    update( pos, angle, visible, z = Z.compass ) { g.visible = visible; g.position.set( pos.x, -pos.y, z ); needle.rotation.z = -angle; }
  };
}

const letterMaterial = ( env, ch ) => env.own( new MeshBasicMaterial( {
  map: canvasTexture( 128, 128, ( g, w, h ) => { g.fillStyle = hex( env.col.surface ); g.font = `700 100px ${env.T.fontStack}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText( ch, w / 2, h / 2 + 4 ); } ),
  transparent: true, depthWrite: false, toneMapped: false } ) );

/**
 * Bar magnet 250 x 50 (x 50 deep, a choice: the sim is planar) with the north half at +x, painted in the pole colours. `rotation` comes from the model.
 * `seeInside` turns the body translucent and shows the 14 needles that PhET draws inside (FieldInsideBarMagnetNode: 2 rows of 7, opacity = strength / max).
 */
export function createBarMagnet( env, size = { w: 250, h: 50, d: 50 } ) {
  const { mat, col } = env;
  const g = new Group(); g.name = 'magnet';
  const half = () => new RoundedBoxGeometry( size.w / 2 - 0.2, size.h, size.d, 5, 4 );
  const mats = [ mat.paintN.clone(), mat.paintS.clone() ];
  const poleN = env.mesh( half(), mats[ 0 ], g, new Vector3( size.w / 4, 0, 0 ) ), poleS = env.mesh( half(), mats[ 1 ], g, new Vector3( -size.w / 4, 0, 0 ) );
  for ( const [ ch, sx ] of [ [ 'N', 1 ], [ 'S', -1 ] ] ) {
    const dm = letterMaterial( env, ch );
    for ( const [ rot, pos ] of [ [ [ 0, 0, 0 ], [ sx * size.w / 4, 0, size.d / 2 + 0.15 ] ], [ [ 0, Math.PI, 0 ], [ sx * size.w / 4, 0, -size.d / 2 - 0.15 ] ] ] ) {
      const d = new Mesh( env.own( new PlaneGeometry( 40, 40 ) ), dm ); d.rotation.set( ...rot ); d.position.set( ...pos ); d.renderOrder = 4; d.userData.noPick = true; g.add( d );
    }
  }
  const inside = new Group(); g.add( inside ); inside.visible = false;
  const ng = needleGeometries( NEEDLE.length );
  const inN = new InstancedMesh( env.own( ng.north ), env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.4 } ) ), 14 );
  const inS = new InstancedMesh( env.own( ng.south ), env.own( new MeshStandardMaterial( { color: new Color( 1, 1, 1 ), roughness: 0.4 } ) ), 14 );
  { const m = new Matrix4(), xs = 6, ys = 12, w = NEEDLE.length, h = NEEDLE.length * 7 / 25;
    let i = 0;
    for ( let r = 0; r < 2; r++ ) { for ( let c = 0; c < 7; c++ ) { // GridBox 2 rows x 7 columns, spacing 6 / 12, centred on the bar
      m.makeTranslation( ( c - 3 ) * ( w + xs ), ( r === 0 ? 1 : -1 ) * ( h + ys ) / 2, 0 ); inN.setMatrixAt( i, m ); inS.setMatrixAt( i, m ); i++; } } }
  for ( const m of [ inN, inS ] ) { m.userData.noPick = true; m.castShadow = false; inside.add( m ); }
  const c = new Color();
  let seeThrough = false;
  return {
    group: g,
    update( pos, rotation, strengthShare, seeInside ) {
      g.position.set( pos.x, -pos.y, 0 ); g.rotation.z = -rotation;
      if ( seeInside !== seeThrough ) {
        seeThrough = seeInside;
        for ( const m of mats ) { m.transparent = seeInside; m.opacity = seeInside ? 0.3 : 1; m.depthWrite = !seeInside; m.needsUpdate = true; }
      }
      inside.visible = seeInside;
      if ( seeInside ) {
        const a = Math.max( 0.1, Math.min( 1, strengthShare ) );
        inN.material.color.copy( col.north ).lerp( col.surface, 1 - a ); inS.material.color.copy( col.rubber ).lerp( col.surface, 1 - a );
      }
    }
  };
}
