import type { MapPoint3D } from "./mapPoint";

export type GeoJsonPosition = [number, number] | [number, number, number];

export type IndependentEntityType =
  | "point"
  | "model3d"
  | "linestring"
  | "polygon"
  | "multipolygon";

export type IndependentCreationType = Exclude<IndependentEntityType, never>;

export type IndependentCreationMode =
  | "idle"
  | "creating-point"
  | "creating-model3d"
  | "creating-linestring"
  | "creating-polygon"
  | "creating-multipolygon"
  | "editing";

export type IndependentEntitySource = "independent" | "layer";

export type GeoJsonPointGeometry = {
  type: "Point";
  coordinates: GeoJsonPosition;
};

export type GeoJsonLineStringGeometry = {
  type: "LineString";
  coordinates: GeoJsonPosition[];
};

export type GeoJsonPolygonGeometry = {
  type: "Polygon";
  coordinates: GeoJsonPosition[][];
};

export type GeoJsonMultiPolygonGeometry = {
  type: "MultiPolygon";
  coordinates: GeoJsonPosition[][][];
};

export type IndependentEntityGeometry =
  | GeoJsonPointGeometry
  | GeoJsonLineStringGeometry
  | GeoJsonPolygonGeometry
  | GeoJsonMultiPolygonGeometry;

export type IndependentEntityStyle = {
  color?: string;
  size?: number;
  iconUrl?: string;
  pinColor?: string;
  pinSize?: number;
  width?: number;
  style?: "solid" | "dash" | "dot" | "dash-dot" | "short-dash";
  fillColor?: string;
  outlineColor?: string;
  outlineWidth?: number;
};

export type IndependentEntityProperties = {
  id: string;
  name: string;
  entityType: IndependentEntityType;
  modelUrl?: string;
  scale?: {
    x?: number;
    y?: number;
    z?: number;
  };
  rotation?: {
    heading?: number;
    tilt?: number;
    roll?: number;
  };
  style?: IndependentEntityStyle;
  metadata?: Record<string, unknown>;
} & Record<string, unknown>;

export type IndependentEntityFeature = {
  type: "Feature";
  id?: string | number;
  geometry: IndependentEntityGeometry;
  properties: IndependentEntityProperties;
};

export type CreationCoordinate = [number, number, number];

export type IndependentEntityFormDraft = {
  name: string;
  modelUrl: string;
  styleText: string;
  metadataText: string;
  coordinatesText: string;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  heading: number;
  tilt: number;
  roll: number;
};

export function getIndependentEntityId(feature: IndependentEntityFeature) {
  return feature.properties.id || String(feature.id ?? "");
}

export function getIndependentEntityType(feature: IndependentEntityFeature) {
  return feature.properties.entityType;
}

export function isPointLikeIndependentEntity(feature: IndependentEntityFeature) {
  return feature.geometry.type === "Point";
}

export function toMapPoint3D(feature: IndependentEntityFeature): MapPoint3D | null {
  if (feature.geometry.type !== "Point") {
    return null;
  }

  const coordinates = feature.geometry.coordinates;
  const [longitude, latitude, z = 0] = coordinates;
  const properties = feature.properties;
  const style = properties.style ?? {};
  const isModel = properties.entityType === "model3d";
  const size = style.size ?? style.pinSize ?? 32;

  return {
    id: getIndependentEntityId(feature),
    name: properties.name,
    type: isModel ? "model3d" : "point",
    longitude,
    latitude,
    z,
    metadata: properties.metadata,
    source: {
      kind: "independent",
    },
    pin: {
      enabled: true,
      color: style.pinColor ?? style.color ?? "#ef4444",
      size,
      iconUrl: style.iconUrl ?? "/icons/map-pin.svg",
    },
    model3D: isModel
      ? {
          enabled: true,
          url: properties.modelUrl ?? "",
          width: properties.scale?.x ?? 20,
          depth: properties.scale?.y ?? 20,
          height: properties.scale?.z ?? 20,
          heading: properties.rotation?.heading ?? 0,
          tilt: properties.rotation?.tilt ?? 0,
          roll: properties.rotation?.roll ?? 0,
        }
      : undefined,
  };
}

export function toMapPoint3DList(features: IndependentEntityFeature[]) {
  return features
    .map((feature) => toMapPoint3D(feature))
    .filter((point): point is MapPoint3D => point !== null);
}
