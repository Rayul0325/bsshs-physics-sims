// Supplies that sit on the electromagnet: the DC battery with its bracket and the AC supply. Sizes and places are PhET's
// (DCPowerSupplyNode, ACPowerSupplyNode); every value that moves (voltage, polarity) is the model's.
// Copied from scenes/faradays-electromagnetic-lab/devices.mjs (same PhET code base), the pickup-coil and turbine devices left out.
import { Group, Mesh, Vector3, MeshBasicMaterial, MeshStandardMaterial, CylinderGeometry, TorusGeometry, PlaneGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, hex } from './env.mjs';

/** DC battery in its bracket (DCPowerSupplyNode): origin = centre of the battery, y up. `flip` turns the cell around when the polarity is reversed. */
export function createBattery( env ) {
  const { mat, col, T } = env;
  const g = new Group(); g.name = 'battery';
  const cell = new Group(); g.add( cell );
  const r = 22.5;
  const body = env.mesh( new CylinderGeometry( r, r, 100, 40 ), env.own( new MeshStandardMaterial( { color: col.rubber, roughness: 0.35, metalness: 0.5 } ) ), cell ); body.rotation.z = Math.PI / 2;
  env.mesh( new CylinderGeometry( r + 0.4, r + 0.4, 40, 40 ), mat.copper, cell, new Vector3( 30, 0, 0 ) ).rotation.z = Math.PI / 2;
  env.mesh( new CylinderGeometry( 6.7, 6.7, 7, 20 ), mat.chrome, cell, new Vector3( 53.5, 0, 0 ) ).rotation.z = Math.PI / 2;
  // bracket: a U-shaped strap, legs at x = +-57 up to y = +12.5, bottom bar at y = -32.5 with a 4 px gap in the middle, contacts at the leg tops
  const strap = ( w, h, d, x, y ) => env.mesh( new RoundedBoxGeometry( w, h, d, 2, 1.5 ), mat.chrome, g, new Vector3( x, y, 0 ) );
  const barY = -32.5 - 3 + 0;
  strap( 53, 6, 14, -30.5, barY ); strap( 53, 6, 14, 30.5, barY );
  for ( const sx of [ -1, 1 ] ) { strap( 6, 51, 14, sx * 57, barY + 25.5 ); env.mesh( new RoundedBoxGeometry( 8, 20, 12, 2, 3 ), mat.copper, g, new Vector3( sx * 52.5, 2, 0 ) ); }
  let lastV = null;
  const dial = canvasTexture( 128, 64, () => {} );
  const tm = env.own( new MeshBasicMaterial( { map: dial, transparent: true, depthWrite: false, toneMapped: false } ) );
  const plane = new Mesh( env.own( new PlaneGeometry( 48, 24 ) ), tm ); plane.renderOrder = 4; plane.userData.noPick = true; plane.position.set( 0, 0, r + 0.6 ); g.add( plane );
  return {
    group: g,
    update( voltage, normalizedCurrent ) {
      cell.rotation.y = normalizedCurrent < 0 ? Math.PI : 0;
      plane.position.x = normalizedCurrent < 0 ? -22 : 22;
      const s = `${Math.abs( voltage )} V`;
      if ( s !== lastV ) {
        lastV = s;
        const c = dial.image.getContext( '2d' ); c.clearRect( 0, 0, 128, 64 );
        c.fillStyle = hex( col.surface ); c.font = `700 36px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText( s, 64, 34 );
        dial.needsUpdate = true;
      }
    }
  };
}

/** AC supply (ACPowerSupplyNode): a 120 x 50 box with the sine icon. Origin = centre of the box, y up. */
export function createAcBox( env ) {
  const { mat, col } = env;
  const g = new Group(); g.name = 'acSupply';
  env.mesh( new RoundedBoxGeometry( 120, 50, 36, 4, 5 ), mat.plasticLight, g );
  const ring = env.mesh( new TorusGeometry( 17, 1.6, 10, 40 ), mat.chrome, g, new Vector3( 0, 0, 18.2 ) ); ring.castShadow = false;
  const icon = canvasTexture( 128, 128, ( c, w, h ) => {
    c.fillStyle = hex( col.rubber ); c.beginPath(); c.arc( w / 2, h / 2, w / 2 - 6, 0, Math.PI * 2 ); c.fill();
    c.strokeStyle = hex( col.energy ); c.lineWidth = 7; c.lineCap = 'round'; c.beginPath();
    for ( let i = 0; i <= 60; i++ ) { const x = 22 + ( w - 44 ) * i / 60, y = h / 2 - 22 * Math.sin( i / 60 * Math.PI * 2 ); if ( i === 0 ) { c.moveTo( x, y ); } else { c.lineTo( x, y ); } }
    c.stroke();
  } );
  const p = new Mesh( env.own( new PlaneGeometry( 34, 34 ) ), env.own( new MeshBasicMaterial( { map: icon, transparent: true, toneMapped: false } ) ) ); p.position.set( 0, 0, 18.4 ); p.userData.noPick = true; g.add( p );
  return { group: g };
}
