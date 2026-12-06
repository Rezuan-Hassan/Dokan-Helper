import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);
  }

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
                ? 'পৃষ্ঠাটি রিলোড করলে সবকিছু আবার স্বাভাবিকভাবে কাজ করবে। আপনার সংরক্ষিত ডেটা নিরাপদ আছে।'
                : 'Reloading the app will restore your session cleanly. Your saved shop data is safe.'}
            </p>
          </div>
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#16B381] text-white text-xs font-bold shadow-xs transition"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{isBn ? 'অ্যাপ রিলোড করুন' : 'Reload App'}</span>
          </button>
        </div>
      </div>
    );
  }
}
