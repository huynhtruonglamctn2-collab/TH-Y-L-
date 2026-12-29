import { Check, Combine, Layers, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { getProvinceById } from '../data/vnProvinces';
import { SurveyProject } from '../types/survey';
import { computeNetworkQuantitySummary, formatDistance } from '../utils/geometry';

interface MergeProjectsModalProps {
  open: boolean;
  projects: SurveyProject[];
  activeProjectId: string;
  onClose: () => void;
  onConfirmMerge: (opts: {
    selectedProjectIds: string[];
    mergedName: string;
    baseProjectId: string;
  }) => Promise<void>;
}

export const MergeProjectsModal: React.FC<MergeProjectsModalProps> = ({
  open,
  projects,
  activeProjectId,
  onClose,
  onConfirmMerge,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    projects.slice(0, Math.min(2, projects.length)).map((p) => p.id)
  );
  const [mergedName, setMergedName] = useState('');
  const [merging, setMerging] = useState(false);

  const selectedProjects = useMemo(
    () => projects.filter((p) => selectedIds.includes(p.id)),
    [projects, selectedIds]
  );

  const baseProject = useMemo(
    () =>
      selectedProjects.find((p) => p.id === activeProjectId) ||
      selectedProjects[0] ||
      projects[0],
    [selectedProjects, activeProjectId, projects]
  );

  if (!open) return null;

  const toggleProject = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const suggestedName =
    selectedProjects.length >= 2
      ? `Tổng hợp (${selectedProjects.length} dự án)`
      : 'Bản vẽ tổng hợp';

  const totalPoints = selectedProjects.reduce(
    (sum, p) =>
      sum +
      p.points.length +
      (p.branches || []).reduce((bs, b) => bs + b.points.length, 0) +
      (p.standalonePoints || []).length,
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length < 2 || !baseProject) return;
    setMerging(true);
    try {
      await onConfirmMerge({
        selectedProjectIds: selectedIds,
        mergedName: mergedName.trim() || suggestedName,
        baseProjectId: baseProject.id,
      });
      onClose();
    } finally {
      setMerging(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/65 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={() => !merging && onClose()}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300 sm:hidden" />

        <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Combine className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Gộp nhiều dự án thành 1 bản vẽ
              </h2>
              <p className="text-[10.5px] text-slate-500">
                Tạo dự án tổng hợp mới (giữ nguyên các dự án gốc)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={merging}
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Tên bản vẽ tổng hợp
            </label>
            <input
              type="text"
              value={mergedName}
              onChange={(e) => setMergedName(e.target.value)}
              placeholder={suggestedName}
              className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600">
                Chọn các dự án cần gộp (tối thiểu 2)
              </span>
              <span className="font-mono text-[10.5px] font-bold text-indigo-700">
                Đã chọn {selectedIds.length}/{projects.length}
              </span>
            </div>

            <div className="space-y-1.5">
              {projects.map((p) => {
                const checked = selectedIds.includes(p.id);
                const prov = getProvinceById(p.provinceId);
                const net = computeNetworkQuantitySummary(
                  p.points,
                  p.branches || [],
                  p.pipeLinks || [],
                  p.standalonePoints || [],
                  Boolean(p.unifiedGraph)
                );
                const ptCount =
                  p.points.length +
                  (p.branches || []).reduce((s, b) => s + b.points.length, 0) +
                  (p.standalonePoints || []).length;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProject(p.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99] ${
                      checked
                        ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                        checked
                          ? 'border-indigo-600 bg-indigo-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">{p.name}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {prov.name.replace('TP. ', '')} · {p.zone}° · {ptCount} điểm ·{' '}
                        {formatDistance(net.totalLength)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedProjects.length >= 2 && baseProject && (
            <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600 ring-1 ring-slate-200/80">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
                Gộp {selectedProjects.length} dự án ({totalPoints} điểm + toàn bộ ảnh)
              </div>
              <p className="mt-1">
                Hệ tọa độ chuẩn:{' '}
                <strong className="text-slate-900">
                  VN-2000 {getProvinceById(baseProject.provinceId).name} (Múi {baseProject.zone}°)
                </strong>
                . Mỗi tuyến nguồn sẽ được tách màu riêng thành tuyến/nhánh độc lập để xuất chung 1 file DXF, KMZ, Excel.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 pb-safe">
          <button
            type="button"
            disabled={merging}
            onClick={onClose}
            className="h-10.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={merging || selectedIds.length < 2}
            className="col-span-2 flex h-10.5 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-bold text-white shadow-xs active:scale-[0.98] disabled:opacity-50"
          >
            <Combine className="h-4 w-4" />
            {merging ? 'Đang gộp & sao chép ảnh...' : `Gộp ${selectedIds.length} dự án`}
          </button>
        </div>
      </form>
    </div>
  );
};
