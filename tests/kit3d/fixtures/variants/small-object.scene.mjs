// Test fixture (KIT15 3, V15 no-cover `objects[].minCover`): the magnet registered as a SMALL object, a few css px across at the magnet
// body's centre (a far planet of gravity-and-orbits), so that under a kit box it covers less than the default 64 px².
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const dot = new Mesh( new BoxGeometry( 2.5, 2.5, 2.5 ), kit.materials.metal );
    dot.position.set( b.centerX, b.centerY, 0 );
    group.add( dot );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    return { update() {}, dispose() {} };
  }
};
