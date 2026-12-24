// A coil as PhET draws it (Coil.createCoilSegments) built as a real 3D wire. Every wire segment is PhET's own quadratic Bezier (same start,
// control and end points, coil-local, y down) lifted to depth z = +-sqrt(R^2 - y^2) (back segments behind the axis, front segments in front), and
// its x is moved by +SHEAR * z so that the sheared 「고정」 picture (x' = x - SHEAR * z) lies exactly on PhET's stroke: a loop is a circle in
// the y-z plane, the wire ends rise 40 px above the first / last turn. The wire ends may lean in depth to the device they feed; they lie in an
// unsheared holder, so their picture is PhET's curve in 「고정」 and they still meet the device (also unsheared) while turning.
// Turns, radius and spacing are the model's (read each frame).
// The charges are PhET's own (their picture positions are read from its CurrentNode sprites) lifted onto the wire by derive.electronOnWire.
import {
  Group, Mesh, Vector3, CatmullRomCurve3, TubeGeometry, SphereGeometry, PlaneGeometry, InstancedMesh, Matrix4, DynamicDrawUsage, MeshBasicMaterial, Color
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { coilLoopCenters, electronOnWire, SHEAR } from './derive.mjs';
import { wirePoints } from './lanes.mjs';
import { canvasTexture, hex } from './env.mjs';

const smooth = t => t * t * ( 3 - 2 * t );

/**
 * Samples one PhET coil segment (quadratic Bezier, coil-local picture coordinates, y down) as 3D wire points (y up).
 * @param {number[][]} bez - [ start, control, end ] as [ x, y ] @param {number} side - -1 back, +1 front, 0 in the plane z = 0
 * @param {number} R @param {number} n - samples @param {(t: number) => number} [lean] - extra depth along the segment (wire ends)
 * @param {boolean} [sheared] - false for a wire end in the unsheared holder (x stays the picture's x)
 */
function segment( bez, side, R, n, lean = null, sheared = true ) {
  const [ a, c, b ] = bez, pts = [];
  for ( let i = 0; i <= n; i++ ) {
    const t = i / n, u = 1 - t;
    const x = u * u * a[ 0 ] + 2 * u * t * c[ 0 ] + t * t * b[ 0 ], y = u * u * a[ 1 ] + 2 * u * t * c[ 1 ] + t * t * b[ 1 ];
    const z = side * Math.sqrt( Math.max( 0, R * R - y * y ) ) + ( lean ? lean( t ) : 0 );
    pts.push( new Vector3( sheared ? x + SHEAR * z : x, -y, z ) );
  }
  return pts;
}

/**
 * Centre line of the wire as chains (y up, coil-local): back chains and front chains alternate. Control points are PhET's
 * (Coil.createCoilSegments, including its empirically tuned factors 0.15, 0.25, 0.35, 0.7, 0.8, 1.2).
 * @param {number} tailZ - the wire ends lean this far in depth (to the device they feed; + toward the viewer)
 * @returns {{ back: Vector3[][], front: Vector3[][], leads: Vector3[][], ends: Vector3[], xs: number[] }} leads: the two wire ends (unsheared holder)
 */
export function coilChains( N, R, sp, steps = 36, tailZ = 0 ) {
  const xs = coilLoopCenters( N, sp ), n = Math.max( 6, Math.round( steps / 2 ) );
  const back = [], front = [], leads = [];
  const leanIn = t => tailZ * smooth( 1 - t ), leanOut = t => tailZ * smooth( t ); // 1 at the free end, 0 where the end meets the loop
  for ( let i = 0; i < N; i++ ) {
    const x = xs[ i ];
    let b;
    if ( i === 0 ) {
      const e = [ -sp / 2 + x, -R ];
      leads.push( segment( [ [ e[ 0 ] - 15, e[ 1 ] - 40 ], [ e[ 0 ] - 20, e[ 1 ] - 20 ], e ], 0, R, 10, leanIn, false ) );
      b = segment( [ e, [ R * 0.15 + x, -R * 0.7 ], [ R * 0.25 + x, 0 ] ], -1, R, n );
    }
    else { b = segment( [ [ -sp + x, -R ], [ R * 0.15 + x, -R * 1.2 ], [ R * 0.25 + x, 0 ] ], -1, R, n ); }
    b.push( ...segment( [ [ R * 0.25 + x, 0 ], [ R * 0.35 + x, R * 1.2 ], [ x, R ] ], -1, R, n ).slice( 1 ) );
    back.push( b );
    const f = [ ...segment( [ [ x, R ], [ -R * 0.25 + x, R * 0.8 ], [ -R * 0.25 + x, 0 ] ], 1, R, n ),
                ...segment( [ [ -R * 0.25 + x, 0 ], [ -R * 0.25 + x, -R * 0.8 ], [ x, -R ] ], 1, R, n ).slice( 1 ) ];
    if ( i === N - 1 ) { leads.push( segment( [ [ x, -R ], [ x + 20, -R - 20 ], [ x + 15, -R - 40 ] ], 0, R, 10, leanOut, false ) ); }
    front.push( f );
  }
  return { back, front, leads, ends: [ leads[ 0 ][ 0 ], leads[ 1 ][ leads[ 1 ].length - 1 ] ], xs };
}

export function createCoil( env, { name, wireR = 7.6, maxBeads = 240 } ) {
  const { mat } = env;
  const group = new Group(); group.name = name; env.coilStage.add( group );
  const backGroup = new Group(); backGroup.name = `${name}Back`; group.add( backGroup );
  const frontGroup = new Group(); frontGroup.name = `${name}Front`; group.add( frontGroup );
  const leadGroup = env.counterStage( frontGroup, { x: -SHEAR, y: 0 } ); // the wire ends: unsheared, like the devices they feed
  const empty = new Float32Array( 0 );
  let backMesh = null, frontMesh = null, leadMesh = null, key = '', drawn = 0, geom = { R: 1, centers: [ 0 ] }, points = { loop: empty, leads: empty }, tail = 0, probeKey = '', probePts = null;
  /** @param {ReturnType<typeof coilChains>} ch */
  const pointsOf = ch => ( { loop: wirePoints( [ ...ch.back, ...ch.front ] ), leads: wirePoints( ch.leads ) } );
  const tube = pts => new TubeGeometry( new CatmullRomCurve3( pts, false, 'centripetal' ), Math.max( 24, pts.length * 2 ), wireR, 12, false );
  const BEAD_R = 4.4;
  const beadGeo = env.own( new SphereGeometry( BEAD_R, 20, 14 ) );
  // PhET's legend draws a charge as a coloured disc with a white sign (⊖ electron, ⊕ conventional current). Each bead is a small ball
  // (volume and shadow, a darker shade of the sprite's colour: it shows only as the disc's rim) carrying PhET's own CurrentNode sprite
  // picture as a camera-facing decal on its front — the sim's pixels, copied at run time, unlit and not tone mapped, so the colour and
  // the sign read exactly like the 2D legend in both views (a lit sphere washed PhET's saturated blue to lavender and the sign, mapped
  // around the ball, blurred away at the bead's 9 px). The decal's picture size is the sprite's own (image size x its instance scale).
  const beadMat = env.own( new MeshBasicMaterial( { color: env.col.electron, toneMapped: false } ) );
  const decalTex = env.own( canvasTexture( 76, 76, () => {} ) );
  decalTex.anisotropy = 8;
  const decalMat = env.own( new MeshBasicMaterial( { map: decalTex, transparent: true, alphaTest: 0.1, toneMapped: false } ) );
  const decalGeo = env.own( new PlaneGeometry( 1, 1 ) );
  let paintedKey = '', decalSize = 2 * BEAD_R;
  const sampler = document.createElement( 'canvas' ); sampler.width = sampler.height = 1;
  /** PhET's charge sprite canvas / image element, or null if not readable yet */
  const spriteImage = sprite => {
    const img = sprite && sprite.imageProperty && sprite.imageProperty.value, el = img && ( img.image || img._image );
    return el && el.width ? el : null;
  };
  /** colour of PhET's charge sprite (a pixel of the disc on its upper-left diagonal: inside the disc, clear of both bars of ⊕), or null if not readable yet */
  const spriteColour = el => {
    if ( !el ) { return null; }
    const g = sampler.getContext( '2d', { willReadFrequently: true } ); g.clearRect( 0, 0, 1, 1 );
    g.drawImage( el, Math.floor( el.width * 0.3 ), Math.floor( el.height * 0.3 ), 1, 1, 0, 0, 1, 1 );
    const d = g.getImageData( 0, 0, 1, 1 ).data;
    return d[ 3 ] > 200 ? new Color( d[ 0 ] / 255, d[ 1 ] / 255, d[ 2 ] / 255 ) : null;
  };
  /** the decal: PhET's sprite picture copied (`el`), or, until it is readable, a disc in `colour` with the sign in the sprite's proportions */
  const paintBead = ( colour, plus, el ) => {
    const k = `${colour.getHexString()}|${plus}|${el ? 'sprite' : 'disc'}`;
    if ( k === paintedKey ) { return; }
    paintedKey = k;
    const cv = decalTex.image, c = cv.getContext( '2d' );
    if ( el ) { cv.width = el.width; cv.height = el.height; c.clearRect( 0, 0, cv.width, cv.height ); c.drawImage( el, 0, 0 ); }
    else {
      const W = cv.width, H = cv.height, r = W * 0.47;
      c.clearRect( 0, 0, W, H );
      c.fillStyle = hex( colour ); c.beginPath(); c.arc( W / 2, H / 2, r, 0, Math.PI * 2 ); c.fill();
      c.fillStyle = hex( env.col.surface );
      c.fillRect( W / 2 - r * 0.64, H / 2 - r * 0.14, r * 1.28, r * 0.28 ); // PhET's sign: bar 0.64 d wide, 0.14 d tall
      if ( plus ) { c.fillRect( W / 2 - r * 0.14, H / 2 - r * 0.64, r * 0.28, r * 1.28 ); }
    }
    decalTex.needsUpdate = true;
    beadMat.color.copy( colour ).multiplyScalar( 0.7 );
  };
  paintBead( env.col.electron, false, null );
  let lastImage = null, lastFlow = '';
  const beads = new InstancedMesh( beadGeo, beadMat, maxBeads );
  beads.frustumCulled = false; beads.instanceMatrix.setUsage( DynamicDrawUsage ); beads.count = 0; beads.userData.noPick = true; beads.castShadow = true;
  const decals = new InstancedMesh( decalGeo, decalMat, maxBeads );
  decals.frustumCulled = false; decals.instanceMatrix.setUsage( DynamicDrawUsage ); decals.count = 0; decals.userData.noPick = true; decals.renderOrder = 2;
  frontGroup.add( beads, decals );

  function rebuild( N, R, sp, tailZ ) {
    for ( const m of [ backMesh, frontMesh, leadMesh ] ) { if ( m ) { m.parent.remove( m ); m.geometry.dispose(); } }
    const ch = coilChains( N, R, sp, 36, tailZ );
    backMesh = new Mesh( mergeGeometries( ch.back.map( tube ) ), mat.copper ); backMesh.castShadow = backMesh.receiveShadow = true; backGroup.add( backMesh );
    const caps = [];
    for ( const c of [ ...ch.back, ...ch.front ] ) { for ( const p of [ c[ 0 ], c[ c.length - 1 ] ] ) { caps.push( new SphereGeometry( wireR, 12, 8 ).translate( p.x, p.y, p.z ) ); } }
    frontMesh = new Mesh( mergeGeometries( [ ...ch.front.map( tube ), ...caps ] ), mat.copper ); frontMesh.castShadow = frontMesh.receiveShadow = true; frontGroup.add( frontMesh );
    const endCaps = ch.leads.map( c => c[ c === ch.leads[ 0 ] ? 0 : c.length - 1 ] ).map( p => new SphereGeometry( wireR, 12, 8 ).translate( p.x, p.y, p.z ) );
    leadMesh = new Mesh( mergeGeometries( [ ...ch.leads.map( tube ), ...endCaps ] ), mat.copper ); leadMesh.castShadow = leadMesh.receiveShadow = true; leadGroup.add( leadMesh );
    geom = { R, centers: ch.xs };
    points = pointsOf( ch ); tail = tailZ;
    drawn = N;
  }
  const m4 = new Matrix4(), p3 = new Vector3(), sc3 = new Vector3(), inv = new Matrix4(), toCam = new Vector3(), up = new Vector3(), origin = new Vector3();
  return {
    group, backGroup, frontGroup, wireR,
    get turns() { return drawn; },
    /** wire centre line, coil-local (x, y up, z, ...), for the depth lanes: `loop` on the sheared stage, `leads` in the unsheared holder */
    get points() { return points; },
    /** the wire centre line the coil would have with its ends leaning by `tailZ` (no mesh is built; the last answer is kept) */
    pointsFor( N, R, sp, tailZ ) {
      const k = `${N}|${R}|${sp}|${tailZ}`;
      if ( k !== probeKey ) { probeKey = k; probePts = pointsOf( coilChains( N, R, sp, 36, tailZ ) ); }
      return probePts;
    },
    /**
     * @param {{ N: number, R: number, sp: number, pos: {x:number,y:number}, charges: any|null, flow: string, lift?: number, tailZ?: number, shear?: number }} s
     *   charges: the foreground CurrentNode (or null = hide); lift: depth of the whole coil (its 「고정」 picture stays put: x is moved by
     *   SHEAR * shear * lift against the stage's shear); tailZ: how far the wire ends lean toward the viewer (to the device they feed)
     */
    update( s ) {
      const tz = s.tailZ || 0, lift = s.lift || 0;
      const k = `${s.N}|${s.R}|${s.sp}|${tz}`;
      if ( k !== key ) { key = k; rebuild( s.N, s.R, s.sp, tz ); }
      group.position.set( s.pos.x + SHEAR * ( s.shear || 0 ) * lift, -s.pos.y, lift );
      let n = 0;
      if ( s.charges ) {
        const list = s.charges.spriteInstances || s.charges._spriteInstances || [];
        const spr = list.length ? list[ 0 ].sprite : null;
        const image = spr && spr.imageProperty ? spr.imageProperty.value : null;
        if ( image && ( image !== lastImage || s.flow !== lastFlow ) ) { // re-read only when PhET swaps the sprite picture
          const el = spriteImage( spr ), colour = spriteColour( el );
          if ( colour ) { paintBead( colour, s.flow !== 'electron', el ); decalSize = el.width * Math.abs( list[ 0 ].matrix.m00() ) || decalSize; lastImage = image; lastFlow = s.flow; }
        }
        // the direction toward the camera and the screen's up, in the beads' own (possibly sheared, y-flipped) frame
        const cam = env.kit.camera;
        if ( cam ) {
          frontGroup.updateWorldMatrix( true, false ); inv.copy( frontGroup.matrixWorld ).invert();
          cam.getWorldDirection( toCam ).negate().transformDirection( inv );
          up.set( 0, 1, 0 ).applyQuaternion( cam.quaternion ).transformDirection( inv );
        }
        else { toCam.set( 0, 0, 1 ); up.set( 0, 1, 0 ); }
        for ( const c of list ) {
          if ( n >= maxBeads ) { break; }
          const m = c.matrix, w = electronOnWire( { x: m.m02(), y: m.m12() }, c.alpha > 0.9, geom );
          if ( tail && m.m12() < -geom.R ) { w.z = tail * smooth( Math.min( 1, ( -geom.R - m.m12() ) / 40 ) ); w.x += SHEAR * ( s.shear || 0 ) * w.z; } // on a wire end that leans: unsheared like it
          const off = wireR - 1.2;
          p3.set( w.x, -w.y - w.ny * off, w.z + w.nz * off );
          m4.lookAt( toCam, origin, up ).setPosition( p3 ); beads.setMatrixAt( n, m4 );
          // the decal: PhET's picture on the ball's front, 0.3 clear of its surface, sized as the sprite is drawn
          p3.addScaledVector( toCam, BEAD_R + 0.3 );
          m4.setPosition( p3 ).scale( sc3.set( decalSize, decalSize, 1 ) ); decals.setMatrixAt( n++, m4 );
        }
      }
      beads.count = n; beads.instanceMatrix.needsUpdate = true;
      decals.count = n; decals.instanceMatrix.needsUpdate = true;
    }
  };
}
