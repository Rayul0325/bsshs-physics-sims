// Test fixture: uses the instancing and line-batch helpers of the kit.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    group.add( new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal ) );
    group.children[ 0 ].position.set( b.centerX, b.centerY, 0 );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const dots = kit.instances( new BoxGeometry( 4, 4, 4 ), kit.materials.physics( 'electron' ), 50 );
    for ( let i = 0; i < 20; i++ ) { kit.setInstance( dots, i, i * 8 - 80, 100, 10 ); }
    dots.count = 20;
    kit.add( dots );
    const lines = kit.lineBatch( 30, kit.tokens.physics.copper );
    kit.add( lines.object );
    return { update() { lines.begin(); for ( let i = 0; i < 10; i++ ) { lines.segment( i * 10, 0, 0, i * 10 + 5, 20, 0 ); } lines.end(); }, dispose() {} };
  }
};
