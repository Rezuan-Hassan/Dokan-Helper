import React from 'react';
import { RefreshCw, AlertTriangle, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorMessage: '',
    };
    this.lastAutoRecoverAt = 0;
    this.autoRecoverTimer = null;
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error,
      errorMessage: String(error?.message || error || 'Unknown render error'),
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('UI ErrorBoundary caught:', error, errorInfo);

    const now = Date.now();
    // 1-time silent auto-recovery if no crash occurred in the last 5 seconds
    if (now - this.lastAutoRecoverAt > 5000) {
      this.lastAutoRecoverAt = now;
      clearTimeout(this.autoRecoverTimer);
      this.autoRecoverTimer = setTimeout(() => {
        this.setState({ hasError: false, error: null, errorMessage: '' });
      }, 60);
    }
  }

  componentDidUpdate(prevProps) {
    if (!this.state.hasError) return;
    const prevKeys = Array.isArray(prevProps.resetKeys) ? prevProps.resetKeys : [];
    const nextKeys = Array.isArray(this.props.resetKeys) ? this.props.resetKeys : [];
    const changed =
      prevKeys.length !== nextKeys.length ||
      nextKeys.some((k, i) => k !== prevKeys[i]);
    if (changed) {
      this.setState({ hasError: false, error: null, errorMessage: '' });
    }
  }

  componentWillUnmount() {
    clearTimeout(this.autoRecoverTimer);
  }

  handleTryAgain = () => {
    this.setState({ hasError: false, error: null, errorMessage: '' });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let isBn = false;
    try {
      const saved =
        localStorage.getItem('dokan_lang') ||
        localStorage.getItem('dokan_helper_lang');
      isBn =
        String(saved || document.documentElement.lang || '')
          .trim()
          .toLowerCase() === 'bn';
    } catch {
      isBn = false;
    }

    return (
      <div className="min-h-screen bg-[#F4F7F6] flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E8EFEC] shadow-glass p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#054437] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6 text-[#10B981]" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-extrabold text-slate-900">
              {isBn ? 'কিছু একটা সমস্যা হয়েছে' : 'Something went wrong'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              {isBn
                ? 'আবার চেষ্টা করুন বা পৃষ্ঠাটি রিলোড করুন। আপনার সংরক্ষিত ডেটা নিরাপদ আছে।'
                : 'Click Try Again or reload the app to restore your view cleanly. Your saved shop data is safe.'}
            </p>
          </div>

          {this.state.errorMessage && (
            <details className="text-left bg-[#F8FAF9] border border-[#E2EBE7] rounded-xl p-2.5 text-[11px] text-slate-600">
              <summary className="cursor-pointer font-semibold text-slate-700">
                {isBn ? 'বিস্তারিত তথ্য' : 'Technical details'}
              </summary>
              <p className="mt-1.5 font-mono break-words text-rose-700">
                {this.state.errorMessage}
              </p>
            </details>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={this.handleTryAgain}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-[#E2EBE7] text-xs font-bold transition"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isBn ? 'আবার চেষ্টা করুন' : 'Try Again'}</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{isBn ? 'অ্যাপ রিলোড করুন' : 'Reload App'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
