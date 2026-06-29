import { useAppSelector } from "../../../app/hook";
import { ModelInspector } from "./ModelInspector";
import { TransformPanel } from "./TransformPanel";

type MapEditingPanelsProps = {
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onConfirm: () => void;
  onCancel: () => void;
};

export function MapEditingPanels({
  onClose,
  onEdit,
  onDelete,
  onConfirm,
  onCancel,
}: MapEditingPanelsProps) {
  const selectedModel = useAppSelector((state) => state.mapEditing.selectedModel);
  const transformDraft = useAppSelector((state) => state.mapEditing.transformDraft);
  const isEditing = useAppSelector((state) => state.mapEditing.isEditing);

  if (!selectedModel) return null;

  if (isEditing && transformDraft) {
    return (
      <TransformPanel
        transform={transformDraft}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
  }

  return (
    <ModelInspector
      model={selectedModel}
      onClose={onClose}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
}
