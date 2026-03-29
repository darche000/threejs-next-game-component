'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Edges, Line, OrbitControls, PerspectiveCamera, Text, View } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react';
import * as THREE from 'three';

type Point = [number, number];
type Segment = [Point, Point];
type FaceType = 'slant' | 'flat';
type LengthClass = 'diag' | 'long' | 'short';
type PartKey = 'parallelogram' | 'trapezium';

type FaceDef = {
  id: string;
  label: string;
  type: FaceType;
  lengthClass: LengthClass;
  start: Point;
  end: Point;
};

type PartDef = {
  id: PartKey;
  label: string;
  fill: string;
  points: Point[];
  seams: Segment[];
  faces: FaceDef[];
};

type CatalogueEntry = {
  id: string;
  pairKey: string;
  pairLabel: string;
  connectionType: FaceType;
  lengthClass: LengthClass;
  leftPart: PartDef;
  rightPart: PartDef;
  leftFace: FaceDef;
  rightFace: FaceDef;
  rightRotation: number;
  leftPoints: Point[];
  rightPoints: Point[];
  leftSeams: Segment[];
  rightSeams: Segment[];
  shared: Segment;
};

const EPS = 1e-6;

const PARTS: PartDef[] = [
  {
    id: 'parallelogram',
    label: 'Parallelogram',
    fill: '#86efac',
    points: [
      [-1.5, -0.5],
      [0.5, -0.5],
      [1.5, 0.5],
      [-0.5, 0.5]
    ],
    seams: [
      [[-0.5, -0.5], [-0.5, 0.5]],
      [[0.5, -0.5], [0.5, 0.5]]
    ],
    faces: [
      { id: 'p-bottom', label: 'bottom flat', type: 'flat', lengthClass: 'long', start: [-1.5, -0.5], end: [0.5, -0.5] },
      { id: 'p-right', label: 'right slant', type: 'slant', lengthClass: 'diag', start: [0.5, -0.5], end: [1.5, 0.5] },
      { id: 'p-top', label: 'top flat', type: 'flat', lengthClass: 'long', start: [1.5, 0.5], end: [-0.5, 0.5] },
      { id: 'p-left', label: 'left slant', type: 'slant', lengthClass: 'diag', start: [-0.5, 0.5], end: [-1.5, -0.5] }
    ]
  },
  {
    id: 'trapezium',
    label: 'Trapezium',
    fill: '#4ade80',
    points: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [1.5, 0.5],
      [-0.5, 0.5]
    ],
    seams: [[[0.5, -0.5], [0.5, 0.5]]],
    faces: [
      { id: 't-bottom', label: 'bottom flat', type: 'flat', lengthClass: 'short', start: [-0.5, -0.5], end: [0.5, -0.5] },
      { id: 't-front', label: 'front slant', type: 'slant', lengthClass: 'diag', start: [0.5, -0.5], end: [1.5, 0.5] },
      { id: 't-top', label: 'top flat', type: 'flat', lengthClass: 'long', start: [1.5, 0.5], end: [-0.5, 0.5] },
      { id: 't-back', label: 'back flat', type: 'flat', lengthClass: 'short', start: [-0.5, 0.5], end: [-0.5, -0.5] }
    ]
  }
];

const PART_INDEX = Object.fromEntries(PARTS.map((part) => [part.id, part])) as Record<PartKey, PartDef>;
const PAIR_ORDER: [PartKey, PartKey][] = [
  ['parallelogram', 'parallelogram'],
  ['parallelogram', 'trapezium'],
  ['trapezium', 'trapezium']
];

function round(value: number) {
  const rounded = Number(value.toFixed(3));
  return Math.abs(rounded) < EPS ? 0 : rounded;
}

function add(a: Point, b: Point): Point {
  return [a[0] + b[0], a[1] + b[1]];
}

function sub(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1]];
}

function rotatePoint(point: Point, turns: number): Point {
  const normalized = ((turns % 4) + 4) % 4;
  switch (normalized) {
    case 0:
      return [point[0], point[1]];
    case 1:
      return [-point[1], point[0]];
    case 2:
      return [-point[0], -point[1]];
    default:
      return [point[1], -point[0]];
  }
}

function reflectPoint(point: Point): Point {
  return [-point[0], point[1]];
}

function transformSegment(segment: Segment, turns: number, translation: Point): Segment {
  return [add(rotatePoint(segment[0], turns), translation), add(rotatePoint(segment[1], turns), translation)];
}

function transformPoints(points: Point[], turns: number, translation: Point) {
  return points.map((point) => add(rotatePoint(point, turns), translation));
}

function pointsClose(a: Point, b: Point) {
  return Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
}

function axisNormal(a: Point, b: Point): Point {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  return [-dy / length, dx / length];
}

function projectPolygon(points: Point[], axis: Point) {
  const values = points.map((point) => point[0] * axis[0] + point[1] * axis[1]);
  return { min: Math.min(...values), max: Math.max(...values) };
}

function polygonsHavePositiveAreaOverlap(a: Point[], b: Point[]) {
  const axes: Point[] = [];
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i += 1) {
      const current = polygon[i];
      const next = polygon[(i + 1) % polygon.length];
      axes.push(axisNormal(current, next));
    }
  }

  for (const axis of axes) {
    const projectionA = projectPolygon(a, axis);
    const projectionB = projectPolygon(b, axis);
    const overlap = Math.min(projectionA.max, projectionB.max) - Math.max(projectionA.min, projectionB.min);
    if (overlap <= EPS) {
      return false;
    }
  }

  return true;
}

function formatPoint(point: Point) {
  return `${round(point[0])},${round(point[1])}`;
}

function normalizePairSignature(leftPoints: Point[], rightPoints: Point[], leftPartId: PartKey, rightPartId: PartKey) {
  const candidates: string[] = [];

  for (const shouldReflect of [false, true]) {
    const reflectedLeft = shouldReflect ? leftPoints.map(reflectPoint) : leftPoints;
    const reflectedRight = shouldReflect ? rightPoints.map(reflectPoint) : rightPoints;

    for (let turns = 0; turns < 4; turns += 1) {
      const rotatedLeft = reflectedLeft.map((point) => rotatePoint(point, turns));
      const rotatedRight = reflectedRight.map((point) => rotatePoint(point, turns));
      const allPoints = [...rotatedLeft, ...rotatedRight];
      const minX = Math.min(...allPoints.map((point) => point[0]));
      const minY = Math.min(...allPoints.map((point) => point[1]));

      const shiftedLeft = rotatedLeft.map((point) => [round(point[0] - minX), round(point[1] - minY)] as Point);
      const shiftedRight = rotatedRight.map((point) => [round(point[0] - minX), round(point[1] - minY)] as Point);

      candidates.push(`${leftPartId}|${rightPartId}|${shiftedLeft.map(formatPoint).join(';')}|${shiftedRight.map(formatPoint).join(';')}`);
    }
  }

  return candidates.sort()[0];
}

function pairTitle(left: PartDef, right: PartDef) {
  return `${left.label} + ${right.label}`;
}

function connectionLabel(connectionType: FaceType, lengthClass: LengthClass) {
  if (connectionType === 'slant') return 'slant ↔ slant';
  if (lengthClass === 'long') return 'flat ↔ flat · long face';
  return 'flat ↔ flat · short face';
}

function generateCatalogueEntries() {
  const entries: CatalogueEntry[] = [];
  const seen = new Set<string>();

  for (const [leftKey, rightKey] of PAIR_ORDER) {
    const leftPart = PART_INDEX[leftKey];
    const rightPart = PART_INDEX[rightKey];

    for (const leftFace of leftPart.faces) {
      for (const rightFace of rightPart.faces) {
        if (leftFace.type !== rightFace.type) continue;
        if (leftFace.lengthClass !== rightFace.lengthClass) continue;

        for (let turns = 0; turns < 4; turns += 1) {
          const rotatedRightFaceStart = rotatePoint(rightFace.start, turns);
          const rotatedRightFaceEnd = rotatePoint(rightFace.end, turns);
          const translation = sub(leftFace.start, rotatedRightFaceEnd);
          const alignedRightFaceStart = add(rotatedRightFaceStart, translation);
          const alignedRightFaceEnd = add(rotatedRightFaceEnd, translation);

          if (!pointsClose(alignedRightFaceStart, leftFace.end)) continue;
          if (!pointsClose(alignedRightFaceEnd, leftFace.start)) continue;

          const rightPoints = transformPoints(rightPart.points, turns, translation);
          if (polygonsHavePositiveAreaOverlap(leftPart.points, rightPoints)) continue;

          const signature = normalizePairSignature(leftPart.points, rightPoints, leftPart.id, rightPart.id);
          if (seen.has(signature)) continue;
          seen.add(signature);

          entries.push({
            id: `${leftPart.id}-${leftFace.id}-${rightPart.id}-${rightFace.id}-${turns}`,
            pairKey: `${leftPart.id}-${rightPart.id}`,
            pairLabel: pairTitle(leftPart, rightPart),
            connectionType: leftFace.type,
            lengthClass: leftFace.lengthClass,
            leftPart,
            rightPart,
            leftFace,
            rightFace,
            rightRotation: turns * 90,
            leftPoints: leftPart.points,
            rightPoints,
            leftSeams: leftPart.seams,
            rightSeams: rightPart.seams.map((segment) => transformSegment(segment, turns, translation)),
            shared: [leftFace.start, leftFace.end]
          });
        }
      }
    }
  }

  const pairRank = Object.fromEntries(PAIR_ORDER.map((pair, index) => [`${pair[0]}-${pair[1]}`, index]));
  const typeRank: Record<FaceType, number> = { slant: 0, flat: 1 };
  const lengthRank: Record<LengthClass, number> = { diag: 0, long: 1, short: 2 };

  return entries.sort((a, b) => {
    const pairDelta = (pairRank[a.pairKey] ?? 999) - (pairRank[b.pairKey] ?? 999);
    if (pairDelta !== 0) return pairDelta;

    const typeDelta = typeRank[a.connectionType] - typeRank[b.connectionType];
    if (typeDelta !== 0) return typeDelta;

    const lengthDelta = lengthRank[a.lengthClass] - lengthRank[b.lengthClass];
    if (lengthDelta !== 0) return lengthDelta;

    const labelDelta = a.leftFace.label.localeCompare(b.leftFace.label);
    if (labelDelta !== 0) return labelDelta;

    return a.rightFace.label.localeCompare(b.rightFace.label);
  });
}

const CATALOGUE = generateCatalogueEntries();
const BUCKET_ORDER: Array<{ key: string; label: string }> = [
  { key: 'slant-diag', label: 'slant ↔ slant' },
  { key: 'flat-long', label: 'flat ↔ flat · long' },
  { key: 'flat-short', label: 'flat ↔ flat · short' }
];

const UI_THEME = {
  bg: '#04070a',
  bgDeep: '#020508',
  bgElevated: '#071017',
  panel: 'rgba(8, 15, 20, 0.88)',
  panelSoft: 'rgba(9, 18, 24, 0.7)',
  border: 'rgba(125, 211, 252, 0.14)',
  borderStrong: 'rgba(94, 234, 212, 0.2)',
  line: 'rgba(148, 163, 184, 0.12)',
  text: '#eef6fb',
  muted: '#8da2b2',
  cyan: '#7dd3fc',
  teal: '#5eead4',
  green: '#86efac',
  glowCyan: 'rgba(125, 211, 252, 0.16)',
  glowTeal: 'rgba(94, 234, 212, 0.14)',
  glowGreen: 'rgba(134, 239, 172, 0.14)'
} as const;

const BUCKET_META: Record<string, { accent: string; chip: string }> = {
  'slant-diag': { accent: UI_THEME.teal, chip: 'SLANT LOCK' },
  'flat-long': { accent: UI_THEME.cyan, chip: 'LINEAR LOCK' },
  'flat-short': { accent: UI_THEME.green, chip: 'SHORT FACE LOCK' }
};

const PART_META: Record<PartKey, { code: string; slant: number; flat: number; note: string }> = {
  parallelogram: { code: 'P', slant: 2, flat: 2, note: 'bidirectional carrier' },
  trapezium: { code: 'T', slant: 1, flat: 3, note: 'biased hinge / filter' }
};

function bucketKey(entry: CatalogueEntry) {
  return `${entry.connectionType}-${entry.lengthClass}`;
}

function pairCode(left: PartKey, right: PartKey) {
  return `${PART_META[left].code}/${PART_META[right].code}`;
}

function entryCode(index: number) {
  return `J-${String(index + 1).padStart(2, '0')}`;
}

function toSvgPoint(point: Point): Point {
  return [point[0], -point[1]];
}

function pointsToString(points: Point[]) {
  return points.map((point) => {
    const [x, y] = toSvgPoint(point);
    return `${round(x)},${round(y)}`;
  }).join(' ');
}

function segmentBounds(segments: Segment[]) {
  const points = segments.flat();
  return {
    minX: Math.min(...points.map((point) => point[0])),
    maxX: Math.max(...points.map((point) => point[0])),
    minY: Math.min(...points.map((point) => -point[1])),
    maxY: Math.max(...points.map((point) => -point[1]))
  };
}

type PointBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  radius: number;
};

function pointBounds(points: Point[]): PointBounds {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = maxX - minX;
  const height = maxY - minY;
  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    radius: Math.max(width, height, 2)
  };
}

function useExtrudedPolygonGeometry(points: Point[], depth: number) {
  const geometryKey = JSON.stringify({ points, depth });
  return useMemo(() => {
    const footprint = points.map(([x, y]) => new THREE.Vector2(x, -y));
    const shape = new THREE.Shape();
    shape.moveTo(footprint[0].x, footprint[0].y);
    footprint.slice(1).forEach((point) => shape.lineTo(point.x, point.y));
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      steps: 1,
      curveSegments: 1
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.computeVertexNormals();
    return geometry;
  }, [geometryKey, depth]);
}

function segmentToWorld(segment: Segment, y = 0.62) {
  return segment.map((point) => [point[0], y, point[1]] as [number, number, number]);
}

function segmentMidpoint(segment: Segment): Point {
  return [(segment[0][0] + segment[1][0]) / 2, (segment[0][1] + segment[1][1]) / 2];
}

function segmentLength(segment: Segment) {
  return Math.hypot(segment[1][0] - segment[0][0], segment[1][1] - segment[0][1]);
}

function faceLabel(faceId: string) {
  return faceId.replace(/^(p|t)-/, '').replace(/-/g, ' ').toUpperCase();
}

function SegmentMarker3D({
  segment,
  text,
  color,
  y = 0.72,
  scale = 1
}: {
  segment: Segment;
  text: string;
  color: string;
  y?: number;
  scale?: number;
}) {
  const midpoint = segmentMidpoint(segment);
  const length = segmentLength(segment);
  const size = Math.max(0.16, Math.min(0.28, length * 0.16)) * scale;

  return (
    <group position={[midpoint[0], y, -midpoint[1]]}>
      <mesh>
        <sphereGeometry args={[0.05 * scale, 14, 14]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[0, 0.14 * scale, 0]}
        fontSize={size}
        color={color}
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.02}
        outlineColor="#040608"
      >
        {text}
      </Text>
    </group>
  );
}

function ExtrudedPolygonSolid({
  points,
  seams = [],
  color,
  opacity = 1,
  depth = 0.58,
  edgeColor = '#edf2f7',
  seamColor = '#14323a',
  highlight,
  accent = UI_THEME.cyan,
  markers = []
}: {
  points: Point[];
  seams?: Segment[];
  color: string;
  opacity?: number;
  depth?: number;
  edgeColor?: string;
  seamColor?: string;
  highlight?: Segment;
  accent?: string;
  markers?: Array<{ segment: Segment; text: string; color?: string; y?: number; scale?: number }>;
}) {
  const geometry = useExtrudedPolygonGeometry(points, depth);

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color={color} metalness={0.16} roughness={0.44} transparent={opacity < 1} opacity={opacity} />
        <Edges scale={1.002} threshold={15} color={edgeColor} />
      </mesh>

      {seams.map((segment, index) => (
        <Line key={`seam-${index}`} points={segmentToWorld(segment, depth + 0.02)} color={seamColor} lineWidth={1.2} transparent opacity={0.92} />
      ))}

      {highlight ? <Line points={segmentToWorld(highlight, depth + 0.035)} color={accent} lineWidth={2.2} /> : null}

      {markers.map((marker, index) => (
        <SegmentMarker3D key={`marker-${index}`} segment={marker.segment} text={marker.text} color={marker.color ?? accent} y={marker.y ?? depth + 0.08} scale={marker.scale ?? 1} />
      ))}
    </group>
  );
}

function StickyOrbitControls({
  view,
  radius,
  defaultPosition
}: {
  view: 'iso' | 'top';
  radius: number;
  defaultPosition: [number, number, number];
}) {
  const controlsRef = useRef<any>(null);
  const isInteractingRef = useRef(false);
  const { camera, invalidate } = useThree();
  const defaultTarget = useMemo(() => new THREE.Vector3(0, view === 'top' ? 0.42 : 0.34, 0), [view]);
  const defaultCameraPosition = useMemo(() => new THREE.Vector3(...defaultPosition), [defaultPosition]);

  useEffect(() => {
    camera.position.copy(defaultCameraPosition);
    camera.lookAt(defaultTarget);
    if (controlsRef.current) {
      controlsRef.current.target.copy(defaultTarget);
      controlsRef.current.update();
    }
    invalidate();
  }, [camera, defaultCameraPosition, defaultTarget, invalidate]);

  useFrame((state, delta) => {
    if (isInteractingRef.current || !controlsRef.current) return;
    if (view !== 'top') return;

    const ease = 1 - Math.exp(-delta * 5.6);
    controlsRef.current.target.lerp(defaultTarget, ease);
    state.camera.position.lerp(defaultCameraPosition, ease);
    state.camera.lookAt(controlsRef.current.target);
    controlsRef.current.update();
  });

  const controlProps =
    view === 'top'
      ? {
          minPolarAngle: 0.001,
          maxPolarAngle: 0.56,
          minAzimuthAngle: -Math.PI,
          maxAzimuthAngle: Math.PI,
          enableRotate: true,
          minDistance: radius * 0.9,
          maxDistance: radius * 6.2
        }
      : {
          minPolarAngle: 0.62,
          maxPolarAngle: 1.1,
          minAzimuthAngle: -Math.PI / 4,
          maxAzimuthAngle: Math.PI / 4,
          enableRotate: true,
          minDistance: radius * 1.05,
          maxDistance: radius * 7.2
        };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan
      enableZoom
      enableRotate={controlProps.enableRotate}
      enableDamping
      dampingFactor={0.12}
      target={[defaultTarget.x, defaultTarget.y, defaultTarget.z]}
      minDistance={controlProps.minDistance}
      maxDistance={controlProps.maxDistance}
      minPolarAngle={controlProps.minPolarAngle}
      maxPolarAngle={controlProps.maxPolarAngle}
      minAzimuthAngle={controlProps.minAzimuthAngle}
      maxAzimuthAngle={controlProps.maxAzimuthAngle}
      onStart={() => {
        isInteractingRef.current = true;
      }}
      onEnd={() => {
        isInteractingRef.current = false;
      }}
    />
  );
}

function ObjectCanvasViewport({
  bounds,
  accent,
  height,
  view = 'iso',
  children
}: {
  bounds: PointBounds;
  accent: string;
  height: number;
  view?: 'iso' | 'top';
  children: ReactNode;
}) {
  const radius = Math.max(bounds.radius, 3);
  const cameraPosition =
    view === 'top'
      ? ([0.001, radius * 3.6, 0.001] as [number, number, number])
      : ([radius * 1.7, radius * 1.22, radius * 1.68] as [number, number, number]);

  return (
    <View
      style={{
        width: '100%',
        height,
        background: '#05070a'
      }}
      frames={1}
    >
      <PerspectiveCamera makeDefault position={cameraPosition} fov={32} />
      <color attach="background" args={[UI_THEME.bg]} />
      <fog attach="fog" args={[UI_THEME.bg, radius * 4.5, radius * 8.6]} />
      <ambientLight intensity={0.88} />
      <hemisphereLight intensity={0.46} color="#f7fbff" groundColor="#061419" />
      <directionalLight position={[7, 9, 6]} intensity={1.18} color="#f6fbff" castShadow />
      <directionalLight position={[-6, 5, -7]} intensity={0.56} color={UI_THEME.cyan} />
      <directionalLight position={[4, 3, -8]} intensity={0.3} color={accent} />
      <directionalLight position={[-3, 2.2, 7]} intensity={0.2} color={UI_THEME.green} />
      <gridHelper args={[radius * 6, 12, accent, '#0d171d']} position={[0, -0.01, 0]} />
      <group position={[-bounds.centerX, 0, -bounds.centerY]}>{children}</group>
      <StickyOrbitControls view={view} radius={radius} defaultPosition={cameraPosition} />
    </View>
  );
}

function CardSvg({ entry, accent }: { entry: CatalogueEntry; accent: string }) {
  const bounds = pointBounds([...entry.leftPoints, ...entry.rightPoints]);

  return (
    <ObjectCanvasViewport bounds={bounds} accent={accent} height={190} view="iso">
      <ExtrudedPolygonSolid
        points={entry.leftPoints}
        seams={entry.leftSeams}
        color={entry.leftPart.fill}
        accent={accent}
        depth={0.62}
        edgeColor="#f3f7fb"
        seamColor="#14252c"
        markers={[{ segment: entry.shared, text: `${entry.leftPart.id === 'parallelogram' ? 'P' : 'T'}:${faceLabel(entry.leftFace.id)}`, color: '#e2edf7', y: 0.78, scale: 0.88 }]}
      />
      <ExtrudedPolygonSolid
        points={entry.rightPoints}
        seams={entry.rightSeams}
        color={entry.rightPart.fill}
        accent={accent}
        depth={0.62}
        opacity={0.74}
        edgeColor="#e0e7ee"
        seamColor="#182a31"
        highlight={entry.shared}
        markers={[{ segment: entry.shared, text: `${entry.rightPart.id === 'parallelogram' ? 'P' : 'T'}:${faceLabel(entry.rightFace.id)}`, color: accent, y: 0.98, scale: 0.9 }]}
      />
    </ObjectCanvasViewport>
  );
}

function PartGlyph({ part, accent }: { part: PartDef; accent: string }) {
  const bounds = pointBounds(part.points);

  return (
    <ObjectCanvasViewport bounds={bounds} accent={accent} height={120} view="iso">
      <ExtrudedPolygonSolid
        points={part.points}
        seams={part.seams}
        color={part.fill}
        accent={accent}
        depth={0.6}
        edgeColor="#f1f6fa"
        seamColor="#133139"
        markers={part.faces.map((face) => ({ segment: [face.start, face.end] as Segment, text: faceLabel(face.id), color: face.type === 'slant' ? UI_THEME.teal : UI_THEME.cyan, y: 0.82, scale: 0.82 }))}
      />
    </ObjectCanvasViewport>
  );
}

type ScaffoldPrimitive =
  | { id: string; kind: 'cube'; x: number; y: number }
  | { id: string; kind: 'triangle'; x: number; y: number; orientation: 'ne' | 'nw' | 'se' | 'sw' };

type ScaffoldVariant = {
  id: string;
  code: string;
  label: string;
  summary: string;
  branchType: string;
  accent: string;
  primitives: ScaffoldPrimitive[];
  inventory: string[];
};

const SCAFFOLD_VARIANTS: ScaffoldVariant[] = [
  {
    id: 'scf-01',
    code: 'SCF-01',
    label: 'Horizontal lift',
    summary: '8 cubes + 3 triangles // long run with a single 45° branch into a short elevated cap.',
    branchType: '45° LIFT',
    accent: UI_THEME.teal,
    primitives: [
      { id: 'c-01', kind: 'cube', x: 0, y: 3 },
      { id: 'c-02', kind: 'cube', x: 1, y: 3 },
      { id: 'c-03', kind: 'cube', x: 2, y: 3 },
      { id: 'c-04', kind: 'cube', x: 3, y: 3 },
      { id: 'c-05', kind: 'cube', x: 4, y: 3 },
      { id: 'c-06', kind: 'cube', x: 5, y: 3 },
      { id: 'c-07', kind: 'cube', x: 4, y: 1 },
      { id: 'c-08', kind: 'cube', x: 5, y: 1 },
      { id: 't-01', kind: 'triangle', x: 2, y: 2, orientation: 'ne' },
      { id: 't-02', kind: 'triangle', x: 3, y: 2, orientation: 'sw' },
      { id: 't-03', kind: 'triangle', x: 3, y: 1, orientation: 'ne' }
    ],
    inventory: [
      'Bottom run: 6 cube panels',
      'Upper run: 2 cube panels',
      'Branch link: 3 triangle panels'
    ]
  },
  {
    id: 'scf-02',
    code: 'SCF-02',
    label: 'Rising bridge',
    summary: '5 cubes + 3 triangles // lower 3-cube run stepping through a handed bridge into a 2-cube cap.',
    branchType: 'RISING BRIDGE',
    accent: UI_THEME.cyan,
    primitives: [
      { id: 'c-01', kind: 'cube', x: 0, y: 0 },
      { id: 'c-02', kind: 'cube', x: 1, y: 0 },
      { id: 'c-03', kind: 'cube', x: 2, y: 0 },
      { id: 'c-04', kind: 'cube', x: 4, y: 2 },
      { id: 'c-05', kind: 'cube', x: 5, y: 2 },
      { id: 't-01', kind: 'triangle', x: 2, y: 1, orientation: 'se' },
      { id: 't-02', kind: 'triangle', x: 3, y: 1, orientation: 'nw' },
      { id: 't-03', kind: 'triangle', x: 3, y: 2, orientation: 'se' }
    ],
    inventory: [
      'Lower run: 3 cube panels',
      'Upper run: 2 cube panels',
      'Bridge link: 3 triangle panels'
    ]
  },
  {
    id: 'scf-03',
    code: 'SCF-03',
    label: 'Elbow lift',
    summary: '4 cubes + 3 triangles // 2-cube vertical stem bending through a 3-triangle elbow into a 2-cube top run.',
    branchType: 'ELBOW LIFT',
    accent: UI_THEME.green,
    primitives: [
      { id: 'c-01', kind: 'cube', x: 0, y: 0 },
      { id: 'c-02', kind: 'cube', x: 0, y: 1 },
      { id: 'c-03', kind: 'cube', x: 2, y: 3 },
      { id: 'c-04', kind: 'cube', x: 3, y: 3 },
      { id: 't-01', kind: 'triangle', x: 0, y: 2, orientation: 'se' },
      { id: 't-02', kind: 'triangle', x: 1, y: 2, orientation: 'nw' },
      { id: 't-03', kind: 'triangle', x: 1, y: 3, orientation: 'se' }
    ],
    inventory: [
      'Vertical stem: 2 cube panels',
      'Top run: 2 cube panels',
      'Elbow link: 3 triangle panels'
    ]
  }
];

function scaffoldPrimitivePoints(primitive: ScaffoldPrimitive): Point[] {
  if (primitive.kind === 'cube') {
    return [
      [primitive.x, primitive.y],
      [primitive.x + 1, primitive.y],
      [primitive.x + 1, primitive.y + 1],
      [primitive.x, primitive.y + 1]
    ];
  }

  switch (primitive.orientation) {
    case 'ne':
      return [
        [primitive.x, primitive.y + 1],
        [primitive.x + 1, primitive.y + 1],
        [primitive.x + 1, primitive.y]
      ];
    case 'nw':
      return [
        [primitive.x, primitive.y],
        [primitive.x, primitive.y + 1],
        [primitive.x + 1, primitive.y + 1]
      ];
    case 'se':
      return [
        [primitive.x, primitive.y],
        [primitive.x + 1, primitive.y],
        [primitive.x + 1, primitive.y + 1]
      ];
    case 'sw':
      return [
        [primitive.x, primitive.y],
        [primitive.x + 1, primitive.y],
        [primitive.x, primitive.y + 1]
      ];
  }
}

function scaffoldBraceSegments(primitive: ScaffoldPrimitive): Segment[] {
  if (primitive.kind === 'cube') {
    return [
      [[primitive.x + 0.12, primitive.y + 0.12], [primitive.x + 0.88, primitive.y + 0.88]],
      [[primitive.x + 0.88, primitive.y + 0.12], [primitive.x + 0.12, primitive.y + 0.88]]
    ];
  }

  switch (primitive.orientation) {
    case 'ne':
      return [[[primitive.x + 0.18, primitive.y + 0.84], [primitive.x + 0.82, primitive.y + 0.18]]];
    case 'nw':
      return [[[primitive.x + 0.18, primitive.y + 0.18], [primitive.x + 0.82, primitive.y + 0.82]]];
    case 'se':
      return [[[primitive.x + 0.18, primitive.y + 0.18], [primitive.x + 0.82, primitive.y + 0.82]]];
    case 'sw':
      return [[[primitive.x + 0.18, primitive.y + 0.18], [primitive.x + 0.82, primitive.y + 0.82]]];
  }
}

function scaffoldVertices(primitive: ScaffoldPrimitive) {
  const points = scaffoldPrimitivePoints(primitive);
  const unique = new Map(points.map((point) => [formatPoint(point), point]));
  return Array.from(unique.values());
}

function countScaffoldPrimitives(primitives: ScaffoldPrimitive[]) {
  const cubes = primitives.filter((primitive) => primitive.kind === 'cube').length;
  const triangles = primitives.length - cubes;
  return { cubes, triangles, total: primitives.length };
}

const STAIR_UNIT = 3.5;
const STAIR_LOWER_FACE_3D: [number, number, number][] = [
  [0, 0, 0],
  [STAIR_UNIT, 0, 0],
  [STAIR_UNIT, STAIR_UNIT, 0],
  [0, STAIR_UNIT, 0],
  [0, 0, 0]
];
const STAIR_UPPER_FACE_3D: [number, number, number][] = [
  [STAIR_UNIT, STAIR_UNIT, STAIR_UNIT * 2],
  [STAIR_UNIT * 2, STAIR_UNIT, STAIR_UNIT * 2],
  [STAIR_UNIT * 2, STAIR_UNIT * 2, STAIR_UNIT * 2],
  [STAIR_UNIT, STAIR_UNIT * 2, STAIR_UNIT * 2],
  [STAIR_UNIT, STAIR_UNIT, STAIR_UNIT * 2]
];
const STAIR_PLAN_BOUNDS: Point[] = [
  [0, 0],
  [STAIR_UNIT * 2, 0],
  [STAIR_UNIT * 2, STAIR_UNIT * 2],
  [0, STAIR_UNIT * 2]
];

function StairModuleSolid({ accent }: { accent: string }) {
  const geometry = useMemo(() => {
    const vertices = new Float32Array([
      0, 0, 0,
      STAIR_UNIT, 0, 0,
      STAIR_UNIT, STAIR_UNIT, 0,
      0, STAIR_UNIT, 0,
      STAIR_UNIT, STAIR_UNIT, STAIR_UNIT * 2,
      STAIR_UNIT * 2, STAIR_UNIT, STAIR_UNIT * 2,
      STAIR_UNIT * 2, STAIR_UNIT * 2, STAIR_UNIT * 2,
      STAIR_UNIT, STAIR_UNIT * 2, STAIR_UNIT * 2
    ]);

    const indices = [
      0, 2, 1, 0, 3, 2,
      4, 5, 6, 4, 6, 7,
      0, 1, 5, 0, 5, 4,
      1, 2, 6, 1, 6, 5,
      2, 3, 7, 2, 7, 6,
      3, 0, 4, 3, 4, 7
    ];

    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  return (
    <group>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color="#7dd3fc" metalness={0.16} roughness={0.4} />
        <Edges scale={1.002} threshold={15} color="#f1f6fa" />
      </mesh>
      <Line points={STAIR_LOWER_FACE_3D.map((point) => [point[0], point[1], point[2] + 0.03] as [number, number, number])} color={UI_THEME.green} lineWidth={2} />
      <Line points={STAIR_UPPER_FACE_3D.map((point) => [point[0], point[1], point[2] + 0.03] as [number, number, number])} color={accent} lineWidth={2.2} />
      <Text position={[STAIR_UNIT * 0.5, STAIR_UNIT * 0.5, -0.16]} fontSize={0.28} color={UI_THEME.green} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor={UI_THEME.bgDeep}>
        LOWER FACE
      </Text>
      <Text position={[STAIR_UNIT * 1.5, STAIR_UNIT * 1.5, STAIR_UNIT * 2 + 0.16]} fontSize={0.28} color={accent} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor={UI_THEME.bgDeep}>
        UPPER FACE
      </Text>
    </group>
  );
}

function StairModuleCanvas({ accent, height = 260, view = 'iso' }: { accent: string; height?: number; view?: 'iso' | 'top' }) {
  const bounds = pointBounds(STAIR_PLAN_BOUNDS);

  return (
    <ObjectCanvasViewport bounds={bounds} accent={accent} height={height} view={view}>
      <StairModuleSolid accent={accent} />
    </ObjectCanvasViewport>
  );
}

function ScaffoldPrimitiveSolid({ primitive, accent }: { primitive: ScaffoldPrimitive; accent: string }) {
  return (
    <ExtrudedPolygonSolid
      points={scaffoldPrimitivePoints(primitive)}
      seams={[]}
      color={primitive.kind === 'cube' ? '#99b93a' : '#b7cf4b'}
      accent={accent}
      depth={0.86}
      edgeColor="#f1f6fa"
      seamColor={primitive.kind === 'cube' ? '#17646c' : '#1e7372'}
    />
  );
}

function ScaffoldObjectCanvas({
  primitives,
  accent,
  height = 220,
  view = 'iso'
}: {
  primitives: ScaffoldPrimitive[];
  accent: string;
  height?: number;
  view?: 'iso' | 'top';
}) {
  const bounds = pointBounds(primitives.flatMap(scaffoldPrimitivePoints));

  return (
    <ObjectCanvasViewport bounds={bounds} accent={accent} height={height} view={view}>
      {primitives.map((primitive) => (
        <ScaffoldPrimitiveSolid key={primitive.id} primitive={primitive} accent={accent} />
      ))}
    </ObjectCanvasViewport>
  );
}

function ScaffoldComponentSvg({
  primitives,
  idPrefix,
  height = 220
}: {
  primitives: ScaffoldPrimitive[];
  idPrefix: string;
  height?: number;
}) {
  const allPoints = primitives.flatMap(scaffoldPrimitivePoints).map(toSvgPoint);
  const minX = Math.min(...allPoints.map((point) => point[0]));
  const maxX = Math.max(...allPoints.map((point) => point[0]));
  const minY = Math.min(...allPoints.map((point) => point[1]));
  const maxY = Math.max(...allPoints.map((point) => point[1]));
  const padding = 0.6;
  const viewBox = `${round(minX - padding)} ${round(minY - padding)} ${round(maxX - minX + padding * 2)} ${round(maxY - minY + padding * 2)}`;
  const patternId = `${idPrefix}-mesh`;
  const filterId = `${idPrefix}-glow`;

  const gridXs = Array.from({ length: Math.ceil(maxX - minX + padding * 2) + 1 }, (_, index) => round(minX - padding + index));
  const gridYs = Array.from({ length: Math.ceil(maxY - minY + padding * 2) + 1 }, (_, index) => round(minY - padding + index));

  return (
    <svg viewBox={viewBox} width="100%" height={height} style={{ display: 'block' }}>
      <defs>
        <pattern id={patternId} width="0.12" height="0.12" patternUnits="userSpaceOnUse">
          <rect width="0.12" height="0.12" fill="#9bba28" />
          <circle cx="0.06" cy="0.06" r="0.017" fill="#d6ee43" opacity="0.9" />
        </pattern>
        <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="0.08" floodColor={UI_THEME.teal} floodOpacity="0.16" />
        </filter>
      </defs>

      <rect x={round(minX - padding)} y={round(minY - padding)} width={round(maxX - minX + padding * 2)} height={round(maxY - minY + padding * 2)} fill="#05070a" rx="0.65" />

      {gridXs.map((x, index) => (
        <line key={`grid-v-${index}`} x1={x} y1={round(minY - padding)} x2={x} y2={round(maxY + padding)} stroke="rgba(255,255,255,0.035)" strokeWidth={0.03} />
      ))}
      {gridYs.map((y, index) => (
        <line key={`grid-h-${index}`} x1={round(minX - padding)} y1={y} x2={round(maxX + padding)} y2={y} stroke="rgba(255,255,255,0.035)" strokeWidth={0.03} />
      ))}

      {primitives.map((primitive) => {
        const points = scaffoldPrimitivePoints(primitive);
        return (
          <polygon
            key={`${primitive.id}-fill`}
            points={pointsToString(points)}
            fill={`url(#${patternId})`}
            stroke="#d7dbe1"
            strokeWidth={0.1}
            strokeLinejoin="round"
            filter={`url(#${filterId})`}
          />
        );
      })}

      {primitives.flatMap((primitive) => scaffoldBraceSegments(primitive).map((segment, index) => ({ primitive, segment, index }))).map(({ primitive, segment, index }) => {
        const [start, end] = segment.map(toSvgPoint) as Segment;
        return <line key={`${primitive.id}-brace-${index}`} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke="#1f7b77" strokeWidth={0.085} strokeLinecap="round" />;
      })}

      {primitives.flatMap((primitive) => scaffoldVertices(primitive).map((vertex) => ({ primitive, vertex }))).map(({ primitive, vertex }, index) => {
        const [x, y] = toSvgPoint(vertex);
        return <circle key={`${primitive.id}-node-${index}`} cx={x} cy={y} r={0.07} fill="#d7dbe1" />;
      })}
    </svg>
  );
}

type Point3 = [number, number, number];

function toIsoPlanPoint(point: Point): Point {
  return [round((point[0] - point[1]) * 0.94), round((point[0] + point[1]) * 0.54)];
}

function toIso3Point(point: Point3): Point {
  return [round((point[0] - point[1]) * 0.94), round((point[0] + point[1]) * 0.54 - point[2] * 0.82)];
}

function isoPointsToString(points: Point[]) {
  return points.map((point) => {
    const [x, y] = toIsoPlanPoint(point);
    return `${x},${y}`;
  }).join(' ');
}

function pointCloudBounds(points: Point[]) {
  return {
    minX: Math.min(...points.map((point) => point[0])),
    maxX: Math.max(...points.map((point) => point[0])),
    minY: Math.min(...points.map((point) => point[1])),
    maxY: Math.max(...points.map((point) => point[1]))
  };
}

function scaffoldSideFill(primitive: ScaffoldPrimitive, normal: Point) {
  if (primitive.kind === 'cube') {
    return normal[0] > normal[1] ? '#738c2c' : '#5a6c22';
  }
  return normal[0] > normal[1] ? '#839a31' : '#687b25';
}

function visibleScaffoldEdges(points: Point[]) {
  const visible: Array<{ start: Point; end: Point; normal: Point; index: number }> = [];

  for (let index = 0; index < points.length; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % points.length];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const normal: Point = [dy, -dx];
    if (normal[0] + normal[1] > EPS) {
      visible.push({ start, end, normal, index });
    }
  }

  return visible;
}

function ScaffoldIsometricSvg({
  primitives,
  idPrefix,
  height = 220,
  accent = UI_THEME.cyan
}: {
  primitives: ScaffoldPrimitive[];
  idPrefix: string;
  height?: number;
  accent?: string;
}) {
  const extrusionHeight = 0.86;
  const shadowOffset: Point = [0.42, 0.48];
  const orderedPrimitives = [...primitives].sort((a, b) => {
    const aPoints = scaffoldPrimitivePoints(a);
    const bPoints = scaffoldPrimitivePoints(b);
    const aScore = aPoints.reduce((sum, point) => sum + point[0] + point[1], 0) / aPoints.length;
    const bScore = bPoints.reduce((sum, point) => sum + point[0] + point[1], 0) / bPoints.length;
    return aScore - bScore;
  });

  const projectedPoints = orderedPrimitives.flatMap((primitive) => {
    const footprint = scaffoldPrimitivePoints(primitive);
    return [
      ...footprint.map((point) => toIso3Point([point[0], point[1], 0])),
      ...footprint.map((point) => toIso3Point([point[0], point[1], extrusionHeight]))
    ];
  });
  const bounds = pointCloudBounds([...projectedPoints, ...projectedPoints.map((point) => add(point, shadowOffset))]);
  const padding = 1.05;
  const viewBox = `${round(bounds.minX - padding)} ${round(bounds.minY - padding)} ${round(bounds.maxX - bounds.minX + padding * 2)} ${round(bounds.maxY - bounds.minY + padding * 2)}`;
  const cubePatternId = `${idPrefix}-iso-cube`;
  const trianglePatternId = `${idPrefix}-iso-triangle`;

  return (
    <svg viewBox={viewBox} width="100%" height={height} style={{ display: 'block' }}>
      <defs>
        <pattern id={cubePatternId} width="0.18" height="0.18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="0.18" height="0.18" fill="#97b437" />
          <line x1="0" y1="0.09" x2="0.18" y2="0.09" stroke="#d9ef58" strokeWidth="0.025" opacity="0.55" />
        </pattern>
        <pattern id={trianglePatternId} width="0.18" height="0.18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="0.18" height="0.18" fill="#afc844" />
          <line x1="0" y1="0.09" x2="0.18" y2="0.09" stroke="#edf78a" strokeWidth="0.025" opacity="0.52" />
        </pattern>
      </defs>

      <rect x={round(bounds.minX - padding)} y={round(bounds.minY - padding)} width={round(bounds.maxX - bounds.minX + padding * 2)} height={round(bounds.maxY - bounds.minY + padding * 2)} fill="#05070a" rx="0.7" />
      <line x1={round(bounds.minX - padding + 0.6)} y1={round(bounds.maxY + padding - 0.5)} x2={round(bounds.minX - padding + 2.3)} y2={round(bounds.maxY + padding - 0.5)} stroke={accent} strokeWidth={0.08} strokeLinecap="round" />
      <line x1={round(bounds.minX - padding + 0.6)} y1={round(bounds.maxY + padding - 0.5)} x2={round(bounds.minX - padding + 1.45)} y2={round(bounds.maxY + padding - 1.05)} stroke={UI_THEME.teal} strokeWidth={0.08} strokeLinecap="round" />

      {orderedPrimitives.map((primitive) => {
        const footprint = scaffoldPrimitivePoints(primitive);
        const shadowPoints = footprint.map((point) => add(toIso3Point([point[0], point[1], 0]), shadowOffset));
        return <polygon key={`${primitive.id}-shadow`} points={shadowPoints.map((point) => `${point[0]},${point[1]}`).join(' ')} fill="rgba(0,0,0,0.34)" stroke="none" />;
      })}

      {orderedPrimitives.map((primitive) => {
        const footprint = scaffoldPrimitivePoints(primitive);
        const visibleEdges = visibleScaffoldEdges(footprint);

        return (
          <g key={`${primitive.id}-prism`}>
            {visibleEdges.map((edge) => {
              const sidePoints = [
                toIso3Point([edge.start[0], edge.start[1], 0]),
                toIso3Point([edge.end[0], edge.end[1], 0]),
                toIso3Point([edge.end[0], edge.end[1], extrusionHeight]),
                toIso3Point([edge.start[0], edge.start[1], extrusionHeight])
              ];
              return (
                <polygon
                  key={`${primitive.id}-side-${edge.index}`}
                  points={sidePoints.map((point) => `${point[0]},${point[1]}`).join(' ')}
                  fill={scaffoldSideFill(primitive, edge.normal)}
                  stroke="rgba(215,219,225,0.72)"
                  strokeWidth={0.08}
                  strokeLinejoin="round"
                />
              );
            })}

            <polygon
              points={footprint.map((point) => toIso3Point([point[0], point[1], extrusionHeight])).map((point) => `${point[0]},${point[1]}`).join(' ')}
              fill={primitive.kind === 'cube' ? `url(#${cubePatternId})` : `url(#${trianglePatternId})`}
              stroke="#d7dbe1"
              strokeWidth={0.1}
              strokeLinejoin="round"
            />
          </g>
        );
      })}

      {orderedPrimitives.flatMap((primitive) => scaffoldBraceSegments(primitive).map((segment, index) => ({ primitive, segment, index }))).map(({ primitive, segment, index }) => {
        const [start, end] = segment.map((point) => toIso3Point([point[0], point[1], extrusionHeight + 0.01])) as Segment;
        return <line key={`${primitive.id}-brace-iso-${index}`} x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} stroke="#1b6d72" strokeWidth={0.085} strokeLinecap="round" />;
      })}

      {orderedPrimitives.flatMap((primitive) => scaffoldVertices(primitive).map((vertex) => ({ primitive, vertex }))).map(({ primitive, vertex }, index) => {
        const [x, y] = toIso3Point([vertex[0], vertex[1], extrusionHeight]);
        return <circle key={`${primitive.id}-node-iso-${index}`} cx={x} cy={y} r={0.07} fill="#d7dbe1" />;
      })}
    </svg>
  );
}

type CanvasPresetId = 'encoded-spine' | 'field-cluster' | 'dense-core' | 'lateral-drift';
type OverlayKey = 'field' | 'links' | 'parts';

type CanvasPreset = {
  id: CanvasPresetId;
  code: string;
  label: string;
  description: string;
  accent: string;
  moduleCount: number;
  step: number;
  jitter: number;
  angleNoise: number;
  outwardBias: number;
  branchBias: number;
  fieldGain: number;
  parallelogramBias: number;
  axisAngles: number[];
  ruleDeck: string[];
};

type CanvasNode = {
  id: string;
  moduleId: PartKey;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  depth: number;
  signal: number;
  parentId?: string;
};

type CanvasEdge = {
  from: string;
  to: string;
  strength: number;
};

type CanvasFieldPoint = {
  x: number;
  y: number;
  radius: number;
  opacity: number;
};

type CanvasScene = {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  fieldPoints: CanvasFieldPoint[];
  width: number;
  height: number;
  depth: number;
  centerBias: number;
};

const CANVAS_PRESETS: CanvasPreset[] = [
  {
    id: 'encoded-spine',
    code: 'PRS-01',
    label: 'Encoded spine',
    description: 'Directional chain with controlled drift. Good for testing whether the grammar produces readable trunks and hinged deviations.',
    accent: UI_THEME.green,
    moduleCount: 20,
    step: 56,
    jitter: 18,
    angleNoise: 0.4,
    outwardBias: 0.62,
    branchBias: 0.42,
    fieldGain: 1.0,
    parallelogramBias: 0.58,
    axisAngles: [-50, -18, 18, 50],
    ruleDeck: ['slant ↔ slant only', 'flat ↔ flat only', 'equal-length locks', 'directional growth bias']
  },
  {
    id: 'field-cluster',
    code: 'PRS-02',
    label: 'Field cluster',
    description: 'Radial field condition with softer branching. Useful for reading envelope and overall footprint.',
    accent: UI_THEME.cyan,
    moduleCount: 24,
    step: 48,
    jitter: 24,
    angleNoise: 0.72,
    outwardBias: 0.45,
    branchBias: 0.25,
    fieldGain: 1.25,
    parallelogramBias: 0.5,
    axisAngles: [-90, -42, 0, 42, 90, 138],
    ruleDeck: ['slant ↔ slant only', 'flat ↔ flat only', 'whole-face adjacency', 'radial field spread']
  },
  {
    id: 'dense-core',
    code: 'PRS-03',
    label: 'Dense core',
    description: 'Compact inner cluster with short-range accretion. Good for testing density without losing local legibility.',
    accent: UI_THEME.teal,
    moduleCount: 28,
    step: 38,
    jitter: 12,
    angleNoise: 0.9,
    outwardBias: 0.32,
    branchBias: 0.18,
    fieldGain: 1.45,
    parallelogramBias: 0.65,
    axisAngles: [-135, -90, -45, 0, 45, 90, 135],
    ruleDeck: ['slant ↔ slant only', 'flat ↔ flat only', 'equal-length locks', 'compact clustering bias']
  },
  {
    id: 'lateral-drift',
    code: 'PRS-04',
    label: 'Lateral drift',
    description: 'Side-biased accretion field that exaggerates asymmetry and reveals how the two parts steer the aggregate.',
    accent: '#b4f5eb',
    moduleCount: 22,
    step: 52,
    jitter: 20,
    angleNoise: 0.56,
    outwardBias: 0.58,
    branchBias: 0.35,
    fieldGain: 1.1,
    parallelogramBias: 0.44,
    axisAngles: [-12, 12, 28, -28, 168, -168],
    ruleDeck: ['slant ↔ slant only', 'flat ↔ flat only', 'whole-face adjacency', 'lateral asymmetry bias']
  }
];

function mulberry32(seed: number) {
  let value = seed >>> 0;
  return function next() {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input: string) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

function degreesToRadians(value: number) {
  return (value * Math.PI) / 180;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function distance(a: Point, b: Point) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function chooseParent(nodes: CanvasNode[], preset: CanvasPreset, rng: () => number) {
  const weights = nodes.map((node, index) => {
    const frontierBoost = 0.55 + (index / Math.max(1, nodes.length - 1)) * (0.9 + preset.outwardBias);
    const depthPenalty = 1 / (1 + node.depth * preset.branchBias * 0.65);
    return frontierBoost * depthPenalty * (0.85 + node.signal * 0.3);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let threshold = rng() * total;
  for (let index = 0; index < nodes.length; index += 1) {
    threshold -= weights[index];
    if (threshold <= 0) return nodes[index];
  }
  return nodes[nodes.length - 1];
}

function generateCanvasScene(preset: CanvasPreset, density: number, seed: number): CanvasScene {
  const rng = mulberry32(hashSeed(`${preset.id}:${density}:${seed}`));
  const moduleTarget = Math.max(10, Math.round(preset.moduleCount * (0.55 + density / 75)));
  const nodes: CanvasNode[] = [
    {
      id: 'n0',
      moduleId: rng() < preset.parallelogramBias ? 'parallelogram' : 'trapezium',
      x: 0,
      y: 0,
      rotation: Math.floor(rng() * 4),
      scale: 9.5,
      depth: 0,
      signal: 1.25
    }
  ];
  const edges: CanvasEdge[] = [];

  for (let index = 1; index < moduleTarget; index += 1) {
    const parent = chooseParent(nodes, preset, rng);
    const axis = preset.axisAngles[Math.floor(rng() * preset.axisAngles.length)];
    let angle = degreesToRadians(axis) + (rng() - 0.5) * preset.angleNoise;
    if (rng() < preset.branchBias) {
      angle += degreesToRadians(rng() < 0.5 ? -48 : 48);
    }

    let step = preset.step * (0.74 + rng() * 0.62);
    let x = parent.x + Math.cos(angle) * step + (rng() - 0.5) * preset.jitter;
    let y = parent.y + Math.sin(angle) * step + (rng() - 0.5) * preset.jitter;

    for (let attempt = 0; attempt < 7; attempt += 1) {
      const nearest = Math.min(...nodes.map((node) => distance([x, y], [node.x, node.y])));
      if (nearest > preset.step * 0.58) break;
      angle += degreesToRadians(18 + attempt * 7) * (rng() < 0.5 ? -1 : 1);
      step *= 1.06;
      x = parent.x + Math.cos(angle) * step + (rng() - 0.5) * preset.jitter;
      y = parent.y + Math.sin(angle) * step + (rng() - 0.5) * preset.jitter;
    }

    const signal = 0.55 + rng() * 0.95;
    const moduleId: PartKey = rng() < preset.parallelogramBias ? 'parallelogram' : 'trapezium';
    const node: CanvasNode = {
      id: `n${index}`,
      moduleId,
      x,
      y,
      rotation: Math.floor(rng() * 4),
      scale: moduleId === 'parallelogram' ? 9 + rng() * 2.2 : 8 + rng() * 1.8,
      depth: parent.depth + 1,
      signal,
      parentId: parent.id
    };

    nodes.push(node);
    edges.push({ from: parent.id, to: node.id, strength: 0.16 + rng() * 0.46 });
  }

  const fieldPoints: CanvasFieldPoint[] = nodes.flatMap((node) => {
    const pointsPerNode = Math.max(4, Math.round((2 + density / 20) * preset.fieldGain));
    return Array.from({ length: pointsPerNode }, () => {
      const radius = (12 + rng() * 56) * (0.45 + node.signal * 0.35);
      const angle = rng() * Math.PI * 2;
      return {
        x: node.x + Math.cos(angle) * radius,
        y: node.y + Math.sin(angle) * radius,
        radius: 0.7 + rng() * 1.8,
        opacity: 0.04 + rng() * 0.18
      };
    });
  });

  const xs = nodes.map((node) => node.x);
  const ys = nodes.map((node) => node.y);
  const centerBias = nodes.reduce((sum, node) => sum + Math.hypot(node.x, node.y), 0) / nodes.length;

  return {
    nodes,
    edges,
    fieldPoints,
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
    depth: Math.max(...nodes.map((node) => node.depth)),
    centerBias
  };
}

function transformedPartPoints(moduleId: PartKey, rotation: number, scale: number) {
  return PART_INDEX[moduleId].points.map((point) => rotatePoint(point, rotation).map((value) => value * scale) as Point);
}

function transformedPartSeams(moduleId: PartKey, rotation: number, scale: number) {
  return PART_INDEX[moduleId].seams.map((segment) => segment.map((point) => rotatePoint(point, rotation).map((value) => value * scale) as Point) as Segment);
}

function pointsToSvgString(points: Point[]) {
  return points.map((point) => `${round(point[0])},${round(point[1])}`).join(' ');
}

function PanZoomViewport({
  children,
  height,
  accent,
  statusLabel,
  defaultScale = 1,
  minScale = 0.7,
  maxScale = 2.8
}: {
  children: ReactNode;
  height: number;
  accent: string;
  statusLabel: string;
  defaultScale?: number;
  minScale?: number;
  maxScale?: number;
}) {
  const [offset, setOffset] = useState<Point>([0, 0]);
  const [scale, setScale] = useState(defaultScale);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<null | { pointerId: number; startX: number; startY: number; originX: number; originY: number }>(null);

  function resetView() {
    setOffset([0, 0]);
    setScale(defaultScale);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: offset[0],
      originY: offset[1]
    };
    setDragging(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    setOffset([
      dragRef.current.originX + (event.clientX - dragRef.current.startX),
      dragRef.current.originY + (event.clientY - dragRef.current.startY)
    ]);
  }

  function endDrag(event?: ReactPointerEvent<HTMLDivElement>) {
    if (event && dragRef.current && dragRef.current.pointerId === event.pointerId) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // ignore capture release errors
      }
    }
    dragRef.current = null;
    setDragging(false);
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const pointerX = event.clientX - rect.left - rect.width / 2;
    const pointerY = event.clientY - rect.top - rect.height / 2;
    const factor = Math.exp(-event.deltaY * 0.0012);
    const nextScale = clamp(scale * factor, minScale, maxScale);
    const ratio = nextScale / scale;

    setOffset((current) => [
      current[0] - (pointerX - current[0]) * (ratio - 1),
      current[1] - (pointerY - current[1]) * (ratio - 1)
    ]);
    setScale(nextScale);
  }

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={dragging ? endDrag : undefined}
      onPointerCancel={endDrag}
      onWheel={onWheel}
      onDoubleClick={resetView}
      style={{
        position: 'relative',
        height,
        overflow: 'hidden',
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none',
        userSelect: 'none'
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `translate(${round(offset[0])}px, ${round(offset[1])}px) scale(${round(scale)})`,
          transformOrigin: '50% 50%',
          willChange: 'transform'
        }}
      >
        {children}
      </div>

      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          padding: '7px 10px',
          border: '1px solid rgba(255,255,255,0.08)',
          background: 'rgba(3,5,7,0.78)',
          backdropFilter: 'blur(12px)',
          fontSize: 10,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace'
        }}
      >
        <span style={{ color: accent }}>{statusLabel}</span>
        <span style={{ opacity: 0.54 }}>·</span>
        <span style={{ opacity: 0.72 }}>{Math.round(scale * 100)}%</span>
        <span style={{ opacity: 0.54 }}>·</span>
        <span style={{ opacity: 0.72 }}>drag / wheel</span>
        <button
          onClick={(event) => {
            event.stopPropagation();
            resetView();
          }}
          style={{
            appearance: 'none',
            border: `1px solid ${accent}`,
            background: 'rgba(255,255,255,0.03)',
            color: '#f8fafc',
            borderRadius: 999,
            padding: '5px 8px',
            fontSize: 10,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            fontFamily: 'inherit',
            cursor: 'pointer'
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

function CanvasModuleGlyph({
  node,
  accent,
  selected,
  onSelect
}: {
  node: CanvasNode;
  accent: string;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const points = transformedPartPoints(node.moduleId, node.rotation, node.scale);
  const seams = transformedPartSeams(node.moduleId, node.rotation, node.scale);
  const stroke = selected ? accent : 'rgba(255,255,255,0.8)';
  const fill = selected ? 'rgba(143,211,255,0.16)' : 'rgba(255,255,255,0.03)';

  return (
    <g transform={`translate(${round(node.x)},${round(node.y)})`} onMouseEnter={() => onSelect(node.id)} onClick={() => onSelect(node.id)} style={{ cursor: 'pointer' }}>
      {selected ? <circle cx={0} cy={0} r={node.scale * 2.4} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={0.8} strokeDasharray="2.2 3.4" /> : null}
      <polygon points={pointsToSvgString(points)} fill={fill} stroke={stroke} strokeWidth={1.05} strokeLinejoin="round" />
      {seams.map((segment, index) => (
        <line key={`${node.id}-seam-${index}`} x1={segment[0][0]} y1={segment[0][1]} x2={segment[1][0]} y2={segment[1][1]} stroke={selected ? accent : 'rgba(255,255,255,0.28)'} strokeWidth={0.9} />
      ))}
      <circle cx={0} cy={0} r={1.8} fill={selected ? accent : 'rgba(255,255,255,0.56)'} />
    </g>
  );
}

function OperatorCanvasSection() {
  const [presetId, setPresetId] = useState<CanvasPresetId>('encoded-spine');
  const [density, setDensity] = useState(58);
  const [seed, setSeed] = useState(1);
  const [overlays, setOverlays] = useState<Record<OverlayKey, boolean>>({ field: true, links: true, parts: true });
  const [selectedNodeId, setSelectedNodeId] = useState('n0');

  const preset = CANVAS_PRESETS.find((entry) => entry.id === presetId) ?? CANVAS_PRESETS[0];
  const scene = useMemo(() => generateCanvasScene(preset, density, seed), [preset, density, seed]);
  const selectedNode = scene.nodes.find((node) => node.id === selectedNodeId) ?? scene.nodes[0];
  const moduleMix = scene.nodes.reduce(
    (accumulator, node) => {
      accumulator[node.moduleId] += 1;
      return accumulator;
    },
    { parallelogram: 0, trapezium: 0 } as Record<PartKey, number>
  );

  const viewportWidth = 920;
  const viewportHeight = 620;
  const origin: Point = [viewportWidth / 2, viewportHeight / 2];
  const translatedField = scene.fieldPoints.map((point) => ({
    ...point,
    x: point.x + origin[0],
    y: point.y + origin[1]
  }));
  const translatedNodes = scene.nodes.map((node) => ({ ...node, x: node.x + origin[0], y: node.y + origin[1] }));
  const nodeIndex = Object.fromEntries(translatedNodes.map((node) => [node.id, node]));
  const orbitRings = [84, 148, 224, 298];
  const reticleAngles = [-78, -52, -28, 0, 28, 52, 78, 132, -132];

  return (
    <section
      style={{
        display: 'grid',
        gap: 16,
        padding: 18,
        borderRadius: 22,
        border: '1px solid rgba(255,255,255,0.08)',
        background:
          `radial-gradient(circle at 18% 0%, ${UI_THEME.glowCyan}, transparent 24%), radial-gradient(circle at 82% 14%, ${UI_THEME.glowTeal}, transparent 18%), radial-gradient(circle at 58% 100%, ${UI_THEME.glowGreen}, transparent 22%), linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.012)), ${UI_THEME.bgElevated}`
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', flexWrap: 'wrap' }}>
        <div style={{ display: 'grid', gap: 6, maxWidth: 820 }}>
          <div style={{ fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
            Agglomeration operator canvas // housing grammar
          </div>
          <div style={{ fontSize: 30, fontWeight: 650, letterSpacing: '-0.03em' }}>Rule-driven aggregation viewport</div>
          <div style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.74 }}>
            A first Palantir-style analysis canvas for testing how the housing parts accrete under different rule decks. The interaction model is intentionally simple: pick a preset, tune density, rerun the seed, and read the aggregate through a dense diagnostic field rather than a generic dashboard.
          </div>
        </div>

        <div style={{ display: 'grid', gap: 8, minWidth: 250, padding: 14, borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
          {[
            ['STATUS', 'OPERATOR READY'],
            ['CATALOGUE', 'HOUSING'],
            ['PRESET', preset.code],
            ['MODULES', String(scene.nodes.length)],
            ['LOCK CLASSES', '03']
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              <span style={{ opacity: 0.54 }}>{label}</span>
              <span style={{ color: '#dff7ff' }}>{value}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '280px minmax(0, 1fr) 260px', gap: 16, alignItems: 'start' }}>
        <aside style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Preset deck
            </div>
            {CANVAS_PRESETS.map((entry) => {
              const active = entry.id === preset.id;
              return (
                <button
                  key={entry.id}
                  onClick={() => setPresetId(entry.id)}
                  style={{
                    appearance: 'none',
                    border: `1px solid ${active ? entry.accent : 'rgba(255,255,255,0.08)'}`,
                    background: active ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.02)',
                    color: '#f8fafc',
                    padding: '12px 12px 11px',
                    borderRadius: 14,
                    textAlign: 'left',
                    display: 'grid',
                    gap: 5,
                    cursor: 'pointer'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
                    <span style={{ fontSize: 13, fontWeight: 650 }}>{entry.label}</span>
                    <span style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: active ? entry.accent : 'rgba(255,255,255,0.48)', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>{entry.code}</span>
                  </div>
                  <span style={{ fontSize: 12, lineHeight: 1.4, color: 'rgba(241,245,249,0.72)' }}>{entry.description}</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'grid', gap: 12, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline' }}>
                <span style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Signal density</span>
                <span style={{ fontSize: 11, color: '#d7e6f4', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>{density}</span>
              </div>
              <input type="range" min={24} max={88} value={density} onChange={(event) => setDensity(Number(event.target.value))} style={{ width: '100%', accentColor: preset.accent }} />
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Viewport layers</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {(['field', 'links', 'parts'] as OverlayKey[]).map((key) => (
                  <button
                    key={key}
                    onClick={() => setOverlays((current) => ({ ...current, [key]: !current[key] }))}
                    style={{
                      appearance: 'none',
                      border: `1px solid ${overlays[key] ? preset.accent : 'rgba(255,255,255,0.08)'}`,
                      background: overlays[key] ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)',
                      color: '#f8fafc',
                      borderRadius: 999,
                      padding: '7px 10px',
                      fontSize: 10,
                      textTransform: 'uppercase',
                      letterSpacing: '0.12em',
                      fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace',
                      cursor: 'pointer'
                    }}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => setSeed((current) => current + 1)}
              style={{
                appearance: 'none',
                border: `1px solid ${preset.accent}`,
                background: 'rgba(255,255,255,0.03)',
                color: '#f8fafc',
                borderRadius: 14,
                padding: '11px 12px',
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: '0.16em',
                fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace',
                cursor: 'pointer'
              }}
            >
              Rerun seed // {seed}
            </button>
          </div>

          <div style={{ display: 'grid', gap: 8, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Rule deck</div>
            {preset.ruleDeck.map((rule) => (
              <div key={rule} style={{ fontSize: 12, lineHeight: 1.5, color: '#d5dde7' }}>{rule}</div>
            ))}
          </div>
        </aside>

        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.56, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Canvas // {preset.label}
            </div>
            <div style={{ fontSize: 11, color: preset.accent, letterSpacing: '0.14em', textTransform: 'uppercase', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              {scene.nodes.length} modules // {scene.edges.length} locks
            </div>
          </div>

          <div style={{ borderRadius: 22, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', background: 'linear-gradient(180deg, rgba(255,255,255,0.028), rgba(255,255,255,0.01))' }}>
            <PanZoomViewport height={640} accent={preset.accent} statusLabel="canvas nav" defaultScale={1} minScale={0.72} maxScale={2.4}>
              <svg viewBox={`0 0 ${viewportWidth} ${viewportHeight}`} width="100%" height="640" style={{ display: 'block', background: '#040608' }}>
                <defs>
                  <radialGradient id="canvas-vignette">
                    <stop offset="0%" stopColor="rgba(255,255,255,0.03)" />
                    <stop offset="70%" stopColor="rgba(255,255,255,0.00)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0.65)" />
                  </radialGradient>
                </defs>

                <rect width={viewportWidth} height={viewportHeight} fill="#030406" />

                {Array.from({ length: 18 }).map((_, index) => {
                  const x = 20 + index * 50;
                  return <line key={`grid-x-${index}`} x1={x} y1={0} x2={x} y2={viewportHeight} stroke="rgba(255,255,255,0.03)" strokeWidth={0.8} />;
                })}
                {Array.from({ length: 14 }).map((_, index) => {
                  const y = 20 + index * 45;
                  return <line key={`grid-y-${index}`} x1={0} y1={y} x2={viewportWidth} y2={y} stroke="rgba(255,255,255,0.03)" strokeWidth={0.8} />;
                })}

                {orbitRings.map((radius) => (
                  <circle key={`ring-${radius}`} cx={origin[0]} cy={origin[1]} r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={0.8} />
                ))}

                {reticleAngles.map((angle) => {
                  const radians = degreesToRadians(angle);
                  const x = origin[0] + Math.cos(radians) * 360;
                  const y = origin[1] + Math.sin(radians) * 360;
                  return <line key={`reticle-${angle}`} x1={origin[0]} y1={origin[1]} x2={x} y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth={0.8} strokeDasharray="2.2 7.2" />;
                })}

                <line x1={origin[0]} y1={24} x2={origin[0]} y2={viewportHeight - 24} stroke="rgba(255,255,255,0.1)" strokeWidth={0.9} />
                <line x1={24} y1={origin[1]} x2={viewportWidth - 24} y2={origin[1]} stroke="rgba(255,255,255,0.08)" strokeWidth={0.9} />
                <circle cx={origin[0]} cy={origin[1]} r={6} fill={preset.accent} fillOpacity={0.92} />
                <circle cx={origin[0]} cy={origin[1]} r={18} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={1} />

                {overlays.field
                  ? translatedField.map((point, index) => (
                      <circle key={`field-${index}`} cx={round(point.x)} cy={round(point.y)} r={point.radius} fill={preset.accent} fillOpacity={point.opacity} />
                    ))
                  : null}

                {overlays.links
                  ? scene.edges.map((edge) => {
                      const from = nodeIndex[edge.from];
                      const to = nodeIndex[edge.to];
                      if (!from || !to) return null;
                      return <line key={`${edge.from}-${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="rgba(255,255,255,0.18)" strokeWidth={1 + edge.strength} strokeLinecap="round" />;
                    })
                  : null}

                {overlays.parts
                  ? translatedNodes.map((node) => (
                      <CanvasModuleGlyph key={node.id} node={node} accent={preset.accent} selected={node.id === selectedNode.id} onSelect={setSelectedNodeId} />
                    ))
                  : null}

                <rect width={viewportWidth} height={viewportHeight} fill="url(#canvas-vignette)" />

                <text x={34} y={42} fill="rgba(255,255,255,0.62)" fontSize={10} letterSpacing="2.6" style={{ textTransform: 'uppercase', fontFamily: 'Berkeley Mono, SF Mono, IBM Plex Mono, JetBrains Mono, monospace' }}>
                  AGGLOMERATION FIELD // {preset.code}
                </text>
                <text x={34} y={58} fill="rgba(255,255,255,0.38)" fontSize={11} style={{ fontFamily: 'Berkeley Mono, SF Mono, IBM Plex Mono, JetBrains Mono, monospace' }}>
                  seed {seed.toString().padStart(2, '0')} · density {density}
                </text>
              </svg>
            </PanZoomViewport>
          </div>
        </div>

        <aside style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Scene metrics</div>
            {[
              ['Footprint', `${Math.round(scene.width)} × ${Math.round(scene.height)}`],
              ['Depth', String(scene.depth)],
              ['Center bias', `${Math.round(scene.centerBias)}`],
              ['Connections', String(scene.edges.length)]
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                <span style={{ opacity: 0.54 }}>{label}</span>
                <span style={{ color: '#dff7ff' }}>{value}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Active module</div>
            <div style={{ display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 15, fontWeight: 650 }}>{selectedNode.moduleId === 'parallelogram' ? 'Parallelogram' : 'Trapezium'}</div>
              <div style={{ fontSize: 12, color: '#d3dde7', lineHeight: 1.45 }}>
                {selectedNode.moduleId === 'parallelogram'
                  ? 'Bidirectional carrier with two slanted and two flat interfaces.'
                  : 'Biased hinge / filter with one slanted and three flat interfaces.'}
              </div>
            </div>
            {[
              ['Node', selectedNode.id.toUpperCase()],
              ['Depth', String(selectedNode.depth)],
              ['Rotation', `${selectedNode.rotation * 90}°`],
              ['Signal', selectedNode.signal.toFixed(2)]
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                <span style={{ opacity: 0.54 }}>{label}</span>
                <span style={{ color: preset.accent }}>{value}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.025)' }}>
            <div style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>Module mix</div>
            {([
              ['Parallelogram', moduleMix.parallelogram, UI_THEME.cyan],
              ['Trapezium', moduleMix.trapezium, UI_THEME.teal]
            ] as const).map(([label, value, color]) => (
              <div key={label} style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12 }}>
                  <span>{label}</span>
                  <span style={{ color }}>{value}</span>
                </div>
                <div style={{ height: 6, borderRadius: 999, overflow: 'hidden', background: 'rgba(255,255,255,0.06)' }}>
                  <div style={{ width: `${clamp((value / scene.nodes.length) * 100, 4, 100)}%`, height: '100%', background: color }} />
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}

export function GameEmbed() {
  const [catalogueEventSource, setCatalogueEventSource] = useState<HTMLDivElement | null>(null);
  const countsByPair = Object.fromEntries(
    PAIR_ORDER.map(([leftKey, rightKey]) => {
      const key = `${leftKey}-${rightKey}`;
      return [key, CATALOGUE.filter((entry) => entry.pairKey === key).length];
    })
  ) as Record<string, number>;

  return (
    <div
      ref={setCatalogueEventSource}
      style={{
        position: 'relative',
        display: 'grid',
        gap: 20,
        color: '#f8fafc',
        fontFamily: '"Aptos","Aptos Narrow","IBM Plex Sans","Segoe UI Variable","Helvetica Neue",sans-serif',
        background:
          `radial-gradient(circle at 12% 0%, ${UI_THEME.glowCyan}, transparent 24%), radial-gradient(circle at 82% 6%, ${UI_THEME.glowTeal}, transparent 18%), radial-gradient(circle at 60% 100%, ${UI_THEME.glowGreen}, transparent 24%), linear-gradient(180deg, ${UI_THEME.bg} 0%, ${UI_THEME.bgDeep} 100%)`,
        padding: 22,
        borderRadius: 28,
        border: `1px solid ${UI_THEME.border}`,
        boxShadow: `0 36px 90px rgba(0,0,0,0.56), inset 0 1px 0 rgba(255,255,255,0.04), inset 0 0 0 1px rgba(94,234,212,0.04)`
      }}
    >
      {catalogueEventSource ? (
        <Canvas
          eventSource={catalogueEventSource}
          eventPrefix="client"
          frameloop="always"
          dpr={[1, 1.75]}
          shadows
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 0
          }}
        >
          <View.Port />
        </Canvas>
      ) : null}

      <div
        style={{
          display: 'grid',
          gap: 16,
          padding: 20,
          borderRadius: 22,
          border: `1px solid ${UI_THEME.borderStrong}`,
          background:
            `linear-gradient(135deg, rgba(125,211,252,0.08), rgba(8,15,20,0.86) 26%, rgba(8,15,20,0.92)), repeating-linear-gradient(90deg, rgba(125,211,252,0.035) 0 1px, transparent 1px 120px), ${UI_THEME.bgElevated}`
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 10, maxWidth: 820 }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.22em', opacity: 0.62, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              AGGLOMERATION CATALOGUE // PAIRWISE ADJACENCY PROTOCOL
            </div>
            <div style={{ fontSize: 34, lineHeight: 1.02, fontWeight: 650, letterSpacing: '-0.03em' }}>Housing parts interface matrix</div>
            <div style={{ maxWidth: 760, opacity: 0.74, lineHeight: 1.5, fontSize: 14 }}>
              A top-view truth set for legal 2-part assemblies. Every card below is a whole-face match only: slanted faces can only lock to slanted faces, flat faces can only lock to flat faces, and mismatched edge lengths are rejected.
            </div>
          </div>

          <div
            style={{
              minWidth: 240,
              display: 'grid',
              gap: 8,
              padding: 14,
              borderRadius: 18,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015))'
            }}
          >
            {[
              ['STATUS', 'ACTIVE'],
              ['MODE', 'MIRROR-REDUCED'],
              ['CANON', 'TOP VIEW'],
              ['VALID JOINS', String(CATALOGUE.length)]
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                <span style={{ opacity: 0.54 }}>{label}</span>
                <span style={{ color: '#d8f4ff' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {[
            `valid joins ${CATALOGUE.length}`,
            'slant ↔ slant only',
            'flat ↔ flat only',
            'equal-length faces only',
            'mirrored redundancies removed'
          ].map((tag) => (
            <div
              key={tag}
              style={{
                border: '1px solid rgba(255,255,255,0.09)',
                padding: '8px 12px',
                fontSize: 11,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace',
                background: 'rgba(255,255,255,0.03)',
                color: '#c9d2dc'
              }}
            >
              {tag}
            </div>
          ))}
        </div>
      </div>

      <OperatorCanvasSection />

      <section
        style={{
          display: 'grid',
          gap: 16,
          padding: 18,
          borderRadius: 22,
          border: '1px solid rgba(255,255,255,0.08)',
          background:
            `linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.012)), radial-gradient(circle at top right, ${UI_THEME.glowTeal}, transparent 18%), radial-gradient(circle at 10% 10%, ${UI_THEME.glowCyan}, transparent 18%), ${UI_THEME.bgElevated}`
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', flexWrap: 'wrap' }}>
          <div style={{ display: 'grid', gap: 6, maxWidth: 860 }}>
            <div style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Scaffold catalogue // comparative set
            </div>
            <div style={{ fontSize: 26, fontWeight: 650, letterSpacing: '-0.02em' }}>Three scaffold parts, one primitive language</div>
            <div style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.74 }}>
              All three scaffold variants shown together as a parts catalogue. Each card uses the same construction logic: explicit <strong>cube panels</strong> and <strong>triangle panels</strong>, rendered in both plan and extruded isometric view for quick comparison.
            </div>
          </div>

          <div style={{ display: 'grid', gap: 8, minWidth: 260, padding: 14, borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
            {[
              ['STATUS', 'CATALOGUED'],
              ['VARIANTS', String(SCAFFOLD_VARIANTS.length)],
              ['LOGIC', 'EXTRUDED PRIMITIVES'],
              ['VIEWS', 'ISO + PLAN']
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                <span style={{ opacity: 0.54 }}>{label}</span>
                <span style={{ color: '#dff7e8' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
          {SCAFFOLD_VARIANTS.map((variant) => {
            const counts = countScaffoldPrimitives(variant.primitives);
            return (
              <div
                key={variant.id}
                style={{
                  display: 'grid',
                  gap: 14,
                  padding: 16,
                  borderRadius: 20,
                  border: `1px solid ${variant.accent}26`,
                  background: `linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.012)), radial-gradient(circle at 12% 0%, ${variant.accent}14, transparent 24%), ${UI_THEME.panel}`,
                  boxShadow: `0 18px 36px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.03)`
                }}
              >
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.56, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                        {variant.code}
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 650 }}>{variant.label}</div>
                    </div>
                    <div style={{ color: variant.accent, fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      {variant.branchType}
                    </div>
                  </div>

                  <div style={{ fontSize: 13, lineHeight: 1.5, color: '#d1dbe6' }}>{variant.summary}</div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {[`${counts.cubes} cubes`, `${counts.triangles} triangles`, `${counts.total} total`].map((tag) => (
                      <div key={tag} style={{ padding: '6px 9px', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>{tag}</div>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 0.95fr', gap: 12 }}>
                  <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', background: 'linear-gradient(180deg, rgba(255,255,255,0.03), rgba(255,255,255,0.012))' }}>
                    <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)', fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.62, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      Extruded iso
                    </div>
                    <ScaffoldObjectCanvas primitives={variant.primitives} accent={variant.accent} height={220} view="iso" />
                  </div>

                  <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.08)', background: 'linear-gradient(180deg, rgba(255,255,255,0.03), rgba(255,255,255,0.012))' }}>
                    <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)', fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.62, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      Plan
                    </div>
                    <ScaffoldObjectCanvas primitives={variant.primitives} accent={variant.accent} height={220} view="top" />
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.56, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                    Primitive inventory
                  </div>
                  {variant.inventory.map((item) => (
                    <div key={item} style={{ fontSize: 12, lineHeight: 1.45, color: '#d3dde7' }}>{item}</div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section
        style={{
          display: 'grid',
          gap: 16,
          padding: 18,
          borderRadius: 22,
          border: `1px solid ${UI_THEME.borderStrong}`,
          background:
            `linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.012)), radial-gradient(circle at top right, ${UI_THEME.glowCyan}, transparent 20%), radial-gradient(circle at 10% 100%, ${UI_THEME.glowTeal}, transparent 22%), ${UI_THEME.bgElevated}`
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', flexWrap: 'wrap' }}>
          <div style={{ display: 'grid', gap: 6, maxWidth: 820 }}>
            <div style={{ fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Module prototype // stair
            </div>
            <div style={{ fontSize: 26, fontWeight: 650, letterSpacing: '-0.02em' }}>Diagonal loft stair module</div>
            <div style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.74 }}>
              Built from two retained <strong>vertical square faces</strong>: cube B is shifted <strong>3.5m right</strong>, <strong>3.5m across the plane</strong>, and <strong>3.5m up vertically</strong>. The module body is the loft between the <strong>outer lower vertical face</strong> and the <strong>outer upper vertical face</strong> — the same pair indicated by your sketch.
            </div>
          </div>

          <div style={{ display: 'grid', gap: 8, minWidth: 260, padding: 14, borderRadius: 16, border: `1px solid ${UI_THEME.border}`, background: UI_THEME.panelSoft }}>
            {[
              ['STATUS', 'PROTOTYPE'],
              ['BASE FACE', '1 SQUARE'],
              ['UPPER FACE', '1 SQUARE'],
              ['OFFSET', '3.5 / 3.5 / 3.5'],
              ['TYPE', 'LOFTED STAIR']
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                <span style={{ opacity: 0.54 }}>{label}</span>
                <span style={{ color: UI_THEME.cyan }}>{value}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '320px minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: `1px solid ${UI_THEME.border}`, background: UI_THEME.panelSoft }}>
              <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                Construction logic
              </div>
              {[
                'Cube B is displaced by one full grid cell in both plan axes.',
                'Cube B is also raised by one full grid cell vertically.',
                'Only the two extreme square faces are retained.',
                'Those faces are lofted to form a sheared stair body.'
              ].map((item) => (
                <div key={item} style={{ fontSize: 13, lineHeight: 1.5, color: '#d3dde7' }}>{item}</div>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 18, border: `1px solid ${UI_THEME.border}`, background: UI_THEME.panelSoft }}>
              <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                Notes
              </div>
              {[
                'Green outline marks the retained lower vertical face.',
                'Cyan outline marks the retained upper vertical face.',
                'This is built as a true 3D object card, ready for later rule integration.'
              ].map((item) => (
                <div key={item} style={{ fontSize: 13, lineHeight: 1.5, color: '#d3dde7' }}>{item}</div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.95fr', gap: 14 }}>
            <div style={{ borderRadius: 18, overflow: 'hidden', border: `1px solid ${UI_THEME.border}`, background: UI_THEME.panel }}>
              <div style={{ padding: '10px 12px', borderBottom: `1px solid ${UI_THEME.border}`, fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.62, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                Stair module // iso
              </div>
              <StairModuleCanvas accent={UI_THEME.cyan} height={280} view="iso" />
            </div>

            <div style={{ borderRadius: 18, overflow: 'hidden', border: `1px solid ${UI_THEME.border}`, background: UI_THEME.panel }}>
              <div style={{ padding: '10px 12px', borderBottom: `1px solid ${UI_THEME.border}`, fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.62, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                Stair module // sticky plan
              </div>
              <StairModuleCanvas accent={UI_THEME.cyan} height={280} view="top" />
            </div>
          </div>
        </div>
      </section>



      <div style={{ display: 'grid', gridTemplateColumns: '290px minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
        <aside style={{ display: 'grid', gap: 14 }}>
          <div
            style={{
              display: 'grid',
              gap: 12,
              padding: 16,
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.015))'
            }}
          >
            <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Protocol
            </div>
            {[
              '1. Slanted interfaces lock only to slanted interfaces.',
              '2. Flat interfaces lock only to flat interfaces.',
              '3. Whole-face coincidence is required — no partial edge cheats.',
              '4. Positive-area overlaps are rejected before a join is admitted.'
            ].map((rule) => (
              <div key={rule} style={{ fontSize: 13, lineHeight: 1.5, color: '#d5dde7' }}>{rule}</div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gap: 12,
              padding: 16,
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.015))'
            }}
          >
            <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Part index
            </div>

            {PARTS.map((part, index) => (
              <div
                key={part.id}
                style={{
                  display: 'grid',
                  gap: 10,
                  padding: 12,
                  borderRadius: 16,
                  border: '1px solid rgba(255,255,255,0.07)',
                  background: 'rgba(255,255,255,0.025)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 650 }}>{part.label}</div>
                    <div style={{ fontSize: 11, opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      PART_{String(index + 1).padStart(2, '0')} // {PART_META[part.id].code}
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: '#d7e6f4', textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                    {PART_META[part.id].note}
                  </div>
                </div>

                <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.06)', background: '#030507' }}>
                  <PartGlyph part={part} accent={index === 0 ? UI_THEME.cyan : UI_THEME.green} />
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {[
                    `${PART_META[part.id].slant} slant`,
                    `${PART_META[part.id].flat} flat`
                  ].map((tag) => (
                    <div key={tag} style={{ padding: '6px 9px', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', fontSize: 11, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>{tag}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gap: 10,
              padding: 16,
              borderRadius: 20,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.015))'
            }}
          >
            <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
              Pair counts
            </div>
            {PAIR_ORDER.map(([leftKey, rightKey]) => {
              const key = `${leftKey}-${rightKey}`;
              return (
                <div key={key} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                  <span style={{ opacity: 0.62 }}>{pairCode(leftKey, rightKey)}</span>
                  <span style={{ color: '#dff7ff' }}>{countsByPair[key]} legal joins</span>
                </div>
              );
            })}
          </div>
        </aside>

        <main style={{ display: 'grid', gap: 16 }}>
          {PAIR_ORDER.map(([leftKey, rightKey]) => {
            const pairKey = `${leftKey}-${rightKey}`;
            const entries = CATALOGUE.filter((entry) => entry.pairKey === pairKey);
            if (entries.length === 0) return null;

            const buckets = BUCKET_ORDER.map((bucket) => ({
              ...bucket,
              meta: BUCKET_META[bucket.key],
              entries: entries.filter((entry) => bucketKey(entry) === bucket.key)
            })).filter((bucket) => bucket.entries.length > 0);
            const promoteShortFlatRow = buckets.some((bucket) => bucket.key === 'flat-short' && bucket.entries.length > 2) && buckets.length > 1;

            return (
              <section
                key={pairKey}
                style={{
                  display: 'grid',
                  gap: 14,
                  padding: 16,
                  borderRadius: 22,
                  border: `1px solid ${UI_THEME.border}`,
                  background:
                    `linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.012)), repeating-linear-gradient(90deg, rgba(125,211,252,0.025) 0 1px, transparent 1px 140px), radial-gradient(circle at 0% 0%, ${UI_THEME.glowCyan}, transparent 22%), ${UI_THEME.bgElevated}`
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ display: 'grid', gap: 4 }}>
                    <div style={{ fontSize: 11, letterSpacing: '0.16em', textTransform: 'uppercase', opacity: 0.58, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      Pair matrix // {pairCode(leftKey, rightKey)}
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 650 }}>{PART_INDEX[leftKey].label} + {PART_INDEX[rightKey].label}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ padding: '7px 10px', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      {entries.length} valid assemblies
                    </div>
                    <div style={{ padding: '7px 10px', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                      mirror-reduced
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: buckets.length === 1 ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
                  {buckets.map((bucket) => (
                    <div
                      key={bucket.key}
                      style={{
                        display: 'grid',
                        gap: 12,
                        alignContent: 'start',
                        padding: 14,
                        borderRadius: 18,
                        border: `1px solid ${bucket.meta.accent}24`,
                        background: `linear-gradient(180deg, rgba(255,255,255,0.035), rgba(255,255,255,0.012)), radial-gradient(circle at 18% 0%, ${bucket.meta.accent}16, transparent 26%), ${UI_THEME.panelSoft}`,
                        gridColumn: promoteShortFlatRow && bucket.key === 'flat-short' ? '1 / -1' : undefined
                      }}
                    >
                      <div style={{ display: 'grid', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{bucket.label}</div>
                          <div style={{ color: bucket.meta.accent, fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>{bucket.meta.chip}</div>
                        </div>
                        <div style={{ height: 2, width: '100%', background: `linear-gradient(90deg, ${bucket.meta.accent}, rgba(255,255,255,0.04))` }} />
                        <div style={{ opacity: 0.56, fontSize: 12 }}>{bucket.entries.length} catalogue item{bucket.entries.length === 1 ? '' : 's'}</div>
                      </div>

                      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: bucket.key === 'flat-short' && bucket.entries.length > 2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)' }}>
                        {bucket.entries.map((entry, index) => (
                          <div
                            key={entry.id}
                            style={{
                              borderRadius: 18,
                              overflow: 'hidden',
                              border: `1px solid ${bucket.meta.accent}26`,
                              background: `linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.015)), radial-gradient(circle at 85% 0%, ${bucket.meta.accent}12, transparent 28%), ${UI_THEME.panel}`,
                              boxShadow: '0 18px 30px rgba(0,0,0,0.24)'
                            }}
                          >
                            <div style={{ padding: 14, display: 'grid', gap: 10 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start' }}>
                                <div style={{ display: 'grid', gap: 4 }}>
                                  <div style={{ fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.56, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                                    {entryCode(index)}
                                  </div>
                                  <div style={{ fontSize: 12, lineHeight: 1.45, color: '#d3dce6' }}>
                                    {entry.leftPart.label} · {entry.leftFace.label} ↔ {entry.rightPart.label} · {entry.rightFace.label}
                                  </div>
                                </div>
                                <div style={{ color: bucket.meta.accent, fontSize: 11, fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace' }}>
                                  {entry.rightRotation}°
                                </div>
                              </div>

                              <div
                                style={{
                                  borderRadius: 14,
                                  overflow: 'hidden',
                                  border: '1px solid rgba(255,255,255,0.07)',
                                  background:
                                    'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.00) 28%), repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 22px), repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 22px), #050505'
                                }}
                              >
                                <CardSvg entry={entry} accent={bucket.meta.accent} />
                              </div>

                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {[`rotation ${entry.rightRotation}°`, `shared ${entry.lengthClass === 'diag' ? 'diagonal' : entry.lengthClass} face`].map((tag) => (
                                  <div
                                    key={tag}
                                    style={{
                                      padding: '6px 10px',
                                      fontSize: 10,
                                      letterSpacing: '0.1em',
                                      textTransform: 'uppercase',
                                      fontFamily: '"Berkeley Mono","SF Mono","IBM Plex Mono","JetBrains Mono",monospace',
                                      background: 'rgba(255,255,255,0.045)',
                                      border: '1px solid rgba(255,255,255,0.08)'
                                    }}
                                  >
                                    {tag}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
}
