'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

type Msg = { role: 'user' | 'model'; text: string };
type ModelOpt = { id: string; label: string; note: string };
// 2026-12時点：2.5系は新規キーで利用不可（2.5 Flashは3.5 Flash-Liteへ誘導される）、2.0系は終了済み。
// 設定の「使えるモデルを取得」で自分のキーで使える一覧に更新できる。
const FALLBACK_MODELS: ModelOpt[] = [
  { id: 'gemini-3.5-flash-lite', label: '3.5 Flash-Lite', note: '高速・軽量。新規キーでも確実に使える' },
  { id: 'gemini-3.8-flash', label: '3.8 Flash', note: '最新・高性能' },
  { id: 'gemini-3.5-flash', label: '3.5 Flash', note: 'バランス型' },
];
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const KEY_LS = 'mugi-ai-gemini-key';
const MODEL_LS = 'mugi-ai-model';
const MODELS_LS = 'mugi-ai-models';
const SYSTEM_LS = 'mugi-ai-system';
const CHAT_LS = 'mugi-ai-chat';
const SUGGESTIONS = ['短い物語を書いて', '献立を3つ考えて', '英語の勉強法を教えて', 'なぞなぞを出して'];

/** 軽量Markdown描画（コードフェンス・見出し・箇条書き・太字・インラインコード） */
function renderRich(text: string) {
  const blocks = text.split(/```/);
  return blocks.map((block, bi) => {
    if (bi % 2 === 1) {
      const body = block.replace(/^[a-zA-Z0-9_-]*\n/, '');
      return <pre key={bi} className="my-2 overflow-x-auto rounded-xl bg-black/70 p-3 font-mono text-[13px] leading-relaxed text-green-200">{body}</pre>;
    }
    return (
      <div key={bi}>
        {block.split('\n').map((line, li) => {
          const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, pi) =>
            part.startsWith('**') ? <strong key={pi} className="font-bold text-white">{part.slice(2, -2)}</strong>
            : part.startsWith('`') ? <code key={pi} className="rounded bg-white/10 px-1 py-0.5 font-mono text-[13px] text-green-200">{part.slice(1, -1)}</code>
            : <span key={pi}>{part}</span>);
          if (/^#{1,3}\s/.test(line)) return <p key={li} className="mt-2 font-bold text-white">{inline(line.replace(/^#{1,3}\s/, ''))}</p>;
          if (/^\s*[-*・]\s/.test(line)) return <p key={li} className="pl-4 -indent-2">・{inline(line.replace(/^\s*[-*・]\s/, ''))}</p>;
          if (/^\s*\d+[.、]\s/.test(line)) return <p key={li} className="pl-4 -indent-3">{inline(line)}</p>;
          return line.trim() === '' ? <div key={li} className="h-2" /> : <p key={li}>{inline(line)}</p>;
        })}
      </div>
    );
  });
}

export default function AiPage() {
  const [apiKey, setApiKey] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [modelOptions, setModelOptions] = useState<ModelOpt[]>(FALLBACK_MODELS);
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [modelMsg, setModelMsg] = useState('');
  const [system, setSystem] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setApiKey(localStorage.getItem(KEY_LS) || '');
      let opts = FALLBACK_MODELS;
      try { const saved = JSON.parse(localStorage.getItem(MODELS_LS) || 'null'); if (Array.isArray(saved) && saved.length) opts = saved; } catch {}
      setModelOptions(opts);
      const savedModel = localStorage.getItem(MODEL_LS) || '';
      // 保存済みモデルが今の一覧に無ければ（廃止モデル等）デフォルトへ戻す
      setModel(opts.some(o => o.id === savedModel) ? savedModel : (opts.some(o => o.id === DEFAULT_MODEL) ? DEFAULT_MODEL : opts[0].id));
      setSystem(localStorage.getItem(SYSTEM_LS) || '');
      setMsgs(JSON.parse(localStorage.getItem(CHAT_LS) || '[]'));
    } catch {}
  }, []);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }); }, [msgs, busy]);
  const persist = (next: Msg[]) => { setMsgs(next); try { localStorage.setItem(CHAT_LS, JSON.stringify(next.slice(-60))); } catch {} };

  const saveKey = () => { const k = keyInput.trim(); if (!k) return; setApiKey(k); try { localStorage.setItem(KEY_LS, k); } catch {} setKeyInput(''); setError(''); };
  const clearKey = () => { setApiKey(''); try { localStorage.removeItem(KEY_LS); } catch {} };

  const fetchModels = async () => {
    if (!apiKey) return;
    setModelMsg('取得中…');
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', { headers: { 'x-goog-api-key': apiKey } });
      if (!res.ok) { let m = `HTTP ${res.status}`; try { const j = await res.json(); m = j?.error?.message || m; } catch {} throw new Error(m); }
      const j = await res.json();
      const EXCLUDE = ['image', 'embedding', 'veo', 'lyria', 'tts', 'aqa', 'robotics', 'computer-use', 'deep-research'];
      const opts: ModelOpt[] = (j.models || [])
        .filter((m: any) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m: any) => ({ id: String(m.name || '').replace(/^models\//, ''), label: String(m.displayName || m.name || '').replace(/^Gemini\s*/, ''), note: '' }))
        .filter((o: ModelOpt) => o.id.startsWith('gemini-') && !EXCLUDE.some(x => o.id.includes(x)));
      if (!opts.length) throw new Error('会話に使えるモデルが見つかりませんでした');
      setModelOptions(opts);
      try { localStorage.setItem(MODELS_LS, JSON.stringify(opts)); } catch {}
      if (!opts.some(o => o.id === model)) { setModel(opts[0].id); try { localStorage.setItem(MODEL_LS, opts[0].id); } catch {} }
      setModelMsg(`${opts.length}件のモデルが使えます`);
    } catch (e: any) { setModelMsg(`取得失敗：${e?.message || e}`); }
  };

  const send = async (preset?: string) => {
    const text = (preset ?? input).trim();
    if (!text || busy || !apiKey) return;
    setInput(''); setError('');
    const history = [...msgs, { role: 'user' as const, text }];
    persist(history);
    setBusy(true);
    const ctrl = new AbortController(); abortRef.current = ctrl;
    let acc = '';
    const pushPartial = () => persist([...history, { role: 'model', text: acc }]);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          ...(system.trim() ? { systemInstruction: { parts: [{ text: system.trim() }] } } : {}),
          contents: history.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
          generationConfig: { temperature: 0.8, maxOutputTokens: 4096 },
        }),
      });
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try { const j = await res.json(); msg = j?.error?.message || msg; } catch {}
        throw new Error(msg);
      }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const j = JSON.parse(line.slice(6));
            const t = (j?.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
            if (t) { acc += t; pushPartial(); }
          } catch {}
        }
      }
      if (!acc) throw new Error('応答が空でした。モデルやキーを確認してください。');
      persist([...history, { role: 'model', text: acc }]);
    } catch (e: any) {
      if (e?.name === 'AbortError') { if (acc) persist([...history, { role: 'model', text: acc }]); }
      else setError(e?.message || '通信に失敗しました');
    } finally { setBusy(false); abortRef.current = null; }
  };

  const gradText = 'bg-gradient-to-r from-green-300 via-emerald-200 to-violet-300 bg-clip-text text-transparent';
  const gradBg = 'bg-gradient-to-br from-green-400 via-emerald-500 to-violet-500';

  return (
    <div className="mx-auto flex h-[calc(100dvh-170px)] max-w-3xl flex-col">
      {/* ヘッダー */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <div className="flex items-center gap-2.5">
          <div className={`grid h-9 w-9 place-items-center rounded-xl ${gradBg} text-lg font-black text-white shadow-lg shadow-emerald-500/20`}>✦</div>
          <div>
            <h1 className={`text-xl font-black leading-none tracking-tight ${gradText}`}>むぎAI</h1>
            <p className="mt-0.5 text-[11px] text-neutral-500">powered by Google Gemini</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <select value={model} onChange={e => { setModel(e.target.value); try { localStorage.setItem(MODEL_LS, e.target.value); } catch {} }} className="max-w-[11rem] rounded-full bg-card px-3 py-1.5 text-xs text-neutral-200 ring-1 ring-neutral-800 outline-none" aria-label="モデル">
            {modelOptions.map(m => <option key={m.id} value={m.id} className="bg-neutral-900">{m.label}</option>)}
          </select>
          <button onClick={() => setShowSettings(s => !s)} className={`rounded-full px-3 py-1.5 text-xs ring-1 ${showSettings ? 'bg-neutral-700 ring-neutral-600' : 'bg-card ring-neutral-800 hover:bg-neutral-800'}`}>⚙ 設定</button>
          {msgs.length > 0 && <button onClick={() => persist([])} className="rounded-full bg-card px-3 py-1.5 text-xs ring-1 ring-neutral-800 hover:bg-neutral-800">新しいチャット</button>}
        </div>
      </div>

      {/* 設定パネル */}
      {showSettings && (
        <div className="mt-3 space-y-3 rounded-2xl border border-neutral-800 bg-card/80 p-4 backdrop-blur">
          <div>
            <label className="text-xs font-bold text-neutral-300">Gemini APIキー（この端末の中だけに保存。サーバーには送りません）</label>
            {apiKey ? (
              <div className="mt-1.5 flex items-center gap-2">
                <span className="rounded-lg bg-black/50 px-3 py-2 font-mono text-xs text-green-300">••••••••{apiKey.slice(-4)}（保存済み）</span>
                <button onClick={clearKey} className="rounded-full bg-red-950 px-3 py-1.5 text-xs text-red-300 hover:bg-red-900">削除</button>
              </div>
            ) : (
              <div className="mt-1.5 flex gap-2">
                <input value={keyInput} onChange={e => setKeyInput(e.target.value)} type="password" placeholder="AIza..." className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 font-mono text-sm outline-none" />
                <button onClick={saveKey} className={`rounded-full px-4 py-2 text-sm font-bold text-white ${gradBg}`}>保存</button>
              </div>
            )}
            <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500">キーは <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline hover:text-neutral-300">Google AI Studio</a> で無料で作れます。通信はこのブラウザからGoogleへ直接行きます。</p>
          </div>
          <div>
            <label className="text-xs font-bold text-neutral-300">モデル一覧</label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <button onClick={fetchModels} disabled={!apiKey} className="rounded-full bg-neutral-800 px-4 py-2 text-xs font-bold hover:bg-neutral-700 disabled:opacity-40">このキーで使えるモデルを取得</button>
              {modelMsg && <span className="text-xs text-neutral-400">{modelMsg}</span>}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500">Google側のモデル入れ替えで「このモデルは使えません」と出たら、これを押すと今使える一覧に更新されます。現在：{modelOptions.find(m => m.id === model)?.label || model}</p>
          </div>
          <div>
            <label className="text-xs font-bold text-neutral-300">システムプロンプト（AIへの前提指示・任意）</label>
            <textarea value={system} onChange={e => { setSystem(e.target.value); try { localStorage.setItem(SYSTEM_LS, e.target.value); } catch {} }} rows={2} placeholder="例：関西弁で、短く、絵文字多めで答えて" className="mt-1.5 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm outline-none" />
          </div>
        </div>
      )}

      {/* 会話エリア */}
      <div ref={scrollRef} className="relative mt-3 min-h-0 flex-1 overflow-y-auto rounded-3xl border border-neutral-800/80 bg-[radial-gradient(1200px_500px_at_50%_-10%,rgba(52,211,153,0.08),transparent),radial-gradient(800px_400px_at_90%_110%,rgba(167,139,250,0.07),transparent)] bg-neutral-950/60 p-4 sm:p-5">
        {!apiKey ? (
          <div className="grid h-full place-items-center">
            <div className="max-w-sm text-center">
              <div className={`mx-auto grid h-16 w-16 place-items-center rounded-3xl ${gradBg} text-3xl text-white shadow-xl shadow-emerald-500/25`}>✦</div>
              <h2 className="mt-4 text-lg font-black">使うにはGeminiのAPIキーが必要です</h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-400">Google AI Studioで無料で発行できます。キーはこの端末の中だけに保存され、むぎTubeのサーバーには送られません。</p>
              <div className="mt-4 flex gap-2">
                <input value={keyInput} onChange={e => setKeyInput(e.target.value)} type="password" placeholder="APIキーを貼り付け" className="min-w-0 flex-1 rounded-full border border-neutral-700 bg-neutral-900 px-4 py-2.5 font-mono text-sm outline-none" />
                <button onClick={saveKey} className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-bold text-white ${gradBg}`}>始める</button>
              </div>
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs text-neutral-400 underline hover:text-neutral-200">キーを作る（Google AI Studio）→</a>
            </div>
          </div>
        ) : msgs.length === 0 ? (
          <div className="grid h-full place-items-center">
            <div className="text-center">
              <p className={`text-3xl font-black tracking-tight ${gradText}`}>何を聞く？</p>
              <p className="mt-2 text-sm text-neutral-500">{modelOptions.find(m => m.id === model)?.label || model} が答えます</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map(s => <button key={s} onClick={() => send(s)} className="rounded-full bg-card px-4 py-2 text-sm text-neutral-300 ring-1 ring-neutral-800 transition hover:bg-neutral-800 hover:text-white">{s}</button>)}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {msgs.map((m, i) => m.role === 'user' ? (
              <div key={i} className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-md bg-wakame px-4 py-2.5 text-[15px] leading-relaxed text-black">{m.text}</div>
              </div>
            ) : (
              <div key={i} className="flex gap-2.5">
                <div className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg ${gradBg} text-xs font-black text-white`}>✦</div>
                <div className="min-w-0 max-w-[92%] text-[15px] leading-relaxed text-neutral-200">
                  {renderRich(m.text)}
                  {busy && i === msgs.length - 1 && <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-emerald-300 align-middle" />}
                </div>
              </div>
            ))}
            {busy && msgs[msgs.length - 1]?.role === 'user' && <p className="pl-10 text-sm text-neutral-500"><span className="animate-pulse">考え中…</span></p>}
          </div>
        )}
      </div>

      {error && <div className="mt-2 rounded-xl border border-red-900 bg-red-950/50 px-4 py-2.5 text-sm text-red-200">{error}</div>}

      {/* 入力ドック */}
      <div className="mt-3 flex items-end gap-2 rounded-3xl border border-neutral-800 bg-card/90 p-2 backdrop-blur">
        <textarea value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} rows={1} placeholder={apiKey ? 'メッセージを入力（Enterで送信）' : '先にAPIキーを設定してください'} disabled={!apiKey} className="max-h-36 min-h-[2.75rem] min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-neutral-500 disabled:opacity-50" />
        {busy ? (
          <button onClick={() => abortRef.current?.abort()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-neutral-700 text-white" title="停止">■</button>
        ) : (
          <button onClick={() => send()} disabled={!apiKey || !input.trim()} className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg text-white shadow-lg shadow-emerald-500/20 transition disabled:opacity-30 ${gradBg}`} title="送信">↑</button>
        )}
      </div>
      <p className="mt-2 text-center text-[11px] text-neutral-600">AIの回答は正確でないことがあります。会話はこの端末の中にだけ保存されます。</p>
    </div>
  );
}
