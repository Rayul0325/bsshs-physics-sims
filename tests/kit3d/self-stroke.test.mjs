// Hide mode `self` must not change a node's bounds (V12 layout invariance). Scenery counts a non-null stroke in a Path/Rectangle's
// bounds (half the line width on every side) and a null one not, so blanking the stroke to null shrank the node and the PhET layout box
// around it laid it out again: masses-and-springs' SpringHangerNode (stroke "grey", line width 1) sits in a top-aligned HBox and moved by
// half its line width, V12 failed on 25 nodes on each two-spring screen. The kit blanks the stroke to the paint `transparent` instead.
// The node below models exactly that scenery rule; the box models an HBox that places its child's bounds at a fixed left / top.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHider } from '../../kit3d/runtime/sim.mjs';

/** A scenery-like Rectangle: bounds = the rectangle, dilated by lineWidth/2 while the stroke is not null; writes go through setters. */
class StrokedRect {
  constructor( fill, stroke, lineWidth ) {
    this._fill = fill; this._stroke = stroke; this.lineWidth = lineWidth; this.children = []; this.opacity = 1; this.visible = true;
    this.x = 0; this.y = 0; this.w = 200; this.h = 24; this.onBounds = null;
  }
  get fill() { return this._fill; } set fill( v ) { this.setFill( v ); }
  get stroke() { return this._stroke; } set stroke( v ) { this.setStroke( v ); }
  setFill( v ) { this._fill = v; return this; }
  setStroke( v ) { const was = this.bounds; this._stroke = v; if ( this.onBounds && JSON.stringify( was ) !== JSON.stringify( this.bounds ) ) { this.onBounds(); } return this; }
  get bounds() {
    const d = this._stroke !== null && this._stroke !== undefined ? this.lineWidth / 2 : 0;
    return { minX: this.x - d, minY: this.y - d, maxX: this.x + this.w + d, maxY: this.y + this.h + d };
  }
}
/** An HBox-like parent (align top): keeps the child's bounds at left / top by moving it when its bounds change. */
const layoutBox = ( child, left, top ) => {
  const lay = () => { const b = child.bounds; child.x += left - b.minX; child.y += top - b.minY; };
  lay();
  child.onBounds = lay;
};

test( 'KIT self-stroke: hide `self` keeps a stroked node\'s bounds and position (a layout box around it does not move it), the stroke draws nothing, restore gives it back', () => {
  const hanger = new StrokedRect( 'rgb( 180, 180, 180 )', 'grey', 1 );
  layoutBox( hanger, 474.5, 12.5 );
  const before = { x: hanger.x, y: hanger.y, bounds: hanger.bounds };
  const h = makeHider( [ { node: hanger, mode: 'self' } ] );
  h.apply(); h.apply();
  assert.equal( hanger.fill, null, 'fill hidden' );
  assert.equal( hanger.stroke, 'transparent', 'stroke blanked to a paint that draws nothing, not removed' );
  assert.deepEqual( { x: hanger.x, y: hanger.y, bounds: hanger.bounds }, before, 'bounds and position unchanged while hidden' );
  // the sim restyles the stroke while hidden: still blank, still the same bounds; a null stroke the sim writes stays null (its own doing)
  hanger.setStroke( 'black' );
  assert.equal( hanger.stroke, 'transparent' );
  assert.deepEqual( { x: hanger.x, y: hanger.y, bounds: hanger.bounds }, before, 'a sim write while hidden does not move it either' );
  h.restore();
  assert.deepEqual( [ hanger.fill, hanger.stroke ], [ 'rgb( 180, 180, 180 )', 'black' ], 'restore gives the sim\'s last values' );
  assert.deepEqual( { x: hanger.x, y: hanger.y, bounds: hanger.bounds }, before, 'and the position the sim laid out' );
  // a node without a stroke keeps none
  const plain = new StrokedRect( 'red', null, 1 );
  const h2 = makeHider( [ { node: plain, mode: 'self' } ] );
  h2.apply();
  assert.deepEqual( [ plain.fill, plain.stroke ], [ null, null ] );
  h2.restore();
  assert.deepEqual( [ plain.fill, plain.stroke ], [ 'red', null ] );
} );
