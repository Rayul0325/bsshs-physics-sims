// build-a-nucleus: what the 3D view computes itself. Every place it draws (nucleons in the nucleus, in the shells of the
// 「차트 소개」 screen and in flight, emitted electrons and positrons, the alpha particle's four nucleons), every particle type
// and size, the electron cloud's size and the creators' state are read from the PhET model or from PhET's own nodes each frame.
// Two things are drawing rules, not physics, and the screen says so (「개념도」 rows in truth.json):
//   packNucleus - how deep each nucleon sits (PhET packs the nucleus on a flat spiral; the view only adds a depth that keeps the
//                 spheres apart and PhET's front-to-back order; turning the view re-stacks them as a ball, pack.mjs ballSites),
//   levelFill   - how full an energy-level rail of the shell model is (PhET's own fill rule, capacities 2, 6, 6).
import { stackForward } from './pack.mjs';

/**
 * Depth of the nucleons of one nucleus in the fixed view (shred ParticleAtom.reconfigureNucleus places them on screen and gives
 * each a z-layer, 0 = drawn in front). Back-to-front order: layer descending, then farther from the centre first; each nucleon is
 * put just in front of every earlier one its disc overlaps, so no two spheres touch and PhET's front layer is the nearer one
 * wherever two discs overlap (the 3D picture shows the same nucleons on top as the 2D one). The packed nucleus is centred on
 * z = 0. PhET's spiral grows only like the logarithm of the nucleon count, so a large nucleus packed this way is much deeper than
 * wide; turning the view shows the same nucleons re-stacked as a round ball instead (pack.mjs ballSites). Both are drawing rules,
 * not nuclear structure, so the screen shows 「개념도」.
 * @param {{ x: number, y: number, r: number, layer: number }[]} nucleons - layout px (any axis direction), PhET zLayer
 * @param {{ x: number, y: number }} centre
 * @returns {number[]} z per nucleon, same order as given
 */
export function packNucleus( nucleons, centre ) {
  if ( !nucleons.length ) { return []; }
  const d = n => Math.hypot( n.x - centre.x, n.y - centre.y );
  const order = nucleons.map( ( n, i ) => i ).sort( ( i, j ) => ( nucleons[ j ].layer - nucleons[ i ].layer ) || ( d( nucleons[ j ] ) - d( nucleons[ i ] ) ) || ( i - j ) );
  const zs = stackForward( order.map( i => ( { ...nucleons[ i ], base: 0 } ) ) );
  let lo = Infinity, hi = -Infinity;
  for ( const z of zs ) { lo = Math.min( lo, z ); hi = Math.max( hi, z ); }
  const mid = ( lo + hi ) / 2, out = new Array( nucleons.length );
  order.forEach( ( i, k ) => { out[ i ] = zs[ k ] - mid; } );
  return out;
}

/** build-a-nucleus EnergyLevelType (pinned 36c23ad): capacities of the three energy levels of the 「차트 소개」 shell model. */
export const LEVEL_CAPACITY = [ 2, 6, 6 ];

/**
 * How full energy level `level` (0 = lowest) is when the nucleus has `count` nucleons of one kind: nucleons fill the levels
 * from the bottom (ShellModelNucleus.getParticleDestination), so level k holds min( capacity_k, count - nucleons below ).
 * `fraction` drives the rail's tint (NucleonShellView interpolates from the empty colour to the nucleon colour) and `full`
 * its bold line (line width 4 instead of 1).
 * @param {number} count - protons (or neutrons) in the nucleus, 0..12
 * @param {number} level - 0, 1 or 2
 * @returns {{ held: number, fraction: number, full: boolean }}
 */
export function levelFill( count, level ) {
  let below = 0;
  for ( let k = 0; k < level; k++ ) { below += LEVEL_CAPACITY[ k ]; }
  const cap = LEVEL_CAPACITY[ level ];
  const held = Math.max( 0, Math.min( cap, ( count | 0 ) - below ) );
  return { held, fraction: held / cap, full: held === cap };
}
