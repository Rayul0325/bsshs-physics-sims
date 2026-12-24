// Which point charges the 3D scene draws on each body, and where, for balloons-and-static-electricity.
// Every count and position comes from the PhET model readout (sweater, balloon and wall charge lists, the balloons'
// chargeProperty, the wall's induced minus-charge positions). This module only applies PhET's own display rules
// (BalloonNode, SweaterNode, WallNode of the pinned 1.5 release) to those lists, so that the drawn symbols on a body always
// add up to that body's net charge in the model (charge conservation: what leaves the sweater sits on the balloon).

/**
 * Centre of a drawn charge relative to the model's charge position (layout px). PhET's 2D views draw the sweater and
 * balloon charges with their centre 1 px (BASEConstants.IMAGE_PADDING) right/below `position`; the wall's canvas draws a
 * plus charge centred on `position` and a minus charge 15.5 px right/below its (moving) `positionProperty` (measured on
 * the 2D render: the canvas image of the scaled charge node is drawn from its top-left corner).
 */
export const DRAW_OFFSET = Object.freeze( { body: 1, wallPlus: 0, wallMinus: 15.5 } );

/**
 * The symbols PhET shows on one body for a display mode.
 * @param {'sweater'|'balloon'|'wall'} kind
 * @param {'all'|'none'|'diff'} mode - showChargesProperty: 「모든 전하」, 「전하 없음」, 「전하 차이」
 * @param {{ x: number, y: number }[]} plus - plus charge positions (model)
 * @param {{ x: number, y: number, moved?: boolean }[]} minus - minus charge positions (model); `moved` for the sweater
 * @param {number} [charge] - the balloon's chargeProperty (0 or negative: minus charges picked up from the sweater)
 * @returns {{ x: number, y: number, sign: 1|-1, index: number }[]} drawn centres (layout px of the body's frame) and signs;
 *   `index` is the position in the body's own plus or minus list
 */
export function shownCharges( kind, mode, plus, minus, charge = 0 ) {
  const out = [];
  if ( mode === 'none' ) { return out; }
  const all = mode === 'all';
  const at = ( p, d, sign, index ) => out.push( { x: p.x + d, y: p.y + d, sign, index } );
  if ( kind === 'sweater' ) {
    // SweaterNode: plus i is shown in 「모든 전하」 or when its partner minus has moved to a balloon; minus i only in 「모든 전하」 while still there
    for ( let i = 0; i < plus.length; i++ ) {
      const moved = !!( minus[ i ] && minus[ i ].moved );
      if ( all || moved ) { at( plus[ i ], DRAW_OFFSET.body, 1, i ); }
      if ( all && minus[ i ] && !moved ) { at( minus[ i ], DRAW_OFFSET.body, -1, i ); }
    }
  }
  else if ( kind === 'balloon' ) {
    // BalloonNode: the neutral pairs (first plus.length of each list) only in 「모든 전하」; the picked-up minus charges
    // (list positions plus.length .. plus.length + |charge| - 1) in 「모든 전하」 and 「전하 차이」
    const n = plus.length;
    if ( all ) {
      for ( let i = 0; i < n; i++ ) { at( plus[ i ], DRAW_OFFSET.body, 1, i ); if ( minus[ i ] ) { at( minus[ i ], DRAW_OFFSET.body, -1, i ); } }
    }
    const added = Math.min( Math.max( 0, Math.round( -charge ) ), Math.max( 0, minus.length - n ) );
    for ( let k = 0; k < added; k++ ) { at( minus[ n + k ], DRAW_OFFSET.body, -1, n + k ); }
  }
  else if ( kind === 'wall' ) {
    // WallNode: the canvas of induced charges is drawn only in 「모든 전하」 (the wall itself stays neutral)
    if ( !all ) { return out; }
    for ( let i = 0; i < plus.length; i++ ) { out.push( { x: plus[ i ].x + DRAW_OFFSET.wallPlus, y: plus[ i ].y + DRAW_OFFSET.wallPlus, sign: 1, index: i } ); }
    for ( let i = 0; i < minus.length; i++ ) { out.push( { x: minus[ i ].x + DRAW_OFFSET.wallMinus, y: minus[ i ].y + DRAW_OFFSET.wallMinus, sign: -1, index: i } ); }
  }
  return out;
}
