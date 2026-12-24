// Pure drawer logic shared by the browser runtime (inlined into the built sim) and the node tests.
// Classic script: no import/export, no DOM. It only assigns globalThis.BsshsDrawerCore, so the same
// file works as an inline <script> and as a side-effect module import in node.
// No design values here (they come from theme/tokens.json through CSS variables).
( function( root ) {
  'use strict';

  const BOM = '\uFEFF';
  const STORAGE_PREFIX = 'bsshs:log:';

  /**
   * localStorage key of one sim's log for one measurement-definition version.
   * @param {string} simId
   * @param {number} version - drawer.json schemaVersion
   * @returns {string}
   */
  function storageKey( simId, version ) {
    return `${STORAGE_PREFIX}${simId}:v${version}`;
  }

  /**
   * @param {string} key
   * @returns {{ simId: string, version: number }|null}
   */
  function parseStorageKey( key ) {
    const m = /^bsshs:log:(.+):v(\d+)$/.exec( String( key ) );
    return m ? { simId: m[ 1 ], version: Number( m[ 2 ] ) } : null;
  }

  /** Strips the bidi embedding marks PhET wraps around translated strings. @param {string} s */
  function cleanName( s ) {
    return String( s == null ? '' : s ).replace( /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '' ).trim();
  }

  /**
   * Value in the class unit: value × factor + offset.
   * @param {number|null} value
   * @param {{ unit: string, factor: number, offset?: number }|undefined} classUnit
   * @returns {number|null}
   */
  function classValue( value, classUnit ) {
    if ( value === null || value === undefined || !Number.isFinite( value ) || !classUnit ) { return null; }
    return value * classUnit.factor + ( classUnit.offset || 0 );
  }

  /** @param {string} name @param {string} unit */
  const label = ( name, unit ) => ( unit ? `${name} (${unit})` : name );

  /**
   * Table / CSV / graph columns for a measurement list: one column per item in the sim unit, plus one
   * in the class unit when the item has a conversion.
   * @param {{ key: string, name: string, unit: string, classUnit?: object }[]} measurements
   * @returns {{ id: string, key: string, name: string, unit: string, label: string, isClass: boolean }[]}
   */
  function columnsFor( measurements ) {
    const out = [];
    for ( const m of measurements ) {
      out.push( { id: m.key, key: m.key, name: m.name, unit: m.unit || '', label: label( m.name, m.unit ), isClass: false } );
      if ( m.classUnit ) {
        out.push( { id: `${m.key}@class`, key: m.key, name: m.name, unit: m.classUnit.unit, label: label( m.name, m.classUnit.unit ), isClass: true } );
      }
    }
    return out;
  }

  /**
   * Cell value of a column for a row.
   * @param {{ values: Record<string, number|null> }} row
   * @param {{ key: string, isClass: boolean }} col
   * @param {{ key: string, classUnit?: object }[]} measurements
   * @returns {number|null}
   */
  function cellValue( row, col, measurements ) {
    const v = row.values ? row.values[ col.key ] : null;
    if ( v === null || v === undefined || !Number.isFinite( v ) ) { return null; }
    if ( !col.isClass ) { return v; }
    const m = measurements.find( x => x.key === col.key );
    return classValue( v, m && m.classUnit );
  }

  /** @param {number} n */
  const pad = n => String( n ).padStart( 2, '0' );

  /**
   * Local time as YYYY-MM-DD HH:MM:SS.
   * @param {string|number|Date} t
   * @returns {string}
   */
  function formatTime( t ) {
    const d = new Date( t );
    if ( Number.isNaN( d.getTime() ) ) { return ''; }
    return `${d.getFullYear()}-${pad( d.getMonth() + 1 )}-${pad( d.getDate() )} ${pad( d.getHours() )}:${pad( d.getMinutes() )}:${pad( d.getSeconds() )}`;
  }

  /** @param {string} s */
  function csvCell( s ) {
    const t = String( s );
    return /[",\r\n]/.test( t ) ? `"${t.replace( /"/g, '""' )}"` : t;
  }

  /**
   * CSV text of a log, with a UTF-8 BOM so Excel opens Korean headers correctly. CRLF line ends.
   * @param {{ measurements: object[], rows: { time: string, screen: string, values: object }[] }} log
   * @returns {string}
   */
  function toCsv( log ) {
    const cols = columnsFor( log.measurements );
    const lines = [ [ '시각', '화면', ...cols.map( c => c.label ) ].map( csvCell ).join( ',' ) ];
    for ( const r of log.rows ) {
      const cells = [ formatTime( r.time ), r.screen || '' ];
      for ( const c of cols ) {
        const v = cellValue( r, c, log.measurements );
        cells.push( v === null ? '' : String( v ) );
      }
      lines.push( cells.map( csvCell ).join( ',' ) );
    }
    return BOM + lines.join( '\r\n' ) + '\r\n';
  }

  /**
   * Keeps only the declared keys; non-finite numbers become null.
   * @param {{ key: string }[]} measurements
   * @param {Record<string, unknown>|null|undefined} raw
   * @returns {Record<string, number|null>}
   */
  function sanitizeValues( measurements, raw ) {
    const out = {};
    for ( const m of measurements ) {
      const v = raw ? raw[ m.key ] : null;
      out[ m.key ] = typeof v === 'number' && Number.isFinite( v ) ? v : null;
    }
    return out;
  }

  /**
   * Least-squares line through the points.
   * @param {{ x: number, y: number }[]} points
   * @returns {{ slope: number, intercept: number, r2: number|null, n: number }|null} null if under 2 distinct x
   */
  function linearFit( points ) {
    const p = points.filter( q => Number.isFinite( q.x ) && Number.isFinite( q.y ) );
    const n = p.length;
    if ( n < 2 ) { return null; }
    let sx = 0, sy = 0;
    for ( const q of p ) { sx += q.x; sy += q.y; }
    const mx = sx / n, my = sy / n;
    let sxx = 0, sxy = 0, syy = 0;
    for ( const q of p ) {
      sxx += ( q.x - mx ) * ( q.x - mx );
      sxy += ( q.x - mx ) * ( q.y - my );
      syy += ( q.y - my ) * ( q.y - my );
    }
    if ( sxx === 0 ) { return null; }
    const slope = sxy / sxx;
    const intercept = my - slope * mx;
    const r2 = syy === 0 ? null : ( sxy * sxy ) / ( sxx * syy );
    return { slope, intercept, r2, n };
  }

  const SUPERSCRIPT = { '-': '\u207B', 0: '\u2070', 1: '\u00B9', 2: '\u00B2', 3: '\u00B3', 4: '\u2074', 5: '\u2075', 6: '\u2076', 7: '\u2077', 8: '\u2078', 9: '\u2079' };
  /** @param {number} n - integer exponent @returns {string} e.g. -4 -> superscript minus, four */
  const superscript = n => String( n ).split( '' ).map( c => SUPERSCRIPT[ c ] ).join( '' );

  /** Significant digits of a displayed number unless a measurement item says otherwise (`precision`). */
  const DEFAULT_DIGITS = 4;

  /**
   * Short display form of a number for people (4 significant digits unless `digits` is given; very large/small
   * numbers as mantissa×10 with a Unicode superscript exponent, e.g. 6.667×10⁻⁴). On screen only: the CSV uses
   * String(value), which stays machine-readable (0.0006667, 6.667e-7).
   * @param {number|null} v
   * @param {number} [digits] - significant digits (1-8), default 4
   * @returns {string}
   */
  function formatNumber( v, digits ) {
    if ( v === null || v === undefined || !Number.isFinite( v ) ) { return '–'; }
    if ( v === 0 ) { return '0'; }
    const d = Number.isInteger( digits ) && digits >= 1 && digits <= 8 ? digits : DEFAULT_DIGITS;
    const a = Math.abs( v );
    if ( a >= 1e5 || a < 1e-3 ) {
      const [ mant, exp ] = v.toExponential( d - 1 ).split( 'e' );
      return `${String( Number( mant ) )}×10${superscript( Number( exp ) )}`;
    }
    return String( Number( v.toPrecision( d ) ) );
  }

  /** formatNumber with a real minus sign (U+2212), for the drawer's cards and tables. @param {number|null} v @param {number} [digits] */
  const displayNumber = ( v, digits ) => formatNumber( v, digits ).replace( /^-/, '\u2212' );

  /** V3 default tolerances (changeable per case with relTol, per run with the runner flags). */
  const DEFAULT_REL_TOL = 0.01;
  const DEFAULT_ABS_TOL = 1e-9;

  /**
   * Compares adapter values with a cases.json `expect` block.
   * Non-zero expected value: |actual − value| ≤ relTol·|value| (relTol: the case's, else 1%).
   * Expected value 0: |actual| ≤ absTol (default 1e-9), since a relative tolerance of 0 is meaningless.
   * @param {Record<string, { value: number, relTol?: number }>} expect
   * @param {Record<string, number|null>} values
   * @param {{ relTol?: number, absTol?: number }} [defaults]
   * @returns {{ key: string, expected: number, actual: number|null, mode: 'relative'|'absolute', tol: number, error: number|null, ok: boolean }[]}
   */
  function checkExpect( expect, values, defaults ) {
    const d = defaults || {};
    const relDefault = d.relTol === undefined ? DEFAULT_REL_TOL : d.relTol;
    const absTol = d.absTol === undefined ? DEFAULT_ABS_TOL : d.absTol;
    return Object.keys( expect ).map( key => {
      const want = expect[ key ];
      const actual = values && typeof values[ key ] === 'number' && Number.isFinite( values[ key ] ) ? values[ key ] : null;
      const zero = want.value === 0;
      const tol = zero ? absTol : ( want.relTol === undefined ? relDefault : want.relTol );
      const error = actual === null ? null : ( zero ? Math.abs( actual ) : Math.abs( actual - want.value ) / Math.abs( want.value ) );
      return { key, expected: want.value, actual, mode: zero ? 'absolute' : 'relative', tol, error, ok: error !== null && error <= tol };
    } );
  }

  /**
   * When every variable of a lessons formula is a constant or a measurement item, the substituted
   * values (in the formula's own unit: the class unit when the item has one). Otherwise null.
   * @param {{ variables: { key: string, symbol: string, name: string, unit: string, constant?: number }[] }} formula
   * @param {{ key: string, unit: string, classUnit?: object }[]} measurements
   * @param {Record<string, number|null>} values - sim-unit values from the adapter
   * @returns {{ symbol: string, name: string, value: number|null, unit: string, constant: boolean }[]|null}
   */
  function substitution( formula, measurements, values ) {
    const byKey = new Map( measurements.map( m => [ m.key, m ] ) );
    const vars = formula.variables || [];
    if ( !vars.length || !vars.some( v => !( 'constant' in v ) ) ) { return null; }
    const out = [];
    for ( const v of vars ) {
      if ( 'constant' in v ) {
        out.push( { symbol: v.symbol, name: v.name, value: v.constant, unit: v.unit, constant: true } );
        continue;
      }
      const m = byKey.get( v.key );
      if ( !m ) { return null; }
      const raw = values ? values[ v.key ] : null;
      const useClass = m.classUnit && ( v.unit === m.classUnit.unit || v.unit !== m.unit );
      const value = useClass ? classValue( raw, m.classUnit ) : ( Number.isFinite( raw ) ? raw : null );
      out.push( { symbol: v.symbol, name: v.name, value, unit: useClass ? m.classUnit.unit : m.unit, constant: false } );
    }
    return out;
  }

  /**
   * Points of one series for a graph, optionally restricted to one screen.
   * @param {object[]} rows
   * @param {{ key: string, isClass: boolean }} xCol
   * @param {{ key: string, isClass: boolean }} yCol
   * @param {object[]} measurements
   * @param {string|null} [screen]
   * @returns {{ x: number, y: number }[]}
   */
  function seriesPoints( rows, xCol, yCol, measurements, screen ) {
    const out = [];
    for ( const r of rows ) {
      if ( screen && r.screen !== screen ) { continue; }
      const x = cellValue( r, xCol, measurements );
      const y = cellValue( r, yCol, measurements );
      if ( x !== null && y !== null ) { out.push( { x, y } ); }
    }
    return out;
  }

  /**
   * "Nice" axis ticks covering [min, max].
   * @param {number} min
   * @param {number} max
   * @param {number} count - tick count (theme/tokens.json drawer.graph.tickCount)
   * @returns {number[]}
   */
  // @canvas:begin
  function niceTicks( min, max, count ) {
    if ( !Number.isFinite( min ) || !Number.isFinite( max ) || !( count > 0 ) ) { return []; }
    if ( min === max ) { const d = Math.abs( min ) || 1; min -= d / 2; max += d / 2; }
    const raw = ( max - min ) / count;
    const mag = Math.pow( 10, Math.floor( Math.log10( raw ) ) ); // math: decimal magnitude
    const step = [ 1, 2, 5, 10 ].map( k => k * mag ).find( s => s >= raw ) || 10 * mag; // math: 1-2-5 decade series
    const out = [];
    for ( let v = Math.ceil( min / step ) * step; v <= max + step * 1e-9; v += step ) { out.push( Number( v.toPrecision( 12 ) ) ); } // math: float clean-up
    return out;
  }
  // @canvas:end

  /**
   * Unit of a fitted slope dy/dx. A reciprocal x unit ("/s") multiplies instead of nesting a slash,
   * and a compound x unit is parenthesized.
   * @param {string} uy
   * @param {string} ux
   * @returns {string}
   */
  function slopeUnit( uy, ux ) {
    uy = uy || '';
    ux = ux || '';
    if ( !ux ) { return uy; }
    if ( ux.startsWith( '/' ) ) { const inv = ux.slice( 1 ); return uy ? `${uy}·${inv}` : inv; }
    const den = /[/·*]/.test( ux ) ? `(${ux})` : ux;
    return uy ? `${uy}/${den}` : `1/${den}`;
  }


  /** How many measurement items become 「지금 측정」 cards when drawer.json marks none as `primary`. */
  const DEFAULT_PRIMARY_COUNT = 4;
  /** Heading of the 「자세히」 items that have no `group`. */
  const UNGROUPED_NAME = '그 밖의 값';

  /**
   * Splits a drawer.json measurement list into the 「지금 측정」 cards and the grouped 「자세히」 rest.
   * Cards: the items with `primary: true`, sorted by `order` (items without one keep their declared position after
   * the ordered ones); none marked → the first DEFAULT_PRIMARY_COUNT items. The rest keeps the declared order inside
   * each group; groups follow `groups` (drawer.json), items without a known group come last under UNGROUPED_NAME.
   * @param {object[]} measurements
   * @param {{ id: string, name: string }[]} [groups]
   * @returns {{ primary: object[], groups: { id: string, name: string, items: object[] }[] }}
   */
  function splitMeasurements( measurements, groups ) {
    const at = new Map( measurements.map( ( m, i ) => [ m.key, i ] ) );
    let primary = measurements.filter( m => m.primary === true );
    if ( !primary.length ) { primary = measurements.slice( 0, DEFAULT_PRIMARY_COUNT ); }
    const rank = m => ( Number.isFinite( m.order ) ? m.order : Infinity );
    primary = primary.slice().sort( ( a, b ) => ( rank( a ) === rank( b ) ? at.get( a.key ) - at.get( b.key ) : rank( a ) - rank( b ) ) );
    const isPrimary = new Set( primary.map( m => m.key ) );
    const rest = measurements.filter( m => !isPrimary.has( m.key ) );
    const known = ( groups || [] ).map( g => ( { id: g.id, name: g.name, items: [] } ) );
    const other = { id: '', name: UNGROUPED_NAME, items: [] };
    for ( const m of rest ) { ( known.find( g => g.id === m.group ) || other ).items.push( m ); }
    return { primary, groups: [ ...known, other ].filter( g => g.items.length ) };
  }

  /**
   * What a card or a detail row shows for one item: the number in the sim unit, and the same value in the class
   * unit when the item has a conversion. `text` is '–' without a value. `shownUnit` (from the adapter's displayUnits()) names
   * one of the item's `displayUnits` ({ unit, factor }: shown value = value × factor): the number is shown in that unit.
   * @param {{ unit: string, classUnit?: { unit: string, factor: number, offset?: number }, precision?: number, displayUnits?: { unit: string, factor: number }[] }} m
   * @param {number|null} value - sim-unit value
   * @param {string|null} [shownUnit]
   * @returns {{ text: string, unit: string, classText: string|null, classUnit: string|null }}
   */
  function displayValue( m, value, shownUnit ) {
    const has = value !== null && value !== undefined && Number.isFinite( value );
    const cv = has && m.classUnit ? classValue( value, m.classUnit ) : null;
    // displayUnits (presentation only): the unit the sim itself shows in its current state (the adapter names it), e.g. cm in
    // wave-interference's water and sound scenes, where the record unit is nm. Records, CSV, graphs and the class unit are unchanged.
    const alt = shownUnit && Array.isArray( m.displayUnits ) ? m.displayUnits.find( u => u.unit === shownUnit ) : null;
    return {
      text: displayNumber( has ? ( alt ? value * alt.factor : value ) : null, m.precision ),
      unit: has ? ( alt ? alt.unit : m.unit || '' ) : '',
      classText: cv === null ? null : displayNumber( cv, m.precision ),
      classUnit: cv === null ? null : m.classUnit.unit
    };
  }

  // ------------------------------------------------------------------ typesetting (the TeX subset of data/lessons)
  const GREEK = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω'
  };
  const MACRO_SYMBOL = {
    pm: '±', approx: '≈', ll: '≪', gg: '≫', cdot: '·', circ: '°', dots: '…', ldots: '…', uparrow: '↑', downarrow: '↓', rangle: '⟩',
    langle: '⟨', times: '×', neq: '≠', leq: '≤', geq: '≥', propto: '∝', infty: '∞', to: '→', rightarrow: '→', hbar: 'ħ', ell: 'ℓ', partial: '∂'
  };
  const OPERATOR_NAMES = new Set( [ 'sin', 'cos', 'tan', 'sec', 'cot', 'arcsin', 'arccos', 'arctan', 'ln', 'log', 'exp', 'max', 'min', 'lim' ] );
  const SPACING = { ',': 'thin', ';': 'thin', ':': 'thin', ' ': 'space', quad: 'quad', qquad: 'qquad', '!': 'none' };
  const SCRIPT_CAPITAL = { E: 'ℰ', B: 'ℬ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ' };

  /**
   * Parses the TeX subset the lessons use into a small tree (frac, sqrt, sub/superscripts, \text, greek letters,
   * \left \right, cases). Throws on anything else, so the caller can show the plain `expr` instead.
   * Nodes: { k: 'v'|'n'|'op'|'text'|'sp'|'delim'|'frac'|'sqrt'|'ss'|'cases'|'grp', ... }.
   * @param {string} tex
   * @returns {object[]}
   */
  function typeset( tex ) {
    const src = String( tex );
    let i = 0;
    const fail = why => { throw new Error( `typeset: ${why} at ${i} in ${JSON.stringify( src )}` ); };
    const peek = () => src[ i ];

    /** The braces group or single token that follows a macro or a script mark. */
    function arg() {
      while ( peek() === ' ' ) { i++; }
      if ( peek() === '{' ) { i++; const c = list( '}' ); i++; return c; }
      if ( i >= src.length ) { fail( 'missing argument' ); }
      const n = atom();
      return n ? [ n ] : [];
    }

    function macroName() {
      const m = /^[a-zA-Z]+/.exec( src.slice( i ) );
      if ( m ) { i += m[ 0 ].length; return m[ 0 ]; }
      return src[ i++ ];
    }

    function rawText() {
      while ( peek() === ' ' ) { i++; }
      if ( peek() !== '{' ) { fail( 'expected {' ); }
      const end = src.indexOf( '}', i );
      if ( end < 0 ) { fail( 'unclosed {' ); }
      const s = src.slice( i + 1, end );
      i = end + 1;
      return s;
    }

    /** One atom (no scripts); null when it produces nothing (a `\!`). */
    function atom() {
      const c = src[ i ];
      if ( c === '{' ) { i++; const g = list( '}' ); i++; return { k: 'grp', c: g }; }
      if ( c === '\\' ) {
        i++;
        const name = macroName();
        if ( name in GREEK ) { return { k: 'v', s: GREEK[ name ], upright: name[ 0 ] === name[ 0 ].toUpperCase() }; }
        if ( name in MACRO_SYMBOL ) { return { k: 'n', s: MACRO_SYMBOL[ name ] }; }
        if ( OPERATOR_NAMES.has( name ) ) { return { k: 'op', s: name }; }
        if ( name in SPACING ) { return SPACING[ name ] === 'none' ? null : { k: 'sp', w: SPACING[ name ] }; }
        if ( name === 'frac' || name === 'tfrac' || name === 'dfrac' ) { const n = arg(); const d = arg(); return { k: 'frac', n, d }; }
        if ( name === 'sqrt' ) { return { k: 'sqrt', c: arg() }; }
        if ( name === 'text' || name === 'mathrm' || name === 'operatorname' ) { return { k: 'text', s: rawText() }; }
        if ( name === 'mathcal' ) { const s = rawText(); return { k: 'v', s: SCRIPT_CAPITAL[ s ] || s, upright: true }; }
        if ( name === 'left' || name === 'right' ) {
          const d = src[ i++ ];
          if ( d === '.' ) { return null; }
          if ( !'()[]|'.includes( d ) ) { fail( `unsupported delimiter ${d}` ); }
          return { k: 'delim', s: d };
        }
        if ( name === 'begin' ) {
          if ( rawText() !== 'cases' ) { fail( 'only cases' ); }
          const rows = [ [ [] ] ];
          for ( ;; ) {
            const cell = list( '&\\' );
            rows[ rows.length - 1 ][ rows[ rows.length - 1 ].length - 1 ] = cell;
            if ( src.startsWith( '\\end', i ) ) { i += 4; if ( rawText() !== 'cases' ) { fail( 'bad \\end' ); } break; }
            if ( src[ i ] === '&' ) { i++; rows[ rows.length - 1 ].push( [] ); continue; }
            if ( src.startsWith( '\\\\', i ) ) { i += 2; rows.push( [ [] ] ); continue; }
            fail( 'bad cases' );
          }
          return { k: 'cases', rows };
        }
        return fail( `unsupported macro \\${name}` );
      }
      if ( /[0-9]/.test( c ) ) { const m = /^[0-9]+(\.[0-9]+)?/.exec( src.slice( i ) ); i += m[ 0 ].length; return { k: 'n', s: m[ 0 ] }; }
      if ( /[a-zA-Z]/.test( c ) ) { i++; return { k: 'v', s: c }; }
      if ( /[\u03B1-\u03C9]/.test( c ) ) { i++; return { k: 'v', s: c }; }
      if ( /[\u0391-\u03A9]/.test( c ) ) { i++; return { k: 'v', s: c, upright: true }; }
      i++;
      if ( c === '-' ) { return { k: 'n', s: '−' }; }
      if ( c === "'" ) { return { k: 'n', s: '′' }; }
      if ( c === ',' ) { return { k: 'n', s: ',', after: true }; }
      if ( '=+<>()[]|/.!?:;~'.includes( c ) ) { return { k: 'n', s: c, rel: '=<>'.includes( c ) }; }
      if ( c === '^' || c === '_' ) { return fail( 'script without a base' ); }
      return { k: 'text', s: c };
    }

    /** Atoms up to (not including) one of the `stops` characters (or the end). */
    function list( stops ) {
      const out = [];
      while ( i < src.length ) {
        const c = src[ i ];
        if ( stops.includes( c ) && !( c === '\\' && !src.startsWith( '\\\\', i ) && !src.startsWith( '\\end', i ) ) ) { break; }
        if ( c === ' ' || c === '\n' ) { i++; continue; }
        if ( c === '^' || c === '_' ) { fail( 'script without a base' ); }
        let a = atom();
        if ( a === null ) { continue; }
        let sub = null, sup = null;
        while ( peek() === '^' || peek() === '_' ) {
          const mark = src[ i++ ];
          const g = arg();
          if ( mark === '^' ) { if ( sup ) { fail( 'double superscript' ); } sup = g; }
          else { if ( sub ) { fail( 'double subscript' ); } sub = g; }
        }
        if ( sub || sup ) { a = { k: 'ss', base: a, sub, sup }; }
        out.push( a );
      }
      return out;
    }

    const tree = list( '' );
    if ( i < src.length ) { fail( 'trailing text' ); }
    return tree;
  }

  /**
   * Where the CLOSED open button goes so that it covers none of the sim's controls, texts or 3D kit boxes (QA round 17/18: on
   * short phones held sideways the sims' panels fill the right edge's middle). Candidates are whole-pixel places along the window
   * edges, tried in order from the preferred place (the CSS place, `box`):
   *   side (the default): the right edge (outward from the preferred height, up before down at the same distance), then the top
   *   edge (right to left), the left edge (outward from the preferred height), the bottom edge (right to left);
   *   sheet (portrait phone, the button in the top-right corner): the preferred row (right to left), then the right edge (outward
   *   from the preferred height), the left edge, the bottom edge.
   * A place is free when the button's box overlaps no obstacle by any area (touching edges do not overlap). The answer depends
   * only on the inputs, never on an earlier answer, so the same window, screen and content always give the same place.
   * @param {{ width: number, height: number, mode: 'side'|'sheet', box: { x: number, y: number, w: number, h: number },
   *           obstacles: { left: number, top: number, right: number, bottom: number }[] }} o
   * @returns {{ x: number, y: number, edge: 'right'|'left'|'top'|'bottom'|'none', preferred: boolean }|null} null = no free place
   */
  function placeButton( o ) {
    const w = o.box.w, h = o.box.h, obstacles = o.obstacles || [];
    if ( !( w > 0 ) || !( h > 0 ) || w > o.width || h > o.height ) { return null; }
    const maxX = Math.floor( o.width - w ), maxY = Math.floor( o.height - h );
    const clamp = ( v, max ) => Math.min( Math.max( 0, Math.round( v ) ), max );
    const x0 = clamp( o.box.x, maxX ), y0 = clamp( o.box.y, maxY );
    const free = ( x, y ) => !obstacles.some( r => Math.min( x + w, r.right ) - Math.max( x, r.left ) > 0 && Math.min( y + h, r.bottom ) - Math.max( y, r.top ) > 0 );
    const outward = ( start, max ) => { const a = [ start ]; for ( let d = 1; d <= max; d++ ) { if ( start - d >= 0 ) { a.push( start - d ); } if ( start + d <= max ) { a.push( start + d ); } } return a; };
    const leftward = start => { const a = []; for ( let x = start; x >= 0; x-- ) { a.push( x ); } return a; };
    const runs = o.mode === 'sheet' ?
      [ leftward( x0 ).map( x => [ x, y0 ] ), outward( y0, maxY ).map( y => [ maxX, y ] ), outward( y0, maxY ).map( y => [ 0, y ] ), leftward( maxX ).map( x => [ x, maxY ] ) ] :
      [ outward( y0, maxY ).map( y => [ maxX, y ] ), leftward( maxX ).map( x => [ x, 0 ] ), outward( y0, maxY ).map( y => [ 0, y ] ), leftward( maxX ).map( x => [ x, maxY ] ) ];
    for ( const run of runs ) {
      for ( const [ x, y ] of run ) {
        if ( !free( x, y ) ) { continue; }
        const edge = x >= maxX ? 'right' : x <= 0 ? 'left' : y <= 0 ? 'top' : y >= maxY ? 'bottom' : 'none';
        return { x, y, edge, preferred: x === x0 && y === y0 };
      }
    }
    return null;
  }

  root.BsshsDrawerCore = {
    BOM, STORAGE_PREFIX, storageKey, parseStorageKey, cleanName, classValue, columnsFor, cellValue,
    formatTime, toCsv, sanitizeValues, linearFit, formatNumber, substitution, seriesPoints, niceTicks,
    checkExpect, DEFAULT_REL_TOL, DEFAULT_ABS_TOL, slopeUnit,
    displayNumber, splitMeasurements, displayValue, typeset, DEFAULT_PRIMARY_COUNT, UNGROUPED_NAME, placeButton
  };
} )( typeof globalThis !== 'undefined' ? globalThis : window );
