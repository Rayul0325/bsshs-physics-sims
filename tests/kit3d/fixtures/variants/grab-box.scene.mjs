// Test fixture (kit round 6, V15 hitbox grabArea "phet-bounds"): the fixture magnet box, and the magnet's hidden PhET node gets a mouse /
// touch area 40 px wider than its art on every side, the way PhET makes a whole box grabbable on purpose (keplers-laws CueingArrowsNode).
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const node = kit.node( 'magnetBody' ), b = node.localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const area = b.dilated( 40 );
    node.mouseArea = area; node.touchArea = area; // view state of the test page only
    return { update() {}, dispose() {} };
  }
};
