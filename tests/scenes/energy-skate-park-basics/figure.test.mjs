// Checks of scenes/energy-skate-park-basics/figure.mjs characterLook (what the mannequin takes from the character picture PhET shows)
// on synthetic pictures painted here: a person (hair, skin, shirt, trousers, shoes, black outline ink) and a one-colour animal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { characterLook, regionOf, PRIMS, FIGURE_TOP, SOLE_Y, BOARD } from '../../../scenes/energy-skate-park-basics/figure.mjs';

/** RGBA picture w x h; `paint( x, y )` returns [ r, g, b, a ] or null (transparent). */
function picture( w, h, paint ) {
  const d = new Uint8ClampedArray( w * h * 4 );
  for ( let y = 0; y < h; y++ ) { for ( let x = 0; x < w; x++ ) { const c = paint( x, y ); if ( c ) { d.set( c, ( y * w + x ) * 4 ); } } }
  return d;
}
const HAIR = [ 120, 60, 20, 255 ], SKIN = [ 225, 190, 160, 255 ], SHIRT = [ 40, 100, 200, 255 ], PANTS = [ 100, 100, 100, 255 ], SHOE = [ 230, 230, 230, 255 ], INK = [ 10, 10, 10, 255 ];

test( 'a person: height from the top of the picture, skin from the bare arms and legs (not the hair), shirt, trousers, shoes', () => {
  const top = 30, span = BOARD.top - top, y = f => top + f * span;
  const d = picture( 180, 242, ( x, py ) => {
    if ( py < top || py >= BOARD.top || x < 60 || x > 120 ) { return null; }
    if ( x === 60 || x === 120 ) { return INK; }                                // outline ink is ignored
    if ( py < y( 0.1 ) ) { return HAIR; }                                       // hair above the face: most of the head band
    if ( py < y( 0.2 ) ) { return x < 80 ? HAIR : SKIN; }
    if ( py < y( 0.55 ) ) { return x < 72 || x > 108 ? SKIN : SHIRT; }        // bare arms beside the shirt
    if ( py < y( 0.87 ) ) { return x < 70 ? SKIN : PANTS; }                   // a bare leg beside the trousers
    return SHOE;
  } );
  const look = characterLook( d, 180, 242 );
  assert.equal( look.top, top );
  assert.deepEqual( look.skin, SKIN.slice( 0, 3 ) );
  assert.deepEqual( look.torso, SHIRT.slice( 0, 3 ) );
  assert.deepEqual( look.legs, PANTS.slice( 0, 3 ) );
  assert.deepEqual( look.feet, SHOE.slice( 0, 3 ) );
} );

test( 'hair the same colour as the trousers is not taken for skin (the bare arms decide)', () => {
  const top = 30, span = BOARD.top - top, y = f => top + f * span;
  const d = picture( 180, 242, ( x, py ) => {
    if ( py < top || py >= BOARD.top || x < 60 || x > 120 ) { return null; }
    if ( py < y( 0.2 ) ) { return x < 100 ? PANTS : SKIN; }                     // grey hair over most of the head
    if ( py < y( 0.55 ) ) { return x < 72 || x > 108 ? SKIN : SHIRT; }
    return py < y( 0.87 ) ? PANTS : SHOE;
  } );
  assert.deepEqual( characterLook( d, 180, 242 ).skin, SKIN.slice( 0, 3 ) );
} );

test( 'shorts over bare legs: the legs take the shorts even where the bare shins fill more of the leg band (PhET\'s pink-shirt character)', () => {
  // the band the legs are read from (0.58..0.85 of the figure height): shorts down to 0.68, bare skin below -> skin is the band's
  // most common colour (PhET's character 2: yellow shorts ~1200 px against brown shins ~1050 px, and the order flips with a little
  // more shin); a skin-tone neighbour bin (the same skin a shade lighter) must not be taken for a garment either
  const SHORTS = [ 225, 170, 40, 255 ], SKIN2 = [ 120, 85, 60, 255 ], SKIN2B = [ 130, 100, 60, 255 ], top = 30, span = BOARD.top - top, y = f => top + f * span;
  const d = picture( 180, 242, ( x, py ) => {
    if ( py < top || py >= BOARD.top || x < 60 || x > 120 ) { return null; }
    if ( py < y( 0.2 ) ) { return x < 80 ? HAIR : SKIN2; }
    if ( py < y( 0.55 ) ) { return x < 72 || x > 108 ? SKIN2 : SHIRT; }
    if ( py < y( 0.68 ) ) { return SHORTS; }
    if ( py < y( 0.87 ) ) { return x < 66 ? SKIN2B : SKIN2; }                  // bare shins, a lighter strip on one side
    return SHOE;
  } );
  const look = characterLook( d, 180, 242 );
  assert.deepEqual( look.skin, SKIN2.slice( 0, 3 ) );
  assert.deepEqual( look.legs, SHORTS.slice( 0, 3 ), 'the shorts, not the bare shins' );
  // bare legs only (no garment in the band): the legs keep the skin
  const bare = picture( 180, 242, ( x, py ) => {
    if ( py < top || py >= BOARD.top || x < 60 || x > 120 ) { return null; }
    if ( py < y( 0.2 ) ) { return x < 80 ? HAIR : SKIN2; }
    if ( py < y( 0.55 ) ) { return x < 72 || x > 108 ? SKIN2 : SHIRT; }
    return py < y( 0.87 ) ? SKIN2 : SHOE;
  } );
  assert.deepEqual( characterLook( bare, 180, 242 ).legs, SKIN2.slice( 0, 3 ) );
} );

test( 'a one-colour animal is that colour all over; an empty picture gives no look', () => {
  const FUR = [ 140, 116, 104, 255 ], BELLY = [ 240, 240, 240, 255 ];
  const d = picture( 240, 242, ( x, y ) => ( y < 122 || y >= BOARD.top || x < 60 || x > 180 ? null : y > 170 && x > 100 && x < 120 ? BELLY : FUR ) );
  const look = characterLook( d, 240, 242 );
  assert.equal( look.top, 122 );
  assert.deepEqual( look.skin, FUR.slice( 0, 3 ) );
  assert.deepEqual( look.torso, FUR.slice( 0, 3 ) );
  assert.equal( characterLook( new Uint8ClampedArray( 180 * 242 * 4 ), 180, 242 ), null );
} );

test( 'every mannequin shell prim has a region; the scale reference runs from the head top down to the soles', () => {
  for ( const p of PRIMS.filter( q => q.part === 'body' ) ) { assert.ok( [ 'skin', 'torso', 'legs', 'feet' ].includes( regionOf( p ) ), p.id ); }
  assert.equal( regionOf( PRIMS.find( p => p.id === 'head' ) ), 'skin' );
  assert.ok( FIGURE_TOP > 0 && FIGURE_TOP < 10 && SOLE_Y < BOARD.top && SOLE_Y > BOARD.top - 1 );
} );

test( 'the board is as long as the board in PhET\'s skater pictures and centred on the model point', async () => {
  const { BOARD, WHEEL, IMAGE } = await import( '../../../scenes/energy-skate-park-basics/figure.mjs' );
  // PhET's pictures (all eight, measured 2026-11-08): deck x 11..168 of the 180 px frame
  assert.ok( Math.abs( BOARD.x0 - 11 ) <= 2 && Math.abs( BOARD.x1 - 168 ) <= 2, `deck ${BOARD.x0}..${BOARD.x1}` );
  assert.ok( Math.abs( ( BOARD.x0 + BOARD.x1 ) / 2 - IMAGE.px ) < 1e-9 );
  assert.ok( Math.abs( ( WHEEL.xs[ 0 ] + WHEEL.xs[ 1 ] ) / 2 - IMAGE.px ) < 1e-9 );
  // the wheels stay under the deck (no wheel reaches up into it) and inside its length
  assert.ok( WHEEL.cy - WHEEL.r >= BOARD.top + BOARD.thick && WHEEL.xs[ 0 ] - WHEEL.r > BOARD.x0 && WHEEL.xs[ 1 ] + WHEEL.r < BOARD.x1 );
} );
