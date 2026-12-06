import { Component, type ReactNode } from "react";

/**
 * Last line of defence: a render error otherwise unmounts the whole tree and
 * leaves a blank page with only a console message.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fixed inset-0 bg-canvas flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-lg font-bold text-text-main">
          Something went wrong
        </h1>
        <p className="text-sm text-text-muted max-w-sm">
          The app hit an unexpected error. Reload to continue; your cloud
          drawings are saved.
        </p>
        <button
          onClick={() => location.reload()}
          className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-hover transition-all"
        >
          Reload
        </button>
        <pre className="text-[10px] text-text-muted max-w-full overflow-auto">
          {this.state.error.message}
        </pre>
      </div>
    );
  }
}
