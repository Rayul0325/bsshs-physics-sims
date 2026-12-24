// Devices that sit on the coils: the light bulb and the voltmeter of the pickup coil, the DC battery with its bracket and the AC supply of the
// electromagnet, and the turbine wheel with its RPM dial. Sizes and places are PhET's (FELLightBulbNode, VoltmeterNode, DCPowerSupplyNode,
// ACPowerSupplyNode, WaterWheelNode, RPMDisplay); every value that moves (brightness, needle angle, voltage, angle, rpm) is the model's.
import {
  Group, Mesh, Vector2, Vector3, MeshBasicMaterial, MeshStandardMaterial, PointLight, Sprite, SpriteMaterial, LatheGeometry, TubeGeometry,
  CatmullRomCurve3, CylinderGeometry, SphereGeometry, ConeGeometry, TorusGeometry, PlaneGeometry
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, hex, withAlpha, Z } from './env.mjs';
import { lampGlow } from './derive.mjs';

/** Y (layout, down) of the top of a pickup coil's picture: the wire ends rise 40 px above the loops and the wire is 16 px wide. */
export const coilTop = ( posY, R ) => posY - R - 48;

const decal = ( env, w, h, draw, size ) => {
  const m = new Mesh( env.own( new PlaneGeometry( size.w, size.h ) ), env.own( new MeshBasicMaterial( { map: canvasTexture( w, h, draw ), transparent: true, depthWrite: false, toneMapped: false } ) ) );
  m.renderOrder = 4; m.userData.noPick = true; return m;
};

/** Light bulb on its holder: origin = centre of the bottom of the base, y up. Brightness (0..1) is LightBulb.brightnessProperty. */
export function createBulb( env ) {
  const { mat, col } = env;
  const g = new Group(); g.name = 'bulb';
  env.mesh( new RoundedBoxGeometry( 150, 20, 44, 4, 5 ), mat.plasticLight, g, new Vector3( 0, 10, 0 ) );
  env.mesh( new RoundedBoxGeometry( 150, 3, 46, 2, 1 ), mat.chrome, g, new Vector3( 0, 21, 0 ) );
  env.mesh( new LatheGeometry( [ [ 0, 0 ], [ 19, 0 ], [ 19, 18 ], [ 16, 20 ], [ 0, 20 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) ), 40 ), mat.chrome, g, new Vector3( 0, 22, 0 ) );
  const profile = [ [ 12, 0 ], [ 13, 6 ], [ 17, 16 ], [ 26, 32 ], [ 32.5, 52 ], [ 34, 66 ], [ 31, 82 ], [ 22, 94 ], [ 10, 100 ], [ 0, 102 ] ].map( ( [ r, y ] ) => new Vector2( r, y ) );
  const globe = env.mesh( new LatheGeometry( profile, 56 ), mat.glass, g, new Vector3( 0, 8, 0 ) ); globe.castShadow = false; globe.renderOrder = 2; globe.userData.noPick = true;
  const pts = []; // filament: a helix between two posts
  for ( let i = 0; i <= 160; i++ ) { const t = i / 160, a = t * 10 * Math.PI * 2; pts.push( new Vector3( -16 + 32 * t, 62 + 3 * Math.cos( a ), 3 * Math.sin( a ) ) ); }
  env.mesh( new TubeGeometry( new CatmullRomCurve3( pts ), 320, 0.9, 6 ), mat.tungsten, g ).castShadow = false;
  for ( const sx of [ -16, 16 ] ) { env.mesh( new TubeGeometry( new CatmullRomCurve3( [ new Vector3( sx * 0.2, 26, 0 ), new Vector3( sx * 0.7, 44, 0 ), new Vector3( sx, 62, 0 ) ] ), 20, 0.9, 6 ), mat.chrome, g ).castShadow = false; }
  const haloTex = canvasTexture( 256, 256, ( c, w, h ) => {
    const gr = c.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
    gr.addColorStop( 0, withAlpha( col.light.clone().lerp( col.surface, 0.8 ), 0.9 ) ); gr.addColorStop( 0.2, withAlpha( col.light, 0.45 ) ); gr.addColorStop( 1, withAlpha( col.light, 0 ) );
    c.fillStyle = gr; c.fillRect( 0, 0, w, h );
  } );
  const halo = new Sprite( env.own( new SpriteMaterial( { map: haloTex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false } ) ) );
  halo.position.set( 0, 62, 10 ); halo.renderOrder = 20; halo.userData.noPick = true; g.add( halo );
  const light = new PointLight( col.light, 0, 700, 1.4 ); light.position.set( 0, 62, 36 ); g.add( light );
  let size = 0;
  return {
    group: g,
    get glow() { return size; },
    update( brightness ) {
      const gl = lampGlow( brightness );
      mat.tungsten.emissiveIntensity = 0.1 + gl.emissive; mat.tungsten.color.copy( col.rubber ).lerp( col.light, Math.min( 1, brightness ) * 0.6 );
      light.intensity = gl.light;
      halo.visible = brightness > 0.002; halo.scale.setScalar( 24 + gl.halo * 2 ); halo.material.opacity = Math.min( 1, 0.25 + brightness );
      size = gl.halo;
    }
  };
}

/** Voltmeter (VoltmeterNode): body 172 x 112, display 152 x 77 with a half-circle gauge, needle 80 % of the display height, two probes and a resistor. Origin = centre of the bottom of the body. */
export function createVoltmeter( env ) {
  const { mat, col, T } = env;
  const g = new Group(); g.name = 'voltmeter';
  env.mesh( new RoundedBoxGeometry( 172, 112, 40, 5, 10 ), mat.dark, g, new Vector3( 0, 56, 0 ) );
  const DW = 152, DH = 77, k = 4;
  const R = 0.8 * DH, pivotY = DH - ( DH - R ) / 2; // needle length and pivot, display coordinates (y down)
  const tex = canvasTexture( DW * k, ( DH + 15 ) * k, ( c, w, h ) => {
    c.fillStyle = hex( col.rubber ); c.fillRect( 0, 0, w, h );
    c.fillStyle = hex( col.surface ); c.fillRect( 0, 0, w, DH * k );
    c.strokeStyle = hex( col.text ); c.lineCap = 'round';
    const px = w / 2, py = pivotY * k, rad = R * k;
    for ( let i = 0; i <= 40; i++ ) { // 40 ticks per half circle, a long one every fourth
      const a = ( i - 20 ) * Math.PI / 40, major = i % 4 === 0, len = ( major ? 8 : 4 ) * k;
      c.lineWidth = ( major ? 1.6 : 1 ) * k / 2; c.beginPath(); c.moveTo( px + Math.sin( a ) * ( rad - len ), py - Math.cos( a ) * ( rad - len ) ); c.lineTo( px + Math.sin( a ) * rad, py - Math.cos( a ) * rad ); c.stroke();
    }
    c.lineWidth = k / 2; c.beginPath(); c.arc( px, py, rad, Math.PI, 0 ); c.closePath(); c.moveTo( px, py ); c.lineTo( px, py - rad ); c.stroke();
    c.font = `700 ${20 * k}px ${T.fontStack}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = hex( col.positive ); c.fillText( '+', px + rad / 2 * Math.SQRT1_2 * 1.0, py - rad / 2 * Math.SQRT1_2 );
    c.fillStyle = hex( col.negative ); c.fillText( '−', px - rad / 2 * Math.SQRT1_2, py - rad / 2 * Math.SQRT1_2 );
    c.fillStyle = hex( col.surface ); c.font = `${12 * k}px ${T.fontStack}`; c.fillText( '전압', px, ( DH + 7.5 ) * k );
  } );
  const face = new Mesh( env.own( new PlaneGeometry( DW, DH + 15 ) ), env.own( new MeshBasicMaterial( { map: tex, toneMapped: false } ) ) );
  face.position.set( 0, 112 - 10 - ( DH + 15 ) / 2, 20.2 ); face.userData.noPick = true; g.add( face ); // the display (10 px margins) and the label strip below it
  const pane = env.mesh( new PlaneGeometry( DW, DH ), mat.glass, g, new Vector3( 0, 112 - 10 - DH / 2, 24 ) ); pane.castShadow = false; pane.renderOrder = 3; pane.userData.noPick = true;
  const pivot = new Group(); pivot.position.set( 0, 112 - 10 - pivotY, 22 ); g.add( pivot );
  const needle = new Group(); pivot.add( needle );
  env.mesh( new ConeGeometry( 3.2, R, 10 ), env.own( new MeshStandardMaterial( { color: col.accent, roughness: 0.35, metalness: 0.3 } ) ), needle, new Vector3( 0, R / 2, 0 ) ).castShadow = false;
  env.mesh( new SphereGeometry( 4.5, 16, 12 ), mat.chrome, pivot ).castShadow = false;
  const probeGeo = () => new ConeGeometry( 4.5, 25, 4 );
  for ( const [ sx, m ] of [ [ -27, mat.jacketRed ], [ 27, mat.jacketBlue ] ] ) { const p = env.mesh( probeGeo(), m, g, new Vector3( sx, -11.5, 0 ) ); p.rotation.x = Math.PI; }
  const res = env.mesh( new CylinderGeometry( 6.5, 6.5, 50, 20 ), env.own( new MeshStandardMaterial( { color: col.insulator, roughness: 0.5 } ) ), g, new Vector3( 0, -26, 0 ) ); res.rotation.z = Math.PI / 2;
  for ( const [ x, m ] of [ [ -12, mat.jacketRed ], [ -3, mat.dark ], [ 6, mat.jacketBlue ], [ 17, mat.chrome ] ] ) { env.mesh( new CylinderGeometry( 6.8, 6.8, 4, 20 ), m, g, new Vector3( x, -26, 0 ) ).rotation.z = Math.PI / 2; }
  env.mesh( new CylinderGeometry( 3, 3, 120, 12 ), mat.chrome, g, new Vector3( 0, -26, 0 ) ).rotation.z = Math.PI / 2;
  return { group: g, update( angle ) { needle.rotation.z = -angle; } };
}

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

/**
 * Water wheel with its RPM dial (WaterWheelNode image 282 x 282, RPMDisplay). Origin = centre of the wheel, y up; the angle is the model's.
 * The image is one broad wooden ring (radius 71..88 px, measured on the 2D picture) crossed by 8 spokes that reach 141 px. In depth the
 * wheel fills its lane (z -8..8, the box scene.mjs gives the magnet and compass to avoid): a solid rim with an iron tyre, plank spokes and a
 * hub with a steel axle pin, so it reads as a solid wheel when turned around, not as a flat outline. The outline seen from the front stays
 * the picture's (ring 71..88, spokes 7.5 wide to 141).
 */
export function createWheel( env ) {
  const { mat } = env;
  const g = new Group(); g.name = 'wheel';
  const HD = 8; // half depth of the lane
  // a closed rounded-rectangle section (r, z) turned around the wheel axis (lathe y = wheel z, then the lathe axis is laid along z)
  const ring = ( r0, r1, hd, c, segs ) => {
    const pts = [], arc = ( cx, cz, a0 ) => { for ( let i = 0; i <= 4; i++ ) { const a = a0 + i * Math.PI / 8; pts.push( new Vector2( cx + c * Math.cos( a ), cz + c * Math.sin( a ) ) ); } };
    arc( r1 - c, -hd + c, -Math.PI / 2 ); arc( r1 - c, hd - c, 0 ); arc( r0 + c, hd - c, Math.PI / 2 ); arc( r0 + c, -hd + c, Math.PI );
    pts.push( pts[ 0 ].clone() );
    const m = env.mesh( new LatheGeometry( pts, segs ), mat.wood, g ); m.rotation.x = Math.PI / 2; return m;
  };
  ring( 71, 88, HD - 1, 2.5, 96 ); // the rim
  const tyre = ring( 87.2, 89.4, HD - 2.2, 0.9, 96 ); tyre.material = mat.dark; // iron tyre on the rim's outer face
  for ( let i = 0; i < 4; i++ ) { const s = env.mesh( new RoundedBoxGeometry( 282, 7.5, 11, 2, 2.2 ), mat.wood, g ); s.rotation.z = i * Math.PI / 4; } // 8 spokes
  const hub = ring( 0.01, 22, HD - 0.5, 3, 48 ); hub.name = 'hub';
  env.mesh( new CylinderGeometry( 6, 6, 2 * HD, 24 ), mat.chrome, g ).rotation.x = Math.PI / 2; // axle pin through the hub
  return { group: g, update( angle ) { g.rotation.z = -angle; } };
}

export function createRpmDial( env ) {
  const { mat, col, T } = env;
  const g = new Group(); g.name = 'rpmDial';
  env.mesh( new TorusGeometry( 31, 3.5, 12, 48 ), mat.chrome, g, new Vector3( 0, 0, 2 ) );
  env.mesh( new CylinderGeometry( 31, 31, 4, 48 ), mat.dark, g, new Vector3( 0, 0, 0 ) ).rotation.x = Math.PI / 2;
  const tex = canvasTexture( 128, 128, () => {} );
  const m = new Mesh( env.own( new PlaneGeometry( 56, 56 ) ), env.own( new MeshBasicMaterial( { map: tex, transparent: true, depthWrite: false, toneMapped: false } ) ) );
  m.position.z = 2.6; m.renderOrder = 4; m.userData.noPick = true; g.add( m );
  let last = null;
  return {
    group: g,
    update( rpm ) {
      const s = rpm.toFixed( 1 );
      if ( s === last ) { return; }
      last = s;
      const c = tex.image.getContext( '2d' ); c.clearRect( 0, 0, 128, 128 );
      c.fillStyle = hex( col.surface ); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `700 44px ${T.fontStack}`; c.fillText( s, 64, 54 ); c.font = `22px ${T.fontStack}`; c.fillText( 'RPM', 64, 90 );
      tex.needsUpdate = true;
    }
  };
}
