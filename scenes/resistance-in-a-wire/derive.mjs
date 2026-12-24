// Pure helpers of the resistance-in-a-wire 3D scene (no DOM, no model access). Hashed into the physics content hash (drawer/hash.mjs).
// The model is R = ρL/A (ResistanceInAWireModel.resistanceProperty). The 3D wire is a real cylinder whose length and cross-section are
// PhET's own model-to-screen mapping (WireShapeConstants.lengthToWidth / areaToHeight, resistance-in-a-wire be5547cb), so the drawn
// length is PhET's width in layout px and the drawn end face is a disc whose area is proportional to the model area A. The impurity
// dots are PhET's own dot centres (DotsCanvasNode.dotCenters, read from the view node) and PhET's own count rule (resistivityToNumberOfDots);
// this file only gives each 2D dot a depth inside the cylinder so that its oblique 「고정」 projection lands exactly on PhET's dot.

/** ResistanceInAWireConstants ranges (ρ in Ω·cm, L in cm, A in cm²). */
export const RANGES = Object.freeze( {
  resistivity: Object.freeze( { min: 0.01, max: 1 } ),
  length: Object.freeze( { min: 0.1, max: 20 } ),
  area: Object.freeze( { min: 0.01, max: 15 } )
} );

/** WireShapeConstants (layout px): width range of the wire body, height (diameter) range, end ellipse aspect, dot radius. */
export const VIEW = Object.freeze( {
  widthMin: 15, widthMax: 500, heightMax: 180, perspective: 0.4, dotRadius: 2,
  /** DotsCanvasNode: AREA_PER_DOT */
  areaPerDot: 200
} );

const DIAMETER_MAX_CM = Math.sqrt( RANGES.area.max / Math.PI ) * 2;

/** DotsCanvasNode NUMBER_OF_DOTS: (widest wire incl. both rounded ends) x (tallest wire) / AREA_PER_DOT. */
export const NUMBER_OF_DOTS = ( VIEW.widthMax + 2 * VIEW.heightMax * VIEW.perspective ) * VIEW.heightMax / VIEW.areaPerDot;

/**
 * PhET's wire picture size for a model length and area (WireShapeConstants): body width = clamped linear map of L onto 15..500 px,
 * height = diameter of a circle of area A scaled so that the largest area is 180 px tall, end ellipse x-radius = 0.4 × height / 2.
 * @param {number} lengthCm - model length L (cm)
 * @param {number} areaCm2 - model cross-sectional area A (cm²)
 * @returns {{ widthPx: number, diameterPx: number, endRxPx: number }}
 */
export function wireView( lengthCm, areaCm2 ) {
  const t = Math.max( 0, Math.min( 1, ( lengthCm - RANGES.length.min ) / ( RANGES.length.max - RANGES.length.min ) ) );
  const widthPx = VIEW.widthMin + t * ( VIEW.widthMax - VIEW.widthMin );
  const diameterCm = Math.sqrt( Math.max( 0, areaCm2 ) / Math.PI ) * 2;
  const diameterPx = VIEW.heightMax / DIAMETER_MAX_CM * diameterCm;
  return { widthPx, diameterPx, endRxPx: VIEW.perspective * diameterPx / 2 };
}

/**
 * Resistance read back from the drawn 3D geometry: undo PhET's mapping (length from the drawn length, area from the drawn end face
 * diameter) and apply R = ρL/A. Equals the model's resistance when the 3D wire has exactly PhET's size.
 * @param {number} resistivity - ρ (Ω·cm)
 * @param {number} widthPx - drawn wire length (layout px)
 * @param {number} diameterPx - drawn end face diameter (layout px)
 * @returns {number} R (Ω)
 */
export function resistanceFromView( resistivity, widthPx, diameterPx ) {
  const lengthCm = RANGES.length.min + ( widthPx - VIEW.widthMin ) / ( VIEW.widthMax - VIEW.widthMin ) * ( RANGES.length.max - RANGES.length.min );
  const diameterCm = diameterPx * DIAMETER_MAX_CM / VIEW.heightMax;
  const areaCm2 = Math.PI * diameterCm * diameterCm / 4;
  if ( !( areaCm2 > 0 ) ) { return Infinity; }
  return resistivity * lengthCm / areaCm2;
}

/**
 * How many impurity dots PhET paints for a resistivity: DotsCanvasNode paints dot i while i < resistivityToNumberOfDots(ρ), a clamped
 * linear map of ρ onto 5 % .. 100 % of NUMBER_OF_DOTS, out of ceil(NUMBER_OF_DOTS) stored centres.
 * @param {number} resistivity - ρ (Ω·cm)
 * @returns {number} integer count
 */
export function impurityDotCount( resistivity ) {
  if ( !Number.isFinite( resistivity ) ) { return 0; }
  const t = Math.max( 0, Math.min( 1, ( resistivity - RANGES.resistivity.min ) / ( RANGES.resistivity.max - RANGES.resistivity.min ) ) );
  const n = NUMBER_OF_DOTS * 0.05 + t * NUMBER_OF_DOTS * 0.95;
  return Math.min( Math.ceil( NUMBER_OF_DOTS ), Math.ceil( n ) );
}

/** Deterministic 0..1 value for dot i (no Math.random in scenes). */
const unit = i => { const s = Math.sin( ( i + 1 ) * 12.9898 ) * 43758.5453; return s - Math.floor( s ); };

/**
 * 3D places of the impurity dots inside the cylinder (axis x, centre at the origin, layout px, y DOWN as in PhET's node).
 * The 「고정」 view draws the cylinder with the oblique shear x' = x + k·z (k = PhET's perspective factor 0.4), which turns the circular
 * end face into PhET's end ellipse. A PhET dot (x, y) inside the wire outline therefore gets a depth z with |z| <= sqrt(r² − y²) and
 * |x − k·z| <= w/2, so the 3D dot (x − k·z, y, z) projects exactly onto (x, y). Dots whose centre lies outside the outline are not
 * drawn (PhET clips them). Dots too close to the surface for a full 2 px sphere get the depth with the most clearance and shrink to it
 * (PhET clips them partly), so no dot ever pokes through the surface or an end face.
 * @param {{ x: number, y: number }[]} centers - DotsCanvasNode.dotCenters (PhET's own random centres)
 * @param {number} count - impurityDotCount(ρ)
 * @param {number} widthPx - wire body width w
 * @param {number} diameterPx - wire height (end face diameter) 2r
 * @param {number} [k] - oblique factor
 * @returns {{ index: number, x: number, y: number, z: number, radius: number }[]}
 */
export function placeDots( centers, count, widthPx, diameterPx, k = VIEW.perspective ) {
  const out = [];
  const r = diameterPx / 2, hw = widthPx / 2, m = VIEW.dotRadius;
  const n = Math.min( count, centers.length );
  for ( let i = 0; i < n; i++ ) {
    const { x, y } = centers[ i ];
    if ( Math.abs( y ) >= r ) { continue; }
    const zmax = Math.sqrt( r * r - y * y );
    const lo = Math.max( -zmax, ( x - hw ) / k ), hi = Math.min( zmax, ( x + hw ) / k );
    if ( lo > hi ) { continue; }
    // with a margin of one dot radius from the surface and the end faces, when there is room
    const zm = r - m > Math.abs( y ) ? Math.sqrt( ( r - m ) * ( r - m ) - y * y ) : -1;
    const loM = Math.max( -zm, ( x - ( hw - m ) ) / k ), hiM = Math.min( zm, ( x + ( hw - m ) ) / k );
    let z, radius = m;
    if ( zm >= 0 && hw > m && loM <= hiM ) { z = loM + unit( i ) * ( hiM - loM ); }
    else {
      // no room for a full dot: the depth with the most clearance (the clearance is concave in z, so a ternary search finds it);
      // the dot shrinks to that clearance, like PhET's dot clipped at the outline
      const clear = zz => Math.min( r - Math.hypot( y, zz ), hw - Math.abs( x - k * zz ) );
      let a = lo, c = hi;
      for ( let it = 0; it < 60; it++ ) { const m1 = a + ( c - a ) / 3, m2 = c - ( c - a ) / 3; if ( clear( m1 ) < clear( m2 ) ) { a = m1; } else { c = m2; } }
      z = ( a + c ) / 2;
      radius = Math.max( 0, Math.min( m, clear( z ) ) );
    }
    out.push( { index: i, x: x - k * z, y, z, radius } );
  }
  return out;
}

/** Model values when the sim is built (FormulaNode reads each property once at construction for its letter's scale constant). */
export const INITIAL = Object.freeze( { resistivity: 0.5, length: 10, area: 7.5, resistance: 0.5 * 10 / 7.5 } );

/**
 * Size of a formula letter (FormulaNode): scaleMagnitude = 7 / v0 × v + 1, where v0 is the property's value when the sim was built.
 * The letter R follows the resistance, A the area (this PhET version has no cap, so R grows past the screen at large R).
 * @param {number} value - current model value (Ω for R, cm² for A)
 * @param {number} initial - value at construction (INITIAL)
 * @returns {number} scale magnitude of the letter node
 */
export function letterScale( value, initial ) {
  if ( !( initial > 0 ) || !Number.isFinite( value ) ) { return 1; }
  return 7 / initial * value + 1;
}
