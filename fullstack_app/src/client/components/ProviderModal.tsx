import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ProviderConfig } from '../../shared/types';
import { fetchProviderConfig, updateProviderConfig } from '../api';

interface ProviderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (config: ProviderConfig) => void;
}

export function ProviderModal({ isOpen, onClose, onSaved }: ProviderModalProps) {
  const [config, setConfig] = useState<ProviderConfig>({
    provider: 'gemini',
    model: 'gemini-4-hydrogen',
    localEndpoint: 'http://localhost:11434/v1/chat/completions',
  });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    fetchProviderConfig()
      .then((res) => setConfig(res.config))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Failed to load settings'),
      );
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateProviderConfig(config);
      onSaved(res.config);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save provider');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/70 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              Model Provider
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose the LLM backend used for on-demand file explanations. Cached explanations are never regenerated.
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

        <form onSubmit={handleSave} className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({
                  ...prev,
                  provider: 'gemini',
                  model:
                    prev.provider === 'gemini'
                      ? prev.model
                      : 'gemini-4-hydrogen',
                }))
              }
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                config.provider === 'gemini'
                  ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Gemini Cloud API
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Server-managed Gemini models via @google/genai.
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({
                  ...prev,
                  provider: 'local-openai',
                  model:
                    prev.provider === 'local-openai'
                      ? prev.model
                      : 'qwen2.5-coder:7b',
                }))
              }
              className={`p-3.5 rounded-lg border text-left transition-colors ${
                config.provider === 'local-openai'
                  ? 'border-blue-600 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Local Model Server
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Ollama, LM Studio, or vLLM OpenAI-compatible endpoint.
              </div>
            </button>
          </div>

          {config.provider === 'gemini' ? (
            <div>
              <label className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                Gemini Model
              </label>
              <select
                value={config.model}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, model: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="gemini-4-hydrogen">
                  gemini-4-hydrogen (Balanced speed & quality)
                </option>
                <option value="gemini-3.1-flash-lite">
                  gemini-3.1-flash-lite (Lowest latency)
                </option>
              </select>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Local Endpoint URL
                </label>
                <input
                  type="url"
                  value={config.localEndpoint}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      localEndpoint: e.target.value,
                    }))
                  }
                  placeholder="http://localhost:11434/v1/chat/completions"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Local Model Name
                </label>
                <input
                  type="text"
                  value={config.model}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, model: e.target.value }))
                  }
                  placeholder="qwen2.5-coder:7b"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : 'Save provider'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
