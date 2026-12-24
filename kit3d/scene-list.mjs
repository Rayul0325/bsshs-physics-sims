// The list of sims that ship the new look (data/scene-done.json) and the files a scene folder must have.
// Leaf module (node:fs/path only): theme/patches, brand, drawer/hash, tools and site all read it, and it must
// not import any of them.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
export const SCENE_DONE_FILE = path.join( REPO_ROOT, 'data', 'scene-done.json' );
export const SCENES_DIR = path.join( REPO_ROOT, 'scenes' );
/** The three files every finished sim has under scenes/<id>/. Nothing else is read by the injector. */
export const SCENE_FILES = Object.freeze( [ 'scene.mjs', 'derive.mjs', 'truth.json' ] );

/**
 * Reads data/scene-done.json: an array of sim ids, no duplicates, only known ids. `empty` is true only for a
 * genuinely empty, well-formed array, so a missing or broken file can never pass as "nothing to check".
 * @param {string} [file]
 * @param {string[]} [knownIds]
 * @returns {{ ids: string[], empty: boolean, problems: string[] }}
 */
export function loadSceneDone( file = SCENE_DONE_FILE, knownIds ) {
  if ( !existsSync( file ) ) { return { ids: [], empty: false, problems: [ `${file} does not exist` ] }; }
  let raw;
  try { raw = JSON.parse( readFileSync( file, 'utf8' ) ); }
  catch ( e ) { return { ids: [], empty: false, problems: [ `${file}: ${e.message}` ] }; }
  if ( !Array.isArray( raw ) || !raw.every( s => typeof s === 'string' ) ) { return { ids: [], empty: false, problems: [ `${file} must be an array of sim ids` ] }; }
  const problems = [];
  const seen = new Set();
  for ( const id of raw ) {
    if ( seen.has( id ) ) { problems.push( `${id} is listed twice` ); }
    seen.add( id );
    if ( knownIds && !knownIds.includes( id ) ) { problems.push( `${id} is not one of the ${knownIds.length} sims` ); }
  }
  return { ids: raw, empty: raw.length === 0 && problems.length === 0, problems };
}

/**
 * The ids of the done list, or throws when the file is unreadable (the build must never guess "not done").
 * @param {string} [file]
 * @returns {string[]}
 */
export function sceneDoneIds( file = SCENE_DONE_FILE ) {
  const r = loadSceneDone( file );
  if ( r.problems.length ) { throw new Error( `invalid scene-done list:\n  ${r.problems.join( '\n  ' )}` ); }
  return r.ids;
}

/**
 * The files of scenes/<id>/ that are missing.
 * @param {string} id
 * @param {string} [scenesDir]
 * @returns {string[]} repo-relative-looking `scenes/<id>/<file>` names
 */
export function missingSceneFiles( id, scenesDir = SCENES_DIR ) {
  return SCENE_FILES.filter( f => !existsSync( path.join( scenesDir, id, f ) ) ).map( f => `scenes/${id}/${f}` );
}
