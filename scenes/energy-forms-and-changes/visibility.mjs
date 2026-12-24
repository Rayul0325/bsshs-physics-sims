// energy-forms-and-changes: which energy chunks PhET shows at all. Pure functions (no three.js), so tests can import them. Not
// physics: they only decide what is drawn, exactly as PhET's own view does (energy-forms-and-changes 1.5 source, checked against
// the built HTML).

/**
 * How opaque PhET draws an energy chunk at depth z (m): EnergyChunkNode.updateTransparency fades a chunk only behind the drawing
 * plane (z < 0), linearly to nothing at 0.1 m; a chunk at z >= 0 is fully opaque.
 * @param {number} z
 * @returns {number} 0..1
 */
export function chunkFade( z ) {
  return z < 0 ? Math.max( ( 0.1 + z ) / 0.1, 0 ) : 1;
}

/**
 * Ids of the energy chunks PhET does not show because the element node that holds their EnergyChunkLayer is faded out (a
 * carousel element that is not the selected one: MoveFadeModelElementNode). `owners` lists, per element node id, the model's
 * chunk lists that node draws (records with an `id`); `shown( nodeId )` says whether that node is showing. A chunk in a list of
 * a shown node (also when a faded node lists it too, mid hand-over), or in no listed list, is not in the result.
 * @param {Array<{ node: string, lists: Array<Array<{ id: number }> | null> }>} owners
 * @param {( nodeId: string ) => boolean} shown
 * @returns {Set<number>}
 */
export function hiddenChunkIds( owners, shown ) {
  const out = new Set();
  const each = ( lists, fn ) => { for ( const list of lists ) { if ( Array.isArray( list ) ) { for ( const r of list ) { if ( r && r.id !== undefined ) { fn( r.id ); } } } } };
  const on = owners.map( o => !!shown( o.node ) );
  owners.forEach( ( o, i ) => { if ( !on[ i ] ) { each( o.lists, id => out.add( id ) ); } } );
  owners.forEach( ( o, i ) => { if ( on[ i ] ) { each( o.lists, id => out.delete( id ) ); } } );
  return out;
}
