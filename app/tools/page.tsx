import Link from 'next/link';

const SECTIONS: { title: string; note: string; tools: { href: string; name: string; desc: string; icon: string }[] }[] = [
  {
    title: 'AI',
    note: 'Google Gemini とチャット。APIキー（無料発行可）を端末内に保存して使います。',
    tools: [
      { href: '/tools/ai', name: 'むぎAI', desc: 'Gemini とストリーミングで会話できるチャット（モデル切替つき）', icon: '✦' },
    ],
  },
  {
    title: 'プロキシ',
    note: 'ブラウザの中で動くWebブラウザ。通信はWispサーバー経由。',
    tools: [
      { href: '/tools/proxy', name: 'GUSTブラウザ', desc: 'タブ・ブックマーク・広告ブロック付きのフルブラウザ（GUST）', icon: '🌐' },
    ],
  },
  {
    title: 'ゲーム',
    note: '通信不要。そのまま遊べる内蔵ゲーム。',
    tools: [
      { href: '/tools/2048', name: '2048', desc: 'タイルを滑らせて数字を合体させる定番パズル', icon: '🔢' },
      { href: '/tools/snake', name: 'スネーク', desc: 'エサを食べて長くなる定番ゲーム。矢印キー／ボタン操作', icon: '🐍' },
      { href: '/tools/memory', name: '神経衰弱', desc: 'カードをめくってペアをそろえる記憶ゲーム', icon: '🃏' },
    ],
  },
  {
    title: '便利ツール',
    note: 'サッと使える小物。データはこの端末の中だけに保存。',
    tools: [
      { href: '/tools/calc', name: '電卓', desc: '四則演算＋パーセント。キーボード入力対応', icon: '🧮' },
      { href: '/tools/timer', name: 'タイマー', desc: 'カウントダウンとストップウォッチ', icon: '⏱️' },
      { href: '/tools/memo', name: 'メモ帳', desc: '自動保存されるシンプルなメモ（端末内に保存）', icon: '📝' },
    ],
  },
  {
    title: '暇つぶし',
    note: 'なんとなく押したくなるやつ。',
    tools: [
      { href: '/tools/omikuji', name: 'おみくじ', desc: '今日の運勢を引く。それだけ', icon: '🎋' },
      { href: '/tools/roulette', name: 'ルーレット', desc: '項目を入れて回すだけ。決められないときに', icon: '🎡' },
    ],
  },
];

export default function ToolsPage() {
  return (
    <div>
      <h1 className="text-2xl font-black">ツール</h1>
      <p className="mt-1 text-sm text-neutral-400">動画の合間に使える小物置き場。ゲームと便利ツールは通信なしで動きます。</p>
      {SECTIONS.map(sec => (
        <section key={sec.title} className="mt-8">
          <h2 className="font-bold">{sec.title}</h2>
          <p className="mt-0.5 text-xs text-neutral-500">{sec.note}</p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sec.tools.map(t => (
              <Link key={t.href} href={t.href} className="group rounded-2xl bg-card p-4 transition hover:bg-neutral-700/60">
                <div className="text-2xl">{t.icon}</div>
                <div className="mt-2 font-bold group-hover:text-wakame">{t.name}</div>
                <div className="mt-1 text-sm text-neutral-400">{t.desc}</div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
