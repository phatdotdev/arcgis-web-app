import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { MapPoint3D } from "../types/mapPoint";
import type { MapEditingState, ModelTransformState } from "../types/modelEditing";

const initialState: MapEditingState = {
  pointsById: {},
  selectedModel: null,
  transformDraft: null,
  isEditing: false,
};

function toPointsById(points: MapPoint3D[]) {
  return points.reduce<Record<string, MapPoint3D>>((accumulator, point) => {
    accumulator[point.id] = point;
    return accumulator;
  }, {});
}

const mapEditingSlice = createSlice({
  name: "mapEditing",
  initialState,
  reducers: {
    initializePoints(state, action: PayloadAction<MapPoint3D[]>) {
      state.pointsById = toPointsById(action.payload);
    },
    selectModel(state, action: PayloadAction<ModelTransformState>) {
      state.selectedModel = action.payload;
      state.transformDraft = action.payload;
      state.isEditing = false;
    },
    clearSelectedModel(state) {
      state.selectedModel = null;
      state.transformDraft = null;
      state.isEditing = false;
    },
    startEditingModel(state) {
      if (!state.selectedModel) return;

      state.isEditing = true;
      state.transformDraft = state.selectedModel;
    },
    updateTransformDraft(state, action: PayloadAction<ModelTransformState>) {
      state.transformDraft = action.payload;
    },
    finishEditingModel(
      state,
      action: PayloadAction<{
        point: MapPoint3D;
        transform: ModelTransformState;
      }>,
    ) {
      state.pointsById[action.payload.point.id] = action.payload.point;
      state.selectedModel = action.payload.transform;
      state.transformDraft = action.payload.transform;
      state.isEditing = false;
    },
    cancelEditingModel(state, action: PayloadAction<ModelTransformState>) {
      state.selectedModel = action.payload;
      state.transformDraft = action.payload;
      state.isEditing = false;
    },
    deletePoint(state, action: PayloadAction<string>) {
      delete state.pointsById[action.payload];

      if (state.selectedModel?.pointId === action.payload) {
        state.selectedModel = null;
        state.transformDraft = null;
        state.isEditing = false;
      }
    },
  },
});

export const {
  clearSelectedModel,
  deletePoint,
  finishEditingModel,
  initializePoints,
  selectModel,
  startEditingModel,
  updateTransformDraft,
  cancelEditingModel,
} = mapEditingSlice.actions;

export const mapEditingReducer = mapEditingSlice.reducer;
