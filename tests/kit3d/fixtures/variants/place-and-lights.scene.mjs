// Test fixture (kit fixes, accessors): kit.place( obj, node, { z } ), kit.lights / kit.renderer / kit.scene.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.place( group, 'magnetBody', { z: 50 } );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    window.__fixtureKit = { group, lights: Object.keys( kit.lights ), key: kit.lights.key.isDirectionalLight, renderer: kit.renderer.isWebGLRenderer !== undefined || typeof kit.renderer.render === 'function', scene: kit.scene.isScene };
    return { update() {}, dispose() {} };
  }
};
