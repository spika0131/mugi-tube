'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

type Note = { id: string; title: string; body: string; at: number };
const KEY = 'mugi-memo-notes';
function load(): Note[] { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }

export default function MemoPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  useEffect(() => { const n = load(); setNotes(n); if (n[0]) setCurrentId(n[0].id); }, []);
  const save = (next: Note[]) => { setNotes(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {} };
  const current = notes.find(n => n.id === currentId) || null;
  const create = () => { const n: Note = { id: `n${Date.now()}`, title: '', body: '', at: Date.now() }; save([n, ...notes]); setCurrentId(n.id); };
  const update = (patch: Partial<Note>) => { if (!current) return; save(notes.map(n => (n.id === current.id ? { ...n, ...patch, at: Date.now() } : n))); };
  const remove = () => { if (!current) return; const next = notes.filter(n => n.id !== current.id); save(next); setCurrentId(next[0]?.id || null); };

  return (
    <div>
      <div className="flex items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">メモ帳</h1>
        <span className="text-xs text-neutral-500">この端末の中だけに自動保存（サーバーには送りません）</span>
        <button onClick={create} className="ml-auto rounded-full bg-wakame px-4 py-1.5 text-sm font-bold text-black">＋ 新規メモ</button>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-[240px_1fr]">
        <aside className="space-y-2">
          {notes.length === 0 && <p className="text-sm text-neutral-500">メモがありません。「新規メモ」から作れます。</p>}
          {notes.map(n => (
            <button key={n.id} onClick={() => setCurrentId(n.id)} className={`block w-full rounded-xl p-3 text-left ${n.id === currentId ? 'bg-neutral-700' : 'bg-card hover:bg-neutral-700/60'}`}>
              <div className="truncate text-sm font-bold">{n.title || n.body.split('\n')[0] || '無題'}</div>
              <div className="mt-0.5 text-xs text-neutral-500">{new Date(n.at).toLocaleString('ja-JP')}</div>
            </button>
          ))}
        </aside>
        {current ? (
          <div className="rounded-2xl bg-card p-4">
            <input value={current.title} onChange={e => update({ title: e.target.value })} placeholder="タイトル" className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 font-bold outline-none" />
            <textarea value={current.body} onChange={e => update({ body: e.target.value })} placeholder="本文" rows={14} className="mt-3 w-full resize-y rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 leading-relaxed outline-none" />
            <div className="mt-2 flex items-center justify-between text-xs text-neutral-500">
              <span>{current.body.length}文字</span>
              <button onClick={remove} className="rounded-full bg-red-950 px-3 py-1.5 text-red-300 hover:bg-red-900">このメモを削除</button>
            </div>
          </div>
        ) : <div className="rounded-2xl bg-card p-6 text-sm text-neutral-400">左の「新規メモ」から始められます。</div>}
      </div>
    </div>
  );
}
