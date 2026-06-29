import { useEffect, useRef, useState } from "react";
import { FiSettings } from "react-icons/fi";

import "@arcgis/core/assets/esri/themes/light/main.css";

import Basemap from "@arcgis/core/Basemap";
import Map from "@arcgis/core/Map";
import OpenStreetMapLayer from "@arcgis/core/layers/OpenStreetMapLayer";
import SceneView from "@arcgis/core/views/SceneView";

import { useAppDispatch, useAppSelector } from "../../app/hook";
import { MapDisplaySettingsPanel } from "./components/MapDisplaySettingsPanel";
import { MapEditingPanels } from "./components/MapEditingPanels";
import { EditorManager } from "./managers/EditorManager";
import { MapInteractionManager } from "./managers/MapInteractionManager";
import { SelectionManager } from "./managers/SelectionManager";
import { SpatialLayerPanel } from "../../modules/spatial-layers/components/SpatialLayerPanel";
import { useSpatialLayers } from "../../modules/spatial-layers/hooks/useSpatialLayers";
import {
  deleteIndependentEntity,
  fetchIndependentEntities,
  updateIndependentEntity,
} from "../../services/api/entityApi";
import {
  clearSelectedModel,
  deletePoint,
  finishEditingModel,
  initializePoints,
  selectModel,
  startEditingModel,
  updateTransformDraft,
  cancelEditingModel,
} from "./state/mapEditingSlice";
import {
  buildModelTransformState,
  ensurePointFeatureLayers,
  deletePointFeatures,
  renderPoints,
  syncPointFeatureLayersVisibility,
  updatePointFeatureLayersModelSwitchScale,
} from "../../utils/map-render/renderPoint";
import {
  DEFAULT_MAP_DISPLAY_SETTINGS,
  MAP_DISPLAY_SETTINGS_STORAGE_KEY,
  clampGroundOpacity,
  normalizeMapDisplaySettings,
  normalizeModelSwitchScale,
  type MapBasemapOption,
  type MapDisplaySettings,
} from "./types/mapDisplaySettings";
import { closeViewPopup } from "./utils/closeViewPopup";

type ManagerBundle = {
  map: Map;
  view: SceneView;
  selectionManager: SelectionManager;
  editorManager: EditorManager;
  interactionManager: MapInteractionManager;
};

function loadMapDisplaySettings() {
  if (typeof window === "undefined") {
    return DEFAULT_MAP_DISPLAY_SETTINGS;
  }

  try {
    const rawValue = window.localStorage.getItem(
      MAP_DISPLAY_SETTINGS_STORAGE_KEY,
    );

    if (!rawValue) {
      return DEFAULT_MAP_DISPLAY_SETTINGS;
    }

    return normalizeMapDisplaySettings(JSON.parse(rawValue) as unknown);
  } catch {
    return DEFAULT_MAP_DISPLAY_SETTINGS;
  }
}

function createBasemap(basemap: MapBasemapOption) {
  switch (basemap) {
    case "arcgis-streets":
      return "streets-vector";
    case "arcgis-satellite":
      return "satellite";
    case "arcgis-hybrid":
      return "hybrid";
    case "arcgis-topo":
      return "topo-vector";
    case "arcgis-dark-gray":
      return "dark-gray-vector";
    case "arcgis-light-gray":
      return "gray-vector";
    case "arcgis-navigation":
      return "streets-navigation-vector";
    case "osm":
    default:
      return new Basemap({
        id: "open-street-map",
        title: "OpenStreetMap",
        baseLayers: [new OpenStreetMapLayer()],
      });
  }
}

function applyMapDisplaySettings(map: Map, settings: MapDisplaySettings) {
  map.ground.opacity = clampGroundOpacity(settings.groundOpacity);
  map.ground.navigationConstraint = {
    type: "none",
  };

  const nextBasemap = createBasemap(settings.basemap);
  map.basemap = nextBasemap;

  const activeBasemap = map.basemap;
  if (settings.basemap !== "osm" && activeBasemap && typeof activeBasemap.loadAll === "function") {
    void activeBasemap.loadAll().catch((error: unknown) => {
      console.warn(`ArcGIS basemap "${settings.basemap}" failed, fallback to OSM:`, error);
      map.basemap = createBasemap("osm");
    });
  }
}

export default function ArcgisSceneMap() {
  const dispatch = useAppDispatch();
  const mapRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<ManagerBundle | null>(null);
  const [mapInstance, setMapInstance] = useState<Map | null>(null);
  const [viewInstance, setViewInstance] = useState<SceneView | null>(null);
  const [currentScale, setCurrentScale] = useState(
    DEFAULT_MAP_DISPLAY_SETTINGS.modelSwitchScale,
  );
  const [mapDisplaySettings, setMapDisplaySettings] = useState<MapDisplaySettings>(
    () => loadMapDisplaySettings(),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pointsById = useAppSelector((state) => state.mapEditing.pointsById);
  const selectedModel = useAppSelector(
    (state) => state.mapEditing.selectedModel,
  );
  const pointsRef = useRef(pointsById);
  const mapDisplaySettingsRef = useRef(mapDisplaySettings);
  const spatialLayers = useSpatialLayers({
    map: mapInstance,
    view: viewInstance,
    pointModelSwitchScale: mapDisplaySettings.modelSwitchScale,
  });

  useEffect(() => {
    pointsRef.current = pointsById;
  }, [pointsById]);

  useEffect(() => {
    mapDisplaySettingsRef.current = mapDisplaySettings;

    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        MAP_DISPLAY_SETTINGS_STORAGE_KEY,
        JSON.stringify(mapDisplaySettings),
      );
    }

    if (!mapInstance) return;

    applyMapDisplaySettings(mapInstance, mapDisplaySettings);
    updatePointFeatureLayersModelSwitchScale(
      mapInstance,
      mapDisplaySettings.modelSwitchScale,
    );

    if (viewInstance) {
      syncPointFeatureLayersVisibility(mapInstance, viewInstance.scale);
      setCurrentScale(viewInstance.scale);
    }
  }, [mapDisplaySettings, mapInstance, viewInstance]);

  useEffect(() => {
    if (!mapRef.current) return;

    let isDisposed = false;

    const initialSettings = mapDisplaySettingsRef.current;
    const map = new Map({
      basemap: createBasemap(initialSettings.basemap),
      ground: "world-elevation",
    });
    applyMapDisplaySettings(map, initialSettings);

    const view = new SceneView({
      container: mapRef.current,
      map,
      camera: {
        position: {
          longitude: 105.7469,
          latitude: 10.0452,
          z: 1500,
        },
        tilt: 65,
        heading: 0,
      },
      popupEnabled: false,
    });

    const { modelLayer, pinLayer } = ensurePointFeatureLayers(map);

    const selectionManager = new SelectionManager(view, modelLayer);
    const editorManager = new EditorManager({
      view,
      modelLayer,
      getPointById: (pointId) => pointsRef.current[pointId],
      onEditingChange: (isEditing) => {
        if (isEditing) {
          dispatch(startEditingModel());
        }
      },
      onTransformChange: (transform) => {
        dispatch(updateTransformDraft(transform));
      },
      onConfirm: async ({ point, transform }) => {
        const savedPoint = await updateIndependentEntity(point);
        dispatch(
          finishEditingModel({
            point: savedPoint,
            transform,
          }),
        );
        console.log("Saved backend model point:", savedPoint);
      },
      selectionManager,
    });

    const interactionManager = new MapInteractionManager({
      view,
      pinLayer,
      modelLayer,
      isEditing: () => editorManager.isEditing(),
      onModelClick: async (feature) => {
        const pointId = String(feature.attributes?.pointId ?? "");
        const point = pointsRef.current[pointId];

        if (!point) return;

        await selectionManager.select(feature);

        dispatch(selectModel(buildModelTransformState(feature, point)));
      },
      onPinClick: () => {
        selectionManager.clear();
        dispatch(clearSelectedModel());
      },
      onMapClear: () => {
        selectionManager.clear();
        closeViewPopup(view);
        dispatch(clearSelectedModel());
      },
    });

    interactionManager.initialize();

    setMapInstance(map);
    setViewInstance(view);

    managerRef.current = {
      map,
      view,
      selectionManager,
      editorManager,
      interactionManager,
    };

    dispatch(initializePoints([]));
    updatePointFeatureLayersModelSwitchScale(
      map,
      initialSettings.modelSwitchScale,
    );
    syncPointFeatureLayersVisibility(map, view.scale);
    setCurrentScale(view.scale);

    void fetchIndependentEntities()
      .then((points) => {
        if (isDisposed) return;

        dispatch(initializePoints(points));
        renderPoints(points, map);
        updatePointFeatureLayersModelSwitchScale(
          map,
          initialSettings.modelSwitchScale,
        );
        syncPointFeatureLayersVisibility(map, view.scale);
      })
      .catch((error: unknown) => {
        console.error("Failed to load independent entities:", error);
      });

    void view.when(() => {
      if (isDisposed) return;

      syncPointFeatureLayersVisibility(map, view.scale);
      setCurrentScale(view.scale);
    });

    const scaleHandle = view.watch("scale", (scale) => {
      setCurrentScale(scale);
      syncPointFeatureLayersVisibility(map, scale);
    });

    return () => {
      isDisposed = true;
      managerRef.current?.interactionManager.dispose();
      managerRef.current?.editorManager.dispose();
      managerRef.current?.selectionManager.dispose();
      managerRef.current = null;
      setMapInstance(null);
      setViewInstance(null);
      scaleHandle.remove();
      view.destroy();
    };
  }, [dispatch]);

  const handleClose = () => {
    managerRef.current?.selectionManager.clear();
    if (managerRef.current) {
      closeViewPopup(managerRef.current.view);
    }
    dispatch(clearSelectedModel());
  };

  const handleEdit = async () => {
    const selectedFeature =
      managerRef.current?.selectionManager.getSelectedFeature();

    if (!selectedFeature) return;

    await managerRef.current?.editorManager.startEdit(selectedFeature);
  };

  const handleDelete = async () => {
    const selectedPointId = selectedModel?.pointId;
    const managers = managerRef.current;
    const point = selectedPointId ? pointsRef.current[selectedPointId] : undefined;

    if (!selectedPointId || !managers || !point) return;

    managers.selectionManager.clear();
    closeViewPopup(managers.view);

    try {
      await deleteIndependentEntity(selectedPointId);
      await deletePointFeatures(managers.map, selectedPointId);
      dispatch(deletePoint(selectedPointId));
      console.log("Deleted backend model point:", point);
    } catch (error) {
      console.error("Failed to delete backend point:", error);
    }
  };

  const handleConfirm = async () => {
    try {
      await managerRef.current?.editorManager.confirm();
    } catch (error) {
      console.error("Failed to confirm model edit:", error);
    }
  };

  const handleCancel = async () => {
    if (!selectedModel) return;

    await managerRef.current?.editorManager.cancel();
    dispatch(cancelEditingModel(selectedModel));
  };

  return (
    <div className="relative h-screen w-screen">
      <div ref={mapRef} className="h-full w-full" />
      <SpatialLayerPanel
        layers={spatialLayers.layers}
        loading={spatialLayers.loading}
        error={spatialLayers.error}
        selectedFeature={spatialLayers.selectedFeature}
        onToggleLayer={spatialLayers.toggleLayer}
        onReloadLayer={spatialLayers.reloadLayer}
        onAddLayer={spatialLayers.addLayer}
        onUpdateLayer={spatialLayers.updateLayer}
        onDeleteLayer={spatialLayers.deleteLayer}
        onCloseSelectedFeature={spatialLayers.clearSelectedFeature}
      />
      {settingsOpen ? (
        <MapDisplaySettingsPanel
          currentScale={currentScale}
          settings={mapDisplaySettings}
          onClose={() => setSettingsOpen(false)}
          onChange={(nextSettings) =>
            setMapDisplaySettings({
              basemap: nextSettings.basemap,
              groundOpacity: clampGroundOpacity(nextSettings.groundOpacity),
              modelSwitchScale: normalizeModelSwitchScale(
                nextSettings.modelSwitchScale,
              ),
            })
          }
        />
      ) : (
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="absolute top-18 right-4 z-10 inline-flex w-42 h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:border-arcgis-blue hover:bg-arcgis-blue-light/40 hover:text-arcgis-blue hover:shadow-lg active:translate-y-0"
          aria-label="Cài đặt bản đồ"
          title="Cài đặt bản đồ"
        >
          <FiSettings className="text-arcgis-blue text-lg" aria-hidden="true" />
          <span>Cài đặt bản đồ</span>
        </button>
      )}
      <MapEditingPanels
        onClose={handleClose}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    </div>
  );
}
