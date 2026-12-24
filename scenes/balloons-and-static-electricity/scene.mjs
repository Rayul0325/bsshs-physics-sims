// balloons-and-static-electricity as real objects: two rubber balloons on strings, a knitted wool sweater on a hanger, a
// painted wall. World units are layout px of the PhET screen. 「고정」 uses the orthographic camera (truth.json projection), so
// every depth projects exactly onto the 2D layout: the balloons follow their own (hidden) 2D nodes, the charges sit exactly
// at the model's charge positions. Read-only: the scene never writes the model.
//
// Charges: every + and − symbol is one model charge (sweater, balloon and wall charge lists, the balloons' chargeProperty,
// the wall's induced minus-charge positions); which ones are shown follows PhET's display rules (derive.mjs shownCharges).
//
// Depth lanes (z, layout px). PhET lets a balloon go anywhere in the play area, over the sweater and onto the other balloon,
// so the balloons own the front lane: each balloon's mid plane is at z = 0 and its skin reaches |z| <= 67 (+ charge symbols).
// The sweater lies behind it (its front, with its charge symbols, stays below z = -84), the wall stands to the right of the
// play area (x >= 688, the balloons' drag limit) and reaches forward past every balloon. When the two balloons overlap, the
// one PhET draws in front moves forward by just enough (geometry.mjs laneSeparation) and the strings bend around the other balloon.
import {
  Group, Mesh, InstancedMesh, Object3D, Color, Vector2, Vector3, Matrix4, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, ShadowMaterial,
  SphereGeometry, BoxGeometry, CylinderGeometry, PlaneGeometry, LatheGeometry, TubeGeometry, TorusGeometry, BufferGeometry, Float32BufferAttribute,
  CatmullRomCurve3, CanvasTexture, SRGBColorSpace, NoColorSpace, RepeatWrapping, BackSide, DoubleSide, PMREMGenerator, PCFShadowMap, VSMShadowMap,
  BufferAttribute, MathUtils, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { shownCharges, DRAW_OFFSET } from './derive.mjs';
import { BALLOON, balloonProfile, frontDepth, laneSeparation, tetherPoints, stringDepths } from './geometry.mjs';

const FLOOR = 520;            // layout y of the floor (under the navigation bar; the tethers end at y = 504)
const ANCHOR = { x: 470, y: 504 }; // PhET's tether anchor (yellow start x + 30, layout bottom), shared by both balloons
const CHARGE_R = 7.5;         // charge symbol radius (PhET: 8 px circle)
const CHARGE_LIFT = 2;        // centre of a symbol above the skin / fabric / plaster
const CHARGE_TOP = CHARGE_R + CHARGE_LIFT + 1.5; // height of a symbol (with its sign bar) above the surface it sits on
const LANE_MARGIN = 12;       // clearance between balloons (covers the symbols on the skin)
const SWEATER = { z: -118, puff: 13, fold: 3, edge: 22 }; // mid plane, front/back bulge, fold amplitude, rounding distance
const SWEATER_FRONT_MAX = SWEATER.z + SWEATER.puff + SWEATER.fold; // -102: + symbols reach -102 + 11 = -91 < -67 - 12 (balloon back + margin)
const STRING_FLOOR = -84;     // a string never goes deeper than this (the sweater's symbols stay below -91)
const WALL = { x: 688, right: 1500, top: -3000, back: -420, front: 250 }; // the front stays ahead of a forward balloon (z <= 2 * 79 + 67 + 11)
const RAIL = { y: -26, r: 3.5, x0: 6 };
const STRING_R = 0.8, STRING_N = 64;
const L = ( x, y, z = 0 ) => new Vector3( x, -y, z );

const hex = c => `#${c.getHexString()}`;
const withAlpha = ( c, a ) => `rgba(${Math.round( c.r * 255 )}, ${Math.round( c.g * 255 )}, ${Math.round( c.b * 255 )}, ${a})`;
function lcg( seed ) { let s = seed >>> 0; return () => ( ( s = ( s * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 ); }

export default {
  create( kit ) {
    const T = kit.tokens;
    const C = s => new Color( s );
    const col = {
      positive: C( T.physics.positive ), negative: C( T.physics.negative ), yellow: C( T.physics.light ), green: C( T.physics.forceA ),
      wool: C( T.physics.neutron ), metal: C( T.scene.material.metal.color ), plastic: C( T.scene.material.plastic.color ), rubber: C( T.scene.material.rubber.color ),
      wood: C( T.physics.insulator ), surface: C( T.surface ), text: C( T.text ), top: C( T.scene.backdrop.top ), bottom: C( T.scene.backdrop.bottom ), floor: C( T.scene.backdrop.floor )
    };
    const disposables = [];
    const own = o => { disposables.push( o ); return o; };
    const canvasTexture = ( w, h, draw, color = true ) => {
      const c = document.createElement( 'canvas' ); c.width = w; c.height = h;
      draw( c.getContext( '2d' ), w, h );
      const t = own( new CanvasTexture( c ) ); t.colorSpace = color ? SRGBColorSpace : NoColorSpace; t.anisotropy = 4;
      return t;
    };

    // ---- reflections and light rig (restored in dispose) ---------------------------------------------------------------
    const renderer = kit.renderer, scene3 = kit.scene, lights = kit.lights;
    let envTarget = null;
    const rig = [];
    if ( renderer && scene3 && lights ) {
      const pm = new PMREMGenerator( renderer );
      envTarget = pm.fromScene( new RoomEnvironment(), 0.04 );
      scene3.environment = envTarget.texture;
      scene3.environmentIntensity = 0.5;
      pm.dispose();
      renderer.shadowMap.type = VSMShadowMap;
      renderer.shadowMap.needsUpdate = true;
      const { ambient, key, fill } = lights;
      for ( const l of [ ambient, key, fill ] ) { rig.push( [ l, l.intensity, l.position.clone() ] ); }
      ambient.intensity *= 0.35; fill.intensity *= 0.5; key.intensity *= 0.9;
      key.position.set( -0.35, 0.55, 1 ).multiplyScalar( 600 ); key.shadow.radius = 8; key.shadow.blurSamples = 16; key.shadow.bias = -0.0004;
    }

    // ---- materials -----------------------------------------------------------------------------------------------------
    // Balloon and charge colours are PhET's own, read at run time from the pictures PhET draws (the legend: the balloon icons
    // in the control panel and the charge symbols use the same pictures): the median colour of the opaque pixels of the
    // balloon image (PhET draws it 85 % opaque, alpha 217) and of the charge symbol without its white sign bar. Tokens only if a
    // picture cannot be read.
    // COLOUR-FROM-PICTURE RULE (the same at the three pixel/paint samplers: here, energy-skate-park-basics figure.mjs characterLook,
    // build-an-atom scene.mjs sphereMean): a pixel counts when it is opaque, alpha >= 200 (PhET's 85 %-opaque balloon picture is
    // alpha 217 and must pass; antialiased edges are below), and it is not outline ink, luma 0.3 r + 0.59 g + 0.11 b < 40. A white
    // highlight is dropped (min channel > 215) only where the picture has one that is not the object's colour: the charge symbols'
    // sign bar and the balloons' glare here; a white garment on a figure must stay. The statistic is the sampler's own (median here).
    const imageOf = n => { if ( !n ) { return null; } if ( n.image ) { return n.image; } for ( const c of n.children || [] ) { const i = imageOf( c ); if ( i ) { return i; } } return null; };
    const pictureColor = ( nodeId, fallback ) => {
      try {
        const img = imageOf( kit.node( nodeId ) );
        const w = img && ( img.naturalWidth || img.width ), h = img && ( img.naturalHeight || img.height );
        if ( !w || !h ) { return fallback; }
        const N = 64, cv = document.createElement( 'canvas' ); cv.width = N; cv.height = N;
        const g = cv.getContext( '2d' ); g.drawImage( img, 0, 0, N, N );
        const px = g.getImageData( 0, 0, N, N ).data, ch = [ [], [], [] ];
        for ( let k = 0; k < px.length; k += 4 ) {
          const r = px[ k ], g = px[ k + 1 ], b = px[ k + 2 ];
          if ( px[ k + 3 ] < 200 || 0.3 * r + 0.59 * g + 0.11 * b < 40 || Math.min( r, g, b ) > 215 ) { continue; } // edges, outline ink, white sign bar / glare
          for ( let c = 0; c < 3; c++ ) { ch[ c ].push( px[ k + c ] ); }
        }
        if ( ch[ 0 ].length < 20 ) { return fallback; }
        const med = a => { a.sort( ( x, y ) => x - y ); return a[ a.length >> 1 ] / 255; };
        return new Color().setRGB( med( ch[ 0 ] ), med( ch[ 1 ] ), med( ch[ 2 ] ), SRGBColorSpace );
      }
      catch ( e ) { return fallback; }
    };
    const phetColor = {
      yellow: pictureColor( 'yellowImage', col.yellow ), green: pictureColor( 'greenImage', col.green ),
      plus: pictureColor( 'sweaterPlus0', col.positive ), minus: pictureColor( 'sweaterMinus0', col.negative )
    };
    const phys = ( color, o ) => own( new MeshPhysicalMaterial( { color, ...o } ) );
    const mat = {
      yellow: phys( phetColor.yellow, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.3, sheenColor: col.surface, envMapIntensity: 0.9 } ),
      green: phys( phetColor.green, { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.3, sheenColor: col.surface, envMapIntensity: 0.9 } ),
      plus: phys( phetColor.plus, { roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.8 } ),
      minus: phys( phetColor.minus, { roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.8 } ),
      sign: own( new MeshStandardMaterial( { color: col.surface, roughness: 0.35, emissive: col.surface, emissiveIntensity: 0.25 } ) ),
      string: own( new MeshStandardMaterial( { color: col.text.clone().lerp( col.rubber, 0.5 ), roughness: 0.7 } ) ),
      chrome: phys( col.metal, { metalness: 1, roughness: 0.22, envMapIntensity: 1.1 } ),
      weight: phys( col.rubber, { roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 } ),
      skirting: phys( col.wood.clone().lerp( col.surface, 0.55 ), { roughness: 0.45, clearcoat: 0.4 } )
    };
    const shadowed = ( m, cast = true, recv = true ) => { m.castShadow = cast; m.receiveShadow = recv; return m; };
    const mesh = ( geo, m, parent, pos ) => { const o = shadowed( new Mesh( own( geo ), m ) ); if ( pos ) { o.position.copy( pos ); } parent.add( o ); return o; };
    const yUp = parent => { const g = new Group(); g.scale.y = -1; parent.add( g ); return g; }; // the followed frames have y down; build with y up

    // ---- layout stage and studio -------------------------------------------------------------------------------------
    const layRoot = new Group(); kit.follow( layRoot, 'view' );
    const S = yUp( layRoot );
    const sky = new Mesh( own( new SphereGeometry( 3500, 32, 24 ) ), own( new MeshBasicMaterial( { side: BackSide, vertexColors: true, toneMapped: false, depthWrite: false } ) ) );
    {
      const p = sky.geometry.attributes.position, colors = new Float32Array( p.count * 3 ), tmp = new Color();
      for ( let i = 0; i < p.count; i++ ) { const t = MathUtils.clamp( 0.5 - p.getY( i ) / 3500, 0, 1 ); tmp.copy( col.top ).lerp( col.bottom, t ); colors.set( [ tmp.r, tmp.g, tmp.b ], i * 3 ); }
      sky.geometry.setAttribute( 'color', new BufferAttribute( colors, 3 ) );
    }
    sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.noPick = true; kit.add( sky );
    const floor = new Mesh( own( new PlaneGeometry( 3200, 1600 ) ), own( new ShadowMaterial( { color: col.text, opacity: 0.16 } ) ) );
    floor.rotation.x = -Math.PI / 2; floor.position.copy( L( 420, FLOOR, -200 ) ); floor.receiveShadow = true; floor.userData.noPick = true; S.add( floor );
    const poolTexture = canvasTexture( 256, 256, ( g, w, h ) => {
      const gr = g.createRadialGradient( w / 2, h / 2, 0, w / 2, h / 2, w / 2 );
      gr.addColorStop( 0, withAlpha( col.floor, 0.95 ) ); gr.addColorStop( 0.55, withAlpha( col.floor, 0.55 ) ); gr.addColorStop( 1, withAlpha( col.floor, 0 ) );
      g.fillStyle = gr; g.fillRect( 0, 0, w, h );
    } );
    const pool = new Mesh( own( new PlaneGeometry( 2000, 1200 ) ), own( new MeshBasicMaterial( { map: poolTexture, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, depthTest: false, depthWrite: false, toneMapped: false } ) ) );
    pool.rotation.x = -Math.PI / 2; pool.position.copy( L( 400, FLOOR + 0.5, -150 ) ); pool.renderOrder = -8; pool.userData.noPick = true; S.add( pool );

    // ---- charge symbols: glossy beads with a white sign bar (instanced; one set per body) ---------------------------
    const beadGeo = own( new SphereGeometry( CHARGE_R, 12, 8 ) );
    const barGeo = own( new BoxGeometry( 10.5, 2.2, 3 ) );
    const m4 = new Matrix4(), rotZ = new Matrix4().makeRotationZ( Math.PI / 2 ), tmpM = new Matrix4();
    function chargeLayer( parent, max ) {
      const plus = new InstancedMesh( beadGeo, mat.plus, max ), minus = new InstancedMesh( beadGeo, mat.minus, max ), bars = new InstancedMesh( barGeo, mat.sign, 2 * max );
      for ( const m of [ plus, minus, bars ] ) { m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; parent.add( m ); }
      return {
        /** @param {{x:number,y:number,sign:number}[]} list - drawn centres (y down) @param {(x:number,y:number)=>number} zOf - surface depth there */
        set( list, zOf ) {
          let np = 0, nm = 0, nb = 0;
          for ( const c of list ) {
            const z = zOf( c.x, c.y ) + CHARGE_LIFT;
            m4.makeTranslation( c.x, -c.y, z );
            if ( c.sign > 0 ) { plus.setMatrixAt( np++, m4 ); } else { minus.setMatrixAt( nm++, m4 ); }
            m4.makeTranslation( c.x, -c.y, z + CHARGE_R - 0.6 );
            bars.setMatrixAt( nb++, m4 );
            if ( c.sign > 0 ) { tmpM.multiplyMatrices( m4, rotZ ); bars.setMatrixAt( nb++, tmpM ); }
          }
          plus.count = np; minus.count = nm; bars.count = nb;
          for ( const m of [ plus, minus, bars ] ) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
        }
      };
    }

    // ---- sweater: knitted wool on a puffed, folded sheet. PhET's own sweater picture gives the outline (its alpha) and the
    // seams (its dark ink lines: the sleeves, cuffs, hem and collar puff up separately, with a crease between them); the
    // picture's colours are not used, only its brightness as shading and stitch relief --------------------------------------
    const sweaterNode = kit.node( 'sweaterImage' );
    const sb = sweaterNode.bounds; // view (layout) coordinates: x 25..330, y 20..405
    const sweater = new Group(); sweater.name = 'sweater'; S.add( sweater );
    const DC = 1.5;               // distance grid cell (layout px): fine enough to see a 1 px seam line
    const dw = Math.ceil( sb.width / DC ) + 1, dh = Math.ceil( sb.height / DC ) + 1;
    const solid = new Uint8Array( dw * dh ), inside = new Uint8Array( dw * dh );
    const img = sweaterNode.image;
    const iw = sweaterNode.imageWidth || ( img && img.width ) || 1, ih = sweaterNode.imageHeight || ( img && img.height ) || 1;
    const maskCanvas = document.createElement( 'canvas' ); maskCanvas.width = iw; maskCanvas.height = ih;
    const shadeCanvas = document.createElement( 'canvas' ); shadeCanvas.width = iw; shadeCanvas.height = ih;
    {
      const g = maskCanvas.getContext( '2d' );
      if ( img && iw > 1 ) {
        g.drawImage( img, 0, 0 );
        const data = g.getImageData( 0, 0, iw, ih ), px = data.data, lum = new Float32Array( iw * ih );
        for ( let k = 0, q = 0; k < px.length; k += 4, q++ ) { lum[ q ] = ( 0.2126 * px[ k ] + 0.7152 * px[ k + 1 ] + 0.0722 * px[ k + 2 ] ) / 255; }
        const shade = shadeCanvas.getContext( '2d' ).createImageData( iw, ih );
        for ( let k = 0, q = 0; k < px.length; k += 4, q++ ) {
          const a = px[ k + 3 ], v = Math.round( 255 * ( 0.66 + 0.34 * Math.min( 1, lum[ q ] * 1.15 ) ) ); // ink lines become soft creases, not drawn lines
          shade.data[ k ] = shade.data[ k + 1 ] = shade.data[ k + 2 ] = v; shade.data[ k + 3 ] = 255;
          px[ k ] = px[ k + 1 ] = px[ k + 2 ] = a; px[ k + 3 ] = 255; // the mask texture: white where the picture is opaque
        }
        g.putImageData( data, 0, 0 );
        shadeCanvas.getContext( '2d' ).putImageData( shade, 0, 0 );
        const sx = iw / sb.width, sy = ih / sb.height;
        for ( let j = 0; j < dh; j++ ) {
          for ( let i = 0; i < dw; i++ ) {
            // darkest pixel of the cell's footprint: a thin ink line inside the cell still counts as a seam
            const u0 = Math.floor( ( i - 0.5 ) * DC * sx ), v0 = Math.floor( ( j - 0.5 ) * DC * sy );
            let a = 0, dark = 1;
            for ( let v = Math.max( 0, v0 ); v <= Math.min( ih - 1, v0 + Math.ceil( DC * sy ) ); v++ ) {
              for ( let u = Math.max( 0, u0 ); u <= Math.min( iw - 1, u0 + Math.ceil( DC * sx ) ); u++ ) { const q = v * iw + u; a = Math.max( a, px[ q * 4 ] ); if ( px[ q * 4 ] > 127 ) { dark = Math.min( dark, lum[ q ] ); } }
            }
            solid[ j * dw + i ] = a > 127 ? 1 : 0;
            inside[ j * dw + i ] = a > 127 && dark > 0.2 ? 1 : 0;
          }
        }
      }
    }
    // chamfer distance (layout px) from each grid point to an outline or a seam
    const dist = new Float32Array( dw * dh );
    for ( let k = 0; k < dist.length; k++ ) { dist[ k ] = inside[ k ] ? 1e6 : 0; }
    for ( let pass = 0; pass < 2; pass++ ) {
      const fwd = pass === 0;
      for ( let jj = 0; jj < dh; jj++ ) {
        const j = fwd ? jj : dh - 1 - jj;
        for ( let ii = 0; ii < dw; ii++ ) {
          const i = fwd ? ii : dw - 1 - ii, k = j * dw + i;
          if ( !dist[ k ] ) { continue; }
          for ( const [ di, dj, w ] of fwd ? [ [ -1, 0, 1 ], [ 0, -1, 1 ], [ -1, -1, 1.4142 ], [ 1, -1, 1.4142 ] ] : [ [ 1, 0, 1 ], [ 0, 1, 1 ], [ 1, 1, 1.4142 ], [ -1, 1, 1.4142 ] ] ) {
            const a = i + di, b = j + dj;
            const nd = a < 0 || b < 0 || a >= dw || b >= dh ? w * DC : dist[ b * dw + a ] + w * DC;
            if ( nd < dist[ k ] ) { dist[ k ] = nd; }
          }
        }
      }
    }
    const distAt = ( x, y ) => {
      const fx = MathUtils.clamp( ( x - sb.minX ) / DC, 0, dw - 1.001 ), fy = MathUtils.clamp( ( y - sb.minY ) / DC, 0, dh - 1.001 );
      const i = Math.floor( fx ), j = Math.floor( fy ), a = fx - i, b = fy - j;
      return ( dist[ j * dw + i ] * ( 1 - a ) + dist[ j * dw + i + 1 ] * a ) * ( 1 - b ) + ( dist[ ( j + 1 ) * dw + i ] * ( 1 - a ) + dist[ ( j + 1 ) * dw + i + 1 ] * a ) * b;
    };
    const solidAt = ( x, y ) => { const i = Math.round( ( x - sb.minX ) / DC ), j = Math.round( ( y - sb.minY ) / DC ); return i >= 0 && j >= 0 && i < dw && j < dh && solid[ j * dw + i ] === 1; };
    const ease = d => Math.sqrt( Math.min( 1, d / SWEATER.edge ) );
    const foldAt = ( x, y ) => SWEATER.fold * ( 0.6 * Math.sin( x / 15 + 1.4 * Math.sin( y / 47 ) ) + 0.4 * Math.sin( y / 23 + x / 61 ) );
    const surfaceAt = ( x, y, side ) => { const e = ease( distAt( x, y ) ); return SWEATER.z + side * ( SWEATER.puff * e + ( side > 0 ? foldAt( x, y ) * e : 0 ) ); };
    /** depth of the sweater's front at layout ( x, y ) */
    const sweaterFront = ( x, y ) => surfaceAt( x, y, 1 );
    {
      const maskTex = own( new CanvasTexture( maskCanvas ) ); maskTex.colorSpace = NoColorSpace;
      // stockinette knit: rows of V stitches (two slanted loops each), shaded; baked over the whole sweater with the seam shading
      const STITCH = { w: 5.5 * iw / sb.width, h: 6 * ih / sb.height }; // picture px per stitch (about 5.5 x 6 layout px)
      const tile = ( bump ) => {
        const c = document.createElement( 'canvas' ); c.width = Math.round( STITCH.w * 4 ); c.height = Math.round( STITCH.h * 4 );
        const g = c.getContext( '2d' ), w = c.width, h = c.height, sw = w / 4, sh = h / 4;
        g.fillStyle = hex( col.surface.clone().lerp( col.text, bump ? 0.9 : 0.4 ) ); g.fillRect( 0, 0, w, h );
        for ( let r = -1; r <= 4; r++ ) {
          for ( let cc = 0; cc < 4; cc++ ) {
            for ( const side of [ -1, 1 ] ) {
              const cx = cc * sw + sw / 2 + side * sw * 0.21, cy = r * sh + sh * 0.5;
              g.save(); g.translate( cx, cy ); g.rotate( side * 0.55 );
              const gr = g.createRadialGradient( 0, -sh * 0.12, 0, 0, 0, sh * 0.66 );
              gr.addColorStop( 0, hex( col.surface ) ); gr.addColorStop( 0.6, hex( col.surface.clone().lerp( col.text, bump ? 0.4 : 0.1 ) ) ); gr.addColorStop( 1, hex( col.surface.clone().lerp( col.text, bump ? 0.9 : 0.4 ) ) );
              g.fillStyle = gr; g.beginPath(); g.ellipse( 0, 0, sw * 0.28, sh * 0.66, 0, 0, Math.PI * 2 ); g.fill(); g.restore();
            }
          }
        }
        return c;
      };
      const bake = bump => canvasTexture( iw, ih, g => {
        g.fillStyle = g.createPattern( tile( bump ), 'repeat' ); g.fillRect( 0, 0, iw, ih );
        const rnd = lcg( bump ? 7 : 3 ); // fibre fuzz
        for ( let k = 0; k < 9000; k++ ) { g.fillStyle = withAlpha( rnd() < 0.5 ? col.surface : col.text, 0.05 + 0.06 * rnd() ); g.fillRect( rnd() * iw, rnd() * ih, 1, 1 + 3 * rnd() ); }
        g.globalCompositeOperation = 'multiply'; g.filter = bump ? 'blur(1px)' : 'blur(0.6px)'; g.drawImage( shadeCanvas, 0, 0 ); // seams and cuff texture
      }, !bump );
      const woolColor = col.wool.clone().lerp( col.surface, 0.4 );
      const woolMat = phys( woolColor, { map: bake( false ), bumpMap: bake( true ), bumpScale: 2.4, roughness: 0.95, sheen: 0.7, sheenRoughness: 0.6, sheenColor: col.surface, alphaMap: maskTex, alphaTest: 0.5, side: DoubleSide, envMapIntensity: 0.35 } );
      // front and back sheets on a 3 px grid over the picture; they meet at the outline (bulge 0 there)
      const CELL = 3, gw = Math.ceil( sb.width / CELL ) + 1, gh = Math.ceil( sb.height / CELL ) + 1;
      const near = ( x, y ) => { for ( let b = -1; b <= 1; b++ ) { for ( let a = -1; a <= 1; a++ ) { if ( solidAt( x + a * CELL, y + b * CELL ) ) { return true; } } } return false; };
      for ( const side of [ 1, -1 ] ) {
        const pos = [], uv = [], idx = [], map = new Int32Array( gw * gh ).fill( -1 );
        const vert = ( i, j ) => {
          const k = j * gw + i;
          if ( map[ k ] < 0 ) {
            const x = sb.minX + Math.min( i * CELL, sb.width ), y = sb.minY + Math.min( j * CELL, sb.height );
            map[ k ] = pos.length / 3; pos.push( x, -y, surfaceAt( x, y, side ) ); uv.push( ( x - sb.minX ) / sb.width, 1 - ( y - sb.minY ) / sb.height );
          }
          return map[ k ];
        };
        for ( let j = 0; j < gh - 1; j++ ) {
          for ( let i = 0; i < gw - 1; i++ ) {
            const x = sb.minX + ( i + 0.5 ) * CELL, y = sb.minY + ( j + 0.5 ) * CELL;
            if ( !near( x, y ) ) { continue; }
            const a = vert( i, j ), b = vert( i + 1, j ), c = vert( i, j + 1 ), d = vert( i + 1, j + 1 );
            if ( side > 0 ) { idx.push( a, c, b, b, c, d ); } else { idx.push( a, b, c, b, d, c ); }
          }
        }
        const geo = own( new BufferGeometry() );
        geo.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) ); geo.setAttribute( 'uv', new Float32BufferAttribute( uv, 2 ) ); geo.setIndex( idx );
        geo.computeVertexNormals();
        const sheet = shadowed( new Mesh( geo, woolMat ) ); sheet.name = side > 0 ? 'sweaterFront' : 'sweaterBack';
        sweater.add( sheet );
      }
    }
    const sweaterCharges = chargeLayer( sweater, 120 );
    // hanger: a chrome hook from inside the collar over a coat rail fixed to the wall
    {
      const hx = ( sb.minX + sb.maxX ) / 2 + 0.5;
      let topY = sb.maxY;
      for ( let y = sb.minY; y < sb.maxY; y += 1 ) { if ( solidAt( hx, y ) ) { topY = y; break; } }
      const zc = SWEATER.z, rr = RAIL.r + 1.35; // the hook wire (radius 1.3) rests on the rail
      // straight up from inside the collar to the front of the rail, then an arc around the rail's centre (over the top, down the back)
      const hook = [];
      for ( let i = 0; i <= 12; i++ ) { const t = i / 12; hook.push( L( hx, topY + 14 + ( RAIL.y - topY - 14 ) * t, zc + rr * t * t ) ); }
      for ( let i = 1; i <= 30; i++ ) { const a = i / 30 * 3.6; hook.push( L( hx, RAIL.y - rr * Math.sin( a ), zc + rr * Math.cos( a ) ) ); }
      mesh( new TubeGeometry( new CatmullRomCurve3( hook ), 120, 1.3, 10 ), mat.chrome, sweater );
      const railLen = WALL.x - RAIL.x0;
      const rail = mesh( new CylinderGeometry( RAIL.r, RAIL.r, railLen, 20 ), mat.chrome, S, L( RAIL.x0 + railLen / 2, RAIL.y, zc ) ); rail.rotation.z = Math.PI / 2;
      mesh( new SphereGeometry( RAIL.r + 1.2, 16, 12 ), mat.chrome, S, L( RAIL.x0, RAIL.y, zc ) );
      // the rail's free end stands on a floor pole (a garment rack): nothing hangs in the air unsupported
      mesh( new CylinderGeometry( RAIL.r, RAIL.r, FLOOR - RAIL.y, 20 ), mat.chrome, S, L( RAIL.x0, ( FLOOR + RAIL.y ) / 2, zc ) );
      mesh( new CylinderGeometry( 20, 23, 5, 40 ), mat.weight, S, L( RAIL.x0, FLOOR - 2.5, zc ) );
      const flange = mesh( new CylinderGeometry( 9, 9, 3, 24 ), mat.chrome, S, L( WALL.x - 1.5, RAIL.y, zc ) ); flange.rotation.z = Math.PI / 2;
    }

    // ---- wall: painted plaster, standing right of the play area, its induced charges on its front ---------------------------
    const wall = new Group(); wall.name = 'wall'; S.add( wall );
    {
      const plaster = canvasTexture( 256, 256, ( g, w, h ) => {
        g.fillStyle = withAlpha( col.text, 1 ); g.fillRect( 0, 0, w, h );
        const rnd = lcg( 11 );
        for ( let k = 0; k < 2600; k++ ) { const a = 0.05 + 0.12 * rnd(); g.fillStyle = withAlpha( col.surface, a ); g.beginPath(); g.arc( rnd() * w, rnd() * h, 0.6 + 2.4 * rnd(), 0, Math.PI * 2 ); g.fill(); }
      }, false );
      plaster.wrapS = plaster.wrapT = RepeatWrapping; plaster.repeat.set( 4, 6 );
      const paint = phys( col.plastic.clone().lerp( col.wool, 0.12 ), { roughness: 0.82, bumpMap: plaster, bumpScale: 0.8, envMapIntensity: 0.35 } );
      const W = WALL.right - WALL.x, H = FLOOR - WALL.top, D = WALL.front - WALL.back;
      mesh( new BoxGeometry( W, H, D ), paint, wall, L( WALL.x + W / 2, WALL.top + H / 2, WALL.back + D / 2 ) );
      // skirting board along the front and the left face (below the play area: y > 504)
      mesh( new BoxGeometry( W + 4, 14, 4 ), mat.skirting, wall, L( WALL.x - 2 + W / 2, FLOOR - 7, WALL.front + 2 ) );
      mesh( new BoxGeometry( 4, 14, D ), mat.skirting, wall, L( WALL.x - 2, FLOOR - 7, WALL.back + D / 2 ) );
    }
    const wallCharges = chargeLayer( wall, 120 );

    // ---- balloons: latex body of revolution with a neck and a tied knot, charges on the skin -------------------------------
    const profile = balloonProfile( 96 ).map( ( [ r, y ] ) => new Vector2( r, -y ) );
    const bodyGeo = own( new LatheGeometry( profile.slice().reverse(), 48 ) );
    bodyGeo.translate( BALLOON.cx, 0, 0 );
    const balloons = {};
    for ( const [ name, nodeId, layerId, m ] of [ [ 'yellow', 'yellowBalloon', 'yellowLayer', mat.yellow ], [ 'green', 'greenBalloon', 'greenLayer', mat.green ] ] ) {
      const root = new Group(); root.name = `${name}Balloon`; kit.follow( root, nodeId );
      const lane = new Group(); root.add( lane );
      const body = yUp( lane );
      const skin = shadowed( new Mesh( bodyGeo, m ) ); body.add( skin );
      const charges = chargeLayer( body, 70 );
      const nb = kit.node( nodeId ).localBounds;
      balloons[ name ] = { root, lane, body, charges, layer: kit.node( layerId ), center: [ nb.centerX, nb.centerY, 0 ], key: '', z: 0, net: 0, drawn: new Set() };
    }
    // the plus / minus lists are fixed per balloon (positions in the balloon's frame); read once
    for ( const name of [ 'yellow', 'green' ] ) {
      const b = balloons[ name ];
      b.plus = ( kit.read( `${name}Plus` ) || [] ).map( c => c.position );
      b.minus = ( kit.read( `${name}Minus` ) || [] ).map( c => c.position );
    }
    const skinDepth = ( x, y ) => frontDepth( x, y );

    // ---- strings and the weight they are tied to ---------------------------------------------------------------------
    const strings = new Group(); strings.name = 'strings'; S.add( strings );
    mesh( new CylinderGeometry( 9, 10.5, FLOOR - ANCHOR.y - 2, 28 ), mat.weight, strings, L( ANCHOR.x, ( FLOOR + ANCHOR.y + 2 ) / 2, 0 ) );
    mesh( new TorusGeometry( 3, 1, 8, 20 ), mat.chrome, strings, L( ANCHOR.x, ANCHOR.y + 1, 0 ) );
    const makeString = () => {
      const geo = own( new BufferGeometry() ), n = STRING_N + 2, radial = 6;
      const posArr = new Float32Array( n * radial * 3 ), idx = [];
      for ( let i = 0; i < n - 1; i++ ) { for ( let r = 0; r < radial; r++ ) { const a = i * radial + r, b = i * radial + ( r + 1 ) % radial, c = a + radial, d = b + radial; idx.push( a, c, b, b, c, d ); } }
      geo.setAttribute( 'position', new Float32BufferAttribute( posArr, 3 ) ); geo.setIndex( idx );
      const s = shadowed( new Mesh( geo, mat.string ), true, false ); s.frustumCulled = false; s.userData.noPick = true; strings.add( s );
      return { mesh: s, geo, n, radial, key: '' };
    };
    for ( const name of [ 'yellow', 'green' ] ) { balloons[ name ].string = makeString(); }
    const tmpA = new Vector3(), tmpB = new Vector3(), tmpN = new Vector3(), tmpU = new Vector3(), up = new Vector3( 0, 0, 1 );
    /** Rebuild a string tube through layout points with depths (anchor first, a short tail into the weight). */
    function setString( s, pts, zs ) {
      const P = [ L( ANCHOR.x, ANCHOR.y + 4, 0 ), ...pts.map( ( p, i ) => L( p.x, p.y, zs[ i ] ) ) ];
      const arr = s.geo.attributes.position.array;
      for ( let i = 0; i < P.length; i++ ) {
        const a = P[ Math.max( 0, i - 1 ) ], b = P[ Math.min( P.length - 1, i + 1 ) ];
        tmpA.subVectors( b, a ).normalize();
        tmpN.crossVectors( tmpA, up ); if ( tmpN.lengthSq() < 1e-6 ) { tmpN.set( 1, 0, 0 ); } tmpN.normalize();
        tmpU.crossVectors( tmpA, tmpN ).normalize();
        for ( let r = 0; r < s.radial; r++ ) {
          const ang = r / s.radial * Math.PI * 2;
          tmpB.copy( P[ i ] ).addScaledVector( tmpN, Math.cos( ang ) * STRING_R ).addScaledVector( tmpU, Math.sin( ang ) * STRING_R );
          arr.set( [ tmpB.x, tmpB.y, tmpB.z ], ( i * s.radial + r ) * 3 );
        }
      }
      s.geo.attributes.position.needsUpdate = true; s.geo.computeVertexNormals(); s.geo.computeBoundingSphere();
    }

    // ---- registered objects (V13 rows) ---------------------------------------------------------------------------------
    const marker = parent => { const o = new Object3D(); parent.add( o ); return o; };
    const yAdd0 = marker( balloons.yellow.body ), swMinus0 = marker( sweater ), swPlus0 = marker( sweater );
    kit.register( 'yellowBalloon', balloons.yellow.root, { anchor: balloons.yellow.center, draggable: true, node: 'yellowBalloon', value: () => balloons.yellow.net } );
    kit.register( 'greenBalloon', balloons.green.root, { anchor: balloons.green.center, draggable: true, node: 'greenBalloon', value: () => balloons.green.net } );
    kit.register( 'greenBalloonOn', balloons.green.root, { anchor: balloons.green.center } );
    kit.register( 'wallOn', wall, { anchor: [ WALL.x + 40, -252, WALL.front ] } );
    kit.register( 'greenStringOn', balloons.green.string.mesh, { anchor: [ ANCHOR.x, -ANCHOR.y, 0 ] } );
    kit.register( 'yellowAdded0', yAdd0 ); kit.register( 'yellowAdded0On', yAdd0 );
    kit.register( 'sweaterMinus0', swMinus0 ); kit.register( 'sweaterMinus0On', swMinus0 ); kit.register( 'sweaterPlus0On', swPlus0 );

    // ---- per frame -----------------------------------------------------------------------------------------------------
    let swKey = '', wallKey = '';
    /** A V13 marker sits where its charge is drawn (always placed, so its position is comparable), visible only while drawn. */
    const putMarker = ( o, p, drawn, zOf ) => { const x = p.x + DRAW_OFFSET.body, y = p.y + DRAW_OFFSET.body; o.visible = drawn; o.position.set( x, -y, zOf( x, y ) + CHARGE_LIFT ); };

    return {
      update( k ) {
        const mode = k.read( 'showCharges' ) || 'all';
        // sweater: plus i always present, minus i until it moved to a balloon
        const swPlus = k.read( 'sweaterPlus' ) || [], swMinus = k.read( 'sweaterMinus' ) || [];
        const sKey = `${mode}|${swMinus.map( c => ( c.movedProperty ? 1 : 0 ) ).join( '' )}`;
        if ( sKey !== swKey ) {
          swKey = sKey;
          const list = shownCharges( 'sweater', mode, swPlus.map( c => c.position ), swMinus.map( c => ( { ...c.position, moved: !!c.movedProperty } ) ) );
          sweaterCharges.set( list, sweaterFront );
          putMarker( swMinus0, swMinus[ 0 ].position, list.some( c => c.sign < 0 && c.index === 0 ), sweaterFront );
          putMarker( swPlus0, swPlus[ 0 ].position, list.some( c => c.sign > 0 && c.index === 0 ), sweaterFront );
        }
        // wall: shown while it stands, its minus charges where the model pushed them
        const wallOn = !!k.read( 'wallVisible' );
        wall.visible = wallOn;
        const wPlus = k.read( 'wallPlus' ) || [], wMinus = k.read( 'wallMinus' ) || [];
        const wKey = `${mode}|${wMinus.map( c => ( c.positionProperty ? `${c.positionProperty.x.toFixed( 2 )},${c.positionProperty.y.toFixed( 2 )}` : '' ) ).join( ';' )}`;
        if ( wKey !== wallKey ) {
          wallKey = wKey;
          wallCharges.set( shownCharges( 'wall', mode, wPlus.map( c => c.position ), wMinus.map( c => c.positionProperty || c.position ) ), () => WALL.front );
        }
        // balloons: charges, then lanes (the balloon PhET draws in front moves forward when the two overlap)
        const B = balloons;
        B.green.visible = !!k.read( 'greenVisible' );
        B.green.root.visible = B.green.visible;
        for ( const name of [ 'yellow', 'green' ] ) {
          const b = B[ name ], q = k.read( `${name}Charge` ) || 0;
          b.pos = k.read( `${name}Pos` ) || { x: 0, y: 0 };
          const key = `${mode}|${q}`;
          if ( key !== b.key ) {
            b.key = key;
            const list = shownCharges( 'balloon', mode, b.plus, b.minus, q );
            b.charges.set( list, skinDepth );
            b.net = list.reduce( ( a, c ) => a + c.sign, 0 );
            if ( name === 'yellow' ) { putMarker( yAdd0, b.minus[ b.plus.length ], list.some( c => c.sign < 0 && c.index === b.plus.length ), skinDepth ); }
          }
        }
        const yi = B.yellow.layer.parents[ 0 ] ? B.yellow.layer.parents[ 0 ].children.indexOf( B.yellow.layer ) : 1;
        const gi = B.green.layer.parents[ 0 ] ? B.green.layer.parents[ 0 ].children.indexOf( B.green.layer ) : 0;
        const front = gi > yi ? 'green' : 'yellow', back = front === 'yellow' ? 'green' : 'yellow';
        const both = B.green.visible;
        B[ back ].z = 0;
        B[ front ].z = both ? laneSeparation( B.green.pos.x - B.yellow.pos.x, B.green.pos.y - B.yellow.pos.y, LANE_MARGIN ) : 0;
        for ( const name of [ 'yellow', 'green' ] ) { B[ name ].lane.position.z = B[ name ].z; }
        // strings: PhET's tether curve; depth from the anchor (0) to the knot (lane), around the other balloon
        for ( const name of [ 'yellow', 'green' ] ) {
          const b = B[ name ], o = name === 'yellow' ? B.green : B.yellow;
          b.string.mesh.visible = name === 'yellow' || both;
          if ( !b.string.mesh.visible ) { continue; }
          const sk = `${b.pos.x},${b.pos.y},${b.z}|${both ? `${o.pos.x},${o.pos.y},${o.z}` : '-'}|${front}`;
          if ( sk === b.string.key ) { continue; }
          b.string.key = sk;
          const pts = tetherPoints( ANCHOR, { x: b.pos.x + BALLOON.tie.x, y: b.pos.y + BALLOON.tie.y }, STRING_N );
          const base = pts.map( p => b.z * p.t );
          const zs = stringDepths( pts, base, both ? { pos: o.pos, z: o.z, front: name === front, margin: 3, charges: CHARGE_TOP } : null, STRING_FLOOR );
          setString( b.string, pts, zs );
        }
      },
      dispose() {
        if ( renderer && scene3 ) { renderer.shadowMap.type = PCFShadowMap; scene3.environment = null; for ( const [ l, v, pos ] of rig ) { l.intensity = v; l.position.copy( pos ); } }
        if ( envTarget ) { envTarget.dispose(); }
        for ( const d of disposables ) { if ( d && d.dispose ) { d.dispose(); } }
      }
    };
  }
};
