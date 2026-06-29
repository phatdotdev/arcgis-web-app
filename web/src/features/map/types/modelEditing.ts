import type { MapPoint3D } from "./mapPoint";

export type ModelTransformState = {
  pointId: string;
  objectId: number;
  name: string;
  modelUrl: string;
  longitude: number;
  latitude: number;
  elevation: number;
  heading: number;
  tilt: number;
  roll: number;
  scale: number;
  width: number;
  depth: number;
  height: number;
};

export type MapEditingState = {
  pointsById: Record<string, MapPoint3D>;
  selectedModel: ModelTransformState | null;
  transformDraft: ModelTransformState | null;
  isEditing: boolean;
};
