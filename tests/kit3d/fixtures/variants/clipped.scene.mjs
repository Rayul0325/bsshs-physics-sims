// Test variant (faradays-law, KIT4 13): the fixture's magnet box, clipped by a material plane at the box's middle (only its left half
// is drawn), the way projectile-motion draws a trajectory up to the projectile. The pick map must show only the drawn half.
import { BoxGeometry, Group, Mesh, Plane, Vector3 } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const plane = new Plane( new Vector3( -1, 0, 0 ), 0 );
    const mat = kit.materials.metal.clone();
    mat.clippingPlanes = [ plane ];
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), mat );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody' } );
    const was = kit.renderer.localClippingEnabled;
    kit.renderer.localClippingEnabled = true;
    const v = new Vector3();
    return {
      update() { box.updateMatrixWorld( true ); box.getWorldPosition( v ); plane.constant = v.x; },
      dispose() { kit.renderer.localClippingEnabled = was; mat.dispose(); }
    };
  }
};
