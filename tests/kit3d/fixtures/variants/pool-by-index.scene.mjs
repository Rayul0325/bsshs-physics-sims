// Test fixture variant (charges-and-fields): the WRONG pool mapping on purpose. Each charge instance is placed on the drag layer's
// child with the same index as its model list element (child order is not list order: the layer also holds sensors and PhET moves a
// dragged node to the front). V13 must fail on it.
import { Mesh, SphereGeometry } from 'three';

export default {
  create( kit ) {
    const layer = kit.node( 'dragLayer' );
    const place = ( obj, info ) => {
      const c = layer.children[ info.index ];
      if ( !c ) { obj.visible = false; return; }
      const g = c.localToGlobalPoint( new c.translation.constructor( 0, 0 ) );
      obj.visible = true;
      obj.position.set( g.x - kit.view.W / 2, -( g.y - kit.view.H / 2 ), 0 );
    };
    kit.pool( 'charges', {
      draggable: true, follow: false,
      create: rec => new Mesh( new SphereGeometry( 12, 24, 16 ), kit.materials.physics( rec.charge > 0 ? 'positive' : 'negative' ) ),
      update: ( obj, rec, info ) => place( obj, info )
    } );
    kit.pool( 'sensors', { draggable: true, create: () => new Mesh( new SphereGeometry( 7, 20, 12 ), kit.materials.metal ) } );
    return { update() {}, dispose() {} };
  }
};
