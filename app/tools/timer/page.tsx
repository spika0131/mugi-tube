'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};
const fmtSw = (ms: number) => {
  const t = Math.floor(ms / 10);
  const s = Math.floor(t / 100), m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(t % 100).padStart(2, '0')}`;
};

export default function TimerPage() {
  const [tab, setTab] = useState<'count' | 'stop'>('count');
  // カウントダウン
  const [mins, setMins] = useState('5');
  const [remain, setRemain] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const endRef = useRef(0);
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => {
      const r = endRef.current - Date.now();
      if (r <= 0) { setRemain(0); setRunning(false); try { new AudioContext().createOscillator().connect(new AudioContext().destination); } catch {} try { navigator.vibrate?.(300); } catch {} }
      else setRemain(r);
    }, 100);
    return () => clearInterval(iv);
  }, [running]);
  const startCount = () => { const m = Math.max(0, parseFloat(mins) || 0); endRef.current = Date.now() + m * 60000; setRemain(m * 60000); setRunning(true); };
  // ストップウォッチ
  const [swMs, setSwMs] = useState(0);
  const [swRun, setSwRun] = useState(false);
  const swStartRef = useRef(0);
  useEffect(() => {
    if (!swRun) return;
    const iv = setInterval(() => setSwMs(Date.now() - swStartRef.current), 31);
    return () => clearInterval(iv);
  }, [swRun]);

  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">タイマー</h1>
      </div>
      <div className="mt-4 flex gap-2">
        {([['count', 'カウントダウン'], ['stop', 'ストップウォッチ']] as const).map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm ${tab === t ? 'bg-wakame font-bold text-black' : 'bg-card text-neutral-300'}`}>{label}</button>
        ))}
      </div>
      {tab === 'count' ? (
        <div className="mt-4 rounded-2xl bg-card p-6 text-center">
          <div className="text-6xl font-black tabular-nums">{remain === null ? fmt((parseFloat(mins) || 0) * 60000) : fmt(remain)}</div>
          {remain === 0 && <p className="mt-2 font-bold text-wakame">時間です！</p>}
          <div className="mt-5 flex items-center justify-center gap-2">
            <input value={mins} onChange={e => { setMins(e.target.value); if (!running) setRemain(null); }} inputMode="decimal" className="w-20 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-center text-lg outline-none" aria-label="分" />
            <span className="text-neutral-400">分</span>
            {[1, 3, 5, 10].map(m => <button key={m} onClick={() => { setMins(String(m)); if (!running) setRemain(null); }} className="rounded-full bg-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-700">{m}分</button>)}
          </div>
          <div className="mt-5 flex justify-center gap-2">
            {!running ? <button onClick={startCount} className="rounded-full bg-wakame px-6 py-2.5 font-bold text-black">スタート</button>
              : <button onClick={() => setRunning(false)} className="rounded-full bg-neutral-700 px-6 py-2.5 font-bold">一時停止</button>}
            <button onClick={() => { setRunning(false); setRemain(null); }} className="rounded-full bg-card px-6 py-2.5 ring-1 ring-neutral-700">リセット</button>
          </div>
          {running === false && remain !== null && remain > 0 && <button onClick={() => { endRef.current = Date.now() + remain; setRunning(true); }} className="mt-3 rounded-full bg-neutral-700 px-6 py-2">再開</button>}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl bg-card p-6 text-center">
          <div className="text-6xl font-black tabular-nums">{fmtSw(swMs)}</div>
          <div className="mt-5 flex justify-center gap-2">
            {!swRun ? <button onClick={() => { swStartRef.current = Date.now() - swMs; setSwRun(true); }} className="rounded-full bg-wakame px-6 py-2.5 font-bold text-black">{swMs ? '再開' : 'スタート'}</button>
              : <button onClick={() => setSwRun(false)} className="rounded-full bg-neutral-700 px-6 py-2.5 font-bold">ストップ</button>}
            <button onClick={() => { setSwRun(false); setSwMs(0); }} className="rounded-full bg-card px-6 py-2.5 ring-1 ring-neutral-700">リセット</button>
          </div>
        </div>
      )}
    </div>
  );
}
