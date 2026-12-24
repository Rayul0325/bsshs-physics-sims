// Per-sim gating of the new look: only the ids of data/scene-done.json get the flat layer, per-sim colours, flat art and the
// three.js About line; everyone else builds with the old look (the three name-free pictures always apply). Plus the physics
// hash scope for scenes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadTokens } from '../../theme/index.mjs';
import { rulesFor, patchContext, simRulesFor, simVariantHash, variantHash, ALL_RULES, FLAT_LAYER_RULE_IDS, OLD_LOOK_RULE_IDS } from '../../theme/patches/index.mjs';
import { variantInputs } from '../../tools/build-sim.mjs';
import { readManifest } from '../../tools/lib/manifest.mjs';
import { simTokensModuleSource } from '../../theme/sim-tokens-module.mjs';
import { THREE_NOTICE } from '../../brand/bsshs/attribution.mjs';
import { physicsHash, physicsHashInputs, HASH_SCOPE_VERSION } from '../../drawer/hash.mjs';
import { ROOT } from './helpers.mjs';

const tokens = loadTokens();
const wm = { onWhite: Buffer.from( 'x' ), onBlack: Buffer.from( 'x' ), splashSvg: '<svg/>' };
const V = { brand: 'bsshs', theme: true };

test( 'rulesFor: newLook false drops exactly the flat layer; the old-look theme rules, brand and telemetry stay', () => {
  const all = rulesFor( V ).map( r => r.id );
  const old = rulesFor( { ...V, newLook: false } ).map( r => r.id );
  assert.ok( FLAT_LAYER_RULE_IDS.length >= 20 && FLAT_LAYER_RULE_IDS.includes( 'theme-button-flat-rectangular' ) && FLAT_LAYER_RULE_IDS.includes( 'theme-phet-color-scheme' ) );
  assert.deepEqual( all.filter( id => !old.includes( id ) ), FLAT_LAYER_RULE_IDS );
  for ( const id of OLD_LOOK_RULE_IDS ) { assert.ok( old.includes( id ), id ); }
  assert.ok( old.some( id => id.startsWith( 'brand' ) || id.includes( 'brand' ) ) || old.length > OLD_LOOK_RULE_IDS.length, 'brand and telemetry rules are not gated' );
  assert.equal( ALL_RULES.length, all.length, 'ALL_RULES (V10b allow-list) still lists every rule' );
  assert.deepEqual( rulesFor( { ...V, newLook: true } ).map( r => r.id ), all );
} );

test( 'patchContext: the old look keeps the old panel outline and has no three.js line; the new look has the token line and the notice', () => {
  const oldCtx = patchContext( tokens, { ...V, newLook: false }, wm, 'x' );
  const newCtx = patchContext( tokens, { ...V, newLook: true }, wm, 'x' );
  assert.equal( oldCtx.phet.colors.panelStroke, tokens.color[ tokens.phet.panelStrokeBase ] );
  assert.equal( newCtx.phet.colors.panelStroke, tokens.sim[ tokens.phet.panelStroke ] );
  assert.notEqual( oldCtx.phet.colors.panelStroke, newCtx.phet.colors.panelStroke );
  assert.ok( !oldCtx.brand.fields.license.includes( THREE_NOTICE ) );
  assert.ok( newCtx.brand.fields.license.includes( THREE_NOTICE ) );
} );

test( 'simRulesFor: newLook false has no per-sim colours and only the retouched originals of the art map', async () => {
  const fl = ( await readManifest( 'faradays-law' ) ).deps;
  const flat = await simRulesFor( 'faradays-law', fl, tokens, { hashOnly: true, newLook: true } );
  const old = await simRulesFor( 'faradays-law', fl, tokens, { hashOnly: true, newLook: false } );
  assert.ok( flat.rules.length > 0, 'faradays-law has flat art and colours when it is on the list' );
  assert.deepEqual( old.rules, [], 'faradays-law outside the list: nothing per-sim' );
  assert.equal( old.hashInput.colors, null );
  const bal = ( await readManifest( 'balloons-and-static-electricity' ) ).deps;
  const balOld = await simRulesFor( 'balloons-and-static-electricity', bal, tokens, { hashOnly: true, newLook: false } );
  assert.ok( balOld.rules.some( r => r.kind === 'art' && /png/.test( r.id ) ), 'the sweater picture without the name always applies' );
  const cck = ( await readManifest( 'circuit-construction-kit-ac' ) ).deps;
  const cckOld = await simRulesFor( 'circuit-construction-kit-ac', cck, tokens, { hashOnly: true, newLook: false } );
  const cckNew = await simRulesFor( 'circuit-construction-kit-ac', cck, tokens, { hashOnly: true, newLook: true } );
  assert.ok( cckNew.rules.length > cckOld.rules.length, 'the flat circuit art only comes with the new look' );
  assert.ok( cckOld.rules.some( r => r.kind === 'art' && /png/.test( r.id ) ), 'the dollar bill without the name stays' );
} );

test( 'GUARD gating leak: the build pipeline (variantInputs.forSim) decides the look from data/scene-done.json only', async () => {
  const deps = ( await readManifest( 'faradays-law' ) ).deps;
  const inputs = await variantInputs( V );
  const none = await inputs.forSim( 'faradays-law', deps, { hashOnly: true, sceneDone: [] } );
  const listed = await inputs.forSim( 'faradays-law', deps, { hashOnly: true, sceneDone: [ 'faradays-law' ] } );
  const other = await inputs.forSim( 'faradays-law', deps, { hashOnly: true, sceneDone: [ 'generator' ] } );
  assert.equal( none.newLook, false );
  assert.equal( listed.newLook, true );
  assert.equal( other.newLook, false );
  const ids = r => r.rules.map( x => x.id );
  assert.ok( !ids( none ).some( id => FLAT_LAYER_RULE_IDS.includes( id ) ), 'no flat-layer rule leaks into a sim that is not listed' );
  assert.ok( !ids( none ).some( id => id.startsWith( 'art-' ) ), 'no per-sim art leaks' );
  assert.ok( ids( listed ).some( id => FLAT_LAYER_RULE_IDS.includes( id ) ) && ids( listed ).some( id => id.startsWith( 'art-' ) ) );
  assert.equal( none.themeHash, other.themeHash, 'the hash is the same whichever other sims are listed' );
  assert.notEqual( none.themeHash, listed.themeHash );
  assert.equal( ( await inputs.forSim( 'faradays-law', deps, { hashOnly: true, sceneDone: [] } ) ).themeHash, none.themeHash, 'deterministic' );
  assert.ok( !none.ctx.brand.fields.license.includes( THREE_NOTICE ) && listed.ctx.brand.fields.license.includes( THREE_NOTICE ) );
  assert.equal( none.ctx.phet.colors.panelStroke, tokens.color.borderStrong );
  // verify.mjs V1 expects the same hash a build records
  const v1 = await simVariantHash( tokens, { ...V, newLook: false }, 'faradays-law', deps );
  assert.ok( none.themeHash.startsWith( v1 ) );
} );

test( 'the generated token module carries the look: the original sims keep their old colours unless listed', () => {
  assert.match( simTokensModuleSource( tokens, { newLook: false } ), /newLook: false/ );
  assert.match( simTokensModuleSource( tokens, { newLook: true } ), /newLook: true/ );
  assert.match( simTokensModuleSource( tokens ), /newLook: true/ );
  const src = readFileSync( path.join( ROOT, 'sims/bsshs-photoelectric/js/view/PhotoelectricViewConstants.ts' ), 'utf8' );
  assert.match( src, /SimTokens\.newLook \? new Color\( SimTokens\.physics\.electron \) : Color\.BLUE/ );
  assert.match( readFileSync( path.join( ROOT, 'sims/bsshs-photoelectric/js/BsshsPhotoelectricScreen.ts' ), 'utf8' ), /SimTokens\.newLook \?/ );
} );

test( 'variantHash of a sim changes with the look, not with another sim\'s listing', () => {
  const a = variantHash( tokens, { ...V, newLook: false }, 'x', { colors: null, art: [] } );
  const b = variantHash( tokens, { ...V, newLook: true }, 'x', { colors: null, art: [] } );
  assert.notEqual( a, b );
  assert.equal( a, variantHash( tokens, { ...V, newLook: false }, 'x', { colors: null, art: [] } ) );
} );

test( 'GUARD hash scope: derive.mjs and truth.json of a scene are in the physics hash, scene.mjs is not, the version moved', () => {
  assert.ok( HASH_SCOPE_VERSION >= 3, 'adding the scene files changed the scope, so every approval goes stale' );
  const dir = mkdtempSync( path.join( tmpdir(), 'hash-scene-' ) );
  try {
    const id = 'sim-a';
    mkdirSync( path.join( dir, 'data', 'lessons' ), { recursive: true } );
    mkdirSync( path.join( dir, 'adapters', id ), { recursive: true } );
    mkdirSync( path.join( dir, 'scenes', id ), { recursive: true } );
    writeFileSync( path.join( dir, 'data', 'lessons', `${id}.json` ), '{"id":"sim-a"}' );
    writeFileSync( path.join( dir, 'adapters', id, 'adapter.mjs' ), 'x' );
    const h0 = physicsHash( id, { repoRoot: dir } );
    assert.ok( !physicsHashInputs( id, { repoRoot: dir } ).some( i => i.label.startsWith( 'scene/' ) ), 'a sim without scene files hashes as before' );
    writeFileSync( path.join( dir, 'scenes', id, 'derive.mjs' ), 'export const a = 1;\n' );
    writeFileSync( path.join( dir, 'scenes', id, 'truth.json' ), '{"a":1}' );
    writeFileSync( path.join( dir, 'scenes', id, 'scene.mjs' ), 'export default {};\n' );
    const h1 = physicsHash( id, { repoRoot: dir } );
    assert.notEqual( h1, h0 );
    assert.deepEqual( physicsHashInputs( id, { repoRoot: dir } ).filter( i => i.label.startsWith( 'scene/' ) ).map( i => i.label ), [ 'scene/derive.mjs', 'scene/truth.json' ] );
    writeFileSync( path.join( dir, 'scenes', id, 'scene.mjs' ), 'export default { drawing: "changed" };\n' );
    assert.equal( physicsHash( id, { repoRoot: dir } ), h1, 'drawing code is not physics content' );
    writeFileSync( path.join( dir, 'scenes', id, 'derive.mjs' ), 'export const a = 2;\n' );
    assert.notEqual( physicsHash( id, { repoRoot: dir } ), h1 );
    writeFileSync( path.join( dir, 'scenes', id, 'truth.json' ), '{ "a": 1,\n "b": 2 }' );
    const h3 = physicsHash( id, { repoRoot: dir } );
    writeFileSync( path.join( dir, 'scenes', id, 'truth.json' ), '{"b":2,"a":1}' );
    assert.equal( physicsHash( id, { repoRoot: dir } ), h3, 'truth.json is hashed in canonical form' );
  }
  finally { rmSync( dir, { recursive: true, force: true } ); }
} );
