import Graphic from "@arcgis/core/Graphic";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import SceneView from "@arcgis/core/views/SceneView";

type HighlightHandle = {
  remove: () => void;
};

export class SelectionManager {
  private readonly view: SceneView;
  private readonly modelLayer: FeatureLayer;
  private highlightHandle: HighlightHandle | null = null;
  private selectedFeature: Graphic | null = null;

  constructor(view: SceneView, modelLayer: FeatureLayer) {
    this.view = view;
    this.modelLayer = modelLayer;
  }

  async select(feature: Graphic, shouldZoom = true) {
    this.selectedFeature = feature;
    await this.highlight(feature);

    if (shouldZoom) {
      await this.zoomTo(feature);
    }
  }

  getSelectedFeature() {
    return this.selectedFeature;
  }

  async refresh(feature: Graphic | null) {
    if (!feature) return;

    this.selectedFeature = feature;
    await this.highlight(feature);
  }

  clear() {
    this.highlightHandle?.remove();
    this.highlightHandle = null;
    this.selectedFeature = null;
  }

  dispose() {
    this.clear();
  }

  private async highlight(feature: Graphic) {
    this.highlightHandle?.remove();

    const layerView = await this.view.whenLayerView(this.modelLayer);
    this.highlightHandle = layerView.highlight(feature);
  }

  private async zoomTo(feature: Graphic) {
    const targetScale = Math.min(this.view.scale, 800);

    try {
      await this.view.goTo(
        {
          target: feature,
          scale: targetScale,
        },
        {
          animate: true,
          duration: 800,
        },
      );
    } catch {
      return;
    }
  }
}
