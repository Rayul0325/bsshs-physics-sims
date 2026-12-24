// Layout of the 「돌려 보기」 name labels (canvas sprites) of the bsshs-laser scene: a rounded box with one or more centred text lines.
// Pure: the canvas height grows with the number of lines, so no line and no part of the box is ever drawn outside the canvas.
// One line gives the original 512 × 128 canvas (box 28..100, text centre 66).

export const LABEL_CANVAS_WIDTH = 512;
const MARGIN = 28;      // canvas edge to box edge, top and bottom
const BOX_ONE = 72;     // box height for one line
const FIRST = 38;       // box top to the first line's centre

/**
 * @param {number} lineCount - number of text lines (≥ 1)
 * @param {number} size - label font size; the canvas font is 2·size px
 * @returns {{ width: number, height: number, boxTop: number, boxH: number, lineY: number[] }} canvas size, box, line centres (canvas px)
 */
export function labelLayout( lineCount, size ) {
  const n = Math.max( 1, Math.floor( lineCount ) );
  const step = ( 2 * size + 8 ) * 0.82;           // line pitch
  const boxH = BOX_ONE + ( n - 1 ) * step;
  const height = Math.ceil( boxH + 2 * MARGIN );
  const lineY = Array.from( { length: n }, ( _, i ) => MARGIN + FIRST + i * step );
  return { width: LABEL_CANVAS_WIDTH, height, boxTop: MARGIN, boxH, lineY };
}
