'use client';
import { useState } from 'react';
import Link from 'next/link';

const RESULTS = [
  { label: '大吉', weight: 12, msg: '最高の一日。思い切って動くと吉。' },
  { label: '中吉', weight: 20, msg: 'いい流れ。コツコツ進めると実る。' },
  { label: '小吉', weight: 22, msg: '小さなラッキーがありそう。見逃さないで。' },
  { label: '吉', weight: 20, msg: '穏やかに良い日。いつも通りで大丈夫。' },
  { label: '末吉', weight: 14, msg: '後半から上向く。焦らないのがコツ。' },
  { label: '凶', weight: 9, msg: '今日は守りの日。無理せず早めに休もう。' },
  { label: '大凶', weight: 3, msg: 'レアを引き当てた。逆にここから上がるだけ。' },
];

export default function OmikujiPage() {
  const [result, setResult] = useState<(typeof RESULTS)[number] | null>(null);
  const [count, setCount] = useState(0);
  const [shaking, setShaking] = useState(false);
  const draw = () => {
    if (shaking) return;
    setShaking(true); setResult(null);
    setTimeout(() => {
      const total = RESULTS.reduce((s, r) => s + r.weight, 0);
      let x = Math.random() * total;
      for (const r of RESULTS) { x -= r.weight; if (x <= 0) { setResult(r); break; } }
      setCount(c => c + 1); setShaking(false);
    }, 600);
  };
  return (
    <div className="mx-auto max-w-md text-center">
      <div className="flex items-center gap-3 text-left">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">おみくじ</h1>
        {count > 0 && <span className="ml-auto text-sm text-neutral-400">今日 {count} 回目</span>}
      </div>
      <div className={`mt-8 inline-block text-8xl ${shaking ? 'animate-bounce' : ''}`}>🎋</div>
      {result && (
        <div className="mt-6 rounded-2xl bg-card p-6">
          <div className="text-5xl font-black text-wakame">{result.label}</div>
          <p className="mt-3 text-sm text-neutral-300">{result.msg}</p>
        </div>
      )}
      <button onClick={draw} className="mt-6 w-full rounded-full bg-wakame px-6 py-3.5 font-bold text-black disabled:opacity-50" disabled={shaking}>
        {shaking ? 'シャカシャカ…' : result ? 'もう一度引く' : 'おみくじを引く'}
      </button>
      <p className="mt-3 text-xs text-neutral-500">結果はランダムです。何回でも引き直せます。</p>
    </div>
  );
}
