"use client";

import React, { createContext, useContext, useState, useCallback, useMemo } from "react";

export type ToastType = "success" | "error" | "info" | "warning";

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  durationMs?: number;
}

interface ToastContextValue {
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, "id">) => void;
  removeToast: (id: string) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let globalToastEmitter: ((toast: Omit<ToastItem, "id">) => void) | null = null;

export const toast = {
  success: (message: string, title?: string) => {
    globalToastEmitter?.({ type: "success", message, title });
  },
  error: (message: string, title?: string) => {
    globalToastEmitter?.({ type: "error", message, title });
  },
  info: (message: string, title?: string) => {
    globalToastEmitter?.({ type: "info", message, title });
  },
  warning: (message: string, title?: string) => {
    globalToastEmitter?.({ type: "warning", message, title });
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (item: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const duration = item.durationMs ?? (item.type === "error" ? 6000 : 4000);
      const newToast: ToastItem = { ...item, id };

      setToasts((prev) => [...prev.slice(-4), newToast]); // Keep at most 5

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  React.useEffect(() => {
    globalToastEmitter = addToast;
    return () => {
      globalToastEmitter = null;
    };
  }, [addToast]);

  const value = useMemo(
    () => ({
      toasts,
      addToast,
      removeToast,
      success: (message: string, title?: string) => addToast({ type: "success", message, title }),
      error: (message: string, title?: string) => addToast({ type: "error", message, title }),
      info: (message: string, title?: string) => addToast({ type: "info", message, title }),
      warning: (message: string, title?: string) => addToast({ type: "warning", message, title }),
    }),
    [toasts, addToast, removeToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <aside aria-label="Notifications" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm sm:max-w-md w-[calc(100vw-32px)] sm:w-auto pointer-events-none">
        {toasts.map((t) => {
          const typeStyles = {
            success: "border-[#b7dbd6] bg-[#FFFFFF] text-[#141413]",
            error: "border-[#fecaca] bg-[#FFFFFF] text-[#B91C1C]",
            warning: "border-[#ead0b3] bg-[#FFFFFF] text-[#B45309]",
            info: "border-[#E6E3DC] bg-[#FFFFFF] text-[#141413]",
          }[t.type];

          const icon = {
            success: "OK",
            error: "ERR",
            warning: "WRN",
            info: "INF",
          }[t.type];

          return (
            <div
              key={t.id}
              role="alert"
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-[0_2px_12px_-4px_rgba(20,20,18,0.12)] transition-all duration-150 ${typeStyles}`}
            >
              <span className="flex px-1.5 h-5 shrink-0 items-center justify-center rounded-full bg-[#F4F2EC] border border-[#E6E3DC] text-[10px] font-mono font-medium text-[#5C5A55]">
                {icon}
              </span>
              <div className="flex-1 text-xs leading-relaxed">
                {t.title && <div className="font-semibold text-[#141413] mb-0.5">{t.title}</div>}
                <div className="text-[#5C5A55]">{t.message}</div>
              </div>
              <button
                type="button"
                onClick={() => removeToast(t.id)}
                className="shrink-0 text-[#8A8780] hover:text-[#141413] text-xs font-medium px-1"
                aria-label="Dismiss notification"
              >
                ✕
              </button>
            </div>
          );
        })}
      </aside>
    </ToastContext.Provider>
  );
}

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return toast;
  }
  return ctx;
};
