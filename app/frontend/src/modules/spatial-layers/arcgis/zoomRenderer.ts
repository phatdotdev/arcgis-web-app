import type GraphicsLayer from "@arcgis/core/layers/GraphicsLayer";

import {
  createPointIconSymbol,
  createPointModelSymbol,
} from "./symbolFactory";
import type {
  SpatialLayerConfig,
  SpatialPointDisplayMode,
} from "../types/spatial-layer.types";

const layerDisplayModeCache = new WeakMap<GraphicsLayer, SpatialPointDisplayMode>();

export function applyPointZoomRule(
  layer: GraphicsLayer,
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

    layer.graphics.forEach((graphic) => {
      graphic.symbol =
        fallbackMode === "model"
          ? createPointModelSymbol(config)
          : createPointIconSymbol(config);
    });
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

  const symbol =
    nextMode === "model" ? createPointModelSymbol(config) : createPointIconSymbol(config);

  layer.graphics.forEach((graphic) => {
    graphic.symbol = symbol;
  });
  layerDisplayModeCache.set(layer, nextMode);
}
