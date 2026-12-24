// scenes/bsshs-compton/callouts.mjs: the 「돌려 보기」 callouts of a phone held upright (390x740, 390x844). QA rounds 6-8: labels placed
// beside their objects frame by frame ran into each other, landed on the wrong object (「X선 관」's leader on the detector at θ 171-180,
// 390x740) and, while the student turned the view, jumped up to 83 px and swapped every ~150 ms.
// The frames are the scene's own id renders recorded live (callout-frames.json.gz: per frame the class of every drawing-buffer pixel
// over the objects, each object drawn flat with depth from the real camera; the anchor candidates on screen; the plate sizes; the boxes
// the kit, the drawer and PhET draw over the canvas): two turns of the view the way a student drags it (QA round 8's path) with the
// layout's state carried from frame to frame as in the scene, and fresh entries into 「돌려 보기」 at many θ and both λ.
// Every judgement below is made on those pixels with geometry written out here, independent of the module's own helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { layoutCallouts, trackCallouts, decodeMask, CODE, REAPPEAR, PAD_MOVING, ANCHOR_BLOCK, HIT_KEEP } from '../../../scenes/bsshs-compton/callouts.mjs';

const { seqs } = JSON.parse( gunzipSync( readFileSync( new URL( './callout-frames.json.gz', import.meta.url ) ) ).toString( 'utf8' ) );
const OBSTACLE = [ 'tube', 'detector', 'electron', 'stand', 'arm', 'arrow', 'wave' ].map( c => CODE[ c ] );
const STATIC = [ 'tube', 'detector', 'electron', 'stand', 'arm' ].map( c => CODE[ c ] );
const MOVING = [ 'arrow', 'wave' ].map( c => CODE[ c ] );
/** forced moves of a plate allowed per turn of the view (QA round 8: 16 changes of place in 18 s for one plate, 14 over 12 px) */
const MOVE_BUDGET = 4;

const frameOf = r => ( {
  view: { x0: 0, y0: 0, x1: r.view[ 0 ], y1: r.view[ 1 ] },
  blocked: r.blocked.map( ( [ x0, y0, x1, y1 ] ) => ( { x0, y0, x1, y1 } ) ),
  items: r.items.map( ( [ id, obj, w, h ] ) => ( { id, obj, w, h } ) ),
  cands: Object.fromEntries( Object.entries( r.cands ).map( ( [ k, v ] ) => [ k, v.map( p => ( p ? { x: p[ 0 ], y: p[ 1 ] } : null ) ) ] ) ),
  mask: decodeMask( r.mask )
} );
/** replays a sequence: the rotations carry the state, every fresh entry starts without one */
const replay = sq => {
  let state = null; const out = [];
  for ( const r of sq.frames ) {
    const f = frameOf( r ), res = layoutCallouts( f, sq.kind === 'rotate' ? state : null );
    state = res.state; out.push( { r, f, places: res.places, state } );
  }
  return out;
};
const ALL = seqs.map( sq => ( { ...sq, steps: replay( sq ) } ) );
const each = fn => { for ( const sq of ALL ) { sq.steps.forEach( ( st, k ) => { for ( const [ id, p ] of Object.entries( st.places ) ) { fn( sq, st, k, id, p ); } } ); } };

// ---- independent pixel geometry ------------------------------------------------------------------------------------------------
/** class of the drawing-buffer pixel that shows css point (x, y) */
const classAt = ( m, x, y ) => { const i = Math.floor( x * m.sx ) - m.x0, j = Math.floor( y * m.sy ) - m.y0; return i < 0 || j < 0 || i >= m.w || j >= m.h ? 0 : m.cls[ j * m.w + i ]; };
/** the buffer pixels whose centre lies inside css box b grown by g, as css centres with their class */
const pixelsIn = ( m, b, g = 0 ) => {
  const out = [];
  for ( let j = Math.max( 0, Math.floor( ( b.y0 - g ) * m.sy ) - m.y0 - 1 ); j < Math.min( m.h, Math.ceil( ( b.y1 + g ) * m.sy ) - m.y0 + 1 ); j++ ) {
    for ( let i = Math.max( 0, Math.floor( ( b.x0 - g ) * m.sx ) - m.x0 - 1 ); i < Math.min( m.w, Math.ceil( ( b.x1 + g ) * m.sx ) - m.x0 + 1 ); i++ ) {
      const x = ( i + m.x0 + 0.5 ) / m.sx, y = ( j + m.y0 + 0.5 ) / m.sy;
      if ( x > b.x0 - g && x < b.x1 + g && y > b.y0 - g && y < b.y1 + g ) { out.push( { x, y, c: m.cls[ j * m.w + i ] } ); }
    }
  }
  return out;
};
const boxOf = p => ( { x0: p.x - p.w / 2, y0: p.y - p.h / 2, x1: p.x + p.w / 2, y1: p.y + p.h / 2 } );
const hit = ( a, b ) => Math.min( a.x1, b.x1 ) - Math.max( a.x0, b.x0 ) > 0 && Math.min( a.y1, b.y1 ) - Math.max( a.y0, b.y0 ) > 0;
/** distance from box b to segment p..q, sampled every ~0.25 px */
const segBox = ( b, p, q ) => {
  const n = Math.max( 8, Math.ceil( Math.hypot( q.x - p.x, q.y - p.y ) * 4 ) ); let m = Infinity;
  for ( let k = 0; k <= n; k++ ) { const x = p.x + ( q.x - p.x ) * k / n, y = p.y + ( q.y - p.y ) * k / n; m = Math.min( m, Math.hypot( Math.max( 0, b.x0 - x, x - b.x1 ), Math.max( 0, b.y0 - y, y - b.y1 ) ) ); }
  return m;
};
const cross = ( a, b, c, d ) => {
  const o = ( p, q, r ) => Math.sign( ( q.x - p.x ) * ( r.y - p.y ) - ( q.y - p.y ) * ( r.x - p.x ) );
  return o( a, b, c ) * o( a, b, d ) <= 0 && o( c, d, a ) * o( c, d, b ) <= 0;
};
const tag = ( sq, k, id ) => `${sq.name} #${k} ${sq.frames[ k ].tag || ''} ${id}`;

test( 'the recorded frames: two turns of the view (390x740, 390x844) and fresh entries at both sizes, θ 0..180, λ 5 and 100 pm', () => {
  const rot = ALL.filter( s => s.kind === 'rotate' ), fresh = ALL.filter( s => s.kind === 'fresh' );
  assert.deepEqual( rot.map( s => s.size ).sort(), [ '390x740', '390x844' ] );
  for ( const s of rot ) { assert.ok( s.frames.length >= 30, s.name ); }
  assert.deepEqual( [ ...new Set( fresh.map( s => s.size ) ) ].sort(), [ '390x740', '390x844' ] );
  const tags = fresh.flatMap( s => s.frames.map( r => r.tag ) ).join( ' ' );
  for ( const t of [ 'θ0 ', 'θ90 ', 'θ176 ', 'θ180 ', 'λ5', 'λ100' ] ) { assert.ok( tags.includes( t.trim() ), t ); }
} );

test( 'anchors: every leader ends on a visible pixel of its own object (the tube, the detector, the electron, the recoil arrow)', () => {
  let n = 0;
  each( ( sq, st, k, id, p ) => {
    const it = st.f.items.find( i => i.id === id );
    assert.equal( classAt( st.f.mask, p.a.x, p.a.y ), CODE[ it.obj ], `${tag( sq, k, id )}: the anchor pixel shows class ${classAt( st.f.mask, p.a.x, p.a.y )}` );
    n++;
  } );
  assert.ok( n > 300, `${n} plates judged` );
} );

test( 'plates: no plate covers a pixel of the tube, the detector, the electron, the stand or the goniometer arm', () => {
  each( ( sq, st, k, id, p ) => {
    const on = pixelsIn( st.f.mask, boxOf( p ) ).filter( q => STATIC.includes( q.c ) );
    assert.equal( on.length, 0, `${tag( sq, k, id )}: ${on.length} object pixels under the plate` );
  } );
} );

test( `plates: a plate chosen anew keeps ${PAD_MOVING} px from the photon waves and the recoil arrow / electron (they move while the sim runs)`, () => {
  let n = 0;
  each( ( sq, st, k, id, p ) => {
    if ( p.why !== 'new' && p.why !== 'forced' ) { return; }
    const near = pixelsIn( st.f.mask, boxOf( p ), PAD_MOVING - 1 ).filter( q => MOVING.includes( q.c ) );
    assert.equal( near.length, 0, `${tag( sq, k, id )}: ${near.length} wave / arrow pixels within ${PAD_MOVING - 1} px` );
    n++;
  } );
  assert.ok( n > 50, `${n} new places judged` );
} );

test( 'plates: no two plates overlap', () => {
  for ( const sq of ALL ) {
    sq.steps.forEach( ( st, k ) => {
      const ps = Object.entries( st.places );
      for ( let i = 0; i < ps.length; i++ ) { for ( let j = i + 1; j < ps.length; j++ ) { assert.ok( !hit( boxOf( ps[ i ][ 1 ] ), boxOf( ps[ j ][ 1 ] ) ), `${tag( sq, k, ps[ i ][ 0 ] )} x ${ps[ j ][ 0 ]}` ); } }
    } );
  }
} );

test( 'leaders: no two leader lines cross or touch', () => {
  for ( const sq of ALL ) {
    sq.steps.forEach( ( st, k ) => {
      const ps = Object.entries( st.places );
      for ( let i = 0; i < ps.length; i++ ) { for ( let j = i + 1; j < ps.length; j++ ) { const [ a, b ] = [ ps[ i ][ 1 ], ps[ j ][ 1 ] ]; assert.ok( !cross( a.s, a.a, b.s, b.a ), `${tag( sq, k, ps[ i ][ 0 ] )} x ${ps[ j ][ 0 ]}` ); } }
    } );
  }
} );

test( 'leaders: no leader line runs over another plate', () => {
  for ( const sq of ALL ) {
    sq.steps.forEach( ( st, k ) => {
      const ps = Object.entries( st.places );
      for ( const [ ia, a ] of ps ) { for ( const [ ib, b ] of ps ) { if ( ia !== ib ) { assert.ok( segBox( boxOf( b ), a.s, a.a ) >= 1, `${tag( sq, k, ia )}'s leader over ${ib}` ); } } }
    } );
  }
} );

test( 'plates stay inside the display and off everything drawn over the canvas (the kit\'s caption and buttons, the drawer button, PhET\'s panels)', () => {
  each( ( sq, st, k, id, p ) => {
    const b = boxOf( p ), v = st.f.view;
    assert.ok( b.x0 >= v.x0 && b.y0 >= v.y0 && b.x1 <= v.x1 && b.y1 <= v.y1, `${tag( sq, k, id )} leaves the display` );
    for ( const k2 of st.f.blocked ) { assert.ok( !hit( b, k2 ), `${tag( sq, k, id )} under a box [${k2.x0},${k2.y0},${k2.x1},${k2.y1}]` ); }
  } );
} );

test( 'leaders never run under anything drawn over the canvas', () => {
  each( ( sq, st, k, id, p ) => {
    for ( const b of st.f.blocked ) { assert.ok( segBox( b, p.s, p.a ) >= 0.5, `${tag( sq, k, id )}'s leader under [${b.x0},${b.y0},${b.x1},${b.y1}]` ); }
  } );
} );

test( `a newly chosen anchor keeps ${ANCHOR_BLOCK} px from the boxes over the canvas (an object sliding under the caption)`, () => {
  each( ( sq, st, k, id, p ) => {
    if ( p.why !== 'new' && p.why !== 'forced' ) { return; }
    for ( const b of st.f.blocked ) { const d = Math.hypot( Math.max( 0, b.x0 - p.a.x, p.a.x - b.x1 ), Math.max( 0, b.y0 - p.a.y, p.a.y - b.y1 ) ); assert.ok( d >= ANCHOR_BLOCK, `${tag( sq, k, id )}: ${d.toFixed( 1 )} px` ); }
  } );
} );

test( `turning the view: a plate stays in its slot unless forced, at most ${MOVE_BUDGET} moves per turn, never back to where it just was`, () => {
  for ( const sq of ALL.filter( s => s.kind === 'rotate' ) ) {
    const slots = {}, moves = {};
    sq.steps.forEach( ( st, k ) => {
      for ( const [ id, p ] of Object.entries( st.places ) ) {
        const key = `${p.x},${p.y}`, h = slots[ id ] || ( slots[ id ] = [] );
        // a move: in its slot in the frame before and elsewhere now (a plate that had to go and comes back is shown anew)
        if ( h.length && h[ h.length - 1 ].k === k - 1 && h[ h.length - 1 ].key !== key ) {
          assert.equal( p.why, 'forced', `${tag( sq, k, id )} moved without being forced` );
          moves[ id ] = ( moves[ id ] || 0 ) + 1;
          const back = h.slice( -3 ).some( e => e.key === key && k - e.k <= 3 );
          assert.ok( !back, `${tag( sq, k, id )} went back to ${key} within 3 frames` );
        }
        h.push( { key, k } );
      }
    } );
    for ( const [ id, n ] of Object.entries( moves ) ) { assert.ok( n <= MOVE_BUDGET, `${sq.name} ${id}: ${n} moves` ); }
  }
} );

test( 'entering 「돌려 보기」: every object with visible pixels at a candidate gets its plate at once', () => {
  for ( const sq of ALL.filter( s => s.kind === 'fresh' ) ) {
    sq.steps.forEach( ( st, k ) => {
      for ( const it of st.f.items ) {
        const visible = ( st.f.cands[ it.obj ] || [] ).some( p => p && classAt( st.f.mask, p.x, p.y ) === CODE[ it.obj ] && st.f.blocked.every( b => Math.hypot( Math.max( 0, b.x0 - p.x, p.x - b.x1 ), Math.max( 0, b.y0 - p.y, p.y - b.y1 ) ) >= ANCHOR_BLOCK ) && [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ] ].filter( ( [ dx, dy ] ) => classAt( st.f.mask, p.x + dx / st.f.mask.sx, p.y + dy / st.f.mask.sy ) === CODE[ it.obj ] ).length >= 2 );
        if ( visible ) { assert.ok( st.places[ it.id ], `${tag( sq, k, it.id )} has no plate` ); }
      }
    } );
  }
} );

// ---- synthetic changes of a recorded frame ---------------------------------------------------------------------------------------
const base = () => { const sq = ALL.find( s => s.kind === 'rotate' && s.size === '390x740' ); return { f: frameOf( sq.frames[ 0 ] ) }; };
const withMask = ( f, edit ) => { const m = { ...f.mask, cls: f.mask.cls.slice() }; edit( m ); return { ...f, mask: m }; };
const paint = ( m, x, y, c ) => { const i = Math.floor( x * m.sx ) - m.x0, j = Math.floor( y * m.sy ) - m.y0; if ( i >= 0 && j >= 0 && i < m.w && j < m.h ) { m.cls[ j * m.w + i ] = c; } };

test( `a plate whose object was hidden comes back only after ${REAPPEAR} id renders in a row with a visible anchor (no blinking at a limit)`, () => {
  const { f } = base();
  let { state } = layoutCallouts( f, null );
  assert.ok( state.slots.tube );
  const noTube = withMask( f, m => { for ( let k = 0; k < m.cls.length; k++ ) { if ( m.cls[ k ] === CODE.tube ) { m.cls[ k ] = CODE.other; } } } );
  ( { state } = layoutCallouts( noTube, state ) );
  assert.equal( state.slots.tube, undefined, 'hidden with its object' );
  for ( let n = 1; n < REAPPEAR; n++ ) { const r = layoutCallouts( f, state ); state = r.state; assert.equal( r.places.tube, undefined, `back after ${n}` ); }
  const r = layoutCallouts( f, state );
  assert.ok( r.places.tube, `back after ${REAPPEAR}` );
} );

test( 'between two id renders: a frame whose leaders would cross is refused, so that the scene lays it out again', () => {
  const { f } = base();
  const { state, places } = layoutCallouts( f, null );
  assert.equal( trackCallouts( f, state ).ok, true );
  // the tube's anchor moved past the middle of the detector's leader: the two leaders cross there
  const [ t, d ] = [ places.tube, places.detector ];
  assert.ok( t && d );
  const mid = { x: ( d.s.x + d.a.x ) / 2, y: ( d.s.y + d.a.y ) / 2 }, to = { x: mid.x + ( mid.x - t.s.x ) * 0.2, y: mid.y + ( mid.y - t.s.y ) * 0.2 };
  assert.ok( cross( t.s, to, d.s, d.a ), 'the made-up leaders cross' );
  const cands = { ...f.cands, tube: f.cands.tube.slice() };
  cands.tube[ t.ai ] = to;
  const tr = trackCallouts( { ...f, cands }, state );
  assert.equal( tr.ok, false, 'crossing leaders accepted' );
  assert.match( tr.why, /meets another plate or leader/ );
} );

test( `a kept leader that comes to run over another object for more than ${HIT_KEEP} px moves its anchor; the plate stays`, () => {
  const { f } = base();
  const { state, places } = layoutCallouts( f, null );
  const id = Object.keys( places ).sort( ( a, b ) => Math.hypot( places[ b ].a.x - places[ b ].s.x, places[ b ].a.y - places[ b ].s.y ) - Math.hypot( places[ a ].a.x - places[ a ].s.x, places[ a ].a.y - places[ a ].s.y ) )[ 0 ];
  const p = places[ id ], L = Math.hypot( p.a.x - p.s.x, p.a.y - p.s.y );
  // the arm laid across the middle of its leader
  const f2 = withMask( f, m => { for ( let t = 0.3; t <= 0.6; t += 0.5 / L ) { const x = p.s.x + ( p.a.x - p.s.x ) * t, y = p.s.y + ( p.a.y - p.s.y ) * t; for ( let d = -1; d <= 1; d++ ) { paint( m, x + d, y, CODE.arm ); paint( m, x, y + d, CODE.arm ); } } } );
  const r = layoutCallouts( f2, state );
  assert.ok( r.places[ id ], `${id} kept` );
  assert.deepEqual( [ r.places[ id ].x, r.places[ id ].y ], [ p.x, p.y ], 'the plate stays' );
  assert.notEqual( r.places[ id ].ai, p.ai, 'the anchor moved' );
} );

test( 'a candidate whose own pixel is hidden (something in front of it) is never an anchor, even with its object all around it', () => {
  const { f } = base();
  // a thin wave drawn in front of every tube candidate, exactly over its pixel
  const f2 = withMask( f, m => { for ( const p of f.cands.tube ) { if ( p ) { paint( m, p.x, p.y, CODE.wave ); } } } );
  const r = layoutCallouts( f2, null );
  if ( r.places.tube ) { assert.equal( classAt( f2.mask, r.places.tube.a.x, r.places.tube.a.y ), CODE.tube, 'the tube\'s leader ends on the wave' ); }
} );

test( 'a kept plate that an object comes to cover is moved (forced); the others stay', () => {
  const { f } = base();
  const { state, places } = layoutCallouts( f, null );
  const id = 'tube', b = boxOf( places[ id ] );
  // the goniometer stand turned under the middle of the tube's plate
  const f2 = withMask( f, m => { for ( let y = b.y0 + 4; y < b.y1 - 4; y += 0.5 ) { for ( let x = b.x0 + 4; x < b.x1 - 4; x += 0.5 ) { paint( m, x, y, CODE.stand ); } } } );
  const r = layoutCallouts( f2, state );
  assert.ok( r.places[ id ], 'placed again' );
  assert.notDeepEqual( [ r.places[ id ].x, r.places[ id ].y ], [ places[ id ].x, places[ id ].y ], 'still under the stand' );
  assert.equal( r.places[ id ].why, 'forced' );
  for ( const other of Object.keys( places ).filter( k => k !== id && r.places[ k ] ) ) { assert.deepEqual( [ r.places[ other ].x, r.places[ other ].y ], [ places[ other ].x, places[ other ].y ], `${other} moved` ); }
} );

test( `a plate is never chosen within ${PAD_MOVING} px of the photon waves, even when that is the nearest room`, () => {
  const { f } = base();
  const { places } = layoutCallouts( f, null );
  // a wave crest just under where each plate went: the same layout asked again must put the plates elsewhere
  const f2 = withMask( f, m => { for ( const p of Object.values( places ) ) { const b = boxOf( p ); for ( let x = b.x0; x < b.x1; x += 0.5 ) { paint( m, x, b.y1 + PAD_MOVING - 2, CODE.wave ); } } } );
  const r = layoutCallouts( f2, null );
  for ( const [ id, p ] of Object.entries( r.places ) ) {
    const near = pixelsIn( f2.mask, boxOf( p ), PAD_MOVING - 1 ).filter( q => q.c === CODE.wave );
    assert.equal( near.length, 0, `${id}: ${near.length} wave pixels within ${PAD_MOVING - 1} px` );
  }
} );
