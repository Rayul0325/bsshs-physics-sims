// Test fixture (mutation): the box sits 30 px away from where the magnet is.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    group.add( new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal ) );
    group.children[ 0 ].position.set( b.centerX + 30, b.centerY, 0 );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX + 30, b.centerY, 0 ], node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    return { update() {}, dispose() {} };
  }
};
