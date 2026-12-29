import { deviceRecords, songKey, chartVersions, changeChartVersion, updateSongCover, isValidCoverFile } from './device-library.mjs';
import { parseLrc, makeChart, stripSingerPrefix } from './engine.mjs';
import { regenerateChart } from './rechart.mjs';
import { sha256Hex, randomId } from './crypto-utils.mjs';
// 模块图成功解析并执行到这里，说明内核不旧：告诉 boot-guard.js 撤掉兼容提示。
if (typeof window !== 'undefined') window.melodyBooted?.();

const chars = text => stripSingerPrefix(text).normalize('NFC').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu) || [];
const UPCOMING_LANES = [0, 1, 2, 3, 2, 1];
const MAX_KEPT_SESSIONS = 3;

export function upcomingLane(index) {
  return UPCOMING_LANES[((index % UPCOMING_LANES.length) + UPCOMING_LANES.length) % UPCOMING_LANES.length];
}

export function noteLaneColor(lane) {
  const n = Number.isInteger(lane) ? lane : 0;
  return ((n % 4) + 4) % 4;
}

export function editableLyrics(text) {
  if (/\[\d+,\d+\]/.test(text)) return text.split(/\r?\n/).filter(line => /^\[\d+,\d+\]/.test(line)).map(line => line.replace(/^\[\d+,\d+\]/, '').replace(/\(\d+,\d+,\d+\)/g, '')).map(stripSingerPrefix).join('\n');
  const lines = parseLrc(text);
  return lines.length ? lines.filter(line => line.playable).map(line => line.text).join('\n') : text.split(/\r?\n/).map(stripSingerPrefix).join('\n');
}

export function reconcileLyrics(text, recorded) {
  const lines = text.split(/\r?\n/).map(text => ({ text, playable: true })).filter(line => chars(line.text).length);
  const tokens = lines.flatMap((line, index) => chars(line.text).map(char => ({ char, line: index })));
  let prefix = 0;
  while (prefix < recorded.length && tokens[prefix]?.char === recorded[prefix].char) prefix++;
  return { lines, tokens, words: recorded.slice(0, prefix).map((word, i) => ({ ...word, line: tokens[i].line })) };
}

export function replaceLyricLine(lines, tokens, words, line, text) {
  const nextLines = lines.map((item, i) => i === line ? { ...item, text } : item);
  const nextTokens = [], nextWords = [];
  nextLines.forEach((item, i) => {
    if (i === line) chars(text).forEach(char => { nextTokens.push({ char, line: i }); nextWords.push(null); });
    else tokens.forEach((token, j) => { if (token.line === i) { nextTokens.push(token); nextWords.push(words[j] || null); } });
  });
  return { lines: nextLines, tokens: nextTokens, words: nextWords };
}

export function fillWithinLines(words) {
  return words.map((word, i) => word ? { ...word, end: words[i + 1]?.line === word.line ? words[i + 1].start : word.end } : null);
}

export function previousLineEnd(words, line) {
  return words.filter(word => word && word.line < line).at(-1)?.end || 0;
}

export function rewindTargetTime(words, cursor, selectedLine) {
  if (words[cursor]?.start !== undefined) return Math.max(0, words[cursor].start - 0.5);
  for (let i = Math.min(cursor - 1, words.length - 1); i >= 0; i--) {
    if (words[i]?.start !== undefined) return Math.max(0, words[i].start - 0.35);
  }
  return Math.max(0, previousLineEnd(words, selectedLine) - 0.3);
}

export function releaseWordEnd(words, held, currentTime, duration, autoFill) {
  const word = words[held];
  if (!word) return null;
  const validDuration = Number.isFinite(duration) && duration > 0 ? duration : Math.max(word.end || 0, currentTime || 0, word.start + 0.15);
  const nextWord = words.slice(held + 1).find(Boolean);
  const following = nextWord?.start ?? validDuration;
  const upperBound = Math.min(following, validDuration);
  if (autoFill && words[held + 1]?.line === word.line && Number.isFinite(words[held + 1].start)) {
    return Math.max(word.start + 0.01, Math.min(upperBound, words[held + 1].start));
  }
  const desired = Math.max(word.start + 0.04, Number.isFinite(currentTime) ? currentTime : word.start + 0.04);
  return Math.max(word.start + 0.01, Math.min(upperBound, desired));
}

export function buildSavedChart({ lines, tokens, words, hash, duration, autoFill }) {
  const filledAll = autoFill ? fillWithinLines(words) : words.map(word => word ? { ...word } : null);
  const recordedWords = filledAll.filter(Boolean);
  if (!recordedWords.length) throw new Error('请至少录制一个字后再保存');
  const recordedLines = new Set(recordedWords.map(word => word.line));
  const finalLines = lines.map((line, i) => ({
    ...line,
    playable: line.playable !== false,
    practiceOnly: recordedLines.has(i) ? false : Boolean(line.practiceOnly),
    time: recordedWords.find(word => word.line === i)?.start ?? (Number.isFinite(line.time) ? line.time : 0)
  }));
  const partial = recordedWords.length < tokens.length;
  const chart = {
    version: 2,
    method: 'manual',
    audioSha256: hash,
    duration,
    words: recordedWords,
    lines: finalLines,
    beats: [],
    partial,
    totalChars: tokens.length
  };
  makeChart(chart, duration);
  return { chart, filledAll, finalLines, partial, recordedCount: recordedWords.length };
}

export function restoreEditorFromChart(chart, fullLyric = '') {
  const chartWords = chart?.words || [];
  const rawLines = Array.isArray(chart?.lines) ? chart.lines : [];
  const hasPartialLines = Boolean(chart?.partial) || rawLines.some((line, i) => chars(line?.text || '').length && !chartWords.some(word => word.line === i));

  if (hasPartialLines && rawLines.length) {
    const keptIndices = [];
    const lineMap = new Map();
    rawLines.forEach((line, oldIndex) => {
      if (chars(line?.text || '').length || chartWords.some(word => word.line === oldIndex)) {
        lineMap.set(oldIndex, keptIndices.length);
        keptIndices.push(oldIndex);
      }
    });
    const nextLines = keptIndices.map(old => ({ ...structuredClone(rawLines[old]), playable: true }));
    const nextTokens = [];
    const nextWords = [];
    const wordsByLine = new Map();
    for (let i = 0; i < chartWords.length; i++) {
      const word = chartWords[i];
      const mappedLine = lineMap.get(word.line);
      if (mappedLine === undefined) continue;
      if (!wordsByLine.has(mappedLine)) wordsByLine.set(mappedLine, []);
      wordsByLine.get(mappedLine).push({
        ...word,
        line: mappedLine,
        lane: Number.isInteger(word.lane) ? noteLaneColor(word.lane) : upcomingLane(i)
      });
    }
    nextLines.forEach((line, lineIdx) => {
      const lineChars = chars(line.text);
      const savedList = wordsByLine.get(lineIdx) || [];
      let ptr = 0;
      for (const char of lineChars) {
        nextTokens.push({ char, line: lineIdx });
        if (ptr < savedList.length && savedList[ptr].char === char) {
          nextWords.push(savedList[ptr++]);
        } else {
          nextWords.push(null);
        }
      }
      while (ptr < savedList.length) {
        const extra = savedList[ptr++];
        nextTokens.push({ char: extra.char, line: lineIdx });
        nextWords.push(extra);
      }
    });
    let nextCursor = nextWords.findIndex(word => !word);
    if (nextCursor < 0) nextCursor = nextTokens.length;
    return {
      lines: nextLines,
      tokens: nextTokens,
      words: nextWords,
      cursor: nextCursor,
      selectedLine: nextTokens[nextCursor]?.line ?? 0
    };
  }

  const usedLines = [...new Set(chartWords.map(word => word.line))].sort((a, b) => a - b);
  const lineMap = new Map(usedLines.map((old, i) => [old, i]));
  const nextLines = usedLines.map(old => structuredClone(rawLines[old] || { text: '', playable: true }));
  const nextTokens = chartWords.map(word => ({ char: word.char, line: lineMap.get(word.line) }));
  const nextWords = chartWords.map((word, i) => ({
    ...word,
    line: lineMap.get(word.line),
    lane: Number.isInteger(word.lane) ? noteLaneColor(word.lane) : upcomingLane(i)
  }));
  if (fullLyric) {
    const extraLines = editableLyrics(fullLyric).split(/\r?\n/).map(text => ({ text, playable: true })).filter(line => chars(line.text).length);
    if (extraLines.length > nextLines.length) {
      for (let i = nextLines.length; i < extraLines.length; i++) {
        const lineIdx = nextLines.length;
        nextLines.push(extraLines[i]);
        for (const char of chars(extraLines[i].text)) {
          nextTokens.push({ char, line: lineIdx });
          nextWords.push(null);
        }
      }
    }
  }
  let nextCursor = nextWords.findIndex(word => !word);
  if (nextCursor < 0) nextCursor = nextTokens.length;
  return {
    lines: nextLines,
    tokens: nextTokens,
    words: nextWords,
    cursor: nextCursor,
    selectedLine: nextTokens[nextCursor]?.line ?? 0
  };
}

let cachedSessionDbPromise = null;
function openSessionDb() {
  if (cachedSessionDbPromise) return cachedSessionDbPromise;
  cachedSessionDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('melody-chart-sessions', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('sessions')) {
        request.result.createObjectStore('sessions');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); cachedSessionDbPromise = null; };
      db.onclose = () => { cachedSessionDbPromise = null; };
      resolve(db);
    };
    request.onerror = () => { cachedSessionDbPromise = null; reject(request.error); };
  });
  return cachedSessionDbPromise;
}

async function sessionStore(mode, action) {
  const db = await openSessionDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('sessions', mode);
    const request = action(transaction.objectStore('sessions'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

async function pruneOldSessions(keepId) {
  try {
    const db = await openSessionDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('sessions', 'readwrite');
      const store = tx.objectStore('sessions');
      const req = store.openCursor();
      const primaries = [];
      const draftKeys = new Set();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const key = String(cursor.key);
          if (key.endsWith(':draft')) draftKeys.add(key);
          else primaries.push({ key, created: cursor.value?.created || 0 });
          cursor.continue();
          return;
        }
        primaries.sort((a, b) => b.created - a.created);
        const keep = new Set([keepId, ...primaries.slice(0, MAX_KEPT_SESSIONS).map(item => item.key)]);
        for (const item of primaries) {
          if (!keep.has(item.key)) {
            store.delete(item.key);
            store.delete(`${item.key}:draft`);
          }
        }
        for (const draftKey of draftKeys) {
          const baseKey = draftKey.slice(0, -6);
          if (!keep.has(baseKey)) store.delete(draftKey);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } catch { /* 清理失败不影响主流程 */ }
}

function safeCoverUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(url)) return url;
  try {
    const parsed = new URL(url, location.href);
    return ['http:', 'https:', 'blob:'].includes(parsed.protocol) ? parsed.href : '';
  } catch { return ''; }
}

export async function openChartEditor({ song, bytes, alignment, volume }) {
  const id = randomId();
  const cleanSong = song ? { ...song } : {};
  if (typeof cleanSong.cover === 'string' && cleanSong.cover.startsWith('blob:')) delete cleanSong.cover;
  await sessionStore('readwrite', store => store.put({ song: cleanSong, bytes, alignment, volume, created: Date.now() }, id));
  await pruneOldSessions(id);
  location.assign(`./chart-editor.html?session=${encodeURIComponent(id)}`);
}

export async function mountChartEditor() {
  const id = new URLSearchParams(location.search).get('session');
  const session = id && await sessionStore('readonly', store => store.get(id));
  const draftKey = id ? `${id}:draft` : '';
  const draft = draftKey && await sessionStore('readonly', store => store.get(draftKey));
  const $ = selector => document.querySelector(selector);

  const closeBtn = $('[data-action="close"]');
  const statusEl = $('.studio-status');
  closeBtn.onclick = () => location.assign('./index.html');
  if (!session) { statusEl.textContent = '请从歌曲设置进入制谱模式'; return; }

  const { song, bytes, alignment, volume } = session;
  const audioUrl = URL.createObjectURL(new Blob([bytes]));
  const audio = new Audio(audioUrl);
  audio.volume = Number.isFinite(volume) ? volume : 0.7;

  // 缓存高频使用的 DOM 节点，避免每帧 querySelector
  const titleEl = $('h2');
  const chartNameEl = $('.chart-name');
  const timeEl = $('.studio-time');
  const seekEl = $('.studio-seek');
  const wordsContainer = $('.studio-words');
  const lineNumberEl = $('.line-number');
  const lineTextEl = $('.line-text');
  const lyricsEl = $('.studio-lyrics');
  const boardEl = $('.studio-board');
  const notesLayer = $('.studio-notes');
  const autoFillEl = $('.auto-fill');
  const toastEl = $('.studio-toast');
  const playBtn = $('[data-action="play"]');
  const saveBtn = $('[data-action="save"]');
  const rechartBtn = $('[data-action="rechart"]');
  const managerDialog = $('.chart-manager');
  const resetDialog = $('.reset-confirm');
  const coverDialog = $('.cover-dialog');
  const coverTriggerBtn = $('[data-action="cover"]');
  const coverThumbImg = $('.studio-cover-thumb img');
  const coverPreviewEl = $('.cover-preview');
  const coverPreviewImg = $('.cover-preview img');
  const coverFileInput = $('.cover-file-input');
  const coverFileNameEl = $('.cover-file-name');
  const coverSaveBtn = $('[data-action="cover-save"]');
  const coverResetBtn = $('[data-action="cover-reset"]');
  const padButtons = [...document.querySelectorAll('[data-lane]')];

  titleEl.textContent = `${song.title} · ${song.artist}`;

  let lines = [], tokens = [], words = [], cursor = 0, selectedLine = 0;
  let held = null, heldLane = null, saving = false, frame = 0, dirty = false;
  let visualIndex = 0, activeName = '新谱面', targetedWord = false;
  let recordedCount = 0;
  let wordButtons = [];
  let boardHeight = boardEl.clientHeight || 360;
  let boardDirty = true;
  let seeking = false;
  let lastTimeText = '';
  let lastSeekMax = 1;
  let persistTimer = 0;
  let persistDirty = false;
  let autoFillEnabled = (draft?.autoFill ?? session.autoFill) !== false;

  // 封面相关状态
  let activeCoverObjectUrl = '';
  let pendingCoverFile = null;
  let pendingCoverPreviewUrl = '';
  let hasCustomCover = false;
  let fallbackCoverUrl = safeCoverUrl(song.cover);

  // 音符 DOM 复用池
  const recordedNodes = new Map();
  const upcomingNodes = [];

  const history = [], future = [];
  const snapshot = () => ({
    lines,
    tokens,
    words: words.slice(),
    cursor,
    selectedLine,
    activeName
  });
  const remember = () => {
    history.push(snapshot());
    if (history.length > 100) history.shift();
    future.length = 0;
  };

  autoFillEl.checked = autoFillEnabled;
  autoFillEl.onchange = () => {
    autoFillEnabled = autoFillEl.checked;
    schedulePersist();
  };

  const status = text => { statusEl.textContent = text; };
  function toast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { toastEl.hidden = true; }, 4500);
  }

  function updateCoverDisplay(coverBlob) {
    if (activeCoverObjectUrl) {
      URL.revokeObjectURL(activeCoverObjectUrl);
      activeCoverObjectUrl = '';
    }
    hasCustomCover = coverBlob instanceof Blob;
    const url = hasCustomCover ? (activeCoverObjectUrl = URL.createObjectURL(coverBlob)) : fallbackCoverUrl;
    if (coverThumbImg) {
      if (url) {
        coverThumbImg.src = url;
        coverThumbImg.hidden = false;
        coverTriggerBtn?.classList.add('has-cover');
      } else {
        coverThumbImg.removeAttribute('src');
        coverThumbImg.hidden = true;
        coverTriggerBtn?.classList.remove('has-cover');
      }
    }
    if (coverResetBtn) coverResetBtn.hidden = !hasCustomCover;
    return url;
  }

  function setCoverDialogPreview(url, noteText = '') {
    if (!coverPreviewImg || !coverPreviewEl) return;
    if (url) {
      coverPreviewImg.src = url;
      coverPreviewImg.hidden = false;
      coverPreviewEl.classList.add('has-cover');
    } else {
      coverPreviewImg.removeAttribute('src');
      coverPreviewImg.hidden = true;
      coverPreviewEl.classList.remove('has-cover');
    }
    if (coverFileNameEl) coverFileNameEl.textContent = noteText;
  }

  function clearPendingCover() {
    pendingCoverFile = null;
    if (pendingCoverPreviewUrl) {
      URL.revokeObjectURL(pendingCoverPreviewUrl);
      pendingCoverPreviewUrl = '';
    }
    if (coverFileInput) coverFileInput.value = '';
    if (coverSaveBtn) coverSaveBtn.disabled = true;
  }

  function pickCoverFile(file) {
    if (!file) return;
    if (!isValidCoverFile(file)) {
      toast('请选择 15MB 以内的 JPG、PNG、WebP、GIF 或 AVIF 图片');
      if (coverFileInput) coverFileInput.value = '';
      return;
    }
    clearPendingCover();
    pendingCoverFile = file;
    pendingCoverPreviewUrl = URL.createObjectURL(file);
    setCoverDialogPreview(pendingCoverPreviewUrl, `已选择：${file.name}`);
    if (coverSaveBtn) coverSaveBtn.disabled = false;
  }

  function openCoverDialog() {
    release();
    pause();
    flushPersist();
    clearPendingCover();
    const currentUrl = activeCoverObjectUrl || fallbackCoverUrl;
    setCoverDialogPreview(currentUrl, hasCustomCover ? '当前使用自定义封面' : currentUrl ? '当前使用歌曲默认封面' : '暂无封面，可上传一张图片');
    if (coverResetBtn) coverResetBtn.hidden = !hasCustomCover;
    coverDialog?.showModal();
  }

  function pause() {
    audio.pause();
    playBtn.innerHTML = '<svg viewBox="0 0 32 32"><path d="m11 6 15 10-15 10Z"/></svg>';
    playBtn.setAttribute('aria-label', '继续录制');
    playBtn.title = '继续录制';
  }

  // 仅写入轻量草稿（不含音频二进制 bytes），并用防抖避免按键期间阻塞主线程
  function writeDraftNow() {
    if (!draftKey) return;
    persistDirty = false;
    const payload = { lines, tokens, words, cursor, selectedLine, activeName, autoFill: autoFillEnabled, updatedAt: Date.now() };
    sessionStore('readwrite', store => store.put(payload, draftKey)).catch(() => status('草稿保存失败'));
  }

  function schedulePersist() {
    persistDirty = true;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(writeDraftNow, 350);
  }

  function flushPersist() {
    clearTimeout(persistTimer);
    if (persistDirty) writeDraftNow();
  }

  function seek(time) {
    if (!Number.isFinite(time)) return;
    const maxTime = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Infinity;
    audio.currentTime = Math.max(0, Math.min(maxTime, time));
    boardDirty = true;
  }

  function setPadPressed(lane, pressed) {
    const btn = padButtons[lane];
    if (btn) btn.classList.toggle('is-pressed', pressed);
  }

  function clearPressedPads() {
    padButtons.forEach(btn => btn.classList.remove('is-pressed'));
  }

  function release(onlyLane = null) {
    if (onlyLane !== null && heldLane !== null && heldLane !== onlyLane) return false;
    if (held === null) return false;
    const heldIndex = held;
    if (words[heldIndex]) {
      const nextEnd = releaseWordEnd(words, heldIndex, audio.currentTime, audio.duration, autoFillEnabled);
      if (nextEnd !== null && nextEnd !== words[heldIndex].end) {
        words[heldIndex] = { ...words[heldIndex], end: nextEnd };
        boardDirty = true;
      }
    }
    const stopAfter = cursor === tokens.length || Boolean(words[cursor]);
    held = null;
    heldLane = null;
    if (stopAfter) pause();
    schedulePersist();
    return true;
  }

  function updateStatusText() {
    status(`已录 ${recordedCount}/${tokens.length} · ${tokens[cursor] ? `当前：${tokens[cursor].char}` : '可保存或选择歌词修改'}`);
  }

  function updateLineEditor() {
    lineNumberEl.textContent = `第 ${selectedLine + 1} 句`;
    lineTextEl.value = lines[selectedLine]?.text || '';
  }

  function scrollCurrentWordIntoView() {
    const nextBtn = wordButtons[cursor];
    if (!nextBtn) return;
    const containerRect = wordsContainer.getBoundingClientRect();
    const btnRect = nextBtn.getBoundingClientRect();
    const top = btnRect.top - containerRect.top + wordsContainer.scrollTop;
    const bottom = top + btnRect.height;
    const viewTop = wordsContainer.scrollTop;
    const viewBottom = viewTop + wordsContainer.clientHeight;
    if (top < viewTop + 6 || bottom > viewBottom - 6) {
      wordsContainer.scrollTop = Math.max(0, top - 24);
    }
  }

  function selectWord(index) {
    if (index < 0 || index >= tokens.length) return;
    release();
    pause();
    const prevCursor = cursor;
    const prevLine = selectedLine;
    cursor = index;
    targetedWord = true;
    selectedLine = tokens[index].line;
    seek((words[index]?.start ?? lines[selectedLine]?.time ?? previousLineEnd(words, selectedLine)) - 0.5);
    updateWordFocus(prevCursor, prevLine);
    schedulePersist();
  }

  function updateWordFocus(prevCursor, prevLine) {
    if (prevCursor !== cursor && wordButtons[prevCursor]) {
      wordButtons[prevCursor].classList.remove('next');
      wordButtons[prevCursor].classList.toggle('recorded', Boolean(words[prevCursor]));
    }
    if (wordButtons[cursor]) {
      wordButtons[cursor].classList.add('next');
      wordButtons[cursor].classList.toggle('recorded', Boolean(words[cursor]));
    }
    scrollCurrentWordIntoView();
    if (prevLine !== selectedLine) updateLineEditor();
    updateStatusText();
    boardDirty = true;
  }

  // 全量重建歌词区（仅在加载谱面、编辑歌词、撤销重做、重置时调用），时间复杂度 O(N)
  function render({ syncLyricsTextarea = true, persistDraft = true } = {}) {
    recordedCount = 0;
    const tokensByLine = Array.from({ length: lines.length }, () => []);
    for (let i = 0; i < tokens.length; i++) {
      if (words[i]) recordedCount++;
      const lineIdx = tokens[i].line;
      if (tokensByLine[lineIdx]) tokensByLine[lineIdx].push(i);
    }

    wordButtons = new Array(tokens.length);
    const fragment = document.createDocumentFragment();
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];
      const row = document.createElement('div');
      row.className = 'studio-phrase' + (line.practiceOnly ? ' review' : '');

      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'phrase-select';
      select.dataset.line = String(lineIndex);
      select.textContent = String(lineIndex + 1);
      select.title = '选择这一句';
      select.setAttribute('aria-label', `选择第 ${lineIndex + 1} 句`);
      row.append(select);

      if (line.practiceOnly) {
        const tag = document.createElement('span');
        tag.className = 'review-tag';
        tag.textContent = '待校准';
        tag.title = '自动对齐标记为待校准；计分模式仍会照常演奏这些字';
        row.append(tag);
      }

      const indices = tokensByLine[lineIndex];
      for (let k = 0; k < indices.length; k++) {
        const i = indices[k];
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.word = String(i);
        button.textContent = tokens[i].char;
        if (words[i]) button.classList.add('recorded');
        if (i === cursor) button.classList.add('next');
        button.title = `第 ${i + 1} 字：${tokens[i].char}`;
        wordButtons[i] = button;
        row.append(button);
      }
      fragment.append(row);
    }

    wordsContainer.replaceChildren(fragment);
    scrollCurrentWordIntoView();
    updateLineEditor();
    if (syncLyricsTextarea) lyricsEl.value = lines.map(line => line.text).join('\n');
    chartNameEl.textContent = activeName;
    updateStatusText();
    boardDirty = true;
    if (persistDraft) schedulePersist();
  }

  // 事件委托处理歌词字与句号点击
  wordsContainer.onclick = event => {
    const wordBtn = event.target.closest('button[data-word]');
    if (wordBtn) { selectWord(Number(wordBtn.dataset.word)); return; }
    const lineBtn = event.target.closest('button[data-line]');
    if (lineBtn) {
      const targetLine = Number(lineBtn.dataset.line);
      const firstIndex = tokens.findIndex(token => token.line === targetLine);
      if (firstIndex >= 0) selectWord(firstIndex);
    }
  };

  function restore(value) {
    ({ lines, tokens, words, cursor, selectedLine, activeName } = value);
    words = words.slice();
    held = null;
    heldLane = null;
    seek(rewindTargetTime(words, cursor, selectedLine));
    render();
  }

  function loadChart(chart, name, fullLyric = '') {
    release();
    pause();
    const restored = restoreEditorFromChart(chart, fullLyric);
    lines = restored.lines;
    tokens = restored.tokens;
    words = restored.words;
    history.length = 0;
    future.length = 0;
    cursor = restored.cursor;
    visualIndex = cursor;
    selectedLine = restored.selectedLine;
    activeName = name;
    dirty = false;
    seek(cursor < tokens.length ? rewindTargetTime(words, cursor, selectedLine) : 0);
    render();
  }

  function tap(lane) {
    if (audio.paused || !tokens[cursor] || saving) return;
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
      status('正在等待音频加载完成…');
      return;
    }
    release();
    const time = audio.currentTime;
    let beforeIndex = -1;
    for (let i = cursor - 1; i >= 0; i--) {
      if (words[i]) { beforeIndex = i; break; }
    }
    const before = beforeIndex >= 0 ? words[beforeIndex] : null;
    let after = null;
    for (let i = cursor + 1; i < words.length; i++) {
      if (words[i]) { after = words[i]; break; }
    }
    if ((before && time <= before.start + 0.03) || (after && time >= after.start - 0.04) || time >= audio.duration - 0.015) {
      status('字点超出相邻字或曲尾的范围，请回到所选字或句的时间重录');
      return;
    }
    targetedWord = false;
    remember();

    if (before) {
      const nextBeforeEnd = autoFillEnabled && before.line === tokens[cursor].line ? time : Math.min(before.end, time);
      if (nextBeforeEnd !== before.end) {
        words[beforeIndex] = { ...before, end: nextBeforeEnd };
      }
    }

    const wasRecorded = Boolean(words[cursor]);
    const upperBound = Math.min(audio.duration, after?.start ?? audio.duration);
    const safeEnd = Math.min(upperBound, Math.max(time + 0.01, Math.min(upperBound, time + 0.15)));
    words[cursor] = { ...tokens[cursor], start: time, end: safeEnd, lane: noteLaneColor(lane) };
    if (!wasRecorded) recordedCount++;

    const prevCursor = cursor;
    const prevLine = selectedLine;
    held = cursor;
    heldLane = noteLaneColor(lane);
    cursor++;
    if (tokens[cursor]) selectedLine = tokens[cursor].line;
    dirty = true;

    // 增量更新当前 1~2 个字节点，避免重建整个歌词 DOM 与写回 textarea
    updateWordFocus(prevCursor, prevLine);
    schedulePersist();
  }

  function ensureNoteNode(poolNode, char, lane, recorded) {
    let node = poolNode;
    if (!node) {
      node = document.createElement('div');
      node.className = 'studio-note';
      const label = document.createElement('span');
      node.append(label);
      notesLayer.append(node);
    }
    const safeLane = noteLaneColor(lane);
    const laneStr = String(safeLane);
    if (node.dataset.lane !== laneStr) {
      node.dataset.lane = laneStr;
      node.style.left = `${safeLane * 25}%`;
    }
    node.classList.toggle('recorded-note', recorded);
    if (node.firstChild.textContent !== char) node.firstChild.textContent = char;
    return node;
  }

  function positionNoteNode(node, top, height) {
    const h = `${Math.round(height)}px`;
    if (node._lastHeight !== h) {
      node.style.height = h;
      node._lastHeight = h;
    }
    const transform = `translate3d(0, ${top.toFixed(1)}px, 0)`;
    if (node._lastTransform !== transform) {
      node.style.transform = transform;
      node._lastTransform = transform;
    }
  }

  const fmtTime = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

  function tick() {
    const time = audio.currentTime || 0;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 1;

    const timeText = `${fmtTime(time)} / ${fmtTime(duration)}`;
    if (timeText !== lastTimeText) {
      timeEl.textContent = timeText;
      lastTimeText = timeText;
    }
    if (duration !== lastSeekMax) {
      seekEl.max = duration;
      lastSeekMax = duration;
    }
    if (!seeking) seekEl.value = time;

    const diff = cursor - visualIndex;
    if (Math.abs(diff) > 0.001) {
      visualIndex += diff * 0.25;
      boardDirty = true;
    } else if (visualIndex !== cursor) {
      visualIndex = cursor;
      boardDirty = true;
    }

    if (!audio.paused || boardDirty) {
      boardDirty = false;
      const height = boardHeight || 360;
      const speed = height * 0.3;
      const hitY = height * 0.78;

      // 1. 更新屏幕内的已录制音符（复用节点）
      const visibleRecorded = new Set();
      for (let i = 0; i < words.length; i++) {
        const word = words[i];
        if (!word) continue;
        const bottom = hitY + (time - word.start) * speed;
        const length = Math.max(20, (word.end - word.start) * speed);
        const top = bottom - length;
        if (top < height && bottom > 0) {
          visibleRecorded.add(i);
          let node = recordedNodes.get(i);
          node = ensureNoteNode(node, word.char, word.lane, true);
          recordedNodes.set(i, node);
          positionNoteNode(node, top, length);
        }
      }
      for (const [i, node] of recordedNodes) {
        if (!visibleRecorded.has(i)) {
          node.remove();
          recordedNodes.delete(i);
        }
      }

      // 2. 更新接下来最多 7 个待录制音符（复用固定池）
      let usedUpcoming = 0;
      const limit = Math.min(tokens.length, cursor + 7);
      for (let i = cursor; i < limit; i++) {
        if (words[i]) continue;
        const lane = upcomingLane(i);
        const bottom = hitY - (i - visualIndex) * 65;
        const length = 48;
        const node = ensureNoteNode(upcomingNodes[usedUpcoming], tokens[i].char, lane, false);
        node.hidden = false;
        upcomingNodes[usedUpcoming] = node;
        positionNoteNode(node, bottom - length, length);
        usedUpcoming++;
      }
      for (let k = usedUpcoming; k < upcomingNodes.length; k++) {
        upcomingNodes[k].hidden = true;
      }
    }

    frame = requestAnimationFrame(tick);
  }

  function undoWord() {
    release();
    pause();
    if (history.length && !targetedWord) {
      future.push(snapshot());
      restore(history.pop());
      return;
    }
    targetedWord = false;
    let index = words[cursor] ? cursor : -1;
    if (index < 0) {
      for (let i = Math.min(cursor - 1, words.length - 1); i >= 0; i--) {
        if (words[i]) { index = i; break; }
      }
    }
    if (index < 0) return;
    future.push(snapshot());
    const old = words[index];
    words[index] = null;
    cursor = index;
    selectedLine = tokens[index].line;
    seek(old.start - 0.5);
    dirty = true;
    render();
    toast('已撤销这一个字，其余字点保留');
  }

  function redoWord() {
    release();
    pause();
    if (future.length) {
      history.push(snapshot());
      restore(future.pop());
    }
  }

  function redoLine(text) {
    release();
    pause();
    remember();
    const first = previousLineEnd(words, selectedLine);
    ({ lines, tokens, words } = replaceLyricLine(lines, tokens, words, selectedLine, text));
    cursor = tokens.findIndex(token => token.line === selectedLine);
    if (cursor < 0) cursor = tokens.findIndex((token, i) => !words[i]);
    if (cursor < 0) cursor = tokens.length;
    seek(first);
    dirty = true;
    render();
    toast('当前句已准备重录，其他句保留');
  }

  // 监听轨道区域高度变化，缓存 boardHeight
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(entries => {
      const nextHeight = entries[0]?.contentRect?.height;
      if (nextHeight && Math.abs(nextHeight - boardHeight) > 0.5) {
        boardHeight = nextHeight;
        boardDirty = true;
      }
    });
    observer.observe(boardEl);
  } else {
    window.addEventListener('resize', () => {
      boardHeight = boardEl.clientHeight || 360;
      boardDirty = true;
    });
  }

  // 封面修改交互绑定
  coverTriggerBtn?.addEventListener('click', openCoverDialog);
  $('[data-action="cover-close"]')?.addEventListener('click', () => {
    clearPendingCover();
    coverDialog?.close();
  });
  coverFileInput?.addEventListener('change', event => {
    pickCoverFile(event.target.files?.[0]);
  });
  coverPreviewEl?.addEventListener('dragover', event => {
    event.preventDefault();
    coverPreviewEl.classList.add('drag-over');
  });
  coverPreviewEl?.addEventListener('dragleave', () => {
    coverPreviewEl.classList.remove('drag-over');
  });
  coverPreviewEl?.addEventListener('drop', event => {
    event.preventDefault();
    coverPreviewEl.classList.remove('drag-over');
    pickCoverFile(event.dataTransfer?.files?.[0]);
  });
  coverSaveBtn?.addEventListener('click', async () => {
    if (!pendingCoverFile) return;
    coverSaveBtn.disabled = true;
    try {
      const savedBlob = await updateSongCover(song, pendingCoverFile);
      updateCoverDisplay(savedBlob);
      clearPendingCover();
      coverDialog?.close();
      toast('封面已更新，返回曲库即可生效');
    } catch (error) {
      toast(`封面保存失败：${error.message}`);
      coverSaveBtn.disabled = false;
    }
  });
  coverResetBtn?.addEventListener('click', async () => {
    coverResetBtn.disabled = true;
    try {
      await updateSongCover(song, null);
      const url = updateCoverDisplay(null);
      clearPendingCover();
      setCoverDialogPreview(url, url ? '已恢复歌曲默认封面' : '已清除自定义封面');
      toast('已恢复默认封面');
    } catch (error) {
      toast(`恢复失败：${error.message}`);
    } finally {
      coverResetBtn.disabled = false;
    }
  });

  $('[data-action="undo"]').onclick = undoWord;
  $('[data-action="redo"]').onclick = redoWord;
  $('[data-action="reset"]').onclick = () => { release(); pause(); resetDialog.showModal(); };
  $('[data-action="reset-cancel"]').onclick = () => resetDialog.close();
  $('[data-action="reset-confirm"]').onclick = () => {
    remember();
    words = tokens.map(() => null);
    cursor = 0;
    selectedLine = 0;
    seek(0);
    render();
    resetDialog.close();
    toast('本次录制已重置，已保存谱面保留');
  };
  $('[data-action="redo-line"]').onclick = () => redoLine(lineTextEl.value);
  lineTextEl.onfocus = () => { release(); pause(); };
  lineTextEl.onchange = () => redoLine(lineTextEl.value);
  lyricsEl.onfocus = () => { release(); pause(); };
  lyricsEl.onchange = () => {
    release();
    pause();
    remember();
    const nextLines = lyricsEl.value.split(/\r?\n/).map(text => ({ text, playable: true })).filter(line => chars(line.text).length);
    // 按顺序匹配未改动的句子，保留其已录字点
    const nextTokens = [], nextWords = [];
    let oldStart = 0;
    nextLines.forEach((line, i) => {
      const match = lines.findIndex((old, j) => j >= oldStart && old.text === line.text);
      if (match >= 0) {
        oldStart = match + 1;
        tokens.forEach((token, j) => {
          if (token.line === match) {
            nextTokens.push({ ...token, line: i });
            nextWords.push(words[j] ? { ...words[j], line: i } : null);
          }
        });
      } else {
        chars(line.text).forEach(char => { nextTokens.push({ char, line: i }); nextWords.push(null); });
      }
    });
    lines = nextLines;
    tokens = nextTokens;
    words = nextWords;
    cursor = words.findIndex(word => !word);
    if (cursor < 0) cursor = tokens.length;
    selectedLine = tokens[cursor]?.line || 0;
    dirty = true;
    render({ syncLyricsTextarea: false });
  };
  $('.studio-file input').onchange = async event => {
    const file = event.target.files[0];
    if (file) {
      lyricsEl.value = editableLyrics(await file.text());
      lyricsEl.onchange();
    }
  };
  $('[data-action="lyrics"]').onclick = () => document.querySelector('.studio-page').classList.toggle('lyrics-open');

  seekEl.onpointerdown = () => { seeking = true; };
  seekEl.onpointerup = seekEl.onpointercancel = () => { seeking = false; };
  seekEl.oninput = event => { release(); pause(); seek(Number(event.target.value)); };
  seekEl.onchange = () => { seeking = false; };

  padButtons.forEach(button => {
    const lane = Number(button.dataset.lane);
    button.onpointerdown = event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      setPadPressed(lane, true);
      tap(lane);
    };
    button.onpointerup = button.onpointercancel = () => {
      setPadPressed(lane, false);
      release(lane);
    };
  });

  playBtn.onclick = async () => {
    if (!audio.paused) {
      release();
      pause();
      flushPersist();
    } else {
      try {
        await audio.play();
        playBtn.innerHTML = '<svg viewBox="0 0 32 32"><path d="M11 7v18M22 7v18"/></svg>';
        playBtn.setAttribute('aria-label', '暂停录制');
        playBtn.title = '暂停录制';
      } catch {
        status('音频暂时无法播放');
      }
    }
  };

  const anyDialogOpen = () => Boolean(managerDialog.open || resetDialog.open || coverDialog?.open);
  const LANE_KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];

  document.addEventListener('keydown', event => {
    if (event.target.matches('input,textarea') || anyDialogOpen()) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoWord();
        else undoWord();
      } else if (key === 'y') {
        event.preventDefault();
        redoWord();
      }
      return;
    }
    if (event.repeat || event.altKey) return;
    const lane = LANE_KEYS.indexOf(event.code);
    if (lane >= 0) {
      event.preventDefault();
      setPadPressed(lane, true);
      tap(lane);
    } else if (event.code === 'Space') {
      event.preventDefault();
      playBtn.click();
    }
  });

  document.addEventListener('keyup', event => {
    const lane = LANE_KEYS.indexOf(event.code);
    if (lane >= 0) {
      setPadPressed(lane, false);
      release(lane);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearPressedPads();
      release();
      pause();
      flushPersist();
    }
  });
  window.addEventListener('blur', () => { clearPressedPads(); release(); });
  audio.onended = () => {
    release();
    pause();
    flushPersist();
    status('播放结束，可选择单字或单句重录');
  };
  audio.onloadedmetadata = () => { boardDirty = true; };
  window.addEventListener('pagehide', () => {
    flushPersist();
    audio.pause();
    cancelAnimationFrame(frame);
    URL.revokeObjectURL(audioUrl);
    if (activeCoverObjectUrl) URL.revokeObjectURL(activeCoverObjectUrl);
    if (pendingCoverPreviewUrl) URL.revokeObjectURL(pendingCoverPreviewUrl);
  });

  saveBtn.onclick = async () => {
    release();
    pause();
    if (!tokens.length || recordedCount <= 0) {
      toast('请至少录制一个字后再保存');
      return;
    }
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
      toast('请等待音频加载完成');
      return;
    }
    saving = true;
    saveBtn.disabled = true;
    try {
      const hash = await sha256Hex(bytes);
      const saved = buildSavedChart({ lines, tokens, words, hash, duration: audio.duration, autoFill: autoFillEnabled });
      const timeLabel = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const baseName = activeName.replace(/ · (?:修改|半成品).*$/, '');
      const name = `${baseName} · ${saved.partial ? `半成品 ${timeLabel}` : `修改 ${timeLabel}`}`;
      await changeChartVersion(song, 'save', null, {
        id: randomId(),
        name,
        chart: saved.chart,
        lyric: lines.map(line => line.text).join('\n'),
        created: Date.now()
      });
      lines = saved.finalLines;
      words = saved.filledAll;
      activeName = name;
      dirty = false;
      render({ syncLyricsTextarea: false });
      flushPersist();
      if (saved.partial) {
        toast(`已保存当前进度（${saved.recordedCount}/${tokens.length} 字）· 可直接试玩或继续录完`);
        status(`已保存 ${saved.recordedCount}/${tokens.length} 字，可继续录制剩余歌词`);
      } else {
        toast('保存成功 · 已新增谱面并设为当前演奏谱面');
        status('保存成功，可在右上角管理谱面');
      }
    } catch (error) {
      toast(`保存失败：${error.message}`);
    } finally {
      saving = false;
      saveBtn.disabled = false;
    }
  };

  async function renderManager() {
    const record = await chartVersions(song);
    const container = $('.chart-list');
    container.replaceChildren();
    for (const version of record?.charts || []) {
      const row = document.createElement('div');
      row.className = 'chart-version';
      const input = document.createElement('input');
      input.value = version.name;
      input.maxLength = 60;
      input.setAttribute('aria-label', '谱面名称');
      row.append(input);
      const info = document.createElement('small');
      const reviewCount = (version.chart.lines || []).filter(line => line.practiceOnly).length;
      const countText = version.chart.partial && version.chart.totalChars
        ? `已录 ${version.chart.words.length}/${version.chart.totalChars} 字（未完）`
        : `${version.chart.words.length} 字`;
      info.textContent = `${countText}${reviewCount ? ` · ${reviewCount} 句待校准` : ''}${version.id === record.activeChart ? ' · 当前演奏' : ''}`;
      row.append(info);
      for (const [label, action] of [['载入修改', 'select'], ['重命名', 'rename'], ['删除', 'delete']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', label);
        button.title = label;
        const paths = { select: 'm11 6 15 10-15 10Z', rename: 'm7 24 2-7L23 3l6 6-14 14-8 1ZM18 8l6 6', delete: 'M5 8h22M12 8V4h8v4M8 8l1 20h14l1-20M13 13v10M19 13v10' };
        button.innerHTML = `<svg viewBox="0 0 32 32"><path d="${paths[action]}"/></svg>`;
        button.onclick = async () => {
          button.disabled = true;
          try {
            await changeChartVersion(song, action, version.id, input.value);
            if (action === 'select') {
              loadChart(version.chart, version.name, version.lyric || record.lyric || '');
              managerDialog.close();
              toast(version.chart.partial ? '已载入半成品谱面，可从断点继续录制' : '谱面已载入，点击歌词可选择单字或句');
            } else {
              await renderManager();
            }
          } catch (error) {
            toast(error.message);
            button.disabled = false;
          }
        };
        row.append(button);
      }
      container.append(row);
    }
    if (!record?.charts?.length) container.textContent = '暂无已保存谱面';
  }

  rechartBtn.onclick = async () => {
    if (saving) return;
    release();
    pause();
    flushPersist();
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
      toast('请等待音频加载完成');
      return;
    }
    saving = true;
    const controls = [...document.querySelectorAll('button,input,textarea')].map(element => [element, element.disabled]);
    controls.forEach(([element]) => { element.disabled = true; });
    rechartBtn.classList.add('is-loading');
    managerDialog.close();
    statusEl.setAttribute('aria-busy', 'true');
    status('正在在线重新制谱，请稍候…');
    try {
      const { chart, lyric } = await regenerateChart(bytes, structuredClone(lines), structuredClone(words), audio.duration);
      const name = `在线制谱 · ${new Date().toLocaleString('zh-CN')}`;
      await changeChartVersion(song, 'save', null, { id: randomId(), name, chart, lyric, created: Date.now() });
      loadChart(chart, name);
      flushPersist();
      toast('在线制谱成功，已保存为新谱面');
      status('在线制谱成功，可以继续修改');
    } catch (error) {
      toast(`重新制谱失败：${error.message}`);
      status(`重新制谱失败：${error.message}`);
    } finally {
      saving = false;
      rechartBtn.classList.remove('is-loading');
      statusEl.setAttribute('aria-busy', 'false');
      controls.forEach(([element, disabled]) => { element.disabled = disabled; });
    }
  };

  $('[data-action="manage"]').onclick = async () => {
    release();
    pause();
    flushPersist();
    await renderManager();
    managerDialog.showModal();
  };
  $('[data-action="manager-close"]').onclick = () => managerDialog.close();
  $('[data-action="new-chart"]').onclick = () => {
    release();
    pause();
    remember();
    words = tokens.map(() => null);
    cursor = 0;
    selectedLine = 0;
    activeName = '新谱面';
    dirty = true;
    seek(0);
    render();
    managerDialog.close();
  };

  let text = '';
  try {
    text = (await deviceRecords(new Set([songKey(song)])))[0]?.lyric || '';
    if (!text && song.lyrics) {
      const response = await fetch(song.lyrics);
      if (response.ok) text = await response.text();
    }
  } catch { /* 读取默认歌词失败时留空 */ }

  const record = await chartVersions(song, { audio: new Blob([bytes]), chart: alignment?.words?.length ? alignment : undefined, lyric: text });
  if (record?.song?.cover && !fallbackCoverUrl) fallbackCoverUrl = safeCoverUrl(record.song.cover);
  updateCoverDisplay(record?.cover instanceof Blob ? record.cover : null);

  const savedEditor = draft?.lines ? draft : session.editor;
  if (savedEditor) {
    ({ lines, tokens, words, cursor, selectedLine, activeName } = savedEditor);
    words = words.map(word => word || null);
    visualIndex = cursor;
    render({ persistDraft: false });
  } else if (record?.chart?.words?.length) {
    const activeVersion = record.charts?.find(item => item.id === record.activeChart);
    loadChart(record.chart, activeVersion?.name || '原始谱面', activeVersion?.lyric || record.lyric || text);
  } else {
    lines = editableLyrics(text).split(/\r?\n/).map(lineText => ({ text: lineText, playable: true })).filter(line => chars(line.text).length);
    tokens = lines.flatMap((line, i) => chars(line.text).map(char => ({ char, line: i })));
    words = tokens.map(() => null);
    render({ persistDraft: false });
  }
  tick();
}
