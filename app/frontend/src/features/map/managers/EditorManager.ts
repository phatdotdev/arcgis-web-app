import Graphic from "@arcgis/core/Graphic";
import FeatureLayer from "@arcgis/core/layers/FeatureLayer";
import SceneView from "@arcgis/core/views/SceneView";
import Editor from "@arcgis/core/widgets/Editor";

import type { MapPoint3D } from "../types/mapPoint";
import type { ModelTransformState } from "../types/modelEditing";
import { closeViewPopup } from "../utils/closeViewPopup";
import {
  buildModelTransformState,
  buildPointFromTransformState,
  queryModelFeatureByPointId,
  syncModelLayerEdits,
} from "../../../utils/map-render/renderPoint";
import { SelectionManager } from "./SelectionManager";

type EditorManagerOptions = {
  view: SceneView;
  modelLayer: FeatureLayer;
  getPointById: (pointId: string) => MapPoint3D | undefined;
  onEditingChange: (isEditing: boolean) => void;
  onTransformChange: (transform: ModelTransformState) => void;
  onConfirm: (payload: {
    point: MapPoint3D;
    transform: ModelTransformState;
  }) => Promise<void> | void;
  selectionManager: SelectionManager;
};

export class EditorManager {
  private readonly view: SceneView;
  private readonly modelLayer: FeatureLayer;
  private readonly getPointById: (pointId: string) => MapPoint3D | undefined;
  private readonly onEditingChange: (isEditing: boolean) => void;
  private readonly onTransformChange: (transform: ModelTransformState) => void;
  private readonly onConfirm: (payload: {
    point: MapPoint3D;
    transform: ModelTransformState;
  }) => Promise<void> | void;
  private readonly selectionManager: SelectionManager;
  private editor: Editor | null = null;
  private editorContainer: HTMLDivElement | null = null;
  private activePointId: string | null = null;
  private snapshot: ModelTransformState | null = null;
  private sketchUpdateHandle: { remove: () => void } | null = null;

  constructor(options: EditorManagerOptions) {
    this.view = options.view;
    this.modelLayer = options.modelLayer;
    this.getPointById = options.getPointById;
    this.onEditingChange = options.onEditingChange;
    this.onTransformChange = options.onTransformChange;
    this.onConfirm = options.onConfirm;
    this.selectionManager = options.selectionManager;
  }

  isEditing() {
    return this.activePointId !== null;
  }

  async startEdit(feature: Graphic) {
    const pointId = String(feature.attributes?.pointId ?? "");
    const point = this.getPointById(pointId);

    if (!pointId || !point) return;

    this.ensureEditor();

    if (!this.editor) return;

    if (this.activePointId && this.activePointId !== pointId) {
      await this.cancel();
    }

    this.snapshot = buildModelTransformState(feature, point);
    this.activePointId = pointId;
    this.onTransformChange(this.snapshot);
    this.onEditingChange(true);
    closeViewPopup(this.view);

    await this.editor.startUpdateWorkflowAtFeatureEdit(feature);
  }

  async confirm() {
    if (!this.editor?.activeWorkflow || !this.activePointId) return;

    await this.editor.activeWorkflow.commit();
    await syncModelLayerEdits(this.modelLayer);

    const updatedFeature = await queryModelFeatureByPointId(
      this.modelLayer,
      this.activePointId,
    );
    const point = this.getPointById(this.activePointId);

    if (!updatedFeature || !point) {
      this.resetEditingSession();
      return;
    }

    const transform = buildModelTransformState(updatedFeature, point);
    const nextPoint = buildPointFromTransformState(transform, point);

    await this.selectionManager.refresh(updatedFeature);
    this.onTransformChange(transform);
    await this.onConfirm({
      point: nextPoint,
      transform,
    });

    this.resetEditingSession();
  }

  async cancel() {
    if (!this.editor || !this.activePointId) return;

    await this.editor.cancelWorkflow();

    if (this.snapshot) {
      this.onTransformChange(this.snapshot);
    }

    this.resetEditingSession();
  }

  dispose() {
    this.sketchUpdateHandle?.remove();
    this.sketchUpdateHandle = null;
    this.editor?.destroy();
    this.editor = null;
    this.editorContainer?.remove();
    this.editorContainer = null;
    this.snapshot = null;
    this.activePointId = null;
  }

  private ensureEditor() {
    if (this.editor) return;

    this.editorContainer = document.createElement("div");
    this.editorContainer.style.position = "absolute";
    this.editorContainer.style.width = "1px";
    this.editorContainer.style.height = "1px";
    this.editorContainer.style.opacity = "0";
    this.editorContainer.style.pointerEvents = "none";
    this.editorContainer.style.overflow = "hidden";

    const viewContainer = this.view.container;

    if (!viewContainer) {
      return;
    }

    viewContainer.appendChild(this.editorContainer);

    this.editor = new Editor({
      container: this.editorContainer,
      view: this.view,
      layerInfos: [
        {
          layer: this.modelLayer,
          enabled: true,
          addEnabled: false,
          updateEnabled: true,
          deleteEnabled: false,
          attributeUpdatesEnabled: false,
          geometryUpdatesEnabled: true,
        },
      ],
    });

    this.sketchUpdateHandle = this.editor.on("sketch-update", (event) => {
      const graphic = event.detail.graphics[0];
      const pointId = String(graphic?.attributes?.pointId ?? "");
      const point = this.getPointById(pointId);

      if (!graphic || !point) return;

      this.onTransformChange(buildModelTransformState(graphic, point));
    });
  }

  private resetEditingSession() {
    this.activePointId = null;
    this.snapshot = null;
    this.onEditingChange(false);
  }
}
