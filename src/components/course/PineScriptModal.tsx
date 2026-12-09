import React, { useState } from 'react';
import { Check, Code2, Copy, X } from 'lucide-react';
import {
  PINE_SCRIPT_DESCRIPTION,
  PINE_SCRIPT_TITLE,
  PINE_SCRIPT_USAGE_STEPS,
  PINE_SCRIPT_V5,
} from '../../engine/pineScriptTemplate';

interface PineScriptModalProps {
  open: boolean;
  onClose: () => void;
}

export const PineScriptModal: React.FC<PineScriptModalProps> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(PINE_SCRIPT_V5);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0e1522] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4.5 w-4.5 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold">{PINE_SCRIPT_TITLE}</h3>
              <p className="text-[11px] text-slate-400">{PINE_SCRIPT_DESCRIPTION}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-800 bg-[#0b101b] px-4 py-2.5 text-[11px] text-slate-300">
          <div className="font-semibold text-cyan-300">使用步骤（TradingView / DegenView 通用）：</div>
          <ol className="mt-1 list-inside list-decimal space-y-0.5 text-slate-400">
            {PINE_SCRIPT_USAGE_STEPS.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>

        <div className="flex-1 overflow-auto bg-[#090d16] p-4">
          <pre className="whitespace-pre font-mono text-[11px] leading-relaxed text-emerald-300/95">
            {PINE_SCRIPT_V5}
          </pre>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800 px-4 py-3">
          <span className="text-[11px] text-slate-400">
            开源免费 · 参数与本看板 ta_config.json 100% 同步
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-cyan-500"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? '已复制 Pine 脚本！' : '一键复制全部代码'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
