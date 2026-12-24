// Shared helpers of the kit3d tests (not a test file).
import { mkdirSync, cpSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { themedBuild } from '../drawer/helpers.mjs';
import { injectScene } from '../../kit3d/inject.mjs';

export const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..', '..' );
export const FIXTURES = path.join( ROOT, 'tests', 'kit3d', 'fixtures' );
export const FIXTURE_SCENES = path.join( FIXTURES, 'scenes' );
/** Inside the repo (git-ignored build/) so that `import 'three'` in a scene file resolves from node_modules. */
export const WORK = path.join( ROOT, 'build', 'kit3d-test' );

export { themedBuild };

/**
 * A scenes directory below build/kit3d-test with the fixture of `id`, optionally with another scene.mjs and a truth.json edit.
 * @param {string} name - folder name of this variant
 * @param {string} id
 * @param {{ scene?: string, truth?: (t: any) => void, derive?: string }} [v] - scene: file below tests/kit3d/fixtures/variants
 * @returns {string} the scenes dir
 */
export function makeScenes( name, id, v = {} ) {
  const dir = path.join( WORK, name, 'scenes' );
  rmSync( path.join( WORK, name ), { recursive: true, force: true } );
  mkdirSync( path.join( dir, id ), { recursive: true } );
  cpSync( path.join( FIXTURE_SCENES, id ), path.join( dir, id ), { recursive: true } );
  if ( v.scene ) { copyFileSync( path.join( FIXTURES, 'variants', v.scene ), path.join( dir, id, 'scene.mjs' ) ); }
  if ( v.derive ) { writeFileSync( path.join( dir, id, 'derive.mjs' ), v.derive ); }
  if ( v.truth ) {
    const f = path.join( dir, id, 'truth.json' );
    const t = JSON.parse( readFileSync( f, 'utf8' ) );
    v.truth( t );
    writeFileSync( f, JSON.stringify( t, null, 2 ) );
  }
  return dir;
}

/**
 * Injects the scene of `id` into its themed build and writes the page under build/kit3d-test/<name>/<id>.html.
 * @returns {Promise<string>} the page path
 */
export async function scenePage( name, id, scenesDir ) {
  const src = themedBuild( id );
  if ( !src ) { throw new Error( `no themed build of ${id}` ); }
  const out = path.join( WORK, name, `${id}.html` );
  mkdirSync( path.dirname( out ), { recursive: true } );
  writeFileSync( out, await injectScene( readFileSync( src, 'utf8' ), { id, scenesDir } ) );
  return out;
}

export const skipFor = id => ( themedBuild( id ) ? false : `themed ${id} build missing (npm run build-everything)` );
export { existsSync };
