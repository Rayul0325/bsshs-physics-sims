// Test fixture (mutation): like the faradays-law fixture, plus a second box that follows the magnet but is NOT registered.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    group.add( new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal ) );
    group.children[ 0 ].position.set( b.centerX, b.centerY, 0 );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const ghost = new Mesh( new BoxGeometry( 20, 20, 20 ), kit.materials.rubber );
    ghost.position.set( b.centerX, b.centerY - 60, 0 );
    kit.follow( ghost, 'magnetBody' ); // moves with the model, never registered
    return { update() {}, dispose() {} };
  }
};
