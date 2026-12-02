'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

const N = 18;
type Pt = { x: number; y: number };

export default function SnakePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem('mugi-snake-best') || 0); } catch { return 0; } });
  const [state, setState] = useState<'ready' | 'playing' | 'over'>('ready');
  const gameRef = useRef<{ snake: Pt[]; dir: Pt; next: Pt; food: Pt; timer: ReturnType<typeof setInterval> | null }>({ snake: [{ x: 9, y: 9 }], dir: { x: 1, y: 0 }, next: { x: 1, y: 0 }, food: { x: 5, y: 5 }, timer: null });

  const draw = useCallback(() => {
    const cv = canvasRef.current; if (!cv) return;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    const cell = cv.width / N;
    ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#1c1c1c';
    for (let i = 1; i < N; i++) { ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, cv.height); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(cv.width, i * cell); ctx.stroke(); }
    const g = gameRef.current;
    ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.arc(g.food.x * cell + cell / 2, g.food.y * cell + cell / 2, cell * 0.36, 0, Math.PI * 2); ctx.fill();
    g.snake.forEach((p, i) => { ctx.fillStyle = i === 0 ? '#4ade80' : '#22c55e'; ctx.fillRect(p.x * cell + 1.5, p.y * cell + 1.5, cell - 3, cell - 3); });
  }, []);

  const placeFood = useCallback(() => {
    const g = gameRef.current;
    for (;;) { const f = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) }; if (!g.snake.some(p => p.x === f.x && p.y === f.y)) { g.food = f; return; } }
  }, []);

  const stop = useCallback(() => { const g = gameRef.current; if (g.timer) { clearInterval(g.timer); g.timer = null; } }, []);

  const start = useCallback(() => {
    stop();
    const g = gameRef.current;
    g.snake = [{ x: 9, y: 9 }, { x: 8, y: 9 }, { x: 7, y: 9 }]; g.dir = { x: 1, y: 0 }; g.next = { x: 1, y: 0 };
    placeFood(); setScore(0); setState('playing'); draw();
    g.timer = setInterval(() => {
      g.dir = g.next;
      const head = { x: g.snake[0].x + g.dir.x, y: g.snake[0].y + g.dir.y };
      if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N || g.snake.some(p => p.x === head.x && p.y === head.y)) {
        stop(); setState('over');
        setScore(s => { setBest(b => { const nb = Math.max(b, s); try { localStorage.setItem('mugi-snake-best', String(nb)); } catch {} return nb; }); return s; });
        return;
      }
      g.snake.unshift(head);
      if (head.x === g.food.x && head.y === g.food.y) { setScore(s => s + 1); placeFood(); } else g.snake.pop();
      draw();
    }, 130);
  }, [draw, placeFood, stop]);

  const turn = useCallback((x: number, y: number) => {
    const g = gameRef.current;
    if (g.dir.x === -x && g.dir.y === -y) return;
    g.next = { x, y };
  }, []);

  useEffect(() => { draw(); }, [draw]);
  useEffect(() => stop, [stop]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') { turn(0, -1); e.preventDefault(); }
      if (e.key === 'ArrowDown') { turn(0, 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { turn(-1, 0); e.preventDefault(); }
      if (e.key === 'ArrowRight') { turn(1, 0); e.preventDefault(); }
      if (e.key === ' ' && state !== 'playing') { start(); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn, start, state]);

  const btn = "rounded-xl bg-card px-4 py-3 text-lg active:bg-neutral-600";
  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">スネーク</h1>
        <span className="ml-auto text-sm text-neutral-400">スコア {score} ／ ベスト {best}</span>
      </div>
      <div className="relative mt-4">
        <canvas ref={canvasRef} width={360} height={360} className="w-full rounded-2xl border border-neutral-800" />
        {state !== 'playing' && (
          <div className="absolute inset-0 grid place-items-center rounded-2xl bg-black/60">
            <button onClick={start} className="rounded-full bg-wakame px-6 py-3 font-bold text-black">{state === 'over' ? `ゲームオーバー（${score}点）— もう一度` : 'スタート'}</button>
          </div>
        )}
      </div>
      <div className="mx-auto mt-4 grid w-44 grid-cols-3 gap-2">
        <span /><button className={btn} onClick={() => turn(0, -1)}>↑</button><span />
        <button className={btn} onClick={() => turn(-1, 0)}>←</button><button className={btn} onClick={() => turn(0, 1)}>↓</button><button className={btn} onClick={() => turn(1, 0)}>→</button>
      </div>
      <p className="mt-3 text-center text-xs text-neutral-500">矢印キーでも操作できます。壁と自分にぶつかると終わり。</p>
    </div>
  );
}
