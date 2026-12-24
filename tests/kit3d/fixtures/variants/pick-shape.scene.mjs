// Test variant (faradays-law, KIT4 1c): the fixture's magnet box, and the scene's own outline for the hidden 2D magnet through
// kit.pickArea( nodeId, fn ): a triangle over the left half of PhET's bar picture (node-local polygon).
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody' } );
    const triangle = [ [ [ b.minX, b.minY ], [ b.centerX, b.centerY ], [ b.minX, b.maxY ] ] ]; // the same list every frame: no new area
    kit.pickArea( 'magnetBody', () => triangle );
    return { update() {}, dispose() {} };
  }
};
