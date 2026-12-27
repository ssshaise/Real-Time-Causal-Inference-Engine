import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const styles = {
  success: 'border-emerald-500/30 bg-emerald-950/90 text-emerald-100',
  error: 'border-rose-500/30 bg-rose-950/90 text-rose-100',
  info: 'border-indigo-500/30 bg-zinc-900/95 text-zinc-100',
};

const icons = {
  success: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />,
  error: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />,
  info: <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />,
};

export default function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-xl border backdrop-blur-md shadow-xl text-xs leading-relaxed ${styles[t.type] || styles.info}`}
          >
            {icons[t.type] || icons.info}
            <div className="flex-1 min-w-0">
              {t.title && <p className="font-semibold mb-0.5">{t.title}</p>}
              <p className="opacity-90 break-words">{t.message}</p>
            </div>
            <button
              onClick={() => onDismiss(t.id)}
              className="text-zinc-400 hover:text-white p-0.5 rounded transition"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
