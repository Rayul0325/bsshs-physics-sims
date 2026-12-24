// Physics-bearing helpers of the friction 3D scene (pure functions, no DOM, no model access). Hashed into the physics
// content hash (drawer/hash.mjs), so a change here puts the sim back to "확인 중". Units: layout px of the PhET screen.
// Source facts are from the pinned friction 1.6.22 source: BookNode (the dragged book's view moves bookDraggingScaleFactor
// = 0.025 px per model unit), FrictionModel (contact = floor( distanceBetweenBooks ) <= 0; vibration amplitude 1..12, atoms
// shear off above 7), FrictionConstants (ATOM_RADIUS 7, atom spacing 20).

/** FrictionModel / FrictionConstants values the scene relies on. */
export const FRICTION = Object.freeze( {
  bookScale: 0.025,        // FrictionModel.bookDraggingScaleFactor: px of book motion on screen per model unit
  atomRadius: 7,           // FrictionConstants.ATOM_RADIUS
  spacing: 20,             // INITIAL_ATOM_SPACING_X and ATOM_SPACING_Y
  maxAmplitude: 12         // VIBRATION_AMPLITUDE_MAX: each atom sits within +-amplitude / 2 of its site on x and on y
} );

/**
 * Gap (px) between the two 3D books on the bench: the model's distance between the books' atom rows scaled the way PhET scales
 * the top book's motion (0.025 px per model unit). Zero exactly when the model has the books in contact, never negative, so the
 * dragged book never sinks into the lower one.
 * @param {number} distance - FrictionModel.distanceBetweenBooksProperty (model units)
 */
export function macroGap( distance ) {
  return FRICTION.bookScale * Math.max( 0, distance );
}

/** Depth step between atom layers: one atom diameter, so atoms on different layers can never touch, whatever their x, y. */
export const LAYER_STEP = 2 * FRICTION.atomRadius;
/**
 * Depth lanes (px, toward the viewer) of atoms that have broken off and fly away (FrictionModel shears them off to the left or the
 * right at 400 px/s): one lane per direction, both in front of every lattice layer and a diameter apart, so a flying atom never passes
 * through the lattice or through an atom flying the other way.
 */
export const FLY_LANES = Object.freeze( { left: 7 * FRICTION.atomRadius, right: 9 * FRICTION.atomRadius } );

/**
 * Depth (px, toward the viewer) of the lattice site of an atom. The model is planar; in 3D the atoms of one book are spread over
 * three layers (a 3-colouring of the staggered rows: neighbours in a row and in the next row never share a layer), the top book in
 * front of the bottom book. Same-layer atoms are at least 36 px apart at their sites (30 px across and one row down), so even at
 * the largest vibration (+-6 px on x and on y each, 17 px at worst together) two balls of radius 7 cannot meet. 「개념도」: the depth is a drawing choice, positions and jiggle are the model's.
 * @param {number} x - site x (model initialPosition, px) @param {number} row - row index within the book (0 = the row nearest the book's bulk) @param {boolean} top
 */
export function atomDepth( x, row, top ) {
  const k = Math.round( ( x - 50 ) / ( FRICTION.spacing / 2 ) ); // half-step column index: rows alternate even / odd k
  const c = ( ( ( ( k - 3 * row ) / 2 ) % 3 ) + 3 ) % 3;
  const level = FRICTION.atomRadius + LAYER_STEP * c;
  return top ? level : -level;
}
