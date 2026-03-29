import { addCoord, coordKey, rotateCoord, rotateDirection, OPPOSITE } from './grid';
import { MODULE_INDEX, MODULES } from './modules';
import type {
  AggregationState,
  CandidatePlacement,
  Direction,
  ModuleDef,
  Orientation,
  PlacedModule,
  PortDef
} from './types';

const ORIENTATIONS: Orientation[] = ['px', 'pz', 'nx', 'nz'];

function getPlacedModuleCells(module: ModuleDef, coord: [number, number, number], orientation: Orientation) {
  return module.cells.map((cell) => addCoord(coord, rotateCoord(cell, orientation)));
}

function getPlacedPorts(module: ModuleDef, coord: [number, number, number], orientation: Orientation) {
  return module.ports.map((port) => ({
    offset: addCoord(coord, rotateCoord(port.offset, orientation)),
    direction: rotateDirection(port.direction, orientation),
    accepts: port.accepts
  }));
}

function canOccupy(state: AggregationState, module: ModuleDef, coord: [number, number, number], orientation: Orientation) {
  const cells = getPlacedModuleCells(module, coord, orientation);
  return cells.every((cell) => !state.occupied[coordKey(cell)]);
}

function acceptsConnection(port: PortDef, direction: Direction, sourceModuleId: string) {
  return port.direction === OPPOSITE[direction] && port.accepts.includes(sourceModuleId);
}

export function createInitialState(): AggregationState {
  const module = MODULE_INDEX.seed_cross;
  const placed: PlacedModule = {
    id: 'm0',
    moduleId: module.id,
    coord: [0, 0, 0],
    orientation: 'px',
    occupiedCells: [[0, 0, 0]]
  };

  return {
    modules: [placed],
    occupied: {
      [coordKey([0, 0, 0])]: placed.id
    }
  };
}

export function getCandidatePlacements(state: AggregationState): CandidatePlacement[] {
  const candidates: CandidatePlacement[] = [];

  for (const placed of state.modules) {
    const sourceModule = MODULE_INDEX[placed.moduleId];
    const placedPorts = getPlacedPorts(sourceModule, placed.coord, placed.orientation);

    for (const sourcePort of placedPorts) {
      for (const candidateModuleId of sourcePort.accepts) {
        const candidateModule = MODULE_INDEX[candidateModuleId];

        for (const orientation of ORIENTATIONS) {
          for (const targetPort of candidateModule.ports) {
            if (!acceptsConnection(targetPort, sourcePort.direction, sourceModule.id)) continue;

            const rotatedTargetOffset = rotateCoord(targetPort.offset, orientation);
            const candidateCoord = addCoord(sourcePort.offset, [
              -rotatedTargetOffset[0],
              -rotatedTargetOffset[1],
              -rotatedTargetOffset[2]
            ]);

            const rotatedDirection = rotateDirection(targetPort.direction, orientation);
            if (rotatedDirection !== OPPOSITE[sourcePort.direction]) continue;
            if (!canOccupy(state, candidateModule, candidateCoord, orientation)) continue;

            candidates.push({
              moduleId: candidateModule.id,
              coord: candidateCoord,
              orientation,
              attachFromId: placed.id,
              direction: sourcePort.direction
            });
          }
        }
      }
    }
  }

  return candidates;
}

function chooseWeightedCandidate(candidates: CandidatePlacement[]) {
  const weighted = candidates.flatMap((candidate) => {
    const module = MODULE_INDEX[candidate.moduleId];
    const weight = module.family === 'scaffold' ? 5 : module.family === 'vertical' ? 2 : 1;
    return Array.from({ length: weight }, () => candidate);
  });

  return weighted[Math.floor(Math.random() * weighted.length)];
}

export function stepAggregation(state: AggregationState): AggregationState {
  const candidates = getCandidatePlacements(state);
  if (candidates.length === 0) return state;

  const next = chooseWeightedCandidate(candidates);
  const module = MODULE_INDEX[next.moduleId];
  const occupiedCells = getPlacedModuleCells(module, next.coord, next.orientation);
  const id = `m${state.modules.length}`;

  const placed: PlacedModule = {
    id,
    moduleId: next.moduleId,
    coord: next.coord,
    orientation: next.orientation,
    occupiedCells
  };

  const occupied = { ...state.occupied };
  for (const cell of occupiedCells) {
    occupied[coordKey(cell)] = id;
  }

  return {
    modules: [...state.modules, placed],
    occupied
  };
}
