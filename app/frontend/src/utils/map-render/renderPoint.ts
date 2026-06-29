import Map from "@arcgis/core/Map";
import Graphic from "@arcgis/core/Graphic";
import Point from "@arcgis/core/geometry/Point";
import FeatureLayer, {
  type FeatureLayerProperties,
} from "@arcgis/core/layers/FeatureLayer";
import type { FieldProperties } from "@arcgis/core/layers/support/Field";

import type { MapPoint3D } from "../../features/map/types/mapPoint";
import type { ModelTransformState } from "../../features/map/types/modelEditing";
import { createMapPinSvgDataUrl } from "./mapPinSvg";

export const PIN_FEATURE_LAYER_ID = "map-point-pin-layer";
export const MODEL_FEATURE_LAYER_ID = "map-point-model-layer";

const DEFAULT_PIN_ICON_URL = "/icons/map-pin.svg";
const DEFAULT_PIN_COLOR = "#ef4444";
const DEFAULT_SHOW_MODEL_AT_SCALE = 5000;
const DEFAULT_MODEL_SIZE = 20;
const DEFAULT_MODEL_ROTATION = 0;

type RenderType = "pin" | "model";
type FeatureLayerRenderer = NonNullable<FeatureLayerProperties["renderer"]>;

export type PointFeatureAttributes = {
  OBJECTID: number;
  pointId: string;
  symbolKey: string;
  name: string;
  renderType: RenderType;
  pinEnabled: number;
  modelEnabled: number;
  showModelAtScale: number;
  SIZE: number;
  ROTATION: number;
  MODEL_URL: string;
  ELEVATION: number;
};

type PopupFieldInfo = {
  fieldName: string;
  label: string;
};

type PopupTemplateJson = {
  title: string;
  content: Array<{
    type: "fields";
    fieldInfos: PopupFieldInfo[];
  }>;
};

type PointSymbol3DJson = {
  type: "point-3d";
  symbolLayers: Array<Record<string, unknown>>;
  callout?: {
    type: "line";
    color: string;
    size: number;
  };
};

type RendererVisualVariableJson =
  | {
    type: "size";
    field: "SIZE";
    axis: "height";
    valueUnit: "meters";
  }
  | {
    type: "rotation";
    field: "ROTATION";
  };

type UniqueValueInfoJson = {
  value: string;
  label: string;
  symbol: PointSymbol3DJson;
};

type UniqueValueRendererJson = {
  type: "unique-value";
  field: "symbolKey";
  defaultSymbol?: PointSymbol3DJson;
  uniqueValueInfos: UniqueValueInfoJson[];
  visualVariables?: RendererVisualVariableJson[];
};

function createPointGeometry(point: MapPoint3D) {
  return new Point({
    longitude: point.longitude,
    latitude: point.latitude,
    z: point.z ?? 0,
    spatialReference: { wkid: 4326 },
  });
}

function createPointFields(): FieldProperties[] {
  return [
    { name: "OBJECTID", alias: "OBJECTID", type: "oid" },
    { name: "pointId", alias: "Point ID", type: "string" },
    { name: "symbolKey", alias: "Symbol Key", type: "string" },
    { name: "name", alias: "Name", type: "string" },
    { name: "renderType", alias: "Render Type", type: "string" },
    { name: "pinEnabled", alias: "Pin Enabled", type: "small-integer" },
    { name: "modelEnabled", alias: "Model Enabled", type: "small-integer" },
    {
      name: "showModelAtScale",
      alias: "Show Model At Scale",
      type: "integer",
    },
    { name: "SIZE", alias: "Size", type: "double" },
    { name: "ROTATION", alias: "Rotation", type: "double" },
    { name: "MODEL_URL", alias: "Model URL", type: "string" },
    { name: "ELEVATION", alias: "Elevation", type: "double" },
  ];
}

function createPopupTemplate(): PopupTemplateJson {
  return {
    title: "{name}",
    content: [
      {
        type: "fields",
        fieldInfos: [
          { fieldName: "pointId", label: "Point ID" },
          { fieldName: "name", label: "Name" },
          { fieldName: "renderType", label: "Render Type" },
          { fieldName: "MODEL_URL", label: "Model URL" },
          { fieldName: "SIZE", label: "Size" },
          { fieldName: "ROTATION", label: "Rotation" },
          { fieldName: "ELEVATION", label: "Elevation" },
        ],
      },
    ],
  };
}

function createPinRenderer(): UniqueValueRendererJson {
  return {
    type: "unique-value",
    field: "symbolKey",
    uniqueValueInfos: [],
  };
}

function createModelRenderer(): UniqueValueRendererJson {
  return {
    type: "unique-value",
    field: "symbolKey",
    uniqueValueInfos: [],
    visualVariables: [
      {
        type: "size",
        field: "SIZE",
        axis: "height",
        valueUnit: "meters",
      },
      {
        type: "rotation",
        field: "ROTATION",
      },
    ],
  };
}

function toFeatureLayerRenderer(
  renderer: UniqueValueRendererJson,
): FeatureLayerRenderer {
  return renderer as unknown as FeatureLayerRenderer;
}

function createPinFeatureLayer() {
  return new FeatureLayer({
    id: PIN_FEATURE_LAYER_ID,
    title: "Spatial Pins",
    geometryType: "point",
    objectIdField: "OBJECTID",
    fields: createPointFields(),
    source: [],
    popupEnabled: true,
    popupTemplate: createPopupTemplate(),
    renderer: toFeatureLayerRenderer(createPinRenderer()),
    spatialReference: { wkid: 4326 },
    hasZ: true,
    elevationInfo: {
      mode: "absolute-height",
    },
    outFields: ["*"],
  });
}

function createModelFeatureLayer() {
  return new FeatureLayer({
    id: MODEL_FEATURE_LAYER_ID,
    title: "Spatial Models",
    geometryType: "point",
    objectIdField: "OBJECTID",
    fields: createPointFields(),
    source: [],
    popupEnabled: true,
    popupTemplate: createPopupTemplate(),
    renderer: toFeatureLayerRenderer(createModelRenderer()),
    spatialReference: { wkid: 4326 },
    hasZ: true,
    elevationInfo: {
      mode: "absolute-height",
    },
    outFields: ["*"],
  });
}

function getOrCreatePinFeatureLayer(map: Map) {
  const existingLayer = map.findLayerById(
    PIN_FEATURE_LAYER_ID,
  ) as FeatureLayer | null;

  if (existingLayer) {
    return existingLayer;
  }

  const pinLayer = createPinFeatureLayer();
  map.add(pinLayer);

  return pinLayer;
}

function getOrCreateModelFeatureLayer(map: Map) {
  const existingLayer = map.findLayerById(
    MODEL_FEATURE_LAYER_ID,
  ) as FeatureLayer | null;

  if (existingLayer) {
    return existingLayer;
  }

  const modelLayer = createModelFeatureLayer();
  map.add(modelLayer);

  return modelLayer;
}

function getNextObjectId(layer: FeatureLayer) {
  return layer.source.reduce((maxObjectId, feature) => {
    const featureObjectId = Number(feature.attributes?.OBJECTID ?? 0);
    return Math.max(maxObjectId, featureObjectId);
  }, 0) + 1;
}

function getModelSize(point: MapPoint3D) {
  return (
    point.model3D?.height ??
    point.model3D?.width ??
    point.model3D?.depth ??
    DEFAULT_MODEL_SIZE
  );
}

function getModelRotation(point: MapPoint3D) {
  return point.model3D?.heading ?? DEFAULT_MODEL_ROTATION;
}

function buildPointAttributes(
  point: MapPoint3D,
  renderType: RenderType,
  objectId: number,
): PointFeatureAttributes {
  return {
    OBJECTID: objectId,
    pointId: point.id,
    symbolKey: `${renderType}:${point.id}`,
    name: point.name,
    renderType,
    pinEnabled: (point.pin?.enabled ?? true) ? 1 : 0,
    modelEnabled: (point.model3D?.enabled ?? false) ? 1 : 0,
    showModelAtScale:
      point.model3D?.showModelAtScale ?? DEFAULT_SHOW_MODEL_AT_SCALE,
    SIZE: getModelSize(point),
    ROTATION: getModelRotation(point),
    MODEL_URL: point.model3D?.url ?? "",
    ELEVATION: point.z ?? 0,
  };
}

function resolvePinIconHref(point: MapPoint3D) {
  const iconUrl = point.pin?.iconUrl ?? DEFAULT_PIN_ICON_URL;
  const pinColor = point.pin?.color ?? DEFAULT_PIN_COLOR;

  if (iconUrl === DEFAULT_PIN_ICON_URL) {
    return createMapPinSvgDataUrl(pinColor);
  }

  return iconUrl;
}

function createPinSymbol(point: MapPoint3D): PointSymbol3DJson {
  return {
    type: "point-3d",
    symbolLayers: [
      {
        type: "icon",
        resource: {
          href: resolvePinIconHref(point),
        },
        material: {
          color: point.pin?.color ?? DEFAULT_PIN_COLOR,
        },
        size: point.pin?.size ?? 32,
        outline: {
          color: "#ffffff",
          size: 1,
        },
      },
    ],
    callout: {
      type: "line",
      color: "#ffffff",
      size: 1,
    },
  };
}

function createModelSymbol(point: MapPoint3D): PointSymbol3DJson {
  return {
    type: "point-3d",
    symbolLayers: [
      {
        type: "object",
        resource: {
          href: point.model3D?.url ?? "",
        },
      },
    ],
  };
}

function upsertRendererSymbol(
  layer: FeatureLayer,
  symbolKey: string,
  symbol: PointSymbol3DJson,
) {
  const renderer = layer.renderer as unknown as UniqueValueRendererJson | null;
  const currentInfos =
    renderer?.type === "unique-value"
      ? (renderer.uniqueValueInfos ?? []).map((info) => ({
        value: String(info.value ?? ""),
        label: info.label ?? String(info.value ?? ""),
        symbol: (info.symbol ?? symbol) as PointSymbol3DJson,
      }))
      : [];
  const visualVariables =
    renderer?.type === "unique-value" ? renderer.visualVariables : undefined;
  const nextInfo = {
    value: symbolKey,
    label: symbolKey,
    symbol,
  };
  const existingIndex = currentInfos.findIndex(
    (info) => info.value === symbolKey,
  );

  if (existingIndex >= 0) {
    currentInfos[existingIndex] = nextInfo;
  } else {
    currentInfos.push(nextInfo);
  }

  layer.renderer = {
    type: "unique-value",
    field: "symbolKey",
    defaultSymbol: symbol,
    uniqueValueInfos: currentInfos,
    visualVariables,
  } as unknown as FeatureLayerRenderer;
}

function createFeatureGraphic(
  geometry: Point,
  attributes: PointFeatureAttributes,
) {
  return new Graphic({
    geometry,
    attributes,
    popupTemplate: createPopupTemplate(),
  });
}

function addPinFeature(point: MapPoint3D, map: Map, geometry: Point) {
  const pinLayer = getOrCreatePinFeatureLayer(map);
  const objectId = getNextObjectId(pinLayer);
  const attributes = buildPointAttributes(point, "pin", objectId);

  upsertRendererSymbol(pinLayer, attributes.symbolKey, createPinSymbol(point));
  pinLayer.source.add(createFeatureGraphic(geometry, attributes));
}

function addModelFeature(point: MapPoint3D, map: Map, geometry: Point) {
  if (!point.model3D?.enabled) return;

  const modelLayer = getOrCreateModelFeatureLayer(map);
  const objectId = getNextObjectId(modelLayer);
  const attributes = buildPointAttributes(point, "model", objectId);

  upsertRendererSymbol(
    modelLayer,
    attributes.symbolKey,
    createModelSymbol(point),
  );
  modelLayer.source.add(createFeatureGraphic(geometry, attributes));
}

function buildPinDefinitionExpression(scale: number) {
  return [
    "pinEnabled = 1",
    `(modelEnabled = 0 OR showModelAtScale <= ${scale})`,
  ].join(" AND ");
}

function buildModelDefinitionExpression(scale: number) {
  return ["modelEnabled = 1", `showModelAtScale > ${scale}`].join(" AND ");
}

function getModelAttributes(feature: Graphic) {
  return feature.attributes as Partial<PointFeatureAttributes>;
}

function updateModelSwitchScaleOnLayer(
  layer: FeatureLayer | null,
  modelSwitchScale: number,
) {
  if (!layer) return;

  const nextScale = Math.max(1, Math.round(modelSwitchScale));

  layer.source.forEach((feature) => {
    feature.attributes = {
      ...feature.attributes,
      showModelAtScale: nextScale,
    };
  });
}

export function buildModelTransformState(
  feature: Graphic,
  point?: MapPoint3D,
): ModelTransformState {
  const geometry = feature.geometry as Point | null;
  const attributes = getModelAttributes(feature);
  const fallbackSize = point ? getModelSize(point) : DEFAULT_MODEL_SIZE;
  const fallbackHeading = point
    ? getModelRotation(point)
    : DEFAULT_MODEL_ROTATION;
  const size = Number(attributes.SIZE ?? fallbackSize);

  return {
    pointId: String(attributes.pointId ?? point?.id ?? ""),
    objectId: Number(attributes.OBJECTID ?? 0),
    name: String(attributes.name ?? point?.name ?? ""),
    modelUrl: String(attributes.MODEL_URL ?? point?.model3D?.url ?? ""),
    longitude: geometry?.longitude ?? point?.longitude ?? 0,
    latitude: geometry?.latitude ?? point?.latitude ?? 0,
    elevation: geometry?.z ?? point?.z ?? Number(attributes.ELEVATION ?? 0),
    heading: Number(attributes.ROTATION ?? fallbackHeading),
    tilt: point?.model3D?.tilt ?? 0,
    roll: point?.model3D?.roll ?? 0,
    scale: size,
    width: point?.model3D?.width ?? size,
    depth: point?.model3D?.depth ?? size,
    height: point?.model3D?.height ?? size,
  };
}

export function buildPointFromTransformState(
  transform: ModelTransformState,
  currentPoint: MapPoint3D,
): MapPoint3D {
  return {
    ...currentPoint,
    longitude: transform.longitude,
    latitude: transform.latitude,
    z: transform.elevation,
    model3D: currentPoint.model3D
      ? {
        ...currentPoint.model3D,
        url: transform.modelUrl,
        width: transform.width,
        depth: transform.depth,
        height: transform.height,
        heading: transform.heading,
        tilt: transform.tilt,
        roll: transform.roll,
      }
      : currentPoint.model3D,
  };
}

export function syncPointFeatureLayersVisibility(map: Map, scale: number) {
  const safeScale = Math.max(1, Math.round(scale));
  const pinLayer = map.findLayerById(
    PIN_FEATURE_LAYER_ID,
  ) as FeatureLayer | null;
  const modelLayer = map.findLayerById(
    MODEL_FEATURE_LAYER_ID,
  ) as FeatureLayer | null;

  if (pinLayer) {
    pinLayer.definitionExpression = buildPinDefinitionExpression(safeScale);
  }

  if (modelLayer) {
    modelLayer.definitionExpression = buildModelDefinitionExpression(safeScale);
  }
}

export function updatePointFeatureLayersModelSwitchScale(
  map: Map,
  modelSwitchScale: number,
) {
  const pinLayer = getPinFeatureLayer(map);
  const modelLayer = getModelFeatureLayer(map);

  updateModelSwitchScaleOnLayer(pinLayer, modelSwitchScale);
  updateModelSwitchScaleOnLayer(modelLayer, modelSwitchScale);
}

export function getPinFeatureLayer(map: Map) {
  return map.findLayerById(PIN_FEATURE_LAYER_ID) as FeatureLayer | null;
}

export function getModelFeatureLayer(map: Map) {
  return map.findLayerById(MODEL_FEATURE_LAYER_ID) as FeatureLayer | null;
}

export function ensurePointFeatureLayers(map: Map) {
  return {
    pinLayer: getOrCreatePinFeatureLayer(map),
    modelLayer: getOrCreateModelFeatureLayer(map),
  };
}

export function clearPointFeatureLayers(map: Map) {
  const pinLayer = getPinFeatureLayer(map);
  const modelLayer = getModelFeatureLayer(map);

  pinLayer?.source.removeAll();
  modelLayer?.source.removeAll();
}

export function renderPoints(points: MapPoint3D[], map: Map) {
  clearPointFeatureLayers(map);
  points.forEach((point) => {
    renderPoint(point, map);
  });
}

export async function queryFeatureByPointId(
  layer: FeatureLayer,
  pointId: string,
) {
  const featureSet = await layer.queryFeatures({
    where: `pointId = '${pointId.replace(/'/g, "''")}'`,
    returnGeometry: true,
    outFields: ["*"],
  });

  return featureSet.features[0] ?? null;
}

export async function queryModelFeatureByPointId(
  modelLayer: FeatureLayer,
  pointId: string,
) {
  return queryFeatureByPointId(modelLayer, pointId);
}

export async function queryModelFeatureByObjectId(
  modelLayer: FeatureLayer,
  objectId: number,
) {
  const featureSet = await modelLayer.queryFeatures({
    objectIds: [objectId],
    returnGeometry: true,
    outFields: ["*"],
  });

  return featureSet.features[0] ?? null;
}

async function queryCurrentModelFeatures(modelLayer: FeatureLayer) {
  const featureSet = await modelLayer.queryFeatures({
    where: "1=1",
    returnGeometry: true,
    outFields: ["*"],
  });

  return featureSet.features.map((feature) =>
    buildModelTransformState(feature),
  );
}

export async function syncModelLayerEdits(modelLayer: FeatureLayer) {
  const featureSet = await modelLayer.queryFeatures({
    where: "1=1",
    returnGeometry: true,
    outFields: ["*"],
  });

  const updates = featureSet.features
    .map((feature) => {
      const geometry = feature.geometry as Point | null;
      const nextElevation = geometry?.z ?? 0;
      const currentElevation = Number(feature.attributes?.ELEVATION ?? 0);

      if (currentElevation === nextElevation) {
        return null;
      }

      return new Graphic({
        geometry,
        attributes: {
          ...feature.attributes,
          ELEVATION: nextElevation,
        },
      });
    })
    .filter((feature): feature is Graphic => feature !== null);

  if (updates.length > 0) {
    await modelLayer.applyEdits({
      updateFeatures: updates,
    });
  }

  const currentFeatures = await queryCurrentModelFeatures(modelLayer);
  console.log("Updated model features:", currentFeatures);

  return currentFeatures;
}

export async function deletePointFeatures(map: Map, pointId: string) {
  const pinLayer = getPinFeatureLayer(map);
  const modelLayer = getModelFeatureLayer(map);

  const [pinFeature, modelFeature] = await Promise.all([
    pinLayer ? queryFeatureByPointId(pinLayer, pointId) : Promise.resolve(null),
    modelLayer
      ? queryModelFeatureByPointId(modelLayer, pointId)
      : Promise.resolve(null),
  ]);

  if (pinLayer && pinFeature) {
    await pinLayer.applyEdits({
      deleteFeatures: [pinFeature],
    });
  }

  if (modelLayer && modelFeature) {
    await modelLayer.applyEdits({
      deleteFeatures: [modelFeature],
    });
  }
}

export function renderPoint(point: MapPoint3D, map: Map) {
  const geometry = createPointGeometry(point);

  addPinFeature(point, map, geometry);
  addModelFeature(point, map, geometry);
}
