// Test fixture (kit round 12, V13): the fixture scene plus a marker "magnetShown" that is hidden when the magnet moves and shows again
// at the next switch to 2D, the way PhET's geometric-optics shows the framed object's image only when its light rays have arrived
// (~0.9 s after the screen opens): something that changes WHILE V13 reads a state (scene report, then 2D, then back). Deterministic
// (no timer): V13 must take the read again until no visibility changes during it.
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const marker = new Group();
    kit.follow( marker, 'magnetBody' );
    kit.register( 'magnetShown', marker, { anchor: [ b.centerX, b.centerY, 0 ] } );
    let lastX = kit.read( 'magnetX' );
    kit.onMode( mode => { if ( mode === 'flat' ) { marker.visible = true; } } );
    return {
      update() {
        const x = kit.read( 'magnetX' );
        if ( x !== lastX ) { lastX = x; marker.visible = false; }
      },
      dispose() {}
    };
  }
};
