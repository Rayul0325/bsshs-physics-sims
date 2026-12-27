// The attribution strings are fixed by the spec (3.2); this pins them verbatim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ATTRIBUTION, REPO_URL, WORDMARK, BRAND_ID, REQUIRED_ABOUT_STRINGS, ADAPTED_NOTICE, MODIFIED_NOTICE, NEW_SIM_CREDIT, NEW_SIM_ABOUT_STRINGS, brandFields } from '../../brand/bsshs/attribution.mjs';

const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );

test( 'attribution constants match the spec strings exactly', () => {
  assert.equal( ATTRIBUTION.phetCredit, 'Simulation by PhET Interactive Simulations, University of Colorado Boulder (https://phet.colorado.edu)' );
  assert.equal( ATTRIBUTION.originalKo, '원작: PhET Interactive Simulations, University of Colorado Boulder' );
  assert.equal( ATTRIBUTION.modifiedBy, '부산과학고 학생이 수정함' );
  assert.equal( ATTRIBUTION.licenses, '소스 라이선스: GPL-3.0 · 원본 배포본: CC BY-NC 4.0 또는 CC BY 4.0' );
  assert.equal( ATTRIBUTION.sourceRepo, 'https://github.com/Rayul0325/bsshs-physics-sims' );
  assert.equal( ATTRIBUTION.notOfficial, '부산과학고 학생 제작 · 학교 공식 자료 아님' );
  assert.equal( REPO_URL, ATTRIBUTION.sourceRepo );
  assert.equal( WORDMARK, '부산과학고' );
  assert.equal( BRAND_ID, 'bsshs' );
  assert.equal( REQUIRED_ABOUT_STRINGS.length, 6 );
  assert.ok( Object.isFrozen( ATTRIBUTION ) );
} );

test( 'brandFields carries every required string into fields the AboutDialog renders', () => {
  const f = brandFields();
  const shown = [ f.name, f.copyright, ...f.license.split( '<br>' ) ].join( '\n' );
  for ( const s of REQUIRED_ABOUT_STRINGS ) { assert.ok( shown.includes( s ), s ); }
  assert.equal( f.licenseWithoutLinks, f.license );
  assert.doesNotMatch( f.license, /<a\b/ );
} );

test( 'a new simulation says it is built with PhET parts, not that it is by PhET', () => {
  const lines = brandFields( { newSim: true } ).license.split( '<br>' );
  assert.ok( lines.includes( NEW_SIM_CREDIT ) );
  assert.ok( !lines.includes( ATTRIBUTION.phetCredit ) );
  assert.equal( NEW_SIM_ABOUT_STRINGS.length, 6 );
  assert.deepEqual( REQUIRED_ABOUT_STRINGS.filter( s => !NEW_SIM_ABOUT_STRINGS.includes( s ) ), [ ATTRIBUTION.phetCredit ] );
  assert.ok( !brandFields().license.includes( NEW_SIM_CREDIT ) );
} );

test( 'the repo URL is written in exactly one source file', () => {
  const files = [ 'brand/bsshs/attribution.mjs', 'brand/bsshs/patches.mjs', 'brand/bsshs/wordmark.mjs', 'theme/index.mjs',
                  'theme/inject.mjs', 'theme/patches/index.mjs', 'theme/patches/theme.mjs', 'theme/patches/telemetry.mjs',
                  'theme/patches/engine.mjs', 'tools/check-sim.mjs', 'tools/build-sim.mjs' ];
  const hits = files.filter( f => readFileSync( path.join( ROOT, f ), 'utf8' ).includes( 'github.com/Rayul0325/bsshs-physics-sims' ) );
  assert.deepEqual( hits, [ 'brand/bsshs/attribution.mjs' ] );
} );

test( 'no person is named: the brand only names the school', t => {
  const file = process.env.BSSHS_PRIVATE_NAMES || path.join( homedir(), '.config', 'bsshs-physics-sims', 'private-names.txt' );
  if ( !existsSync( file ) ) { t.skip( 'private names file not found' ); return; }
  const names = readFileSync( file, 'utf8' ).split( /\r?\n/ ).map( s => s.trim() ).filter( s => s.length >= 2 && !s.startsWith( '#' ) );
  const text = JSON.stringify( { ...ATTRIBUTION, ...brandFields() } );
  assert.equal( names.filter( n => text.includes( n ) ).length, 0, 'a listed name is in the brand text' );
} );

test( 'About also carries the "Adapted from PhET" label, the date of change and the change list (the six strings stay as they are)', () => {
  assert.match( ADAPTED_NOTICE, /^Adapted from PhET\b/ );
  assert.match( MODIFIED_NOTICE, /20\d\d년 \d+월/ );
  const lines = brandFields().license.split( '<br>' );
  assert.equal( lines[ 0 ], ADAPTED_NOTICE );
  assert.ok( lines.includes( MODIFIED_NOTICE ) );
  for ( const f of [ 'MODIFICATIONS.md', 'THIRD_PARTY_NOTICES.md', 'LICENSE' ] ) { assert.ok( readFileSync( path.join( ROOT, f ), 'utf8' ).length > 200, f ); }
} );

const words = s => s.replace( /\s+/g, ' ' );
test( 'the three.js licence text is whole in the notices file and in front of every scene bundle', async () => {
  const { bundleScene } = await import( '../../kit3d/bundle.mjs' );
  const bundle = words( bundleScene( path.join( ROOT, 'scenes', 'faradays-law', 'scene.mjs' ) ).slice( 0, 4000 ) );
  const notices = words( readFileSync( path.join( ROOT, 'THIRD_PARTY_NOTICES.md' ), 'utf8' ) );
  for ( const s of [ 'Permission is hereby granted, free of charge', 'The above copyright notice and this permission notice shall be included', 'WITHOUT WARRANTY OF ANY KIND', 'OTHER DEALINGS IN THE SOFTWARE' ] ) {
    assert.ok( bundle.includes( s ), `bundle: ${s}` );
    assert.ok( notices.includes( s ), `notices: ${s}` );
  }
} );
