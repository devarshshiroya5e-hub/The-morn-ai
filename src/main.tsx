import { Component, ErrorInfo, ReactNode, StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './mornaiMotionPolish.css';
import './mornaiPerformance.css';
import './mornaiButtonStability.css';
import './mornaiAuthPerformance.css';


class RuntimeErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  private readonly children: ReactNode;
  state: { error: Error | null } = { error: null };

  constructor(props: { children: ReactNode }) {
    super(props);
    this.children = props.children;
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Never print raw runtime errors or component details that may contain
    // user-entered content, request URLs, or other private context.
    console.error('MornAI encountered an unexpected runtime error.');
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-10">
          <section
            role="alert"
            aria-live="assertive"
            className="w-full max-w-lg rounded-[28px] border border-slate-200 bg-white p-8 text-center shadow-[0_24px_80px_rgba(15,23,42,.10)] sm:p-10"
          >
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-violet-50 text-2xl font-black text-violet-700">
              M
            </div>
            <p className="mt-5 text-[10px] font-black uppercase tracking-[.2em] text-violet-600">MornAI</p>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">
              Something went wrong
            </h1>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-slate-500">
              MornAI could not load this page. For your privacy, technical details are not displayed here.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-7 w-full rounded-2xl bg-slate-950 px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200"
            >
              Reload MornAI
            </button>
          </section>
        </main>
      );
    }

    return this.children;
  }
}

const rootElement = document.getElementById('root')!;
const appTree = (
  <StrictMode>
    <RuntimeErrorBoundary>
      <App />
    </RuntimeErrorBoundary>
  </StrictMode>
);

// The public homepage is prerendered into #root at build time. Hydrate that
// markup so visitors and crawlers see real content immediately; fall back to a
// normal client render when there is no prerendered markup (for example, in dev).
if (rootElement.hasChildNodes()) {
  hydrateRoot(rootElement, appTree);
} else {
  createRoot(rootElement).render(appTree);
}
