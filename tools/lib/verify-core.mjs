// Pure helpers for tools/verify.mjs (spec 5): report aggregation, the --only filter, the exclusion rule
// (spec 3.6), the patch allow-list check (V10b, invariant 9), the private-name scan with redaction (V10c)
// and the test-group split of the npm test run (V4, V5, V6, V10a). Nothing here starts a browser or a
// child process, so every rule is unit-tested in tests/verify/.
import { createHash } from 'node:crypto';

/** Every V-item the verifier knows, in report order. `TEST` is the whole npm test run. */
export const CHECK_IDS = Object.freeze( [ 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V9', 'V10a', 'V10b', 'V10c', 'V11', 'V12', 'V13', 'V14', 'V15', 'V16', 'TEST' ] );

/** Short Korean names for the summary lines. */
export const CHECK_NAMES = Object.freeze( {
  V1: '빌드', V2: 'check-sim', V3: '물리 검사', V4: '서랍 기록', V5: '확인 상태·해시', V6: '목록 사이트',
  V9: '닫힌 서랍 화면 비교', V10a: '디자인 값 위치', V10b: '패치 허용 목록', V10c: '실명 검색', V11: '화면 팔레트', V12: '배치 불변',
  V13: '3D 물리 일치', V14: '이론 식', V15: '조작', V16: '성능·대체', TEST: 'npm test 전체'
} );

/** V1: no built or published file may be larger than this (a 3D scene adds about 1 MB per file; the largest build today is 5.8 MB). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/**
 * Files over the V1 size limit.
 * @param {{ label: string, bytes: number }[]} files
 * @param {number} [limit]
 * @returns {string[]} one problem per file
 */
export function oversizeFiles( files, limit = MAX_FILE_BYTES ) {
  return files.filter( f => f.bytes > limit ).map( f => `${f.label}: ${( f.bytes / 1048576 ).toFixed( 1 )} MB is over the ${Math.round( limit / 1048576 )} MB limit` );
}

/**
 * Parses `--only V2,V9` (case-insensitive, `V10` = V10a+V10b+V10c, `TEST`/`npm` = the whole test run).
 * @param {string|null|undefined} spec
 * @returns {string[]} selected ids in report order
 */
export function parseOnly( spec ) {
  if ( spec === null || spec === undefined || spec === '' ) { return [ ...CHECK_IDS ]; }
  const want = new Set();
  for ( const raw of String( spec ).split( ',' ).map( s => s.trim() ).filter( Boolean ) ) {
    const s = raw.toUpperCase();
    if ( s === 'V10' ) { [ 'V10a', 'V10b', 'V10c' ].forEach( x => want.add( x ) ); continue; }
    if ( s === 'NPM' || s === 'TEST' ) { want.add( 'TEST' ); continue; }
    const id = CHECK_IDS.find( c => c.toUpperCase() === s );
    if ( !id ) { throw new Error( `unknown check ${raw} (known: ${CHECK_IDS.join( ', ' )}, V10)` ); }
    want.add( id );
  }
  return CHECK_IDS.filter( c => want.has( c ) );
}

/**
 * One check result. `passed`/`total` count the units (sims, runs, tests); `exitCode` is the check's own
 * status (0 = pass). A check passes only when exitCode is 0, nothing failed and total > 0. The one exception is
 * `allowEmpty`: V11 runs over a list that is genuinely empty until the first sim is restyled, and 0 of 0 then passes
 * (the caller sets it only after reading a well-formed empty list; a missing or broken list is a failure).
 * @param {string} id
 * @param {{ passed: number, total: number, failures?: object[], notes?: string[], exitCode?: number, ms?: number, details?: any, allowEmpty?: boolean }} r
 */
export function makeResult( id, r ) {
  const failures = r.failures || [];
  const ok = ( r.exitCode ?? 0 ) === 0 && failures.length === 0 && ( r.total > 0 || r.allowEmpty === true ) && r.passed === r.total;
  return { id, name: CHECK_NAMES[ id ], ok, exitCode: ok ? 0 : ( r.exitCode || 1 ), passed: r.passed, total: r.total,
           failures, notes: r.notes || [], ms: r.ms ?? null, details: r.details ?? null };
}

/**
 * Aggregates results into the report written to build/verify/report.json.
 * @param {ReturnType<typeof makeResult>[]} results
 * @param {{ selected: string[], startedAt: string, ms: number, exclusions?: object[] }} meta
 */
export function aggregate( results, meta ) {
  const byId = Object.fromEntries( results.map( r => [ r.id, r ] ) );
  const missing = meta.selected.filter( id => !byId[ id ] );
  const failed = results.filter( r => !r.ok ).map( r => r.id ).concat( missing );
  return {
    tool: 'verify', schemaVersion: 1, startedAt: meta.startedAt, ms: meta.ms,
    selected: meta.selected, ok: failed.length === 0, failed,
    exclusions: meta.exclusions || [],
    checks: meta.selected.map( id => byId[ id ] || makeResult( id, { passed: 0, total: 0, exitCode: 2, failures: [ { error: 'check did not run' } ] } ) )
  };
}

/**
 * The one-line Korean summary of a check, e.g. `V2 check-sim 136/136 통과`.
 * @param {ReturnType<typeof makeResult>} r
 * @returns {string}
 */
export function summaryLine( r ) {
  const head = `${r.ok ? '통과' : '실패'}  ${r.id.padEnd( 4 )} ${r.name} ${r.passed}/${r.total}`;
  const fail = r.ok ? '' : ` — 실패 ${Math.max( r.total - r.passed, r.failures.length )}건${r.failures.length ? `: ${r.failures.slice( 0, 3 ).map( describeFailure ).join( '; ' )}${r.failures.length > 3 ? ' …' : ''}` : ''}`;
  return head + fail;
}

/** @param {any} f */
function describeFailure( f ) {
  return [ f.id, f.width ? `${f.width}px` : null, f.error || f.reason || f.what ].filter( Boolean ).join( ' ' ).slice( 0, 160 );
}

/**
 * Spec 3.5/3.6 (invariant 6): a sim that fails V3 does not ship the added feature. Two kinds:
 *  - `sim`: a NEW (original) sim is removed from the public site, whole;
 *  - `drawer`: a PhET adaptation (exam scope) is published as the plain themed build, WITHOUT the class
 *    drawer. V3 still reports the failure, and V1 still counts the sim (it is published, just without it).
 * @param {{ id: string, ok: boolean }[]} v3 - per-sim V3 outcome
 * @param {string[]} newIds - the original sims (sims/<id>)
 * @returns {{ id: string, kind: 'sim'|'drawer', reason: string }[]}
 */
export function exclusionsFromV3( v3, newIds ) {
  const isNew = new Set( newIds );
  return v3.filter( r => !r.ok ).map( r => ( isNew.has( r.id ) ?
    { id: r.id, kind: 'sim', reason: 'V3 물리 검사 실패 (사양 3.6: 새 시뮬레이션 통째로 공개 제외)' } :
    { id: r.id, kind: 'drawer', reason: 'V3 물리 검사 실패 (사양 3.5: 수업 서랍을 뺀 일반 학교판으로 공개)' } ) );
}

/**
 * The `site/build-site.mjs` arguments that apply the exclusions.
 * @param {{ id: string, kind?: string }[]} exclusions - a missing kind means `sim` (older exclusions.json files)
 * @returns {{ exclude: string[], noDrawer: string[] }}
 */
export function exclusionSiteArgs( exclusions ) {
  return {
    exclude: exclusions.filter( e => ( e.kind || 'sim' ) === 'sim' ).map( e => e.id ),
    noDrawer: exclusions.filter( e => e.kind === 'drawer' ).map( e => e.id )
  };
}

/**
 * Whether the published site still has to be rebuilt to honor the exclusions.
 * @param {{ id: string, kind?: string }[]} exclusions
 * @param {(id: string) => { exists: boolean, hasDrawer: boolean }} published - state of dist/sims/<id>.html
 * @returns {boolean}
 */
export function siteNeedsRebuild( exclusions, published ) {
  return exclusions.some( e => {
    const p = published( e.id );
    return ( e.kind || 'sim' ) === 'sim' ? p.exists : p.exists && p.hasDrawer;
  } );
}

/**
 * Spec V3 (second check): a measurement whose expected value is compared with a tolerance looser than
 * the default must be explained to students by a 「참고」 note. Linkage (docs/drawer.md): some lessons
 * formula lists the measurement key among its `variables` and carries a `note` starting with 참고.
 * Cases express tolerance only as `relTol` (drawer/inject.mjs validateCases), so "looser" = relTol > default.
 * @param {{ name?: string, expect?: Record<string, { relTol?: number }> }[]} cases - adapters/<id>/cases.json
 * @param {{ formulas?: { key?: string, note?: string, variables?: { key?: string }[] }[] }|null} lessons - data/lessons/<id>.json
 * @param {number} [defaultRelTol] - run-cases default (drawer/core.js DEFAULT_REL_TOL)
 * @returns {string[]} problems, one per loosened measurement key (empty = every loosened tolerance has its note)
 */
export function toleranceNoteProblems( cases, lessons, defaultRelTol = 0.01 ) {
  const loose = new Map(); // measurement key -> { max relTol, first case name }
  for ( const c of cases || [] ) {
    for ( const [ key, x ] of Object.entries( c.expect || {} ) ) {
      if ( x && typeof x.relTol === 'number' && x.relTol > defaultRelTol ) {
        const prev = loose.get( key );
        if ( !prev || x.relTol > prev.relTol ) { loose.set( key, { relTol: x.relTol, name: prev ? prev.name : c.name } ); }
      }
    }
  }
  const problems = [];
  for ( const [ key, { relTol, name } ] of loose ) {
    const noted = ( ( lessons && lessons.formulas ) || [] ).some( f =>
      /^「?참고/.test( String( f.note || '' ).trim() ) && ( f.variables || [] ).some( v => v.key === key ) );
    if ( !noted ) {
      problems.push( `근사 차이 ${key} (허용 오차 ${relTol} > 기본 ${defaultRelTol}, 사례 「${name}」): 이 측정값을 변수로 가진 공식에 「참고」로 시작하는 note가 없음` );
    }
  }
  return problems;
}

/**
 * V1 count rule: the build count is the number of sims that are built AND published. An excluded sim
 * lowers it below the expected total, so V1 fails instead of passing silently.
 * @param {{ expected: string[], built: Set<string>|string[], published: Set<string>|string[], excluded: { id: string, kind?: string, reason: string }[] }} input
 */
export function buildCount( { expected, built, published, excluded } ) {
  const b = new Set( built );
  const p = new Set( published );
  // Only whole-sim exclusions lower the count; a `drawer` exclusion keeps the sim published.
  const ex = new Map( excluded.filter( e => ( e.kind || 'sim' ) === 'sim' ).map( e => [ e.id, e.reason ] ) );
  const failures = [];
  let passed = 0;
  for ( const id of expected ) {
    if ( ex.has( id ) ) { failures.push( { id, reason: `공개 제외: ${ex.get( id )}` } ); continue; }
    if ( !b.has( id ) ) { failures.push( { id, reason: '빌드 결과 없음 또는 빌드 실패' } ); continue; }
    if ( !p.has( id ) ) { failures.push( { id, reason: '사이트(dist/sims)에 없음' } ); continue; }
    passed++;
  }
  const extra = [ ...p ].filter( id => !expected.includes( id ) );
  for ( const id of extra ) { failures.push( { id, reason: '목록에 없는 시뮬레이션이 사이트에 있음' } ); }
  return { passed, total: expected.length, failures };
}

// ---------------------------------------------------------------------------------------------------
// V10b: patch allow-list (invariant 9)
// ---------------------------------------------------------------------------------------------------

/**
 * What a patch of each kind may touch in the throwaway slot checkout: `repo` (a name, or a pattern for the
 * per-sim kinds) + a pattern for the repo-relative file. Written independently of the rule lists
 * (theme/patches, brand/bsshs/patches.mjs, theme/patches/terms.mjs, theme/sim-styles, theme/art) so a rule that
 * strays (a sim's model code, another library file) fails.
 * theme = common UI defaults; brand = the brand folder PhET reserves for third-party builds plus the
 * menu-button name strings; telemetry = the outbound-traffic switch; terms = Korean string files only;
 * sim-color = color literals in the JS/TS sources of the sim's own and shared repos (never model paths);
 * art = the PNG pictures (also in a sub-folder of images/, e.g. balancing-act's images/objects/), the modules generated from
 * them and the license record beside them.
 */
const PER_SIM_REPO = /^(?!(?:babel|chipper|perennial-alias|brand)$)[a-z0-9-]+$/;
export const PATCH_ALLOWLIST = Object.freeze( {
  telemetry: [
    { repo: 'phetcommon', file: /^js\/analytics\/google-analytics\.js$/ },
    { repo: 'joist', file: /^js\/[uU]pdateCheck\.(js|ts)$/ },
    { repo: 'chipper', file: /^js\/(browser\/)?initialize-globals\.(js|ts)$/ }
  ],
  brand: [
    { repo: 'brand', file: /^adapted-from-phet\/(js\/Brand\.(js|ts)|images\/[A-Za-z0-9_.-]+)$/ },
    { repo: 'joist', file: /^(joist-strings_en\.json|js\/JoistA11yStrings\.js|js\/PhetButton\.js)$/ },
    { repo: 'babel', file: /^joist\/joist-strings_ko\.json$/ }
  ],
  theme: [
    { repo: 'scenery-phet', file: /^js\/(PhetFont|PhetColorScheme|ShadedSphereNode|ShadedRectangle|NumberDisplay|ProbeNode|SpectrumSlider)\.(js|ts)$/ },
    { repo: 'joist', file: /^js\/(LookAndFeel|HomeScreen)\.(js|ts)$/ },
    { repo: 'sun', file: /^js\/(ColorConstants|Panel|Checkbox|CheckBox|SliderThumb|Slider|HSlider|HSliderTrack|DefaultSliderTrack|AccordionBox|ComboBox|ComboBoxButton|ComboBoxListBox|ComboBoxListItemNode|Carousel|PageControl|NumberPicker|ExpandCollapseButton)\.(js|ts)$/ },
    { repo: 'sun', file: /^js\/buttons\/(ButtonNode|RectangularButton|RectangularButtonView|RoundButton|RoundButtonView|RectangularRadioButtonGroup|ArrowButton|CarouselButton)\.(js|ts)$/ }
  ],
  terms: [
    { repo: 'babel', file: /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*-strings_ko\.json$/ }
  ],
  'sim-color': [
    { repo: PER_SIM_REPO, file: /^js\/.+\.(js|ts)$/ }
  ],
  art: [
    { repo: PER_SIM_REPO, file: /^(?:[A-Za-z0-9_-]+\/)*(?:images|mipmaps)\/(?:[A-Za-z0-9_-]+\/)*(?:[A-Za-z0-9_.-]+(?:\.png|_png\.js|_png\.ts)|license\.json)$/ }
  ]
} );

/** Paths no patch may touch, whatever the kind: physics lives in `model` directories. */
export const PATCH_DENY = Object.freeze( [ /(^|\/)model\// ] );

/** Build-config overlays recorded in `overlays` (docs/build.md), not patches; anything else is a violation. */
export const OVERLAY_ALLOWLIST = Object.freeze( [
  /^package\.json phet\.supportedBrands \+= adapted-from-phet \(throwaway checkout, reverted after build\)$/,
  /^chipper-skip-tsc: js\/grunt\/Gruntfile\.(js|cjs|ts) sim `tsc --build` type-check call removed /
] );

/**
 * @param {string} kind
 * @param {string} repo
 * @param {string} file
 * @param {typeof PATCH_ALLOWLIST} [allow]
 * @returns {boolean}
 */
export function isAllowed( kind, repo, file, allow = PATCH_ALLOWLIST ) {
  if ( PATCH_DENY.some( re => re.test( file ) ) ) { return false; }
  return ( allow[ kind ] || [] ).some( a => ( a.repo instanceof RegExp ? a.repo.test( repo ) : a.repo === repo ) && a.file.test( file ) );
}

/**
 * Parses one recorded patch line of a matrix row (engine.mjs describeResult):
 * `<rule id>: applied (<file>: replaced; <file>: edits 1/1; <file>: no change)`.
 * @param {string} line
 * @returns {{ id: string, status: string, written: string[] }}
 */
export function parsePatchLine( line ) {
  const m = /^([a-z0-9-]+): (applied|skipped)(?: \((.*)\))?$/s.exec( line );
  if ( !m ) { return { id: null, status: 'unparsed', written: [] }; }
  const written = [];
  for ( const note of ( m[ 3 ] || '' ).split( '; ' ) ) {
    const n = /^(.+?): (replaced|edits [0-9/]+)$/.exec( note );
    if ( n ) { written.push( n[ 1 ] ); }
  }
  return { id: m[ 1 ], status: m[ 2 ], written };
}

/**
 * V10b check over (1) every rule's declared candidate files and (2) what each build record says it
 * actually wrote, plus the build-config overlays and the post-build git status.
 * @param {{ rules: { id: string, kind: string, repo: string, files: string[] }[],
 *           records: { id: string, patches?: string[], overlays?: string[], trackedChangesAfterBuild?: string[], success?: boolean }[],
 *           allow?: typeof PATCH_ALLOWLIST, overlayAllow?: RegExp[] }} input
 * @returns {{ passed: number, total: number, failures: object[], rulesChecked: number, filesChecked: number }}
 */
export function checkPatchAllowlist( { rules, records, allow = PATCH_ALLOWLIST, overlayAllow = OVERLAY_ALLOWLIST } ) {
  const failures = [];
  const ruleById = new Map();
  let filesChecked = 0;
  for ( const r of rules ) {
    if ( ruleById.has( r.id ) && ruleById.get( r.id ).repo !== r.repo ) { failures.push( { id: r.id, what: 'rule', reason: 'same rule id with another repo' } ); }
    ruleById.set( r.id, r );
    if ( !Object.hasOwn( allow, r.kind ) ) { failures.push( { id: r.id, what: 'rule', reason: `kind ${r.kind} is not theme/brand/telemetry/terms/sim-color/art` } ); continue; }
    for ( const f of r.files ) {
      filesChecked++;
      if ( !isAllowed( r.kind, r.repo, f, allow ) ) { failures.push( { id: r.id, what: 'rule', reason: `${r.kind} rule may touch ${r.repo}/${f}, not allow-listed` } ); }
    }
  }
  let passed = 0;
  for ( const rec of records ) {
    const before = failures.length;
    if ( rec.success === false ) { failures.push( { id: rec.id, what: 'record', reason: 'build failed (no patch record to check)' } ); }
    for ( const line of rec.patches || [] ) {
      const p = parsePatchLine( line );
      if ( !p.id ) { failures.push( { id: rec.id, what: 'record', reason: `unparsed patch line ${line.slice( 0, 80 )}` } ); continue; }
      const rule = ruleById.get( p.id );
      if ( !rule ) { failures.push( { id: rec.id, what: 'record', reason: `unknown patch rule ${p.id}` } ); continue; }
      for ( const f of p.written ) {
        filesChecked++;
        if ( !isAllowed( rule.kind, rule.repo, f, allow ) ) { failures.push( { id: rec.id, what: 'record', reason: `${p.id} wrote ${rule.repo}/${f}, not allow-listed` } ); }
      }
    }
    for ( const o of rec.overlays || [] ) {
      if ( !overlayAllow.some( re => re.test( o ) ) ) { failures.push( { id: rec.id, what: 'overlay', reason: `build-config overlay not allow-listed: ${o.slice( 0, 80 )}` } ); }
    }
    if ( ( rec.trackedChangesAfterBuild || [] ).length ) { failures.push( { id: rec.id, what: 'revert', reason: `checkout not clean after build: ${rec.trackedChangesAfterBuild.slice( 0, 3 ).join( ', ' )}` } ); }
    if ( failures.length === before ) { passed++; }
  }
  return { passed, total: records.length, failures, rulesChecked: rules.length, filesChecked };
}

// ---------------------------------------------------------------------------------------------------
// V10c: private-name scan (counts and file names only)
// ---------------------------------------------------------------------------------------------------

/**
 * Names from the private file: one per line, trimmed; lines shorter than 2 characters and `#` comments
 * are ignored (same rule as tests/site/site-browser.test.mjs).
 * @param {string} text
 * @returns {string[]}
 */
export function parseNames( text ) {
  return text.split( '\n' ).map( s => s.trim() ).filter( s => s.length >= 2 && !s.startsWith( '#' ) );
}

/**
 * The byte sequences one name can take inside a built file: UTF-8 in NFC and NFD, JavaScript `\uXXXX`
 * escapes (both hex cases) and HTML numeric entities (decimal and hex), since chipper and the site
 * emit non-ASCII text in each of these forms.
 * @param {string} name
 * @returns {Buffer[]}
 */
export function nameNeedles( name ) {
  const forms = new Set( [ name.normalize( 'NFC' ), name.normalize( 'NFD' ) ] );
  const out = new Set();
  for ( const f of forms ) {
    out.add( f );
    if ( /[^\x00-\x7f]/.test( f ) ) {
      const units = [ ...f ].flatMap( ch => {
        const cp = ch.codePointAt( 0 );
        return cp < 0x80 ? [ ch ] : [ ...ch ].map( u => u.charCodeAt( 0 ) );
      } );
      const esc = upper => units.map( u => ( typeof u === 'string' ? u : `\\u${u.toString( 16 ).padStart( 4, '0' )[ upper ? 'toUpperCase' : 'toLowerCase' ]()}` ) ).join( '' );
      out.add( esc( false ) );
      out.add( esc( true ) );
      out.add( [ ...f ].map( ch => ( ch.codePointAt( 0 ) < 0x80 ? ch : `&#${ch.codePointAt( 0 )};` ) ).join( '' ) );
      out.add( [ ...f ].map( ch => ( ch.codePointAt( 0 ) < 0x80 ? ch : `&#x${ch.codePointAt( 0 ).toString( 16 )};` ) ).join( '' ) );
    }
  }
  return [ ...out ].map( s => Buffer.from( s, 'utf8' ) );
}

/**
 * Counts name hits in one file's bytes. Returns only a number, never which name matched.
 * @param {Buffer} buf
 * @param {Buffer[][]} needlesPerName
 * @returns {number}
 */
export function countHits( buf, needlesPerName ) {
  let hits = 0;
  for ( const needles of needlesPerName ) {
    for ( const n of needles ) {
      let at = buf.indexOf( n );
      while ( at !== -1 ) { hits++; at = buf.indexOf( n, at + n.length ); }
    }
  }
  return hits;
}

/**
 * Scans files for the names. The result carries counts and file labels only; `namesDigest` lets two
 * runs be compared without showing the names.
 * @param {{ label: string, read: () => Buffer }[]} files
 * @param {string[]} names
 * @returns {{ scanned: number, names: number, namesDigest: string, hitFiles: { file: string, hits: number }[], totalHits: number }}
 */
export function scanForNames( files, names ) {
  const needles = names.map( nameNeedles );
  const hitFiles = [];
  let totalHits = 0;
  for ( const f of files ) {
    const n = countHits( f.read(), needles );
    if ( n ) { hitFiles.push( { file: f.label, hits: n } ); totalHits += n; }
  }
  return { scanned: files.length, names: names.length,
           namesDigest: createHash( 'sha256' ).update( names.join( '\n' ) ).digest( 'hex' ).slice( 0, 12 ),
           hitFiles, totalHits };
}

// ---------------------------------------------------------------------------------------------------
// npm test run → V4, V5, V6, V10a
// ---------------------------------------------------------------------------------------------------

/**
 * Which tests of the npm test run count for which V-item. A test belongs to a group when its file is
 * listed or its name matches. Group members must pass and must not be skipped.
 */
export const TEST_GROUPS = Object.freeze( {
  V4: { files: [ 'tests/drawer/core.test.mjs' ], names: [ /^V4\b/, /^real build: / ] },
  // exclusions.test.mjs pins V5 bullet 3 (a feature that fails V3 leaves the build).
  V5: { files: [ 'tests/drawer/hash.test.mjs', 'tests/drawer/status.test.mjs', 'tests/status/status-tools.test.mjs', 'tests/verify/exclusions.test.mjs' ], names: [ /^V5\b/ ] },
  V6: { files: [ 'tests/site/site.test.mjs', 'tests/site/site-browser.test.mjs' ], names: [] },
  V10a: { files: [ 'tests/theme/no-literals.test.mjs', 'tests/drawer/literals.test.mjs', 'tests/theme/tokens.test.mjs' ], names: [] }
} );

/**
 * @param {{ event: string, name: string, file: string|null, skip: any, todo: any, error?: string|null }[]} events
 * @param {string} repoRoot - to make `file` repo-relative
 * @returns {Record<string, { passed: number, total: number, failures: object[] }>} V4, V5, V6, V10a and TEST
 */
export function groupTestEvents( events, repoRoot ) {
  const rel = f => ( f ? f.replace( repoRoot.replace( /\/$/, '' ) + '/', '' ) : '' );
  const out = {};
  const tally = ( key, e, strictSkip ) => {
    const g = out[ key ] || ( out[ key ] = { passed: 0, total: 0, failures: [], skipped: 0 } );
    g.total++;
    if ( e.event === 'fail' ) { g.failures.push( { id: `${rel( e.file )}`, error: `${e.name}: ${e.error || 'failed'}` } ); return; }
    if ( e.skip || e.todo ) {
      g.skipped++;
      if ( strictSkip ) { g.failures.push( { id: `${rel( e.file )}`, error: `${e.name}: 건너뜀 (${typeof e.skip === 'string' ? e.skip : 'skip'})` } ); return; }
    }
    g.passed++;
  };
  for ( const e of events ) {
    tally( 'TEST', e, false );
    for ( const [ key, g ] of Object.entries( TEST_GROUPS ) ) {
      if ( g.files.includes( rel( e.file ) ) || g.names.some( re => re.test( e.name ) ) ) { tally( key, e, true ); }
    }
  }
  for ( const key of [ ...Object.keys( TEST_GROUPS ), 'TEST' ] ) { out[ key ] = out[ key ] || { passed: 0, total: 0, failures: [], skipped: 0 }; }
  return out;
}

/**
 * Runs async jobs with at most `size` in flight; results keep input order.
 * @template T, R
 * @param {T[]} items
 * @param {number} size
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export async function pool( items, size, fn ) {
  const out = new Array( items.length );
  let next = 0;
  const worker = async () => {
    while ( next < items.length ) {
      const i = next++;
      out[ i ] = await fn( items[ i ], i );
    }
  };
  await Promise.all( Array.from( { length: Math.max( 1, Math.min( size, items.length ) ) }, worker ) );
  return out;
}

// ---------------------------------------------------------------------------------------------------- V15 parts and time budgets

/**
 * V13, V14 and V16 child processes: the limit they had before V15 got its own budgets (they finish in 1-10 min under the gate's load).
 */
export const SCENE_CHECK_TIMEOUT_MS = 15 * 60 * 1000;

/** V15 operations that check-scene-ops repeats on every scene screen (or on the row's `screen` only). */
export const V15_SCREEN_WIDE_OPS = Object.freeze( [ 'reset-all', 'pause', 'zoom', 'resize' ] );

/**
 * V15 time budget per part, from runs of the exact verify command on software GL (docs/verify.md, 2026-11-12). The budget bounds a
 * hang; it is not a pass criterion: `slack` covers the gate's own load (3 SwiftShader checks at once, each ~12 of 32 cores) and other
 * sessions'. Units: `startMs` one browser and its page loads, `opMs` one operation row of the 「ops」 part (per screen for a screen-wide
 * one), `coverPassMs` one no-cover pass (one pose or state x one size x one view), `hitboxProbeMs` one hitbox probe (pose x view).
 */
export const V15_BUDGET = Object.freeze( { startMs: 120000, opMs: 40000, coverPassMs: 10000, hitboxProbeMs: 30000, slack: 4 } );

/**
 * V15 split into child processes, each with its own browser and time budget, so that one slow operation no longer takes the verdict of
 * the others with it (2026-11-12: 27 of 61 scenes hit the single 15 min limit, no-cover alone took 954 s of friction's 1474 s):
 *   ops        every operation kind except no-cover and hitbox (`--only`);
 *   hitbox     `--only hitbox` (check-scene-ops adds a default row when the table has none);
 *   no-cover   `--only no-cover`, one part per scene screen (`--screen n`) when it measures more than one screen.
 * The three `--only` lists together are exactly `kinds` (every operation kind truth.json may hold), so no operation is ever left out.
 * @param {any} truth - the truth table embedded in the published file
 * @param {{ kinds: string[], sizesOf: (row: any) => number, screenOrbit: (truth: any, screen: any) => string, budget?: typeof V15_BUDGET }} o
 *   sizesOf: how many sizes no-cover measures for a row (wide + phone)
 * @returns {{ label: string, args: string[], units: number, budgetMs: number }[]}
 */
export function v15Parts( truth, o ) {
  const b = o.budget || V15_BUDGET;
  const screens = truth.screens || [];
  const rows = truth.operations || [];
  const onScreens = row => ( row.screen !== undefined ? screens.filter( s => s.index === row.screen ) : screens );
  const forScreen = ( list, s ) => ( list || [] ).filter( q => q.screen === undefined || q.screen === s.index );
  const budget = ( unitMs, units ) => Math.round( b.slack * ( b.startMs + unitMs * units ) );
  const opsKinds = o.kinds.filter( k => k !== 'no-cover' && k !== 'hitbox' );
  if ( opsKinds.length + 2 !== o.kinds.length || !o.kinds.includes( 'no-cover' ) || !o.kinds.includes( 'hitbox' ) ) {
    throw new Error( `V15 parts: the operation kinds must hold no-cover and hitbox once each (${o.kinds.join( ', ' )})` );
  }
  const opsUnits = rows.filter( r => opsKinds.includes( r.op ) && !r.na )
    .reduce( ( n, r ) => n + ( V15_SCREEN_WIDE_OPS.includes( r.op ) ? onScreens( r ).length : 1 ), 0 );
  const hitRows = rows.some( r => r.op === 'hitbox' ) ? rows.filter( r => r.op === 'hitbox' && !r.na ) : [ { op: 'hitbox' } ];
  const probes = hitRows.reduce( ( n, r ) => n + onScreens( r ).reduce( ( m, s ) => {
    const views = ( r.views || [ { mode: 'fixed' }, { mode: 'orbit' } ] ).filter( v => v.mode === 'fixed' || o.screenOrbit( truth, s ) === 'interactive' );
    return m + forScreen( r.poses || [ { name: 'start' } ], s ).length * views.length;
  }, 0 ), 0 );
  const coverRows = rows.filter( r => r.op === 'no-cover' && !r.na );
  // one pass per (start, each pose, each named state, the start's reverse-order re-check) x size x view
  const passesOn = s => coverRows.filter( r => onScreens( r ).includes( s ) ).reduce( ( n, r ) => {
    const named = ( r.states || [] ).map( name => ( truth.states || [] ).find( st => st.name === name ) || { name } );
    const views = o.screenOrbit( truth, s ) === 'none' ? 1 : 2;
    return n + ( 2 + forScreen( r.poses, s ).length + forScreen( named, s ).length ) * o.sizesOf( r ) * views;
  }, 0 );
  const covered = screens.filter( s => passesOn( s ) > 0 );
  const coverParts = covered.length > 1 ?
    covered.map( s => ( { label: `no-cover screen ${s.index}`, args: [ '--only', 'no-cover', '--screen', String( s.index ) ], units: passesOn( s ), budgetMs: budget( b.coverPassMs, passesOn( s ) ) } ) ) :
    [ { label: 'no-cover', args: [ '--only', 'no-cover' ], units: covered.length ? passesOn( covered[ 0 ] ) : 0, budgetMs: budget( b.coverPassMs, covered.length ? passesOn( covered[ 0 ] ) : 0 ) } ];
  return [
    { label: 'ops', args: [ '--only', opsKinds.join( ',' ) ], units: opsUnits, budgetMs: budget( b.opMs, opsUnits ) },
    { label: 'hitbox', args: [ '--only', 'hitbox' ], units: probes, budgetMs: budget( b.hitboxProbeMs, probes ) },
    ...coverParts
  ];
}

/**
 * One scene's V15 verdict from its parts: it passes only when there is at least one part and every part passed. `ms` adds the parts up
 * (machine time, not wall time: the parts may run side by side); `parts` keeps each part's own result.
 * @param {string} id
 * @param {{ part: string, ok: boolean, exitCode: number, ms: number, budgetMs: number, error: string|null }[]} parts
 */
export function mergeSceneParts( id, parts ) {
  const bad = parts.filter( p => !p.ok );
  const ok = parts.length > 0 && bad.length === 0;
  return {
    id, ok, exitCode: ok ? 0 : ( bad.find( p => p.exitCode )?.exitCode || 1 ), ms: parts.reduce( ( n, p ) => n + ( p.ms || 0 ), 0 ),
    error: ok ? null : parts.length ? bad.map( p => `${p.part}: ${p.error || `exit ${p.exitCode}`}` ).join( ' | ' ) : 'no V15 part ran',
    parts
  };
}
