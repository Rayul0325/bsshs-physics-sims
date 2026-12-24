// Test variant (faradays-law, KIT4 7a, 4c): the fixture's magnet box, a `deactivate` hook that counts its calls (window.__k4Deactivate),
// and, when the truth has viewPaths, the magnet's value is the view value `layoutW` (kit.read of a viewPaths name).
import { BoxGeometry, Group, Mesh } from 'three';

export default {
  create( kit ) {
    const b = kit.node( 'magnetBody' ).localBounds;
    const group = new Group();
    const box = new Mesh( new BoxGeometry( b.width, b.height, 40 ), kit.materials.metal );
    box.position.set( b.centerX, b.centerY, 0 );
    group.add( box );
    kit.follow( group, 'magnetBody' );
    const fromView = !!( kit.entry.viewPaths && kit.entry.viewPaths.layoutW );
    kit.register( 'magnet', group, { anchor: [ b.centerX, b.centerY, 0 ], draggable: true, node: 'magnetBody', value: () => ( fromView ? kit.read( 'layoutW' ) : kit.read( 'magnetX' ) ) } );
    window.__k4Deactivate = 0;
    return { update() {}, dispose() {}, deactivate() { window.__k4Deactivate++; } };
  }
};
