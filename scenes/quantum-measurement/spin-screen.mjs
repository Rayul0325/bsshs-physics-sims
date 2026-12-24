// Spin screen (screen index 2): the preparation Bloch sphere, the three measurement-device Bloch spheres, the particle
// source, up to three Stern-Gerlach magnets and the particles. The particle lists come from kit.read (detached copies of the
// model's singleParticlesCollection / multipleParticlesCollection lists, only the fields drawn); nothing is written back. Both
// particle sets are registered with their points, so V13 compares them with the model lists mapped by PhET's own transform.
import { Group, MeshPhysicalMaterial, Color, Vector3 } from 'three';
import { buildBloch, nodeShown } from './bloch3d.mjs';
import { buildMagnet, buildSource, buildParticles, SCALE, NOZZLE } from './sg3d.mjs';
import { frame, leaning } from './common.mjs';
import { blochToView } from './derive.mjs';

/**
 * The particle colour PhET draws (QuantumMeasurementColors.particleColorProperty), read from PhET's own particle sprite: the
 * ParticleSprites node paints every particle with one ShadedSphereNode(15) image, a radial gradient from the highlight at
 * (-0.4 r, -0.4 r) whose stop at half its 2 r radius is the main colour, so the pixel one r from the highlight (toward the lower
 * right) IS the main colour. Null when the sprite is not there yet.
 * @param {any} spritesNode
 * @returns {Color|null}
 */
function particleColorOf( spritesNode ) {
  const sprite = spritesNode && spritesNode.particleSprite;
  const img = sprite && sprite.imageProperty && sprite.imageProperty.value && sprite.imageProperty.value.image;
  if ( !img || !img.getContext ) { return null; }
  const W = img.width, H = img.height, r = Math.min( W, H ) / 2, k = ( -0.4 + Math.SQRT1_2 ) * r;
  const px = img.getContext( '2d' ).getImageData( Math.round( W / 2 + k ), Math.round( H / 2 + k ), 1, 1 ).data;
  if ( px[ 3 ] < 200 ) { return null; }
  return new Color().setRGB( px[ 0 ] / 255, px[ 1 ] / 255, px[ 2 ] / 255, 'srgb' );
}

export function createSpinScreen( kit, ctx ) {
  const { own, col, mats } = ctx;
  const parts = [];
  parts.push( buildBloch( kit, ctx, {
    id: 'spinPrep', node: 'prepSphere', polar: 'prepPolar', az: 'prepAz', arrow: 'prepArrow', indicators: false,
    projections: { x: 'xProj', z: 'zProj', gate: 'custom' },
    labels: { x: 'prepX', y: 'prepY', z: 'prepZ', up: 'prepKetUp', down: 'prepKetDown', title: 'prepTitle' }
  } ) );
  for ( let i = 0; i < 3; i++ ) {
    parts.push( buildBloch( kit, ctx, {
      id: `spinDevice${i}`, node: `deviceSphere${i}`, polar: `devPolar${i}`, az: `devAz${i}`, arrow: `deviceArrow${i}`, vec: 2, labelScale: 1.5,
      labels: { x: `deviceX${i}`, y: `deviceY${i}`, z: `deviceZ${i}` }, shown: () => nodeShown( kit.node( `deviceSphere${i}` ) )
    } ) );
  }
  for ( const p of parts ) {
    kit.register( p.root.name, p.root, { anchor: [ 0, 0, 0 ] } );
    kit.register( `${p.root.name}Vector`, p.arrow, { anchor: [ 0, 0, 50 ], value: () => p.drawnZ() } );
  }

  // experiment area frame: stage units = layout px, model (x, y) -> (180 x, 180 y)
  const area = frame( kit, 'expArea' );
  const stage = area.stage;
  // particle colour: PhET's own (read from its sprite once it exists); until then a neutral grey from the tokens, never a guess
  const particleMat = own( new MeshPhysicalMaterial( { color: col.metal.clone(), roughness: 0.25, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 } ) );
  let colorRead = false;
  const readColor = () => { if ( colorRead ) { return; } const c = particleColorOf( kit.node( 'particleSprites' ) ); if ( c ) { particleMat.color.copy( c ); colorRead = true; } };
  readColor();
  const lean = leaning( stage ), magnets = [], gates = [];
  let last = performance.now();
  for ( let i = 0; i < 3; i++ ) {
    const m = buildMagnet( kit, ctx, lean.group, { labelNode: `sgLabel${i}` } );
    const pos = kit.read( `sg${i}Pos` );
    m.group.position.set( pos.x * SCALE, pos.y * SCALE, 0 );
    m.group.name = `sgMagnet${i}`;
    kit.register( m.group.name, m.group, { anchor: [ 0, 0, 0 ] } );
    const on = new Group(); on.name = `sgMagnet${i}On`; kit.register( on.name, on, { anchor: [ 0, 0, 0 ] } ); kit.add( on ); gates.push( on );
    magnets.push( m );
  }
  const src = buildSource( kit, ctx, lean.group );
  { const p = kit.read( 'sourcePos' ); src.group.position.set( p.x * SCALE - NOZZLE / 2, p.y * SCALE, 0 ); src.group.name = 'sourceHousing'; kit.register( 'sourceHousing', src.group, { anchor: [ 0, 0, 0 ] } ); }
  const particles = buildParticles( kit, ctx, stage, particleMat );
  const single = new Group(); single.name = 'particlesSingleOn'; kit.register( single.name, single, { anchor: [ 0, 0, 0 ] } ); kit.add( single );
  const many = new Group(); many.name = 'particlesManyOn'; kit.register( many.name, many, { anchor: [ 0, 0, 0 ] } ); kit.add( many );
  // the drawn particle centres (stage px, z = 0), for the V13 list rows particlesSingle / particlesMany
  const singlePts = [], manyPts = [];
  const singleSet = new Group(); singleSet.name = 'particlesSingle'; stage.add( singleSet );
  const manySet = new Group(); manySet.name = 'particlesMany'; stage.add( manySet );
  kit.register( 'particlesSingle', singleSet, { anchor: [ 0, 0, 0 ], points: () => singlePts } );
  kit.register( 'particlesMany', manySet, { anchor: [ 0, 0, 0 ], points: () => manyPts } );

  const xs = new Float32Array( 1250 ), ys = new Float32Array( 1250 );
  return {
    update( k ) {
      const now = performance.now(), dt = Math.min( 0.1, ( now - last ) / 1000 ); last = now;
      lean.ease( k.mode === 'fixed' ? 1 : 0, dt );
      for ( const p of parts ) { p.update( k ); }
      magnets.forEach( ( m, i ) => { const shown = nodeShown( kit.node( `sgNode${i}` ) ); m.group.visible = shown; gates[ i ].visible = shown; m.update( k.read( `sg${i}Z` ) ); } );
      readColor();
      const continuous = !!k.read( 'continuous' );
      single.visible = !continuous; many.visible = continuous;
      particles.big.visible = particles.arrows.visible = !continuous; particles.small.visible = continuous;
      // both lists are placed every frame (the model runs both collections in either mode); the source mode only picks which set shows,
      // like PhET's visibleProperty on ParticleSprites / ManyParticlesCanvasNode
      singlePts.length = 0; manyPts.length = 0;
      const manyList = k.read( 'manyParticles', { fields: [ 'position' ] } ) || [], n = Math.min( manyList.length, 1250 );
      for ( let i = 0; i < n; i++ ) { const p = manyList[ i ].position; xs[ i ] = p.x * SCALE; ys[ i ] = p.y * SCALE; manyPts.push( new Vector3( xs[ i ], ys[ i ], 0 ) ); }
      particles.setMany( xs, ys, n );
      const list = k.read( 'singleParticles', { fields: [ 'position', 'spinVectors', 'stageCompleted' ] } ) || [], out = [];
      for ( let i = 0; i < Math.min( list.length, 50 ); i++ ) {
        const q = list[ i ], done = ( q.stageCompleted || [] ).filter( Boolean ).length, st = Math.min( 2, done ), s = ( q.spinVectors || [] )[ st ] || { x: 0, y: 1 }; // spin in the x-z plane of the Bloch axes
        const d = blochToView( { x: s.x, y: 0, z: s.y } );
        out.push( { x: q.position.x * SCALE, y: q.position.y * SCALE, dx: d.right, dy: d.up, dz: d.toward } );
        singlePts.push( new Vector3( q.position.x * SCALE, q.position.y * SCALE, 0 ) );
      }
      particles.setSingles( out );
    },
    dispose() {}
  };
}
