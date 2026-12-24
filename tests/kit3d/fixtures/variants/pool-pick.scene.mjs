// Test variant (charges-and-fields, KIT4 1d, 3d, 3e): charge balls; the test picks the behaviour with a marker row id in the truth's
// objects (the kit does not read those rows): 'k4-dragfn' = only positive charges are grabbable (per-element draggable), 'k4-info' = each
// instance's value is its 2D node's opacity as the SIM set it (pool update info), none = small balls, draggable, with pickArea.
import { Mesh, SphereGeometry } from 'three';

export default {
  create( kit ) {
    const has = id => ( kit.entry.objects || [] ).some( r => r.id === id );
    const mode = has( 'k4-info' ) ? 'info' : has( 'k4-dragfn' ) ? 'dragfn' : 'pick';
    const lastInfo = new Map();
    kit.pool( 'charges', {
      draggable: mode === 'dragfn' ? rec => rec.charge > 0 : true,
      pickArea: mode === 'pick',
      create: rec => new Mesh( new SphereGeometry( mode === 'pick' ? 6 : 12, 24, 16 ), kit.materials.physics( rec.charge > 0 ? 'positive' : 'negative' ) ),
      update: ( o, rec, info ) => { lastInfo.set( info.id, { opacity: info.opacity, visible: info.visible } ); },
      value: ( rec, info ) => ( mode === 'info' ? ( lastInfo.has( info.id ) ? lastInfo.get( info.id ).opacity : null ) : rec.charge )
    } );
    return { update() {}, dispose() { lastInfo.clear(); } };
  }
};
