import { useCallback, useEffect, useRef, useState } from "react";

import Graphic from "@arcgis/core/Graphic";
import type ArcGISMap from "@arcgis/core/Map";
import type Layer from "@arcgis/core/layers/Layer";
import type SceneView from "@arcgis/core/views/SceneView";

import { createSpatialLayer } from "../arcgis/createSpatialLayer";
import {
  addSpatialLayerToMap,
  clearSpatialLayers,
  removeSpatialLayerFromMap,
  setSpatialLayerVisible,
} from "../arcgis/layerManager";
import { applyPointZoomRule } from "../arcgis/zoomRenderer";
import {
  createStoredLayer,
  deleteStoredLayer,
  updateStoredLayer,
} from "../services/layerCrud.service";
import {
  getEnabledLayers,
  loadSpatialLayerConfigs,
} from "../services/layerConfig.service";
import type {
  SelectedSpatialFeature,
  SpatialGeometryType,
  SpatialLayerConfig,
  SpatialLayerState,
} from "../types/spatial-layer.types";

type UseSpatialLayersParams = {
  map: ArcGISMap | null;
  view: SceneView | null;
  pointModelSwitchScale: number;
  onSelectFeature?: (graphic: Graphic, feature: SelectedSpatialFeature) => void;
  onClearSelection?: () => void;
};

const LAYER_VISIBILITY_STORAGE_KEY = "arcgis-3d-web.spatial-layer-visibility";

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function updateLayerState(
  layers: SpatialLayerState[],
  layerId: string,
  patch: Partial<SpatialLayerState>,
) {
  return layers.map((layer) =>
    layer.config.id === layerId
      ? {
          ...layer,
          ...patch,
        }
      : layer,
  );
}

function readPersistedLayerVisibility() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const rawValue = window.localStorage.getItem(LAYER_VISIBILITY_STORAGE_KEY);

    if (!rawValue) {
      return {};
    }

    const parsed = JSON.parse(rawValue) as unknown;

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }

    return Object.entries(parsed).reduce<Record<string, boolean>>(
      (result, [layerId, visible]) => {
        if (typeof visible === "boolean") {
          result[layerId] = visible;
        }

        return result;
      },
      {},
    );
  } catch {
    return {};
  }
}

function writePersistedLayerVisibility(visibilityByLayerId: Record<string, boolean>) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(
    LAYER_VISIBILITY_STORAGE_KEY,
    JSON.stringify(visibilityByLayerId),
  );
}

function toLayerStates(
  configs: SpatialLayerConfig[],
  currentLayers: SpatialLayerState[] = [],
) {
  const currentLayerById = new Map(
    currentLayers.map((layer) => [layer.config.id, layer]),
  );
  const persistedVisibility = readPersistedLayerVisibility();

  return getEnabledLayers(configs).map((config) => {
    const currentLayer = currentLayerById.get(config.id);
    const persistedVisible = persistedVisibility[config.id];

    return {
      config,
      visible: currentLayer?.visible ?? persistedVisible ?? config.visible,
      status: currentLayer?.status ?? "idle",
      error: currentLayer?.error,
    } satisfies SpatialLayerState;
  });
}

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function toGeometryJson(graphic: Graphic) {
  const geometry = graphic.geometry;

  if (!geometry) {
    return undefined;
  }

  return geometry.toJSON() as Record<string, unknown>;
}

function toSelectedSpatialFeature(
  graphic: Graphic,
): SelectedSpatialFeature | null {
  const attributes = toRecord(graphic.attributes);
  const sourceLayerId = String(attributes.sourceLayerId ?? "");
  const sourceLayerName = String(attributes.sourceLayerName ?? sourceLayerId);
  const geometryType = String(attributes.geometryType ?? "") as SpatialGeometryType;

  if (!sourceLayerId || !geometryType) {
    return null;
  }

  return {
    id: String(attributes.id ?? ""),
    sourceLayerId,
    sourceLayerName,
    geometryType,
    attributes,
    geometryJson: toGeometryJson(graphic),
  };
}

export function useSpatialLayers({
  map,
  view,
  pointModelSwitchScale,
  onSelectFeature,
  onClearSelection,
}: UseSpatialLayersParams) {
  const [layers, setLayers] = useState<SpatialLayerState[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFeature, setSelectedFeature] =
    useState<SelectedSpatialFeature | null>(null);
  const layerCacheRef = useRef(new Map<string, Layer>());
  const pendingLayerIdsRef = useRef(new Set<string>());
  const activeMapRef = useRef<ArcGISMap | null>(null);
  const layersRef = useRef<SpatialLayerState[]>([]);

  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  useEffect(() => {
    let isActive = true;

    void loadSpatialLayerConfigs()
      .then((configs) => {
        if (!isActive) return;

        setLayers(
          toLayerStates(configs),
        );
      })
      .catch((loadError: unknown) => {
        if (!isActive) return;

        setError(toErrorMessage(loadError));
      })
      .finally(() => {
        if (!isActive) return;

        setLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    activeMapRef.current = map;
  }, [map]);

  const ensureLayerOnMap = useCallback(
    async (config: SpatialLayerConfig) => {
      if (!map || pendingLayerIdsRef.current.has(config.id)) {
        return;
      }

      const cachedLayer = layerCacheRef.current.get(config.id);

      if (cachedLayer) {
        setSpatialLayerVisible(map, config.id, true);
        if (view) {
          applyPointZoomRule(
            cachedLayer,
            config,
            view.scale,
            pointModelSwitchScale,
          );
        }
        return;
      }

      pendingLayerIdsRef.current.add(config.id);
      setLayers((currentLayers) =>
        updateLayerState(currentLayers, config.id, {
          status: "loading",
          error: undefined,
        }),
      );

      try {
        const layer = await createSpatialLayer(config);

        if (activeMapRef.current !== map) {
          layer.destroy();
          return;
        }

        layer.visible = true;
        addSpatialLayerToMap(map, layer);
        layerCacheRef.current.set(config.id, layer);
        if (view) {
          applyPointZoomRule(layer, config, view.scale, pointModelSwitchScale);
        }
        setLayers((currentLayers) =>
          updateLayerState(currentLayers, config.id, {
            status: "ready",
            error: undefined,
          }),
        );
      } catch (createError: unknown) {
        const message = toErrorMessage(createError);
        console.error(`Failed to create spatial layer ${config.id}:`, createError);
        setLayers((currentLayers) =>
          updateLayerState(currentLayers, config.id, {
            status: "error",
            error: message,
          }),
        );
      } finally {
        pendingLayerIdsRef.current.delete(config.id);
      }
    },
    [map, pointModelSwitchScale, view],
  );

  useEffect(() => {
    if (!map) return;

    layers.forEach((layer) => {
      if (layer.visible) {
        void ensureLayerOnMap(layer.config);
        return;
      }

      if (layerCacheRef.current.has(layer.config.id)) {
        setSpatialLayerVisible(map, layer.config.id, false);
      }
    });
  }, [ensureLayerOnMap, layers, map]);

  useEffect(() => {
    if (!map) return;

    const layerCache = layerCacheRef.current;
    const pendingLayerIds = pendingLayerIdsRef.current;

    return () => {
      clearSpatialLayers(map, Array.from(layerCache.keys()));
      layerCache.clear();
      pendingLayerIds.clear();
      setSelectedFeature(null);
    };
  }, [map]);

  useEffect(() => {
    if (!view) return;

    const syncZoomRules = (scale: number) => {
      layerCacheRef.current.forEach((layer, layerId) => {
        const layerState = layersRef.current.find(
          (candidate) => candidate.config.id === layerId,
        );

        if (layerState) {
          applyPointZoomRule(
            layer,
            layerState.config,
            scale,
            pointModelSwitchScale,
          );
        }
      });
    };

    syncZoomRules(view.scale);

    const scaleHandle = view.watch("scale", (scale) => {
      syncZoomRules(scale);
    });

    return () => {
      scaleHandle.remove();
    };
  }, [pointModelSwitchScale, view]);

  useEffect(() => {
    if (!view) return;

    const clickHandle = view.on("click", async (event) => {
      const response = await view.hitTest(event);
      const spatialGraphic = response.results
        .map((result) => (result.type === "graphic" ? result.graphic : null))
        .find((graphic) => {
          if (!graphic) return false;

          const attributes = toRecord(graphic.attributes);
          const layerId = String(attributes.sourceLayerId ?? "");
          return Boolean(layerId && layerCacheRef.current.has(layerId));
        });

      if (!spatialGraphic) {
        setSelectedFeature(null);
        onClearSelection?.();
        return;
      }

      const selectedSpatialFeature = toSelectedSpatialFeature(spatialGraphic);
      setSelectedFeature(selectedSpatialFeature);

      if (selectedSpatialFeature) {
        onSelectFeature?.(spatialGraphic, selectedSpatialFeature);
      }
    });

    return () => {
      clickHandle.remove();
    };
  }, [onClearSelection, onSelectFeature, view]);

  const toggleLayer = useCallback((layerId: string, visible?: boolean) => {
    const targetLayer = layersRef.current.find(
      (layer) => layer.config.id === layerId,
    );

    if (!targetLayer) return;

    const nextVisible = visible ?? !targetLayer.visible;
    const nextConfig = {
      ...targetLayer.config,
      visible: nextVisible,
    };

    setLayers((currentLayers) =>
      currentLayers.map((layer) =>
        layer.config.id === layerId
          ? {
              ...layer,
              config: nextConfig,
              visible: nextVisible,
              error: undefined,
            }
          : layer,
      ),
    );

    if (map) {
      const cachedLayer = layerCacheRef.current.get(layerId);

      if (cachedLayer) {
        cachedLayer.visible = nextVisible;
      } else if (nextVisible) {
        void ensureLayerOnMap(nextConfig);
      }
    }

    const nextVisibilityByLayerId = layersRef.current.reduce<Record<string, boolean>>(
      (result, layer) => {
        result[layer.config.id] =
          layer.config.id === layerId ? nextVisible : layer.visible;
        return result;
      },
      {},
    );

    writePersistedLayerVisibility(nextVisibilityByLayerId);
  }, [ensureLayerOnMap, map]);

  const reloadLayer = useCallback(
    (layerId: string) => {
      const currentLayer = layersRef.current.find(
        (layer) => layer.config.id === layerId,
      );

      if (map) {
        removeSpatialLayerFromMap(map, layerId);
      }

      layerCacheRef.current.get(layerId)?.destroy();
      layerCacheRef.current.delete(layerId);
      pendingLayerIdsRef.current.delete(layerId);

      setLayers((currentLayers) =>
        updateLayerState(currentLayers, layerId, {
          visible: currentLayer?.visible ?? true,
          status: "idle",
          error: undefined,
        }),
      );
    },
    [map],
  );

  const removeLayer = useCallback(
    (layerId: string) => {
      if (map) {
        removeSpatialLayerFromMap(map, layerId);
      }

      layerCacheRef.current.get(layerId)?.destroy();
      layerCacheRef.current.delete(layerId);
      pendingLayerIdsRef.current.delete(layerId);

      setLayers((currentLayers) =>
        updateLayerState(currentLayers, layerId, {
          visible: false,
          status: "idle",
          error: undefined,
        }),
      );
    },
    [map],
  );

  const addLayer = useCallback(
    async (config: SpatialLayerConfig, file: File) => {
      const configs = await createStoredLayer(config, file);
      writePersistedLayerVisibility(
        configs.reduce<Record<string, boolean>>((result, layerConfig) => {
          result[layerConfig.id] = layerConfig.visible;
          return result;
        }, {}),
      );
      setLayers(toLayerStates(configs));
    },
    [],
  );

  const updateLayer = useCallback(
    async (layerId: string, config: SpatialLayerConfig, file?: File | null) => {
      if (map) {
        removeSpatialLayerFromMap(map, layerId);
      }

      layerCacheRef.current.get(layerId)?.destroy();
      layerCacheRef.current.delete(layerId);
      pendingLayerIdsRef.current.delete(layerId);

      const configs = await updateStoredLayer(layerId, config, file);
      writePersistedLayerVisibility(
        configs.reduce<Record<string, boolean>>((result, layerConfig) => {
          result[layerConfig.id] = layerConfig.visible;
          return result;
        }, {}),
      );
      setLayers(toLayerStates(configs));

      if (selectedFeature?.sourceLayerId === layerId) {
        setSelectedFeature(null);
      }
    },
    [map, selectedFeature?.sourceLayerId],
  );

  const deleteLayer = useCallback(
    async (layerId: string) => {
      if (map) {
        removeSpatialLayerFromMap(map, layerId);
      }

      layerCacheRef.current.get(layerId)?.destroy();
      layerCacheRef.current.delete(layerId);
      pendingLayerIdsRef.current.delete(layerId);

      const configs = await deleteStoredLayer(layerId);
      writePersistedLayerVisibility(
        configs.reduce<Record<string, boolean>>((result, layerConfig) => {
          result[layerConfig.id] = layerConfig.visible;
          return result;
        }, {}),
      );
      setLayers(toLayerStates(configs));

      if (selectedFeature?.sourceLayerId === layerId) {
        setSelectedFeature(null);
      }
    },
    [map, selectedFeature?.sourceLayerId],
  );

  const clearSelectedFeature = useCallback(() => {
    setSelectedFeature(null);
  }, []);

  return {
    layers,
    loading,
    error,
    selectedFeature,
    toggleLayer,
    reloadLayer,
    removeLayer,
    addLayer,
    updateLayer,
    deleteLayer,
    clearSelectedFeature,
  };
}
