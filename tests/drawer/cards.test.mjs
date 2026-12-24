// What the measure tab shows on real builds: 「지금 측정」 cards only for what can be read on this screen, the rest in the
// collapsed 「자세히」 with honest labels, units in the units students know, no raw debug names on the cards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT, themedBuild, injectTo, fileUrl, contextOptions, launch, drawerReady } from './helpers.mjs';

let browser;
before( async () => { browser = await launch(); } );
after( async () => { await browser?.close(); } );

const BL = themedBuild( 'bending-light' );
const FL = themedBuild( 'faradays-law' );
const PE = themedBuild( 'bsshs-photoelectric' );

/** In-page: what the measure tab shows right now. */
function cards() {
  const root = document.getElementById( 'bsshs-drawer-host' ).shadowRoot;
  const more = root.querySelector( 'details.more' );
  return {
    cards: [ ...root.querySelectorAll( '.live .mcard' ) ].map( c => ( { key: c.dataset.key, empty: c.hasAttribute( 'data-empty' ), wide: c.hasAttribute( 'data-wide' ), text: c.innerText } ) ),
    note: root.querySelector( '.empty-note' ).hidden ? '' : root.querySelector( '.empty-note' ).textContent,
    moreHidden: more.hidden, moreText: more.hidden ? '' : more.textContent, moreOpen: more.open,
    pill: root.querySelector( '.screen-pill' ).textContent
  };
}

async function open( file, width = 1280 ) {
  const context = await browser.newContext( contextOptions( width ) );
  const page = await context.newPage();
  await page.goto( fileUrl( file ) );
  await drawerReady( page, 60000 );
  await page.waitForTimeout( 800 );
  await page.evaluate( () => bsshsDrawer.open( 'log' ) );
  return { context, page };
}
/** Waits until the cards on screen are exactly these keys (no fixed sleep: a loaded machine is slow). */
const waitCards = ( page, csv ) => page.waitForFunction( expect => [ ...document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelectorAll( '.live .mcard' ) ]
  .map( x => x.dataset.key ).join( ',' ) === expect, csv, { timeout: 20000 } );

/** In-page: selects the i-th non-home screen with joist's own property (newer joist). */
function pickScreen( i ) {
  const s = phet.joist.sim;
  s.selectedScreenProperty.value = s.screens.filter( x => x !== s.homeScreen )[ i ];
}

test( 'bending-light: no cards on the home screen, only the readable ones on a screen, all dimmed when none can be read, hints and classes', { skip: BL ? false : 'themed build missing', timeout: 120000 }, async () => {
  const { context, page } = await open( injectTo( BL, 'cards-bending-light.html', { id: 'bending-light', repoRoot: ROOT } ) );
  try {
    // home screen
    await waitCards( page, '' );
    let s = await page.evaluate( cards );
    assert.deepEqual( s.cards, [] );
    assert.match( s.note, /홈 화면/ );
    // intro screen, laser off: only the two indices can be read; the angle cards are not there at all
    await page.evaluate( pickScreen, 0 );
    await waitCards( page, 'refractiveIndex1,refractiveIndex2' );
    s = await page.evaluate( cards );
    assert.ok( s.cards.every( c => !c.empty ), JSON.stringify( s.cards ) );
    assert.equal( s.note, '' );
    // with a beam: the four cards in their order, in the units of the sim, hints on screen (side panel is tall enough)
    await page.evaluate( () => bsshsDrawer.apply( { screen: 'intro', top: 'air', bottom: 'water', incidentAngle: 45 } ) );
    await waitCards( page, 'incidentAngle,refractionAngle,refractiveIndex1,refractiveIndex2' );
    s = await page.evaluate( cards );
    assert.deepEqual( s.cards.map( c => c.key ), [ 'incidentAngle', 'refractionAngle', 'refractiveIndex1', 'refractiveIndex2' ] );
    assert.match( s.cards[ 0 ].text, /입사각/ );
    assert.match( s.cards[ 0 ].text, /45\s*°/ );
    assert.match( s.cards[ 0 ].text, /법선/, 'the hint line' );
    assert.match( s.cards[ 1 ].text, /32\s*°/ );
    assert.equal( s.moreHidden, false, 'the other readable values wait in 자세히' );
    assert.equal( s.moreOpen, false, '자세히 starts collapsed' );
    assert.match( s.moreText, /반사각/ );
    assert.match( s.moreText, /굴절 쪽 매질 속 빛의 속력/ );
    assert.match( s.moreText, /×\s*10|m\/s/ );
    assert.doesNotMatch( s.cards.map( c => c.text ).join( ' ' ), /sin θ|반사각/, 'no calculation helpers on the cards' );
    assert.match( s.pill, /안내/ );
    // the prism screen reads only the laser wavelength, which is not a card: every card shows, dimmed, none pretends a value
    await page.evaluate( pickScreen, 1 );
    await page.waitForFunction( () => [ ...document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelectorAll( '.live .mcard' ) ].every( x => x.hasAttribute( 'data-empty' ) ), null, { timeout: 20000 } );
    s = await page.evaluate( cards );
    assert.equal( s.cards.length, 4 );
    assert.ok( s.cards.every( c => c.empty && /–/.test( c.text ) ), JSON.stringify( s.cards ) );
    assert.match( s.note, /읽을 수 있는 값이 아직 없습니다/ );
  }
  finally { await context.close(); }
} );

test( 'faradays-law: model values and screen pixels never sit unlabelled on a card; 자세히 names them honestly', { skip: FL ? false : 'themed build missing', timeout: 120000 }, async () => {
  const { context, page } = await open( injectTo( FL, 'cards-faradays-law.html', { id: 'faradays-law', repoRoot: ROOT } ) );
  try {
    await page.waitForFunction( () => [ ...document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelectorAll( '.live .mcard' ) ].length >= 3, null, { timeout: 15000 } );
    const s = await page.evaluate( cards );
    const text = s.cards.map( c => c.text ).join( '\n' );
    assert.doesNotMatch( text, /px\/s|화면 좌표|\(모델 값\)/, 'raw units and debug names stay off the cards' );
    assert.match( text, /모델 값/, 'a model value on a card is labelled by its chip' );
    assert.ok( s.cards.every( c => !/^-?\d+\.\d{5,}/.test( c.text.split( '\n' ).find( l => /\d/.test( l ) ) || '' ) ), 'numbers are rounded for people' );
    // open 자세히: the screen-pixel speeds are there, with the explanation of what they are
    await page.evaluate( () => { const d = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( 'details.more' ); d.open = true; } );
    const more = await page.evaluate( () => document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( 'details.more' ).innerText );
    assert.match( more, /자석의 속력/ );
    assert.match( more, /화면 좌표/ );
    assert.match( more, /픽셀 기준 값이라 실제 길이 단위가 아닙니다/ );
    assert.match( more, /모델 값/ );
    assert.match( more, /단위가 없습니다/ );
  }
  finally { await context.close(); }
} );

test( 'bsshs-photoelectric: the big number is in the sim unit with the class unit under it, at 390 the cards fit without clipping', { skip: PE ? false : 'themed build missing', timeout: 120000 }, async () => {
  const { context, page } = await open( injectTo( PE, 'cards-photoelectric.html', { id: 'bsshs-photoelectric', repoRoot: ROOT } ), 390 );
  try {
    await page.waitForFunction( () => document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelectorAll( '.live .mcard' ).length >= 3, null, { timeout: 15000 } );
    const s = await page.evaluate( cards );
    const wl = s.cards.find( c => c.key === 'wavelength' );
    assert.match( wl.text, /빛의 파장/ );
    assert.match( wl.text, /400\s*nm/ );
    assert.match( wl.text, /=\s*4×10⁻⁷\s*m/, 'the class unit' );
    const en = s.cards.find( c => c.key === 'photonEnergy' );
    assert.match( en.text, /3\.1\s*eV/ );
    assert.match( en.text, /J/ );
    // no card sticks out of the panel (a long number takes a whole row instead)
    const overflow = await page.evaluate( () => {
      const root = document.getElementById( 'bsshs-drawer-host' ).shadowRoot;
      const body = root.querySelector( '.body' ).getBoundingClientRect();
      return [ ...root.querySelectorAll( '.live .mcard' ) ].filter( c => { const r = c.getBoundingClientRect(); return r.right > body.right + 1 || r.left < body.left - 1; } ).map( c => c.dataset.key );
    } );
    assert.deepEqual( overflow, [] );
  }
  finally { await context.close(); }
} );
