import React from 'react';
import { hardRefreshApp } from '../utils/storage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    const isQuota = this.state.message.includes('Quota exceeded');
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-5 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-5 text-center shadow-2xl">
          <h1 className="text-base font-bold text-white">Không thể tải giao diện</h1>
          <p className="mt-2 text-xs text-slate-300">
            {isQuota
              ? 'Đã vượt hạn mức miễn phí cơ sở dữ liệu hôm nay. Dữ liệu cục bộ vẫn an toàn trên máy.'
              : 'Ứng dụng gặp sự cố tạm thời. Dữ liệu khảo sát lưu cục bộ vẫn được giữ nguyên.'}
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 w-full rounded-xl bg-sky-600 text-xs font-bold text-white"
            >
              Tải lại ứng dụng
            </button>
            <button
              type="button"
              onClick={() => void hardRefreshApp(false)}
              className="h-9 w-full rounded-xl bg-white/10 text-xs font-semibold text-slate-200 ring-1 ring-white/15"
            >
              Xóa bộ nhớ đệm &amp; làm mới (giữ dữ liệu)
            </button>
          </div>
        </div>
      </div>
    );
  }
}
