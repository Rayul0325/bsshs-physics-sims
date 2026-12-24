// Test variant (faradays-law, KIT8 3): the fixture's magnet box (registered "magnet") plus an unregistered solid block 140 px to its left
// (world units), and the kit's id render handed to the test: window.__k8Kit = kit (idRender, idAt), window.__k8Mesh the magnet mesh,
// window.__k8Block the block; window.__k8Throw = true makes update() throw once (the kit tears the screen down). In afterCamera the scene asks idAt at the magnet's anchor as THIS frame's camera shows it (window.__k8AtMagnet);
// window.__k8IdCams records the projection of each id pass.
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    const block = new Mesh( new BoxGeometry( 60, 60, 40 ), kit.materials.plastic );
    block.position.set( b.centerX - 140, b.centerY, 0 );
    group.add( block );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', box, { anchor: [ 0, 0, 0 ], draggable: true, node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    window.__k8Kit = kit;
    window.__k8Mesh = box;
    window.__k8Block = block;
    window.__k8AtMagnet = [];
    const p = new Vector3();
    // the camera of every id pass (a render into a target): window.__k8IdCams[ n ] = { proj, view, w, h }
    window.__k8IdCams = [];
    const before = kit.scene.onBeforeRender;
    kit.scene.onBeforeRender = function( renderer, scene, camera, target ) {
      before.call( this, renderer, scene, camera, target );
      if ( target ) { window.__k8IdCams.push( { proj: camera.projectionMatrix.elements.slice(), inv: camera.matrixWorldInverse.elements.slice(), w: target.width, h: target.height } ); }
    };
    return {
      update() { if ( window.__k8Throw ) { window.__k8Throw = false; throw new Error( 'k8 teardown' ); } },
      afterCamera( k ) {
        // the magnet's centre on screen with this frame's camera, and what the id render sees there
        box.getWorldPosition( p ).project( k.camera );
        const v = k.view, x = v.left + ( p.x + 1 ) / 2 * v.W, y = v.top + ( 1 - p.y ) / 2 * v.H;
        window.__k8AtMagnet.push( k.idAt( x, y ) );
        if ( window.__k8AtMagnet.length > 200 ) { window.__k8AtMagnet.splice( 0, 100 ); }
      },
      dispose() { kit.scene.onBeforeRender = before; }
    };
  }
};
