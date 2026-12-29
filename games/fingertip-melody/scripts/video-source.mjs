// 视频音源搜索与纯音频流提取模块（基于 B站公开视频接口）
const BILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_VIDEO_DURATION_SECONDS = 1200; // 限制 20 分钟以内，避免下载超大视频

let cachedCookie = '';
let cookieUntil = 0;
const videoCache = new Map();

export function validBvid(value) {
  const bvid = String(value || '').trim();
  if (!/^BV[A-Za-z0-9]{10}$/.test(bvid)) throw new Error('无效的视频编号');
  return bvid;
}

export function extractBvid(text) {
  const match = String(text || '').match(/BV[A-Za-z0-9]{10}/);
  return match ? match[0] : '';
}

export function stripHtmlTags(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

export function parseDurationText(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value));
  const parts = String(value || '').trim().split(':').map(Number);
  if (!parts.length || parts.some(n => !Number.isFinite(n) || n < 0)) return 0;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

export function normalizeBiliCover(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('//')) return 'https:' + url;
  return url.replace(/^http:/, 'https:');
}

export function safeBiliMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!/(^|\.)(bilivideo\.com|bilivideo\.cn|bilivideo\.net|hdslb\.com|akamaized\.net|szbdyd\.com)$/i.test(parsed.hostname)) {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

export async function biliHeaders(forceRefresh = false) {
  if (forceRefresh || !cachedCookie || Date.now() >= cookieUntil) {
    try {
      const res = await fetch('https://api.bilibili.com/x/frontend/finger/spi', {
        headers: { 'User-Agent': BILI_UA, Referer: 'https://www.bilibili.com/' },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const data = await res.json();
        const b3 = data?.data?.b_3 || 'infoc';
        const b4 = data?.data?.b_4 || '';
        cachedCookie = b4 ? `buvid3=${b3}; buvid4=${b4}` : `buvid3=${b3}`;
        cookieUntil = Date.now() + 30 * 60 * 1000;
      }
    } catch {
      cachedCookie = cachedCookie || 'buvid3=infoc';
    }
  }
  return {
    'User-Agent': BILI_UA,
    Referer: 'https://www.bilibili.com/',
    Cookie: cachedCookie || 'buvid3=infoc'
  };
}

function normalizeBiliItem(item) {
  const bvid = String(item?.bvid || '');
  const duration = parseDurationText(item?.duration);
  return {
    id: `bili-${bvid}`,
    sourceId: bvid,
    source: 'bilibili',
    title: stripHtmlTags(item?.title || '未知视频'),
    artist: stripHtmlTags(item?.author || item?.owner?.name || '视频音源'),
    duration,
    cover: normalizeBiliCover(item?.pic),
    access: duration > 0 && duration <= MAX_VIDEO_DURATION_SECONDS ? 'public' : 'unavailable',
    hasYrc: false,
    hasLyrics: false,
    isVideo: true,
    sourceUrl: `https://www.bilibili.com/video/${bvid}`
  };
}

function cacheVideo(track, cid) {
  if (!track?.sourceId) return;
  videoCache.set(track.sourceId, { track, cid, until: Date.now() + 300000 });
  if (videoCache.size > 300) videoCache.delete(videoCache.keys().next().value);
}

export async function videoDetails(bvid) {
  bvid = validBvid(bvid);
  const cached = videoCache.get(bvid);
  if (cached && cached.until > Date.now() && cached.cid) {
    return { song: cached.track, cid: cached.cid };
  }
  const headers = await biliHeaders();
  const res = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {
    headers,
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('视频音源服务暂时不可用');
  }
  const data = await res.json();
  if (data.code !== 0 || !data.data) throw new Error('找不到该视频或视频暂不可用');
  const info = data.data;
  const song = normalizeBiliItem({
    bvid: info.bvid || bvid,
    title: info.title,
    owner: info.owner,
    duration: info.duration,
    pic: info.pic
  });
  cacheVideo(song, info.cid);
  return { song, cid: info.cid };
}

export async function searchVideos(query, limit = 20) {
  const keyword = String(query || '').trim().slice(0, 80);
  if (!keyword) return [];

  // 支持直接输入 BV 号或 B站链接精准查找
  const directBvid = extractBvid(keyword);
  if (directBvid) {
    try {
      const { song } = await videoDetails(directBvid);
      return [song];
    } catch { /* 若按 BV 号未查到则继续关键词搜索 */ }
  }

  const headers = await biliHeaders();
  const res = await fetch(
    `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&page=1&page_size=${Math.min(30, Math.max(1, limit))}`,
    { headers, signal: AbortSignal.timeout(15000) }
  );
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('视频搜索服务暂时不可用');
  }
  const data = await res.json();
  if (data.code !== 0) throw new Error('视频搜索暂时受限，请稍后再试');
  const list = data?.data?.result || [];
  return list
    .filter(item => /^BV[A-Za-z0-9]{10}$/.test(item?.bvid || ''))
    .map(normalizeBiliItem);
}

export function pickBestDashAudio(audios) {
  if (!Array.isArray(audios) || !audios.length) return null;
  const aac = audios.filter(item => /mp4a/i.test(item?.codecs || '') || /audio\/mp4/i.test(item?.mimeType || ''));
  const pool = aac.length ? aac : audios;
  // 优先选择 96kbps~192kbps 左右音质与体积均衡的流
  const sorted = [...pool].sort((a, b) => (Number(a.bandwidth) || 0) - (Number(b.bandwidth) || 0));
  return sorted.find(item => (Number(item.bandwidth) || 0) >= 90000) || sorted.at(-1);
}

export async function videoAudioStream(bvid) {
  const { song, cid } = await videoDetails(bvid);
  if (!cid) throw new Error('未获取到视频音轨信息');
  if (song.duration > MAX_VIDEO_DURATION_SECONDS) throw new Error('视频时长超过 20 分钟，暂不支持直接导入');
  const playUrl = `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(song.sourceId)}&cid=${encodeURIComponent(cid)}&qn=16&fnval=16`;
  let res = await fetch(playUrl, { headers: await biliHeaders(), signal: AbortSignal.timeout(15000) });
  if (res.status === 412) {
    await res.body?.cancel();
    res = await fetch(playUrl, { headers: await biliHeaders(true), signal: AbortSignal.timeout(15000) });
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('获取视频音轨失败');
  }
  const data = await res.json();
  if (data.code !== 0) throw new Error('该视频暂不支持提取音轨');
  const chosen = pickBestDashAudio(data?.data?.dash?.audio);
  const candidates = [chosen?.baseUrl, chosen?.base_url, ...(chosen?.backupUrl || []), ...(chosen?.backup_url || [])].filter(Boolean);
  const safeUrl = candidates.map(safeBiliMediaUrl).find(Boolean);
  if (!safeUrl) throw new Error('未找到可下载的纯音频流');
  return {
    url: safeUrl,
    headers: { 'User-Agent': BILI_UA, Referer: 'https://www.bilibili.com/' },
    contentType: 'audio/mp4'
  };
}
