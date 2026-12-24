// Physics helpers of the rutherford-scattering 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중".
//
// What is quantitative and what is a diagram:
//  - alpha particle positions and traces are NOT computed here: the scene draws the model's own particle list
//    (RutherfordAtom.moveParticle, a Coulomb hyperbola of the pinned source);
//  - nuclearRadius: R = r0 A^(1/3), the empirical radius of a nucleus of A nucleons (independent test against measured
//    charge radii). The 「원자핵 규모」 screen draws the nucleus with this radius on the screen's own scale bar;
//  - nucleonLattice: WHERE the nucleons sit inside that radius is a diagram (nucleons have no fixed places);
//  - energyLevelRadii: the dashed electron energy-level circles of the 「원자 규모」 picture, PhET's own drawing constants;
//  - puddingElectrons: the Thomson (plum pudding) picture of screen 2, a diagram.

/** Nuclear radius constant r0 (fm): R = r0 A^(1/3) (uniform-density sphere; textbook value 1.2 fm). */
export const R0_FM = 1.2;

/** Proton rms charge radius (fm), CODATA 2022 (0.84075(64) fm): the drawn radius of one nucleon. */
export const NUCLEON_RADIUS_FM = 0.84075;

/**
 * Nearest-neighbour distance (fm) of a face-centred cubic lattice whose density equals the uniform nuclear density
 * 3 / (4 pi r0^3): FCC holds sqrt(2) / d^3 points per volume, so d = r0 (4 sqrt(2) pi / 3)^(1/3) = 2.17 fm.
 * Then the A lattice points nearest the centre fill a ball of radius r0 A^(1/3).
 */
export const FCC_SPACING_FM = R0_FM * Math.cbrt( 4 * Math.SQRT2 * Math.PI / 3 );

/** Width of the 「원자핵 규모」 observation window in metres, read from the pinned source (RutherfordAtomScreenView: '1.5 x 10^-13'). */
export const NUCLEAR_WINDOW_M = 1.5e-13;

/**
 * Radius of a nucleus with A nucleons, R = r0 A^(1/3) (fm).
 * @param {number} A - mass number (protons + neutrons)
 * @param {number} [r0] - fm
 * @returns {number} fm
 */
export function nuclearRadius( A, r0 = R0_FM ) {
  return r0 * Math.cbrt( Math.max( 0, A ) );
}

/** Small deterministic generator (no Math.random: the page's random stream is fixed by V9). @param {number} seed */
function lcg( seed ) {
  let s = seed >>> 0;
  return () => { s = ( Math.imul( s, 1664525 ) + 1013904223 ) >>> 0; return s / 4294967296; };
}

/**
 * Nucleon centres of a nucleus drawn as a ball (fm, centre at the origin): the A points of an FCC lattice (spacing
 * FCC_SPACING_FM) nearest the centre, each moved by a deterministic jitter small enough that two nucleons of radius
 * NUCLEON_RADIUS_FM never overlap, and Z of them marked as protons (a fixed shuffle, spread through the ball).
 * The places are a DIAGRAM (a nucleus has no fixed nucleon places); only the overall radius is quantitative.
 * @param {number} A - mass number
 * @param {number} Z - proton count (0..A)
 * @returns {{ x: number, y: number, z: number, proton: boolean }[]}
 */
export function nucleonLattice( A, Z ) {
  const n = Math.max( 0, Math.round( A ) ), z = Math.max( 0, Math.min( n, Math.round( Z ) ) );
  const d = FCC_SPACING_FM, a = d * Math.SQRT2; // cubic cell edge of an FCC lattice with nearest-neighbour distance d
  const reach = Math.ceil( ( nuclearRadius( n ) + 2 * d ) / a );
  const pts = [];
  const basis = [ [ 0, 0, 0 ], [ 0.5, 0.5, 0 ], [ 0.5, 0, 0.5 ], [ 0, 0.5, 0.5 ] ];
  for ( let i = -reach; i <= reach; i++ ) {
    for ( let j = -reach; j <= reach; j++ ) {
      for ( let k = -reach; k <= reach; k++ ) {
        for ( const b of basis ) {
          const x = ( i + b[ 0 ] ) * a, y = ( j + b[ 1 ] ) * a, w = ( k + b[ 2 ] ) * a;
          pts.push( { x, y, z: w, r2: x * x + y * y + w * w } );
        }
      }
    }
  }
  // nearest first; ties broken by a fixed order so the same A gives the same picture
  pts.sort( ( p, q ) => ( p.r2 - q.r2 ) || ( p.x - q.x ) || ( p.y - q.y ) || ( p.z - q.z ) );
  const chosen = pts.slice( 0, n );
  const rnd = lcg( 0x5eed + n );
  const jitter = 0.45 * ( d - 2 * NUCLEON_RADIUS_FM ); // each moves < half the free gap: neighbours stay apart
  const order = chosen.map( ( p, i ) => ( { i, key: rnd() } ) ).sort( ( p, q ) => p.key - q.key ).map( o => o.i );
  const isProton = new Array( n ).fill( false );
  for ( let k = 0; k < z; k++ ) { isProton[ order[ k ] ] = true; }
  return chosen.map( ( p, i ) => {
    const u = rnd() * 2 - 1, phi = rnd() * Math.PI * 2, s = Math.sqrt( 1 - u * u ), m = jitter * rnd();
    return { x: p.x + m * s * Math.cos( phi ), y: p.y + m * s * Math.sin( phi ), z: p.z + m * u, proton: isProton[ i ] };
  } );
}

/**
 * Radii (layout px) of the six dashed electron energy-level circles PhET draws around each nucleus of the 「원자 규모」
 * view (AtomCollectionNode: RADIUS_SCALE 5.95 times the running sum of the hydrogen Bohr energies 13.6 / n^2 eV,
 * "chosen empirically"). A drawing constant of the sim, not a physical radius: shown as a 「개념도」.
 * @returns {number[]} innermost first
 */
export function energyLevelRadii() {
  const out = [];
  let sum = 0;
  for ( let n = 1; n <= 6; n++ ) { sum += 13.6 / ( n * n ); out.push( 5.95 * sum ); }
  return out;
}

/**
 * Places of the electrons in the plum pudding (Thomson) picture: n points spread over the unit disk (Halton bases 2
 * and 3, so the spread is even and the same every time), scaled by rx, ry. A diagram (the Thomson model gives no places).
 * @param {number} n @param {number} rx @param {number} ry
 * @returns {{ x: number, y: number }[]}
 */
export function puddingElectrons( n, rx, ry ) {
  const halton = ( i, b ) => { let f = 1, r = 0; while ( i > 0 ) { f /= b; r += f * ( i % b ); i = Math.floor( i / b ); } return r; };
  const out = [];
  for ( let i = 1; out.length < n && i < n * 20; i++ ) {
    const x = halton( i, 2 ) * 2 - 1, y = halton( i, 3 ) * 2 - 1;
    if ( x * x + y * y <= 1 ) { out.push( { x: x * rx, y: y * ry } ); }
  }
  return out;
}
