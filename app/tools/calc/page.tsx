'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

function evaluate(expr: string): string {
  const cleaned = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[0-9+\-*/.()\s%]+$/.test(cleaned)) return 'エラー';
  try {
    const v = Function(`"use strict"; return (${cleaned.replace(/%/g, '/100')})`)();
    if (typeof v !== 'number' || !isFinite(v)) return 'エラー';
    return String(Math.round(v * 1e10) / 1e10);
  } catch { return 'エラー'; }
}

export default function CalcPage() {
  const [expr, setExpr] = useState('');
  const [justEval, setJustEval] = useState(false);
  const press = (k: string) => {
    if (k === 'C') { setExpr(''); setJustEval(false); return; }
    if (k === '⌫') { setExpr(e => e.slice(0, -1)); return; }
    if (k === '=') { setExpr(e => evaluate(e)); setJustEval(true); return; }
    setExpr(e => (justEval && /[0-9.]/.test(k) ? k : e + k));
    setJustEval(false);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9+\-*/.()%]$/.test(e.key)) press(e.key);
      else if (e.key === 'Enter' || e.key === '=') { press('='); e.preventDefault(); }
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Escape') press('C');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const keys = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '='];
  return (
    <div className="mx-auto max-w-xs">
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">電卓</h1>
      </div>
      <div className="mt-4 rounded-2xl bg-card p-4">
        <div className="min-h-[3.5rem] break-all rounded-xl bg-black/50 px-3 py-2 text-right text-3xl font-bold">{expr || '0'}</div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {keys.map(k => (
            <button key={k} onClick={() => press(k)} className={`rounded-xl px-2 py-3 text-lg font-bold ${k === '=' ? 'col-span-2 bg-wakame text-black' : 'bg-neutral-800 hover:bg-neutral-700'} ${k === '0' ? 'col-span-2' : ''}`}>{k}</button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-neutral-500">キーボードでも打てます（Enterで計算）。</p>
    </div>
  );
}
