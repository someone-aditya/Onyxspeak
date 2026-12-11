import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Info, ShieldAlert } from "lucide-react";
import { Button } from "./Primitives";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "info";
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "warning",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  const Icon = tone === "danger" ? ShieldAlert : tone === "warning" ? AlertTriangle : Info;
  const iconTone =
    tone === "danger"
      ? "border-red-500/40 bg-red-500/15 text-red-300"
      : tone === "warning"
        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
        : "border-[#38BDF8]/40 bg-[#38BDF8]/15 text-[#38BDF8]";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#060709]/80 p-4 backdrop-blur-xs"
          onClick={onCancel}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="onyx-confirm-title"
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#262A33] bg-[#0F1014] p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-lg border ${iconTone}`}
              >
                <Icon className="size-4" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <h2
                  id="onyx-confirm-title"
                  className="font-display text-base font-semibold text-[#E4E7EC]"
                >
                  {title}
                </h2>
                <p className="text-xs leading-relaxed text-[#94A3B8]">{description}</p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2">
              <Button variant="secondary" onClick={onCancel}>
                {cancelLabel}
              </Button>
              <Button
                variant={tone === "danger" ? "danger" : "primary"}
                onClick={onConfirm}
                autoFocus
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
