// Test fixture (mutation): the scene never registers its object and does not follow the PhET node either (a fixed box), so
// only the "scene reports no object" row problem can see that truth.json promises an object that is not there.
import { BoxGeometry, Mesh } from 'three';

export default {
  create( kit ) {
    const box = new Mesh( new BoxGeometry( 80, 40, 40 ), kit.materials.metal );
    box.position.set( 0, 0, 0 );
    kit.add( box );
    return { update() {}, dispose() {} };
  }
};
