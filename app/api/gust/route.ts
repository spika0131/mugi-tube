import { NextResponse } from 'next/server';

// GUST（単一HTMLのWebプロキシ、AGPL-3.0 / Nautilus Labs）を自前オリジンで配信する。
// 本体HTMLは約3.9MBあり GitHub へのスナップショット push の上限を超えるため、
// リポジトリには入れず、サーバー側で jsDelivr の GitHub ミラーから取得して配る。
// 学校側のブラウザから見れば通信先はこのサイトのドメインだけになる。
// 接続部品（epoxy / iso-639-1）は public/gust/assets/ に同一オリジンで配置済みの
// ローカル版を指すよう、HTML内のCDN URLを書き換えてから返す。
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const SOURCES = [
  'https://cdn.jsdelivr.net/gh/nautilus-os/GUST@main/index.html',
  'https://raw.githubusercontent.com/nautilus-os/GUST/main/index.html',
];
const REWRITES: [string, string][] = [
  ['https://cdn.jsdelivr.net/npm/@mercuryworkshop/epoxy-tls@2.1.19-1/full/epoxy-bundled.js', '/gust/assets/epoxy-bundled.js'],
  ['https://cdn.jsdelivr.net/npm/iso-639-1@2.1.11/build/index.js', '/gust/assets/iso-639-1.js'],
];

const __g = globalThis as any;
async function getGustHtml(): Promise<string> {
  const cached = __g.__mugiGust as { at: number; html: string } | undefined;
  if (cached && Date.now() - cached.at < 3_600_000) return cached.html;
  let lastErr: any = null;
  for (const url of SOURCES) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 30000);
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' }).finally(() => clearTimeout(t));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let html = await res.text();
      if (!html.includes('GUST')) throw new Error('unexpected content');
      for (const [from, to] of REWRITES) html = html.split(from).join(to);
      __g.__mugiGust = { at: Date.now(), html };
      return html;
    } catch (e) { lastErr = e; }
  }
  if (cached) return cached.html; // 取得に失敗したら古いキャッシュでも返す
  throw lastErr || new Error('gust fetch failed');
}

export async function GET() {
  try {
    const html = await getGustHtml();
    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    });
  } catch (e: any) {
    return new NextResponse(`<!doctype html><meta charset="utf-8"><body style="background:#0a0a0a;color:#ddd;font-family:sans-serif;padding:2rem">GUST本体の取得に失敗しました。しばらく待って再読み込みしてください。<br><small>${String(e?.message || e)}</small></body>`, {
      status: 502, headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}
