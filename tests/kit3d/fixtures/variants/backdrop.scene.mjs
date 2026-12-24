// Test variant (faradays-law, KIT14 3): the fixture's magnet box inside a studio backdrop like the scenes' (a BackSide sphere of radius
// 9000 around the world origin, one flat colour). window.__k14Cam records the camera's far plane and its distance from the origin each
// frame, so a test can show the far plane reaches the back of the sphere on a short display (568x320).
import { BackSide, BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    const sky = new Mesh( new SphereGeometry( 9000, 32, 24 ), new MeshBasicMaterial( { color: kit.materials.metal.color, side: BackSide, toneMapped: false, depthWrite: false } ) );
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true;
    kit.add( sky );
    return {
      afterCamera() { const c = kit.camera; window.__k14Cam = { far: c.far, dist: c.position.length(), persp: !!c.isPerspectiveCamera }; }
    };
  }
};
