import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface SubsetModalProps {
  isOpen: boolean;
  currentPrefixes: string[];
  onClose: () => void;
  onApply: (prefixes: string[]) => Promise<void>;
}

export function SubsetModal({
  isOpen,
  currentPrefixes,
  onClose,
  onApply,
}: SubsetModalProps) {
  const [text, setText] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setText(currentPrefixes.join(', '));
      setError(null);
    }
  }, [isOpen, currentPrefixes]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsApplying(true);
    setError(null);
    try {
      const parsed = text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onApply(parsed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update subset');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Subset Scope
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Focus the canvas on specific subdirectories or files. Cached explanations are preserved.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Path prefixes (comma-separated)
            </label>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g. models, training, train.py"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Leave empty to include the entire repository. Dependencies crossing outside the subset are flagged in the inspector.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={isApplying}
              onClick={async () => {
                setText('');
                setIsApplying(true);
                try {
                  await onApply([]);
                  onClose();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Failed to clear subset');
                } finally {
                  setIsApplying(false);
                }
              }}
              className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
            >
              Show entire repo
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isApplying}
                className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-50"
              >
                {isApplying ? 'Applying…' : 'Apply subset'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
