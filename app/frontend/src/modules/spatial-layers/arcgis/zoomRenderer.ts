import type { GraphicProperties } from "@arcgis/core/Graphic";
import type Layer from "@arcgis/core/layers/Layer";
import FeatureLayer, {
  type FeatureLayerProperties,
} from "@arcgis/core/layers/FeatureLayer";
import GroupLayer from "@arcgis/core/layers/GroupLayer";

import {
  createPointIconSymbol,
  createPointModelSymbol,
} from "./symbolFactory";
import type {
  SpatialLayerConfig,
  SpatialPointDisplayMode,
} from "../types/spatial-layer.types";

type GraphicSymbol = NonNullable<GraphicProperties["symbol"]>;
type FeatureLayerRenderer = NonNullable<FeatureLayerProperties["renderer"]>;

const layerDisplayModeCache = new WeakMap<Layer, SpatialPointDisplayMode>();

function createSimpleRenderer(symbol: GraphicSymbol): FeatureLayerRenderer {
  return {
    type: "simple",
    symbol,
  } as unknown as FeatureLayerRenderer;
}

function getFeatureLayers(layer: Layer): FeatureLayer[] {
  if (layer instanceof FeatureLayer) {
    return [layer];
  }

  if (layer instanceof GroupLayer) {
    return layer.layers
      .toArray()
      .flatMap((childLayer) => getFeatureLayers(childLayer));
  }

  return [];
}

function applyPointSymbol(layer: Layer, symbol: GraphicSymbol) {
  getFeatureLayers(layer).forEach((featureLayer) => {
    featureLayer.renderer = createSimpleRenderer(symbol);
  });
}

export function applyPointZoomRule(
  layer: Layer,
  config: SpatialLayerConfig,
  scale: number,
  switchScaleOverride?: number,
) {
  if (config.geometryType !== "Point") return;

  const zoomRule = config.display.zoomRule;
  const model = config.display.model;
  const fallbackMode =
    config.display.mode === "model" && model?.enabled ? "model" : "icon";

  if (!zoomRule?.enabled || !model?.enabled) {
    if (layerDisplayModeCache.get(layer) === fallbackMode) {
      return;
    }

    applyPointSymbol(
      layer,
      fallbackMode === "model"
        ? createPointModelSymbol(config)
        : createPointIconSymbol(config),
    );
    layerDisplayModeCache.set(layer, fallbackMode);
    return;
  }

  const switchScale = Math.max(
    1,
    Math.round(switchScaleOverride ?? zoomRule.switchToModelScale),
  );
  const shouldUseModel = scale <= switchScale;
  const nextMode = shouldUseModel ? zoomRule.nearMode : zoomRule.farMode;
  const previousMode = layerDisplayModeCache.get(layer);

  if (previousMode === nextMode) {
    return;
  }

  applyPointSymbol(
    layer,
    nextMode === "model"
      ? createPointModelSymbol(config)
      : createPointIconSymbol(config),
  );
  layerDisplayModeCache.set(layer, nextMode);
}
