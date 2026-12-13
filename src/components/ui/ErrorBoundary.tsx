import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[var(--ml-workspace)] text-[var(--ml-ink)] flex items-center justify-center p-4">
          <main
            role="alert"
            className="w-full max-w-[440px] rounded-2xl bg-[var(--ml-canvas)] p-6 sm:p-8 shadow-[var(--shadow-2)] text-center space-y-5"
          >
            <div className="w-12 h-12 rounded-2xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] mx-auto flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1 className="m-0 text-xl font-bold text-[var(--ml-ink)]">
                เกิดข้อผิดพลาดชั่วคราว
              </h1>
              <p className="m-0 text-sm text-[var(--ml-muted)] leading-[1.6]">
                ขออภัย ระบบไม่สามารถแสดงหน้านี้ได้ในขณะนี้ กรุณาโหลดหน้าใหม่หรือกลับไปที่หน้าหลัก
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="h-10 px-5 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>โหลดหน้าใหม่</span>
              </button>
              <a
                href="/"
                className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink)] text-sm font-semibold inline-flex items-center gap-2 no-underline transition-colors"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
                <span>กลับหน้าหลัก</span>
              </a>
            </div>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}
