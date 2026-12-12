import { Component, type ErrorInfo, type ReactNode } from "react";
import { OnyxLogo } from "./ui/OnyxLogo";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
  copied: boolean;
}

export class DesktopErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    errorMessage: "",
    errorStack: "",
    copied: false,
  };

  private onWindowError = (event: ErrorEvent) => {
    const msg = event.error instanceof Error ? event.error.message : event.message;
    const stack = event.error instanceof Error ? (event.error.stack ?? "") : "";
    this.setState({
      hasError: true,
      errorMessage: msg || "Uncaught renderer runtime error.",
      errorStack: stack,
    });
  };

  private onUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? (reason.stack ?? "") : "";
    this.setState({
      hasError: true,
      errorMessage: msg || "Unhandled async rejection in ONYX Desktop.",
      errorStack: stack,
    });
  };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      errorMessage: error.message || "Unexpected rendering error in ONYX Desktop.",
      errorStack: error.stack ?? "",
    };
  }

  override componentDidMount() {
    window.addEventListener("error", this.onWindowError);
    window.addEventListener("unhandledrejection", this.onUnhandledRejection);
  }

  override componentWillUnmount() {
    window.removeEventListener("error", this.onWindowError);
    window.removeEventListener("unhandledrejection", this.onUnhandledRejection);
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ONYX Renderer ErrorBoundary]", error, info.componentStack);
  }

  private copyDiagnostics = () => {
    const payload = [
      "ONYX Desktop Renderer Error Report",
      `Time: ${new Date().toISOString()}`,
      `Message: ${this.state.errorMessage}`,
      `Stack:\n${this.state.errorStack || "(unavailable)"}`,
    ].join("\n\n");
    if (window.onyxDesktop?.copyClipboard) {
      void window.onyxDesktop.copyClipboard(payload);
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(payload).catch(() => {});
    }
    this.setState({ copied: true });
    window.setTimeout(() => this.setState({ copied: false }), 1600);
  };

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-screen items-center justify-center bg-[#060709] p-6 text-[#E2E8F0]">
        <div className="w-full max-w-2xl space-y-5 rounded-2xl border border-red-500/35 bg-[#0F1014] p-7 shadow-2xl">
          <div className="flex items-center gap-3">
            <OnyxLogo size={24} accentColor="#EF4444" />
            <div>
              <div className="font-mono text-[11px] uppercase tracking-widest text-red-400">
                ONYX Diagnostic Recovery
              </div>
              <h1 className="font-display text-lg font-semibold text-[#E4E7EC]">
                Desktop Interface Encountered a Startup or Runtime Error
              </h1>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#94A3B8]">
            ONYX intercepted an error before it could leave a blank screen. Your local data and
            credentials remain untouched.
          </p>

          <div className="rounded-lg border border-red-500/30 bg-[#060709] p-3.5 font-mono text-xs text-red-300 break-words">
            {this.state.errorMessage}
          </div>

          {this.state.errorStack && (
            <details className="rounded-lg border border-[#262A33] bg-[#060709] p-3 text-xs">
              <summary className="cursor-pointer font-medium text-[#94A3B8] hover:text-[#E2E8F0]">
                Technical stack trace
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-[#64748B]">
                {this.state.errorStack}
              </pre>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-[#060709] transition-colors hover:bg-[#38BDF8]/90"
            >
              Reload ONYX Interface
            </button>
            <button
              type="button"
              onClick={this.copyDiagnostics}
              className="rounded-lg border border-[#262A33] bg-[#171A20] px-4 py-2 text-xs font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/50"
            >
              {this.state.copied ? "Copied Diagnostics" : "Copy Error Details"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
