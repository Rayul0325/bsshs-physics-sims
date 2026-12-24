// Test fixture (charges-and-fields, a real PhET sim): the charges and E-field sensors the user drags out of the bin are pools
// (one sphere per model element, following that element's own 2D node). Nothing else is drawn.
import { Group, Mesh, SphereGeometry } from 'three';
import { fieldAt } from './derive.mjs';

export default {
  create( kit ) {
    kit.pool( 'charges', {
      draggable: true,
      create: rec => new Mesh( new SphereGeometry( 12, 24, 16 ), kit.materials.physics( rec.charge > 0 ? 'positive' : 'negative' ) )
    } );
    if ( ( kit.entry.pools || [] ).some( p => p.id === 'sensors' ) ) { // a variant without sensors drops this pool from truth.json
      kit.pool( 'sensors', {
        draggable: true,
        create: () => new Mesh( new SphereGeometry( 7, 20, 12 ), kit.materials.metal ),
        value: rec => fieldAt( kit.read( 'charges' ), rec.positionProperty.x, rec.positionProperty.y ).x
      } );
    }
    // R2's plain form, only when the truth table asks for it (a variant): one object on the drag layer's plane that reports the SET of
    // charge places, in layer coordinates (the sim's model-view transform: x = 512 + 128 x, y = 309 - 128 y)
    if ( ( kit.entry.objects || [] ).some( r => r.id === 'cloud' ) ) {
      const cloud = kit.follow( new Group(), 'dragLayer' );
      kit.register( 'cloud', cloud, { points: () => ( kit.read( 'charges' ) || [] ).map( c => ( { x: 512 + 128 * c.positionProperty.x, y: 309 - 128 * c.positionProperty.y, z: 0 } ) ) } );
    }
    return { update() {}, dispose() {} };
  }
};
