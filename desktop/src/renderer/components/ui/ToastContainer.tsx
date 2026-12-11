import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export interface ToastItem {
  id: string;
  tone: "info" | "success" | "warning" | "error";
  title: string;
  detail?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-[min(92vw,360px)] flex-col gap-2"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const border =
            t.tone === "error"
              ? "border-red-500/45"
              : t.tone === "warning"
                ? "border-amber-500/45"
                : t.tone === "success"
                  ? "border-emerald-500/45"
                  : "border-[#38BDF8]/45";
          const Icon =
            t.tone === "error"
              ? AlertCircle
              : t.tone === "warning"
                ? AlertTriangle
                : t.tone === "success"
                  ? CheckCircle2
                  : Info;
          const iconColor =
            t.tone === "error"
              ? "text-red-300"
              : t.tone === "warning"
                ? "text-amber-300"
                : t.tone === "success"
                  ? "text-emerald-300"
                  : "text-[#38BDF8]";

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border bg-[#0F1014]/95 px-4 py-3 text-xs shadow-2xl ${border}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <Icon className={`mt-0.5 size-4 shrink-0 ${iconColor}`} />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-[#E4E7EC]">{t.title}</div>
                  {t.detail && <div className="text-[#94A3B8] leading-snug">{t.detail}</div>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                aria-label="Close notification"
                className="shrink-0 rounded p-0.5 text-[#94A3B8] hover:text-[#E2E8F0]"
              >
                <X className="size-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
