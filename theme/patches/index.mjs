// Registry of every allowed slot-checkout patch (invariant 9: theme, brand, outbound-traffic-off only;
// Korean string fixes live elsewhere). Rules are data (engine.mjs PatchRule), applied in the
// throwaway slot checkout at build time and reverted afterwards, like the build-config overlays.
//
// Two layers: ALL_RULES are global (the same text for every sim); the per-sim rules (color literals from
// theme/sim-styles/<id>.json, pictures from theme/art/map.json) are built by `simRulesFor` for ONE sim and
// ride the theme variant (kind `sim-color` and `art`, see tools/lib/verify-core.mjs PATCH_ALLOWLIST).
import { THEME_RULES } from './theme.mjs';
import { TELEMETRY_RULES } from './telemetry.mjs';
import { BRAND_RULES } from '../../brand/bsshs/patches.mjs';
import { toPhetTheme, toPhetColors, tokensHash } from '../index.mjs';
import { brandFields } from '../../brand/bsshs/attribution.mjs';
import { loadSimStyle, validateSimStyle, styleHashInput, SIM_STYLES_DIR } from '../sim-style.mjs';
import { colorRulesFor } from './sim-color.mjs';
import { prepareArt, loadArtMap } from './art.mjs';

/** Every global rule, in application order. */
export const ALL_RULES = Object.freeze( [ ...TELEMETRY_RULES, ...BRAND_RULES, ...THEME_RULES ] );

/**
 * The theme rules that make up the OLD look (what the public site shows today): colors, fonts and the panel
 * outline only. Every other theme rule belongs to the new flat layer, which only the sims of
 * data/scene-done.json get. A rule added later is therefore gated by default (it needs no list to be safe).
 */
export const OLD_LOOK_RULE_IDS = Object.freeze( [
  'theme-font-family', 'theme-navigation-bar', 'theme-home-screen-background', 'theme-push-button-base',
  'theme-panel', 'theme-checkbox', 'theme-slider-thumb'
] );

/** The theme rules of the new flat layer (everything outside OLD_LOOK_RULE_IDS). */
export const FLAT_LAYER_RULE_IDS = Object.freeze( THEME_RULES.filter( r => !OLD_LOOK_RULE_IDS.includes( r.id ) ).map( r => r.id ) );


/**
 * Rules for a build variant: `--brand bsshs` = brand + outbound-traffic-off, `--theme` = theme.
 * `newLook: false` (a sim that is not in data/scene-done.json) drops the flat layer: only the old-look theme
 * rules remain. Left out, the full set applies (callers that build a real sim always pass it: `variantInputs`).
 * With a sim id the sim's own rules (from `simRulesFor`) follow the global ones, theme builds only.
 * @param {{ brand: string, theme: boolean, newLook?: boolean }} opts
 * @param {string|null} [simId]
 * @param {import('./engine.mjs').PatchRule[]} [simRules]
 * @returns {import('./engine.mjs').PatchRule[]}
 */
export function rulesFor( { brand, theme, newLook }, simId = null, simRules = [] ) {
  const flat = new Set( FLAT_LAYER_RULE_IDS );
  const global = ALL_RULES.filter( r => ( r.kind === 'theme' ? theme && ( newLook !== false || !flat.has( r.id ) ) : brand === 'bsshs' ) );
  return simId && theme ? [ ...global, ...simRules ] : global;
}

/**
 * Values the rules need. The wordmark images are rendered from text by brand/bsshs/wordmark.mjs.
 * @param {any} tokens
 * @param {{ brand: string, theme: boolean, newLook?: boolean, newSim?: boolean }} opts
 * @param {{ onWhite: Buffer, onBlack: Buffer, splashSvg: string }|null} wordmark
 * @param {string|null} [simId] - the sim being built (per-sim rules read it; global rules ignore it)
 * @returns {object} (`opts.newLook`: true = the sim is in data/scene-done.json: new look and the three.js About line)
 */
export function patchContext( tokens, opts, wordmark, simId = null ) {
  const phet = toPhetTheme( tokens );
  // The old look keeps the panel outline it always had (the new one is the faint token line).
  if ( opts.newLook === false ) { phet.colors = { ...phet.colors, panelStroke: phet.colors.panelStrokeBase }; }
  return {
    simId,
    phet,
    brand: opts.brand === 'bsshs' ? {
      fields: brandFields( { three: opts.newLook === true, newSim: opts.newSim === true } ),
      logoOnWhitePng: wordmark.onWhite,
      logoOnBlackPng: wordmark.onBlack,
      splashSvg: wordmark.splashSvg
    } : null
  };
}

/** Renderer stand-in for hashing: the hash needs the SVG text, not its pixels. */
const noPixels = async jobs => jobs.map( j => Buffer.alloc( j.w * j.h * 4 ) );

/**
 * The per-sim rules and what the sim's build hash must cover. Throws on an invalid style file, a model path,
 * an unknown token, an art entry without a matching picture size, ...
 * @param {string} simId
 * @param {Record<string, string>} deps - sibling directory -> pinned SHA of this sim's build
 * @param {any} tokens
 * @param {{ stylesDir?: string, art?: object, hashOnly?: boolean, newLook?: boolean }} [opts] - hashOnly: skip drawing
 *   (used to compute hashes); newLook false (a sim outside data/scene-done.json): no per-sim colors, and only the
 *   retouched originals (`png` entries, the pictures with the name taken out) of the art map apply
 * @returns {Promise<{ rules: import('./engine.mjs').PatchRule[], hashInput: { colors: object[]|null, art: string[] } }>}
 */
export async function simRulesFor( simId, deps, tokens, opts = {} ) {
  const newLook = opts.newLook !== false;
  const style = newLook ? loadSimStyle( simId, opts.stylesDir || SIM_STYLES_DIR ) : null;
  if ( style ) {
    const problems = validateSimStyle( style, tokens, simId );
    if ( problems.length ) { throw new Error( `invalid sim style:\n  ${problems.join( '\n  ' )}` ); }
  }
  const fullMap = ( opts.art && opts.art.map ) || loadArtMap( ...( opts.art && opts.art.artDir ? [ undefined, opts.art.artDir ] : [] ) );
  // New look: a drawn replacement (`svg`) wins over a retouched original (`png`) of the same picture, so the
  // retouch only fills in where nothing is drawn. Old look: only the retouched originals apply.
  const drawn = new Set( fullMap.entries.filter( e => e.svg !== undefined ).flatMap( e => e.files.map( f => `${e.repo}/${f}` ) ) );
  const map = newLook ?
    { ...fullMap, entries: fullMap.entries.map( e => e.png === undefined ? e : { ...e, files: e.files.filter( f => !drawn.has( `${e.repo}/${f}` ) ) } )
                                          .filter( e => e.files.length ) } :
    { ...fullMap, entries: fullMap.entries.filter( e => e.png !== undefined ) };
  const art = await prepareArt( deps, tokens, { ...( opts.art || {} ), map, ...( opts.hashOnly ? { render: noPixels } : {} ) } );
  return {
    rules: [ ...( style ? colorRulesFor( simId, style, tokens ) : [] ), ...art.rules ],
    hashInput: { colors: styleHashInput( style, tokens ), art: art.hashInput }
  };
}

/** What identifies a rule's text in the hash: ids, files, the find patterns AND the replacement code. @param {import('./engine.mjs').PatchRule} r */
const ruleText = r => ( {
  id: r.id, kind: r.kind, repo: r.repo, files: r.files, match: r.match || 'first', required: r.required,
  edits: ( r.edits || [] ).map( e => [ String( e.find ), typeof e.replace === 'function' ? e.replace.toString() : String( e.replace ), !!e.optional ] ),
  content: r.content ? r.content.toString() : null
} );

/**
 * Hash identifying what a variant build injects, for resume decisions. With a sim id it is PER SIM: the global
 * rule text (find patterns and replacement code, plus every value those read: the tokens outside the `sim`
 * group, the phet role values (they may name `sim` tokens) and the brand fields), that sim's style colors (tokens resolved) and the pictures it maps to.
 * Tokens of the `sim` group enter only through the sims that use them, except for sims whose sources import
 * a generated token module (`newSim`), which get the whole group.
 * @param {any} tokens
 * @param {{ brand: string, theme: boolean, newSim?: boolean, newLook?: boolean }} opts
 * @param {string|null} [simId]
 * @param {{ colors: object[]|null, art: string[] }|null} [simInput] - from `simRulesFor`
 * @returns {string}
 */
export function variantHash( tokens, opts, simId = null, simInput = null ) {
  const { sim: simTokens, ...shared } = tokens;
  return tokensHash( {
    tokens: shared,
    // the global rules also read `sim` tokens through the phet role map (toPhetColors), so those values count
    phetColors: toPhetColors( tokens ),
    rules: rulesFor( opts ).map( ruleText ),
    brand: opts.brand, theme: opts.theme,
    fields: opts.brand === 'bsshs' ? brandFields( { three: opts.newLook === true, newSim: opts.newSim === true } ) : null,
    // the look is part of what a sim's build injects (old look = fewer rules, other panel outline, no kit notice)
    sim: simId === null ? null : { id: simId, newLook: opts.newLook !== false, input: simInput, tokens: opts.newSim ? simTokens : null }
  } );
}

/**
 * The per-sim theme hash without drawing anything (used by the resume checks and by V1).
 * @param {any} tokens
 * @param {{ brand: string, theme: boolean, newSim?: boolean }} opts
 * @param {string} simId
 * @param {Record<string, string>} deps
 * @param {object} [extra] - options of `simRulesFor` (tests point it at fixture directories)
 * @returns {Promise<string>}
 */
export async function simVariantHash( tokens, opts, simId, deps, extra = {} ) {
  const sr = await simRulesFor( simId, deps, tokens, { ...extra, newLook: opts.newLook, hashOnly: true } );
  return variantHash( tokens, opts, simId, sr.hashInput );
}
