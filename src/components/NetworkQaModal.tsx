import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crosshair,
  Info,
  Pencil,
  ShieldCheck,
  Unlink,
  Wrench,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { GeoPhoto, NodeMeta, SurveyProject } from '../types/survey';
import {
  NetworkQaIssue,
  QaCategory,
  QaSeverity,
  auditProjectNetwork,
} from '../utils/networkTools';

interface NetworkQaModalProps {
  project: SurveyProject;
  photos: GeoPhoto[];
  nodeTypes?: NodeMeta[];
  onClose: () => void;
  onFocusPoint: (pointId: string) => void;
  onEditPipeLink: (linkId: string) => void;
}

const CATEGORY_LABELS: Record<QaCategory, string> = {
  pipe_missing_spec: 'Thiếu quy cách ống',
  duplicate_node: 'Nút trùng sát',
  abnormal_pipe_length: 'Chiều dài bất thường',
  unlinked_node: 'Cọc chưa nối ống',
  missing_photo: 'Thiếu ảnh hiện trường',
};

export const NetworkQaModal: React.FC<NetworkQaModalProps> = ({
  project,
  photos,
  nodeTypes,
  onClose,
  onFocusPoint,
  onEditPipeLink,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | QaSeverity>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | QaCategory>('all');

  const report = useMemo(
    () => auditProjectNetwork(project, photos, nodeTypes),
    [project, photos, nodeTypes]
  );

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<QaCategory, number>> = {};
    for (const iss of report.issues) {
      counts[iss.category] = (counts[iss.category] || 0) + 1;
    }
    return counts;
  }, [report.issues]);

  const filteredIssues = useMemo(
    () =>
      report.issues.filter((iss) => {
        if (severityFilter !== 'all' && iss.severity !== severityFilter) return false;
        if (categoryFilter !== 'all' && iss.category !== categoryFilter) return false;
        return true;
      }),
    [report.issues, severityFilter, categoryFilter]
  );

  const renderIssueIcon = (iss: NetworkQaIssue) => {
    if (iss.category === 'missing_photo') {
      return <Camera className="h-4 w-4 shrink-0 text-sky-600" />;
    }
    if (iss.category === 'unlinked_node') {
      return <Unlink className="h-4 w-4 shrink-0 text-amber-600" />;
    }
    if (iss.category === 'pipe_missing_spec') {
      return <Wrench className="h-4 w-4 shrink-0 text-rose-600" />;
    }
    if (iss.severity === 'error') {
      return <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />;
    }
    if (iss.severity === 'warn') {
      return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />;
    }
    return <Info className="h-4 w-4 shrink-0 text-sky-600" />;
  };

  const severityCardStyle = (sev: QaSeverity) => {
    if (sev === 'error') return 'border-rose-200 bg-rose-50/70';
    if (sev === 'warn') return 'border-amber-200 bg-amber-50/70';
    return 'border-sky-200 bg-sky-50/60';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                report.errorCount > 0
                  ? 'bg-rose-100 text-rose-600'
                  : report.warnCount > 0
                    ? 'bg-amber-100 text-amber-600'
                    : 'bg-emerald-100 text-emerald-600'
              }`}
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Kiểm tra lỗi hồ sơ (QA/QC)
              </h2>
              <p className="font-mono text-[11px] text-slate-500">
                Đã quét {report.checkedNodes} nút · {report.checkedPipes} đoạn ống · {photos.length} ảnh
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 active:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Severity Filter Bar */}
        <div className="grid shrink-0 grid-cols-4 gap-1.5 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => setSeverityFilter('all')}
            className={`rounded-xl px-2 py-1.5 text-center transition ${
              severityFilter === 'all'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-white text-slate-700 ring-1 ring-slate-200'
            }`}
          >
            <div className="font-mono text-sm font-bold">{report.issues.length}</div>
            <div className="text-[10px] font-semibold opacity-80">Tất cả</div>
          </button>
          <button
            type="button"
            onClick={() => setSeverityFilter('error')}
            className={`rounded-xl px-2 py-1.5 text-center transition ${
              severityFilter === 'error'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-white text-rose-700 ring-1 ring-rose-200'
            }`}
          >
            <div className="font-mono text-sm font-bold">{report.errorCount}</div>
            <div className="text-[10px] font-semibold">Lỗi nặng</div>
          </button>
          <button
            type="button"
            onClick={() => setSeverityFilter('warn')}
            className={`rounded-xl px-2 py-1.5 text-center transition ${
              severityFilter === 'warn'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'bg-white text-amber-700 ring-1 ring-amber-200'
            }`}
          >
            <div className="font-mono text-sm font-bold">{report.warnCount}</div>
            <div className="text-[10px] font-semibold">Cảnh báo</div>
          </button>
          <button
            type="button"
            onClick={() => setSeverityFilter('info')}
            className={`rounded-xl px-2 py-1.5 text-center transition ${
              severityFilter === 'info'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-white text-sky-700 ring-1 ring-sky-200'
            }`}
          >
            <div className="font-mono text-sm font-bold">{report.infoCount}</div>
            <div className="text-[10px] font-semibold">Gợi ý</div>
          </button>
        </div>

        {/* Category Filter Strip */}
        {report.issues.length > 0 && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-4 py-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                categoryFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Mọi mục
            </button>
            {(Object.keys(CATEGORY_LABELS) as QaCategory[])
              .filter((cat) => (categoryCounts[cat] || 0) > 0)
              .map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    categoryFilter === cat
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {CATEGORY_LABELS[cat]} ({categoryCounts[cat]})
                </button>
              ))}
          </div>
        )}

        {/* Issue List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 pb-safe">
          {report.issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-10 text-center">
              <CheckCircle2 className="mb-2.5 h-10 w-10 text-emerald-600" />
              <div className="text-sm font-bold text-emerald-900">
                Hồ sơ đạt chuẩn, không phát hiện lỗi!
              </div>
              <p className="mt-1 max-w-xs text-xs text-emerald-700">
                Tất cả các nút và đoạn ống đều hợp lệ, đầy đủ đường kính, vật liệu, lớp phủ và khoảng cách hợp lý.
              </p>
            </div>
          ) : filteredIssues.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-400">
              Không có mục nào khớp bộ lọc đang chọn.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredIssues.map((iss) => (
                <div
                  key={iss.id}
                  className={`flex items-start justify-between gap-2.5 rounded-2xl border p-3 ${severityCardStyle(
                    iss.severity
                  )}`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5">{renderIssueIcon(iss)}</div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">{iss.title}</div>
                      <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
                        {iss.detail}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {iss.linkId && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditPipeLink(iss.linkId!);
                        }}
                        className="flex h-8 items-center gap-1 rounded-xl bg-teal-600 px-2.5 text-[11px] font-bold text-white shadow-sm active:scale-95"
                      >
                        <Pencil className="h-3 w-3" />
                        Sửa ống
                      </button>
                    )}
                    {iss.pointId && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onFocusPoint(iss.pointId!);
                        }}
                        className="flex h-8 items-center gap-1 rounded-xl bg-slate-900 px-2.5 text-[11px] font-bold text-white shadow-sm active:scale-95"
                      >
                        <Crosshair className="h-3 w-3" />
                        Tới nút
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
