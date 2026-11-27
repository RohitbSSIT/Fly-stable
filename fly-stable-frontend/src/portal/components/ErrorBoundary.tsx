import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

/**
 * System-Wide Error Boundary
 * Prevents full-application catastrophic failures by containing exceptions in tactical silos.
 */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('⛔ Critical System Fault Captured:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 text-white font-sans selection:bg-fly-gold/30">
          <div className="max-w-xl w-full bg-slate-800 border border-slate-700 p-12 rounded-[3.5rem] shadow-2xl relative overflow-hidden italic">
            <div className="absolute top-0 right-0 p-12 opacity-[0.03] pointer-events-none">
              <AlertTriangle className="w-64 h-64" />
            </div>
            
            <div className="w-20 h-20 bg-red-500/10 rounded-3xl flex items-center justify-center mb-10 border border-red-500/20">
              <AlertTriangle className="w-10 h-10 text-red-500" />
            </div>

            <h1 className="text-4xl font-display font-black tracking-tighter italic mb-4 leading-none">System Exception.</h1>
            <p className="text-slate-400 font-bold mb-10 leading-relaxed max-w-sm">
              The application encountered a protocol violation or mission-critical failure. Telemetry has been logged.
            </p>

            <div className="bg-slate-900/50 rounded-2xl p-6 mb-10 border border-slate-700/50">
              <code className="text-xs text-red-400 font-mono break-all leading-relaxed">
                {this.state.error?.message || 'Unknown Protocol Error'}
              </code>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                onClick={() => window.location.reload()}
                className="bg-fly-blue text-white p-5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:bg-blue-600 transition-all flex items-center justify-center gap-3 active:scale-95"
              >
                <RefreshCw className="w-4 h-4" /> Reset Links
              </button>
              <button
                // "/" is the public site (another root layout), so this is a full page load on purpose.
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination
                onClick={() => window.location.assign('/')}
                className="bg-slate-700 text-white p-5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:bg-slate-600 transition-all flex items-center justify-center gap-3 active:scale-95"
              >
                <Home className="w-4 h-4" /> Return Base
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
