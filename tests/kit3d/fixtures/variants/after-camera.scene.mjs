// Test variant (faradays-law, KIT8 2): the fixture's magnet box plus an `afterCamera( kit, dt )` hook. window.__k8Order records the kit
// frame's steps (update, after, render: the first render to the screen of a frame), window.__k8Cam the camera matrix each step saw, so a
// test can show afterCamera sees the camera the frame is drawn with. window.__k8Throw = true makes afterCamera throw once.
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
    window.__k8Order = [];
    window.__k8Cam = [];
    window.__k8Dt = [];
    // as the camera is (no updateMatrixWorld here: the kit has the frame's matrices in place before afterCamera; the renderer updates them
    // itself before drawing, so the render step sees the drawn camera either way)
    const camNow = () => [ ...kit.camera.matrixWorld.elements, ...kit.camera.matrixWorldInverse.elements, ...kit.camera.projectionMatrix.elements ].map( v => +v.toFixed( 5 ) ).join( ',' );
    const log = ( step, cam ) => { window.__k8Order.push( step ); window.__k8Cam.push( cam ); if ( window.__k8Order.length > 600 ) { window.__k8Order.splice( 0, 300 ); window.__k8Cam.splice( 0, 300 ); } };
    const before = kit.scene.onBeforeRender;
    kit.scene.onBeforeRender = function( renderer, scene, camera, target ) {
      before.call( this, renderer, scene, camera, target );
      if ( target === null && window.__k8Order[ window.__k8Order.length - 1 ] !== 'render' ) { log( 'render', camNow() ); }
    };
    return {
      update() { log( 'update', camNow() ); },
      afterCamera( k, dt ) {
        if ( window.__k8Throw ) { window.__k8Throw = false; throw new Error( 'k8 boom' ); }
        log( 'after', camNow() );
        window.__k8Dt.push( dt );
        window.__k8SameKit = k === kit;
      },
      dispose() { kit.scene.onBeforeRender = before; }
    };
  }
};
