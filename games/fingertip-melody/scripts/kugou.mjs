// 酷狗音乐搜索、音频直链与原生逐字 KRC 歌词解析模块
import { inflateSync } from 'node:zlib';
import { KUGOU_UA, KUGOU_APP_ID, KUGOU_SRC_APP_ID, md5, signKugouWeb, signKugouAndroid } from './kugou-account.mjs';

export const KUGOU_HEADERS = {
  'User-Agent': KUGOU_UA,
  Referer: 'https://www.kugou.com/'
};

const KRC_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];
const TRACKER_SALT = '57ae12eb6890223e355ccfcb74edf70d';
const DEFAULT_GUID = md5('sunflower-melody-kugou-default');
const DEFAULT_MID = BigInt(`0x${DEFAULT_GUID}`).toString(10);

const HAN_REGEX = /\p{Script=Han}/gu;
const KANA_REGEX = /[\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
const CREDIT_LINE_REGEX = /(作词|作曲|编曲|词曲|制作人|制作|录音|混音|母带|发行|出品|版权|原唱|演唱|歌手|监制|和声|合声|鸣谢|统筹|策划|音乐总监|词|曲)\s*[:：]|本作品|未经许可|著作权|版权所有|有限公司|股份公司|音乐工作室/i;

const detailCache = new Map();
const searchCache = new Map();
const audioCache = new Map();
const lyricFlagCache = new Map();

function setBounded(map, key, value, ttlMs, maxSize = 500) {
  if (map.size >= maxSize) {
    const now = Date.now();
    for (const [k, v] of map) {
      if (v.until <= now) map.delete(k);
    }
    if (map.size >= maxSize) map.delete(map.keys().next().value);
  }
  map.set(key, { value, until: Date.now() + ttlMs });
}

function getBounded(map, key) {
  const hit = map.get(key);
  if (!hit) return undefined;
  if (hit.until <= Date.now()) {
    map.delete(key);
    return undefined;
  }
  return hit.value;
}

function stripHtmlAndDecode(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

export function validKugouHash(value) {
  const hash = String(value || '').trim().toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(hash)) {
    throw new Error('无效的酷狗音乐歌曲编号');
  }
  return hash;
}

export function safeKugouMediaUrl(url) {
  if (!url || typeof url !== 'string') return '';
  try {
    const parsed = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    if (!/(^|\.)(kugou\.com|kgimg\.com)$/i.test(parsed.hostname)) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function normalizeKugouCover(url) {
  if (!url || typeof url !== 'string') return '';
  const replaced = url.trim().replace('{size}', '400').replace(/^http:/i, 'https:');
  try {
    const parsed = new URL(replaced);
    if (parsed.protocol !== 'https:') return '';
    if (!/(^|\.)(kugou\.com|kgimg\.com)$/i.test(parsed.hostname)) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function normalizeKugouTrack(item) {
  const rawHash = item?.FileHash || item?.hash || '';
  const hash = String(rawHash).trim().toLowerCase();
  const title = stripHtmlAndDecode(item?.SongName || item?.songname || item?.OriSongName || '未知歌曲');
  const artist = stripHtmlAndDecode(item?.SingerName || item?.singername || '未知歌手');
  const duration = Math.max(0, Number(item?.Duration ?? item?.duration ?? 0) || 0);
  const albumId = item?.AlbumID ?? item?.album_id ?? '';
  const albumAudioId = item?.MixSongID ?? item?.album_audio_id ?? item?.Audioid ?? '';
  const privilege = Number(item?.Privilege ?? item?.privilege ?? 0) || 0;
  const payType = Number(item?.PayType ?? item?.pay_type ?? 0) || 0;
  const cover = normalizeKugouCover(item?.Image || item?.album_img || item?.imgUrl || '');
  return {
    id: `kugou-${hash}`,
    sourceId: hash,
    source: 'kugou',
    title,
    artist,
    duration,
    cover,
    albumId: String(albumId || ''),
    albumAudioId: String(albumAudioId || ''),
    privilege,
    payType,
    sourceUrl: `https://www.kugou.com/song/#hash=${hash}${albumId ? `&album_id=${albumId}` : ''}`
  };
}

function cacheTrack(track) {
  if (!track?.sourceId) return;
  const old = getBounded(detailCache, track.sourceId);
  const merged = old
    ? {
        ...old,
        ...track,
        cover: track.cover || old.cover || '',
        albumId: track.albumId || old.albumId || '',
        albumAudioId: track.albumAudioId || old.albumAudioId || '',
        duration: track.duration || old.duration || 0
      }
    : track;
  setBounded(detailCache, track.sourceId, merged, 300000, 500);
}

export function decodeKrc(base64Content) {
  const buf = Buffer.from(String(base64Content || ''), 'base64');
  if (buf.length <= 4 || buf.subarray(0, 4).toString('ascii') !== 'krc1') {
    throw new Error('无效的 KRC 歌词数据');
  }
  const payload = Buffer.from(buf.subarray(4));
  for (let i = 0; i < payload.length; i++) {
    payload[i] ^= KRC_KEY[i % KRC_KEY.length];
  }
  return inflateSync(payload).toString('utf8').replace(/^\uFEFF/, '');
}

function formatLrcTime(ms) {
  const totalSec = Math.max(0, ms) / 1000;
  const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const sec = (totalSec % 60).toFixed(3).padStart(6, '0');
  return `[${min}:${sec}]`;
}

export function krcToYrcAndLrc(krcText) {
  const yrcLines = [];
  const lrcLines = [];
  let playableLines = 0;
  let hasInvalidHanToken = false;

  for (const raw of String(krcText || '').split(/\r?\n/)) {
    const lineMatch = raw.match(/^\[(\d+),(\d+)\](.*)$/);
    if (!lineMatch) continue;
    const lineStart = Number(lineMatch[1]);
    const lineDur = Number(lineMatch[2]);
    const body = lineMatch[3];
    const tokenRegex = /<(\d+),(\d+),\d+>([^<]*)/g;
    const tokens = [...body.matchAll(tokenRegex)];
    if (!tokens.length) continue;

    const plainText = tokens.map(t => t[3]).join('').trim();
    if (!plainText) continue;

    lrcLines.push(`${formatLrcTime(lineStart)}${plainText}`);
    const yrcTokens = tokens.map(t => {
      const offset = Number(t[1]);
      const dur = Number(t[2]);
      const text = t[3];
      return `(${lineStart + offset},${dur},0)${text}`;
    }).join('');
    yrcLines.push(`[${lineStart},${lineDur}]${yrcTokens}`);

    // 过滤明显署名/版权行与纯非歌词行，严格校验有效汉字 token 是否均为逐字时间轴
    const hasHan = Boolean(plainText.match(HAN_REGEX));
    if (hasHan && !CREDIT_LINE_REGEX.test(plainText)) {
      playableLines++;
      for (const t of tokens) {
        const text = t[3];
        const hanCount = (text.match(HAN_REGEX) || []).length;
        if (hanCount > 1 && !KANA_REGEX.test(text)) {
          hasInvalidHanToken = true;
        }
      }
    }
  }

  const hasValidWordTiming = yrcLines.length > 0 && playableLines > 0 && !hasInvalidHanToken;
  return {
    yrc: hasValidWordTiming ? yrcLines.join('\n') : '',
    lrc: lrcLines.join('\n')
  };
}

function isPreviewLength(returnedSec, expectedSec) {
  return expectedSec > 0 && returnedSec > 0 && returnedSec < expectedSec - Math.max(5, expectedSec * 0.03);
}

async function fetchSongInfoFallback(hash) {
  const res = await fetch(`https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(hash)}`, {
    headers: KUGOU_HEADERS,
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  return res.json();
}

export async function kugouAudioUrl(hash, auth = null, hint = null) {
  hash = validKugouHash(hash);
  const authKey = auth?.userid ? String(auth.userid) : 'guest';
  const cacheKey = `${authKey}:${hash}`;
  const cachedUrl = getBounded(audioCache, cacheKey);
  if (cachedUrl !== undefined) return cachedUrl;

  const known = getBounded(detailCache, hash) || {};
  const albumId = hint?.albumId || known.albumId || '0';
  const albumAudioId = hint?.albumAudioId || known.albumAudioId || '0';
  const expectedDuration = Number(hint?.duration || known.duration || 0);

  let found = '';
  // 主通道：Android v5/url 签名取链
  try {
    const userid = auth?.userid ? String(auth.userid) : '0';
    const mid = auth?.mid || DEFAULT_MID;
    const dfid = auth?.dfid || '-';
    const key = md5(`${hash}${TRACKER_SALT}${KUGOU_APP_ID}${mid}${userid}`);
    const params = {
      album_audio_id: String(albumAudioId || 0),
      area_code: '1',
      hash,
      vipType: auth?.token ? '6' : '0',
      vipToken: '',
      behavior: 'play',
      pid: '2',
      cmd: '26',
      version: '12020',
      clientver: '12020',
      pidversion: '3001',
      IsFreePart: '0',
      album_id: String(albumId || 0),
      ssa_flag: 'is_fromtrack',
      page_id: '151369488',
      quality: '128',
      appid: KUGOU_APP_ID,
      mid,
      userid,
      clienttime: String(Math.floor(Date.now() / 1000)),
      key,
      dfid
    };
    if (auth?.token) params.token = auth.token;
    params.signature = signKugouAndroid(params);
    const res = await fetch(`https://gateway.kugou.com/v5/url?${new URLSearchParams(params)}`, {
      headers: { ...KUGOU_HEADERS, 'x-router': 'trackercdn.kugou.com' },
      signal: AbortSignal.timeout(12000)
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.status === 1) {
        const returnedSec = Number(data.timeLength || 0) || (Number(data.std_hash_time || 0) / 1000);
        if (!isPreviewLength(returnedSec, expectedDuration)) {
          const candidates = [
            ...(Array.isArray(data.url) ? data.url : [data.url]),
            ...(Array.isArray(data.backupUrl) ? data.backupUrl : [data.backupUrl])
          ];
          found = candidates.map(safeKugouMediaUrl).find(Boolean) || '';
        }
      }
    } else {
      await res.body?.cancel();
    }
  } catch { /* 主通道异常时尝试兜底接口 */ }

  // 兜底通道：m.kugou.com 移动端详情接口
  if (!found) {
    try {
      const info = await fetchSongInfoFallback(hash);
      if (info && info.status === 1) {
        const cover = normalizeKugouCover(info.album_img || info.imgUrl || '');
        if (cover || info.songName) {
          cacheTrack({
            ...known,
            id: `kugou-${hash}`,
            sourceId: hash,
            source: 'kugou',
            title: stripHtmlAndDecode(info.songName || known.title || '未知歌曲'),
            artist: stripHtmlAndDecode(info.singerName || known.artist || '未知歌手'),
            duration: Number(info.timeLength || known.duration || 0),
            cover: cover || known.cover || '',
            albumId: String(info.albumid || albumId || ''),
            albumAudioId: String(info.album_audio_id || albumAudioId || ''),
            sourceUrl: `https://www.kugou.com/song/#hash=${hash}`
          });
        }
        const returnedSec = Number(info.timeLength || 0);
        if (!isPreviewLength(returnedSec, expectedDuration)) {
          const candidates = [
            info.url,
            ...(Array.isArray(info.backup_url) ? info.backup_url : [info.backup_url])
          ];
          found = candidates.map(safeKugouMediaUrl).find(Boolean) || '';
        }
      }
    } catch { /* 兜底接口失败返回空串 */ }
  }

  setBounded(audioCache, cacheKey, found, 180000, 500);
  return found;
}

export async function kugouDetails(hash) {
  hash = validKugouHash(hash);
  const cached = getBounded(detailCache, hash);
  if (cached && cached.cover && cached.duration) return cached;

  const info = await fetchSongInfoFallback(hash);
  if (!info || info.status !== 1) {
    if (cached) return cached;
    throw new Error('找不到这首酷狗音乐曲目');
  }
  const track = {
    id: `kugou-${hash}`,
    sourceId: hash,
    source: 'kugou',
    title: stripHtmlAndDecode(info.songName || cached?.title || '未知歌曲'),
    artist: stripHtmlAndDecode(info.singerName || cached?.artist || '未知歌手'),
    duration: Number(info.timeLength || cached?.duration || 0),
    cover: normalizeKugouCover(info.album_img || info.imgUrl || '') || cached?.cover || '',
    albumId: String(info.albumid || cached?.albumId || ''),
    albumAudioId: String(info.album_audio_id || cached?.albumAudioId || ''),
    privilege: Number(info.privilege ?? cached?.privilege ?? 0) || 0,
    payType: Number(cached?.payType ?? 0) || 0,
    sourceUrl: `https://www.kugou.com/song/#hash=${hash}${info.albumid ? `&album_id=${info.albumid}` : ''}`
  };
  cacheTrack(track);
  return track;
}

async function searchKrcCandidate(hash, keyword, durationSec) {
  const cached = getBounded(lyricFlagCache, hash);
  if (cached !== undefined) return cached;
  const durationMs = Math.max(0, Math.round((Number(durationSec) || 0) * 1000));
  const url = `https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=${encodeURIComponent(keyword || '')}&duration=${durationMs}&hash=${encodeURIComponent(hash)}`;
  const res = await fetch(url, { headers: KUGOU_HEADERS, signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  const data = await res.json();
  const cand = data?.candidates?.[0] || null;
  const value = cand && cand.id && cand.accesskey ? { id: String(cand.id), accesskey: String(cand.accesskey) } : null;
  setBounded(lyricFlagCache, hash, value, 180000, 500);
  return value;
}

export async function kugouLyrics(hash, hint = null) {
  hash = validKugouHash(hash);
  const known = hint || getBounded(detailCache, hash) || {};
  const keyword = [known.artist, known.title].filter(Boolean).join(' - ') || known.title || '';
  const cand = await searchKrcCandidate(hash, keyword, known.duration).catch(() => null);
  if (!cand) return { yrc: '', lrc: '' };

  // 优先下载原生逐字 KRC
  try {
    const dlUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=krc&charset=utf8`;
    const res = await fetch(dlUrl, { headers: KUGOU_HEADERS, signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.content) {
        const krcText = decodeKrc(data.content);
        const converted = krcToYrcAndLrc(krcText);
        if (converted.yrc || converted.lrc) return converted;
      }
    } else {
      await res.body?.cancel();
    }
  } catch { /* KRC 解码失败时自动降级 LRC */ }

  // 降级下载 LRC
  try {
    const lrcUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=lrc&charset=utf8`;
    const res = await fetch(lrcUrl, { headers: KUGOU_HEADERS, signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.content) {
        const lrc = Buffer.from(String(data.content), 'base64').toString('utf8').replace(/^\uFEFF/, '');
        return { yrc: '', lrc };
      }
    } else {
      await res.body?.cancel();
    }
  } catch { /* 忽略歌词降级失败 */ }

  return { yrc: '', lrc: '' };
}

async function mapWithConcurrency(items, concurrency, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await worker(items[index], index);
    }
  }));
}

async function complexSearchKugou(keyword, limit) {
  const params = {
    srcappid: KUGOU_SRC_APP_ID,
    clientver: '1000',
    clienttime: String(Date.now()),
    mid: DEFAULT_GUID,
    uuid: DEFAULT_GUID,
    dfid: '-',
    keyword,
    page: '1',
    pagesize: String(Math.min(30, Math.max(1, limit))),
    bitrate: '0',
    isfuzzy: '0',
    inputtype: '0',
    platform: 'WebFilter',
    userid: '0',
    iscorrection: '1',
    privilege_filter: '0',
    filter: '10',
    token: '',
    appid: '1014'
  };
  params.signature = signKugouWeb(params);
  const res = await fetch(`https://complexsearch.kugou.com/v2/search/song?${new URLSearchParams(params)}`, {
    headers: KUGOU_HEADERS,
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    return [];
  }
  const data = await res.json();
  if (data?.error_code !== 0) return [];
  return (data?.data?.lists || [])
    .map(normalizeKugouTrack)
    .filter(track => /^[a-f0-9]{32}$/.test(track.sourceId));
}

async function mobileSearchKugou(keyword, limit) {
  const url = `http://mobilecdn.kugou.com/api/v3/search/song?format=json&keyword=${encodeURIComponent(keyword)}&page=1&pagesize=${Math.min(30, Math.max(1, limit))}&showtype=1`;
  const res = await fetch(url, { headers: KUGOU_HEADERS, signal: AbortSignal.timeout(12000) });
  if (!res.ok) {
    await res.body?.cancel();
    return [];
  }
  const data = await res.json();
  return (data?.data?.info || [])
    .map(normalizeKugouTrack)
    .filter(track => /^[a-f0-9]{32}$/.test(track.sourceId));
}

export async function searchKugou(query, limit = 15, auth = null) {
  const keyword = String(query || '').trim().slice(0, 80);
  if (!keyword) return [];
  const cacheKey = `${keyword.toLocaleLowerCase()}:${limit}`;
  let results = getBounded(searchCache, cacheKey)?.map(item => ({ ...item }));

  if (!results) {
    let tracks = [];
    try {
      tracks = await complexSearchKugou(keyword, limit);
    } catch { /* 主搜索失败时降级到 mobilecdn */ }
    if (!tracks.length) {
      tracks = await mobileSearchKugou(keyword, limit).catch(() => []);
    }
    tracks.forEach(cacheTrack);

    results = tracks.map(track => ({
      ...track,
      access: track.privilege === 10 || track.payType === 3 ? 'member' : 'unavailable',
      hasYrc: false,
      hasLyrics: true
    }));

    const candidates = results.filter(track => track.privilege !== 10 && track.payType !== 3);
    await mapWithConcurrency(candidates, 4, async track => {
      const url = await kugouAudioUrl(track.sourceId, null, track).catch(() => '');
      if (url) {
        track.access = 'public';
        const lyrCand = await searchKrcCandidate(track.sourceId, `${track.artist} - ${track.title}`, track.duration).catch(() => null);
        track.hasYrc = Boolean(lyrCand);
        const latest = getBounded(detailCache, track.sourceId);
        if (latest?.cover && !track.cover) track.cover = latest.cover;
      } else {
        track.access = track.privilege >= 8 ? 'member' : 'unavailable';
      }
    });

    if (results.length) {
      setBounded(searchCache, cacheKey, results.map(item => ({ ...item })), 120000, 200);
    }
  }

  // 已登录酷狗会员时，单独用会员凭据检测受限曲目的可下载状态（不污染游客缓存）
  if (auth?.token && auth?.userid) {
    const locked = results.filter(item => item.access !== 'public');
    await mapWithConcurrency(locked, 4, async track => {
      const url = await kugouAudioUrl(track.sourceId, auth, track).catch(() => '');
      if (url) {
        track.access = 'authorized';
        const lyrCand = await searchKrcCandidate(track.sourceId, `${track.artist} - ${track.title}`, track.duration).catch(() => null);
        track.hasYrc = Boolean(lyrCand);
      }
    });
  }

  return results;
}
