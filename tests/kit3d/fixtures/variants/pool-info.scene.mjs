// Test fixture (kit round 3, charges-and-fields): the charges pool, whose update() records what the kit tells it about each instance:
// info.node (the element's paired 2D node) and info.order (that node's index among the parent's children, PhET's drawing order).
import { Mesh, SphereGeometry } from 'three';

export default {
  create( kit ) {
    window.__poolInfo = {};
    kit.pool( 'charges', {
      draggable: true,
      create: ( rec, info ) => { window.__poolInfo[ info.id ] = { createdWithNode: !!info.node }; return new Mesh( new SphereGeometry( 12, 24, 16 ), kit.materials.physics( rec.charge > 0 ? 'positive' : 'negative' ) ); },
      update: ( obj, rec, info ) => {
        const layer = kit.node( 'dragLayer' );
        window.__poolInfo[ info.id ] = { ...window.__poolInfo[ info.id ], order: info.order, nodeIsChild: !!info.node && layer.children.indexOf( info.node ) === info.order, holdsElement: !!info.node && info.node.modelElement !== undefined };
      }
    } );
    return { update() {}, dispose() {} };
  }
};
