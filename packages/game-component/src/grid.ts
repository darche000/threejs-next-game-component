import type { Direction, GridCoord, Orientation } from './types';

export const DIR_VECTORS: Record<Direction, GridCoord> = {
  px: [1, 0, 0],
  nx: [-1, 0, 0],
  py: [0, 1, 0],
  ny: [0, -1, 0],
  pz: [0, 0, 1],
  nz: [0, 0, -1]
};

export const OPPOSITE: Record<Direction, Direction> = {
  px: 'nx',
  nx: 'px',
  py: 'ny',
  ny: 'py',
  pz: 'nz',
  nz: 'pz'
};

export function coordKey(coord: GridCoord) {
  return coord.join(',');
}

export function addCoord(a: GridCoord, b: GridCoord): GridCoord {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function rotateCoord(coord: GridCoord, orientation: Orientation): GridCoord {
  const [x, y, z] = coord;
  switch (orientation) {
    case 'px':
      return [x, y, z];
    case 'pz':
      return [-z, y, x];
    case 'nx':
      return [-x, y, -z];
    case 'nz':
      return [z, y, -x];
  }
}

export function rotateDirection(direction: Direction, orientation: Orientation): Direction {
  if (direction === 'py' || direction === 'ny') return direction;

  const dirCoord = DIR_VECTORS[direction];
  const [x, , z] = rotateCoord(dirCoord, orientation);
  if (x === 1) return 'px';
  if (x === -1) return 'nx';
  if (z === 1) return 'pz';
  return 'nz';
}
