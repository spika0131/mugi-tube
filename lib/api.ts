import { ApiEndpoint, AudioOption, ChannelInfo, PlayerData, SearchResponse, Video, VideoFormat, CaptionTrack, DEFAULT_INVIDIOUS, defaultEndpoints } from './types';

// 注意: Next.js のサーバーではこのモジュールが複数コピー読み込まれることがあり、
// モジュールスコープの Map がリクエスト間で共有されない（実測で確認）。
// そのため可変の共有状態はすべて globalThis に置き、プロセス内で1つに統一する。
const __g = globalThis as any;
const cache: Map<string, { at: number; ttl: number; data: any }> = __g.__mugiCache || (__g.__mugiCache = new Map());
function getCached<T>(key: string): T | null {
  const e = cache.get(key); if (!e) return null;
  if (Date.now() - e.at > e.ttl) { cache.delete(key); return null; }
  return e.data as T;
}
function setCached(key: string, data: any, ttl = 120_000) { if (cache.size > 500) cache.clear(); cache.set(key, { at: Date.now(), ttl, data }); }

export async function fetchJson(url: string, timeoutMs = 8000): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Accept-Language: ja を付け、インスタンス側がロケールを選べる場面では日本語を要求する。
    // 付けないとインスタンスの所在地ロケールでタイトルや相対時刻が返り、
    // 「たまに英語（外国語）仕様になる」原因になる（実測: publishedText がアラビア語）。
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'Accept-Language': 'ja', 'User-Agent': 'mugi-tube/0.1' }, cache: 'no-store' });
    if (!res.ok) {
      // ステータスと Retry-After、エラーボディを例外に載せる（429クールダウン判定と
      // 「再生不可」の即確定分類に使う。siatube のリトライ規律を参考にした）
      const err: any = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      const ra = Number(res.headers.get('retry-after'));
      if (Number.isFinite(ra) && ra > 0) err.retryAfterSec = ra;
      try { err.body = await res.text(); } catch { /* bodyなしでもよい */ }
      throw err;
    }
    return await res.json();
  } finally { clearTimeout(t); }
}
async function tryEndpoints<T>(endpoints: ApiEndpoint[], fn: (ep: ApiEndpoint) => Promise<T>): Promise<{ data: T; source: string }> {
  const errors: string[] = [];
  for (const ep of endpoints.filter(e => e.enabled)) {
    try {
      const data = await fn(ep);
      return { data, source: `${ep.kind}:${ep.baseUrl}` };
    } catch (e: any) { errors.push(`${ep.baseUrl}: ${e?.message || e}`); }
  }
  throw new Error(errors.join(' | ') || 'all endpoints failed');
}
// 無料でできる高速化: インスタンスごとの実測レイテンシを覚えて速い順に試す。
// 失敗したインスタンスは60秒間だけ後回しにする（毎回全インスタンスを叩かない）。
const scores: Map<string, { ms: number; at: number; failed: boolean }> = __g.__mugiScores || (__g.__mugiScores = new Map());
// 429（レート制限）を受けたインスタンスのクールダウン期限。相手が指定した
// Retry-After を尊重し、その間は後回しにして制限を悪化させない（siatube の規律を参考）
const cooldowns: Map<string, number> = __g.__mugiCooldowns || (__g.__mugiCooldowns = new Map());
// ペナルティ管理（わかめtube Plus の方式、安定化パック第2弾）:
// 時間窓（10分）内にタイムアウトが閾値（5回）に達したインスタンスは30分間
// 自動ブロックし、成功するたびにペナルティを1減らす。第1弾の429クールダウン
// （単発・短期で後回し）とは役割が違い、こちらは「慢性的に死んでいる取得元」を
// 中期間外して無駄な試行と待ち時間を減らすためのもの。
const penalties: Map<string, { count: number; windowStart: number; blockedUntil: number }> = __g.__mugiPenalties || (__g.__mugiPenalties = new Map());
const PENALTY_WINDOW_MS = 600_000;
const PENALTY_THRESHOLD = 5;
const PENALTY_BLOCK_MS = 1_800_000;
function isTimeoutError(e: any): boolean {
  const msg = String(e?.message || '');
  return e?.name === 'AbortError' || /timeout|aborted/i.test(msg);
}
function noteTimeout(baseUrl: string) {
  const now = Date.now();
  const p = penalties.get(baseUrl) || { count: 0, windowStart: now, blockedUntil: 0 };
  if (now - p.windowStart > PENALTY_WINDOW_MS) { p.count = 0; p.windowStart = now; }
  p.count += 1;
  if (p.count >= PENALTY_THRESHOLD) { p.blockedUntil = now + PENALTY_BLOCK_MS; p.count = 0; p.windowStart = now; }
  penalties.set(baseUrl, p);
}
// 成功したらペナルティを1減らす（回復を早め、一時的な不調で外し続けない）
function noteInstanceSuccess(baseUrl: string) {
  const p = penalties.get(baseUrl);
  if (p && p.count > 0) { p.count -= 1; penalties.set(baseUrl, p); }
}
function isPenalized(baseUrl: string): boolean {
  const p = penalties.get(baseUrl);
  return !!p && p.blockedUntil > Date.now();
}
// companion 未導入インスタンスの記録:
// "Invidious companion is not available" は、インスタンスに companion サービスが
// 入っていないという取得元側の能力不足であり、動画の「再生不可」ではない。
// 一度このエラーを返したインスタンスは、少なくともプロセス稼働中は動画取得で
// 大きく後回しにする（検索・フィード等のメタ取得には引き続き使ってよい）。
const noCompanion: Set<string> = __g.__mugiNoCompanion || (__g.__mugiNoCompanion = new Set());
export function isNoCompanionInstance(baseUrl: string): boolean { return noCompanion.has(baseUrl); }
export function markNoCompanionInstance(baseUrl: string) {
  noCompanion.add(baseUrl);
  // 取得失敗としても記録し、スコア上も後回しにする。ペナルティ管理の時間窓ブロックは
  // メタ取得まで止めてしまうため使わず、動画取得側の降格（このフラグ）に留める
  scores.set(baseUrl, { ms: 9999, at: Date.now(), failed: true });
}
export function clearNoCompanionInstance(baseUrl: string) { noCompanion.delete(baseUrl); }
function noteFailure(baseUrl: string, e: any) {
  scores.set(baseUrl, { ms: 9999, at: Date.now(), failed: true });
  if (e?.status === 429) {
    const sec = Math.min(Math.max(Number(e?.retryAfterSec) || 30, 5), 180);
    cooldowns.set(baseUrl, Date.now() + sec * 1000);
  }
  if (isTimeoutError(e)) noteTimeout(baseUrl);
}
function orderByScore(eps: ApiEndpoint[]): ApiEndpoint[] {
  const now = Date.now();
  return [...eps].sort((a, b) => {
    const sa = scores.get(a.baseUrl), sb = scores.get(b.baseUrl);
    // 注意: !! で boolean に揃えること。false と undefined を混ぜると比較関数が
    // 矛盾し（両方向で -1 を返す）、ソート結果が不定になって速いインスタンスが後ろへ行く。
    const fa = !!((sa?.failed && now - sa.at < 60_000) || (cooldowns.get(a.baseUrl) || 0) > now || isPenalized(a.baseUrl));
    const fb = !!((sb?.failed && now - sb.at < 60_000) || (cooldowns.get(b.baseUrl) || 0) > now || isPenalized(b.baseUrl));
    if (fa !== fb) return fa ? 1 : -1;
    return (sa?.ms ?? 1500) - (sb?.ms ?? 1500);
  });
}
// 動画取得専用の走査順。通常のスコア順を土台に、companion 無しインスタンスを
// 大きく後回しにし、プレイヤーが再生失敗した除外指定は従来通り最後尾に回す。
// メタ取得（検索・フィード等）は orderByScore のままなので、companion 無しでも使える。
export function orderForVideoScan(eps: ApiEndpoint[], excludeHosts: Set<string>): ApiEndpoint[] {
  const byScore = orderByScore(eps);
  return [
    ...byScore.filter(ep => !excludeHosts.has(ep.baseUrl) && !noCompanion.has(ep.baseUrl)),
    ...byScore.filter(ep => !excludeHosts.has(ep.baseUrl) && noCompanion.has(ep.baseUrl)),
    ...byScore.filter(ep => excludeHosts.has(ep.baseUrl)),
  ];
}
async function tryEndpointsFast<T>(endpoints: ApiEndpoint[], fn: (ep: ApiEndpoint) => Promise<T>, timeoutMs = 4000): Promise<{ data: T; source: string }> {
  const enabled = orderByScore(endpoints.filter(e => e.enabled));
  const batch = enabled.slice(0, 3);
  const rest = enabled.slice(3);
  const timed = (ep: ApiEndpoint) => (async () => {
    const t0 = Date.now();
    try {
      const data = await fn(ep);
      scores.set(ep.baseUrl, { ms: Date.now() - t0, at: Date.now(), failed: false });
      noteInstanceSuccess(ep.baseUrl);
      return data;
    } catch (e) {
      noteFailure(ep.baseUrl, e);
      throw e;
    }
  })();
  if (batch.length > 1) {
    try {
      const raced = await Promise.any(batch.map(async (ep) => {
        const data = await Promise.race([
          timed(ep),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('race timeout')), timeoutMs)),
        ]);
        return { data, source: `${ep.kind}:${ep.baseUrl}` };
      }));
      return raced;
    } catch (_) { /* 全滅したら残りを順番に試す */ }
  }
  return tryEndpoints(rest.length ? [...batch, ...rest] : enabled, fn);
}
// サムネイルは自前プロキシ /api/img 経由にする（わかめtube Plus の /wkt/back と同じ発想）。
// ブラウザが i.ytimg.com / yt3.ggpht.com に直接触れないので、管理デバイスでも画像が通る可能性がある。
export function proxyThumb(url?: string): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (/(^|\.)ytimg\.com$/.test(u.hostname) || u.hostname === 'yt3.ggpht.com' || u.hostname.endsWith('.googleusercontent.com') || u.hostname.endsWith('.ggpht.com')) {
      return `/api/img?u=${encodeURIComponent(url)}`;
    }
  } catch { /* 相対URLなどはそのまま */ }
  return url;
}
// わかめtube Plus と同じく、Invidious の稼働インスタンス一覧を配布リストから取得して自動追随する。
// 取得元: https://raw.githubusercontent.com/toka-kun/Education/refs/heads/main/apis/Invidious/yes.json
// 1時間キャッシュ。失敗したら前回値か DEFAULT_INVIDIOUS を使う。環境変数 INVIDIOUS_ENDPOINTS があればそちらを優先（固定）。
const INV_LIST_URL = 'https://raw.githubusercontent.com/toka-kun/Education/refs/heads/main/apis/Invidious/yes.json';
// 自リポジトリのリスト（安定化パック第2弾で外部JSON化）:
// config/invidious-instances.json を編集して push するだけで、再デプロイなしに
// インスタンスを差し替えられる。サーバーは raw 経由で定期取得（1時間キャッシュ）する。
const OWN_INV_LIST_URL = 'https://raw.githubusercontent.com/spika0131/mugi-tube/main/config/invidious-instances.json';
async function fetchInvList(url: string): Promise<string[]> {
  const remote: any = await fetchJson(url, 5000);
  const arr = Array.isArray(remote) ? remote : remote?.instances;
  return (Array.isArray(arr) ? arr : []).map((s: any) => String(s || '').replace(/\/$/, '')).filter((s: string) => s.startsWith('https://'));
}
let invListCache: { at: number; urls: string[] } | null = __g.__mugiInvList || null;
export async function getInvEndpoints(): Promise<ApiEndpoint[]> {
  const env = (process.env.INVIDIOUS_ENDPOINTS || '').split(',').map(s => s.trim()).filter(Boolean);
  let urls: string[];
  if (env.length) {
    urls = env;
  } else if (invListCache && Date.now() - invListCache.at < 3_600_000) {
    urls = invListCache.urls;
  } else {
    // 自前リストと toka-kun 配布リストを並列取得し、取れたものをマージする。
    // どちらか一方でも取れれば更新し、両方失敗したら前回値か内蔵リストにフォールバック。
    const [own, toka] = await Promise.all([
      fetchInvList(OWN_INV_LIST_URL).catch(() => [] as string[]),
      fetchInvList(INV_LIST_URL).catch(() => [] as string[]),
    ]);
    if (own.length || toka.length) {
      // 実測で中継再生できたものを先頭に固定し、次に自前リスト、残りは配布リスト順。重複は除く
      urls = [...new Set([...DEFAULT_INVIDIOUS, ...own, ...toka])];
      invListCache = { at: Date.now(), urls }; __g.__mugiInvList = invListCache;
    } else {
      urls = invListCache?.urls || DEFAULT_INVIDIOUS;
    }
  }
  return urls.map((baseUrl, i) => ({ id: `inv-${i}`, kind: 'invidious' as const, baseUrl, enabled: true }));
}
function pipedEndpoints(): ApiEndpoint[] {
  return defaultEndpoints().filter(e => e.kind === 'piped');
}
// 取得元インスタンスには、形式URL・音声URL・DASHマニフェスト・サムネイルを
// 相対URLで返すものがある（実測 2026-11-19: echostreamz は formatStreams /
// adaptiveFormats が `/videoplayback?...`、サムネイルが `/vi/<id>/mqdefault.jpg`）。
// クライアント（Html5Player）は format.url をそのまま video.src に入れるため、
// 相対URLは自サイト（mugi-tube.vercel.app / note-keys.onrender.com）のオリジンに
// 対して解決されて 404 になり、全形式が読み込み失敗→Education 自動切替になっていた。
// i234 のように絶対URLを返すインスタンスでは起きないため「取得元で再生可否が違う」
// 症状になっていた。サーバー側の正規化で、取得元インスタンスのオリジンに対して
// 絶対化してからクライアントへ渡す。絶対URLは new URL がそのまま返すので無変更。
// export は単体テスト用。
export function absolutizeUrl(url: string, baseUrl: string): string {
  if (!url || !baseUrl) return url;
  try { return new URL(url, baseUrl).toString(); } catch { return url; }
}
// source 文字列（"invidious:https://..." 形式）から取得元の baseUrl を取り出す
export function baseFromSource(source: string): string {
  const m = String(source || '').match(/^(?:invidious|piped):(.+)$/);
  return m ? m[1].replace(/\/$/, '') : '';
}
function invThumb(v: any, baseUrl = ''): string {
  // videoId が分かる場合は、インスタンスの videoThumbnails を使わず ytimg の
  // mqdefault を使う（Piped 経路のフォールバックと画質を揃える）。
  // 理由（実測 2026-11-22）: iv.catgirl.cloud はブラウザUAでサムネイルURLに
  // アクセスすると本物の画像ではなく text/html のゴミページ（nosniff 付き）を
  // 返し、UA なしだと image/webp を返す。そのためブラウザではホーム等の
  // Invidious 由来サムネイルが全件壊れた。ytimg の URL は proxyThumb が
  // /api/img プロキシ経由に変換するので、ブラウザが ytimg に直接触れない
  // 設計（学校制約）は維持される。
  if (v.videoId) {
    return proxyThumb(`https://i.ytimg.com/vi/${v.videoId}/mqdefault.jpg`);
  }
  const thumbs = v.videoThumbnails || [];
  const best = thumbs.find((t: any) => t.quality === 'medium') || thumbs[thumbs.length - 1] || thumbs[0];
  const raw = best?.url || '';
  // サムネイルも相対で返ることがある（視聴ページの関連動画サムネイル割れの原因）。
  // proxyThumb は絶対URL前提（ytimg 判定）なので、先に絶対化してから通す
  return proxyThumb(baseUrl ? absolutizeUrl(raw, baseUrl) : raw);
}
function parsePublished(p: any): string | undefined {
  if (p == null || p === '') return undefined;
  if (typeof p === 'number') { const d = new Date(p * 1000); return isNaN(d.getTime()) ? undefined : d.toISOString(); }
  const d = new Date(p); return isNaN(d.getTime()) ? undefined : d.toISOString();
}
function normInvVideo(v: any, baseUrl = ''): Video | null {
  if (!v?.videoId) return null;
  return {
    videoId: v.videoId, title: v.title || '', description: v.description || '',
    thumbnail: invThumb(v, baseUrl), author: v.author || '', authorId: v.authorId,
    viewCount: v.viewCount, publishedAt: parsePublished(v.published),
    duration: v.lengthSeconds, lengthSeconds: v.lengthSeconds,
  };
}
function normPipedVideo(v: any): Video | null {
  const id = v.url?.replace('/watch?v=', '') || v.id; if (!id) return null;
  return {
    videoId: id, title: v.title || '', description: v.shortDescription || '',
    thumbnail: proxyThumb(v.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
    author: v.uploaderName || '', authorId: v.uploaderUrl?.replace('/channel/', ''),
    viewCount: v.views, publishedAt: v.uploaded ? new Date(v.uploaded).toISOString() : undefined,
    duration: v.duration, lengthSeconds: v.duration,
  };
}
export async function searchVideos(query: string, sort: string, page?: string | null): Promise<SearchResponse> {
  const key = `search:${query}:${sort}:${page || ''}`;
  const hit = getCached<SearchResponse>(key); if (hit) return hit;
  const invEndpoints = await getInvEndpoints();
  // Invidious first, then Piped — 上位3件を並列で叩く
  try {
    const { data, source } = await tryEndpointsFast(invEndpoints, async (ep) => {
      const sortParam = sort === 'date' ? '&sort_by=date' : sort === 'views' ? '&sort_by=views' : '';
      const pageParam = page ? `&page=${encodeURIComponent(page)}` : '';
      const d = await fetchJson(`${ep.baseUrl}/api/v1/search?q=${encodeURIComponent(query)}&type=video&hl=ja${sortParam}${pageParam}`, 5000);
      if (!Array.isArray(d)) throw new Error('search response is not an array');
      return d;
    });
    const results = (Array.isArray(data) ? data : []).map((v: any) => normInvVideo(v, baseFromSource(source))).filter(Boolean) as Video[];
    const out: SearchResponse = { query, results, nextPage: null, source };
    setCached(key, out, 300_000); return out;
  } catch (_) { /* fall through to Piped */ }
  const { data, source } = await tryEndpointsFast(pipedEndpoints(), async (ep) => {
    const filter = sort === 'date' ? 'date' : sort === 'views' ? 'views' : 'all';
    const next = page ? `&nextpage=${encodeURIComponent(page)}` : '';
    return fetchJson(`${ep.baseUrl}/search?q=${encodeURIComponent(query)}&filter=${filter}${next}`, 5000);
  });
  const items = data.items || data.content || [];
  const results = items.map(normPipedVideo).filter(Boolean) as Video[];
  const out: SearchResponse = { query, results, nextPage: data.nextpage || null, source };
  setCached(key, out, 300_000); return out;
}
export async function getFeed(): Promise<{ videos: Video[]; source: string }> {
  const key = 'feed:popular';
  const hit = getCached<{ videos: Video[]; source: string }>(key); if (hit) return hit;
  const invEndpoints = await getInvEndpoints();
  try {
    const { data, source } = await tryEndpointsFast(invEndpoints, async (ep) => {
      const d = await fetchJson(`${ep.baseUrl}/api/v1/popular`, 5000);
      // 200でも0件を返すインスタンスがある（例: chocolatemoo53 の popular）。
      // 「最速の応答」を採用するレースでは、空応答が勝つとフィード全体が空になるため、空は失敗として扱う
      if (!Array.isArray(d) || !d.length) throw new Error('empty popular feed');
      return d;
    });
    const videos = (Array.isArray(data) ? data : []).map((v: any) => normInvVideo(v, baseFromSource(source))).filter(Boolean) as Video[];
    // 初回表示は24件に絞る（サムネイル40枚同時読み込みを避ける）
    if (videos.length) { const out = { videos: videos.slice(0, 24), source }; setCached(key, out, 600_000); return out; }
    throw new Error('empty popular feed');
  } catch (_) { /* fall through */ }
  const { data, source } = await tryEndpointsFast(pipedEndpoints(), async (ep) => fetchJson(`${ep.baseUrl}/trending?region=JP`, 5000));
  const videos = (Array.isArray(data) ? data : []).map(normPipedVideo).filter(Boolean) as Video[];
  const out = { videos: videos.slice(0, 24), source }; setCached(key, out, 600_000); return out;
}
export async function getSuggestions(query: string): Promise<string[]> {
  try {
    const endpoints = await getInvEndpoints();
    const { data } = await tryEndpoints(endpoints, async (ep) => fetchJson(`${ep.baseUrl}/api/v1/search/suggestions?q=${encodeURIComponent(query)}`));
    return Array.isArray(data?.suggestions) ? data.suggestions : [];
  } catch { return []; }
}
function invFormats(v: any, baseUrl = ''): { formats: VideoFormat[]; captions: CaptionTrack[]; audios: AudioOption[] } {
  const formats: VideoFormat[] = [];
  // formatStreams are MP4 files with audio — preferred, single URL.
  // ?local=true で取得しているので URL はインスタンス自身の /videoplayback 中継になり、
  // ブラウザが googlevideo.com に触れずに再生できる（2026-11-10 に i234.cyou で実測）。
  // 統合形式（音声付き単一ファイル）は分離再生より優先する（安定化パック第2弾）:
  // 同期ズレが原理的に起きず再生開始も速いため、combined フラグを付け、
  // プレイヤー側の並び替えでも最優先に扱う。無い場合のみ分離同期再生になる。
  // URL はインスタンスによって相対（`/videoplayback?...`）で返ることがあるため、
  // すべて取得元オリジンに対して絶対化してから渡す（absolutizeUrl のコメント参照）。
  for (const f of v.formatStreams || []) {
    if (f.url) formats.push({ url: absolutizeUrl(f.url, baseUrl), type: 'mp4', mime: f.type, quality: f.quality, qualityLabel: f.qualityLabel, fps: f.fps, hasAudio: true, combined: true, bitrate: Number(f.bitrate) || undefined });
  }
  // adaptiveFormats: 映像と音声が別URL。高画質はこちらにしかないので、
  // 音声候補をビットレート順にすべて保持し（音質選択用）、最も良い音声を
  // 既定の audioUrl として付け、プレイヤー側で同期再生する
  // （わかめtube Plus の隠しaudio要素方式）。local=true なので映像・音声ともインスタンス中継。
  const adaptives: any[] = Array.isArray(v.adaptiveFormats) ? v.adaptiveFormats : [];
  const audioOptions: AudioOption[] = adaptives.filter((f: any) => f.url && String(f.type || '').startsWith('audio/mp4'))
    .sort((a: any, b: any) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0))
    .map((f: any) => ({ url: absolutizeUrl(f.url as string, baseUrl), bitrate: Number(f.bitrate) || 0, label: `${Math.round((Number(f.bitrate) || 0) / 1000)}kbps` }));
  const bestAudio = audioOptions[0]?.url;
  const heightOf = (f: any) => { const m = String(f.resolution || '').match(/(\d+)p/); return m ? Number(m[1]) : 0; };
  const videos = adaptives.filter((f: any) => f.url && String(f.type || '').startsWith('video/mp4') && String(f.type || '').includes('avc1'))
    .sort((a: any, b: any) => heightOf(b) - heightOf(a));
  const seenHeights = new Set<number>();
  for (const f of videos) {
    const h = heightOf(f); if (!h || seenHeights.has(h)) continue; seenHeights.add(h);
    formats.push({ url: absolutizeUrl(f.url, baseUrl), type: 'mp4', mime: f.type, quality: f.resolution, qualityLabel: f.resolution, fps: f.fps, hasAudio: false, audioUrl: bestAudio, height: h });
  }
  // DASH manifest (dash.js) — separate audio/video handled by the player library, not as a single URL
  // dashUrl も相対パス（`/api/manifest/dash/id/...`）で返ることがある。絶対化すれば
  // マニフェスト内の相対URLも dash.js がマニフェストのURL基準で解決できる
  if (v.dashUrl) formats.push({ url: absolutizeUrl(v.dashUrl, baseUrl), type: 'dash', quality: 'DASH', hasAudio: true });
  // HLS — request local=true so all stages go through the CORS-enabled instance
  if (v.hlsUrl) {
    const abs = absolutizeUrl(v.hlsUrl, baseUrl);
    const u = abs.includes('local=true') ? abs : `${abs}${abs.includes('?') ? '&' : '?'}local=true`;
    formats.push({ url: u, type: 'hls', quality: 'HLS', hasAudio: true });
  }
  const captions: CaptionTrack[] = (v.captions || []).filter((c: any) => c.url).map((c: any) => ({ label: c.label, language: c.languageCode, url: absolutizeUrl(c.url, baseUrl) }));
  return { formats, captions, audios: audioOptions };
}
function pipedFormats(v: any): { formats: VideoFormat[]; captions: CaptionTrack[] } {
  const formats: VideoFormat[] = [];
  for (const s of v.videoStreams || []) {
    if (s.url && s.mimeType?.includes('video/mp4')) formats.push({ url: s.url, type: 'mp4', mime: s.mimeType, quality: s.quality, qualityLabel: s.quality, fps: s.fps, hasAudio: false });
  }
  for (const s of v.audioStreams || []) {
    if (s.url && s.mimeType?.includes('audio/mp4')) formats.push({ url: s.url, type: 'mp4', mime: s.mimeType, quality: 'audio', hasAudio: true });
  }
  if (v.dash) formats.push({ url: v.dash, type: 'dash', quality: 'DASH', hasAudio: true });
  if (v.hls) formats.push({ url: v.hls, type: 'hls', quality: 'HLS', hasAudio: true });
  const captions: CaptionTrack[] = (v.subtitles || []).filter((c: any) => c.url).map((c: any) => ({ label: c.name || c.code, language: c.code, url: c.url }));
  return { formats, captions };
}
// ストリームURLが本当に映像を返すか、Range付きGETで軽く確認する。
// 実測（2026-11-10）: iv.catgirl.cloud はAPI応答が完璧でも /videoplayback が
// text/html を返す（再生不可）。一方 invidious.i234.cyou は 206 + video/mp4 を返す。
// 「JSONが返ること」と「再生できること」は別物なので、採用前に必ず実物を確認する。
async function verifyStream(url: string, timeoutMs = 4500): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal, cache: 'no-store', redirect: 'follow',
      headers: { Range: 'bytes=0-15', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36' },
    });
    const ct = res.headers.get('content-type') || '';
    try { await res.body?.cancel(); } catch {}
    return (res.status === 200 || res.status === 206) && (ct.includes('video') || ct.includes('octet-stream') || ct.includes('mpegurl'));
  } catch { return false; }
  finally { clearTimeout(t); }
}

// Invidious から動画情報を取る。優先順に6件ずつ並列で取得し、
// 「再生できる形式がある」候補を優先順にストリーム実物確認して、最初に通ったものを採用する。
// 1バッチ目で確認が通らなければ2バッチ目（次の6件）も試す。
// それでも全滅したら、最初の候補を最後の望みとして返す（ブラウザ側のフォールバックに委ねる）。
export interface InvVideoResult { data: any; source: string; verified: boolean }
// エラー応答から理由文字列を取り出す（200応答のJSON error フィールド／HTTPエラー時のボディ両対応）
function errorMessageOf(d: any, e: any): string {
  if (typeof d?.error === 'string' && d.error) return d.error;
  try { return JSON.parse(e?.body || '{}')?.error || ''; } catch { return ''; }
}
// companion 未導入エラー: "Invidious companion is not available. Video playback
// cannot continue. ..." は UNAVAILABLE_RE の "not available" にも一致してしまうが、
// 意味は正反対（動画ではなくインスタンス側の能力不足）なので、最優先で切り分ける。
// これを「再生不可」票に数えると、companion 無しインスタンスが複数ヒットしただけで
// 再生できる動画まで早期に諦めて Education へ落としてしまう（実機で多発を確認）。
const COMPANION_RE = /companion/i;
export function companionErrorOf(d: any, e: any): string | null {
  const msg = errorMessageOf(d, e);
  if (msg && COMPANION_RE.test(msg)) return msg;
  // ボディがJSON化されず文字列のまま返る場合にも備える
  const raw = typeof e?.body === 'string' ? e.body : '';
  return raw && COMPANION_RE.test(raw) ? raw : null;
}
// 「再生不可」の票の分類。票は2段に分ける:
// - 強いシグナル: 非公開・年齢制限・メンバー限定・削除など、動画そのものの状態を
//   表す申告。どのインスタンスから見ても変わらない事実なので信頼できる。
// - 汎用シグナル: "Video unavailable" / "not available" のような曖昧な申告。
//   companion 非搭載やクライアント陳腐化など「そのインスタンスでは出せない」
//   場合にも返されるため、それだけでは動画の有罪票にしない。形式を返せた
//   実績のあるインスタンス（provenHosts）からの票だけを数える。
// companion エラーはここでは絶対に数えない（上記の通り意味が正反対のため）。
const STRONG_UNAVAILABLE_RE = /private video|video is private|members.only|age.restricted|sign in|login required|has been removed/i;
const GENERIC_UNAVAILABLE_RE = /unavailable|not available/i;
export interface UnavailableVote { reason: string; strong: boolean }
export function unavailableVoteOf(d: any, e: any): UnavailableVote | null {
  if (companionErrorOf(d, e)) return null;
  const msg = errorMessageOf(d, e);
  if (!msg) return null;
  if (STRONG_UNAVAILABLE_RE.test(msg)) return { reason: String(msg), strong: true };
  if (GENERIC_UNAVAILABLE_RE.test(msg)) return { reason: String(msg), strong: false };
  return null;
}
export function unavailableReasonOf(d: any, e: any): string | null {
  return unavailableVoteOf(d, e)?.reason ?? null;
}
// 形式（formatStreams / adaptiveFormats 等）を返せた実績のあるインスタンス。
// 汎用シグナルの票はこの実績がある取得元からのものだけ数える。能力不足の
// インスタンスが揃って "Video unavailable" を返しても誤判定しないため。
const provenHosts: Set<string> = __g.__mugiProvenHosts || (__g.__mugiProvenHosts = new Set());
export function isProvenFormatHost(baseUrl: string): boolean { return provenHosts.has(baseUrl); }
export function markProvenFormatHost(baseUrl: string) { provenHosts.add(baseUrl); }
// 1回の走査で「combined（音声付きMP4）で実物確認OK」「形式は何でも実物確認OK」
// 「未確認だが形式はある」の順に最良のものを探す。
// excludeHosts はプレイヤーが実際に再生失敗した取得元（Choco-Tube-Plus の exclude 方式）。
// 完全には外さず走査の最後尾に回す（学校で通るのがその1件だけ、という場合の保険）。
// export は単体テスト用（判定ロジックを実コードのまま検証するため）
export async function fetchInvVideo(id: string, excludeHosts: Set<string> = new Set()): Promise<InvVideoResult | null> {
  const endpoints = await getInvEndpoints();
  // companion 無しインスタンスは動画取得では大きく後回しにする（メタ取得には使い続ける）
  const ordered = orderForVideoScan(endpoints, excludeHosts);
  // 「再生不可」の票はインスタンス単位（distinct）で数える。以前は単純カウンタで、
  // 単独リトライが先頭2件（バッチで既に数えた取得元）を再び数えてしまい、
  // distinct では2件の申告が「3件以上」に化けて誤判定していた（2026-11-19 実地）。
  const strongVotes = new Map<string, string>();
  const genericVotes = new Map<string, string>();
  let companionCount = 0;
  let companionReason = '';
  const probeOf = (d: any) => d.formatStreams?.[0]?.url
    || d.adaptiveFormats?.find((f: any) => f.url && String(f.type || '').startsWith('video/mp4'))?.url
    || d.adaptiveFormats?.[0]?.url;
  const hasCombined = (d: any) => !!d?.formatStreams?.length;
  const hasAny = (d: any) => hasCombined(d) || !!d?.adaptiveFormats?.length || !!d?.dashUrl || !!d?.hlsUrl;
  let firstUnverified: InvVideoResult | null = null;
  const anyCandidates: { ep: ApiEndpoint; d: any }[] = [];
  const probedCandidates = new Set<string>();
  const tryProbe = async (ep: ApiEndpoint, d: any): Promise<boolean> => {
    const probe = probeOf(d);
    if (!probe) return false;
    // プローブURLも相対で返ることがある。相対のまま fetch すると例外で常に
    // 「未確認」になり、そのインスタンスの結果が信用できないまま使われていた
    const ok = await verifyStream(absolutizeUrl(probe, ep.baseUrl), 6000);
    scores.set(ep.baseUrl, ok ? { ms: 500, at: Date.now(), failed: false } : { ms: 9999, at: Date.now(), failed: true });
    if (ok) noteInstanceSuccess(ep.baseUrl);
    return ok;
  };
  const recordVote = (ep: ApiEndpoint, d: any, e: any) => {
    const vote = unavailableVoteOf(d, e);
    if (!vote) return;
    if (vote.strong) strongVotes.set(ep.baseUrl, vote.reason);
    else genericVotes.set(ep.baseUrl, vote.reason);
  };
  // 1バッチ分の取得・分類・combined 実物確認。確認OKならその結果を返す。
  // companion エラーは「再生不可」票に数えず、そのインスタンスの取得失敗として扱う。
  const processBatch = async (batch: ApiEndpoint[], timeoutMs: number): Promise<InvVideoResult | null> => {
    const settled = await Promise.all(batch.map(async (ep) => {
      try {
        const d = await fetchJson(`${ep.baseUrl}/api/v1/videos/${id}?local=true&hl=ja`, timeoutMs);
        if (hasAny(d)) { clearNoCompanionInstance(ep.baseUrl); markProvenFormatHost(ep.baseUrl); return { ep, d }; }
        const comp = companionErrorOf(d, null);
        if (comp) { companionCount++; companionReason = comp; markNoCompanionInstance(ep.baseUrl); return null; }
        recordVote(ep, d, null);
        return null;
      } catch (e: any) {
        noteFailure(ep.baseUrl, e);
        const comp = companionErrorOf(null, e);
        if (comp) { companionCount++; companionReason = comp; markNoCompanionInstance(ep.baseUrl); return null; }
        recordVote(ep, null, e);
        return null;
      }
    }));
    const candidates = settled.filter(Boolean) as { ep: ApiEndpoint; d: any }[];
    for (const c of candidates) {
      if (!firstUnverified) firstUnverified = { data: c.d, source: `invidious:${c.ep.baseUrl}`, verified: false };
      if (hasCombined(c.d)) {
        probedCandidates.add(c.ep.baseUrl);
        if (await tryProbe(c.ep, c.d)) return { data: c.d, source: `invidious:${c.ep.baseUrl}`, verified: true };
      } else {
        anyCandidates.push(c);
      }
    }
    return null;
  };
  // adaptive/DASH/HLS 候補の実物確認（未確認のものを最大4件まで）
  const probeAnyCandidates = async (): Promise<InvVideoResult | null> => {
    let probed = 0;
    for (const c of anyCandidates) {
      if (probed >= 4) break;
      if (probedCandidates.has(c.ep.baseUrl)) continue;
      probedCandidates.add(c.ep.baseUrl); probed++;
      if (await tryProbe(c.ep, c.d)) return { data: c.d, source: `invidious:${c.ep.baseUrl}`, verified: true };
    }
    return null;
  };
  // 並列バッチ（4件ずつ・最大12件）。並列度を抑えるのは、同時接続が多いと
  // かえって各インスタンスの応答が遅くなりタイムアウトが増えるため。
  const MAIN_SWEEP = Math.min(ordered.length, 12);
  for (let offset = 0; offset < MAIN_SWEEP; offset += 4) {
    const verified = await processBatch(ordered.slice(offset, offset + 4), 12000);
    if (verified) return verified;
  }
  // combined で確認が取れなかったら、adaptive/DASH/HLS の候補を確認する
  const anyVerified = await probeAnyCandidates();
  if (anyVerified) return anyVerified;
  // 最後に、優先順の先頭だけを単独で（並列の競合なしに）もう一度試す。
  // 並列バースト中はタイムアウトしていたインスタンスが、単独だと通ることがある。
  // 除外指定された取得元はここでは試さない（プレイヤーが実測で失敗した先のため）。
  // ここでの票は Map に上書きされるだけで増えない（distinct 維持）。
  const soloTargets = ordered.filter(ep => !excludeHosts.has(ep.baseUrl)).slice(0, 2);
  for (const ep of soloTargets) {
    try {
      const d = await fetchJson(`${ep.baseUrl}/api/v1/videos/${id}?local=true&hl=ja`, 12000);
      if (hasAny(d)) {
        clearNoCompanionInstance(ep.baseUrl);
        markProvenFormatHost(ep.baseUrl);
        if (!firstUnverified) firstUnverified = { data: d, source: `invidious:${ep.baseUrl}`, verified: false };
        if (await tryProbe(ep, d)) return { data: d, source: `invidious:${ep.baseUrl}`, verified: true };
      }
      const comp = companionErrorOf(d, null);
      if (comp) { companionCount++; companionReason = comp; markNoCompanionInstance(ep.baseUrl); }
      else recordVote(ep, d, null);
    } catch (e: any) {
      noteFailure(ep.baseUrl, e);
      const comp = companionErrorOf(null, e);
      if (comp) { companionCount++; companionReason = comp; markNoCompanionInstance(ep.baseUrl); }
      else recordVote(ep, null, e);
    }
  }
  // 形式が1件も取れていない場合のみ、未試行の取得元（13件目以降）も尽くす。
  // 先頭側の申告だけで確定すると、後方で形式を返せる取得元がいても誤判定に
  // なるため、「再生不可」の確定は掃引を尽くした後でのみ行う。
  if (!firstUnverified && ordered.length > MAIN_SWEEP) {
    for (let offset = MAIN_SWEEP; offset < ordered.length; offset += 4) {
      const verified = await processBatch(ordered.slice(offset, offset + 4), 7000);
      if (verified) return verified;
    }
    const extVerified = await probeAnyCandidates();
    if (extVerified) return extVerified;
  }
  // 「再生不可」の確定条件（掃引を尽くして形式ゼロのときだけ評価する）:
  // - 強いシグナル（非公開・年齢制限等）は distinct 2件以上
  // - 汎用シグナル（"Video unavailable" 等）は、形式を返せた実績のある
  //   取得元からの distinct 3件以上
  // どちらにも届かなければ確定せず、呼び出し側の後段（Piped / youtubei）に委ねる。
  if (!firstUnverified) {
    let reason = '';
    if (strongVotes.size >= 2) reason = [...strongVotes.values()][0];
    else {
      const provenGeneric = [...genericVotes.keys()].filter(h => provenHosts.has(h));
      if (provenGeneric.length >= 3) reason = genericVotes.get(provenGeneric[0]) || '';
    }
    if (reason) {
      const err: any = new Error(`video unavailable: ${reason}`);
      err.unavailable = reason || 'Video unavailable';
      throw err;
    }
  }
  // 形式を返した取得元がなく「再生不可」の確定にも至らなかったが、companion エラーが
  // あった場合は「取得元側の都合で全滅」として呼び出し側に伝える。動画のせいにせず、
  // 後段（Piped / youtubei）を試した上で、専用文言を出すために使う。
  if (!firstUnverified && companionCount > 0) {
    const err: any = new Error(`companion not available on sources: ${companionReason}`);
    err.companionOnly = companionReason || 'Invidious companion is not available';
    throw err;
  }
  return firstUnverified;
}

export async function getVideo(id: string, fresh = false, excludeHosts: string[] = []): Promise<PlayerData> {
  const exSet = new Set(excludeHosts.map(s => s.replace(/\/$/, '')).filter(Boolean));
  const key = exSet.size ? `video:${id}:x${[...exSet].sort().join(',')}` : `video:${id}`;
  // fresh=true: キャッシュを捨てて取り直す（プレイヤーが全形式失敗したときの再スイープ用。
  // 取得元インスタンスがタイミングで変わるため、別インスタンスで拾い直せることがある）
  if (fresh) { cache.delete(key); cache.delete(`video:${id}`); }
  const hit = getCached<PlayerData>(key); if (hit) return hit;
  const toPlayerData = (data: any, source: string): PlayerData => {
    // 形式URL・サムネイルの絶対化に使う取得元オリジン（source = "invidious:<baseUrl>"）
    const base = baseFromSource(source);
    const video: Video = normInvVideo(data, base) || { videoId: id, title: data.title || '', thumbnail: proxyThumb(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`), author: data.author || '' };
    video.description = data.description || ''; video.authorId = data.authorId; video.viewCount = data.viewCount;
    video.publishedAt = parsePublished(data.published);
    const { formats, captions, audios } = invFormats(data, base);
    const related = (data.recommendedVideos || []).map((v: any) => normInvVideo(v, base)).filter(Boolean) as Video[];
    return { videoId: id, video, formats, captions, audios, duration: data.lengthSeconds, source, related };
  };
  // Invidious: 実物確認が通った結果は5分、未確認の結果は30秒だけキャッシュする
  // （未確認＝たまたま再生できないインスタンスを掴んだ可能性があるため、早めに再挑戦する）
  // 公開インスタンスは時間帯や接続元IPで成功率が揺れるため、全滅したら1回だけ再スイープする
  // （2回目はスコア学習が効いて、速いインスタンスから試せる）。
  // ただし複数インスタンスが「再生不可」と申告したら即確定し、再スイープも後段も回さない。
  let inv: InvVideoResult | null = null;
  let unavailable = '';
  let companionBlocked = '';
  for (let attempt = 0; attempt < 2 && !inv && !unavailable && !companionBlocked; attempt++) {
    try { inv = await fetchInvVideo(id, exSet); }
    catch (e: any) {
      if (e?.unavailable) unavailable = String(e.unavailable);
      else if (e?.companionOnly) companionBlocked = String(e.companionOnly);
    }
  }
  if (unavailable) {
    const out: PlayerData = {
      videoId: id,
      video: { videoId: id, title: '', thumbnail: proxyThumb(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`), author: '' },
      formats: [], captions: [], source: 'invidious', unavailable,
    };
    // 「再生不可」の判定結果はキャッシュしない。取得元の顔ぶれと状態は時間で
    // 変わるため、一度誤判定すると TTL の間ずっと、再生できる動画まで塞いで
    // しまう（2026-11-19 に note-keys で実地確認）。本物の再生不可なら次回も
    // 同じ判定になるので、都度取り直してよい。
    return out;
  }
  if (inv) { const out = toPlayerData(inv.data, inv.source); setCached(key, out, inv.verified ? 300_000 : 30_000); return out; }
  // 第3段階: Piped（デフォルトでは動作するインスタンスなし。設定で追加された場合のみ）
  try {
    const { data, source } = await tryEndpointsFast(pipedEndpoints(), async (ep) => fetchJson(`${ep.baseUrl}/streams/${id}`, 6000));
    const video: Video = {
      videoId: id, title: data.title || '', description: data.description || '', thumbnail: proxyThumb(data.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`),
      author: data.uploader || '', authorId: data.uploaderUrl?.replace('/channel/', ''), viewCount: data.views, duration: data.duration,
    };
    const { formats, captions } = pipedFormats(data);
    const related = (data.relatedStreams || []).map(normPipedVideo).filter(Boolean) as Video[];
    const out: PlayerData = { videoId: id, video, formats, captions, duration: data.duration, source, related };
    setCached(key, out, 300_000); return out;
  } catch (e) { console.error('[getVideo piped failed]', e); /* fall through */ }
  // 最終フォールバック: youtubei.js（わかめtube Plus の本命ライブラリ）。
  // ANDROIDクライアントの itag18（音声付きMP4）を使う。URLは googlevideo 直リンクになるため
  // 管理デバイスでは通らない可能性があるが、通常環境では再生でき、最低限メタデータは返せる。
  const { getVideoViaYoutubei } = await import('./youtubei');
  try {
    const out = await getVideoViaYoutubei(id);
    setCached(key, out, 300_000); return out;
  } catch (e) {
    // youtubei も接続元や時間帯で成否が揺れるため、1回だけ試し直す
    try {
      const out = await getVideoViaYoutubei(id);
      setCached(key, out, 300_000); return out;
    } catch (e2) {
      // 全経路が失敗し、Invidious 側の主因が companion 未導入だった場合は、
      // 動画の「再生不可」とは分けて「取得元側の制限」として返す
      if (companionBlocked) {
        const out: PlayerData = {
          videoId: id,
          video: { videoId: id, title: '', thumbnail: proxyThumb(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`), author: '' },
          formats: [], captions: [], source: 'invidious', sourceBlocked: companionBlocked,
        };
        setCached(key, out, 120_000); return out;
      }
      throw e2;
    }
  }
}
export async function getChannel(id: string, sort: string): Promise<ChannelInfo> {
  const key = `channel:${id}:${sort}`;
  const hit = getCached<ChannelInfo>(key); if (hit) return hit;
  const invEndpoints = await getInvEndpoints();
  try {
    const { data, source } = await tryEndpoints(invEndpoints, async (ep) => fetchJson(`${ep.baseUrl}/api/v1/channels/${id}?hl=ja`));
    const chBase = baseFromSource(source);
    const videos = (data.latestVideos || []).map((v: any) => normInvVideo(v, chBase)).filter(Boolean) as Video[];
    const sorted = sort === 'views' ? [...videos].sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0)) : sort === 'oldest' ? [...videos].reverse() : videos;
    const authorThumbRaw = data.authorThumbnails?.[data.authorThumbnails.length - 1]?.url;
    const out: ChannelInfo = { authorId: id, author: data.author || '', authorThumbnail: proxyThumb(authorThumbRaw ? absolutizeUrl(authorThumbRaw, chBase) : authorThumbRaw), description: data.description || '', subscriberCount: data.subCount, totalViews: data.totalViews, videos: sorted, source };
    setCached(key, out); return out;
  } catch (_) { /* fall through */ }
  const { data, source } = await tryEndpoints(pipedEndpoints(), async (ep) => fetchJson(`${ep.baseUrl}/channel/${id}`));
  const videos = (data.relatedStreams || []).map(normPipedVideo).filter(Boolean) as Video[];
  const out: ChannelInfo = { authorId: id, author: data.name || '', authorThumbnail: proxyThumb(data.avatar), description: data.description || '', subscriberCount: data.subscriberCount, videos, source };
  setCached(key, out); return out;
}
export async function checkEndpoints(endpoints: ApiEndpoint[]) {
  return Promise.all(endpoints.map(async (ep) => {
    const started = Date.now();
    try {
      const url = ep.kind === 'invidious' ? `${ep.baseUrl}/api/v1/stats` : `${ep.baseUrl}/search?q=test`;
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 3000);
      const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } }).finally(() => clearTimeout(t));
      return { id: ep.id, kind: ep.kind, baseUrl: ep.baseUrl, ok: res.ok, ms: Date.now() - started, status: res.status };
    } catch (e: any) { return { id: ep.id, kind: ep.kind, baseUrl: ep.baseUrl, ok: false, ms: Date.now() - started, error: e?.message || 'error' }; }
  }));
}
