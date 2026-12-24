// kit3d/runtime/sim.mjs without a browser: screen detection on both joist generations, node resolution, the read-only
// model reader and the hide list (three modes + visible), on small fake scenery objects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeScreenIndex, simScreens, resolveNode, makeReader, makeHider } from '../../kit3d/runtime/sim.mjs';

const prop = value => ( { value } );
/** A scenery-like node. */
function node( opts = {}, children = [] ) { const n = { children, opacity: 1, visible: true, _inputListeners: [], ...opts }; return n; }

test( 'activeScreenIndex: new joist (selectedScreenProperty) and old joist (showHomeScreenProperty + screenIndexProperty)', () => {
  const a = { model: 1 }, b = { model: 2 }, home = { home: true };
  const neu = { homeScreen: home, screens: [ home, a, b ], simScreens: [ a, b ], selectedScreenProperty: prop( home ) };
  assert.equal( activeScreenIndex( neu ), null );
  neu.selectedScreenProperty.value = b;
  assert.equal( activeScreenIndex( neu ), 1 );
  const old = { homeScreen: home, screens: [ a, b ], showHomeScreenProperty: prop( true ), screenIndexProperty: prop( 1 ) };
  assert.equal( activeScreenIndex( old ), null );
  old.showHomeScreenProperty.value = false;
  assert.equal( activeScreenIndex( old ), 1 );
  assert.deepEqual( simScreens( old ), [ a, b ] );
  const single = { screens: [ a ] };
  assert.equal( activeScreenIndex( single ), 0, 'a one-screen sim has no home' );
  const older = { homeScreen: home, screens: [ a, b ], screenProperty: prop( a ), showHomeScreenProperty: prop( false ) };
  assert.equal( activeScreenIndex( older ), 0 );
} );

test( 'resolveNode follows child indices and refuses a node that no longer looks like the one found at development time', () => {
  const leaf = node( { _image: {} } );
  const root = node( {}, [ node(), node( {}, [ leaf, node() ] ) ] );
  assert.equal( resolveNode( root, { path: [ 1, 0 ] } ), leaf );
  assert.equal( resolveNode( root, { path: [ 1, 0 ], sig: { kind: 'image', children: 0 } } ), leaf );
  assert.equal( resolveNode( root, { path: [ 1, 0 ], sig: { kind: 'shape' } } ), null );
  assert.equal( resolveNode( root, { path: [ 1 ], sig: { children: 3 } } ), null );
  assert.equal( resolveNode( root, { path: [ 5 ] } ), null );
} );

test( 'resolveNode: a Circle or Line matches its recorded kind whether or not its lazily built shape exists yet (V15 home-back 2026-11-12)', () => {
  // scenery builds a Circle's / Line's `_shape` on the first read of `shape` and keeps it; truth.json recorded "node" before that
  const circle = node( { _radius: 5, _shape: null } ), line = node( { _x1: 0, _shape: null } );
  const path = node( { _shape: null } ); // a plain Path: its shape is set by the sim, never lazily
  const root = node( {}, [ circle, line, path ] );
  for ( const [ i, n ] of [ [ 0, circle ], [ 1, line ] ] ) {
    assert.equal( resolveNode( root, { path: [ i ], sig: { kind: 'node', children: 0 } } ), n, 'not built yet, recorded node' );
    n._shape = {}; // something read `shape` (the drawer's obstacle walk did, 2026-11-12)
    assert.equal( resolveNode( root, { path: [ i ], sig: { kind: 'node', children: 0 } } ), n, 'built since, recorded node: still the same node' );
    assert.equal( resolveNode( root, { path: [ i ], sig: { kind: 'shape', children: 0 } } ), n, 'built, recorded shape' );
    n._shape = null;
    assert.equal( resolveNode( root, { path: [ i ], sig: { kind: 'shape', children: 0 } } ), n, 'recorded shape, not built on this page' );
    assert.equal( resolveNode( root, { path: [ i ], sig: { kind: 'text' } } ), null, 'any other kind is still refused' );
  }
  assert.equal( resolveNode( root, { path: [ 2 ], sig: { kind: 'node' } } ), path );
  path._shape = {};
  assert.equal( resolveNode( root, { path: [ 2 ], sig: { kind: 'node' } } ), null, 'a plain Path that gained a shape is a different node' );
  assert.equal( resolveNode( root, { path: [ 0 ], sig: { kind: 'node', children: 1 } } ), null, 'the child count still decides' );
} );

test( 'makeReader: plain property paths only, plain values out, never a live object; unresolved paths are reported', () => {
  const model = { magnet: { positionProperty: prop( { x: 3, y: 4, extra: () => 1 } ) }, n: prop( 7 ), list: [ prop( 9 ) ], s: prop( 'a' ), o: prop( { deep: 1 } ), nan: prop( NaN ) };
  const r = makeReader( model, { x: 'magnet.positionProperty.value.x', pos: 'magnet.positionProperty.value', n: 'n.value', l: 'list[0].value', s: 's.value', o: 'o.value', nan: 'nan.value', gone: 'missing.value' } );
  assert.equal( r.read( 'x' ), 3 );
  assert.deepEqual( r.read( 'pos' ), { x: 3, y: 4 }, 'a vector comes out as a plain copy, never the live object' );
  assert.equal( r.read( 'n' ), 7 );
  assert.equal( r.read( 'l' ), 9 );
  assert.equal( r.read( 's' ), 'a' );
  assert.equal( r.read( 'o' ), null );
  assert.equal( r.read( 'nan' ), null );
  assert.deepEqual( r.unresolved(), [ 'gone' ] );
  assert.throws( () => r.read( 'nope' ), /unknown model read/ );
  const v = makeReader( { p: prop( { x: 1, y: 2 } ) }, { p: 'p.value' } );
  const out = v.read( 'p' ); out.x = 99;
  assert.equal( v.read( 'p' ).x, 1, 'a copy: writing to it never reaches the model' );
  for ( const bad of [ 'a.b()', 'a.b(c)', 'a;b', 'a.b = 1', '1a', 'a..b', 'constructor.constructor("x")()' ] ) {
    assert.throws( () => makeReader( model, { bad } ), /not a plain property path/, bad );
  }
} );

test( 'makeHider: opacity and layer hide (still pickable), visible hides, children keeps listeners and text, restore undoes all', () => {
  const art = node();
  const layer = node();
  const canvas = node();
  const text = node( { _string: 'label' } );
  const button = node( { _inputListeners: [ {} ] } );
  const drawing = node();
  const panel = node( {}, [ drawing, text, node( {}, [ button, node() ] ) ] );
  const h = makeHider( [ { node: art, mode: 'opacity' }, { node: layer, mode: 'layer' }, { node: canvas, mode: 'visible' }, { node: panel, mode: 'children' } ] );
  h.apply();
  assert.equal( art.opacity, 0 ); assert.equal( art.visible, true, 'opacity 0 keeps the node (and its listeners) alive' );
  assert.equal( layer.opacity, 0 );
  assert.equal( canvas.visible, false ); assert.equal( canvas.opacity, 1 );
  assert.equal( drawing.opacity, 0, 'a plain drawing child is hidden' );
  assert.equal( text.opacity, 1, 'text stays' );
  assert.equal( button.opacity, 1, 'a node with an input listener stays' );
  assert.equal( panel.children[ 2 ].children[ 1 ].opacity, 0, 'a plain sibling of the button is hidden' );
  assert.ok( h.count >= 5 );
  assert.equal( h.wasVisible( canvas ), true );
  h.restore();
  for ( const n of [ art, layer, canvas, drawing, text, button, panel.children[ 2 ].children[ 1 ] ] ) { assert.equal( n.opacity, 1 ); assert.equal( n.visible, true ); }
  assert.equal( h.count, 0 );
} );

test( 'a node that rewrites its own opacity is hidden through its parent (the apply loop re-asserts opacity 0)', () => {
  const self = node();
  const parent = node( {}, [ self ] );
  const h = makeHider( [ { node: parent, mode: 'opacity' } ] );
  h.apply();
  parent.opacity = 1; // the sim rewrites it
  h.apply();
  assert.equal( parent.opacity, 0 );
} );
