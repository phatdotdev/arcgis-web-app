import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiSettings } from "react-icons/fi";

import "@arcgis/core/assets/esri/themes/light/main.css";

import Basemap from "@arcgis/core/Basemap";
import Map from "@arcgis/core/Map";
import type Graphic from "@arcgis/core/Graphic";
import Point from "@arcgis/core/geometry/Point";
import Polygon from "@arcgis/core/geometry/Polygon";
import Polyline from "@arcgis/core/geometry/Polyline";
import OpenStreetMapLayer from "@arcgis/core/layers/OpenStreetMapLayer";
import SceneView from "@arcgis/core/views/SceneView";

import { useAppDispatch, useAppSelector } from "../../app/hook";
import { IndependentEntityManagerPanel } from "./components/IndependentEntityManagerPanel";
import { MapDisplaySettingsPanel } from "./components/MapDisplaySettingsPanel";
import { MapEditingPanels } from "./components/MapEditingPanels";
import { IndependentCreationManager } from "./creation/independentCreationManager";
import {
  configureSelectionHighlight,
  EntitySelectionManager,
} from "./highlight/entitySelectionManager";
import { EditorManager } from "./managers/EditorManager";
import { MapInteractionManager } from "./managers/MapInteractionManager";
import { SelectionManager } from "./managers/SelectionManager";
import { SpatialLayerPanel } from "../../modules/spatial-layers/components/SpatialLayerPanel";
import { useSpatialLayers } from "../../modules/spatial-layers/hooks/useSpatialLayers";
import { updateStoredLayerFeatureGeometry } from "../../modules/spatial-layers/services/layerCrud.service";
import type {
  GeoJSONGeometry,
  GeoJSONPosition,
} from "../../modules/spatial-layers/types/geojson.types";
import type {
  SelectedSpatialFeature,
  SpatialGeometryType,
} from "../../modules/spatial-layers/types/spatial-layer.types";
import {
  createIndependentEntity as createIndependentEntityFeatureApi,
  deleteIndependentEntity,
  fetchIndependentEntityFeatures,
  updateIndependentEntity,
  updateIndependentEntityFeature,
} from "../../services/api/entityApi";
import {
  cancelCreation,
  clearSelectedEntity,
  clearSelectedModel,
  deletePoint,
  finishEditingModel,
  finishCreationGeometry,
  initializePoints,
  initializeIndependentEntities,
  removeIndependentEntity,
  selectEntity,
  selectModel,
  setCreationVertices,
  setDetailPanelOpen,
  setEditPanelOpen,
  setManagerPanelOpen,
  startEditingModel,
  startCreateIndependentEntity,
  updateTransformDraft,
  cancelEditingModel,
} from "./state/mapEditingSlice";
import {
  buildModelTransformState,
  ensurePointFeatureLayers,
  deletePointFeatures,
  getModelFeatureLayer,
  getPinFeatureLayer,
  queryFeatureByPointId,
  syncPointFeatureLayersVisibility,
  updatePointFeatureLayersModelSwitchScale,
} from "../../utils/map-render/renderPoint";
import {
  getOrCreateIndependentGeometryFeatureLayers,
  queryIndependentGeometryFeatureByEntityId,
  renderIndependentEntities,
} from "../../utils/map-render/renderIndependentEntity";
import {
  getIndependentEntityId,
  getIndependentEntityType,
  toMapPoint3DList,
  type CreationCoordinate,
  type IndependentCreationType,
  type IndependentEntityFeature,
} from "./types/independentEntity";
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
  entitySelectionManager: EntitySelectionManager;
  creationManager: IndependentCreationManager;
  selectionManager: SelectionManager;
  editorManager: EditorManager;
  interactionManager: MapInteractionManager;
};

function collectFeatureCoordinates(
  value: unknown,
  result: CreationCoordinate[] = [],
) {
  if (!Array.isArray(value)) {
    return result;
  }

  if (
    value.length >= 2 &&
    typeof value[0] === "number" &&
    typeof value[1] === "number"
  ) {
    result.push([value[0], value[1], typeof value[2] === "number" ? value[2] : 0]);
    return result;
  }

  value.forEach((item) => collectFeatureCoordinates(item, result));
  return result;
}

function getFeatureCenter(feature: IndependentEntityFeature) {
  const coordinates = collectFeatureCoordinates(feature.geometry.coordinates);

  if (coordinates.length === 0) {
    return null;
  }

  const totals = coordinates.reduce(
    (accumulator, coordinate) => ({
      longitude: accumulator.longitude + coordinate[0],
      latitude: accumulator.latitude + coordinate[1],
      z: accumulator.z + coordinate[2],
    }),
    {
      longitude: 0,
      latitude: 0,
      z: 0,
    },
  );

  return new Point({
    longitude: totals.longitude / coordinates.length,
    latitude: totals.latitude / coordinates.length,
    z: totals.z / coordinates.length,
    spatialReference: {
      wkid: 4326,
    },
  });
}

function getSpatialFeatureEditKey(feature: SelectedSpatialFeature) {
  return `${feature.sourceLayerId}:${feature.id}`;
}

function toGeoJsonPosition(position: number[]): GeoJSONPosition {
  return [
    Number(position[0] ?? 0),
    Number(position[1] ?? 0),
    Number(position[2] ?? 0),
  ];
}

function getSpatialGeometryType(graphic: Graphic) {
  return String(
    graphic.attributes?.geometryType ?? "",
  ) as SpatialGeometryType;
}

function createGeoJsonGeometryFromSpatialGraphic(
  graphic: Graphic,
): GeoJSONGeometry {
  const geometryType = getSpatialGeometryType(graphic);

  if (geometryType === "Point") {
    const geometry = graphic.geometry as Point | null;

    if (!geometry) {
      throw new Error("Selected spatial feature has no point geometry.");
    }

    return {
      type: "Point",
      coordinates: [
        Number(geometry.longitude ?? 0),
        Number(geometry.latitude ?? 0),
        Number(geometry.z ?? 0),
      ],
    };
  }

  if (geometryType === "LineString") {
    const geometry = graphic.geometry as Polyline | null;
    const path = geometry?.paths?.[0] ?? [];

    return {
      type: "LineString",
      coordinates: path.map(toGeoJsonPosition),
    };
  }

  if (geometryType === "Polygon") {
    const geometry = graphic.geometry as Polygon | null;

    return {
      type: "Polygon",
      coordinates: (geometry?.rings ?? []).map((ring) =>
        ring.map(toGeoJsonPosition),
      ),
    };
  }

  if (geometryType === "MultiPolygon") {
    const geometry = graphic.geometry as Polygon | null;

    return {
      type: "MultiPolygon",
      coordinates: [
        (geometry?.rings ?? []).map((ring) => ring.map(toGeoJsonPosition)),
      ],
    };
  }

  throw new Error(`Unsupported spatial geometry type ${geometryType}.`);
}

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
  const selectedSpatialGraphicRef = useRef<Graphic | null>(null);
  const spatialFeatureSaveRef = useRef<(graphic: Graphic) => Promise<void>>(
    async () => undefined,
  );
  const [mapInstance, setMapInstance] = useState<Map | null>(null);
  const [viewInstance, setViewInstance] = useState<SceneView | null>(null);
  const [currentScale, setCurrentScale] = useState(
    DEFAULT_MAP_DISPLAY_SETTINGS.modelSwitchScale,
  );
  const [mapDisplaySettings, setMapDisplaySettings] = useState<MapDisplaySettings>(
    () => loadMapDisplaySettings(),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [geometryEditingEntityId, setGeometryEditingEntityId] = useState<
    string | null
  >(null);
  const [spatialEditingFeatureId, setSpatialEditingFeatureId] = useState<
    string | null
  >(null);
  const pointsById = useAppSelector((state) => state.mapEditing.pointsById);
  const selectedModel = useAppSelector(
    (state) => state.mapEditing.selectedModel,
  );
  const independentEntitiesById = useAppSelector(
    (state) => state.mapEditing.independentEntitiesById,
  );
  const selectedEntityId = useAppSelector(
    (state) => state.mapEditing.selectedEntityId,
  );
  const selectedEntitySource = useAppSelector(
    (state) => state.mapEditing.selectedEntitySource,
  );
  const creationMode = useAppSelector(
    (state) => state.mapEditing.creationMode,
  );
  const creationDraft = useAppSelector(
    (state) => state.mapEditing.creationDraft,
  );
  const isManagerPanelOpen = useAppSelector(
    (state) => state.mapEditing.isManagerPanelOpen,
  );
  const isDetailPanelOpen = useAppSelector(
    (state) => state.mapEditing.isDetailPanelOpen,
  );
  const isEditPanelOpen = useAppSelector(
    (state) => state.mapEditing.isEditPanelOpen,
  );
  const independentFeatures = useMemo(
    () => Object.values(independentEntitiesById),
    [independentEntitiesById],
  );
  const pointsRef = useRef(pointsById);
  const independentFeaturesRef = useRef(independentFeatures);
  const creationModeRef = useRef(creationMode);
  const selectedEntitySourceRef = useRef(selectedEntitySource);
  const mapDisplaySettingsRef = useRef(mapDisplaySettings);
  const handleSpatialFeatureSelect = useCallback(
    (graphic: Graphic, feature: { id: string | number; sourceLayerId: string }) => {
      selectedSpatialGraphicRef.current = graphic;
      managerRef.current?.selectionManager.clear();
      if (managerRef.current) {
        void managerRef.current.entitySelectionManager.selectFeatureByGraphic(
          managerRef.current.view,
          graphic,
        );
      }
      dispatch(
        selectEntity({
          id: `${feature.sourceLayerId}:${feature.id}`,
          source: "layer",
        }),
      );
    },
    [dispatch],
  );
  const handleSpatialFeatureClear = useCallback(() => {
    if (selectedEntitySourceRef.current !== "layer") return;

    selectedSpatialGraphicRef.current = null;
    setSpatialEditingFeatureId(null);
    managerRef.current?.entitySelectionManager.clearSelection();
    dispatch(clearSelectedEntity());
  }, [dispatch]);
  const spatialLayers = useSpatialLayers({
    map: mapInstance,
    view: viewInstance,
    pointModelSwitchScale: mapDisplaySettings.modelSwitchScale,
    onSelectFeature: handleSpatialFeatureSelect,
    onClearSelection: handleSpatialFeatureClear,
  });

  useEffect(() => {
    spatialFeatureSaveRef.current = async (graphic: Graphic) => {
      const layerId = String(graphic.attributes?.sourceLayerId ?? "");
      const featureId = String(graphic.attributes?.id ?? "");

      if (!layerId || !featureId) {
        throw new Error("Selected spatial feature is missing layer id or id.");
      }

      await updateStoredLayerFeatureGeometry(
        layerId,
        featureId,
        createGeoJsonGeometryFromSpatialGraphic(graphic),
      );

      spatialLayers.reloadLayer(layerId);
      spatialLayers.clearSelectedFeature();
      selectedSpatialGraphicRef.current = null;
      managerRef.current?.entitySelectionManager.clearSelection();
      dispatch(clearSelectedEntity());
      setSpatialEditingFeatureId(null);
    };
  }, [dispatch, spatialLayers]);

  useEffect(() => {
    pointsRef.current = pointsById;
  }, [pointsById]);

  useEffect(() => {
    independentFeaturesRef.current = independentFeatures;
  }, [independentFeatures]);

  useEffect(() => {
    creationModeRef.current = creationMode;
  }, [creationMode]);

  useEffect(() => {
    selectedEntitySourceRef.current = selectedEntitySource;
  }, [selectedEntitySource]);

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
    configureSelectionHighlight(view);

    const { modelLayer, pinLayer } = ensurePointFeatureLayers(map);
    const { lineLayer, polygonLayer } =
      getOrCreateIndependentGeometryFeatureLayers(map);
    const entitySelectionManager = new EntitySelectionManager(map);
    const creationManager = new IndependentCreationManager(map);

    const selectionManager = new SelectionManager(
      view,
      modelLayer,
      entitySelectionManager,
    );
    const editorManager = new EditorManager({
      map,
      view,
      modelLayer,
      getPointById: (pointId) => pointsRef.current[pointId],
      getIndependentFeatureById: (entityId) =>
        independentFeaturesRef.current.find(
          (feature) => getIndependentEntityId(feature) === entityId,
        ),
      onEditingChange: (isEditing) => {
        if (isEditing) {
          dispatch(startEditingModel());
          return;
        }

        setGeometryEditingEntityId(null);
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
      onIndependentGeometryConfirm: async (feature) => {
        const savedFeature = await updateIndependentEntityFeature(feature);
        const features = await fetchIndependentEntityFeatures();

        dispatch(initializeIndependentEntities(features));
        dispatch(initializePoints(toMapPoint3DList(features)));
        renderIndependentEntities(features, map);
        updatePointFeatureLayersModelSwitchScale(
          map,
          mapDisplaySettingsRef.current.modelSwitchScale,
        );
        syncPointFeatureLayersVisibility(map, view.scale);

        const nextFeature =
          features.find(
            (candidate) =>
              getIndependentEntityId(candidate) ===
              getIndependentEntityId(savedFeature ?? feature),
          ) ??
          savedFeature ??
          feature;

        const selectedGraphic = await queryIndependentGeometryFeatureByEntityId(
          map,
          getIndependentEntityId(nextFeature),
        );

        if (selectedGraphic) {
          await entitySelectionManager.selectFeatureByGraphic(
            view,
            selectedGraphic,
          );
        }

        dispatch(
          selectEntity({
            id: getIndependentEntityId(nextFeature),
            source: "independent",
          }),
        );
      },
      onSpatialFeatureConfirm: async (feature) => {
        await spatialFeatureSaveRef.current(feature);
      },
      selectionManager,
    });

    const interactionManager = new MapInteractionManager({
      view,
      pinLayer,
      modelLayer,
      independentGeometryLayers: [lineLayer, polygonLayer],
      isEditing: () => editorManager.isEditing(),
      onCreateClick: (location) => {
        if (creationModeRef.current === "idle") {
          return false;
        }

        const result = creationManager.handleMapClick(location);

        if (!result) {
          return true;
        }

        if (result.status === "vertex-added") {
          dispatch(setCreationVertices(result.vertices));
          return true;
        }

        dispatch(finishCreationGeometry(result.feature));
        return true;
      },
      onModelClick: async (feature) => {
        const pointId = String(feature.attributes?.pointId ?? "");
        const point = pointsRef.current[pointId];

        if (!point) return;

        await selectionManager.select(feature);

        dispatch(selectModel(buildModelTransformState(feature, point)));
      },
      onPinClick: (feature) => {
        const pointId = String(feature.attributes?.pointId ?? "");
        const independentFeature = independentFeaturesRef.current.find(
          (candidate) => getIndependentEntityId(candidate) === pointId,
        );

        selectionManager.clear();
        closeViewPopup(view);

        if (independentFeature) {
          void entitySelectionManager.selectFeatureByGraphic(view, feature);
          dispatch(
            selectEntity({
              id: pointId,
              source: "independent",
            }),
          );
          return;
        }

        void entitySelectionManager.selectFeatureByGraphic(view, feature);
      },
      onIndependentGeometryClick: (feature) => {
        const entityId = String(feature.attributes?.entityId ?? "");
        const independentFeature = independentFeaturesRef.current.find(
          (candidate) => getIndependentEntityId(candidate) === entityId,
        );

        if (!independentFeature) return;

        selectionManager.clear();
        closeViewPopup(view);
        void entitySelectionManager.selectFeatureByGraphic(view, feature);
        dispatch(
          selectEntity({
            id: entityId,
            source: "independent",
          }),
        );
      },
      onMapClear: () => {
        selectedSpatialGraphicRef.current = null;
        setSpatialEditingFeatureId(null);
        selectionManager.clear();
        entitySelectionManager.clearSelection();
        closeViewPopup(view);
        dispatch(clearSelectedModel());
        dispatch(clearSelectedEntity());
      },
    });

    interactionManager.initialize();

    setMapInstance(map);
    setViewInstance(view);

    managerRef.current = {
      map,
      view,
      entitySelectionManager,
      creationManager,
      selectionManager,
      editorManager,
      interactionManager,
    };

    dispatch(initializePoints([]));
    dispatch(initializeIndependentEntities([]));
    updatePointFeatureLayersModelSwitchScale(
      map,
      initialSettings.modelSwitchScale,
    );
    syncPointFeatureLayersVisibility(map, view.scale);
    setCurrentScale(view.scale);

    void fetchIndependentEntityFeatures()
      .then((features) => {
        if (isDisposed) return;

        dispatch(initializeIndependentEntities(features));
        dispatch(initializePoints(toMapPoint3DList(features)));
        renderIndependentEntities(features, map);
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
      managerRef.current?.entitySelectionManager.dispose();
      managerRef.current?.creationManager.dispose();
      managerRef.current = null;
      setMapInstance(null);
      setViewInstance(null);
      scaleHandle.remove();
      view.destroy();
    };
  }, [dispatch]);

  useEffect(() => {
    if (!mapInstance) return;

    renderIndependentEntities(independentFeatures, mapInstance);
    updatePointFeatureLayersModelSwitchScale(
      mapInstance,
      mapDisplaySettings.modelSwitchScale,
    );

    if (viewInstance) {
      syncPointFeatureLayersVisibility(mapInstance, viewInstance.scale);
    }
  }, [
    independentFeatures,
    mapDisplaySettings.modelSwitchScale,
    mapInstance,
    viewInstance,
  ]);

  useEffect(() => {
    const creationManager = managerRef.current?.creationManager;

    if (!creationManager || creationMode === "idle" || creationMode === "editing") {
      return;
    }

    creationManager.start(creationMode);
  }, [creationMode]);

  const reloadIndependentEntities = useCallback(async () => {
    const features = await fetchIndependentEntityFeatures();

    dispatch(initializeIndependentEntities(features));
    dispatch(initializePoints(toMapPoint3DList(features)));

    if (managerRef.current) {
      renderIndependentEntities(features, managerRef.current.map);
      updatePointFeatureLayersModelSwitchScale(
        managerRef.current.map,
        mapDisplaySettingsRef.current.modelSwitchScale,
      );
      syncPointFeatureLayersVisibility(
        managerRef.current.map,
        managerRef.current.view.scale,
      );
    }

    return features;
  }, [dispatch]);

  const selectIndependentFeatureOnMap = useCallback(
    async (feature: IndependentEntityFeature, shouldZoom = true) => {
      const managers = managerRef.current;
      const entityId = getIndependentEntityId(feature);

      if (!managers) return;

      managers.selectionManager.clear();

      let selectedGraphic: Graphic | null = null;

      if (feature.geometry.type === "Point") {
        const targetLayer =
          getIndependentEntityType(feature) === "model3d"
            ? getModelFeatureLayer(managers.map)
            : getPinFeatureLayer(managers.map);

        selectedGraphic = targetLayer
          ? await queryFeatureByPointId(targetLayer, entityId)
          : null;
      } else {
        selectedGraphic = await queryIndependentGeometryFeatureByEntityId(
          managers.map,
          entityId,
        );
      }

      if (selectedGraphic) {
        await managers.entitySelectionManager.selectFeatureByGraphic(
          managers.view,
          selectedGraphic,
        );
      } else {
        managers.entitySelectionManager.clearSelection();
      }

      if (!shouldZoom) return;

      const center = getFeatureCenter(feature);

      if (!center) return;

      await managers.view
        .goTo(
          {
            target: center,
            scale: Math.min(managers.view.scale, 1200),
          },
          {
            animate: true,
            duration: 700,
          },
        )
        .catch(() => undefined);
    },
    [],
  );

  const handleStartCreate = useCallback(
    (type: IndependentCreationType) => {
      managerRef.current?.selectionManager.clear();
      managerRef.current?.entitySelectionManager.clearSelection();
      dispatch(startCreateIndependentEntity(type));
    },
    [dispatch],
  );

  const handleCancelCreation = useCallback(() => {
    managerRef.current?.creationManager.clearPreview();
    managerRef.current?.entitySelectionManager.clearSelection();
    dispatch(cancelCreation());
  }, [dispatch]);

  const handleSelectIndependentEntity = useCallback(
    (feature: IndependentEntityFeature) => {
      const entityId = getIndependentEntityId(feature);

      void selectIndependentFeatureOnMap(feature);

      dispatch(
        selectEntity({
          id: entityId,
          source: "independent",
        }),
      );
    },
    [dispatch, selectIndependentFeatureOnMap],
  );

  const handleStartGeometryEdit = useCallback(
    async (feature: IndependentEntityFeature) => {
      const managers = managerRef.current;
      const entityId = getIndependentEntityId(feature);

      if (!managers || feature.geometry.type === "Point") return;

      const graphic = await queryIndependentGeometryFeatureByEntityId(
        managers.map,
        entityId,
      );

      if (!graphic) return;

      managers.selectionManager.clear();
      await managers.entitySelectionManager.selectFeatureByGraphic(
        managers.view,
        graphic,
      );
      dispatch(
        selectEntity({
          id: entityId,
          source: "independent",
        }),
      );
      setGeometryEditingEntityId(entityId);
      await managers.editorManager.startIndependentGeometryEdit(graphic);
    },
    [dispatch],
  );

  const handleConfirmGeometryEdit = useCallback(async () => {
    try {
      await managerRef.current?.editorManager.confirm();
    } catch (error) {
      console.error("Failed to confirm independent geometry edit:", error);
    }
  }, []);

  const handleCancelGeometryEdit = useCallback(async () => {
    try {
      await managerRef.current?.editorManager.cancel();
    } catch (error) {
      console.error("Failed to cancel independent geometry edit:", error);
    } finally {
      setGeometryEditingEntityId(null);
    }
  }, []);

  const handleStartSpatialFeatureEdit = useCallback(
    async (feature: SelectedSpatialFeature) => {
      const managers = managerRef.current;
      const graphic = selectedSpatialGraphicRef.current;

      if (!managers || !graphic) return;

      managers.selectionManager.clear();
      await managers.entitySelectionManager.selectFeatureByGraphic(
        managers.view,
        graphic,
      );
      setSpatialEditingFeatureId(getSpatialFeatureEditKey(feature));
      await managers.editorManager.startSpatialFeatureEdit(graphic);
    },
    [],
  );

  const handleConfirmSpatialFeatureEdit = useCallback(async () => {
    try {
      await managerRef.current?.editorManager.confirm();
    } catch (error) {
      console.error("Failed to confirm spatial feature edit:", error);
    }
  }, []);

  const handleCancelSpatialFeatureEdit = useCallback(async () => {
    try {
      await managerRef.current?.editorManager.cancel();
    } catch (error) {
      console.error("Failed to cancel spatial feature edit:", error);
    } finally {
      setSpatialEditingFeatureId(null);
    }
  }, []);

  const handleSaveDraft = useCallback(
    async (feature: IndependentEntityFeature) => {
      const savedFeature = await createIndependentEntityFeatureApi(feature);

      if (savedFeature) {
        managerRef.current?.creationManager.clearPreview();
        dispatch(cancelCreation());
        const features = await reloadIndependentEntities();
        const nextFeature =
          features.find(
            (candidate) =>
              getIndependentEntityId(candidate) ===
              getIndependentEntityId(savedFeature),
          ) ?? savedFeature;

        await selectIndependentFeatureOnMap(nextFeature, false);
        dispatch(
          selectEntity({
            id: getIndependentEntityId(nextFeature),
            source: "independent",
          }),
        );
      }
    },
    [dispatch, reloadIndependentEntities, selectIndependentFeatureOnMap],
  );

  const handleUpdateEntity = useCallback(
    async (feature: IndependentEntityFeature) => {
      const savedFeature = await updateIndependentEntityFeature(feature);

      if (savedFeature) {
        const features = await reloadIndependentEntities();
        const nextFeature =
          features.find(
            (candidate) =>
              getIndependentEntityId(candidate) ===
              getIndependentEntityId(savedFeature),
          ) ?? savedFeature;

        await selectIndependentFeatureOnMap(nextFeature, false);
        dispatch(
          selectEntity({
            id: getIndependentEntityId(nextFeature),
            source: "independent",
          }),
        );
      }
    },
    [dispatch, reloadIndependentEntities, selectIndependentFeatureOnMap],
  );

  const handleDeleteEntity = useCallback(
    async (feature: IndependentEntityFeature) => {
      const entityId = getIndependentEntityId(feature);

      await deleteIndependentEntity(entityId);
      managerRef.current?.entitySelectionManager.clearSelection();
      dispatch(removeIndependentEntity(entityId));
      dispatch(deletePoint(entityId));
      dispatch(clearSelectedEntity());
      await reloadIndependentEntities();
    },
    [dispatch, reloadIndependentEntities],
  );

  const handleClose = () => {
    managerRef.current?.selectionManager.clear();
    managerRef.current?.entitySelectionManager.clearSelection();
    if (managerRef.current) {
      closeViewPopup(managerRef.current.view);
    }
    dispatch(clearSelectedModel());
    dispatch(clearSelectedEntity());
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
      dispatch(removeIndependentEntity(selectedPointId));
      dispatch(deletePoint(selectedPointId));
      dispatch(clearSelectedEntity());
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
        editingFeatureId={spatialEditingFeatureId}
        onToggleLayer={spatialLayers.toggleLayer}
        onReloadLayer={spatialLayers.reloadLayer}
        onAddLayer={spatialLayers.addLayer}
        onUpdateLayer={spatialLayers.updateLayer}
        onDeleteLayer={spatialLayers.deleteLayer}
        onStartFeatureEdit={handleStartSpatialFeatureEdit}
        onConfirmFeatureEdit={handleConfirmSpatialFeatureEdit}
        onCancelFeatureEdit={handleCancelSpatialFeatureEdit}
        onCloseSelectedFeature={() => {
          spatialLayers.clearSelectedFeature();
          selectedSpatialGraphicRef.current = null;
          setSpatialEditingFeatureId(null);
          managerRef.current?.entitySelectionManager.clearSelection();
          dispatch(clearSelectedEntity());
        }}
      />
      <IndependentEntityManagerPanel
        open={isManagerPanelOpen}
        features={independentFeatures}
        selectedEntityId={
          selectedEntitySource === "independent" ? selectedEntityId : null
        }
        creationMode={creationMode}
        creationDraft={creationDraft}
        isDetailOpen={isDetailPanelOpen}
        isEditOpen={isEditPanelOpen}
        geometryEditingEntityId={geometryEditingEntityId}
        onOpenChange={(open) => {
          if (!open) {
            managerRef.current?.entitySelectionManager.clearSelection();
            dispatch(clearSelectedEntity());
          }

          dispatch(setManagerPanelOpen(open));
        }}
        onStartCreate={handleStartCreate}
        onCancelCreation={handleCancelCreation}
        onSelectEntity={handleSelectIndependentEntity}
        onOpenEdit={() => {
          dispatch(setDetailPanelOpen(false));
          dispatch(setEditPanelOpen(true));
        }}
        onStartGeometryEdit={handleStartGeometryEdit}
        onConfirmGeometryEdit={handleConfirmGeometryEdit}
        onCancelGeometryEdit={handleCancelGeometryEdit}
        onCloseDetail={() => {
          managerRef.current?.entitySelectionManager.clearSelection();
          dispatch(clearSelectedEntity());
        }}
        onCloseEdit={() => dispatch(setEditPanelOpen(false))}
        onSaveDraft={handleSaveDraft}
        onUpdateEntity={handleUpdateEntity}
        onDeleteEntity={handleDeleteEntity}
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
