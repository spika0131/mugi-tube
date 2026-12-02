import Link from 'next/link';

export default function Game2048Page() {
  return (
    <div className="mx-auto max-w-xl">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/tools" className="text-sm text-neutral-400 hover:text-wakame">← ツール一覧</Link>
        <h1 className="text-xl font-black">2048</h1>
        <a href="/2048/index.html" target="_blank" rel="noreferrer" className="ml-auto rounded-full bg-card px-3 py-1.5 text-xs text-neutral-300 hover:bg-neutral-700">別タブで大きく開く</a>
      </div>
      <p className="mt-2 text-sm text-neutral-400">矢印キー／スワイプでタイルを滑らせ、同じ数字を合体させて 2048 を作る定番パズル。ベストスコアは端末に保存されます。</p>
      <div className="mt-4 overflow-hidden rounded-2xl border border-neutral-800">
        <iframe src="/2048/index.html" title="2048" className="h-[760px] w-full bg-[#faf8ef]" />
      </div>
      <p className="mt-3 text-xs text-neutral-500">
        オリジナル：Gabriele Cirulli の 2048（MITライセンス、/2048/LICENSE.txt）。このサイト用にそのまま配置しています。
      </p>
    </div>
  );
}
