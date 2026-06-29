import { FiLayers } from "react-icons/fi";

type FloatingLayerButtonProps = {
  open: boolean;
  layerCount: number;
  onClick: () => void;
};

export function FloatingLayerButton({
  open,
  layerCount,
  onClick,
}: FloatingLayerButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute right-4 top-4 z-20 inline-flex h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:border-arcgis-blue hover:bg-arcgis-blue-light/40 hover:text-arcgis-blue hover:shadow-lg active:translate-y-0"
      aria-expanded={open}
      aria-label="Mở lớp dữ liệu"
      title="Lớp dữ liệu"
    >
      <FiLayers className="text-arcgis-blue text-lg" aria-hidden="true" />
      <span>Lớp dữ liệu</span>
      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 transition-colors">
        {layerCount}
      </span>
    </button>
  );
}
