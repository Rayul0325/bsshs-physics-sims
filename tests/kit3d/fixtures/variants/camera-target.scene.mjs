// Test fixture (kit round 3): the faradays-law box; the scene reads kit.camera and steers the 「돌려 보기」 turn centre, the way the
// truth screen entry says: entry.targetMode "set" calls kit.setOrbitTarget( 90, -30 ), "direct" writes kit.view.targetX/targetY = 77/-11
// itself in update() while turning (the kit must leave a target the scene set alone).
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
    window.__fixtureCamera = { same: kit.camera === window.__bsshsKit.world.camera, type: kit.camera && kit.camera.type };
    if ( kit.entry.targetMode === 'set' ) { kit.setOrbitTarget( 90, -30 ); }
    return {
      update( k ) {
        window.__fixtureCamera.sameNow = k.camera === window.__bsshsKit.world.camera;
        if ( k.entry.targetMode === 'direct' ) { if ( k.mode === 'orbit' ) { k.view.targetX = 77; k.view.targetY = -11; } else { k.view.targetX = 0; k.view.targetY = 0; } }
      },
      dispose() {}
    };
  }
};
