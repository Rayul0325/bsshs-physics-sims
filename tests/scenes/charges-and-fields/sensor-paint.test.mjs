// The sensor colour tracker of scenes/charges-and-fields/sensor-paint.mjs: the 2D subtree of a sensor node is walked once per node
// (not per frame), the colour is re-read only when PhET replaces the circle's fill (the profile Property changed: projector mode),
// and a node whose circle is not there yet is looked at again only when its children change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSensorPaint, findCircle } from '../../../scenes/charges-and-fields/sensor-paint.mjs';

const color = css => ( { toCSS: () => css } );
const circle = fill => ( { _radius: 7, fill, children: [] } );
const node = ( ...children ) => ( { children } );
/** A sensor node as PhET builds it: an arrow path, the circle, two text labels. */
const sensor = fill => node( { fill: color( 'rgb(255,0,0)' ), children: [] }, circle( fill ), { _text: '8 V/m', children: [] }, { _text: '7 도', children: [] } );

test( 'findCircle: the first filled Circle below the node, breadth-first, null without one', () => {
  const c = circle( color( 'rgb(255,255,0)' ) );
  assert.equal( findCircle( node( node( { fill: color( 'x' ), children: [] } ), node( c ) ) ), c );
  assert.equal( findCircle( node( node(), { _text: 't', children: [] } ) ), null );
  assert.equal( findCircle( null ), null );
} );

test( 'one walk per node over many frames; the colour is reported once and re-read only when the fill object is replaced', () => {
  const paints = [];
  const sp = makeSensorPaint( { onPaint: css => paints.push( css ) } );
  const yellow = color( 'rgb(255,255,0)' );
  const a = sensor( yellow ), b = sensor( yellow ), icon = node( node( circle( yellow ) ), { _text: '센서', children: [] } );
  for ( let frame = 0; frame < 1000; frame++ ) { sp.sync( a ); sp.sync( b ); sp.sync( icon ); }
  assert.equal( sp.stats.walks, 3, 'three nodes, three walks, not one per frame' );
  assert.equal( sp.stats.reads, 3, 'each node\'s fill read once' );
  assert.deepEqual( paints, [ 'rgb(255,255,0)' ], 'the same colour on every node is reported once' );
  // projector mode: PhET links the circle's fill to the profile Property, so the fill OBJECT is replaced on every node
  const dark = color( 'rgb(120,120,0)' );
  for ( const n of [ a, b ] ) { findCircle( n ).fill = dark; }
  findCircle( icon ).fill = dark;
  for ( let frame = 0; frame < 100; frame++ ) { sp.sync( a ); sp.sync( b ); sp.sync( icon ); }
  assert.equal( sp.stats.walks, 3, 'no new walk for a colour change' );
  assert.equal( sp.stats.reads, 6, 'one re-read per node for the replaced fill' );
  assert.deepEqual( paints, [ 'rgb(255,255,0)', 'rgb(120,120,0)' ] );
  assert.equal( sp.paint(), 'rgb(120,120,0)' );
  // a fill replaced by an equal colour (PhET re-applies the same profile): read, but not reported again
  findCircle( a ).fill = color( 'rgb(120,120,0)' );
  sp.sync( a );
  assert.equal( sp.stats.reads, 7 );
  assert.deepEqual( paints, [ 'rgb(255,255,0)', 'rgb(120,120,0)' ] );
} );

test( 'a node without a circle is walked again only when its children change; a Property-valued fill is unwrapped', () => {
  const paints = [];
  const sp = makeSensorPaint( { onPaint: css => paints.push( css ) } );
  const late = node( { _text: 'label', children: [] } );
  for ( let frame = 0; frame < 50; frame++ ) { sp.sync( late ); }
  assert.equal( sp.stats.walks, 1, 'a miss is cached' );
  const prop = { link: () => {}, value: color( 'rgb(0,200,0)' ) };
  late.children.push( circle( prop ) );
  for ( let frame = 0; frame < 50; frame++ ) { sp.sync( late ); }
  assert.equal( sp.stats.walks, 2, 'walked again once the children changed' );
  assert.deepEqual( paints, [ 'rgb(0,200,0)' ] );
  sp.sync( null ); // tolerated
  assert.equal( sp.stats.walks, 2 );
} );

// QA round 5: in the projector profile PhET's sensor circle has a black outline (electricFieldSensorCircleStroke: default
// rgb(128,120,133), projector black, lineWidth 1) that the 3D ball lacked. The tracker reports the outline the circle is stroked with.
test( 'onStroke: the circle outline (colour and line width) is reported once per change; no stroke or a transparent one is null', () => {
  const strokes = [];
  const sp = makeSensorPaint( { onPaint: () => {}, onStroke: ( css, lw ) => strokes.push( [ css, lw ] ) } );
  const yellow = color( 'rgb(255,255,0)' );
  const a = sensor( yellow ), b = sensor( yellow );
  const ca = findCircle( a ), cb = findCircle( b );
  ca.stroke = color( 'rgb(128,120,133)' ); cb.stroke = color( 'rgb(128,120,133)' );
  for ( let frame = 0; frame < 200; frame++ ) { sp.sync( a ); sp.sync( b ); }
  assert.deepEqual( strokes, [ [ 'rgb(128,120,133)', 1 ] ], 'default profile: grey, line width 1 (scenery default), reported once' );
  assert.equal( sp.stats.strokeReads, 2, 'one read per node, not per frame' );
  // projector: PhET replaces the stroke object on every sensor
  ca.stroke = color( 'rgb(0,0,0)' ); cb.stroke = color( 'rgb(0,0,0)' );
  for ( let frame = 0; frame < 50; frame++ ) { sp.sync( a ); sp.sync( b ); }
  assert.deepEqual( strokes.at( -1 ), [ 'rgb(0,0,0)', 1 ] );
  assert.equal( strokes.length, 2 );
  assert.equal( sp.stroke(), 'rgb(0,0,0)|1' );
  // a node's own line width is used
  ca.lineWidth = 2; sp.sync( a );
  assert.deepEqual( strokes.at( -1 ), [ 'rgb(0,0,0)', 2 ] );
  // no outline: null stroke, transparent, alpha 0, or line width 0
  for ( const [ st, lw ] of [ [ null, 1 ], [ 'transparent', 1 ], [ { toCSS: () => 'rgba(0,0,0,0)', a: 0 }, 1 ], [ color( 'rgb(0,0,0)' ), 0 ] ] ) {
    ca.stroke = st; ca.lineWidth = lw; sp.sync( a );
    assert.deepEqual( strokes.at( -1 ), [ null, 0 ], `no visible outline for ${JSON.stringify( st )} / ${lw}` );
    ca.stroke = color( 'rgb(0,0,0)' ); ca.lineWidth = 1; sp.sync( a );
  }
} );

test( 'without onStroke the tracker behaves as before (no stroke reads)', () => {
  const sp = makeSensorPaint( { onPaint: () => {} } );
  const a = sensor( color( 'rgb(255,255,0)' ) ); findCircle( a ).stroke = color( 'rgb(0,0,0)' );
  for ( let frame = 0; frame < 10; frame++ ) { sp.sync( a ); }
  assert.equal( sp.stats.strokeReads, 0 );
  assert.equal( sp.stats.reads, 1 );
} );
