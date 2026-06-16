"use client";

import { createContext, useContext, useState, useCallback, ReactNode } from "react";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "info";
}

interface ConfirmContextValue {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

interface PendingConfirm {
  opts: ConfirmOptions;
  resolve: (v: boolean) => void;
}

const VARIANT_STYLES = {
  danger: {
    icon: "✕",
    iconBg: "bg-red-100 text-red-600",
    btn: "bg-red-600 hover:bg-red-700 text-white",
  },
  warning: {
    icon: "⚠",
    iconBg: "bg-amber-100 text-amber-600",
    btn: "bg-amber-600 hover:bg-amber-700 text-white",
  },
  info: {
    icon: "?",
    iconBg: "bg-blue-100 text-blue-600",
    btn: "bg-blue-600 hover:bg-blue-700 text-white",
  },
};

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback((opts: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setPending({ opts, resolve });
    });
  }, []);

  function handle(result: boolean) {
    pending?.resolve(result);
    setPending(null);
  }

  const v = VARIANT_STYLES[pending?.opts.variant ?? "info"];

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {pending && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => handle(false)}
          />
          {/* Dialog */}
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 animate-scale-in">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center text-xl font-bold mb-4 ${v.iconBg}`}>
              {v.icon}
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1">
              {pending.opts.title}
            </h3>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              {pending.opts.message}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => handle(false)}
                className="flex-1 px-4 py-2.5 border border-gray-300 text-gray-700 rounded-xl font-semibold text-sm hover:bg-gray-50 transition"
              >
                {pending.opts.cancelLabel ?? "Cancelar"}
              </button>
              <button
                onClick={() => handle(true)}
                className={`flex-1 px-4 py-2.5 rounded-xl font-semibold text-sm transition ${v.btn}`}
              >
                {pending.opts.confirmLabel ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used within ConfirmProvider");
  return ctx.confirm;
}
