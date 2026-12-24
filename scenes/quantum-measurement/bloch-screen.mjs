// Bloch-sphere screen (screen index 3): the preparation sphere, the single-measurement sphere and the ten small spheres
// of the x10 measurement. All read the sim's own polar / azimuth Properties. Nothing here writes the model.
import { Group } from 'three';
import { buildBloch } from './bloch3d.mjs';

export function createBlochScreen( kit, ctx ) {
  const { own, col } = ctx;
  const parts = [];
  const prep = buildBloch( kit, ctx, {
    id: 'blochPrep', node: 'prepSphere', polar: 'prepPolar', az: 'prepAz', arrow: 'prepArrow', indicators: true,
    labels: { x: 'prepX', y: 'prepY', z: 'prepZ', up: 'prepKetUp', down: 'prepKetDown' }
  } );
  const single = buildBloch( kit, ctx, {
    id: 'blochSingle', node: 'singleSphere', polar: 'singlePolar', az: 'singleAz', arrow: 'singleArrow', indicators: true,
    labels: { x: 'singleX', y: 'singleY', z: 'singleZ' }, axis: { polar: 'axisPolar', az: 'axisAz', label: 'axisTitle' },
    shown: () => !!kit.read( 'singleMode' )
  } );
  parts.push( prep, single );
  const multi = [];
  for ( let i = 0; i < 10; i++ ) {
    multi.push( buildBloch( kit, ctx, {
      id: `blochMulti${i}`, node: `multiSphere${i}`, polar: `multiPolar${i}`, az: `multiAz${i}`, arrow: `multiArrow${i}`, indicators: true, vec: 2,
      axis: { polar: 'axisPolar', az: 'axisAz' }, shown: () => !kit.read( 'singleMode' )
    } ) );
  }
  parts.push( ...multi );
  for ( const p of parts ) {
    kit.register( p.root.name, p.root, { anchor: [ 0, 0, 0 ] } );
    kit.register( `${p.root.name}Vector`, p.arrow, { anchor: [ 0, 0, 50 ], value: () => p.drawnZ() } );
  }
  const group = new Group(); group.name = 'multiSet'; // visible flag follows the sim's group node
  kit.register( 'multiSet', group, { anchor: [ 0, 0, 0 ] } );
  kit.add( group );
  return {
    update( k ) {
      for ( const p of parts ) { p.update( k ); }
      group.visible = !k.read( 'singleMode' );
    },
    dispose() {}
  };
}
