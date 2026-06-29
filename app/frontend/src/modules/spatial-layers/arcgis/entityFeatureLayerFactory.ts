import Graphic, { type GraphicProperties } from "@arcgis/core/Graphic";
import GroupLayer from "@arcgis/core/layers/GroupLayer";
import FeatureLayer, {
  type FeatureLayerProperties,
} from "@arcgis/core/layers/FeatureLayer";
import type { FieldProperties } from "@arcgis/core/layers/support/Field";

import type {
  ParsedSpatialFeature,
  SpatialLayerConfig,
} from "../types/spatial-layer.types";

type FeatureLayerGeometryType = "point" | "polyline" | "polygon";
type FeatureLayerRenderer = NonNullable<FeatureLayerProperties["renderer"]>;
type FeatureLayerSymbol = NonNullable<GraphicProperties["symbol"]>;

function sanitizeLayerIdPart(value: string | number) {
  return String(value)
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function createFeatureFields(): FieldProperties[] {
  return [
    { name: "OBJECTID", alias: "OBJECTID", type: "oid" },
    { name: "id", alias: "ID", type: "string" },
    { name: "title", alias: "Title", type: "string" },
    { name: "sourceLayerId", alias: "Source Layer ID", type: "string" },
    { name: "sourceLayerName", alias: "Source Layer Name", type: "string" },
    { name: "geometryType", alias: "Geometry Type", type: "string" },
  ];
}

function createRenderer(symbol: FeatureLayerSymbol): FeatureLayerRenderer {
  return {
    type: "simple",
    symbol,
  } as unknown as FeatureLayerRenderer;
}

export function createSpatialEntityLayerId(
  config: SpatialLayerConfig,
  feature: ParsedSpatialFeature,
) {
  return `${config.id}__feature__${sanitizeLayerIdPart(feature.id)}`;
}

export function createSpatialEntityGroupLayer(
  config: SpatialLayerConfig,
  layers: FeatureLayer[],
) {
  return new GroupLayer({
    id: config.id,
    title: config.name,
    visible: config.visible,
    minScale: config.display.minScale,
    maxScale: config.display.maxScale,
    layers,
  });
}

export function createSpatialEntityFeatureLayer(options: {
  config: SpatialLayerConfig;
  feature: ParsedSpatialFeature;
  geometryType: FeatureLayerGeometryType;
  graphic: Graphic;
  symbol: FeatureLayerSymbol;
}) {
  const { config, feature, geometryType, graphic, symbol } = options;

  return new FeatureLayer({
    id: createSpatialEntityLayerId(config, feature),
    title: `${config.name} / ${feature.id}`,
    geometryType,
    objectIdField: "OBJECTID",
    fields: createFeatureFields(),
    source: [graphic],
    popupEnabled: false,
    renderer: createRenderer(symbol),
    spatialReference: { wkid: 4326 },
    hasZ: true,
    elevationInfo: {
      mode: "absolute-height",
    },
    outFields: ["*"],
  });
}
