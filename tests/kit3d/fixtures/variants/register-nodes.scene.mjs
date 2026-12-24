// Test fixture (kit fixes): the faradays-law box as a grabbable object whose registration is steered by the truth screen entry:
//   entry.registerNodes  one node id or a list of ids the object is drawn from (default magnetBody)
//   entry.registerTwice  also registers the same group a second time (plain, with a value) and a mesh below it (plain): neither may take the
//                        object away from the grabbable registration in the id buffer (pickMap)
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    const cap = new Mesh( new BoxGeometry( 12, 12, 30 ), kit.materials.plastic );
    cap.position.set( b.centerX, b.centerY, 30 );
    group.add( cap );
    kit.follow( group, 'magnetBody' );
    const anchor = [ b.centerX, b.centerY, 0 ];
    kit.register( 'magnet', group, { anchor, draggable: true, node: kit.entry.registerNodes || 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    if ( kit.entry.registerTwice ) {
      kit.register( 'magnetValue', group, { anchor, value: () => kit.read( 'magnetX' ) } );
      kit.register( 'cap', cap, { anchor: [ b.centerX, b.centerY, 30 ] } );
    }
    return { update() {}, dispose() {} };
  }
};
