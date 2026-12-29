import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  FileCode2,
  Layers,
  Palette,
  Search,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { getProvinceById, VN_PROVINCES } from '../data/vnProvinces';
import { ProjectionZone, ReferenceLayer } from '../types/survey';
import {
  buildDxfReferenceLayer,
  DXF_COLOR_PRESETS,
  ParsedDxfDocument,
} from '../utils/dxfImport';
import { vn2000ToWGS84 } from '../utils/vn2000';

interface DxfImportModalProps {
  doc: ParsedDxfDocument;
  defaultProvinceId: string;
  defaultZone: ProjectionZone;
  onClose: () => void;
  onConfirmImport: (layer: ReferenceLayer) => void;
}

export const DxfImportModal: React.FC<DxfImportModalProps> = ({
  doc,
  defaultProvinceId,
  defaultZone,
  onClose,
  onConfirmImport,
}) => {
  const [layerTitle, setLayerTitle] = useState(() =>
    doc.fileName.replace(/\.dxf$/i, '').slice(0, 48)
  );
  const [coordMode, setCoordMode] = useState<'vn2000' | 'wgs84'>(
    doc.detection === 'wgs84' ? 'wgs84' : 'vn2000'
  );
  const [provinceId, setProvinceId] = useState(defaultProvinceId);
  const [zone, setZone] = useState<ProjectionZone>(defaultZone);
  const [swapAxes, setSwapAxes] = useState(doc.suggestedSwapAxes);
  const [unitScale, setUnitScale] = useState<1 | 0.001>(doc.suggestedUnitScale);

  // Color & line style
  const [useOriginalColors, setUseOriginalColors] = useState(false);
  const [unifiedColor, setUnifiedColor] = useState('#FACC15');
  const [opacity, setOpacity] = useState(0.92);
  const [lineWeight, setLineWeight] = useState(2.2);
  const [includeTextLabels, setIncludeTextLabels] = useState(true);

  // CAD layer filter
  const [layerQuery, setLayerQuery] = useState('');
  const [selectedLayers, setSelectedLayers] = useState<Set<string>>(() => {
    const visibleByDefault = doc.layers.filter((l) => !l.defaultOff);
    const initial = visibleByDefault.length > 0 ? visibleByDefault : doc.layers;
    return new Set(initial.map((l) => l.name));
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const province = useMemo(() => getProvinceById(provinceId), [provinceId]);

  // Live converted center check so user immediately sees if coordinates land in Vietnam
  const centerPreview = useMemo(() => {
    if (!doc.rawBounds) return null;
    const cx = ((doc.rawBounds.minX + doc.rawBounds.maxX) / 2) * unitScale;
    const cy = ((doc.rawBounds.minY + doc.rawBounds.maxY) / 2) * unitScale;
    try {
      let lat: number;
      let lon: number;
      if (coordMode === 'wgs84') {
        lon = swapAxes ? cy : cx;
        lat = swapAxes ? cx : cy;
      } else {
        const easting = swapAxes ? cy : cx;
        const northing = swapAxes ? cx : cy;
        const res = vn2000ToWGS84(northing, easting, province.centralMeridian, zone);
        lat = res.lat;
        lon = res.lon;
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const inVietnam = lat >= 7.5 && lat <= 24.5 && lon >= 101.5 && lon <= 112.5;
      return { lat, lon, inVietnam };
    } catch {
      return null;
    }
  }, [coordMode, doc.rawBounds, province.centralMeridian, swapAxes, unitScale, zone]);

  const filteredLayers = useMemo(() => {
    const q = layerQuery.trim().toLowerCase();
    if (!q) return doc.layers;
    return doc.layers.filter((l) => l.name.toLowerCase().includes(q));
  }, [doc.layers, layerQuery]);

  const selectedEntityCount = useMemo(() => {
    let total = 0;
    for (const l of doc.layers) {
      if (selectedLayers.has(l.name)) total += l.count;
    }
    return total;
  }, [doc.layers, selectedLayers]);

  const toggleLayer = (name: string) => {
    setSelectedLayers((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const handleConfirm = () => {
    setErrorMsg(null);
    if (selectedLayers.size === 0) {
      setErrorMsg('Hãy chọn ít nhất 1 Layer CAD để hiển thị.');
      return;
    }
    try {
      const refLayer = buildDxfReferenceLayer(doc, {
        provinceId,
        zone,
        swapAxes,
        unitScale,
        coordMode,
        selectedLayerNames: selectedLayers,
        useOriginalColors,
        unifiedColor,
        opacity,
        lineWeight,
        includeTextLabels,
        customName: layerTitle.trim() || doc.fileName,
      });
      onConfirmImport(refLayer);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chuyển đổi tệp DXF.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-slate-200 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30">
              <FileCode2 className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold">Nạp bản vẽ DXF lên bản đồ</h3>
              <p className="truncate font-mono text-[10px] text-slate-300">
                {doc.fileName} · {doc.entities.length.toLocaleString('vi-VN')} nét · {doc.layers.length} layer
                {doc.blockCount > 0 ? ` · ${doc.blockCount} block` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-200 active:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {/* Live VN-2000 Position Detection Banner */}
          <div
            className={`rounded-xl border px-3 py-2 text-[11px] ${
              centerPreview?.inVietnam
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-center gap-1.5 font-bold">
              {centerPreview?.inVietnam ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              )}
              {centerPreview?.inVietnam
                ? 'Đã định vị khớp bản đồ Việt Nam'
                : 'Tâm bản vẽ chưa rơi vào Việt Nam — thử Đảo trục X/Y hoặc đổi đơn vị'}
            </div>
            {centerPreview && (
              <div className="mt-0.5 font-mono text-[10px] opacity-85">
                Tâm sau chuyển đổi: {centerPreview.lat.toFixed(5)}°N, {centerPreview.lon.toFixed(5)}°E
                {doc.detection === 'local' && ' · File CAD gốc có thể dùng tọa độ cục bộ (0,0)'}
              </div>
            )}
          </div>

          {doc.unresolvedBlocks.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 px-3 py-2 text-[10.5px] text-amber-950">
              <div className="font-bold">
                Phát hiện {doc.unresolvedBlocks.length} block tham chiếu ngoài (XREF) chưa gắn cứng vào file
              </div>
              <div className="mt-0.5 text-amber-900/90">
                Tên block: <span className="font-mono">{doc.unresolvedBlocks.slice(0, 4).join(', ')}</span>
                {doc.unresolvedBlocks.length > 4 ? ` (+${doc.unresolvedBlocks.length - 4})` : ''}. Nếu thiếu phần bản vẽ, hãy dùng lệnh <span className="font-mono font-bold">XREF → Bind</span> trong AutoCAD trước khi xuất DXF.
              </div>
            </div>
          )}

          {/* Layer Name */}
          <div>
            <label className="mb-1 block text-[11px] font-bold text-slate-700">
              Tên lớp hiển thị
            </label>
            <input
              type="text"
              value={layerTitle}
              onChange={(e) => setLayerTitle(e.target.value)}
              placeholder="VD: Ranh quy hoạch tuyến ống"
              className="h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Coordinate System Config */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-800">Hệ tọa độ file DXF</span>
              <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-[10.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setCoordMode('vn2000')}
                  className={`rounded-md px-2 py-0.5 ${
                    coordMode === 'vn2000' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  VN-2000
                </button>
                <button
                  type="button"
                  onClick={() => setCoordMode('wgs84')}
                  className={`rounded-md px-2 py-0.5 ${
                    coordMode === 'wgs84' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  WGS-84
                </button>
              </div>
            </div>

            {coordMode === 'vn2000' && (
              <div className="grid grid-cols-3 gap-1.5">
                <div className="col-span-2">
                  <select
                    value={provinceId}
                    onChange={(e) => setProvinceId(e.target.value)}
                    className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-900"
                  >
                    {VN_PROVINCES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.centralMeridian}°)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="inline-flex h-8 rounded-lg border border-slate-300 bg-white p-0.5 text-[10.5px] font-bold">
                  <button
                    type="button"
                    onClick={() => setZone(3)}
                    className={`flex-1 rounded-md ${
                      zone === 3 ? 'bg-sky-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Múi 3°
                  </button>
                  <button
                    type="button"
                    onClick={() => setZone(6)}
                    className={`flex-1 rounded-md ${
                      zone === 6 ? 'bg-sky-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Múi 6°
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSwapAxes((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold ring-1 transition ${
                  swapAxes
                    ? 'bg-sky-600 text-white ring-sky-600'
                    : 'bg-white text-slate-700 ring-slate-300'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Đảo trục X ↔ Y: {swapAxes ? 'Bật' : 'Tắt'}
              </button>

              {coordMode === 'vn2000' && (
                <div className="inline-flex h-8 items-center rounded-lg bg-white p-0.5 text-[10.5px] font-semibold ring-1 ring-slate-300">
                  <button
                    type="button"
                    onClick={() => setUnitScale(1)}
                    className={`h-full rounded-md px-2 ${
                      unitScale === 1 ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    Đơn vị: m
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnitScale(0.001)}
                    className={`h-full rounded-md px-2 ${
                      unitScale === 0.001 ? 'bg-slate-900 text-white' : 'text-slate-600'
                    }`}
                  >
                    mm (÷1000)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* DXF Color & Display Customization */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-950">
                <Palette className="h-3.5 w-3.5 text-indigo-600" />
                Màu hiển thị bản vẽ DXF
              </span>
              <div className="inline-flex rounded-lg bg-white p-0.5 text-[10px] font-bold ring-1 ring-indigo-200">
                <button
                  type="button"
                  onClick={() => setUseOriginalColors(false)}
                  className={`rounded-md px-2 py-0.5 ${
                    !useOriginalColors ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Đổi 1 màu
                </button>
                <button
                  type="button"
                  onClick={() => setUseOriginalColors(true)}
                  className={`rounded-md px-2 py-0.5 ${
                    useOriginalColors ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Màu CAD gốc
                </button>
              </div>
            </div>

            {!useOriginalColors ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {DXF_COLOR_PRESETS.map((preset) => {
                    const active = unifiedColor.toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.label}
                        onClick={() => setUnifiedColor(preset.hex)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition active:scale-95 ${
                          active
                            ? 'scale-105 border-slate-900 ring-2 ring-indigo-500'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {active && (
                          <Check
                            className={`h-3.5 w-3.5 ${
                              preset.hex === '#FFFFFF' || preset.hex === '#FACC15'
                                ? 'text-slate-950'
                                : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                  <label
                    title="Chọn màu tùy ý"
                    className="flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[10px] font-semibold text-slate-700"
                  >
                    <input
                      type="color"
                      value={unifiedColor}
                      onChange={(e) => setUnifiedColor(e.target.value)}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    Tự chọn
                  </label>
                </div>
              </div>
            ) : (
              <p className="text-[10.5px] text-indigo-900/80">
                Giữ nguyên màu AutoCAD ACI của từng layer/đối tượng. Bạn vẫn có thể đổi màu nhanh bất cứ lúc nào sau khi nạp.
              </p>
            )}

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <div>
                <div className="flex justify-between text-[10px] font-semibold text-slate-600">
                  <span>Độ rõ nét</span>
                  <span className="font-mono">{Math.round(opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={opacity}
                  onChange={(e) => setOpacity(parseFloat(e.target.value))}
                  className="mt-1 h-1.5 w-full accent-indigo-600"
                />
              </div>
              <div>
                <div className="mb-1 text-[10px] font-semibold text-slate-600">Độ dày nét</div>
                <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
                  {[
                    { val: 1.4, lbl: 'Mảnh' },
                    { val: 2.2, lbl: 'Vừa' },
                    { val: 3.2, lbl: 'Đậm' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setLineWeight(opt.val)}
                      className={`h-6 rounded-md ring-1 ${
                        Math.abs(lineWeight - opt.val) < 0.2
                          ? 'bg-indigo-600 text-white ring-indigo-600'
                          : 'bg-white text-slate-700 ring-slate-200'
                      }`}
                    >
                      {opt.lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-[11px] font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeTextLabels}
                onChange={(e) => setIncludeTextLabels(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              Hiển thị chữ ghi chú (TEXT / MTEXT) trong bản vẽ
            </label>
          </div>

          {/* CAD Layers Selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                <Layers className="h-3.5 w-3.5 text-sky-600" />
                Chọn Layer CAD ({selectedLayers.size}/{doc.layers.length})
              </span>
              <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                {doc.layers.some((l) => l.count >= 15000) && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedLayers(
                          new Set(
                            doc.layers
                              .filter((l) => !l.defaultOff && l.count < 15000)
                              .map((l) => l.name)
                          )
                        )
                      }
                      className="text-amber-700 hover:underline"
                    >
                      Bỏ lớp nặng
                    </button>
                    <span className="text-slate-300">|</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedLayers(new Set(doc.layers.map((l) => l.name)))}
                  className="text-sky-700 hover:underline"
                >
                  Chọn hết
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedLayers(new Set())}
                  className="text-slate-500 hover:underline"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>

            {doc.layers.length > 6 && (
              <div className="relative mt-1.5">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={layerQuery}
                  onChange={(e) => setLayerQuery(e.target.value)}
                  placeholder="Lọc tên layer..."
                  className="h-8 w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-[11px] text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-0.5">
              {filteredLayers.map((layer) => {
                const checked = selectedLayers.has(layer.name);
                return (
                  <label
                    key={layer.name}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] transition ${
                      checked ? 'bg-sky-50/80 text-slate-900' : 'bg-slate-50/50 text-slate-500'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleLayer(layer.name)}
                        className="h-3.5 w-3.5 shrink-0 rounded accent-sky-600"
                      />
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-slate-900/20"
                        style={{ backgroundColor: useOriginalColors ? layer.color : unifiedColor }}
                      />
                      <span className="truncate font-mono font-semibold">{layer.name}</span>
                      {layer.count >= 15000 && (
                        <span className="shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold text-amber-800">
                          lớp nặng
                        </span>
                      )}
                      {layer.defaultOff && (
                        <span className="shrink-0 rounded bg-slate-200/80 px-1 py-0.5 text-[9px] font-medium text-slate-600">
                          tắt trong CAD
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {layer.count.toLocaleString('vi-VN')}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <div className="text-[10.5px] font-medium text-slate-600">
            Hiển thị <span className="font-mono font-bold text-slate-900">{selectedEntityCount.toLocaleString('vi-VN')}</span> đối tượng
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 active:bg-slate-100"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedEntityCount === 0}
              className="flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              Chồng lên bản đồ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
