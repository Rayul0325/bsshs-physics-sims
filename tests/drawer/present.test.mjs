// Presentation of the drawer (no browser): the optional drawer.json fields that decide what the 「지금 측정」 cards
// and the 「자세히」 section show, the pure helpers behind them (split, display value, typeset formulas), and the
// 14 real drawer.json files. The unit and conversion of an item are never presentation: they stay as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers.mjs';
import { validateDrawerJson, MAX_HINT_LENGTH } from '../../drawer/inject.mjs';
import '../../drawer/core.js';

const C = globalThis.BsshsDrawerCore;
const EXAM = JSON.parse( readFileSync( path.join( ROOT, 'data/exam-scope.json' ), 'utf8' ) ).ids;
const drawerJson = id => JSON.parse( readFileSync( path.join( ROOT, 'adapters', id, 'drawer.json' ), 'utf8' ) );

/** A minimal valid drawer.json with one change. */
function base( patch = {} ) {
  const dj = {
    simId: 'x', schemaVersion: 1,
    groups: [ { id: 'light', name: '빛' } ],
    measurements: [
      { key: 'wavelength', name: '파장', unit: 'nm', classUnit: { unit: 'm', factor: 1e-9 }, primary: true, order: 1, short: '빛의 파장', hint: '짧을수록 에너지가 큼', precision: 3, group: 'light' },
      { key: 'speed', name: '속력', unit: 'px/s', kind: 'screen' }
    ],
    graphs: [
      { id: 'a', title: '가', x: 'wavelength', y: 'speed', fit: null },
      { id: 'b', title: '나', x: 'speed', y: 'wavelength', fit: 'linear' }
    ]
  };
  return { ...dj, ...patch };
}
const withItem = ( i, patch ) => base( { measurements: base().measurements.map( ( m, k ) => ( k === i ? { ...m, ...patch } : m ) ) } );

test( 'validateDrawerJson accepts the presentation fields', () => {
  assert.deepEqual( validateDrawerJson( base(), 'x' ), [] );
} );

test( 'validateDrawerJson rejects every malformed presentation field (each guard on its own)', () => {
  const bad = ( dj, re ) => assert.match( validateDrawerJson( dj, 'x' ).join( '|' ), re );
  bad( withItem( 0, { primary: 'yes' } ), /primary must be true or false/ );
  bad( withItem( 0, { order: 0 } ), /order must be an integer/ );
  bad( withItem( 1, { order: 2 } ), /order only makes sense with primary/ );
  bad( withItem( 0, { precision: 0 } ), /precision must be an integer from 1 to 8/ );
  bad( withItem( 0, { precision: 9 } ), /precision must be an integer from 1 to 8/ );
  bad( withItem( 0, { short: 'wavelength' } ), /short must be Korean/ );
  bad( withItem( 0, { hint: 'x'.repeat( MAX_HINT_LENGTH + 1 ) } ), /hint must be one short Korean line/ );
  bad( withItem( 0, { hint: 'only english' } ), /hint must be one short Korean line/ );
  bad( withItem( 1, { kind: 'debug' } ), /kind must be one of/ );
  bad( withItem( 0, { group: 'missing' } ), /group "missing" is not listed in groups/ );
  bad( base( { groups: [ { id: 'light', name: '빛' }, { id: 'light', name: '또' } ] } ), /duplicate id/ );
  bad( base( { groups: [ { id: 'Bad Id', name: '빛' } ] } ), /id must be letters, digits and hyphens/ );
  bad( base( { groups: [ { id: 'light', name: 'light' } ] } ), /name must be Korean/ );
  bad( base( { measurements: base().measurements.map( m => ( { ...m, primary: true, order: 1 } ) ) } ), /different order numbers/ );
  bad( withItem( 0, { colour: 'blue' } ), /unexpected field colour/ );
} );

test( 'splitMeasurements: ordered primaries, declared order otherwise, groups in groups order, the rest last', () => {
  const M = [
    { key: 'a', name: 'ㄱ' }, { key: 'b', name: 'ㄴ', primary: true, order: 2 }, { key: 'c', name: 'ㄷ', group: 'g2' },
    { key: 'd', name: 'ㄹ', primary: true, order: 1 }, { key: 'e', name: 'ㅁ', group: 'g1' }, { key: 'f', name: 'ㅂ', primary: true }, { key: 'g', name: 'ㅅ', group: 'nope' }
  ];
  const r = C.splitMeasurements( M, [ { id: 'g1', name: '하나' }, { id: 'g2', name: '둘' }, { id: 'unused', name: '빈' } ] );
  assert.deepEqual( r.primary.map( m => m.key ), [ 'd', 'b', 'f' ], 'ordered ones first, an unordered one after them' );
  assert.deepEqual( r.groups.map( g => [ g.id, g.items.map( m => m.key ) ] ), [ [ 'g1', [ 'e' ] ], [ 'g2', [ 'c' ] ], [ '', [ 'a', 'g' ] ] ] );
  assert.equal( r.groups.at( -1 ).name, C.UNGROUPED_NAME );
  // nothing marked: the first DEFAULT_PRIMARY_COUNT items are the cards (older drawer.json files keep working)
  const plain = C.splitMeasurements( Array.from( { length: 7 }, ( _, i ) => ( { key: `k${i}`, name: 'ㄱ' } ) ), [] );
  assert.deepEqual( plain.primary.map( m => m.key ), [ 'k0', 'k1', 'k2', 'k3' ] );
  assert.equal( plain.groups[ 0 ].items.length, 3 );
} );

test( 'displayValue: sim unit first, class unit second, real minus sign, precision, a dash without a value', () => {
  const m = { unit: 'nm', classUnit: { unit: 'm', factor: 1e-9 }, precision: 3 };
  assert.deepEqual( C.displayValue( m, 400.123 ), { text: '400', unit: 'nm', classText: '4×10⁻⁷', classUnit: 'm' } );
  assert.equal( C.displayValue( { unit: '°' }, -12.5 ).text, '−12.5' );
  assert.equal( C.displayValue( { unit: '' }, -0.06276 ).text, '−0.06276' );
  assert.deepEqual( C.displayValue( m, null ), { text: '–', unit: '', classText: null, classUnit: null } );
  assert.equal( C.formatNumber( 1234.5678 ), '1235', 'default stays 4 significant digits' );
  assert.equal( C.formatNumber( 1234.5678, 2 ), '1200' );
  assert.equal( C.formatNumber( 6.62607e-34, 3 ), '6.63×10⁻³⁴' );
  assert.equal( C.formatNumber( 5, 99 ), '5', 'an out-of-range precision falls back to the default' );
} );

test( 'typeset: fractions, scripts, text, greek, cases; a macro it does not know throws (the card then shows the plain expr)', () => {
  const t = C.typeset( String.raw`\frac{1}{a} + x_{1}^{2}` );
  assert.deepEqual( t.map( n => n.k ), [ 'frac', 'n', 'ss' ] );
  assert.deepEqual( t[ 2 ].sub.map( n => n.s ), [ '1' ] );
  assert.deepEqual( t[ 2 ].sup.map( n => n.s ), [ '2' ] );
  const g = C.typeset( String.raw`\theta_B = \Delta\lambda` );
  assert.deepEqual( g.filter( n => n.k === 'v' ).map( n => n.upright ?? false ), [ true, false ], 'capital greek (Δ) is upright, small greek (λ) is italic; θ_B is one script node' );
  assert.equal( g[ 0 ].k, 'ss' );
  assert.equal( C.typeset( String.raw`\mathcal{E}` )[ 0 ].s, 'ℰ' );
  assert.equal( C.typeset( 'θ_r' )[ 0 ].k, 'ss', 'a symbol written with an underscore' );
  assert.equal( C.typeset( String.raw`\begin{cases} a & b \\ c & d \end{cases}` )[ 0 ].rows.length, 2 );
  assert.deepEqual( C.typeset( String.raw`a - b` ).map( n => n.s ), [ 'a', '−', 'b' ], 'spaces vanish, a hyphen becomes a minus sign' );
  for ( const bad of [ String.raw`\unknownmacro{x}`, '^2', String.raw`\frac{1}`, String.raw`x^{1}^{2}`, String.raw`\begin{matrix} a \end{matrix}` ] ) {
    assert.throws( () => C.typeset( bad ), /typeset:/, bad );
  }
} );

test( 'typeset understands every tex field of every lessons file (84 formulas today)', () => {
  let n = 0;
  const failed = [];
  for ( const f of readdirSync( path.join( ROOT, 'data/lessons' ) ).filter( x => x.endsWith( '.json' ) ) ) {
    for ( const formula of JSON.parse( readFileSync( path.join( ROOT, 'data/lessons', f ), 'utf8' ) ).formulas ) {
      n++;
      try { assert.ok( C.typeset( formula.tex ).length > 0 ); }
      catch ( e ) { failed.push( `${f} ${formula.key}: ${e.message}` ); }
    }
  }
  assert.ok( n >= 80, `${n} formulas` );
  assert.deepEqual( failed, [] );
} );

test( 'the 14 real drawer.json files: valid, 3 to 6 cards, every card short + hint, honest kinds, sensible groups', () => {
  const problems = [];
  for ( const id of EXAM ) {
    const dj = drawerJson( id );
    problems.push( ...validateDrawerJson( dj, id ).map( p => `${id}: ${p}` ) );
    const { primary, groups } = C.splitMeasurements( dj.measurements, dj.groups );
    if ( primary.length < 3 || primary.length > 6 ) { problems.push( `${id}: ${primary.length} cards` ); }
    for ( const m of primary ) {
      if ( !m.primary ) { problems.push( `${id}: ${m.key} is a card only by default; mark the cards` ); }
      if ( !m.short && m.name.length > 14 ) { problems.push( `${id}: card ${m.key} needs a short name` ); }
      if ( !m.hint ) { problems.push( `${id}: card ${m.key} needs a hint` ); }
    }
    // raw or diagnostic quantities say what they are
    for ( const m of dj.measurements ) {
      if ( /모델 값/.test( m.name ) && m.kind !== 'model' ) { problems.push( `${id}: ${m.key} is called a model value but has no kind` ); }
      if ( m.unit === 'px/s' && m.kind !== 'screen' ) { problems.push( `${id}: ${m.key} is in screen pixels but has no kind` ); }
    }
    const grouped = groups.flatMap( g => g.items ).length;
    if ( grouped + primary.length !== dj.measurements.length ) { problems.push( `${id}: ${grouped} + ${primary.length} ≠ ${dj.measurements.length}` ); }
    if ( dj.measurements.length > 6 && groups.some( g => g.id === '' ) ) { problems.push( `${id}: items without a group` ); }
  }
  assert.deepEqual( problems, [] );
} );
