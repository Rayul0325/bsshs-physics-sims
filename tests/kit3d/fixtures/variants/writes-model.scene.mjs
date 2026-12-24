// Test fixture (mutation): a scene that writes to the PhET model once, when the test arms it with window.__bsshsWrite (what the kit must never do).
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    group.add( new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal ) );
    group.children[ 0 ].position.set( b.centerX, b.centerY, 0 );
    kit.follow( group, 'magnetBody' );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], node: 'magnetBody', value: () => kit.read( 'magnetX' ) } );
    let armed = true;
    return { update() { if ( window.__bsshsWrite && armed ) { armed = false; const sim = window.phet.joist.sim; const sc = sim.screens.find( s => s !== sim.homeScreen ); const m = sc.model || sc._model; const old = m.magnet.positionProperty.value; m.magnet.positionProperty.value = new old.constructor( old.x + 1, old.y ); } }, dispose() {} };
  }
};
