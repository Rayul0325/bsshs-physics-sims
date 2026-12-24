// A real metal coin (two embossed faces) and the glass test box of the Coins screen. Face textures are painted from token
// colours: the classical coin carries a sun (heads) and a moon (tails), the quantum coin an up and a down arrow, like the sim's
// icons. The coin never decides anything: which face shows, whether it spins and whether the lid is open come from the model.
import {
  Group, Mesh, CircleGeometry, CylinderGeometry, TorusGeometry, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, PlaneGeometry, Color, MathUtils
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, css, shadowed } from './common.mjs';

export const COIN_R = 36;                        // InitialCoinStateSelectorNode.INDICATOR_COIN_NODE_RADIUS
export const COIN_T = 6.5;                       // thickness (a real coin is about 1/14 of its diameter)
export const BOX = Object.freeze( { w: 165, h: 145, bar: 18, depth: 84 } ); // SingleCoinTestBox size and stroke width; depth is deeper than the coin is wide so it can spin

const SIZE = 512;
const BLACK = new Color( 0, 0, 0 ), WHITE = new Color( 1, 1, 1 );

function drawSun( g, c, r ) {
  g.save(); g.translate( c, c );
  g.beginPath(); g.arc( 0, 0, r * 0.3, 0, Math.PI * 2 ); g.fill();
  for ( let i = 0; i < 12; i++ ) {
    g.save(); g.rotate( i * Math.PI / 6 );
    g.beginPath(); g.moveTo( -r * 0.07, -r * 0.4 ); g.lineTo( 0, -r * 0.68 ); g.lineTo( r * 0.07, -r * 0.4 ); g.closePath(); g.fill();
    g.restore();
  }
  g.restore();
}
function drawMoon( g, c, r ) {
  g.save(); g.translate( c, c ); g.beginPath();
  g.arc( 0, 0, r * 0.55, Math.PI * 0.62, Math.PI * 1.38, true );   // outer edge of the crescent
  g.arc( -r * 0.28, 0, r * 0.5, Math.PI * 1.32, Math.PI * 0.68, false ); // inner edge
  g.closePath(); g.fill(); g.restore();
}
function drawArrow( g, c, r, up ) {
  g.save(); g.translate( c, c ); if ( !up ) { g.scale( 1, -1 ); }
  g.beginPath(); g.rect( -r * 0.07, -r * 0.1, r * 0.14, r * 0.62 ); g.fill();
  g.beginPath(); g.moveTo( -r * 0.3, -r * 0.1 ); g.lineTo( 0, -r * 0.55 ); g.lineTo( r * 0.3, -r * 0.1 ); g.closePath(); g.fill();
  g.restore();
}

/** Face artwork: `weights` = { sun, moon } or { up, down } opacities (the quantum cross-fade); returns { map, bump }. */
export function paintFace( T, palette, kind, weights ) {
  const R = SIZE / 2, ring = palette.ring || palette.ink;
  const draw = ( g, ink, base, bumpOnly ) => {
    g.clearRect( 0, 0, SIZE, SIZE );
    if ( !bumpOnly ) {
      g.fillStyle = css( base ); g.beginPath(); g.arc( R, R, R, 0, Math.PI * 2 ); g.fill();
      g.strokeStyle = css( ring ); g.globalAlpha = 0.5; g.lineWidth = R * 0.07; g.beginPath(); g.arc( R, R, R * 0.9, 0, Math.PI * 2 ); g.stroke(); g.globalAlpha = 1;
    }
    else { g.fillStyle = css( BLACK ); g.fillRect( 0, 0, SIZE, SIZE ); }
    g.fillStyle = css( ink ); g.strokeStyle = css( ink );
    if ( bumpOnly ) { g.strokeStyle = css( WHITE ); g.lineWidth = R * 0.07; g.beginPath(); g.arc( R, R, R * 0.9, 0, Math.PI * 2 ); g.stroke(); }
    const fillStyle = bumpOnly ? css( WHITE ) : css( ink );
    g.fillStyle = fillStyle;
    if ( kind === 'classical' ) {
      if ( weights.sun > 0 ) { g.globalAlpha = weights.sun; drawSun( g, R, R ); }
      if ( weights.moon > 0 ) { g.globalAlpha = weights.moon; drawMoon( g, R, R ); }
    }
    else {
      if ( weights.up > 0 ) { g.globalAlpha = weights.up; drawArrow( g, R, R, true ); }
      if ( weights.down > 0 ) { g.globalAlpha = weights.down; drawArrow( g, R, R, false ); }
    }
    g.globalAlpha = 1;
  };
  const map = canvasTexture( SIZE, SIZE, ( g ) => draw( g, palette.ink, palette.base, false ) );
  const bump = canvasTexture( SIZE, SIZE, ( g ) => draw( g, palette.ink, palette.base, true ) );
  return { map, bump };
}

/**
 * @param {{ T: any, col: any, mats: any, own: (o: any) => any }} ctx
 * @param {'classical'|'quantum'} kind
 */
export function buildCoin( ctx, kind ) {
  const { T, col, own } = ctx;
  const quantum = kind === 'quantum';
  const base = quantum ? col.metal : col.copper;
  const ink = base.clone().lerp( col.text, 0.62 );
  const ringUp = quantum ? col.electron : base, ringDown = quantum ? col.proton : base;
  const group = new Group(), spin = new Group(), body = new Group(); group.add( spin ); spin.add( body );
  const metal = ( map, bump ) => own( new MeshPhysicalMaterial( { color: new Color( 1, 1, 1 ), map, bumpMap: bump, bumpScale: 2.2, metalness: 0.85, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.35, envMapIntensity: 1.1 } ) );
  const blank = paintFace( T, { ink, base, ring: base }, kind, quantum ? { up: 0, down: 0 } : { sun: 0, moon: 0 } );
  own( blank.map ); own( blank.bump );
  const front = new Mesh( own( new CircleGeometry( COIN_R, 64 ) ), metal( blank.map, blank.bump ) );
  const back = new Mesh( own( new CircleGeometry( COIN_R, 64 ) ), metal( blank.map, blank.bump ) );
  front.position.z = COIN_T / 2; back.position.z = -COIN_T / 2; back.rotation.y = Math.PI;
  const rimMat = own( new MeshStandardMaterial( { color: base, metalness: 0.9, roughness: 0.32 } ) );
  const rim = new Mesh( own( new CylinderGeometry( COIN_R, COIN_R, COIN_T, 72, 1, true ) ), rimMat ); rim.rotation.x = Math.PI / 2;
  const bead = own( new TorusGeometry( COIN_R - 0.9, 1.5, 10, 72 ) );
  const b1 = new Mesh( bead, rimMat ), b2 = new Mesh( bead, rimMat ); b1.position.z = COIN_T / 2; b2.position.z = -COIN_T / 2;
  for ( const m of [ front, back, rim, b1, b2 ] ) { shadowed( m, true, true ); body.add( m ); }
  const cache = new Map();
  const faceFor = w => { const key = quantum ? `${w.up.toFixed( 2 )}|${w.down.toFixed( 2 )}` : `${w.sun}|${w.moon}`; if ( !cache.has( key ) ) { const f = paintFace( T, { ink, base, ring: ( quantum ? ( w.up >= w.down ? ringUp : ringDown ) : base ) }, kind, w ); own( f.map ); own( f.bump ); cache.set( key, f ); if ( cache.size > 40 ) { const k0 = cache.keys().next().value; const o = cache.get( k0 ); o.map.dispose(); o.bump.dispose(); cache.delete( k0 ); } } return cache.get( key ); };
  const setFaces = ( wFront, wBack ) => {
    for ( const [ mesh, w ] of [ [ front, wFront ], [ back, wBack ] ] ) { const f = w ? faceFor( w ) : blank; mesh.material.map = f.map; mesh.material.bumpMap = f.bump; mesh.material.needsUpdate = true; }
  };
  return {
    group, spin, body, setFaces,
    /** Which face is on the front (z+) at spin angle 0: A (heads / up); on the back: B (tails / down). */
    face: { A: quantum ? { up: 1, down: 0 } : { sun: 1, moon: 0 }, B: quantum ? { up: 0, down: 1 } : { sun: 0, moon: 1 } },
    quantum
  };
}

/** The test box: four gray bars, a white back panel and a frosted lid that opens when the sim reveals the coin. */
export function buildTestBox( ctx ) {
  const { col, mats, own } = ctx;
  const g = new Group();
  const { w, h, bar } = BOX, D = BOX.depth;
  const add = ( geo, m, x, y, z, cast = true ) => { const mesh = shadowed( new Mesh( own( geo ), m ), cast, true ); mesh.position.set( x, y, z ); g.add( mesh ); return mesh; };
  const grayMat = own( new MeshPhysicalMaterial( { color: col.conductor, metalness: 0.7, roughness: 0.45, clearcoat: 0.3, envMapIntensity: 0.9 } ) );
  add( new RoundedBoxGeometry( w + bar, bar, D, 3, 2.5 ), grayMat, 0, h / 2, 0 );
  add( new RoundedBoxGeometry( w + bar, bar, D, 3, 2.5 ), grayMat, 0, -h / 2, 0 );
  add( new RoundedBoxGeometry( bar, h + bar, D, 3, 2.5 ), grayMat, -w / 2, 0, 0 );
  add( new RoundedBoxGeometry( bar, h + bar, D, 3, 2.5 ), grayMat, w / 2, 0, 0 );
  const panelMat = own( new MeshPhysicalMaterial( { color: col.surface, roughness: 0.8, metalness: 0 } ) );
  add( new PlaneGeometry( w, h ), panelMat, 0, 0, -D / 2 + 3, false );
  const lidMat = own( new MeshPhysicalMaterial( { color: col.surface.clone().lerp( col.glass, 0.18 ), roughness: 0.75, metalness: 0, transparent: true, opacity: 0.86, depthWrite: false, envMapIntensity: 0.4 } ) );
  const lid = add( new BoxGeometry( w, h, 1.6 ), lidMat, 0, 0, D / 2 - 1.5, false ); lid.renderOrder = 6; lid.userData.noPick = true;
  return { group: g, lidMat, depth: D };
}
