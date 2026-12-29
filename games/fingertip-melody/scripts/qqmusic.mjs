// QQ 音乐公开搜索、歌词与试听/免费音频源适配模块
const QQ_HEADERS = {
  'Content-Type': 'application/json',
  'Referer': 'https://y.qq.com/',
  'Origin': 'https://y.qq.com',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
};

const detailCache = new Map();

export function validQqMid(value) {
  const mid = String(value || '').trim();
  if (!/^[A-Za-z0-9]{8,24}$/.test(mid)) throw new Error('无效的 QQ 音乐歌曲编号');
  return mid;
}

export function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function normalizeQqTrack(item) {
  const mid = String(item?.mid || item?.songmid || '');
  const albumMid = item?.album?.mid || item?.albummid || '';
  const singers = (item?.singer || []).map(s => s?.name).filter(Boolean).join(' / ') || '未知歌手';
  const cover = albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : '';
  return {
    id: `qq-${mid}`,
    sourceId: mid,
    source: 'qq',
    title: decodeHtmlEntities(item?.name || item?.title || '未知歌曲'),
    artist: decodeHtmlEntities(singers),
    duration: Number(item?.interval) || 0,
    cover,
    payPlay: Boolean(item?.pay?.pay_play),
    sourceUrl: `https://y.qq.com/n/ryqq/songDetail/${mid}`
  };
}

function cacheTrack(track) {
  if (!track?.sourceId) return;
  detailCache.set(track.sourceId, { track, until: Date.now() + 300000 });
  if (detailCache.size > 500) detailCache.delete(detailCache.keys().next().value);
}

async function musicu(payload) {
  const res = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers: QQ_HEADERS,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error('QQ 音乐服务暂时不可用');
  }
  return res.json();
}

export function safeQqMediaUrl(sip, purl) {
  if (!purl || typeof purl !== 'string') return '';
  const base = (Array.isArray(sip) ? sip.find(Boolean) : sip) || 'https://ws.stream.qqmusic.qq.com/';
  try {
    const url = new URL(purl, base);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (!/(^|\.)qq\.com$/i.test(url.hostname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

export async function batchVkeyUrls(mids) {
  const map = new Map();
  if (!mids.length) return map;
  const data = await musicu({
    comm: { uin: '0', format: 'json', ct: 24, cv: 0 },
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        guid: '2796982635',
        songmid: mids,
        songtype: mids.map(() => 0),
        uin: '0',
        loginflag: 1,
        platform: '20'
      }
    }
  });
  const resp = data?.req_0?.data;
  const sip = resp?.sip || [];
  for (const item of resp?.midurlinfo || []) {
    const href = safeQqMediaUrl(sip, item?.purl);
    if (item?.songmid && href) map.set(item.songmid, href);
  }
  return map;
}

export async function searchQq(query, limit = 20) {
  const keyword = String(query || '').trim().slice(0, 80);
  if (!keyword) return [];
  const data = await musicu({
    comm: { ct: '19', cv: '1859', uin: '0' },
    req: {
      method: 'DoSearchForQQMusicDesktop',
      module: 'music.search.SearchCgiService',
      param: { grp: 1, num_per_page: Math.min(30, Math.max(1, limit)), page_num: 1, query: keyword, search_type: 0 }
    }
  });
  const rawList = data?.req?.data?.body?.song?.list || [];
  const tracks = rawList.map(normalizeQqTrack).filter(t => t.sourceId);
  tracks.forEach(cacheTrack);

  let urls = new Map();
  try {
    urls = await batchVkeyUrls(tracks.map(t => t.sourceId));
  } catch { /* vkey 查询失败时降级按付费状态展示 */ }

  return tracks.map(track => {
    const hasAudio = urls.has(track.sourceId);
    const access = hasAudio ? 'public' : track.payPlay ? 'member' : 'unavailable';
    return {
      ...track,
      access,
      hasYrc: false,
      hasLyrics: true
    };
  });
}

export async function qqDetails(mid) {
  mid = validQqMid(mid);
  const cached = detailCache.get(mid);
  if (cached && cached.until > Date.now()) return cached.track;
  const data = await musicu({
    comm: { ct: 24, cv: 0 },
    songinfo: {
      method: 'get_song_detail_yqq',
      module: 'music.pf_song_detail_svr',
      param: { song_mid: mid, song_type: 0 }
    }
  });
  const info = data?.songinfo?.data?.track_info;
  if (!info) throw new Error('找不到这首 QQ 音乐曲目');
  const track = normalizeQqTrack(info);
  cacheTrack(track);
  return track;
}

export async function qqLyrics(mid) {
  mid = validQqMid(mid);
  const res = await fetch(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(mid)}&format=json&nobase64=1`, {
    headers: { Referer: 'https://y.qq.com/', 'User-Agent': QQ_HEADERS['User-Agent'] },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    return { lrc: '' };
  }
  const data = await res.json();
  return { lrc: decodeHtmlEntities(data?.lyric || '') };
}

export async function qqAudioUrl(mid) {
  mid = validQqMid(mid);
  const urls = await batchVkeyUrls([mid]);
  return urls.get(mid) || '';
}

export { QQ_HEADERS };
