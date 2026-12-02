'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';

const COLORS = ['#4ade80', '#60a5fa', '#f472b6', '#facc15', '#a78bfa', '#fb923c', '#2dd4bf', '#f87171'];

export default function RoulettePage() {
  const [text, setText] = useState('ラーメン\n寿司\nカレー\nパスタ');
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState('');
  const angleRef = useRef(0);
  const items = text.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 12);

  const spin = () => {
    if (spinning || items.length < 2) return;
    setSpinning(true); setWinner('');
    const target = angleRef.current + 360 * 6 + Math.random() * 360;
    const start = angleRef.current; const t0 = performance.now(); const dur = 3600;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 4);
      const a = start + (target - start) * eased;
      angleRef.current = a; setAngle(a);
      if (p < 1) requestAnimationFrame(tick);
      else {
        setSpinning(false);
        const seg = 360 / items.length;
        const normalized = ((360 - (a % 360)) % 360 + 360) % 360;
        setWinner(items[Math.floor(normalized / seg) % items.length]);
      }
    };
    requestAnimationFrame(tick);
  };

  const seg = items.length ? 360 / items.length : 360;
  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">ルーレット</h1>
      </div>
      <div className="relative mx-auto mt-6 h-64 w-64">
        <div className="absolute left-1/2 top-[-10px] z-10 -translate-x-1/2 text-2xl">▼</div>
        <svg viewBox="0 0 200 200" className="h-full w-full" style={{ transform: `rotate(${angle}deg)` }}>
          {items.map((it, i) => {
            const a0 = (i * seg * Math.PI) / 180, a1 = ((i + 1) * seg * Math.PI) / 180;
            const x0 = 100 + 98 * Math.sin(a0), y0 = 100 - 98 * Math.cos(a0);
            const x1 = 100 + 98 * Math.sin(a1), y1 = 100 - 98 * Math.cos(a1);
            const large = seg > 180 ? 1 : 0;
            const mid = ((i + 0.5) * seg * Math.PI) / 180;
            const tx = 100 + 62 * Math.sin(mid), ty = 100 - 62 * Math.cos(mid);
            return (
              <g key={i}>
                <path d={`M100 100 L${x0} ${y0} A98 98 0 ${large} 1 ${x1} ${y1} Z`} fill={COLORS[i % COLORS.length]} stroke="#0a0a0a" strokeWidth="1.5" />
                <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="bold" fill="#111" transform={`rotate(${(i + 0.5) * seg} ${tx} ${ty})`}>{it.slice(0, 6)}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {winner && <p className="mt-4 text-center text-xl font-black text-wakame">🎉 {winner}</p>}
      <button onClick={spin} disabled={spinning || items.length < 2} className="mt-4 w-full rounded-full bg-wakame px-6 py-3 font-bold text-black disabled:opacity-50">{spinning ? '回転中…' : '回す'}</button>
      <label className="mt-5 block text-sm text-neutral-400">項目（1行に1つ、最大12個）</label>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={5} className="mt-1 w-full rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 outline-none" />
    </div>
  );
}
