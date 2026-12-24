// Test fixture (mutation): the scene draws the box but never registers it with kit.register.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    group.add( new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal ) );
    group.children[ 0 ].position.set( b.centerX, b.centerY, 0 );
    kit.follow( group, 'magnetBody' );
    return { update() {}, dispose() {} };
  }
};
