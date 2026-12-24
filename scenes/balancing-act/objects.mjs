// The masses of balancing-act as primitive lists (prims.mjs). Frame: layout px, y up, origin at the model position of the mass
// (bottom centre under its centre of mass), z toward the viewer. Heights are the model's (Mass heightProperty / BrickStack
// shape); widths are the PhET picture's width (aspect of the pinned 1.3 SVG files) so the 3D object stands where the 2D picture
// stood. The picture's centre is `ic` = -centerOfMassXOffset (ImageMassNode puts the picture centre there).
import { mannequin } from './figure.mjs';

/** Width / height of the PhET pictures (viewBox of balancing-act 1.3 images/objects/*.svg). */
export const ASPECT = Object.freeze( {
  mystery: [ 49 / 50.8, 52.1 / 60.7, 50.1 / 70.8, 44.45 / 80.59, 49.3 / 50.8, 50.12 / 70.75, 44.48 / 80.63, 52.37 / 60.36 ],
  fireExtinguisher: 57.2 / 100.75,
  trashCan: 70.69 / 130.55
} );

/** Standing heights (m) and children of HumanMass subclasses, keyed by their mass (kg): Boy 20, Girl 30, Woman 60, Man 80. */
export const PEOPLE = Object.freeze( { 20: { standing: 1.1, child: true }, 30: { standing: 1.3, child: true }, 60: { standing: 1.65, child: false }, 80: { standing: 1.8, child: false } } );

/**
 * What kind of mass a model record is (the record is a detached copy: no class name, so its own data fields decide).
 * @param {any} rec
 * @returns {'bricks'|'mystery'|'person'|'fireExtinguisher'|'trashCan'|'other'}
 */
export function kindOf( rec ) {
  if ( typeof rec.numBricks === 'number' ) { return 'bricks'; }
  if ( typeof rec.mysteryMassId === 'number' ) { return 'mystery'; }
  if ( rec.isMystery === false && PEOPLE[ rec.massValue ] && typeof rec.heightProperty === 'number' && rec.heightProperty >= 0.6 ) { return 'person'; }
  if ( rec.massValue === 5 && Math.abs( rec.heightProperty - 0.5 ) < 1e-9 ) { return 'fireExtinguisher'; }
  if ( rec.massValue === 10 && Math.abs( rec.heightProperty - 0.55 ) < 1e-9 ) { return 'trashCan'; }
  return 'other';
}

/** BrickStack: 0.2 m x 0.2/3 m bricks (BrickStack.js), 0.1 m deep (a real brick is about twice as long as deep). */
export function bricks( n, s ) {
  const W = 0.2 * s, H = W / 3, D = W / 2;
  const prims = [];
  for ( let i = 0; i < n; i++ ) { prims.push( { t: 'box', x0: -W / 2, x1: W / 2, y0: i * H, y1: ( i + 1 ) * H, z0: -D / 2, z1: D / 2, r: 0.7, mat: 'brick' } ); }
  return { prims, width: W, height: n * H, ic: 0 };
}

/** Wrapped gift box (the mystery objects A-H are presents): box with an overhanging lid, ribbon cross, bow on top. */
export function gift( id, heightM, s ) {
  const H = heightM * s, W = ASPECT.mystery[ id ] * H, D = Math.min( W * 0.82, 30 );
  const body = H * 0.74, lid = H * 0.11, bw = W * 0.92, rib = Math.max( 1.6, W * 0.09 );
  const prims = [
    { t: 'box', x0: -bw / 2, x1: bw / 2, y0: 0, y1: body - lid * 0.6, z0: -D / 2 + 0.8, z1: D / 2 - 0.8, r: 0.8, mat: 'wrap' },
    { t: 'box', x0: -W / 2, x1: W / 2, y0: body - lid, y1: body, z0: -D / 2, z1: D / 2, r: 0.9, mat: 'wrap' },
    // ribbon: a band down the front and the back, and over the lid
    { t: 'box', x0: -rib / 2, x1: rib / 2, y0: 0.2, y1: body - lid, z0: D / 2 - 0.8, z1: D / 2 - 0.2, mat: 'ribbon' },
    { t: 'box', x0: -rib / 2, x1: rib / 2, y0: 0.2, y1: body - lid, z0: -D / 2 + 0.2, z1: -D / 2 + 0.8, mat: 'ribbon' },
    { t: 'box', x0: -rib / 2, x1: rib / 2, y0: body - lid - 0.2, y1: body + 0.5, z0: -D / 2 - 0.4, z1: D / 2 + 0.4, mat: 'ribbon' },
    { t: 'box', x0: -W / 2 - 0.4, x1: W / 2 + 0.4, y0: body - lid * 0.5 - rib / 2, y1: body - lid * 0.5 + rib / 2, z0: -rib / 2, z1: rib / 2, mat: 'ribbon' }
  ];
  // bow: two loops leaning out from a knot; the loops' tops reach the picture's top (H)
  const room = H - body, knot = Math.min( room * 0.3, W * 0.1 );
  const tilt = 0.55, rx = Math.min( W * 0.24, room * 0.9 ), ry = room * 0.42;
  const reach = Math.hypot( rx * Math.sin( tilt ), ry * Math.cos( tilt ) );
  const cy = H - reach;
  for ( const side of [ -1, 1 ] ) { prims.push( { t: 'ell', c: [ side * rx * 0.62, cy, 0 ], rx, ry, rz: Math.max( 1.5, D * 0.12 ), rot: -side * tilt, mat: 'ribbon' } ); }
  prims.push( { t: 'sph', c: [ 0, body + knot * 0.6, 0 ], r: knot, mat: 'ribbon' } );
  return { prims, width: W, height: H, ic: 0, depth: D, tag: { y: 0.3 * H, size: Math.min( W, H ) * 0.34, z: D / 2 + 0.25 } };
}

/** Fire extinguisher (5 kg, 0.5 m, centre of mass 0.03 m right of the picture centre): red cylinder, valve, levers, black hose. */
export function fireExtinguisher( heightM, comOffsetM, s ) {
  const H = heightM * s, W = ASPECT.fireExtinguisher * H, ic = -comOffsetM * s;
  const r = W * 0.27, xb = ic + W * 0.16;
  const prims = [
    { t: 'lathe', cx: xb, cz: 0, mat: 'paint', profile: [ [ 0, 0 ], [ r - 1.2, 0 ], [ r - 0.2, 0.6 ], [ r, 1.6 ], [ r, H * 0.64 ], [ r * 0.9, H * 0.7 ], [ r * 0.62, H * 0.745 ], [ r * 0.3, H * 0.765 ], [ 0, H * 0.77 ] ] },
    { t: 'lathe', cx: xb, cz: 0, mat: 'paper', profile: [ [ r + 0.25, H * 0.3 ], [ r + 0.25, H * 0.52 ] ] },
    { t: 'cyl', cx: xb, cz: 0, r: W * 0.1, y0: H * 0.75, y1: H * 0.86, mat: 'chrome' },
    { t: 'box', x0: xb - W * 0.08, x1: xb + W * 0.42, y0: H * 0.82, y1: H * 0.865, z0: -2, z1: 2, r: 0.6, rot: -0.12, cx: xb, cy: H * 0.84, mat: 'chrome' },
    { t: 'box', x0: xb - W * 0.06, x1: xb + W * 0.4, y0: H * 0.93, y1: H * 0.975, z0: -1.8, z1: 1.8, r: 0.6, rot: 0.1, cx: xb, cy: H * 0.95, mat: 'chrome' },
    { t: 'cyl', cx: xb, cz: 0, r: W * 0.06, y0: H * 0.86, y1: H, mat: 'chrome' },
    { t: 'cyl', cx: xb + W * 0.13, cz: 0, r: W * 0.055, y0: H * 0.78, y1: H * 0.83, mat: 'black' }
  ];
  const hose = [ [ xb - W * 0.1, H * 0.8 ], [ ic - W * 0.22, H * 0.83 ], [ ic - W * 0.38, H * 0.72 ], [ ic - W * 0.43, H * 0.5 ], [ ic - W * 0.41, H * 0.24 ] ];
  for ( let i = 0; i + 1 < hose.length; i++ ) { prims.push( { t: 'cap', a: [ ...hose[ i ], 1.5 ], b: [ ...hose[ i + 1 ], 1.5 ], ra: 1.35, rb: 1.35, mat: 'black' } ); }
  prims.push( { t: 'cap', a: [ ic - W * 0.41, H * 0.24, 1.5 ], b: [ ic - W * 0.4, H * 0.08, 1.5 ], ra: 1.6, rb: 2.2, mat: 'black' } );
  return { prims, width: W, height: H, ic };
}

/** Galvanised steel trash can with a domed lid and a lid handle. */
export function trashCan( heightM, s ) {
  const H = heightM * s, W = ASPECT.trashCan * H;
  const rb = W * 0.4, rt = W * 0.465, top = H * 0.8;
  const body = [ [ 0, 0 ], [ rb - 1, 0 ], [ rb, 0.8 ] ];
  for ( let i = 1; i <= 8; i++ ) { const y = top * i / 8, rr = rb + ( rt - rb ) * i / 8; body.push( [ rr - ( i % 2 ? 0 : 0.5 ), y - top / 16 ], [ rr, y ] ); }
  const prims = [
    { t: 'lathe', cx: 0, cz: 0, mat: 'steel', profile: body },
    { t: 'lathe', cx: 0, cz: 0, mat: 'steel', profile: [ [ rt - 0.6, top - 0.5 ], [ W * 0.5, top ], [ W * 0.5, top + 2 ], [ W * 0.47, top + 3 ], [ W * 0.38, H * 0.88 ], [ W * 0.2, H * 0.92 ], [ 0, H * 0.93 ] ] },
    { t: 'cap', a: [ -W * 0.13, H * 0.915, 0 ], b: [ -W * 0.1, H - 1.4, 0 ], ra: 1.3, rb: 1.3, mat: 'steel' },
    { t: 'cap', a: [ -W * 0.1, H - 1.4, 0 ], b: [ W * 0.1, H - 1.4, 0 ], ra: 1.3, rb: 1.3, mat: 'steel' },
    { t: 'cap', a: [ W * 0.1, H - 1.4, 0 ], b: [ W * 0.13, H * 0.915, 0 ], ra: 1.3, rb: 1.3, mat: 'steel' }
  ];
  for ( const side of [ -1, 1 ] ) { prims.push( { t: 'cap', a: [ side * ( rt - 0.5 ), top * 0.8, 0 ], b: [ side * ( W * 0.5 - 1.2 ), top * 0.86, 0 ], ra: 1.2, rb: 1.2, mat: 'steel' } ); }
  return { prims, width: W, height: H, ic: 0 };
}

/** A person: jointed mannequin, standing or seated, sized by the model's heights. */
export function person( rec, s ) {
  const P = PEOPLE[ rec.massValue ];
  const sitting = !!rec.onPlankProperty;
  const prims = mannequin( { standing: P.standing * s, height: rec.heightProperty * s, child: P.child, sitting, facing: rec.reverseImage ? 1 : -1 } );
  return { prims, height: rec.heightProperty * s, ic: -( rec.centerOfMassXOffset || 0 ) * s };
}

/** Anything else: a plain wooden crate of the model height and a square front. */
export function crate( heightM, s ) {
  const H = heightM * s;
  return { prims: [ { t: 'box', x0: -H / 2, x1: H / 2, y0: 0, y1: H, z0: -H * 0.4, z1: H * 0.4, r: 1, mat: 'crate' } ], width: H, height: H, ic: 0 };
}

/** The primitives of a model record and a cache key of their shape (same key, same geometry). @param {any} rec @param {number} s px per metre */
export function buildMass( rec, s ) {
  const kind = kindOf( rec );
  if ( kind === 'bricks' ) { return { kind, key: `b${rec.numBricks}`, ...bricks( rec.numBricks, s ) }; }
  if ( kind === 'mystery' ) { return { kind, key: `m${rec.mysteryMassId}`, ...gift( rec.mysteryMassId, rec.heightProperty, s ) }; }
  if ( kind === 'person' ) { return { kind, key: `p${rec.massValue}${rec.onPlankProperty ? 's' : 'u'}${rec.reverseImage ? 'r' : 'l'}${rec.heightProperty}`, ...person( rec, s ) }; }
  if ( kind === 'fireExtinguisher' ) { return { kind, key: 'fe', ...fireExtinguisher( rec.heightProperty, rec.centerOfMassXOffset || 0, s ) }; }
  if ( kind === 'trashCan' ) { return { kind, key: 'tc', ...trashCan( rec.heightProperty, s ) }; }
  return { kind, key: `o${rec.heightProperty}`, ...crate( rec.heightProperty || 0.3, s ) };
}
