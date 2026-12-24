// Read-only access to the model's PRISM LIST for the bending-light scene. Why this exists: `kit.read` resolves fixed property
// paths once at the start of a screen and refuses a screen whose path does not resolve; the Prisms screen starts with an
// EMPTY prism array (prisms[0] does not exist yet), so the list cannot be named in truth.json readPaths. This helper only
// READS (plain numbers and strings come out, no live model object leaves this file, nothing is written). Listed as a KIT
// REQUEST (optional / list read paths) in the report.
import { getSim, simScreens } from '../../kit3d/runtime/sim.mjs';

const num = v => ( typeof v === 'number' && Number.isFinite( v ) ? v : null );
const vec = v => ( v && num( v.x ) !== null && num( v.y ) !== null ? { x: v.x, y: v.y } : null );

/**
 * The prisms of screen `screenIndex` as plain data in model metres, plus the screen's model -> layout pixel map.
 * @param {number} screenIndex
 * @returns {{ map: { x0: number, y0: number, kx: number, ky: number }, prisms: { type: string, points?: {x:number,y:number}[], center?: {x:number,y:number}, radius?: number, referencePointIndex?: number, position: {x:number,y:number} }[] } | null}
 */
export function readPrisms( screenIndex ) {
  const sim = getSim();
  const screen = sim && simScreens( sim )[ screenIndex ];
  const model = screen && ( screen.model || screen._model );
  const view = screen && ( screen.view || screen._view );
  if ( !model || !view || !Array.isArray( model.prisms ) || !view.modelViewTransform ) { return null; }
  const t = view.modelViewTransform;
  const map = { x0: t.modelToViewX( 0 ), y0: t.modelToViewY( 0 ), kx: t.modelToViewDeltaX( 1 ), ky: t.modelToViewDeltaY( 1 ) };
  if ( ![ map.x0, map.y0, map.kx, map.ky ].every( v => num( v ) !== null ) ) { return null; }
  const prisms = [];
  for ( const p of model.prisms ) {
    const sh = p.shapeProperty && p.shapeProperty.value;
    const position = p.positionProperty && vec( p.positionProperty.value );
    if ( !sh || !position || typeof p.typeName !== 'string' ) { continue; }
    prisms.push( {
      type: p.typeName,
      ...( Array.isArray( sh.points ) ? { points: sh.points.map( vec ) } : {} ),
      ...( vec( sh.center ) ? { center: vec( sh.center ) } : {} ),
      ...( num( sh.radius ) !== null ? { radius: sh.radius } : {} ),
      ...( Number.isInteger( sh.referencePointIndex ) ? { referencePointIndex: sh.referencePointIndex } : {} ),
      position
    } );
  }
  return { map, prisms };
}
