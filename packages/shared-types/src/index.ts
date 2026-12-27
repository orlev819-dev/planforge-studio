/**
 * PlanForge core document model.
 * All lengths are METERS in a right-handed plan coordinate system:
 *   +x = east (right on screen), +y = south (down on screen). Angles in degrees.
 * 3D (Y-up) maps plan (x, y) at elevation e -> world (x, e, y).
 * The model is renderer-independent: 2D editor, 3D viewer and exporters all read it.
 */
export type ID = string;

export interface Vec2 { x: number; y: number }

export type LengthUnit = 'mm' | 'cm' | 'm' | 'ft-in';
export type Lang = 'en' | 'he';

export interface Vertex { id: ID; x: number; y: number }

export interface Wall {
  id: ID;
  a: ID;
  b: ID;
  thickness: number;
  /** null = use the max height of the rooms on either side (or floor default) */
  height: number | null;
  exterior: boolean;
  /** true when the user explicitly set exterior/interior (otherwise auto-classified) */
  exteriorManual: boolean;
  material: string;
  /** standalone partition wall not bound to a room edge */
  standalone: boolean;
  /** 'railing' = balcony/stair railing: low, open, never reaches the ceiling */
  kind: WallKind;
  railingStyle: RailingStyle;
  /** measured on site: its length is held, and no other edit may change it until it is released */
  locked: boolean;
}

/** 'open' = no wall at all: an open passage between two rooms that stay separate rooms */
export type WallKind = 'solid' | 'railing' | 'open';
/** bars = vertical balusters, glass = glazed panel, panel = solid low parapet */
export type RailingStyle = 'bars' | 'glass' | 'panel';

export interface Room {
  id: ID;
  name: string;
  vertexIds: ID[];
  height: number;
  floorMaterial: string;
  wallMaterial: string;
  ceilingMaterial: string;
}

export type OpeningKind = 'door' | 'window' | 'opening';
export type DoorType = 'single' | 'double' | 'sliding' | 'pocket' | 'folding' | 'double-sliding' | 'custom';
export type WindowType = 'fixed' | 'sliding' | 'casement' | 'double' | 'floor-to-ceiling' | 'custom';

export interface Opening {
  id: ID;
  wallId: ID;
  kind: OpeningKind;
  subtype: DoorType | WindowType | 'opening';
  /** distance from wall vertex `a` to the opening CENTER, meters */
  t: number;
  width: number;
  height: number;
  sill: number;
  hinge: 'start' | 'end';
  /** swing side relative to the wall's left normal (a->b): 1 = left, -1 = right */
  side: 1 | -1;
  frameDepth: number;
  material: string;
}

export interface Furniture {
  id: ID;
  catalogId: string;
  name: string;
  category: string;
  x: number;
  y: number;
  rotation: number;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  mirrored: boolean;
  layer: string;
  color: string;
  meta: Record<string, string>;
}

export interface Dimension { id: ID; a: Vec2; b: Vec2; offset: number }
export interface Annotation { id: ID; x: number; y: number; text: string }

/** Lowered ceiling / soffit / bulkhead: a rectangular zone where the ceiling is at `height` above the floor. */
export interface CeilingDrop { id: ID; name: string; x: number; y: number; width: number; depth: number; rotation: number; height: number }

/** What a photo's pin is tied to. 'point' is a free pin at (x, y); the others follow their subject. */
export type PhotoAnchor = 'point' | 'wall' | 'opening' | 'room';

export type PhotoMarkKind = 'measure' | 'arrow' | 'note';

/** Something drawn on top of a photo. Coordinates are fractions of the image (0..1), so they survive any resize. */
export interface PhotoMark {
  id: ID;
  kind: PhotoMarkKind;
  /** start point, and for a note the corner its text box hangs from */
  a: Vec2;
  /** end point; for a note, where its leader points (equal to `a` when there is no leader) */
  b: Vec2;
  text: string;
  /** a measured length in metres: typed in, or taken from the laser. null = derived from the photo's scale */
  length: number | null;
  color: string;
}

/** A site photo taken with the device camera (or picked from the library), pinned to the plan. */
export interface Photo {
  id: ID;
  name: string;
  /** JPEG data URL, downscaled when it was taken */
  dataUrl: string;
  /** where its pin sits on the plan (meters) — used when anchor is 'point', and as the fallback */
  x: number;
  y: number;
  /** what it documents: the wall, door/window or room it is pinned to, or what room it was taken from */
  subjectId: ID | null;
  /** how the pin follows the plan */
  anchor: PhotoAnchor;
  /** where along an anchored wall the pin sits, 0..1 */
  anchorT: number;
  note: string;
  /** image height / width, so marks keep their shape on any screen */
  aspect: number;
  /** metres per unit of image width, worked out from the first line given a real length */
  scale: number | null;
  /** measurements, arrows and notes drawn on the photo */
  marks: PhotoMark[];
  /** ISO timestamp */
  takenAt: string;
}

export interface ReferenceImage {
  dataUrl: string;
  /** pixel size of the source image */
  pxWidth: number;
  pxHeight: number;
  /** meters per pixel after calibration */
  scale: number;
  x: number;
  y: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  visible: boolean;
  calibrated: boolean;
}

export interface Floor {
  id: ID;
  name: string;
  elevation: number;
  defaultHeight: number;
  defaultWallThickness: number;
  vertices: Record<ID, Vertex>;
  walls: Record<ID, Wall>;
  rooms: Record<ID, Room>;
  openings: Record<ID, Opening>;
  furniture: Record<ID, Furniture>;
  dimensions: Record<ID, Dimension>;
  annotations: Record<ID, Annotation>;
  ceilingDrops: Record<ID, CeilingDrop>;
  reference: ReferenceImage | null;
  photos: Record<ID, Photo>;
}

/** User-imported 3D model (OBJ/STL) stored with the project. Triangle soup, meters, Y-up, centred, base at y=0. */
export type ModelFormat = 'obj' | 'stl' | 'glb';
export interface ModelAsset {
  id: ID; name: string; format: ModelFormat; triangles: number;
  size: { x: number; y: number; z: number };
  /** convex footprint in plan (x, z) meters, for 2D drawings */
  hull: Vec2[];
  color: string;
  /** base64 Float32 triangle positions */
  data: string;
  /** the model's own materials, as runs of triangles — glTF models keep their colours */
  groups?: { color: string; start: number; count: number }[];
}

/** 'centerline' = wall axis to wall axis (structural); 'interior' = inside face to inside face (what a laser measures) */
export type MeasureMode = 'centerline' | 'interior';
export interface ProjectSettings { unit: LengthUnit; precision: number; showGrid: boolean; snap: boolean; measure: MeasureMode }

export interface Project {
  schemaVersion: 1;
  id: ID;
  name: string;
  address: string;
  description: string;
  status: 'active' | 'archived' | 'deleted';
  isDemo: boolean;
  createdAt: number;
  updatedAt: number;
  rev: number;
  settings: ProjectSettings;
  floors: Floor[];
  assets: Record<ID, ModelAsset>;
}

export class GeometryError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'GeometryError'; }
}
