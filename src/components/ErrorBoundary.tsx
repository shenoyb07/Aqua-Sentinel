import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'Unexpected interface error' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AquaSentinel ErrorBoundary:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <h1 className="font-display text-xl font-bold text-slate-900">
              Control Centre View Interrupted
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              An unexpected error occurred while rendering this module. You can reset the view to continue.
            </p>
            <p className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3 font-mono text-xs text-slate-700 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.href = '/';
              }}
              className="mt-6 px-4 py-2 text-sm font-medium rounded-lg bg-[#07162b] text-white hover:bg-[#0c2340] transition-colors"
            >
              Return to AquaSentinel
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
