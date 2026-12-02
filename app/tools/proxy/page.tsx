'use client';
import { useState } from 'react';
import Link from 'next/link';

export default function ProxyToolPage() {
  const [started, setStarted] = useState(false);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">GUSTブラウザ</h1>
        <a href="/gust/index.html" target="_blank" rel="noreferrer" className="rounded-full bg-card px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-700">別タブで大きく開く</a>
      </div>
      <p className="mt-2 text-sm text-neutral-400">
        ブラウザの中で動くWebブラウザです。通信はWispサーバー経由で、選べる中継サーバーが複数内蔵されています（開けないときはGUST内の設定から接続先を切り替えてみてください）。
      </p>
      {!started ? (
        <button onClick={() => setStarted(true)} className="mt-4 w-full rounded-2xl bg-wakame px-4 py-6 text-base font-bold text-black">
          ブラウザを起動する
        </button>
      ) : (
        <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-800 bg-black">
          <iframe src="/gust/index.html" title="GUSTブラウザ" className="h-[78vh] w-full" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads" />
        </div>
      )}
      <p className="mt-3 text-xs leading-relaxed text-neutral-500">
        GUST は Nautilus Labs のオープンソース（AGPL-3.0）です：
        <a href="https://github.com/nautilus-os/GUST" target="_blank" rel="noreferrer" className="underline hover:text-neutral-300">github.com/nautilus-os/GUST</a>
        （このサイトでは接続部品の一部を同一ドメインから読むよう改変して配置しています。ライセンス全文は /gust/LICENSE.txt）
        プロキシ経由の先で入力したパスワード等の扱いは、通常のWebプロキシと同じく中継サーバーの運営者に依存します。個人情報の入力は慎重に。
      </p>
    </div>
  );
}
