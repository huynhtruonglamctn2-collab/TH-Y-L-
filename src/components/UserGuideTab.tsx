import {
  BookOpen,
  FileDown,
  FolderOpen,
  Keyboard,
  Layers,
  MapPin,
  Printer,
  Route,
  Smartphone,
} from 'lucide-react';
import React from 'react';

interface ShortcutRow {
  keys: string[];
  context?: string;
  action: string;
  detail: string;
}

const KEYBOARD_SHORTCUTS: ShortcutRow[] = [
  {
    keys: ['Space'],
    context: 'Ngoài vẽ ống',
    action: 'Chấm nút & Lưu nhanh',
    detail: 'Nhấn Space trên bản đồ để mở hộp thoại Chấm nút mới; nhấn Space thêm lần nữa trong hộp thoại để Lưu ngay (trừ khi đang gõ chữ trong ô nhập).',
  },
  {
    keys: ['L'],
    action: 'Vẽ ống',
    detail: 'Bật / tắt chế độ nối ống giữa 2 nút bất kỳ trên bản đồ.',
  },
  {
    keys: ['Space'],
    context: 'Khi đang vẽ ống',
    action: 'Vẽ điểm uốn',
    detail: 'Chấm nhanh đỉnh uốn cong dọc thân ống tại vị trí tâm ngắm (sau khi chọn nút đầu).',
  },
  {
    keys: ['V'],
    action: 'Chuyển chế độ Vẽ ↔ Xem',
    detail: 'Chuyển nhanh giữa chế độ Vẽ (chấm nút/vẽ ống) và chế độ Xem (kéo xem bản đồ, chạm nút xem nhanh ảnh & thông tin).',
  },
  {
    keys: ['F'],
    action: 'Mở hộp thoại Tìm kiếm',
    detail: 'Tìm nút/van trong dự án hoặc dán tọa độ VN-2000, N/E, WGS-84, link Google Maps.',
  },
  {
    keys: ['M', 'A'],
    action: 'Sao chép thuộc tính (MA)',
    detail: 'Chạm 1 đoạn ống mẫu rồi chạm các đoạn ống khác để chép nhanh đường kính, vật liệu, lớp phủ.',
  },
  {
    keys: ['M', 'E'],
    action: 'Mở thước đo (ME)',
    detail: 'Đo khoảng cách tuyến gấp khúc và diện tích đa giác trên bản đồ (nhấn Space để đặt mốc đo, Ctrl+Z / U / Backspace để lùi mốc).',
  },
  {
    keys: ['P'],
    action: 'Vào In & Xuất PDF',
    detail: 'Chụp khung màn hình đang làm việc (bản đồ + DXF + nút/ống) để in hoặc xuất PDF A4/A3.',
  },
  {
    keys: ['O', 'P'],
    action: 'Vào Cài đặt (OP)',
    detail: 'Mở nhanh hộp thoại Cài đặt (phiên bản, bản đồ, VN-2000, hướng dẫn).',
  },
  {
    keys: ['Ctrl', 'Z'],
    context: 'Hoặc phím U',
    action: 'Hoàn tác / Lùi 1 bước (Undo)',
    detail: 'Lùi lại 1 bước chỉnh sửa nút/ống; khi đang vẽ ống sẽ lùi lại 1 điểm uốn (hỗ trợ cả Backspace); khi đang đo thước sẽ lùi 1 mốc đo.',
  },
  {
    keys: ['Ctrl', 'Y'],
    context: 'Hoặc Ctrl+Shift+Z',
    action: 'Làm lại 1 bước (Redo)',
    detail: 'Khôi phục bước vừa hoàn tác hoặc điểm uốn vừa lùi khi đang vẽ ống.',
  },
  {
    keys: ['Esc'],
    action: 'Thoát chế độ hiện tại',
    detail: 'Thoát nhanh chế độ vẽ ống, thước đo, sao chép thuộc tính, chèn nút hoặc hủy lệnh đang gõ.',
  },
];

export const UserGuideTab: React.FC = () => {
  return (
    <div className="space-y-3.5 text-[11.5px] leading-relaxed text-slate-700">
      {/* Intro Banner */}
      <div className="rounded-2xl bg-slate-900 p-3 text-white shadow-sm">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
            <BookOpen className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white">Hướng dẫn sử dụng ThủyLộ GIS</div>
            <p className="mt-0.5 text-[10.5px] leading-snug text-slate-300">
              Tổng hợp nhanh phím tắt máy tính kiểu AutoCAD và quy trình thao tác khảo sát, tìm tọa độ, in ấn &amp; xuất dữ liệu.
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Keyboard Shortcuts (AutoCAD style) */}
      <section className="rounded-2xl border border-sky-200/90 bg-sky-50/55 p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
            <Keyboard className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              1. Phím tắt trên máy tính (kiểu AutoCAD)
            </h3>
            <p className="text-[10px] text-slate-500">
              Hoạt động ổn định cả khi bật bộ gõ tiếng Việt (Unikey / EVKey). Tự tạm ngưng khi đang gõ trong ô nhập chữ.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {KEYBOARD_SHORTCUTS.map((row, idx) => (
            <div
              key={`${row.keys.join('-')}-${idx}`}
              className="flex items-start gap-2.5 px-2.5 py-2"
            >
              <div className="flex w-[86px] shrink-0 flex-col items-start gap-0.5 pt-0.5">
                <div className="flex items-center gap-0.5">
                  {row.keys.map((k, kIdx) => (
                    <React.Fragment key={`${k}-${kIdx}`}>
                      <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-md border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-900 shadow-[0_1px_0_rgba(15,23,42,0.18)]">
                        {k}
                      </kbd>
                      {kIdx < row.keys.length - 1 && (
                        <span className="text-[9.5px] font-bold text-slate-400">+</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
                {row.context && (
                  <span className="rounded bg-amber-100/90 px-1 py-0.5 text-[9px] font-semibold leading-none text-amber-900">
                    {row.context}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-bold text-slate-900">{row.action}</div>
                <div className="mt-0.5 text-[10.5px] leading-snug text-slate-600">{row.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Surveying & Drawing Network */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white">
            <Route className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-bold text-slate-900">
            2. Chấm nút, vẽ ống &amp; chỉnh sửa mạng lưới
          </h3>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-700">
          <li>
            <strong>Chấm nút (Space):</strong> Di chuyển bản đồ để tâm ngắm vào đúng vị trí rồi bấm <strong>Chấm nút</strong> (hoặc phím <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">Space</kbd>), chọn loại cọc/van/tê/co/trụ cứu hỏa.
          </li>
          <li>
            <strong>Vẽ ống &amp; điểm uốn (L → Space):</strong> Bấm <strong>Vẽ ống</strong> (hoặc phím <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">L</kbd>) → chạm nút đầu → di tâm ngắm và bấm <strong>Điểm uốn</strong> (hoặc <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">Space</kbd>) để bẻ cong ống → chạm nút đích để hoàn tất đoạn ống.
          </li>
          <li>
            <strong>Sao chép thuộc tính (MA):</strong> Bấm biểu tượng cây cọ (hoặc gõ <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">MA</kbd>) → chạm đoạn ống nguồn → chạm hàng loạt đoạn ống đích để đồng bộ đường kính, vật liệu, kết cấu mặt đường.
          </li>
          <li>
            <strong>Thước đo (ME):</strong> Bấm biểu tượng thước (hoặc gõ <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">ME</kbd>) để đo nhanh khoảng cách hoặc diện tích khu vực trên bản đồ.
          </li>
        </ul>
      </section>

      {/* Section 3: Search Nodes & Temporary Coordinate Pin */}
      <section className="rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white">
            <MapPin className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-bold text-slate-900">
            3. Tìm kiếm nút &amp; dán tọa độ cắm ghim tạm (F)
          </h3>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-700">
          <li>
            Mở ô <strong>Tìm kiếm</strong> (🔍 hoặc phím <kbd className="rounded bg-white px-1 font-mono text-[10px] font-bold ring-1 ring-slate-200">F</kbd>) — dùng chung cho cả tìm nút theo tên/ghi chú lẫn nhảy tới tọa độ.
          </li>
          <li>
            <strong>Hỗ trợ tự nhận diện:</strong> VN-2000 (<code className="font-mono text-[10px]">X, Y</code> hoặc <code className="font-mono text-[10px]">N/E</code>, copy 2 ô từ Excel, đảo trục AutoCAD có nút <strong>Đảo X/Y</strong>), WGS-84 thập phân, Độ-Phút-Giây (DMS) và <strong>link Google Maps</strong>.
          </li>
          <li>
            <strong>Ghim đỏ tạm thời:</strong> Không lưu vào dự án và không dính vào file xuất DXF/Excel. Từ thẻ <strong>GHIM TẠM</strong> bạn có thể <strong>Chấm nút</strong> đúng tọa độ ghim, bật <strong>Dẫn đường GPS</strong>, <strong>Thu gọn</strong> hoặc <strong>Bỏ ghim (✕)</strong> bất cứ lúc nào.
          </li>
        </ul>
      </section>

      {/* Section 4: Basemaps & DXF / KMZ / KML Reference */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Layers className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-bold text-slate-900">
            4. Bản đồ nền, Mapbox &amp; nhập lớp DXF / KMZ / KML
          </h3>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-700">
          <li>
            Vào tab <strong>Bản đồ</strong> để chọn vệ tinh Esri, Wayback lịch sử, OSM, hoặc dán khóa <strong>Mapbox (pk.*)</strong> miễn phí 50.000 lượt/tháng.
          </li>
          <li>
            Bấm nút <strong>DXF</strong> bên cạnh trái bản đồ (hoặc trong <strong>Dự án → Xuất</strong>) để nhập bản vẽ <strong>DXF</strong> (VN-2000), tệp Google Earth <strong>KMZ / KML</strong> hoặc <strong>GeoJSON</strong>; bật/tắt <strong>ẩn/hiện từng lớp</strong> (biểu tượng con mắt), ẩn/hiện nhanh toàn bộ lớp nền hoặc lọc từng thư mục/layer con.
          </li>
        </ul>
      </section>

      {/* Section 5: Mobile Landscape & Print / Export PDF */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
            <Printer className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-bold text-slate-900">
            5. Xoay ngang điện thoại, In màn hình &amp; Xuất PDF (P)
          </h3>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-700">
          <li>
            Trên điện thoại, bấm nút <strong>Xoay ngang</strong> (<Smartphone className="inline h-3 w-3 text-sky-600" />) để làm việc rộng màn hình với bộ nút thu gọn về 2 góc dưới.
          </li>
          <li>
            Bấm biểu tượng <strong>Máy in</strong> (hoặc phím <kbd className="rounded bg-slate-100 px-1 font-mono text-[10px] font-bold">P</kbd>) để in đúng màn hình đang xem (nền trang in màu trắng sạch mực, gồm bản đồ, lớp DXF và nút/ống).
          </li>
          <li>
            Khi dùng điện thoại không có máy in, bấm nút xanh <strong>Xuất PDF (A4/A3)</strong> để lưu hoặc gửi Zalo đi in ngay.
          </li>
        </ul>
      </section>

      {/* Section 6: Exports, Save Location & Updates */}
      <section className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
            <FolderOpen className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-bold text-slate-900">
            6. Tải tệp, chọn vị trí lưu &amp; cập nhật phiên bản
          </h3>
        </div>
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-700">
          <li>
            Mọi loại tệp xuất ra (<FileDown className="inline h-3 w-3 text-emerald-600" /> PDF, PNG, DXF AutoCAD, Excel, CSV, KML/KMZ, EPANET <code className="font-mono text-[10px]">.inp</code>, ZIP, ảnh tọa độ) đều cho phép <strong>chọn thư mục lưu / đổi tên</strong> (có thể bật/tắt ở tab <strong>Cơ bản</strong>).
          </li>
          <li>
            Khi có tính năng mới, vào <strong>Cài đặt (OP) → Cơ bản → Kiểm tra phiên bản mới nhất → Cập nhật ngay</strong> (giữ nguyên toàn bộ dự án &amp; ảnh đã lưu trên máy).
          </li>
        </ul>
      </section>
    </div>
  );
};
