import { parseLrc, makeChart, stripSingerPrefix } from './engine.mjs';
import { catalogApi, catalogBlob } from './service.mjs';
import { repairKnownTiming } from './timing-corrections.mjs';
import { sha256Hex, randomId } from './crypto-utils.mjs';
const urls = new Map();
let advancedEnabled = false;
export async function initChartSettings(panel, toggle) {
  const refresh = async () => {
    const caps = await catalogApi('capabilities').catch(() => ({}));
    panel.hidden = caps.whisperx !== true;
    advancedEnabled = false;
    try { advancedEnabled = !panel.hidden && localStorage.getItem('melody-advanced-chart') === '1'; } catch { /* Storage is optional. */ }
    toggle.checked = advancedEnabled;
  };
  toggle.onchange = () => {
    advancedEnabled = !panel.hidden && toggle.checked;
    try { localStorage.setItem('melody-advanced-chart', advancedEnabled ? '1' : '0'); } catch { /* Storage is optional. */ }
  };
  window.addEventListener('focus', refresh);
  await refresh();
}
function db() { return new Promise((resolve, reject) => { const r = indexedDB.open('melody-device-library', 2); r.onupgradeneeded = () => { for (const name of ['songs', 'hidden', 'folders', 'placements']) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, name === 'songs' ? { keyPath: 'key' } : undefined); }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
async function transaction(store, mode, action) { const d = await db(); return new Promise((resolve, reject) => { const t = d.transaction(store, mode), r = action(t.objectStore(store)); t.oncomplete = () => { d.close(); resolve(r.result); }; t.onerror = t.onabort = () => { d.close(); reject(t.error || new Error('浏览器存储失败')); }; }); }
export const songKey = song => `${song.source}:${song.sourceId || song.id}`;
function revoke(key) {
  const entry = urls.get(key);
  if (!entry) return;
  for (const url of [entry.audio, entry.chart, entry.cover]) {
    if (url) URL.revokeObjectURL(url);
  }
  urls.delete(key);
}
const ALLOWED_COVER_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const MAX_COVER_BYTES = 15 * 1024 * 1024;
const MAX_COVER_DIMENSION = 800;
const VIDEO_EXT = /\.(mp4|mov|mkv|avi|flv|m4v|ts)$/i;

export function isVideoFile(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('video/')) return true;
  return VIDEO_EXT.test(String(file.name || ''));
}

async function extractVideoThumbnail(videoFile) {
  if (typeof document === 'undefined' || !isVideoFile(videoFile)) return null;
  const url = URL.createObjectURL(videoFile);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 6000);
      video.onloadeddata = () => { clearTimeout(timer); resolve(); };
      video.onerror = () => { clearTimeout(timer); reject(new Error('video error')); };
      video.src = url;
      video.load();
    });
    const targetTime = Number.isFinite(video.duration) && video.duration > 1.5 ? Math.min(2, video.duration * 0.15) : 0;
    if (targetTime > 0) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 2000);
        video.onseeked = () => { clearTimeout(timer); resolve(); };
        video.currentTime = targetTime;
      });
    }
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, MAX_COVER_DIMENSION / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob && blob.size > 0 ? blob : null;
  } catch {
    return null;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

export function isValidCoverFile(file) {
  if (!file || typeof file.size !== 'number' || file.size <= 0) return false;
  if (file.size > MAX_COVER_BYTES) return false;
  const type = String(file.type || '').toLowerCase();
  if (type) return ALLOWED_COVER_TYPES.has(type);
  return /\.(jpe?g|png|webp|gif|avif)$/i.test(String(file.name || ''));
}

export async function normalizeCoverBlob(file) {
  if (!file) return null;
  if (!file.size || file.size > MAX_COVER_BYTES) throw new Error('封面图片不能超过 15MB');
  if (!isValidCoverFile(file)) throw new Error('封面仅支持 JPG、PNG、WebP、GIF 或 AVIF 图片');
  const type = String(file.type || '').toLowerCase();
  // 保留 GIF 动图或在无 Canvas 的环境（如单元测试）直接返回原始 Blob
  if (type === 'image/gif' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('封面图片无法读取，请更换图片'));
        image.src = objectUrl;
      });
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) throw new Error('封面图片尺寸无效');
      const scale = Math.min(1, MAX_COVER_DIMENSION / Math.max(width, height));
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      // 尺寸已经较小且文件不大时直接保留原图
      if (scale === 1 && file.size <= 350 * 1024) return file;
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      const outputType = type === 'image/png' ? 'image/png' : 'image/jpeg';
      const compressed = await new Promise(resolve => canvas.toBlob(resolve, outputType, 0.86));
      if (compressed && compressed.size > 0 && (scale < 1 || compressed.size < file.size)) {
        return compressed;
      }
      return file;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch (error) {
    if (error?.message?.includes('封面图片')) throw error;
    return file;
  }
}

function sanitizeStoredSong(song) {
  if (!song || typeof song !== 'object') return song;
  const cleaned = { ...song };
  if (typeof cleaned.cover === 'string' && cleaned.cover.startsWith('blob:')) {
    delete cleaned.cover;
  }
  return cleaned;
}

export async function deviceSongs() {
  const records = await transaction('songs', 'readonly', s => s.getAll());
  for (const record of records) {
    if (record.chart && repairKnownTiming(record.chart)) {
      await transaction('songs', 'readwrite', store => {
        const request = store.get(record.key);
        request.onsuccess = () => {
          const current = request.result;
          if (current?.chart && repairKnownTiming(current.chart)) store.put(current);
        };
        return request;
      });
      revoke(record.key);
    }
  }
  const liveKeys = new Set(records.map(record => record.key));
  for (const key of [...urls.keys()]) {
    if (!liveKeys.has(key)) revoke(key);
  }
  return records.map(record => {
    let entry = urls.get(record.key);
    if (!entry) {
      entry = {
        audio: URL.createObjectURL(record.audio),
        chart: record.chart ? URL.createObjectURL(new Blob([JSON.stringify(record.chart)], { type: 'application/json' })) : '',
        cover: record.cover instanceof Blob ? URL.createObjectURL(record.cover) : ''
      };
      urls.set(record.key, entry);
    }
    const baseSong = sanitizeStoredSong(record.song);
    const cover = entry.cover || (record.coverRemoved ? '' : baseSong.cover || '');
    return { ...baseSong, cover, customCover: Boolean(entry.cover), device: true, audio: entry.audio, chart: entry.chart, playable: !!entry.chart };
  });
}
export async function deviceRecords(keys) {
  const records = await transaction('songs', 'readonly', s => s.getAll());
  return records.filter(record => !keys || keys.has(record.key));
}
export async function hiddenSongs() { return new Set(await transaction('hidden', 'readonly', s => s.getAllKeys())); }
export async function listFolders() { return transaction('folders', 'readonly', s => s.getAllKeys()); }
export async function createFolder(name) { name = String(name).trim().slice(0, 40); if (!name || /[\\/<>]/.test(name)) throw new Error('请输入有效文件夹名称'); await transaction('folders', 'readwrite', s => s.put(true, name)); return name; }
export async function songPlacements() { return new Map(await transaction('placements', 'readonly', s => s.getAll()).then(items => items.map(item => [item.key, item.folder]))); }
export async function moveSongs(songs, folder) { await Promise.all(songs.map(song => transaction('placements', 'readwrite', s => s.put({ key: songKey(song), folder }, songKey(song))))); }
export async function removeSong(song) { const key = songKey(song); await transaction('placements', 'readwrite', s => s.delete(key)); await transaction('hidden', 'readwrite', s => s.put(true, key)); await transaction('songs', 'readwrite', s => s.delete(key)); revoke(key); }
export async function saveSong(song, audio, chart, lyric = '', cover = undefined) {
  const key = songKey(song);
  const cleanSong = sanitizeStoredSong(song);
  await transaction('songs', 'readwrite', s => {
    const request = s.get(key);
    request.onsuccess = () => {
      const existing = request.result || {};
      const next = { ...existing, key, song: { ...sanitizeStoredSong(existing.song), ...cleanSong }, audio, chart, lyric };
      if (cover instanceof Blob) {
        next.cover = cover;
        delete next.coverRemoved;
      } else if (cover === null) {
        delete next.cover;
        next.coverRemoved = true;
      }
      s.put(next);
    };
    return request;
  });
  await transaction('hidden', 'readwrite', s => s.delete(key));
  revoke(key);
}
export async function updateSongCover(song, coverFile) {
  const key = songKey(song);
  const normalized = coverFile ? await normalizeCoverBlob(coverFile) : null;
  let updated = false;
  await transaction('songs', 'readwrite', store => {
    const request = store.get(key);
    request.onsuccess = () => {
      const record = request.result;
      if (!record) return;
      record.song = sanitizeStoredSong(record.song);
      if (normalized) {
        record.cover = normalized;
        delete record.coverRemoved;
      } else {
        delete record.cover;
        delete record.coverRemoved;
      }
      updated = true;
      store.put(record);
    };
    return request;
  });
  if (!updated) throw new Error('歌曲记录尚未就绪，请稍后重试');
  revoke(key);
  return normalized;
}
export async function chartVersions(song, initial) {
  const key = songKey(song);
  if (initial) await transaction('songs', 'readwrite', store => {
    const request = store.get(key);
    request.onsuccess = () => {
      const record = request.result || { key, song: sanitizeStoredSong(song), audio: initial.audio, chart: initial.chart, lyric: initial.lyric || '' };
      if (!record.charts) {
        record.charts = record.chart?.words?.length ? [{ id: randomId(), name: '原始谱面', chart: record.chart, lyric: record.lyric, created: Date.now() }] : [];
        record.activeChart = record.charts[0]?.id || ''; store.put(record);
      }
    }; return request;
  });
  return transaction('songs', 'readonly', store => store.get(key));
}
export async function changeChartVersion(song, action, id, value) {
  const key = songKey(song);
  const result = await transaction('songs', 'readwrite', store => {
    const request = store.get(key);
    request.onsuccess = () => {
      const record = request.result; if (!record) return;
      const versions = record.charts || [];
      if (action === 'save') { versions.push(value); record.activeChart = value.id; }
      if (action === 'rename') { const item = versions.find(item => item.id === id); if (item) item.name = String(value).trim().slice(0,60) || item.name; }
      if (action === 'select' && versions.some(item => item.id === id)) record.activeChart = id;
      record.charts = action === 'delete' ? versions.filter(item => item.id !== id) : versions;
      const active = record.charts.find(item => item.id === record.activeChart) || record.charts[0];
      record.activeChart = active?.id || ''; record.chart = active?.chart; record.lyric = active?.lyric || record.lyric;
      store.put(record);
    }; return request;
  });
  revoke(key);
  return result;
}
export function yrcChart(text, duration, hash) {
  const lines = [], words = [];
  for (const raw of text.split(/\r?\n/)) {
    const head = raw.match(/^\[(\d+),(\d+)\]/); if (!head) continue;
    const tokens = [...raw.matchAll(/\((\d+),(\d+),\d+\)([^()]+)/g)];
    const rawContent = tokens.map(t => t[3]).join(''), content = stripSingerPrefix(rawContent), time = Number(head[1]) / 1000;
    let prefixRemaining = rawContent.length - content.length;
    const line = lines.length, playable = parseLrc(`[${Math.floor(time / 60)}:${time % 60}]${content}`)[0]?.playable ?? false;
    lines.push({ text: content, time, playable }); if (!playable) continue;
    for (const token of tokens) {
      const skip = Math.min(prefixRemaining, token[3].length); prefixRemaining -= skip;
      const chars = token[3].slice(skip).normalize('NFC').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu) || []; if (!chars.length) continue;
      if (chars.length !== 1 && !/[\p{Script=Hiragana}\p{Script=Katakana}ー]/u.test(token[3])) throw new Error('该 YRC 不是逐字时间轴，不能均分汉字时间');
      words.push({ char: chars.join(''), start: Number(token[1]) / 1000, end: (Number(token[1]) + Number(token[2])) / 1000, line });
    }
  }
  words.sort((a, b) => a.start - b.start);
  const chart = { version: 2, method: 'provider-character-timestamps', audioSha256: hash, duration, lines, words, beats: [], bpm: 0, beatMethod: 'none', review: { required: false } };
  repairKnownTiming(chart);
  makeChart(chart, duration); return chart;
}
async function inspectAudio(audio) {
  const url = URL.createObjectURL(audio), element = new Audio(); element.preload = 'metadata';
  try { return await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(new Error('音频读取超时')), 15000); element.onloadedmetadata = () => { clearTimeout(timer); Number.isFinite(element.duration) && element.duration > 0 ? resolve(element.duration) : reject(new Error('音频时长无效')); }; element.onerror = () => { clearTimeout(timer); reject(new Error('浏览器不支持此音频，请转换成 MP3 或 WAV')); }; element.src = url; }); }
  finally { element.removeAttribute('src'); element.load(); URL.revokeObjectURL(url); }
}
export async function importSong(audio, lyric, metadata = {}, progress = () => {}, convertedOnce = false) {
  const isVideo = isVideoFile(audio);
  const maxSize = isVideo ? 150 * 1024 * 1024 : 80 * 1024 * 1024;
  if (!audio?.size || audio.size > maxSize) throw new Error(isVideo ? '请选择 150MB 以内的视频文件' : '请选择 80MB 以内的音频');
  if (lyric?.size > 2 * 1024 * 1024) throw new Error('歌词不能超过 2MB');
  const rawCover = metadata.coverFile instanceof Blob ? metadata.coverFile : (metadata.cover instanceof Blob ? metadata.cover : null);
  let coverBlob = rawCover ? await normalizeCoverBlob(rawCover) : undefined;

  // 上传视频音源时，优先自动截取一帧作为默认封面并尝试由后端抽离纯 MP3 音轨
  if (isVideo && !convertedOnce) {
    if (!coverBlob) {
      progress('正在读取视频画面作为封面…');
      const thumb = await extractVideoThumbnail(audio);
      if (thumb) coverBlob = thumb;
    }
    progress('正在从视频提取纯音频…');
    try {
      const form = new FormData();
      form.set('audio', audio, audio.name || 'video.mp4');
      const converted = await catalogApi('prepare', { method: 'POST', body: form, signal: AbortSignal.timeout(150000) });
      const mp3Name = (audio.name || 'video').replace(/\.[^.]+$/, '') + '.mp3';
      const extracted = new File([Uint8Array.from(atob(converted.audio), c => c.charCodeAt(0))], mp3Name, { type: 'audio/mpeg' });
      const defaultTitle = metadata.title || audio.name?.replace(/\.[^.]+$/, '') || '视频音源';
      return importSong(extracted, lyric, { ...metadata, title: defaultTitle, coverFile: coverBlob }, progress, true);
    } catch {
      // 后端不可用时，尝试直接使用浏览器原生解码视频音轨
      progress('曲库服务未连接，尝试直接导入视频音轨…');
    }
  }

  progress('正在保存到此设备…');
  const bytes = await audio.arrayBuffer(), hash = await sha256Hex(bytes);
  const text = lyric?.size ? await lyric.text() : ''; let chart, duration;
  try { duration = await inspectAudio(audio); } catch {
    if (convertedOnce) throw new Error('转换后的音频仍无法播放，请使用 MP3、WAV 或 MP4');
    progress('浏览器不支持此格式，正在临时转换…');
    const form = new FormData(); form.set('audio', audio, audio.name || 'song.audio');
    const converted = await catalogApi('prepare', { method: 'POST', body: form, signal: AbortSignal.timeout(130000) });
    const file = new File([Uint8Array.from(atob(converted.audio), c => c.charCodeAt(0))], audio.name || 'song.mp3', { type: 'audio/mpeg' });
    return importSong(file, lyric, { ...metadata, coverFile: coverBlob, id: metadata.id || `device-${hash.slice(0, 24)}` }, progress, true);
  }
  if (metadata.duration && duration && duration < metadata.duration - Math.max(5, metadata.duration * .03)) throw new Error('音源仅提供试听片段，不能导入为完整歌曲');
  if (metadata.chart) {
    chart = structuredClone(metadata.chart);
    if (chart.audioSha256 !== hash) throw new Error('压缩包中的谱面与音频不匹配');
    makeChart(chart, duration);
  } else if (text && /\[\d+,\d+\]/.test(text)) chart = yrcChart(text, duration, hash);
  const id = metadata.id || `device-${hash.slice(0, 24)}`;
  const { chart: suppliedChart, coverFile: suppliedCoverFile, ...songMetadata } = metadata;
  if (songMetadata.cover instanceof Blob) delete songMetadata.cover;
  const song = { id, sourceId: String(id), source: 'upload', artist: isVideo ? '视频导入' : '我的导入', title: audio.name?.replace(/\.[^.]+$/, '') || '我的歌曲', mood: 'dream', label: '此设备', ...songMetadata, duration: duration || 0, available: true };
  // Save the original first; a failed remote alignment must not lose the local import.
  await saveSong(song, audio, chart, text, coverBlob);
  if (text && !chart && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) {
    progress('音频已保存在此设备，正在临时制谱…');
    const form = new FormData(); form.set('audio', audio, audio.name || 'song.mp3'); form.set('lyrics', lyric, 'song.lrc');
    form.set('backend', advancedEnabled ? 'whisperx' : 'lite');
    const result = await catalogApi('prepare', { method: 'POST', body: form, signal: AbortSignal.timeout(31 * 60 * 1000) });
    chart = result.chart; audio = new Blob([Uint8Array.from(atob(result.audio), c => c.charCodeAt(0))], { type: 'audio/mpeg' }); song.duration = chart.duration;
    await saveSong(song, audio, chart, text, coverBlob);
  }
  progress(chart ? '已保存到此设备，可以演奏' : '音频已保存；可欣赏播放或进入制谱模式手动/自动制谱');
  return song;
}
export async function downloadSong(song, progress) {
  const source = song.source || 'netease';
  const query = `source=${encodeURIComponent(source)}&id=${encodeURIComponent(song.sourceId)}`;
  progress(source === 'bilibili' ? '正在提取视频音轨并匹配歌词…' : '正在获取音频与歌词…');
  const data = await catalogApi(`resource?${query}`);
  const audio = await catalogBlob(`audio?${query}`);
  const yrc = data.yrc || '';
  const lrc = data.lrc || '';
  const mergedMeta = { ...song, ...data.song };
  if (source === 'bilibili' || source === 'kugou') {
    // 视频可能含片头片尾，酷狗 KRC 偶尔含非单字时间轴；优先逐字 YRC，失败平滑降级到 LRC 或纯音频
    if (yrc) {
      try {
        return await importSong(audio, new File([yrc], 'song.yrc'), mergedMeta, progress);
      } catch { /* YRC 校验不通过时降级 LRC */ }
    }
    if (lrc) {
      try {
        return await importSong(audio, new File([lrc], 'song.lrc'), mergedMeta, progress);
      } catch { /* 自动制谱失败时保留已下载音频 */ }
    }
    return importSong(audio, null, mergedMeta, progress);
  }
  const text = yrc || lrc;
  const lyricFile = text ? new File([text], yrc ? 'song.yrc' : 'song.lrc') : null;
  return importSong(audio, lyricFile, mergedMeta, progress);
}
