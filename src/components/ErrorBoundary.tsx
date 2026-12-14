import React, { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Hitilafu isiyotarajiwa imetokea.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <h2 className="text-xl font-bold text-slate-900">Samahani, kuna hitilafu</h2>
            <p className="text-sm text-slate-600 break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 bg-[#0A2540] text-white text-sm font-semibold rounded-xl hover:bg-[#133b63] transition-colors"
            >
              Pakia Upya
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
