export type GridCoord = [number, number, number];

export type Direction = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
export type Orientation = 'px' | 'nx' | 'pz' | 'nz';
export type ModuleFamily = 'scaffold' | 'vertical' | 'habitation' | 'seed';

export type PortDef = {
  offset: GridCoord;
  direction: Direction;
  accepts: string[];
};

export type PrimitiveKind = 'cube' | 'wedge';

export type PrimitiveDef = {
  kind: PrimitiveKind;
  cell: GridCoord;
  rotation?: GridCoord;
  scale?: GridCoord;
};

export type ModuleDef = {
  id: string;
  label: string;
  family: ModuleFamily;
  color: string;
  cells: GridCoord[];
  primitives: PrimitiveDef[];
  ports: PortDef[];
};

export type PlacedModule = {
  id: string;
  moduleId: string;
  coord: GridCoord;
  orientation: Orientation;
  occupiedCells: GridCoord[];
};

export type CandidatePlacement = {
  moduleId: string;
  coord: GridCoord;
  orientation: Orientation;
  attachFromId: string;
  direction: Direction;
};

export type AggregationState = {
  modules: PlacedModule[];
  occupied: Record<string, string>;
};
