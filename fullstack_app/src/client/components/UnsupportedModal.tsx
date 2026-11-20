import React from 'react';
import { X } from 'lucide-react';
import type { UnsupportedFileRecord } from '../../shared/types';

interface UnsupportedModalProps {
  isOpen: boolean;
  files: UnsupportedFileRecord[];
  totalCount: number;
  onClose: () => void;
}

export function UnsupportedModal({
  isOpen,
  files,
  totalCount,
  onClose,
}: UnsupportedModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Unsupported Files ({totalCount})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Explainer v1 models Python (.py) source files. Non-Python files are marked and excluded from the dependency graph.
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

        <div className="p-5 overflow-y-auto thin-scrollbar divide-y divide-slate-100 dark:divide-slate-800">
          {files.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              All scanned files in this repository are Python files.
            </p>
          ) : (
            files.map((f) => (
              <div
                key={f.path}
                className="py-2 flex items-center justify-between gap-3 text-xs"
              >
                <span className="font-mono text-slate-700 dark:text-slate-200 truncate">
                  {f.path}
                </span>
                <span className="font-mono text-slate-400 dark:text-slate-500 shrink-0">
                  {f.extension}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
