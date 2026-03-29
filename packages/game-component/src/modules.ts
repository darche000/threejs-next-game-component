import type { ModuleDef } from './types';

export const MODULES: ModuleDef[] = [
  {
    id: 'seed_cross',
    label: 'Seed Cross',
    family: 'seed',
    color: '#f8fafc',
    cells: [[0, 0, 0]],
    primitives: [{ kind: 'cube', cell: [0, 0, 0], scale: [0.28, 0.28, 0.28] }],
    ports: [
      { offset: [0, 0, 0], direction: 'px', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend', 'housing_parallelogram', 'housing_trapezium'] },
      { offset: [0, 0, 0], direction: 'nx', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend', 'housing_parallelogram', 'housing_trapezium'] },
      { offset: [0, 0, 0], direction: 'pz', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend', 'housing_parallelogram', 'housing_trapezium'] },
      { offset: [0, 0, 0], direction: 'nz', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend', 'housing_parallelogram', 'housing_trapezium'] },
      { offset: [0, 0, 0], direction: 'py', accepts: ['vertical_bend', 'vertical_extend'] }
    ]
  },
  {
    id: 'scaffold_branch',
    label: 'S1 Branching',
    family: 'scaffold',
    color: '#d9f99d',
    cells: [[0, 0, 0], [0, 1, 0], [0, 0, 1]],
    primitives: [
      { kind: 'cube', cell: [0, 0.15, 0], scale: [0.18, 1.05, 0.18] },
      { kind: 'cube', cell: [0, 0.15, 1], scale: [0.18, 1.05, 0.18] },
      { kind: 'wedge', cell: [0, 0.68, 0.5], rotation: [0, 0, 0], scale: [0.18, 0.95, 1.0] }
    ],
    ports: [
      { offset: [0, 1, 0], direction: 'py', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend'] },
      { offset: [0, 0, 1], direction: 'pz', accepts: ['scaffold_bend', 'scaffold_extend'] },
      { offset: [0, 0, 0], direction: 'ny', accepts: ['seed_cross', 'vertical_bend', 'vertical_extend'] }
    ]
  },
  {
    id: 'scaffold_bend',
    label: 'S2 Bending',
    family: 'scaffold',
    color: '#bef264',
    cells: [[0, 0, 0], [1, 0, 0], [1, -1, 0]],
    primitives: [
      { kind: 'cube', cell: [0.5, 0, 0], scale: [1.0, 0.18, 0.18] },
      { kind: 'cube', cell: [1, -0.5, 0], scale: [0.18, 1.0, 0.18] },
      { kind: 'wedge', cell: [1, -0.5, 0], rotation: [0, 0, -Math.PI / 2], scale: [0.18, 1.0, 1.0] }
    ],
    ports: [
      { offset: [0, 0, 0], direction: 'nx', accepts: ['seed_cross', 'scaffold_extend', 'scaffold_branch'] },
      { offset: [1, -1, 0], direction: 'ny', accepts: ['vertical_extend', 'vertical_bend', 'seed_cross'] },
      { offset: [1, 0, 0], direction: 'px', accepts: ['scaffold_extend', 'scaffold_branch'] }
    ]
  },
  {
    id: 'scaffold_extend',
    label: 'S1 Extending',
    family: 'scaffold',
    color: '#a3e635',
    cells: [[0, 0, 0], [0, 1, 0], [0, 2, 0]],
    primitives: [
      { kind: 'cube', cell: [0, 0.5, 0], scale: [0.18, 2.0, 0.18] },
      { kind: 'wedge', cell: [0, 1.5, 0], rotation: [0, 0, 0], scale: [0.18, 1.0, 1.0] }
    ],
    ports: [
      { offset: [0, 2, 0], direction: 'py', accepts: ['scaffold_branch', 'scaffold_bend', 'scaffold_extend'] },
      { offset: [0, 0, 0], direction: 'ny', accepts: ['seed_cross', 'vertical_bend', 'vertical_extend'] },
      { offset: [0, 1, 0], direction: 'pz', accepts: ['housing_parallelogram', 'housing_trapezium'] }
    ]
  },
  {
    id: 'vertical_bend',
    label: 'S2 Vertical Bending',
    family: 'vertical',
    color: '#fde68a',
    cells: [[0, 0, 0], [1, 0, 0]],
    primitives: [
      { kind: 'wedge', cell: [0, 0, 0], rotation: [0, 0, 0], scale: [0.75, 0.16, 1.0] },
      { kind: 'wedge', cell: [1, 0, 0], rotation: [0, 0, Math.PI], scale: [0.75, 0.16, 1.0] }
    ],
    ports: [
      { offset: [0, 0, 0], direction: 'nx', accepts: ['seed_cross', 'scaffold_branch', 'scaffold_extend'] },
      { offset: [1, 0, 0], direction: 'px', accepts: ['vertical_extend', 'housing_trapezium'] }
    ]
  },
  {
    id: 'vertical_extend',
    label: 'S1 Vertical Extending',
    family: 'vertical',
    color: '#fef08a',
    cells: [[0, 0, 0], [1, 0, 0]],
    primitives: [
      { kind: 'wedge', cell: [0, 0, 0], rotation: [0, 0, 0], scale: [0.75, 0.16, 1.0] },
      { kind: 'wedge', cell: [1, 0, 0], rotation: [0, 0, 0], scale: [0.75, 0.16, 1.0] }
    ],
    ports: [
      { offset: [0, 0, 0], direction: 'nx', accepts: ['seed_cross', 'scaffold_branch', 'scaffold_extend'] },
      { offset: [1, 0, 0], direction: 'px', accepts: ['vertical_extend', 'vertical_bend', 'housing_parallelogram', 'housing_trapezium'] }
    ]
  },
  {
    id: 'housing_parallelogram',
    label: 'Housing Parallelogram',
    family: 'habitation',
    color: '#86efac',
    cells: [[0, 0, 0]],
    primitives: [
      { kind: 'cube', cell: [0, 0, 0], scale: [0.92, 0.3, 0.92] },
      { kind: 'wedge', cell: [-0.92, 0, 0], rotation: [0, 0, Math.PI], scale: [0.92, 0.92, 0.92] },
      { kind: 'wedge', cell: [0.92, 0, 0], rotation: [0, 0, 0], scale: [0.92, 0.92, 0.92] }
    ],
    ports: [
      { offset: [0, 0, 0], direction: 'nx', accepts: ['seed_cross', 'scaffold_extend', 'scaffold_branch', 'vertical_extend'] },
      { offset: [0, 0, 0], direction: 'px', accepts: ['scaffold_extend'] }
    ]
  },
  {
    id: 'housing_trapezium',
    label: 'Housing Trapezium',
    family: 'habitation',
    color: '#4ade80',
    cells: [[0, 0, 0]],
    primitives: [
      { kind: 'cube', cell: [-0.3, 0, 0], scale: [0.92, 0.3, 0.92] },
      { kind: 'wedge', cell: [0.62, 0, 0], rotation: [0, 0, 0], scale: [0.92, 0.92, 0.92] }
    ],
    ports: [
      { offset: [0, 0, 0], direction: 'nx', accepts: ['seed_cross', 'scaffold_extend', 'scaffold_branch', 'vertical_bend', 'vertical_extend'] }
    ]
  }
];

export const MODULE_INDEX = Object.fromEntries(MODULES.map((module) => [module.id, module]));
