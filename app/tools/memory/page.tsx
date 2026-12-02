'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';

const EMOJIS = ['🍎', '🍇', '🍊', '🍓', '🍑', '🥝', '🍉', '🍒'];
type Card = { id: number; emoji: string; open: boolean; done: boolean };

function shuffled(): Card[] {
  const arr = [...EMOJIS, ...EMOJIS].map((emoji, i) => ({ id: i, emoji, open: false, done: false }));
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export default function MemoryPage() {
  const [cards, setCards] = useState<Card[]>(shuffled);
  const [picks, setPicks] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [lock, setLock] = useState(false);
  const doneCount = useMemo(() => cards.filter(c => c.done).length / 2, [cards]);
  const cleared = doneCount === EMOJIS.length;

  const flip = (idx: number) => {
    if (lock || cards[idx].open || cards[idx].done) return;
    const next = cards.map((c, i) => (i === idx ? { ...c, open: true } : c));
    const np = [...picks, idx];
    setCards(next); setPicks(np);
    if (np.length === 2) {
      setMoves(m => m + 1);
      const [a, b] = np;
      if (next[a].emoji === next[b].emoji) {
        setCards(next.map((c, i) => (i === a || i === b ? { ...c, done: true } : c)));
        setPicks([]);
      } else {
        setLock(true);
        setTimeout(() => { setCards(next.map((c, i) => (i === a || i === b ? { ...c, open: false } : c))); setPicks([]); setLock(false); }, 750);
      }
    }
  };
  const reset = () => { setCards(shuffled()); setPicks([]); setMoves(0); setLock(false); };

  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">神経衰弱</h1>
        <span className="ml-auto text-sm text-neutral-400">{moves}手 ／ {doneCount}/{EMOJIS.length}ペア</span>
      </div>
      {cleared && <div className="mt-4 rounded-2xl border border-green-900 bg-green-950/50 p-4 text-center text-sm text-green-200">全ペアそろった！ {moves}手でクリア。</div>}
      <div className="mt-4 grid grid-cols-4 gap-2">
        {cards.map((c, i) => (
          <button key={c.id} onClick={() => flip(i)} className={`aspect-square rounded-2xl text-3xl transition ${c.done ? 'bg-green-900/50' : c.open ? 'bg-neutral-700' : 'bg-card hover:bg-neutral-700'}`}>
            {c.open || c.done ? c.emoji : '？'}
          </button>
        ))}
      </div>
      <button onClick={reset} className="mt-4 w-full rounded-full bg-card px-4 py-2.5 text-sm hover:bg-neutral-700">シャッフルして最初から</button>
    </div>
  );
}
