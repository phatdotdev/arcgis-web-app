import Graphic from "@arcgis/core/Graphic";
import Point from "@arcgis/core/geometry/Point";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import SceneView from "@arcgis/core/views/SceneView";

type MapInteractionManagerOptions = {
  view: SceneView;
  pinLayer: FeatureLayer | null;
  modelLayer: FeatureLayer;
  isEditing: () => boolean;
  onModelClick: (feature: Graphic, location: Point | null) => void;
  onPinClick: (feature: Graphic, location: Point | null) => void;
  onMapClear: () => void;
};

export class MapInteractionManager {
  private readonly view: SceneView;
  private readonly pinLayer: FeatureLayer | null;
  private readonly modelLayer: FeatureLayer;
  private readonly isEditing: () => boolean;
  private readonly onModelClick: (
    feature: Graphic,
    location: Point | null,
  ) => void;
  private readonly onPinClick: (
    feature: Graphic,
    location: Point | null,
  ) => void;
  private readonly onMapClear: () => void;
  private clickHandle: { remove: () => void } | null = null;

  constructor(options: MapInteractionManagerOptions) {
    this.view = options.view;
    this.pinLayer = options.pinLayer;
    this.modelLayer = options.modelLayer;
    this.isEditing = options.isEditing;
    this.onModelClick = options.onModelClick;
    this.onPinClick = options.onPinClick;
    this.onMapClear = options.onMapClear;
  }

  initialize() {
    this.clickHandle = this.view.on("click", async (event) => {
      if (this.isEditing()) return;

      const response = await this.view.hitTest(event);
      const modelResult = response.results.find((item) => {
        return item.type === "graphic" && item.graphic.layer === this.modelLayer;
      });

      if (modelResult?.type === "graphic") {
        this.onModelClick(modelResult.graphic, event.mapPoint);
        return;
      }

      const pinResult = response.results.find((item) => {
        return item.type === "graphic" && item.graphic.layer === this.pinLayer;
      });

      if (pinResult?.type === "graphic") {
        this.onPinClick(pinResult.graphic, event.mapPoint);
        return;
      }

      this.onMapClear();
    });
  }

  dispose() {
    this.clickHandle?.remove();
    this.clickHandle = null;
  }
}
