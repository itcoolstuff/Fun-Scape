import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error) {
    console.error('Application boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0D11] text-[#F4F3EE] flex items-center justify-center p-6">
          <div className="max-w-md p-6 rounded-xl bg-[#13161D] border border-white/12 space-y-3 text-center">
            <h2 className="font-display text-2xl font-semibold">
              Something went wrong
            </h2>
            <p className="text-xs text-[#9DA4B2] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-lg bg-[#D4AF63] text-[#0B0D11] text-xs font-semibold"
            >
              Return to App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
