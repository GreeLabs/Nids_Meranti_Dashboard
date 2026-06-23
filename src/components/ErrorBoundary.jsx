import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-4">
          <div className="max-w-md w-full bg-surface-container p-8 rounded-2xl border border-outline-variant/30 text-center">
            <div className="w-20 h-20 bg-error/10 text-error rounded-full flex items-center justify-center mx-auto mb-6">
              <span className="material-symbols-outlined text-4xl">error</span>
            </div>
            <h1 className="text-2xl font-headline-md text-on-surface mb-2">Something went wrong</h1>
            <p className="text-on-surface-variant mb-8">
              We've encountered an unexpected error. Please try refreshing the page or navigating back.
            </p>
            <div className="flex gap-4 justify-center">
              <button 
                onClick={() => window.location.href = '/'}
                className="px-6 py-2 rounded-full border border-outline text-on-surface-variant font-bold hover:bg-surface-variant transition-colors"
              >
                Go Home
              </button>
              <button 
                onClick={() => window.location.reload()}
                className="px-6 py-2 rounded-full bg-primary text-white font-bold shadow-lg shadow-primary/20 hover:scale-[1.02] transition-transform"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children; 
  }
}
