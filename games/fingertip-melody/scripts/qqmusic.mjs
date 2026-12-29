// QQ 音乐公开搜索、歌词与试听/免费音频源适配模块
const QQ_HEADERS = {
  'Content-Type': 'application/json',
  'Referer': 'https://y.qq.com/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
};

const detailCache = new Map();
const searchCache = new Map();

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

async function musicu(payload, extraHeaders = {}) {
  const res = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers: { ...QQ_HEADERS, ...extraHeaders },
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

export async function batchVkeyUrls(mids, auth = null) {
  const map = new Map();
  if (!mids.length) return map;
  const uin = auth?.uin ? String(auth.uin) : '0';
  const comm = auth?.key
    ? { uin, format: 'json', ct: 24, cv: 0, authst: auth.key, tmeLoginType: 2 }
    : { uin: '0', format: 'json', ct: 24, cv: 0 };
  const extraHeaders = auth?.cookie ? { Cookie: auth.cookie } : {};
  const data = await musicu({
    comm,
    req_0: {
      module: 'vkey.GetVkeyServer',
      method: 'CgiGetVkey',
      param: {
        guid: '2796982635',
        songmid: mids,
        songtype: mids.map(() => 0),
        uin,
        loginflag: 1,
        platform: '20'
      }
    }
  }, extraHeaders);
  const resp = data?.req_0?.data;
  const sip = resp?.sip || [];
  for (const item of resp?.midurlinfo || []) {
    const href = safeQqMediaUrl(sip, item?.purl);
    if (item?.songmid && href) map.set(item.songmid, href);
  }
  return map;
}

async function batchSongDetails(mids) {
  const unique = [...new Set(mids.filter(Boolean))];
  if (!unique.length) return [];
  const payload = { comm: { ct: 24, cv: 0 } };
  unique.forEach((mid, i) => {
    payload[`s${i}`] = {
      module: 'music.pf_song_detail_svr',
      method: 'get_song_detail_yqq',
      param: { song_mid: mid, song_type: 0 }
    };
  });
  const data = await musicu(payload);
  const result = [];
  unique.forEach((_, i) => {
    const info = data?.[`s${i}`]?.data?.track_info;
    if (info) result.push(normalizeQqTrack(info));
  });
  return result;
}

async function singerHotTracks(singerMid, num = 15) {
  if (!singerMid) return [];
  const data = await musicu({
    comm: { ct: 24, cv: 0 },
    singerSongList: {
      method: 'GetSingerSongList',
      module: 'musichall.song_list_server',
      param: { order: 1, singerMid, begin: 0, num }
    }
  });
  return (data?.singerSongList?.data?.songList || [])
    .map(item => item?.songInfo)
    .filter(Boolean)
    .map(normalizeQqTrack);
}

async function smartboxSearchQq(keyword, limit = 20) {
  const res = await fetch(`https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=${encodeURIComponent(keyword)}&format=json`, {
    headers: { Referer: 'https://y.qq.com/', 'User-Agent': QQ_HEADERS['User-Agent'] },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    return [];
  }
  const data = await res.json();
  const songItems = data?.data?.song?.itemlist || [];
  const singerMid = data?.data?.singer?.itemlist?.[0]?.mid || '';
  const [detailedSongs, hotSongs] = await Promise.all([
    batchSongDetails(songItems.map(item => item?.mid)).catch(() =>
      songItems.filter(item => item?.mid).map(item => normalizeQqTrack({
        mid: item.mid,
        name: item.name,
        singer: item.singer ? [{ name: item.singer }] : []
      }))
    ),
    singerMid ? singerHotTracks(singerMid, 15).catch(() => []) : Promise.resolve([])
  ]);
  const merged = [];
  const seen = new Set();
  for (const track of [...detailedSongs, ...hotSongs]) {
    if (!track?.sourceId || seen.has(track.sourceId)) continue;
    seen.add(track.sourceId);
    merged.push(track);
    if (merged.length >= limit) break;
  }
  return merged;
}

export async function searchQq(query, limit = 20, auth = null) {
  const keyword = String(query || '').trim().slice(0, 80);
  if (!keyword) return [];
  const cacheKey = `${keyword.toLocaleLowerCase()}:${limit}`;
  const cached = searchCache.get(cacheKey);
  let results;
  if (cached && cached.until > Date.now()) {
    results = cached.results.map(item => ({ ...item }));
  } else {
    let tracks = [];
    try {
      const data = await musicu({
        comm: { ct: '19', cv: '1859', uin: '0' },
        req: {
          method: 'DoSearchForQQMusicDesktop',
          module: 'music.search.SearchCgiService',
          param: { grp: 1, num_per_page: Math.min(30, Math.max(1, limit)), page_num: 1, query: keyword, search_type: 0 }
        }
      });
      if (data?.req?.code === 0) {
        tracks = (data?.req?.data?.body?.song?.list || []).map(normalizeQqTrack).filter(t => t.sourceId);
      }
    } catch { /* 主接口失败时自动降级到 smartbox */ }

    if (!tracks.length) {
      tracks = await smartboxSearchQq(keyword, limit);
    }
    tracks.forEach(cacheTrack);

    let urls = new Map();
    try {
      urls = await batchVkeyUrls(tracks.map(t => t.sourceId));
    } catch { /* vkey 查询失败时降级按付费状态展示 */ }

    results = tracks.map(track => {
      const hasAudio = urls.has(track.sourceId);
      const access = hasAudio ? 'public' : track.payPlay ? 'member' : 'unavailable';
      return {
        ...track,
        access,
        hasYrc: false,
        hasLyrics: true
      };
    });
    if (results.length) {
      searchCache.set(cacheKey, { results: results.map(item => ({ ...item })), until: Date.now() + 120000 });
      if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
    }
  }

  // 若用户已登录 QQ 音乐会员，单独用会员凭据检测受限曲目的可下载状态（不污染游客缓存）
  if (auth?.key) {
    const locked = results.filter(item => item.access !== 'public');
    if (locked.length) {
      try {
        const memberUrls = await batchVkeyUrls(locked.map(item => item.sourceId), auth);
        for (const item of locked) {
          if (memberUrls.has(item.sourceId)) item.access = 'authorized';
        }
      } catch { /* 会员校验失败不影响游客结果 */ }
    }
  }
  return results;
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

export async function qqAudioUrl(mid, auth = null) {
  mid = validQqMid(mid);
  const urls = await batchVkeyUrls([mid], auth);
  return urls.get(mid) || '';
}

export { QQ_HEADERS };
