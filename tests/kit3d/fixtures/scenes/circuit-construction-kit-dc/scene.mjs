// Test fixture: one fixed box, no model access (checks the plumbing: transparency, canvas, screens, home).
import { BoxGeometry, Mesh } from 'three';

export default {
  create( kit ) {
    const box = new Mesh( new BoxGeometry( 120, 120, 80 ), kit.materials.plastic );
    box.position.set( 0, 0, 0 );
    kit.add( box );
    kit.register( 'box', box, { anchor: [ 0, 0, 0 ] } );
    return { update() { box.rotation.y = 0.4; }, dispose() {} };
  }
};
