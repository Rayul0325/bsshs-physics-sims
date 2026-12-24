// PhET's own lifelike pictures as the paint of the 3D parts. A part keeps its identity exactly as PhET shows it (the lightning
// sign of the high-voltage battery, the extreme resistor's squiggle, the gold coin, the red base of the high-resistance bulb) when
// the picture PhET draws for that very element is projected straight down onto the part's top: the part is built in the picture's
// own content frame, so content (x, -y) of a vertex is the picture pixel above it. Colours are never typed in: they are the pixels
// of PhET's picture (or, for a vector sprite, the paints of PhET's nodes), read at run time.
import { Texture, CanvasTexture, SRGBColorSpace, BufferAttribute, Matrix4 } from 'three';

/** The scenery Image nodes under `content` (depth first), visible ones first. @param {any} content */
export function picturesIn( content ) {
  const out = [];
  const walk = ( n, d ) => { if ( n._image ) { out.push( n ); } if ( d < 6 ) { for ( const c of n.children || [] ) { walk( c, d + 1 ); } } };
  if ( content ) { walk( content, 0 ); }
  return out.sort( ( a, b ) => ( b.visible ? 1 : 0 ) - ( a.visible ? 1 : 0 ) );
}

/** Affine map [a, b, c, d, e, f] from the picture's pixels to `content` coordinates (y down): x' = a x + b y + c, y' = d x + e y + f. */
export function pixelToContent( img, content ) {
  let m = img.matrix.copy();
  for ( let q = img.parent; q && q !== content; q = q.parent ) { m = q.matrix.timesMatrix( m ); }
  return [ m.m00(), m.m01(), m.m02(), m.m10(), m.m11(), m.m12() ];
}

/**
 * The picture as a canvas whose transparent pixels take the colour of the nearest opaque pixel in their column (then row): a top
 * projection paints a part's rounded sides with the picture's edge rows, which must be the part's own edge colour, not the PNG's
 * transparent margin. Null until the image has loaded.
 * @param {HTMLImageElement|HTMLCanvasElement} im
 */
export function bledCanvas( im ) {
  const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
  if ( !w || !h || im.complete === false ) { return null; }
  const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
  const g = c.getContext( '2d', { willReadFrequently: true } );
  g.drawImage( im, 0, 0, w, h );
  const img = g.getImageData( 0, 0, w, h ), d = img.data, solid = i => d[ i * 4 + 3 ] >= 160;
  const copy = ( to, from ) => { for ( let k = 0; k < 3; k++ ) { d[ to * 4 + k ] = d[ from * 4 + k ]; } d[ to * 4 + 3 ] = 255; };
  const filled = new Uint8Array( w );
  for ( let x = 0; x < w; x++ ) {
    let first = -1, last = -1;
    for ( let y = 0; y < h; y++ ) { if ( solid( y * w + x ) ) { if ( first < 0 ) { first = y; } last = y; } }
    if ( first < 0 ) { continue; }
    filled[ x ] = 1;
    let prev = first;
    for ( let y = 0; y < h; y++ ) {
      const i = y * w + x;
      if ( solid( i ) ) { prev = y; d[ i * 4 + 3 ] = 255; continue; }
      // inside a column a gap takes the nearer opaque neighbour, beyond the ends the end pixel
      let next = y; while ( next <= last && !solid( next * w + x ) ) { next++; }
      const src = y < first ? first : y > last ? last : ( next > last || y - prev <= next - y ? prev : next );
      copy( i, src * w + x );
    }
  }
  // columns with no opaque pixel take the nearest filled column
  for ( let x = 0; x < w; x++ ) {
    if ( filled[ x ] ) { continue; }
    let l = x - 1, r = x + 1;
    while ( l >= 0 && !filled[ l ] ) { l--; }
    while ( r < w && !filled[ r ] ) { r++; }
    const src = l < 0 ? r : r >= w ? l : ( x - l <= r - x ? l : r );
    if ( src < 0 || src >= w ) { continue; }
    for ( let y = 0; y < h; y++ ) { copy( y * w + x, y * w + src ); }
  }
  g.putImageData( img, 0, 0 );
  return c;
}

/**
 * Planar UVs from above: every vertex of each mesh (in the frame of `group`, the part's content frame with y up) gets the picture
 * pixel at content (x, -y). @param {any} group @param {any[]} meshes @param {number[]} aff pixelToContent @param {number} w @param {number} h
 */
export function projectPicture( group, meshes, aff, w, h ) {
  const [ a, b, c, d, e, f ] = aff, det = a * e - b * d;
  if ( !det ) { return; }
  const m = new Matrix4(), v = { x: 0, y: 0, z: 0 };
  for ( const mesh of meshes ) {
    m.identity();
    for ( let q = mesh; q && q !== group; q = q.parent ) { q.updateMatrix(); m.premultiply( q.matrix ); }
    const pos = mesh.geometry.attributes.position, uv = new Float32Array( pos.count * 2 ), el = m.elements;
    for ( let i = 0; i < pos.count; i++ ) {
      v.x = pos.getX( i ); v.y = pos.getY( i ); v.z = pos.getZ( i );
      const x = el[ 0 ] * v.x + el[ 4 ] * v.y + el[ 8 ] * v.z + el[ 12 ], y = -( el[ 1 ] * v.x + el[ 5 ] * v.y + el[ 9 ] * v.z + el[ 13 ] );
      const dx = x - c, dy = y - f;
      uv[ 2 * i ] = ( e * dx - b * dy ) / det / w;
      uv[ 2 * i + 1 ] = 1 - ( -d * dx + a * dy ) / det / h;
    }
    mesh.geometry.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
  }
}

/**
 * Textures and painted materials, one per (PhET image, base material), shared by every part showing that image; all disposed with
 * the scene. `warm( base )` gives a painted clone on a placeholder texture so that the shader programs exist before the first part.
 */
export function createPainter() {
  const textures = new Map(), materials = new Map(), extra = [];
  const textureOf = im => {
    if ( textures.has( im ) ) { return textures.get( im ); }
    const c = bledCanvas( im );
    if ( !c ) { return null; }
    const t = new CanvasTexture( c ); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
    textures.set( im, t );
    return t;
  };
  const placeholder = new Texture(); extra.push( placeholder );
  return {
    /** A clone of `base` painted with the PhET image `im` (null until the image has loaded). */
    material( base, im ) {
      const key = `${base.uuid}|${im.src || ''}|${im.width}x${im.height}`;
      if ( materials.has( key ) ) { return materials.get( key ); }
      const t = textureOf( im );
      if ( !t ) { return null; }
      const m = base.clone(); m.map = t; m.color.setRGB( 1, 1, 1 ); m.needsUpdate = true;
      materials.set( key, m );
      return m;
    },
    /** A clone of `base` in the mean colour of the opaque pixels of the PhET image `im` (null until loaded). */
    tint( base, im ) {
      const key = `tint|${base.uuid}|${im.src || ''}|${im.width}x${im.height}`;
      if ( materials.has( key ) ) { return materials.get( key ); }
      const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
      if ( !w || !h || im.complete === false ) { return null; }
      const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
      const g = c.getContext( '2d', { willReadFrequently: true } ); g.drawImage( im, 0, 0 );
      const d = g.getImageData( 0, 0, w, h ).data; let r = 0, gg = 0, b = 0, n = 0;
      for ( let i = 0; i < d.length; i += 4 ) { if ( d[ i + 3 ] >= 200 ) { r += d[ i ]; gg += d[ i + 1 ]; b += d[ i + 2 ]; n++; } }
      if ( !n ) { return null; }
      const m = base.clone(); m.color.setRGB( r / n / 255, gg / n / 255, b / n / 255, SRGBColorSpace );
      materials.set( key, m );
      return m;
    },
    warm( base ) { const m = base.clone(); m.map = placeholder; m.color.setRGB( 1, 1, 1 ); extra.push( m ); return m; },
    dispose() { for ( const t of textures.values() ) { t.dispose(); } for ( const m of materials.values() ) { m.dispose(); } for ( const x of extra ) { x.dispose(); } }
  };
}

/**
 * Paints the meshes `part.paint` (built in the content frame) with the picture PhET shows for this element: the visible scenery
 * Image under the element's content node. Returns true once painted (again when PhET swaps to another picture).
 * @param {any} painter createPainter() @param {any} part { group, paint: Mesh[] } @param {any} content the element's content node
 */
export function paintPart( painter, part, content ) {
  if ( !part.paint || !part.paint.length || !content ) { return false; }
  const img = picturesIn( content ).find( n => n.visible );
  const im = img && img._image;
  if ( !im ) { return false; }
  const aff = pixelToContent( img, content );
  const key = `${im.src ? im.src.length : 0}:${im.src ? im.src.slice( -48 ) : ''}:${aff.map( x => x.toFixed( 3 ) ).join( ',' )}`;
  if ( part.paintKey === key ) { return true; }
  const mats = part.paint.map( o => ( o.userData.tintOnly ? painter.tint : painter.material )( o.userData.paintBase || o.material, im ) );
  if ( mats.some( x => !x ) ) { return false; }
  part.paint.forEach( ( o, i ) => { if ( !o.userData.paintBase ) { o.userData.paintBase = o.material; } o.material = mats[ i ]; } );
  projectPicture( part.group, part.paint.filter( o => !o.userData.tintOnly ), aff, img.imageWidth || im.naturalWidth || im.width, img.imageHeight || im.naturalHeight || im.height );
  part.paintKey = key;
  return true;
}

/**
 * Draws PhET's charge sprite (ChargeNode) into a square canvas filling it: a picture sprite as it is, a vector electron from its own
 * nodes (shaded disc gradient, white minus bar, outline ring) at a resolution fit for a texture. Null if neither is found.
 * @param {any} chargeNode @param {HTMLCanvasElement} canvas
 */
export function drawChargeSprite( chargeNode, canvas ) {
  const g = canvas.getContext( '2d' ), W = canvas.width;
  const img = picturesIn( chargeNode )[ 0 ];
  if ( img && img._image && ( img._image.naturalWidth || img._image.width ) ) {
    g.clearRect( 0, 0, W, W ); g.drawImage( img._image, 0, 0, W, W );
    return true;
  }
  // vector electron: find the shaded disc (a Circle with a gradient fill) and paint it with the same gradient stops
  const all = [];
  const walk = ( n, d ) => { all.push( n ); if ( d < 6 ) { for ( const c of n.children || [] ) { walk( c, d + 1 ); } } };
  walk( chargeNode, 0 );
  const disc = all.find( n => n.fill && n.fill.stops && n.fill.stops.length && n.radius !== undefined );
  if ( !disc ) { return false; }
  const css = c => ( typeof c === 'string' ? c : c && typeof c.toCSS === 'function' ? c.toCSS() : c && c.value !== undefined ? css( c.value ) : null );
  const ring = all.find( n => n !== disc && n.radius !== undefined && n.stroke && !n.fill );
  const R = Math.max( disc.radius, ring ? ring.radius + ( ring.lineWidth || 1 ) / 2 : 0 ), s = W / 2 / R;
  g.clearRect( 0, 0, W, W );
  g.save(); g.translate( W / 2, W / 2 ); g.scale( s, s );
  if ( ring ) { g.fillStyle = css( ring.stroke ) || 'transparent'; g.beginPath(); g.arc( 0, 0, R, 0, Math.PI * 2 ); g.fill(); }
  const f = disc.fill, grad = f.start && f.end && f.startRadius !== undefined
    ? g.createRadialGradient( f.start.x, f.start.y, f.startRadius, f.end.x, f.end.y, f.endRadius )
    : g.createRadialGradient( -disc.radius * 0.3, -disc.radius * 0.3, 0, 0, 0, disc.radius );
  for ( const st of f.stops ) { grad.addColorStop( st.ratio, css( st.color ) ); }
  g.fillStyle = grad; g.beginPath(); g.arc( 0, 0, disc.radius, 0, Math.PI * 2 ); g.fill();
  // the minus bar: every filled rectangle drawn over the disc, at its place relative to the disc
  for ( const n of all ) {
    if ( n._rectWidth === undefined || !n.fill ) { continue; }
    let m = n.matrix.copy();
    for ( let q = n.parent; q && q !== disc.parent; q = q.parent ) { m = q.matrix.timesMatrix( m ); }
    const dm = disc.matrix;
    g.save(); g.translate( -dm.m02(), -dm.m12() ); g.transform( m.m00(), m.m10(), m.m01(), m.m11(), m.m02(), m.m12() );
    g.fillStyle = css( n.fill ); g.fillRect( n._rectX || 0, n._rectY || 0, n._rectWidth, n._rectHeight );
    g.restore();
  }
  g.restore();
  return true;
}

/**
 * Draws a PhET readout panel (its rectangles and texts, as PhET lays them out, in PhET's own colours and fonts) into `canvas` at
 * `scale` canvas px per panel unit, covering the panel's local bounds. Returns the text it drew (a change key), or null.
 * @param {any} panel @param {HTMLCanvasElement} canvas @param {number} scale
 */
export function drawPanel( panel, canvas, scale ) {
  const lb = panel.localBounds;
  if ( !lb || !lb.isFinite() || lb.width <= 0 || lb.height <= 0 ) { return null; }
  const W = Math.max( 4, Math.ceil( lb.width * scale ) ), H = Math.max( 4, Math.ceil( lb.height * scale ) );
  if ( canvas.width !== W || canvas.height !== H ) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext( '2d' );
  const css = c => ( typeof c === 'string' ? c : c && typeof c.toCSS === 'function' ? c.toCSS() : c && c.value !== undefined ? css( c.value ) : null );
  const texts = [];
  g.clearRect( 0, 0, W, H );
  const walk = ( n, m ) => {
    if ( !n.visible ) { return; }
    const t = n.matrix;
    g.setTransform( scale, 0, 0, scale, -lb.minX * scale, -lb.minY * scale );
    g.transform( m[ 0 ], m[ 3 ], m[ 1 ], m[ 4 ], m[ 2 ], m[ 5 ] );
    g.transform( t.m00(), t.m10(), t.m01(), t.m11(), t.m02(), t.m12() );
    if ( n._rectWidth !== undefined ) {
      const r = Math.min( n._cornerXRadius || 0, n._rectWidth / 2, n._rectHeight / 2 );
      g.beginPath();
      if ( r > 0 && g.roundRect ) { g.roundRect( n._rectX, n._rectY, n._rectWidth, n._rectHeight, r ); } else { g.rect( n._rectX, n._rectY, n._rectWidth, n._rectHeight ); }
      const f = css( n.fill ), s = css( n.stroke );
      if ( f ) { g.fillStyle = f; g.fill(); }
      if ( s && n.lineWidth ) { g.lineWidth = n.lineWidth; g.strokeStyle = s; g.stroke(); }
    }
    // scenery generations name a Text's string differently (string / _string, or text / getRenderedText in newer builds)
    const str = typeof n.getFont !== 'function' ? null : typeof n.getRenderedText === 'function' ? n.getRenderedText() : typeof n.string === 'string' ? n.string : typeof n._string === 'string' ? n._string : typeof n.text === 'string' ? n.text : null;
    if ( str !== null && !n.children.length ) {
      const font = typeof n.getFont === 'function' ? n.getFont() : n._font && n._font.toCSS ? n._font.toCSS() : null;
      if ( font ) { g.font = font; }
      g.fillStyle = css( n.fill ) || 'black'; g.textBaseline = 'alphabetic';
      g.fillText( str, 0, 0 ); texts.push( str );
    }
    // the child's frame: this node's matrix after the parent's
    const mm = [ m[ 0 ] * t.m00() + m[ 1 ] * t.m10(), m[ 0 ] * t.m01() + m[ 1 ] * t.m11(), m[ 0 ] * t.m02() + m[ 1 ] * t.m12() + m[ 2 ],
      m[ 3 ] * t.m00() + m[ 4 ] * t.m10(), m[ 3 ] * t.m01() + m[ 4 ] * t.m11(), m[ 3 ] * t.m02() + m[ 4 ] * t.m12() + m[ 5 ] ];
    for ( const c of n.children ) { walk( c, mm ); }
  };
  for ( const c of panel.children ) { walk( c, [ 1, 0, 0, 0, 1, 0 ] ); }
  g.setTransform( 1, 0, 0, 1, 0, 0 );
  return texts.join( '|' );
}
