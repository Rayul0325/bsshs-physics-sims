// The skater of the energy-skate-park-basics scene as plain geometry (no three.js): a jointed mannequin standing sideways on a
// skateboard, as tapered capsules ("prims", the convex hull of two spheres) and one extruded board profile, all in the local px of
// PhET's skater IMAGE (180 x 242, x right, y DOWN, z toward the viewer). PhET's SkaterNode places that image with translate(model
// point) * rotate(model angle) * scale(mass) * translate(-90, -242), so the wheels touch the model point (90, 242) and every pose,
// angle and size of the skater comes from the model through the node's matrix. The figure faces the viewer and leans toward the
// travel direction of PhET's "left" image; scene.mjs mirrors it (x -> 180 - x) for the "right" image.
// Used by scene.mjs (meshes, the pick outline that replaces the image rectangle) and by tests/scenes/energy-skate-park-basics.

/** PhET skater image size (image px) and the model point on it (bottom centre: SkaterNode circle at imageWidth / 2, imageHeight). */
export const IMAGE = Object.freeze( { w: 180, h: 242, px: 90, py: 242 } );

// board: as long and as high as the board in PhET's own skater pictures (measured on all eight, r3 2026-11-08: the deck runs x 11..168 of
// the 180 px picture, kicked up about 4 px over its last 20-30 px, drawn from y 211 to its underside at 223), so the 3D board covers what
// PhET draws: deck top 215, 8 thick (underside 223), 0.21 m wide. 8 px keeps the edge-on deck at least 3 view px tall for the lightest
// skater (scale 0.38), the cell of the kit's pick outline: a thinner deck fell between its samples (V15 hitbox, light pose, r3).
// The trucks stay 26 px either side of the model point (PhET draws its wheels about 46 px out): a rigid board rests on its wheels, so on
// the tightest dip that wider wheelbase lifts the whole skater 5.3 px off PhET's model point (V13 skater row, tol 3), against 1.7 px here.
// Wheel radius 5.5 touching y = 242.
export const BOARD = Object.freeze( { top: 215, thick: 8, x0: 12, x1: 168, halfWidth: 14, tail: 6, tailLen: 24 } );
export const WHEEL = Object.freeze( { r: 5.5, cy: IMAGE.h - 5.5, xs: [ 64, 116 ], halfWidth: 3, z: 11 } );
export const TRUCK = Object.freeze( { plateTop: BOARD.top + BOARD.thick, plateH: 3, plateHalf: 6, hangerR: 2, hangerHalf: 9 } );

const cap = ( id, a, b, ra, rb, part ) => ( { id, a, b, ra, rb, part } );
const ball = ( id, c, r ) => cap( id, c, c, r, r, 'joint' );

/** Knee of a two-link leg: |hip-knee| = |knee-ankle| = len, bent along `dir` (a unit-ish vector, made perpendicular). */
function knee( hip, ankle, len, dir ) {
  const m = hip.map( ( v, i ) => ( v + ankle[ i ] ) / 2 );
  const d = ankle.map( ( v, i ) => v - hip[ i ] );
  const half = Math.hypot( ...d ) / 2;
  const u = d.map( v => v / ( 2 * half ) );
  const dot = dir.reduce( ( s, v, i ) => s + v * u[ i ], 0 );
  const p = dir.map( ( v, i ) => v - dot * u[ i ] );
  const pl = Math.hypot( ...p );
  const h = Math.sqrt( Math.max( 0, len * len - half * half ) );
  return m.map( ( v, i ) => v + p[ i ] / pl * h );
}

const FOOT_R = 5.5;
const SOLE = BOARD.top - 0.3;                 // a hair above the grip tape
const FOOT_Y = SOLE - FOOT_R;
const FEET_X = [ 63, 117 ];                   // a stance inside the trucks; the lead foot (x 63) toward the travel direction
const ANKLES = FEET_X.map( x => [ x, FOOT_Y - 6, -2 ] );
const HIPS = [ [ 79, 112, 0 ], [ 101, 112, 0 ] ];
const LEG = 56;
const KNEES = HIPS.map( ( h, i ) => knee( h, ANKLES[ i ], LEG, [ i === 0 ? -0.6 : 0.6, 0, 0.8 ] ) ); // knees forward and out
const SHOULDERS = [ [ 68, 52, 0 ], [ 104, 52, 0 ] ];

/** The mannequin and the board, image px (y down). `part`: 'body' (smooth shell), 'joint' (ball joints), 'board' parts. */
export const PRIMS = Object.freeze( [
  // head, neck, torso
  cap( 'head', [ 84, 27, 0 ], [ 84, 16, 0 ], 11, 12.5, 'body' ),
  cap( 'neck', [ 86, 44, 0 ], [ 85, 34, 0 ], 6, 5.5, 'body' ),
  cap( 'shoulders', SHOULDERS[ 0 ], SHOULDERS[ 1 ], 10, 10, 'body' ),
  cap( 'chest', [ 88, 94, 0 ], [ 86, 62, 0 ], 15, 18, 'body' ),
  cap( 'pelvis', [ 79, 111, 0 ], [ 101, 111, 0 ], 15, 15, 'body' ),
  // arms held low and slightly out (a cruising stance): a wide arm span would reach the far wall of a narrow dip
  ball( 'shoulderL', SHOULDERS[ 0 ], 8 ), ball( 'shoulderR', SHOULDERS[ 1 ], 8 ),
  cap( 'upperArmL', SHOULDERS[ 0 ], [ 54, 82, 7 ], 7, 5.5, 'body' ),
  ball( 'elbowL', [ 54, 82, 7 ], 5.5 ),
  cap( 'forearmL', [ 54, 82, 7 ], [ 46, 107, 11 ], 5.5, 4, 'body' ),
  ball( 'wristL', [ 46, 107, 11 ], 4.2 ),
  cap( 'handL', [ 46, 107, 11 ], [ 43, 119, 12 ], 4.5, 3.8, 'body' ),
  cap( 'upperArmR', SHOULDERS[ 1 ], [ 119, 82, -5 ], 7, 5.5, 'body' ),
  ball( 'elbowR', [ 119, 82, -5 ], 5.5 ),
  cap( 'forearmR', [ 119, 82, -5 ], [ 128, 106, -8 ], 5.5, 4, 'body' ),
  ball( 'wristR', [ 128, 106, -8 ], 4.2 ),
  cap( 'handR', [ 128, 106, -8 ], [ 131, 118, -9 ], 4.5, 3.8, 'body' ),
  // legs in a riding crouch (two links of 56 px)
  ball( 'hipL', HIPS[ 0 ], 11 ), ball( 'hipR', HIPS[ 1 ], 11 ),
  cap( 'thighL', HIPS[ 0 ], KNEES[ 0 ], 11, 7.5, 'body' ), cap( 'thighR', HIPS[ 1 ], KNEES[ 1 ], 11, 7.5, 'body' ),
  ball( 'kneeL', KNEES[ 0 ], 8 ), ball( 'kneeR', KNEES[ 1 ], 8 ),
  cap( 'shinL', KNEES[ 0 ], ANKLES[ 0 ], 7.5, 5, 'body' ), cap( 'shinR', KNEES[ 1 ], ANKLES[ 1 ], 7.5, 5, 'body' ),
  ball( 'ankleL', ANKLES[ 0 ], 5.2 ), ball( 'ankleR', ANKLES[ 1 ], 5.2 ),
  // feet across the board (sideways stance), soles on the grip tape
  cap( 'footL', [ FEET_X[ 0 ], FOOT_Y, -6.5 ], [ FEET_X[ 0 ], FOOT_Y, 14.5 ], FOOT_R, FOOT_R, 'body' ),
  cap( 'footR', [ FEET_X[ 1 ], FOOT_Y, -6.5 ], [ FEET_X[ 1 ], FOOT_Y, 14.5 ], FOOT_R, FOOT_R, 'body' ),
  // trucks: hanger along z and the kingpin block under the base plate
  ...WHEEL.xs.flatMap( ( x, i ) => [
    cap( `hanger${i}`, [ x, WHEEL.cy, -TRUCK.hangerHalf ], [ x, WHEEL.cy, TRUCK.hangerHalf ], TRUCK.hangerR, TRUCK.hangerR, 'truck' ),
    cap( `kingpin${i}`, [ x, TRUCK.plateTop + TRUCK.plateH, 0 ], [ x, WHEEL.cy - 1, 0 ], 3, 2.6, 'truck' )
  ] )
] );

/** Side profile of the deck (image px, y down), counter-clockwise in y-up terms: flat middle, kicked-up nose and tail. */
export function boardProfile( n = 6 ) {
  const { top, thick, x0, x1, tail, tailLen } = BOARD;
  const kick = t => tail * t * t;                  // rise of the kick over the last tailLen px (parabolic)
  const topPts = [], botPts = [];
  const xs = [];
  for ( let i = 0; i <= n; i++ ) { xs.push( x0 + tailLen * i / n ); }
  for ( let i = 1; i < n; i++ ) { xs.push( x0 + tailLen + ( x1 - x0 - 2 * tailLen ) * i / n ); }
  for ( let i = 0; i <= n; i++ ) { xs.push( x1 - tailLen + tailLen * i / n ); }
  for ( const x of xs ) {
    const t = x < x0 + tailLen ? ( x0 + tailLen - x ) / tailLen : x > x1 - tailLen ? ( x - ( x1 - tailLen ) ) / tailLen : 0;
    topPts.push( [ x, top - kick( t ) ] ); botPts.push( [ x, top + thick - kick( t ) ] );
  }
  return [ ...botPts, ...topPts.reverse() ]; // a closed ring
}

/** Base plates of the trucks (boxes under the deck): { cx, y0, y1, halfX, halfZ }. */
export const PLATES = Object.freeze( WHEEL.xs.map( x => ( { cx: x, y0: TRUCK.plateTop, y1: TRUCK.plateTop + TRUCK.plateH, halfX: TRUCK.plateHalf, halfZ: TRUCK.plateHalf } ) ) );

// ---- 2D outline (the projection onto the image plane: what a press must grab) -------------------------------------------------------

/** Polygon (CCW in y-down px means clockwise on screen; only consistency matters) of the convex hull of two circles. */
export function hullOfCircles( c1, r1, c2, r2, n = 14 ) {
  const dx = c2[ 0 ] - c1[ 0 ], dy = c2[ 1 ] - c1[ 1 ], d = Math.hypot( dx, dy );
  const circle = ( c, r ) => Array.from( { length: 2 * n }, ( _, i ) => { const a = i / ( 2 * n ) * Math.PI * 2; return [ c[ 0 ] + r * Math.cos( a ), c[ 1 ] + r * Math.sin( a ) ]; } );
  if ( d + Math.min( r1, r2 ) <= Math.max( r1, r2 ) + 1e-9 ) { return r1 >= r2 ? circle( c1, r1 ) : circle( c2, r2 ); }
  const base = Math.atan2( dy, dx ), phi = Math.acos( ( r1 - r2 ) / d ); // tangent points at base +- phi on both circles
  const pts = [];
  for ( let i = 0; i <= n; i++ ) { const a = base + phi + ( 2 * Math.PI - 2 * phi ) * i / n; pts.push( [ c1[ 0 ] + r1 * Math.cos( a ), c1[ 1 ] + r1 * Math.sin( a ) ] ); }
  for ( let i = 0; i <= n; i++ ) { const a = base - phi + 2 * phi * i / n; pts.push( [ c2[ 0 ] + r2 * Math.cos( a ), c2[ 1 ] + r2 * Math.sin( a ) ] ); }
  return pts;
}

const signedArea = poly => { let s = 0; for ( let i = 0; i < poly.length; i++ ) { const [ x0, y0 ] = poly[ i ], [ x1, y1 ] = poly[ ( i + 1 ) % poly.length ]; s += x0 * y1 - x1 * y0; } return s / 2; };
const orient = poly => ( signedArea( poly ) < 0 ? poly.slice().reverse() : poly );

/**
 * The figure's outline as polygons (image px, y down), all with the same winding, so a nonzero fill of all of them is their union.
 * `grow` widens every part (touch areas). Depth (z) does not change the outline: the fixed view looks straight along z.
 */
export function outlinePolygons( grow = 0 ) {
  const out = [];
  for ( const p of PRIMS ) { out.push( orient( hullOfCircles( p.a, p.ra + grow, p.b, p.rb + grow ) ) ); }
  for ( const x of WHEEL.xs ) { out.push( orient( hullOfCircles( [ x, WHEEL.cy ], WHEEL.r + grow, [ x, WHEEL.cy ], WHEEL.r + grow ) ) ); }
  for ( const pl of PLATES ) { out.push( orient( [ [ pl.cx - pl.halfX - grow, pl.y0 - grow ], [ pl.cx + pl.halfX + grow, pl.y0 - grow ], [ pl.cx + pl.halfX + grow, pl.y1 + grow ], [ pl.cx - pl.halfX - grow, pl.y1 + grow ] ] ) ); }
  const prof = boardProfile();
  if ( grow > 0 ) { // the deck grown: its bounding band with rounded ends is close enough for a touch area
    const xs = prof.map( p => p[ 0 ] ), ys = prof.map( p => p[ 1 ] );
    out.push( orient( [ [ Math.min( ...xs ) - grow, Math.min( ...ys ) - grow ], [ Math.max( ...xs ) + grow, Math.min( ...ys ) - grow ], [ Math.max( ...xs ) + grow, Math.max( ...ys ) + grow ], [ Math.min( ...xs ) - grow, Math.max( ...ys ) + grow ] ] ) );
  }
  else { out.push( orient( prof ) ); }
  return out;
}

/** Mirror for PhET's "right" image (x -> w - x). Mirroring reverses every winding together, so the union stays a union. */
export const mirrorX = poly => poly.map( ( [ x, y ] ) => [ IMAGE.w - x, y ] );

/** Height (image px, up from the model point line y = 242) of the lowest part of the board above image x, or null off the board. */
export function boardBottomAt( x ) {
  const { top, thick, x0, x1, tail, tailLen } = BOARD;
  let h = null;
  if ( x >= x0 && x <= x1 ) {
    const t = x < x0 + tailLen ? ( x0 + tailLen - x ) / tailLen : x > x1 - tailLen ? ( x - ( x1 - tailLen ) ) / tailLen : 0;
    h = IMAGE.h - ( top + thick - tail * t * t );
  }
  for ( const xw of WHEEL.xs ) {
    const d = x - xw;
    if ( Math.abs( d ) < WHEEL.r ) { const hw = WHEEL.r - Math.sqrt( WHEEL.r * WHEEL.r - d * d ); h = h === null ? hw : Math.min( h, hw ); }
  }
  return h;
}

/**
 * How far (layout px, along the rider's up) the board must ride above PhET's model point so that no part of it is below the deck:
 * PhET treats the skater as a point on the track, but a rigid board on a dip touches with its wheels (or tail) and its middle floats.
 * `deck`: points of the deck's riding surface near the skater in the rider's frame (layout px: x along the board, y up, origin at the
 * model point); `s`: PhET's skater scale (image px -> layout px). 0 on a straight or humped deck.
 */
export function boardLift( deck, s ) {
  const pts = deck.slice().sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
  if ( pts.length < 2 ) { return 0; }
  const deckY = x => { // the deck between its samples is straight (that is how it is built)
    if ( x < pts[ 0 ][ 0 ] || x > pts[ pts.length - 1 ][ 0 ] ) { return null; }
    let i = 1; while ( i < pts.length - 1 && pts[ i ][ 0 ] < x ) { i++; }
    const [ x0, y0 ] = pts[ i - 1 ], [ x1, y1 ] = pts[ i ];
    return x1 - x0 < 1e-9 ? Math.max( y0, y1 ) : y0 + ( y1 - y0 ) * ( x - x0 ) / ( x1 - x0 );
  };
  let lift = 0;
  const probe = xi => { const h = boardBottomAt( xi ), y = deckY( ( xi - IMAGE.px ) * s ); if ( h !== null && y !== null ) { lift = Math.max( lift, y - h * s ); } };
  for ( let xi = BOARD.x0; xi <= BOARD.x1; xi += 1 ) { probe( xi ); }
  for ( const xw of WHEEL.xs ) { for ( let d = -WHEEL.r; d <= WHEEL.r; d += 0.5 ) { probe( xw + d ); } }
  for ( const [ x ] of pts ) { probe( x / s + IMAGE.px ); }
  return lift;
}

/** Largest |z| any part reaches (image px): the skater's half depth, for the depth lanes. */
export function halfDepth() {
  let m = BOARD.halfWidth;
  for ( const p of PRIMS ) { m = Math.max( m, Math.abs( p.a[ 2 ] ) + p.ra, Math.abs( p.b[ 2 ] ) + p.rb ); }
  return Math.max( m, WHEEL.z + WHEEL.halfWidth );
}

// ---- the character PhET shows ------------------------------------------------------------------------------------------------------

/** Top of the mannequin (image px): the highest point of its head. */
export const FIGURE_TOP = Math.min( ...PRIMS.filter( p => p.part !== 'truck' ).flatMap( p => [ p.a[ 1 ] - p.ra, p.b[ 1 ] - p.rb ] ) );
/** Where the soles stand (image px): the mannequin is scaled about this line so its feet stay on the grip tape. */
export const SOLE_Y = SOLE;

/**
 * Leg band colours this close (RGB distance, 0..255 channels) to the skin are bare legs (the skin's own bin, or a neighbouring bin
 * the same skin tone spills into), not a garment. Small on purpose: PhET's khaki shorts sit 22 away from that character's skin.
 */
export const SKIN_NEAR = 16;
/** Least share of the leg band's counted pixels a non-skin colour needs to be taken for the shorts or trousers. */
export const LEG_GARMENT_SHARE = 0.15;

/**
 * What the mannequin takes from the skater picture PhET shows (one of its eight characters): how tall the character is and the colour
 * of each body region. `data` is the picture's RGBA pixels (w x h, row by row, as ImageData). The figure height is from the topmost
 * opaque pixel down to the grip tape (BOARD.top); the colour of a region is its most common colour (3 bits per channel), not counting
 * see-through pixels and the dark outline ink. `skin` is the head colour (of its four most common) that covers the most of the torso
 * band besides the shirt, i.e. the bare arms (the leg band does not count: grey hair and grey trousers are the same colour there);
 * without one it is the head's main colour. `legs` is the garment the leg band shows: its most common colour that is not the skin
 * (shorts over bare legs: in PhET's pink-shirt character the bare shins outnumber the yellow shorts in that band, and the mannequin's
 * legs took the skin colour), unless no other colour covers LEG_GARMENT_SHARE of the band (bare legs) or the character is one colour
 * all over (the cat and the dog: head and torso share their main colour, so the fur is the legs' colour too).
 * @param {ArrayLike<number>} data @param {number} w @param {number} h
 * @returns {{ top: number, skin: number[], torso: number[], legs: number[], feet: number[] }|null} colours as [ r, g, b ] 0..255
 */
export function characterLook( data, w, h ) {
  let top = -1;
  for ( let y = 0; y < h && top < 0; y++ ) { for ( let x = 0; x < w; x++ ) { if ( data[ ( y * w + x ) * 4 + 3 ] > 128 ) { top = y; break; } } }
  if ( top < 0 || top >= BOARD.top - 10 ) { return null; }
  const span = BOARD.top - top;
  const band = ( f0, f1 ) => {
    const bins = new Map();
    for ( let y = Math.max( 0, Math.round( top + f0 * span ) ); y < Math.min( h, Math.round( top + f1 * span ) ); y++ ) {
      for ( let x = 0; x < w; x++ ) {
        const k = ( y * w + x ) * 4, r = data[ k ], g = data[ k + 1 ], b = data[ k + 2 ];
        // COLOUR-FROM-PICTURE RULE (the same at the three pixel/paint samplers: balloons-and-static-electricity scene.mjs, here,
        // build-an-atom scene.mjs sphereMean): a pixel counts when it is opaque, alpha >= 200, and not outline ink, luma
        // 0.3 r + 0.59 g + 0.11 b < 40. No white cut here: a white garment is the figure's colour and must stay.
        if ( data[ k + 3 ] < 200 || 0.3 * r + 0.59 * g + 0.11 * b < 40 ) { continue; }
        const key = ( r >> 5 ) * 64 + ( g >> 5 ) * 8 + ( b >> 5 ), e = bins.get( key ) || { key, n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += r; e.g += g; e.b += b; bins.set( key, e );
      }
    }
    return [ ...bins.values() ].sort( ( p, q ) => q.n - p.n ).map( e => ( { key: e.key, n: e.n, rgb: [ e.r / e.n, e.g / e.n, e.b / e.n ].map( Math.round ) } ) );
  };
  const head = band( 0, 0.2 ), torso = band( 0.28, 0.52 ), legs = band( 0.58, 0.85 ), feet = band( 0.88, 0.99 );
  if ( !head.length || !torso.length ) { return null; }
  const shown = key => torso.slice( 1 ).reduce( ( n, e ) => n + ( e.key === key ? e.n : 0 ), 0 );
  let skin = head[ 0 ], best = 0;
  // head and torso the same main colour (the cat's and the dog's fur): that is the colour all over
  if ( head[ 0 ].key !== torso[ 0 ].key ) { for ( const e of head.slice( 0, 4 ) ) { const n = e.key === torso[ 0 ].key ? 0 : shown( e.key ); if ( n > best ) { best = n; skin = e; } } }
  const oneColour = head[ 0 ].key === torso[ 0 ].key;
  const nearSkin = e => Math.hypot( e.rgb[ 0 ] - skin.rgb[ 0 ], e.rgb[ 1 ] - skin.rgb[ 1 ], e.rgb[ 2 ] - skin.rgb[ 2 ] ) < SKIN_NEAR;
  const legCount = legs.reduce( ( n, e ) => n + e.n, 0 );
  const garment = oneColour ? null : legs.find( e => !nearSkin( e ) && e.n >= LEG_GARMENT_SHARE * legCount );
  const legsMain = garment || legs[ 0 ] || torso[ 0 ];
  return { top, skin: skin.rgb, torso: torso[ 0 ].rgb, legs: legsMain.rgb, feet: ( feet[ 0 ] || legsMain ).rgb };
}

/** Body region of a mannequin prim (its colour comes from that band of PhET's picture), or null for board parts and ball joints. */
export function regionOf( p ) {
  if ( p.part !== 'body' ) { return null; }
  if ( /^(head|neck|hand)/.test( p.id ) ) { return 'skin'; }
  if ( /^(shoulders|chest|upperArm|forearm)/.test( p.id ) ) { return 'torso'; }
  if ( /^foot/.test( p.id ) ) { return 'feet'; }
  return 'legs'; // pelvis, thighs, shins
}
