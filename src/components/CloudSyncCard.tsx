import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  ChevronDown,
  CloudDownload,
  CloudOff,
  ExternalLink,
  FolderCheck,
  FolderOpen,
  HardDrive,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  DRIVE_PHOTOS_SUBFOLDER_NAME,
  DRIVE_ROOT_FOLDER_NAME,
  DriveBackupSummary,
} from '../utils/googleDriveSync';

interface CloudSyncCardProps {
  user: User | null;
  activeProjectId: string;
  activeProjectName: string;
  activePhotoCount: number;
  localProjectIds: Set<string>;
  onOpenOuterSignIn: () => void;
  onSwitchAccount: () => void;
  onSignOut: () => void;
  driveAutoUploadPhotos: boolean;
  onToggleDriveAutoUpload: (enabled: boolean) => void;
  driveRootLink: string | null;
  driveBackups: DriveBackupSummary[];
  driveBusy: boolean;
  driveProgress: string | null;
  driveError: string | null;
  onRefreshDrive: () => void;
  onBackupActiveToDrive: () => void;
  onRestoreFromDrive: (backup: DriveBackupSummary) => void;
  onDeleteDriveBackup: (backup: DriveBackupSummary) => void;
}

type PendingDriveConfirm =
  | { kind: 'overwrite'; backup: DriveBackupSummary }
  | { kind: 'delete'; backup: DriveBackupSummary }
  | null;

function formatBackupDateTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const CloudSyncCard: React.FC<CloudSyncCardProps> = ({
  user,
  activeProjectId,
  activeProjectName,
  activePhotoCount,
  localProjectIds,
  onOpenOuterSignIn,
  onSwitchAccount,
  onSignOut,
  driveAutoUploadPhotos,
  onToggleDriveAutoUpload,
  driveRootLink,
  driveBackups,
  driveBusy,
  driveProgress,
  driveError,
  onRefreshDrive,
  onBackupActiveToDrive,
  onRestoreFromDrive,
  onDeleteDriveBackup,
}) => {
  const [pendingConfirm, setPendingConfirm] = useState<PendingDriveConfirm>(null);
  const [showDriveProjects, setShowDriveProjects] = useState(false);

  const activeDriveBackup = driveBackups.find((b) => b.projectId === activeProjectId);

  const handleDriveBackupClick = () => {
    if (activeDriveBackup) {
      setPendingConfirm({ kind: 'overwrite', backup: activeDriveBackup });
    } else {
      onBackupActiveToDrive();
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-200/90 bg-emerald-50/45 p-3">
      {/* Header: Account & Quick Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-slate-900">
          {user ? (
            <FolderCheck className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <CloudOff className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <span className="truncate">Google Drive · {DRIVE_ROOT_FOLDER_NAME}</span>
        </div>
        {user && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={driveBusy}
              onClick={onSwitchAccount}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200 disabled:opacity-50"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Đổi TK
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2 text-[10.5px] font-semibold text-slate-600 ring-1 ring-slate-200"
            >
              <LogOut className="h-3 w-3" />
              Thoát
            </button>
          </div>
        )}
      </div>

      {!user ? (
        <div className="space-y-2 rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
          <p className="text-[11px] leading-relaxed text-slate-600">
            Bạn đang dùng chế độ không đăng nhập. Đăng nhập Google để lưu và mở lại các thư mục dự án trong{' '}
            <strong className="font-mono text-[10.5px] text-slate-800">{DRIVE_ROOT_FOLDER_NAME}</strong>{' '}
            trên Google Drive.
          </p>
          <button
            type="button"
            onClick={onOpenOuterSignIn}
            className="flex h-9.5 w-full items-center justify-center rounded-xl bg-slate-900 text-xs font-semibold text-white active:scale-[0.98]"
          >
            Đăng nhập kết nối Google Drive
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Active Google Account */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200/80">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900">
                {user.displayName || 'Tài khoản Google'}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-500">{user.email}</div>
            </div>
            {driveRootLink && (
              <a
                href={driveRootLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[10.5px] font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                Mở Drive
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {/* Primary Backup Action for Active Project */}
          <div className="space-y-2 rounded-xl bg-white p-2.5 ring-1 ring-emerald-200/80">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="truncate font-semibold text-slate-700">
                Đang làm: <strong className="text-slate-950">{activeProjectName}</strong>
              </span>
              <span className="shrink-0 font-mono text-[10px] text-slate-500">
                {activePhotoCount} ảnh
              </span>
            </div>

            <button
              type="button"
              disabled={driveBusy}
              onClick={handleDriveBackupClick}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
            >
              <HardDrive className="h-4 w-4" />
              {driveBusy
                ? driveProgress || 'Đang đồng bộ Google Drive...'
                : activeDriveBackup
                  ? 'Cập nhật dự án này lên Drive'
                  : 'Lưu dự án này lên Drive'}
            </button>

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <Camera className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span className="truncate text-[10.5px] font-medium text-slate-700">
                  Tự tải ảnh mới vào <span className="font-mono text-[10px]">{DRIVE_PHOTOS_SUBFOLDER_NAME}</span>
                </span>
              </div>
              <input
                type="checkbox"
                checked={driveAutoUploadPhotos}
                onChange={(e) => onToggleDriveAutoUpload(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-emerald-600"
              />
            </label>
          </div>

          {/* Saved Drive Folders List — Gray Tone & Collapsible (Hidden by Default) */}
          <div className="overflow-hidden rounded-xl border border-slate-300/85 bg-slate-100/90 shadow-2xs">
            <button
              type="button"
              onClick={() => setShowDriveProjects((v) => !v)}
              aria-expanded={showDriveProjects}
              className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-slate-200/60 active:bg-slate-200/80"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700">
                  <FolderOpen className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-800">
                      Toàn bộ dự án theo tài khoản
                    </span>
                    <span className="shrink-0 rounded-md bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                      {driveBackups.length}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {showDriveProjects
                      ? 'Bấm để thu gọn danh sách Drive'
                      : 'Bấm để sổ danh sách dự án đã lưu trên Drive'}
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 ${
                  showDriveProjects ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showDriveProjects && (
              <div className="border-t border-slate-200/90 bg-slate-50/90 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-medium text-slate-500">
                    Thư mục: {DRIVE_ROOT_FOLDER_NAME}
                  </span>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={onRefreshDrive}
                    title="Làm mới danh sách thư mục trên Google Drive"
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-white px-2 text-[10.5px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${driveBusy ? 'animate-spin' : ''}`} />
                    Làm mới
                  </button>
                </div>

                {driveBackups.length === 0 ? (
                  <p className="py-3 text-center text-[11px] leading-relaxed text-slate-500">
                    Chưa có thư mục dự án nào trong{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {DRIVE_ROOT_FOLDER_NAME}
                    </span>
                    . Bấm nút lưu ở trên để tạo bản sao lưu đầu tiên.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {driveBackups.map((bk) => {
                      const isCurrent = bk.projectId === activeProjectId;
                      const existsLocally = localProjectIds.has(bk.projectId);
                      return (
                        <div
                          key={bk.folderId}
                          className={`rounded-xl border p-2.5 transition ${
                            isCurrent
                              ? 'border-slate-400 bg-slate-200/55'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-1 items-start gap-2">
                              <div
                                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  isCurrent
                                    ? 'bg-slate-700 text-white'
                                    : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                                }`}
                              >
                                <FolderOpen className="h-4 w-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-xs font-bold text-slate-900">
                                    {bk.name}
                                  </span>
                                  {bk.webViewLink && (
                                    <a
                                      href={bk.webViewLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="Xem thư mục trên Google Drive"
                                      className="shrink-0 text-slate-400 hover:text-slate-700"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-slate-600">
                                  <span className="font-mono">
                                    {typeof bk.pointCount === 'number' ? `${bk.pointCount} cọc · ` : ''}
                                    {bk.photoCount} ảnh
                                  </span>
                                  <span className="text-slate-300">•</span>
                                  <span className="font-mono text-[10px] text-slate-500">
                                    {formatBackupDateTime(bk.updatedAt)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                                isCurrent
                                  ? 'bg-slate-700 text-white'
                                  : existsLocally
                                    ? 'bg-slate-200 text-slate-700'
                                    : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                              }`}
                            >
                              {isCurrent ? 'Đang mở' : existsLocally ? 'Có trên máy' : 'Trên Drive'}
                            </span>
                          </div>

                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => onRestoreFromDrive(bk)}
                              title="Tải dự án và toàn bộ ảnh từ Google Drive về để làm tiếp"
                              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-700 px-3 text-[11px] font-bold text-white shadow-2xs transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50"
                            >
                              <CloudDownload className="h-3.5 w-3.5" />
                              {isCurrent
                                ? 'Tải lại từ Drive'
                                : existsLocally
                                  ? 'Mở tiếp (cập nhật từ Drive)'
                                  : 'Tải về & mở tiếp'}
                            </button>
                            <button
                              type="button"
                              disabled={driveBusy}
                              onClick={() => setPendingConfirm({ kind: 'delete', backup: bk })}
                              aria-label="Xóa thư mục trên Google Drive"
                              title="Xóa thư mục trên Google Drive"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-200/80 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {driveError && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">
              {driveError}
            </div>
          )}
        </div>
      )}

      {/* Explicit confirmation dialog for Google Drive overwrite / delete operations */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2.5">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                <AlertTriangle className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">
                  {pendingConfirm.kind === 'delete'
                    ? 'Xóa thư mục trên Google Drive?'
                    : 'Cập nhật thư mục trên Google Drive?'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {pendingConfirm.kind === 'delete' ? (
                    <>
                      Thư mục{' '}
                      <strong className="text-slate-900">
                        {DRIVE_ROOT_FOLDER_NAME}/{pendingConfirm.backup.name}
                      </strong>{' '}
                      cùng toàn bộ <strong>{pendingConfirm.backup.photoCount} ảnh</strong> và dữ liệu tuyến sao lưu bên trong sẽ bị xóa khỏi Google Drive. Dữ liệu lưu cục bộ trên máy vẫn được giữ nguyên.
                    </>
                  ) : (
                    <>
                      Sẽ cập nhật file <strong className="font-mono text-[11px]">project.json</strong> cho dự án{' '}
                      <strong className="text-slate-900">{activeProjectName}</strong> trong thư mục{' '}
                      <strong className="text-slate-900">
                        {DRIVE_ROOT_FOLDER_NAME}/{pendingConfirm.backup.name}
                      </strong>{' '}
                      và tải thêm các ảnh mới chưa có (hiện máy có {activePhotoCount} ảnh).
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="h-9 rounded-xl bg-slate-100 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingConfirm;
                  setPendingConfirm(null);
                  if (action.kind === 'delete') {
                    onDeleteDriveBackup(action.backup);
                  } else {
                    onBackupActiveToDrive();
                  }
                }}
                className={`h-9 rounded-xl px-3.5 text-xs font-bold text-white ${
                  pendingConfirm.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {pendingConfirm.kind === 'delete' ? 'Xóa trên Drive' : 'Xác nhận cập nhật'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
