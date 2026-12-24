// Test variant (faradays-law, KIT7 4b): the magnet is drawn as five thin wires (1.2 css px tall, 3.75 css px apart, so each sits at
// another quarter-cell phase of the 3 px outline grid) across PhET's bar picture, registered draggable with `pickArea: true`: in 「고정」
// a press on any wire grabs it. One sample per 3 px cell misses at least two of them.
import { BoxGeometry, Group, Mesh } from 'three';

/** In css px of the display (the layout scale is read from the node at create time). */
export const WIRE = Object.freeze( { count: 5, heightPx: 1.2, gapPx: 3.75 } );

export default {
  create( kit ) {
    const n = kit.node( 'magnetBody' ), b = n.localBounds, scale = n.localToGlobalBounds( b ).width / b.width;
    const group = new Group();
    for ( let k = 0; k < WIRE.count; k++ ) {
      const wire = new Mesh( new BoxGeometry( b.width * 0.8, WIRE.heightPx / scale, 2 ), kit.materials.metal );
      wire.position.set( b.centerX, b.centerY + ( k - 2 ) * WIRE.gapPx / scale, 0 );
      group.add( wire );
    }
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', pickArea: true, value: () => kit.read( 'magnetX' ) } );
    return { update() {}, dispose() {} };
  }
};
