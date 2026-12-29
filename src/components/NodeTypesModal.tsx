import {
  Check,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { NODE_META_LIST, NodeMeta, NodeShape } from '../types/survey';
import {
  NODE_COLOR_PRESETS,
  NODE_SHAPE_META_LIST,
  createCustomNodeType,
  deriveShortLabel,
  downloadNodeTypesJson,
  getDefaultNodeTypes,
  getNodeShapeLabel,
  hexToDxfColor,
  mergeImportedNodeTypes,
  normalizeHexColor,
  parseImportedNodeTypesJson,
  sanitizeNodeCode,
} from '../utils/nodeTypes';
import { NodeShapeBadge } from './NodeShapeIcon';

interface NodeTypesModalProps {
  open: boolean;
  nodeTypes: NodeMeta[];
  onChangeNodeTypes: (next: NodeMeta[]) => void;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'info' | 'warn') => void;
}

interface EditorState {
  mode: 'create' | 'edit';
  editingTypeId: string | null;
  label: string;
  code: string;
  color: string;
  shape: NodeShape;
}

export const NodeTypesModal: React.FC<NodeTypesModalProps> = ({
  open,
  nodeTypes,
  onChangeNodeTypes,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [editorError, setEditorError] = useState('');
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    items: NodeMeta[];
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const openCreateForm = () => {
    setPendingImport(null);
    setConfirmReset(false);
    setEditorError('');
    setEditor({
      mode: 'create',
      editingTypeId: null,
      label: '',
      code: '',
      color: NODE_COLOR_PRESETS[nodeTypes.length % NODE_COLOR_PRESETS.length],
      shape: 'circle',
    });
  };

  const openEditForm = (item: NodeMeta) => {
    setPendingImport(null);
    setConfirmReset(false);
    setEditorError('');
    setEditor({
      mode: 'edit',
      editingTypeId: item.type,
      label: item.label,
      code: item.code,
      color: item.color,
      shape: item.shape,
    });
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const trimmedLabel = editor.label.trim();
    const cleanedCode = sanitizeNodeCode(editor.code, '');
    if (!trimmedLabel) {
      setEditorError('Vui lòng nhập tên loại cọc.');
      return;
    }
    if (!cleanedCode) {
      setEditorError('Vui lòng nhập tiền tố (viết tắt), VD: C, VC, TD.');
      return;
    }

    const safeColor = normalizeHexColor(editor.color, '#0284C7');

    if (editor.mode === 'create') {
      const created = createCustomNodeType({
        label: trimmedLabel,
        code: cleanedCode,
        color: safeColor,
        shape: editor.shape,
      });
      onChangeNodeTypes([...nodeTypes, created]);
      onNotify(`Đã thêm loại cọc "${created.label}" (${created.code})`);
      setEditor(null);
      return;
    }

    const next = nodeTypes.map((n) =>
      n.type === editor.editingTypeId
        ? {
            ...n,
            label: trimmedLabel.slice(0, 64),
            shortLabel: deriveShortLabel(trimmedLabel),
            code: cleanedCode,
            color: safeColor,
            shape: editor.shape,
            dxfColor: hexToDxfColor(safeColor),
          }
        : n
    );
    onChangeNodeTypes(next);
    onNotify(`Đã cập nhật loại cọc "${trimmedLabel}" (${cleanedCode})`);
    setEditor(null);
  };

  const handleDeleteType = (item: NodeMeta) => {
    if (item.type === 'normal') return;
    const next = nodeTypes.filter((n) => n.type !== item.type);
    onChangeNodeTypes(next);
    onNotify(`Đã xóa loại cọc "${item.label}"`);
  };

  const handleExport = () => {
    const fileName = downloadNodeTypesJson(nodeTypes);
    onNotify(`Đã xuất ${nodeTypes.length} định dạng cọc (${fileName})`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportedNodeTypesJson(text);
      if (!parsed.ok) {
        onNotify(parsed.error || 'Tệp định dạng cọc không hợp lệ.', 'warn');
        return;
      }
      setEditor(null);
      setConfirmReset(false);
      setPendingImport({
        fileName: file.name,
        items: parsed.nodeTypes,
      });
    } catch {
      onNotify('Không đọc được tệp đã chọn.', 'warn');
    }
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    const next = mergeImportedNodeTypes(nodeTypes, pendingImport.items, mode);
    onChangeNodeTypes(next);
    onNotify(
      mode === 'replace'
        ? `Đã thay thế bằng ${next.length} định dạng cọc từ tệp`
        : `Đã gộp ${pendingImport.items.length} định dạng cọc (tổng ${next.length} loại)`
    );
    setPendingImport(null);
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultNodeTypes();
    onChangeNodeTypes(defaults);
    setConfirmReset(false);
    setEditor(null);
    onNotify(`Đã khôi phục ${NODE_META_LIST.length} loại cọc mặc định`);
  };

  const previewCode = sanitizeNodeCode(editor?.code || '', 'C');

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/65 backdrop-blur-[1px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-slate-300 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              {editor
                ? editor.mode === 'create'
                  ? 'Thêm loại cọc mới'
                  : 'Sửa định dạng cọc'
                : 'Đặt loại cọc & ký hiệu'}
            </h2>
            <p className="text-[10.5px] text-slate-500">
              {editor
                ? 'Tên, tiền tố viết tắt, màu sắc và hình thù hiển thị trên bản đồ'
                : `${nodeTypes.length} định dạng · Hỗ trợ xuất/nhập dùng cho dự án khác`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json,text/plain"
          className="sr-only"
          onChange={handleImportFile}
        />

        {/* Body */}
        {editor ? (
          <form onSubmit={handleSaveEditor} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3.5">
              {/* Live Marker Preview */}
              <div className="flex items-center gap-3 rounded-2xl bg-slate-900 px-3.5 py-3 text-white">
                <NodeShapeBadge
                  shape={editor.shape}
                  color={normalizeHexColor(editor.color, '#0284C7')}
                  label={previewCode}
                  size={44}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-white">
                    {editor.label.trim() || 'Tên loại cọc...'}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-300">
                    <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-semibold text-sky-200">
                      {previewCode}1, {previewCode}2...
                    </span>
                    <span>· {getNodeShapeLabel(editor.shape)}</span>
                  </div>
                </div>
              </div>

              {/* Name & Prefix */}
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 block">
                  <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Tên loại cọc
                  </span>
                  <input
                    type="text"
                    value={editor.label}
                    onChange={(e) => {
                      setEditor({ ...editor, label: e.target.value });
                      if (editorError) setEditorError('');
                    }}
                    placeholder="VD: Hố van góc, Trụ điện..."
                    className="h-10 w-full rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Tiền tố
                  </span>
                  <input
                    type="text"
                    value={editor.code}
                    onChange={(e) => {
                      setEditor({
                        ...editor,
                        code: e.target.value.replace(/\s+/g, '').slice(0, 10),
                      });
                      if (editorError) setEditorError('');
                    }}
                    placeholder="VD: HVG"
                    className="h-10 w-full rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-bold text-slate-900 focus:border-sky-600 focus:outline-none"
                  />
                </label>
              </div>

              {editorError && (
                <p className="text-[11px] font-semibold text-rose-600">{editorError}</p>
              )}

              {/* Color Picker */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">Chọn màu</span>
                  <span className="font-mono text-[10.5px] font-semibold uppercase text-slate-500">
                    {normalizeHexColor(editor.color, '#0284C7')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {NODE_COLOR_PRESETS.map((hex) => {
                    const active = editor.color.toUpperCase() === hex.toUpperCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setEditor({ ...editor, color: hex })}
                        aria-label={`Chọn màu ${hex}`}
                        className={`flex h-7.5 w-7.5 items-center justify-center rounded-full ring-2 transition active:scale-95 ${
                          active
                            ? 'ring-slate-900 ring-offset-2'
                            : 'ring-slate-200 hover:ring-slate-400'
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {active && <Check className="h-3.5 w-3.5 text-white" />}
                      </button>
                    );
                  })}
                  <label className="relative flex h-7.5 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 active:bg-slate-100">
                    <span
                      className="h-3.5 w-3.5 rounded-full ring-1 ring-slate-300"
                      style={{ backgroundColor: normalizeHexColor(editor.color, '#0284C7') }}
                    />
                    Tùy chọn
                    <input
                      type="color"
                      value={normalizeHexColor(editor.color, '#0284C7')}
                      onChange={(e) =>
                        setEditor({ ...editor, color: e.target.value.toUpperCase() })
                      }
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              {/* Shape Selector */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600">
                    Kí hiệu hình thù
                  </span>
                  <span className="text-[10.5px] font-semibold text-sky-700">
                    {getNodeShapeLabel(editor.shape)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {NODE_SHAPE_META_LIST.map((s) => {
                    const active = editor.shape === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setEditor({ ...editor, shape: s.id })}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 transition active:scale-95 ${
                          active
                            ? 'border-sky-600 bg-sky-50 text-sky-950 ring-1 ring-sky-500/40'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <NodeShapeBadge
                          shape={s.id}
                          color={normalizeHexColor(editor.color, '#0284C7')}
                          size={28}
                        />
                        <span className="w-full truncate text-center text-[10px] font-semibold">
                          {s.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 pb-safe">
              <button
                type="button"
                onClick={() => setEditor(null)}
                className="flex h-10.5 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 active:bg-slate-100"
              >
                Quay lại
              </button>
              <button
                type="submit"
                className="col-span-2 flex h-10.5 items-center justify-center gap-1.5 rounded-xl bg-sky-600 text-xs font-bold text-white shadow-xs active:scale-[0.98]"
              >
                <Check className="h-4 w-4" />
                {editor.mode === 'create' ? 'Lưu loại cọc mới' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Quick Toolbar: Add / Export / Import */}
            <div className="grid grid-cols-3 gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <button
                type="button"
                onClick={openCreateForm}
                className="flex h-9 items-center justify-center gap-1 rounded-xl bg-sky-600 px-2 text-xs font-bold text-white shadow-xs active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm mới
              </button>
              <button
                type="button"
                onClick={handleExport}
                className="flex h-9 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 active:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                Xuất (.json)
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-9 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 active:bg-slate-100"
              >
                <Upload className="h-3.5 w-3.5 text-sky-600" />
                Nhập (.json)
              </button>
            </div>

            {/* List Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 pb-safe">
              {/* Pending Import Preview Banner */}
              {pendingImport && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/85 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-sky-950">
                        Nhập định dạng từ {pendingImport.fileName}
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-sky-800">
                        Tìm thấy <strong>{pendingImport.items.length}</strong> loại cọc. Chọn cách áp dụng cho dự án này:
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      aria-label="Hủy nhập"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-sky-700 hover:bg-sky-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {pendingImport.items.slice(0, 8).map((item) => (
                      <span
                        key={item.type}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-sky-200/80"
                      >
                        <NodeShapeBadge
                          shape={item.shape}
                          color={item.color}
                          label={item.code}
                          size={16}
                        />
                        {item.label}
                      </span>
                    ))}
                    {pendingImport.items.length > 8 && (
                      <span className="rounded-lg bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-sky-200/80">
                        +{pendingImport.items.length - 8} loại
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyImport('merge')}
                      className="h-9 rounded-xl bg-sky-600 text-xs font-bold text-white active:scale-[0.98]"
                    >
                      Gộp & cập nhật
                    </button>
                    <button
                      type="button"
                      onClick={() => applyImport('replace')}
                      className="h-9 rounded-xl bg-slate-900 text-xs font-bold text-white active:scale-[0.98]"
                    >
                      Thay thế tất cả
                    </button>
                  </div>
                </div>
              )}

              {/* Existing Stake Types List */}
              {nodeTypes.map((item) => {
                const isBase = item.type === 'normal';
                return (
                  <div
                    key={item.type}
                    className="flex items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white px-3 py-2 shadow-2xs"
                  >
                    <NodeShapeBadge
                      shape={item.shape}
                      color={item.color}
                      label={item.code}
                      size={34}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-slate-900">
                          {item.label}
                        </span>
                        {isBase && (
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500">
                            Cơ bản
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                          {item.code}
                        </span>
                        <span>· {getNodeShapeLabel(item.shape)}</span>
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-slate-300"
                          style={{ backgroundColor: item.color }}
                        />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        aria-label={`Sửa ${item.label}`}
                        title="Sửa loại cọc"
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-sky-50 hover:text-sky-700 active:scale-95"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!isBase && (
                        <button
                          type="button"
                          onClick={() => handleDeleteType(item)}
                          aria-label={`Xóa ${item.label}`}
                          title="Xóa loại cọc"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 active:scale-95"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Reset Defaults */}
              <div className="pt-2">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Khôi phục {NODE_META_LIST.length} loại cọc mặc định
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
                    <span className="text-[11px] font-semibold text-amber-950">
                      Đưa danh sách về {NODE_META_LIST.length} loại gốc?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="h-7.5 rounded-lg bg-white px-2.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="h-7.5 rounded-lg bg-amber-500 px-2.5 text-[11px] font-bold text-slate-950"
                      >
                        Khôi phục
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
