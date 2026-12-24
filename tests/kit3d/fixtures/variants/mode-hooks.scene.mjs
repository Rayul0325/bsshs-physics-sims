// Test variant (faradays-law, KIT5 4b): the fixture's magnet box, kit.onMode( fn ) subscriptions recorded in window.__k5Modes
// ([ previous, mode ] per change), kit.requestFlat reachable as window.__k5RequestFlat, deactivate calls counted in window.__k5Deactivate.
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
    window.__k5Modes = [];
    window.__k5Deactivate = 0;
    window.__k5KitMode = () => kit.mode;
    window.__k5Hidden = () => kit.isHidden( kit.node( 'magnetBody' ) );
    const off = kit.onMode( ( m, prev ) => { window.__k5Modes.push( [ prev, m ] ); } );
    window.__k5Unsubscribe = off;
    window.__k5RequestFlat = on => kit.requestFlat( on );
    window.__k5Image = name => kit.image( name );
    return { update() {}, dispose() {}, deactivate() { window.__k5Deactivate++; } };
  }
};
