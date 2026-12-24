// Presentation-only display units (drawer.json `displayUnits` + the adapter's optional displayUnits()): a quantity recorded in one
// unit is SHOWN in the unit the sim itself uses in its current state. QA round 17: wave-interference's water scene showed its
// wavelength as 「2.64×10⁷ nm (= 0.0264 m)」 although the sim measures water and sound in cm. Records, CSV, graphs and class units
// stay as they were, so the record definition (schemaVersion) does not change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import '../../drawer/core.js';
import { validateDrawerJson } from '../../drawer/inject.mjs';
import { ROOT, themedBuild, injectTo, launch, contextOptions, fileUrl, drawerReady } from './helpers.mjs';

const C = globalThis.BsshsDrawerCore;
const WL = { key: 'wavelength', name: '파장', unit: 'nm', classUnit: { unit: 'm', factor: 1e-9 }, displayUnits: [ { unit: 'cm', factor: 1e-7 } ], precision: 3 };

test( 'DU1 displayValue: a named display unit converts the shown number only; the class unit line is unchanged', () => {
  assert.deepEqual( C.displayValue( WL, 2.64e7, 'cm' ), { text: '2.64', unit: 'cm', classText: '0.0264', classUnit: 'm' } );
  // no unit named, or one the item does not list: the record unit
  assert.equal( C.displayValue( WL, 650, null ).unit, 'nm' );
  assert.equal( C.displayValue( WL, 650, 'mm' ).unit, 'nm' );
  assert.equal( C.displayValue( WL, 650 ).text, '650' );
  assert.deepEqual( C.displayValue( WL, null, 'cm' ), { text: C.displayValue( WL, null ).text, unit: '', classText: null, classUnit: null } );
} );

test( 'DU2 drawer.json displayUnits are validated (presentation field: a non-empty list of { unit, factor > 0 }, units other than the record unit)', () => {
  const dj = m => ( { simId: 'x', schemaVersion: 1, measurements: [ { key: 'wavelength', name: '파장', unit: 'nm', ...m } ],
    graphs: [ { id: 'a', title: '가', x: 'wavelength', y: 'wavelength', fit: null }, { id: 'b', title: '나', x: 'wavelength', y: 'wavelength', fit: null } ] } );
  assert.deepEqual( validateDrawerJson( dj( { displayUnits: [ { unit: 'cm', factor: 1e-7 } ] } ), 'x' ), [] );
  for ( const [ bad, re ] of [ [ [], /non-empty/ ], [ [ { unit: 'nm', factor: 1 } ], /other than/ ], [ [ { unit: 'cm', factor: 0 } ], /positive/ ],
    [ [ { unit: 'cm', factor: 1e-7 }, { unit: 'cm', factor: 1e-7 } ], /twice/ ], [ [ { unit: 'cm', factor: 1e-7, x: 1 } ], /unexpected field x/ ], [ 'cm', /non-empty array/ ] ] ) {
    const p = validateDrawerJson( dj( { displayUnits: bad } ), 'x' );
    assert.ok( p.some( s => re.test( s ) ), `${JSON.stringify( bad )}: ${JSON.stringify( p )}` );
  }
} );

test( 'DU3 wave-interference: every length item is recorded in nm and may be shown in cm; the record definition is unchanged (schemaVersion 1, keys and units)', () => {
  const dj = JSON.parse( readFileSync( path.join( ROOT, 'adapters/wave-interference/drawer.json' ), 'utf8' ) );
  assert.equal( dj.schemaVersion, 1 );
  assert.deepEqual( dj.measurements.map( m => [ m.key, m.unit, m.classUnit.unit, m.classUnit.factor ] ), [
    [ 'wavelength', 'nm', 'm', 1e-9 ], [ 'slitSeparation', 'nm', 'm', 1e-9 ], [ 'slitWidth', 'nm', 'm', 1e-9 ], [ 'screenDistance', 'nm', 'm', 1e-9 ], [ 'fringeSpacing', 'nm', 'm', 1e-9 ] ] );
  for ( const m of dj.measurements ) { assert.deepEqual( m.displayUnits, [ { unit: 'cm', factor: 1e-7 } ], m.key ); }
} );

const WI = themedBuild( 'wave-interference' );
test( 'DU4 wave-interference build: the water and sound scenes show their lengths in cm, the light scene in nm; the table and CSV stay in nm and m',
  { skip: WI ? false : 'themed wave-interference build missing', timeout: 240000 }, async () => {
    const file = injectTo( WI, 'wave-interference-units.html', { id: 'wave-interference' } );
    const browser = await launch();
    try {
      const context = await browser.newContext( contextOptions( 1280 ) );
      const page = await context.newPage();
      const errors = [];
      page.on( 'pageerror', e => errors.push( String( e ) ) );
      await page.goto( fileUrl( file ) );
      await drawerReady( page, 60000 );
      // the 슬릿 screen (two slits) through joist's own properties (this joist: screenIndexProperty + showHomeScreenProperty)
      const shown = await page.evaluate( async () => {
        const sim = phet.joist.sim, sleep = ms => new Promise( r => setTimeout( r, ms ) );
        const i = sim.screens.findIndex( s => s.model && s.model.lightScene && s.model.lightScene.barrierTypeProperty );
        sim.screenIndexProperty.value = i;
        if ( sim.showHomeScreenProperty ) { sim.showHomeScreenProperty.value = false; }
        const m = sim.screens[ i ].model, out = {};
        for ( const name of [ 'waterScene', 'soundScene', 'lightScene' ] ) {
          m.sceneProperty.value = m[ name ];
          window.bsshsDrawer.open( 'log' );
          await sleep( 900 );
          const card = document.getElementById( 'bsshs-drawer-host' ).shadowRoot.querySelector( '.mcard[data-key="wavelength"]' );
          out[ name ] = { num: card.querySelector( '.num' ).textContent, unit: card.querySelector( '.unit' ).textContent, alt: card.querySelector( '.mcard-alt' ).textContent, raw: window.bsshsDrawer.read().wavelength };
        }
        window.bsshsDrawer.record();
        return { out, csv: window.bsshsDrawer.exportCsv() };
      } );
      const { out, csv } = shown;
      assert.equal( out.waterScene.unit, 'cm', JSON.stringify( out ) );
      assert.equal( out.soundScene.unit, 'cm', JSON.stringify( out ) );
      assert.equal( out.lightScene.unit, 'nm', JSON.stringify( out ) );
      // the shown cm number is the recorded nm value × 1e-7, and the class line is still in m
      const num = s => Number( s.replace( /×10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/, ( _, e ) => `e${[ ...e ].map( c => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf( c ) === 0 ? '-' : String( '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf( c ) - 1 ) ).join( '' )}` ) );
      assert.ok( Math.abs( num( out.waterScene.num ) - out.waterScene.raw * 1e-7 ) <= 0.01 * out.waterScene.raw * 1e-7, JSON.stringify( out.waterScene ) );
      assert.match( out.waterScene.alt, / m$/ );
      assert.match( csv.split( '\r\n' )[ 0 ], /파장 \(nm\).*파장 \(m\)/ );
      assert.deepEqual( errors, [] );
      await context.close();
    }
    finally { await browser.close(); }
  } );
