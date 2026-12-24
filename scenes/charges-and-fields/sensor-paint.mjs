// The E-field sensor's colour, read from PhET's own sensor nodes (ChargesAndFieldsColors electricFieldSensorCircleFill: the first
// Circle under a placed sensor node or the bin's sensor icon) so the 3D ball always wears the 2D sensor's colour, in the default and
// the projector profile. The 2D tree is walked ONCE per node: the circle is cached per node (a WeakMap, so a disposed sensor node is
// not kept alive), and from then on only the circle's fill object is looked at. PhET replaces that object when the profile changes
// (the circle's fill is linked to the profile Property), so an identity change of the fill is exactly "the fill Property changed"
// and only then is the colour re-read (toCSS + parse). No per-frame walk, no per-frame parse. Pure (no DOM, no three.js), so the
// walk count is testable.

/** Is this node a scenery Circle (a radius and a fill)? */
const isFilledCircle = n => !!n && ( typeof n.getRadius === 'function' || typeof n._radius === 'number' ) && !!n.fill;

/** The first filled Circle below `root` (breadth-first, as PhET draws the ring before the labels), or null. */
export function findCircle( root ) {
  const queue = [ root ];
  for ( let i = 0; i < queue.length; i++ ) {
    const n = queue[ i ];
    if ( !n ) { continue; }
    if ( isFilledCircle( n ) ) { return n; }
    for ( const c of n.children || [] ) { queue.push( c ); }
  }
  return null;
}

const unwrap = v => ( v && typeof v === 'object' && typeof v.link === 'function' && 'value' in v ? v.value : v ); // axon Property -> value
/** A scenery paint as a CSS string (Color.toCSS, or the string itself), or null. */
export const paintCss = v => { const u = unwrap( v ); return u && typeof u.toCSS === 'function' ? u.toCSS() : typeof u === 'string' ? u : null; };

/** A scenery node's line width (getLineWidth / lineWidth, 1 = scenery's default when unknown). */
const lineWidthOf = n => { const v = typeof n.getLineWidth === 'function' ? n.getLineWidth() : n.lineWidth; return Number.isFinite( v ) && v >= 0 ? v : 1; };
/** CSS of a paint that draws something (null, 'transparent' or alpha 0 -> null). */
const visibleCss = v => {
  const u = unwrap( v ), css = paintCss( u );
  if ( !css || css === 'transparent' || css === 'none' ) { return null; }
  if ( u && typeof u.a === 'number' && u.a <= 0 ) { return null; }
  const m = /^rgba\([^)]*,\s*([0-9.]+)\s*\)$/.exec( css ); if ( m && Number( m[ 1 ] ) <= 0 ) { return null; }
  return css;
};

/**
 * A sensor-paint tracker. `sync( node )` is called every frame for every sensor node (and the bin's icon); `onPaint( css )` is called
 * only when the colour PhET paints the sensor with differs from the last one reported. `onStroke( css|null, lineWidth )` likewise for
 * the circle's outline (electricFieldSensorCircleStroke: grey in the default profile, black in the projector one; QA round 5: the
 * projector ball lacked PhET's black ring): re-read only when PhET replaces the stroke object or changes the line width; css null =
 * no visible outline (no stroke, a transparent one, or line width 0).
 * @param {{ onPaint: ( css: string ) => void, onStroke?: ( css: string|null, lineWidth: number ) => void }} opts
 * @returns {{ sync: ( node: any ) => void, stats: { walks: number, reads: number }, paint: () => string|null }}
 */
export function makeSensorPaint( { onPaint, onStroke } ) {
  /** @type {WeakMap<any, { circle: any, fill: any, kids: number }>} per node: its circle, the fill object last seen on it */
  const cache = new WeakMap();
  const stats = { walks: 0, reads: 0, strokeReads: 0 };
  let paint = null, stroke;
  const sync = node => {
    if ( !node ) { return; }
    let e = cache.get( node );
    // a node without a circle (none yet) is walked again only when its child count changes
    if ( !e || ( !e.circle && e.kids !== ( node.children || [] ).length ) ) {
      stats.walks++;
      e = { circle: findCircle( node ), fill: undefined, kids: ( node.children || [] ).length };
      cache.set( node, e );
    }
    if ( !e.circle ) { return; }
    if ( onStroke ) {
      const st = e.circle.stroke, lw = lineWidthOf( e.circle );
      if ( st !== e.stroke || lw !== e.lw ) {
        e.stroke = st; e.lw = lw; stats.strokeReads++;
        const css = visibleCss( st ), out = css && lw > 0 ? `${css}|${lw}` : null;
        if ( out !== stroke ) { stroke = out; onStroke( out ? css : null, out ? lw : 0 ); }
      }
    }
    const f = e.circle.fill;
    if ( f === e.fill ) { return; }
    e.fill = f;
    stats.reads++;
    const css = paintCss( f );
    if ( css && css !== paint ) { paint = css; onPaint( css ); }
  };
  return { sync, stats, paint: () => paint, stroke: () => stroke };
}
