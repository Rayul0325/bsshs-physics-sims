// Test fixture (kit round 3): two grabbable objects on faradays-law: the magnet (its hidden node is ABOVE the flip button in PhET's
// order) and a box that fills the flip button's bounds and is registered as grabbable through the flip button node. Where the magnet
// node lies over the flip button a press goes to the magnet, in 2D too: for the flip object V15 must count those cells as covered.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const box = ( nodeId, depth, material ) => {
      const b = kit.node( nodeId ).localBounds;
      const group = new Group();
      const mesh = new Mesh( new BoxGeometry( b.width, b.height, depth ), material );
      mesh.position.set( b.centerX, b.centerY, 0 );
      group.add( mesh );
      kit.follow( group, nodeId );
      return { group, anchor: [ b.centerX, b.centerY, 0 ] };
    };
    const magnet = box( 'magnetBody', 40, kit.materials.metal );
    kit.register( 'magnet', magnet.group, { anchor: magnet.anchor, draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const flip = box( 'flipButton', 4, kit.materials.plastic );
    kit.register( 'flip', flip.group, { anchor: flip.anchor, draggable: true, node: 'flipButton' } );
    return { update() {}, dispose() {} };
  }
};
