// Test variant (faradays-law, KIT4 1b): the magnet is drawn as a small ball at the middle of PhET's bar picture, registered draggable
// with `pickArea: true`, so in 「고정」 the hidden 2D magnet takes presses on the ball's outline only, not on the whole bar picture.
import { Group, Mesh, SphereGeometry } from 'three';

export const BALL_RADIUS = 14;

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const ball = new Mesh( new SphereGeometry( BALL_RADIUS, 32, 16 ), kit.materials.metal );
    ball.position.set( b.centerX, b.centerY, 0 );
    group.add( ball );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', pickArea: true, value: () => kit.read( 'magnetX' ) } );
    return { update() {}, dispose() {} };
  }
};
