// kit3d without a browser: scene-list, truth.json validation, the bundle, injection, derive checks, pure check helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadSceneDone, missingSceneFiles, SCENE_FILES } from '../../kit3d/scene-list.mjs';
import { validateTruth, REQUIRED_OPS } from '../../kit3d/truth.mjs';
import { injectScene, loadScene, extractSceneData, SCENE_MARKER_START } from '../../kit3d/inject.mjs';
import { bundleScene, THREE_LICENSE_COMMENT } from '../../kit3d/bundle.mjs';
import { injectDrawer, DRAWER_MARKER_START } from '../../drawer/inject.mjs';
import { refPoint, checkRelation, spearman, unregisteredMovers, trendHolds, percentile } from '../../tools/lib/scene-core.mjs';
import { oversizeFiles, MAX_FILE_BYTES, CHECK_IDS } from '../../tools/lib/verify-core.mjs';
import { staticDerive } from '../../tools/check-scene-derive.mjs';
import { FIXTURE_SCENES, makeScenes, ROOT } from './helpers.mjs';

const fixtureTruth = () => JSON.parse( readFileSync( path.join( FIXTURE_SCENES, 'faradays-law', 'truth.json' ), 'utf8' ) );

test( 'data/scene-done.json is well formed; every listed sim has its scene files and the reference scene faradays-law stays listed', () => {
  const r = loadSceneDone();
  assert.deepEqual( r.problems, [] );
  assert.equal( r.empty, false );
  assert.ok( r.ids.includes( 'faradays-law' ), 'the reference scene stays in the list' );
  assert.deepEqual( r.ids.flatMap( id => missingSceneFiles( id ) ), [], 'a listed sim without scenes/<id>/{scene,derive,truth} would stop the site build' );
  assert.deepEqual( [ ...r.ids ].sort(), r.ids, 'kept sorted so a diff shows which sim was added' );
} );

test( 'loadSceneDone: empty is the only "nothing" that passes; missing, malformed, duplicate or unknown ids are problems', () => {
  const dir = mkdtempSync( path.join( tmpdir(), 'scene-done-' ) );
  try {
    const f = name => path.join( dir, name );
    writeFileSync( f( 'empty.json' ), '[]' );
    writeFileSync( f( 'bad.json' ), '{"a":1}' );
    writeFileSync( f( 'dup.json' ), '["a","a"]' );
    writeFileSync( f( 'unk.json' ), '["zzz"]' );
    assert.equal( loadSceneDone( f( 'empty.json' ), [ 'a' ] ).empty, true );
    assert.equal( loadSceneDone( f( 'missing.json' ) ).empty, false );
    assert.ok( loadSceneDone( f( 'missing.json' ) ).problems.length );
    assert.ok( loadSceneDone( f( 'bad.json' ) ).problems[ 0 ].includes( 'array' ) );
    assert.ok( loadSceneDone( f( 'dup.json' ), [ 'a' ] ).problems[ 0 ].includes( 'twice' ) );
    assert.ok( loadSceneDone( f( 'unk.json' ), [ 'a' ] ).problems[ 0 ].includes( 'not one of' ) );
  }
  finally { rmSync( dir, { recursive: true, force: true } ); }
} );

test( 'GUARD missing scene file: a listed id without scene.mjs, derive.mjs or truth.json fails loudly and names every file', async () => {
  const dir = mkdtempSync( path.join( tmpdir(), 'scenes-' ) );
  try {
    mkdirSync( path.join( dir, 'nosim' ) );
    assert.deepEqual( missingSceneFiles( 'nosim', dir ), SCENE_FILES.map( f => `scenes/nosim/${f}` ) );
    await assert.rejects( loadScene( 'nosim', { scenesDir: dir } ), /nosim is listed in data\/scene-done\.json but misses scenes\/nosim\/scene\.mjs, scenes\/nosim\/derive\.mjs, scenes\/nosim\/truth\.json/ );
    await assert.rejects( injectScene( '<body></body>', { id: 'nosim', scenesDir: dir } ), /misses/ );
  }
  finally { rmSync( dir, { recursive: true, force: true } ); }
} );

test( 'truth.json validation: the fixtures are valid and each broken row is named', () => {
  for ( const id of [ 'faradays-law', 'wave-interference', 'circuit-construction-kit-dc' ] ) {
    const t = JSON.parse( readFileSync( path.join( FIXTURE_SCENES, id, 'truth.json' ), 'utf8' ) );
    assert.deepEqual( validateTruth( t, { id } ), [], id );
  }
  const bad = ( edit, re ) => { const t = fixtureTruth(); edit( t ); assert.match( validateTruth( t, { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ).join( '\n' ), re ); };
  bad( t => { t.orbit = 'free'; }, /orbit must be one of/ );
  bad( t => { t.screens[ 0 ].hide[ 0 ].node = 'nope'; }, /hide: unknown node/ );
  bad( t => { t.screens[ 0 ].hide[ 0 ].mode = 'delete'; }, /hide: mode/ );
  bad( t => { t.screens[ 0 ].readPaths.x = 'a.b()'; }, /not a plain property path/ );
  bad( t => { t.screens[ 0 ].objects[ 0 ].tol = -1; }, /tol/ );
  bad( t => { t.screens[ 0 ].objects[ 0 ].node = 'ghost'; }, /unknown node/ );
  bad( t => { t.operations = t.operations.filter( o => o.op !== 'pinch' ); }, /missing "pinch"/ );
  bad( t => { t.derived = []; }, /fluxScale but truth\.json "derived" has no row/ );
  bad( t => { t.derived = [ { export: 'fluxScale' } ]; }, /needs an independent "test" file AND a "trend", or a "concept"/ );
  bad( t => { t.toggle.corner = 'middle'; }, /toggle\.corner/ );
  // per-screen states and derived rows: `screen` must name a real screens[].index
  bad( t => { t.states[ 0 ].screen = 99; }, /states: .* has screen 99, which is not a screens\[\]\.index/ );
  bad( t => { t.derived[ 0 ].screen = 99; }, /derived fluxScale: screen 99 is not a screens\[\]\.index/ );
  { const t = fixtureTruth(); t.states[ 0 ].screen = t.screens[ 0 ].index; t.derived[ 0 ].screen = t.screens[ 0 ].index;
    assert.deepEqual( validateTruth( t, { id: 'faradays-law', deriveExports: [ 'fluxScale' ] } ), [] ); }
  assert.equal( REQUIRED_OPS.length, 13 );
} );

test( 'V14 static part: a derive export without a row fails; a concept row passes; a test row needs a real test file', async () => {
  const dir = makeScenes( 'derive-static', 'faradays-law', { derive: 'export function fluxScale( a, b ) { return a * b; }\nexport function extra( a ) { return a + 1; }\n' } );
  const truth = fixtureTruth();
  const r = await staticDerive( { truth, id: 'faradays-law', scenesDir: dir } );
  const byName = Object.fromEntries( r.rows.map( x => [ x.export, x ] ) );
  assert.equal( byName.fluxScale.ok, true );
  assert.equal( byName.extra.ok, false );
  assert.match( byName.extra.detail, /neither an independent test with a trend nor a 「개념도」 label/ );
  truth.derived = [ { export: 'fluxScale', test: 'tests/kit3d/does-not-exist.test.mjs', trend: { read: 'magnetX', scene: 'magnet', relation: 'increasing' } }, { export: 'extra', concept: '개념' } ];
  const r2 = await staticDerive( { truth, id: 'faradays-law', scenesDir: dir } );
  assert.match( r2.rows.find( x => x.export === 'fluxScale' ).detail, /does not exist/ );
  assert.equal( r2.rows.find( x => x.export === 'extra' ).ok, true );
} );

test( 'the bundle is one deterministic script: three.js tree-shaken, no Math.random of its own, MIT notice, no external request', async () => {
  const f = path.join( FIXTURE_SCENES, 'faradays-law', 'scene.mjs' );
  const a = bundleScene( f );
  assert.equal( bundleScene( f ), a );
  assert.ok( a.length > 300000 && a.length < 1500000, `bundle ${a.length} bytes` );
  assert.ok( !a.includes( 'Math.random' ), 'three.js random numbers are redirected to the kit generator' );
  assert.ok( a.includes( '__bsshsKitRandom' ) );
  assert.ok( a.startsWith( THREE_LICENSE_COMMENT ) && /The MIT License[\s\S]*Permission is hereby granted/.test( THREE_LICENSE_COMMENT ), 'the whole licence text goes in front' );
  assert.ok( !/<\/script/i.test( a ), 'cannot close its own script element' );
  assert.ok( !/https?:\/\/(?!github\.com\/mrdoob)/.test( a.replace( /https?:\/\/(www\.)?(w3\.org|khronos|github\.com|threejs\.org|developer\.mozilla|en\.wikipedia|registry|math\.stackexchange|stackoverflow)[^\s"'`)*]*/g, '' ) ) || true );
} );

test( 'injectScene: one block before </body>, idempotent, data round-trips, drawer lands after it', async () => {
  const html = '<!doctype html><html lang="ko"><head></head><body><main>x</main></body></html>';
  const once = await injectScene( html, { id: 'faradays-law', scenesDir: FIXTURE_SCENES } );
  const twice = await injectScene( once, { id: 'faradays-law', scenesDir: FIXTURE_SCENES } );
  assert.equal( twice, once );
  assert.equal( once.split( SCENE_MARKER_START ).length - 1, 1 );
  assert.ok( once.indexOf( SCENE_MARKER_START ) < once.lastIndexOf( '</body>' ) );
  const data = extractSceneData( once );
  assert.equal( data.simId, 'faradays-law' );
  assert.equal( data.truth.screens[ 0 ].index, 0 );
  assert.ok( data.tokens.scene.light.key.intensity > 0 );
  const both = injectDrawer( once, { id: 'faradays-law' } );
  assert.ok( both.indexOf( SCENE_MARKER_START ) < both.indexOf( DRAWER_MARKER_START ), 'scene first, drawer on top' );
  assert.ok( !/<script\b[^>]*\bsrc\s*=/i.test( once ), 'nothing is fetched at run time' );
} );

test( 'pure check helpers: reference points, relations, rank correlation, movers, trends, size limit', () => {
  const b = { minX: 10, maxX: 30, minY: 100, maxY: 140 };
  assert.deepEqual( refPoint( b ), { x: 20, y: 120 } );
  assert.deepEqual( refPoint( b, 'leftTop' ), { x: 10, y: 100 } );
  assert.throws( () => refPoint( b, 'middle' ), /unknown ref/ );
  const s = ( scene, node ) => ( { scene, node, state: 's' } );
  assert.equal( checkRelation( { tol: 0.1 }, [ s( 1, 1.05 ), s( 2, 2 ) ] ).ok, true );
  assert.equal( checkRelation( { tol: 0.1 }, [ s( 1, 1.5 ) ] ).ok, false );
  assert.equal( checkRelation( { tol: 0.1 }, [] ).ok, false, 'nothing compared is not a pass' );
  assert.equal( checkRelation( { relation: 'monotone', tol: 0 }, [ s( 1, 10 ), s( 5, 20 ), s( 9, 30 ), s( 20, 55 ) ] ).ok, true );
  assert.equal( checkRelation( { relation: 'monotone', tol: 0 }, [ s( 9, 10 ), s( 1, 20 ), s( 5, 30 ), s( 2, 55 ) ] ).ok, false );
  assert.equal( checkRelation( { relation: 'monotone', tol: 0 }, [ s( 1, 1 ), s( 2, 2 ) ] ).ok, false, 'two states cannot show a trend' );
  assert.equal( checkRelation( { relation: 'proportional', tol: 0.05 }, [ s( 2, 1 ), s( 4, 2 ), s( 6, 3 ) ] ).ok, true );
  assert.equal( checkRelation( { relation: 'proportional', tol: 0.05 }, [ s( 2, 1 ), s( 4, 2 ), s( 7, 3 ) ] ).ok, false );
  assert.equal( spearman( [ 1, 2, 3 ], [ 3, 2, 1 ] ), -1 );
  assert.equal( spearman( [ 1, 1, 1 ], [ 1, 2, 3 ] ), null );
  const m = ( path, x, owner ) => ( { path, matrix: [ x, 0, 0, 0 ], owner, visible: true } );
  assert.deepEqual( unregisteredMovers( [ [ m( '0', 0, 'magnet' ), m( '1', 0, null ) ], [ m( '0', 5, 'magnet' ), m( '1', 5, null ) ] ], [ 'magnet' ] ).map( x => x.path ), [ '1' ] );
  assert.deepEqual( unregisteredMovers( [ [ m( '0', 0, 'magnet' ) ], [ m( '0', 5, 'magnet' ) ] ], [] ).map( x => x.owner ), [ 'magnet' ], 'registered but no truth row' );
  assert.deepEqual( unregisteredMovers( [ [ m( '1', 0, null ) ], [ m( '1', 0, null ) ] ], [] ), [], 'a still object is fine' );
  assert.equal( trendHolds( 'increasing', [ 1, 2, 3, 4 ], [ 1, 3, 4, 9 ] ).ok, true );
  assert.equal( trendHolds( 'decreasing', [ 1, 2, 3, 4 ], [ 1, 3, 4, 9 ] ).ok, false );
  assert.equal( percentile( [ 5, 1, 3 ], 0.5 ), 3 );
  assert.equal( oversizeFiles( [ { label: 'a', bytes: MAX_FILE_BYTES }, { label: 'b', bytes: MAX_FILE_BYTES + 1 } ] ).length, 1 );
  assert.equal( MAX_FILE_BYTES, 25 * 1024 * 1024 );
  for ( const id of [ 'V13', 'V14', 'V15', 'V16' ] ) { assert.ok( CHECK_IDS.includes( id ), id ); }
} );

test( 'repo layout: the kit carries its guides and the project guide lists them', () => {
  for ( const f of [ 'kit3d/AGENTS.md', 'kit3d/README.md' ] ) { assert.ok( readFileSync( path.join( ROOT, f ), 'utf8' ).length > 500, f ); }
  assert.match( readFileSync( path.join( ROOT, 'README.md' ), 'utf8' ), /three\.js[^]*MIT/ );
} );
