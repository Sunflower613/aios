import { openChartEditor } from './chart-editor.mjs';
import { saveSong, initChartSettings, deviceSongs, hiddenSongs, removeSong, songKey, listFolders, createFolder, songPlacements, moveSongs } from './device-library.mjs';
import { makeChart, layoutChart, Round, RhythmRound, ratingFor, settleStats } from './engine.mjs?v=10';
import { sha256Hex } from './crypto-utils.mjs';
import { Transport } from './transport.mjs';
import { MenuAudio } from './menu-audio.mjs';
import { initCatalogSearch } from './library-search.mjs';
import { catalogApi } from './service.mjs';
import { repairKnownTiming } from './timing-corrections.mjs';
import { exportArchive } from './song-archive.mjs';
import { libraryBest, songDifficulty, chartCharacterCount } from './song-stats.mjs';
// 模块图成功解析并执行到这里，说明内核不旧：告诉 boot-guard.js 撤掉兼容提示。
if (typeof window !== 'undefined') window.melodyBooted?.();

const $ = id => document.getElementById(id);
if ($('chart-settings')) initChartSettings($('chart-settings'), $('advanced-chart'));
const palettes = { sunshine: '#ff94b8', rain: '#65c9d8', dream: '#aa8cef' };
let transport, library = [], selected, alignment, round;
let managing = false, chosen = new Set(), placements = new Map(), folders = [], dragging = false;
let mode = 'score', state = 'library';
let pendingMode = mode;
let settingsOrigin = null, resultOverlay = null, pausedAt = 0;
let partialChart = false;
let recording = [], recordingChars = [], recordingLines = [], songBytes;
const lyricChars = text => text.normalize('NFC').match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/gu) || [];
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const menuAudio = new MenuAudio();
let menuPreference = true;
let start = 0, end = 0, offset = 0, generation = 0, frame = 0, countdownUntil = 0, lastLine = -1, action;
let audioEndedAt = 0, audioEndedTime = 0;
let draggingProgress = false, progressWasPlaying = false;
const LISTEN_LOOP_MODES = ['single', 'sequence', 'shuffle'];
let listenLoop = (() => {
  try {
    const saved = localStorage.getItem('melody-listen-loop');
    return LISTEN_LOOP_MODES.includes(saved) ? saved : 'single';
  } catch { return 'single'; }
})();
let listenPlaylist = null;
const elements = new Map(), beatElements = new Map();
const fmt = seconds => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0')}`;
const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const modeName = () => ({ score: '计分模式', rhythm: '节奏模式', listen: '欣赏模式', chart: '手动制谱' })[mode];
function bestKey() { return `melody:${selected.id}:${mode}:full:v3${partialChart ? ':partial' : ''}`; }
function readBest() { try { return Number(localStorage.getItem(bestKey())) || 0; } catch { return 0; } }
const ratings = ['F', 'C', 'B', 'A', 'S', 'V', 'φ'];
function bestRating(song = selected, currentMode = mode) {
  try { const value = localStorage.getItem(`melody:${song.id}:${currentMode}:rating:v1${song === selected && partialChart ? ':partial' : ''}`); return ratings.includes(value) ? value : '—'; } catch { return '—'; }
}
function saveBest(score, grade = ratingFor(round)) {
  try {
    localStorage.setItem(bestKey(), String(Math.max(readBest(), score)));
    if (ratings.indexOf(grade) > ratings.indexOf(bestRating())) localStorage.setItem(`melody:${selected.id}:${mode}:rating:v1${partialChart ? ':partial' : ''}`, grade);
  } catch { /* Storage is optional. */ }
}
function coverUrl(song) {
  if (!song?.cover || typeof song.cover !== 'string') return '';
  if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(song.cover)) return song.cover;
  try {
    const url = new URL(song.cover, location.href);
    return ['http:', 'https:', 'blob:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}
function applyCover(target, song) {
  target.querySelector('.cover-image')?.remove(); target.classList.remove('has-cover');
  const url = coverUrl(song); if (!url) return;
  const img = new Image(); img.className = 'cover-image'; img.alt = ''; img.referrerPolicy = 'no-referrer';
  img.onload = () => target.classList.add('has-cover'); img.onerror = () => { img.remove(); target.classList.remove('has-cover'); };
  img.src = url; target.prepend(img);
}
function showGrade(grade) { $('overlay-label').textContent = grade; $('overlay-label').dataset.grade = grade; }
function updateCardScores() {
  $('song-list').querySelectorAll('[data-index]').forEach(button => {
    const song = library[Number(button.dataset.index)];
    let best = {score:0,grade:'—'}; try { best = libraryBest(localStorage,song); } catch {}
    let badge = button.closest('.song-content').querySelector('.song-best');
    if (!badge) { badge = document.createElement('div'); badge.className = 'song-best'; button.closest('.song-content').append(badge); }
    badge.textContent = `${best.grade} · ${best.score.toLocaleString()}`;
  });
}
async function request(url) { const r = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(30000), cache: url.includes('.json') ? 'no-store' : 'default' }); if (!r.ok) throw new Error(`无法读取 ${url}`); return r; }

function updateBulk() {
  $('bulk-bar').hidden = !managing;
  $('manage-songs').textContent = managing ? '完成管理' : '批量管理';
  $('song-list').classList.toggle('managing', managing);
  $('selected-count').textContent = `已选 ${chosen.size} 首`;
  for (const id of ['bulk-move', 'bulk-delete']) $(id).disabled = !chosen.size;
}
async function deleteSongs(songs) {
  try {
    for (const song of songs) await removeSong(song);
    songs.forEach(song => chosen.delete(songKey(song)));
    await loadLibrary(); document.dispatchEvent(new Event('melody-library-changed'));
  } catch (error) { $('catalog-status').textContent = error.message; }
}
if ($('folder-filter')) $('folder-filter').onchange = () => loadLibrary();
if ($('manage-songs')) $('manage-songs').onclick = () => { managing = !managing; chosen.clear(); loadLibrary(); };
if ($('bulk-cancel')) $('bulk-cancel').onclick = () => { managing = false; chosen.clear(); loadLibrary(); };
if ($('bulk-select-all')) $('bulk-select-all').onclick = () => { $('song-list').querySelectorAll('[data-choose]').forEach(input => { input.checked = true; chosen.add(songKey(library[Number(input.dataset.choose)])); }); updateBulk(); };
if ($('folder-create')) $('folder-create').onclick = async () => { const name = prompt('新文件夹名称'); if (name === null) return; try { const created = await createFolder(name); await loadLibrary(); $('bulk-folder').value = created; } catch (error) { $('catalog-status').textContent = error.message; } };
if ($('bulk-move')) $('bulk-move').onclick = async () => { try { await moveSongs(library.filter(song => chosen.has(songKey(song))), $('bulk-folder').value); chosen.clear(); await loadLibrary(); } catch (error) { $('catalog-status').textContent = error.message; } };
if ($('bulk-delete')) $('bulk-delete').onclick = () => deleteSongs(library.filter(song => chosen.has(songKey(song))));
if ($('bulk-export')) $('bulk-export').onclick = async () => { try { await exportArchive(library.filter(song => chosen.has(songKey(song))), message => { $('catalog-status').textContent = message; }); } catch (error) { $('catalog-status').textContent = error.message; } };
if ($('export-library')) $('export-library').onclick = async () => { try { await exportArchive(library, message => { $('upload-status').textContent = message; }); } catch (error) { $('upload-status').textContent = error.message; } };
$('song-trash')?.addEventListener('dragover', event => { event.preventDefault(); $('song-trash').classList.add('over'); });
$('song-trash')?.addEventListener('dragleave', () => $('song-trash').classList.remove('over'));
$('song-trash')?.addEventListener('drop', event => { event.preventDefault(); const key = event.dataTransfer.getData('text/plain'); $('song-trash').classList.remove('visible', 'over'); dragging = false; const song = library.find(item => songKey(item) === key); if (song) deleteSongs([song]); });
async function loadLibrary(nextLibrary) {
  try {
    if (Array.isArray(nextLibrary)) library = nextLibrary;
    else {
      try { library = (await catalogApi('library')).songs; }
      catch { try { library = await (await request('./media/library.json')).json(); } catch { library = []; } }
    }
    const cached = await deviceSongs(), hidden = await hiddenSongs(), cachedKeys = new Set(cached.map(songKey));
    library = [...cached, ...library.filter(song => !cachedKeys.has(songKey(song)))].filter(song => song.available !== false && !hidden.has(songKey(song)));
    if (!Array.isArray(library)) throw new Error('invalid');
    placements = await songPlacements(); folders = await listFolders();
    const filter = $('folder-filter'), oldFilter = filter.value;
    filter.innerHTML = '<option value="all">全部歌曲</option><option value="">未分类</option>' + folders.map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
    filter.value = [...filter.options].some(item => item.value === oldFilter) ? oldFilter : 'all';
    $('bulk-folder').innerHTML = '<option value="">未分类</option>' + folders.map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
    const visible = library.map((song, i) => ({song, i})).filter(({song}) => filter.value === 'all' || (placements.get(songKey(song)) || '') === filter.value);
    $('library-count').textContent = `${visible.length} 首歌 · 已下载曲库`;
    $('song-list').innerHTML = visible.map(({song, i}) => `<div class="song-shell" data-key="${escape(songKey(song))}"><button class="swipe-delete" type="button" aria-label="删除 ${escape(song.title)}">删除</button><article class="song-card" draggable="${!managing}" style="--cover:${palettes[song.mood] || palettes.sunshine}"><label class="song-check" ${managing ? '' : 'hidden'}><input type="checkbox" data-choose="${i}" ${chosen.has(songKey(song)) ? 'checked' : ''} aria-label="选择 ${escape(song.title)}"></label><div class="song-art" aria-hidden="true"><span class="tag">${escape(song.label)}</span><strong>${icon(song.mood === 'sunshine' ? 'sun' : song.mood === 'rain' ? 'cloud' : 'star')}</strong></div><div class="song-content"><div class="song-info"><div><h3>${escape(song.title)}</h3><p>${escape(song.artist)}</p></div><div class="song-actions"><span class="song-difficulty" title="暂无谱面或正在读取">—</span><button class="song-play" data-index="${i}" aria-label="演奏${escape(song.title)}" ${song.available === false ? 'disabled title="音源暂不可用"' : ''}>${icon('play')}</button></div></div><div class="song-meta"><span>${song.available === false ? '音源暂不可用' : song.chart ? '逐字谱面' : '等待制谱'}</span></div><div class="song-best"></div></div></article></div>`).join('');
    $('song-list').querySelectorAll('button[data-index]').forEach(button => {
      const song = library[Number(button.dataset.index)];
      if (!song.audio) { button.disabled = true; button.title = song.downloadNote || '音源不可用'; }
      button.onclick = () => selectSong(song);
      const label=button.parentElement.querySelector('.song-difficulty');
      if(song.chart) request(song.chart).then(response=>response.json()).then(chart=>{
        if(!label.isConnected)return;
        const count=chartCharacterCount(chart),level=songDifficulty(count,chart.duration || song.duration);
        label.textContent=level || '—';label.dataset.level=level || '';label.title=`${count} 字 · 难度综合歌词字数与密度`;
      }).catch(()=>{if(label.isConnected)label.title='谱面暂不可读取';});
    });
    $('song-list').querySelectorAll('.song-art').forEach((art, i) => applyCover(art, visible[i].song));
    $('song-list').querySelectorAll('.song-shell').forEach((shell, i) => {
      const song = library[visible[i].i], card = shell.querySelector('.song-card');
      shell.querySelector('.swipe-delete').onclick = async () => { await deleteSongs([song]); };
      shell.querySelector('[data-choose]').onchange = event => { event.target.checked ? chosen.add(songKey(song)) : chosen.delete(songKey(song)); updateBulk(); };
      card.addEventListener('dragstart', event => { if (managing) { event.preventDefault(); return; } dragging = true; event.dataTransfer.setData('text/plain', songKey(song)); event.dataTransfer.effectAllowed = 'move'; $('song-trash').classList.add('visible'); });
      card.addEventListener('dragend', () => { dragging = false; $('song-trash').classList.remove('visible', 'over'); });
      let startX = 0, startY = 0;
      card.addEventListener('touchstart', event => { startX = event.touches[0].clientX; startY = event.touches[0].clientY; }, {passive:true});
      card.addEventListener('touchend', event => { if (managing) return; const dx = event.changedTouches[0].clientX - startX, dy = event.changedTouches[0].clientY - startY; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) shell.classList.toggle('swiped', dx < 0); }, {passive:true});
    });
    if (!library.length) $('song-list').innerHTML = '<p>此设备暂无歌曲，搜索下载或导入喜欢的音乐吧。</p>';
    else if (!visible.length) $('song-list').innerHTML = '<p>这个文件夹还是空的。</p>';
    updateBulk();
    updateCardScores();
  } catch {
    library = [];
    $('library-count').textContent = '曲库未就绪';
    $('song-list').innerHTML = '<div class="error-card">尚未找到已下载曲库，请先下载歌曲并运行制谱工具。<button class="plain-button" id="reload-library">重新加载</button></div>';
    if ($('reload-library')) $('reload-library').onclick = loadLibrary;
  }
}
function setState(value) {
  state = value; $('board').dataset.state = value; if ($('menu-sound')) $('menu-sound').hidden = value !== 'library';
  if (value === 'library') { updateCardScores(); loadLibrary(); }
  if (['ready', 'result', 'listen-paused'].includes(value)) { $('pause').disabled = false; $('pause').innerHTML = icon('settings'); $('pause').setAttribute('aria-label', '设置'); $('pause').title = '设置'; }
  renderListenToggle();
}
function overlay(label, title, copy, button, callback) {
  delete $('overlay-label').dataset.grade;
  $('overlay-label').removeAttribute('aria-label');
  $('pause-settings').hidden = true;
  for (const id of ['overlay-label', 'overlay-title', 'overlay-copy']) $(id).hidden = false;
  $('overlay').hidden = false;
  $('overlay-song').hidden = !selected || !['ready', 'result'].includes(state);
  if (selected) $('overlay-song').innerHTML = `<strong>${escape(selected.title)}</strong><span>${escape(selected.artist)}</span>`;
  $('overlay-label').textContent = label; $('overlay-title').textContent = title; $('overlay-copy').textContent = copy;
  $('overlay-action').textContent = button || ''; $('overlay-action').hidden = !button; $('overlay-action').disabled = false; action = callback;
}
if ($('overlay-action')) $('overlay-action').onclick = () => action?.();
function clearNotes() { for (const map of [elements, beatElements]) { map.forEach(el => el.remove()); map.clear(); } }
function stop() { generation++; audioEndedAt = 0; audioEndedTime = 0; transport?.pause(); cancelAnimationFrame(frame); $('pause').disabled = true; }

async function selectSong(song, { autoStartListen = false } = {}) {
  if (!$('play-screen')) { sessionStorage.setItem('melody-selected', JSON.stringify(song)); location.assign('./play.html?song=' + encodeURIComponent(songKey(song))); return; }
  stop(); const token = generation;
  menuAudio.stop(); updateMenuButton();
  if (!song.chart) mode = pendingMode = 'listen';
  partialChart = false; selected = song; applyCover($('overlay'), song); setState('loading'); round = null;
  try {
    const targetUrl = './play.html?song=' + encodeURIComponent(songKey(song));
    if (location.pathname.endsWith('play.html')) history.replaceState(null, '', targetUrl);
  } catch { /* 忽略地址栏更新失败 */ }
  $('playing-title').textContent = song.title;
  document.body.dataset.mood = song.mood;
  if ($('library')) $('library').hidden = true; $('play-screen').hidden = false;
  $('playing-mood').textContent = song.label;
  updateModeCopy();
  $('offset').disabled = mode === 'rhythm';
  clearNotes(); $('score').textContent = '000000'; $('combo').textContent = '0'; $('metric').textContent = '—';
  $('feedback').textContent = ''; $('lyric-line').textContent = ''; $('progress-fill').style.width = '0%';
  if ($('progress-thumb')) $('progress-thumb').style.left = '0%';
  overlay('LOADING', '准备音乐…', '正在读取音频与逐字谱面。');
  if (!autoStartListen) window.scrollTo({ top: 0, behavior: 'instant' });
  try {
    const [data, bytes] = await Promise.all([song.chart ? request(song.chart).then(r => r.json()) : Promise.resolve({ version: 2, lines: [], words: [], beats: [], method: 'audio-only' }), request(song.audio).then(r => r.arrayBuffer())]);
    if (generation !== token) return;
    const hash = await sha256Hex(bytes);
    if (song.chart && data.audioSha256 !== hash) throw new Error('谱面与音频版本不一致，请为当前音频重新制谱。');
    songBytes = bytes;
    repairKnownTiming(data);
    transport?.dispose();
    const nextTransport = new Transport();
    await nextTransport.load(bytes);
    if (generation !== token) { nextTransport.dispose(); return; }
    transport = nextTransport; transport.volume = Number($('volume').value); alignment = data;
    transport.audio.id = 'song-audio'; transport.audio.hidden = true; document.body.append(transport.audio);
    transport.onError = () => { pause(); overlay('TRY AGAIN', '音乐暂时停住了', '点一下继续演奏。', '继续', begin); };
    transport.onEnded = () => {
      if (state !== 'playing') return;
      if (mode === 'score' && offset > 0) {
        if (!audioEndedAt) {
          audioEndedAt = performance.now();
          audioEndedTime = Math.max(transport.time, end);
        }
      } else {
        finish();
      }
    };
    $('timing-note').textContent = `${!song.chart ? '仅有音频，可用欣赏模式听歌' : data.method === 'provider-character-timestamps' ? '原生逐字谱面' : data.method === 'lite-zipformer-ctc' ? '轻量逐字谱面' : '音频逐字对齐'}${data.bpm ? ` · ${Math.round(data.bpm)} BPM` : ''}${data.review?.required ? ' · 部分字需听校' : ''}`;
    prepare();
    if (autoStartListen && mode === 'listen') await startListenDirectly();
  } catch (error) {
    if (generation !== token) return;
    setState('error'); overlay('TRY AGAIN', '音乐还没准备好', error.message, '重新加载', () => selectSong(song, { autoStartListen }));
  }
}

function prepare() {
  stop(); setState('ready'); clearNotes(); lastLine = -1;
  $('feedback').textContent = ''; $('feedback').classList.remove('pop');
  const seed = Number(selected.sourceId) || 1;
  const chart = alignment.words.length ? layoutChart(makeChart(alignment, transport.duration, seed), seed) : [];
  start = 0;
  end = transport.duration;
  let notes = chart.filter(note => note.time >= start && note.time < end);
  // 待校准（practiceOnly）只是制谱页里的提醒，不再从计分模式里剔除：所有字点照常演奏与计分。
  partialChart = false;
  if (!notes.length && !['listen', 'chart'].includes(mode)) mode = pendingMode = 'listen';
  round = mode === 'rhythm' ? new RhythmRound(notes) : new Round(notes, .24);
  transport.seek(start);
  if (mode === 'chart') { resultOverlay = null; recording = []; round = new Round([]); }
  $('elapsed').textContent = '0:00'; $('total').textContent = fmt(end - start); $('progress-fill').style.width = '0%';
  if ($('progress-thumb')) $('progress-thumb').style.left = '0%';
  updateProgressSeekable();
  $('transport-status').textContent = modeName(); $('lyric-line').textContent = '一个字，一次点击。';
  updateScore(); draw(start);
  overlay(mode === 'listen' ? '♪' : bestRating(), mode === 'listen' ? '放松听完整首' : readBest().toLocaleString(), `${modeName()} · ${notes.length ? `${notes.length} 个字` : '纯音频'}\n${mode === 'listen' ? '歌词字块会自动弹奏，点击不会触发判定。' : mode === 'score' ? '跟着原曲节奏点击，失误不会结束。' : '点击最下面的歌词，音乐才会往前走。'}`, '开始', begin);
  if (mode === 'chart') overlay('REC', '点击记录字点', '音乐原速播放，每唱到一个字点任意轨道。\n全部字录完后播放到曲末自动保存。', '开始制谱', begin);
  if (!['listen', 'chart'].includes(mode)) { showGrade(bestRating()); $('overlay-label').setAttribute('aria-label', `最高评级 ${bestRating()}`); }
}
async function begin() {
  if (!['ready', 'paused'].includes(state)) return;
  const token = ++generation;
  setState('starting'); $('overlay-action').disabled = true;
  try {
    await transport.unlock();
    if (token !== generation) return;
    round.resume?.();
    countdownUntil = performance.now() + 3000; setState('countdown');
    $('pause').disabled = false; $('pause').innerHTML = icon('pause'); $('pause').setAttribute('aria-label', '暂停'); $('pause').title = '暂停';
    overlay('GET READY', '3', mode === 'rhythm' ? '等你点下第一个字。' : mode === 'listen' ? '坐好，开始欣赏。' : '跟着音乐，找到节拍。');
    frame = requestAnimationFrame(tick);
  } catch { if (token !== generation) return; setState('paused'); overlay('TRY AGAIN', '点一下唤醒音乐', '浏览器未允许音频播放。', '继续', begin); }
}
function tick(now) {
  if (state === 'countdown') {
    const remaining = Math.max(0, countdownUntil - now);
    $('overlay-title').textContent = String(Math.max(1, Math.ceil(remaining / 1000)));
    if (!remaining) {
      setState('playing'); $('overlay').hidden = true; $('board').focus({ preventScroll: true });
      if (mode !== 'rhythm') transport.play(end, 1);
      else if (transport.time < (round.next?.time ?? end)) transport.play(round.next?.time ?? end, round.rate);
    }
  } else if (state === 'playing') {
    const mediaTime = audioEndedAt > 0 ? audioEndedTime + (now - audioEndedAt) / 1000 : transport.time;
    const time = mediaTime - (mode === 'rhythm' ? 0 : offset);
    if (mode === 'score' && round.expire(time)) { feedback('MISS', false); updateScore(); }
    if (mode === 'listen') {
      let changed = false;
      for (const note of round.notes) if (note.status === 'pending' && note.time <= time) { round.accept(note); changed = true; }
      if (changed) updateScore();
    }
    draw(time); updateLyrics(time);
    const beat = (alignment.beats || []).findLast(b => b <= time) ?? -10;
    document.body.style.setProperty('--pulse', String(Math.max(0, 1 - (time - beat) * 5)));
    if (!draggingProgress) {
      const elapsed = Math.max(0, Math.min(end - start, transport.time - start));
      const pct = `${end > start ? (elapsed / (end - start) * 100) : 0}%`;
      $('elapsed').textContent = fmt(elapsed);
      $('progress-fill').style.width = pct;
      if ($('progress-thumb')) $('progress-thumb').style.left = pct;
    }
    $('transport-status').textContent = mode === 'rhythm' ? (transport.playing ? `${round.rate.toFixed(2)}×` : '点下一个字，继续音乐') : mode === 'listen' ? `欣赏中 · ${listenLoopMeta().label}` : '原曲速度 · 1.00×';
    if (mode === 'score' && offset > 0) {
      if (transport.time >= end - .001 && !audioEndedAt) {
        audioEndedAt = now;
        audioEndedTime = Math.max(transport.time, end);
      }
      if (time >= end - .001) { finish(); return; }
    } else if (transport.time >= end - .001) {
      finish(); return;
    }
  } else return;
  frame = requestAnimationFrame(tick);
}

function draw(time) {
  if (mode === 'chart') { $('feedback').textContent = recordingChars[recording.length]?.char || '字点已录完'; $('feedback').style.opacity = '1'; return; }
  $('feedback').style.opacity = '';
  const height = $('board').clientHeight, speed = height * .78 / 2.6;
  $('board').dataset.time = time.toFixed(4);
  const visible = new Set();
  round.notes.forEach((note, i) => {
    if (note.time - time > 3.2 || time - note.displayEnd > .5) return;
    visible.add(i);
    let element = elements.get(i);
    if (!element) {
      element = document.createElement('div'); element.className = 'note'; element.dataset.lane = note.lane;
      element.dataset.start = note.time; element.dataset.end = note.end;
      element.style.background = `var(--${['a', 'b', 'c', 'd'][note.color]})`;
      const label = document.createElement('span'); label.textContent = note.char; element.append(label);
      element.style.left = `${note.lane * 25}%`; element.style.zIndex = String(round.notes.length - i); $('notes').append(element); elements.set(i, element);
    }
    // Keep the lower edge on the exact onset; only the visual tail is extended.
    const lengthPx = Math.max(20, (note.end - note.time) * speed);
    element.style.height = `${lengthPx}px`;
    element.firstElementChild.style.height = `${Math.min(36, lengthPx)}px`;
    element.firstElementChild.style.fontSize = `${Math.min(25, lengthPx - 2)}px`;
    element.style.transform = `translateY(${height * .78 - (note.time - time) * speed - lengthPx}px)`;
    element.classList.toggle('played', ['perfect', 'good'].includes(note.status));
    element.classList.toggle('missed', note.status === 'miss');
    element.classList.toggle('target', mode === 'rhythm' && note === round.next);
    element.style.zIndex = note.status === 'pending' ? String(round.notes.length - i) : '0';
  });
  for (const [i, element] of elements) if (!visible.has(i)) { element.remove(); elements.delete(i); }
  const visibleBeats = new Set();
  for (const [i, beat] of (alignment.beats || []).entries()) {
    if (beat < time - .6 || beat > time + 3) continue;
    visibleBeats.add(i);
    if (!beatElements.has(i)) { const el = document.createElement('div'); el.className = 'beat-line'; $('beats').append(el); beatElements.set(i, el); }
    beatElements.get(i).style.transform = `translateY(${height * .78 - (beat - time) * speed}px)`;
  }
  for (const [i, el] of beatElements) if (!visibleBeats.has(i)) { el.remove(); beatElements.delete(i); }
}
function updateScore() {
  $('score').textContent = String(round.score).padStart(6, '0'); $('combo').textContent = round.combo;
  $('metric-label').textContent = 'RATE';
  const judged = round.perfect + round.good + round.misses + round.wrong;
  $('combo').classList.toggle('gold', round.combo > 0 && round.misses === 0 && round.wrong === 0);
  $('metric').textContent = mode === 'rhythm' ? `${round.rate.toFixed(2)}×` : `${judged ? Math.round((round.perfect + round.good * .6) / judged * 100) : 100}%`;
  $('metric').classList.toggle('gold', mode !== 'rhythm' && judged > 0 && round.perfect === judged && !round.good && !round.misses && !round.wrong);
}
function feedback(text, success = true) {
  const el = $('feedback'); el.textContent = text; el.style.color = success ? 'var(--accent)' : '#eb6695';
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function hit(lane) {
  if (state !== 'playing' || mode === 'listen') return;
  if (mode === 'chart') {
    const next = recordingChars[recording.length]; if (!next) return;
    const time = Math.max(0, transport.time - offset);
    if (recording.length && time <= recording.at(-1).start + .03) return;
    if (recording.length) recording.at(-1).end = time;
    recording.push({ ...next, start: time, end: Math.min(end, time + .3) });
    $('score').textContent = `${recording.length}/${recordingChars.length}`;
    $('lyric-line').textContent = recordingLines[next.line].text;
    draw(time); return;
  }
  const track = $('board').querySelectorAll('.tracks i')[lane]; track.classList.add('pressed');
  setTimeout(() => track.classList.remove('pressed'), 100);
  const result = mode === 'score' ? round.hit(lane, transport.time - offset) : round.tap(lane, performance.now() / 1000, transport.time);
  if (result.grade === 'done') return;
  if (result.grade === 'early') { feedback('等这个字靠近'); return; }
  feedback(result.grade === 'perfect' ? (mode === 'score' ? 'PERFECT' : 'NICE') : result.grade === 'good' ? 'GOOD' : '点错了', result.grade !== 'wrong');
  if (mode === 'rhythm' && result.note) transport.play(round.next?.time ?? end, round.rate);
  updateScore(); draw(transport.time - (mode === 'score' ? offset : 0));
}
function updateLyrics(time) {
  if (mode === 'chart') return;
  const index = alignment.lines.findLastIndex(line => line.playable && line.time <= time + .15);
  if (index !== lastLine) { lastLine = index; $('lyric-line').textContent = index >= 0 ? alignment.lines[index].text : '听，节奏正在靠近。'; }
}
function pause() {
  if (!['playing', 'countdown', 'starting', 'ready', 'result', 'listen-paused'].includes(state)) return;
  settingsOrigin = state === 'listen-paused' ? 'playing' : state;
  pausedAt = transport ? transport.time : 0;
  stop(); setState('paused'); $('pause').disabled = false; $('pause').innerHTML = icon('play'); $('pause').setAttribute('aria-label', '继续游戏'); $('pause').title = '继续游戏';
  overlay('', '', '', '');
  for (const id of ['overlay-label', 'overlay-title', 'overlay-copy']) $(id).hidden = true;
  pendingMode = mode; updatePauseMode(); $('pause-volume').value = $('volume').value;
  if ($('settle-now')) $('settle-now').hidden = settingsOrigin !== 'playing';
  $('pause-settings').hidden = false;
}
async function finish({ early = false } = {}) {
  if (state !== 'playing' && !(early && state === 'paused')) return;
  if (mode === 'chart') {
    stop(); setState('result');
    if (!recording.length || recording.length !== recordingChars.length) { overlay('REC', '字点未录完整', `已录 ${recording.length}/${recordingChars.length} 个字，请重新录制。`, '重新制谱', prepare); return; }
    try {
      const hash = await sha256Hex(songBytes);
      const chart = { version: 2, method: 'manual', audioSha256: hash, duration: end, words: recording, lines: recordingLines.map((line, i) => ({...line, time: recording.find(word => word.line === i)?.start || 0})), beats: [] };
      await saveSong(selected, new Blob([songBytes]), chart);
      alignment = chart; selected.chart = URL.createObjectURL(new Blob([JSON.stringify(chart)], {type:'application/json'}));
      resultOverlay = {grade:'REC', score:'谱面已保存', copy:`已保存 ${recording.length} 个字到设备曲库，可切换计分模式演奏。`}; showResult();
    } catch (error) { overlay('REC', '保存失败', error.message, '重新制谱', prepare); }
    return;
  }
  if (mode === 'score') round.expire(early ? Math.max(0, pausedAt - offset) : end + 1);
  if (mode === 'listen' && !early) {
    if (listenLoop === 'single') {
      cancelAnimationFrame(frame);
      seekListenTo(start, true);
      frame = requestAnimationFrame(tick);
      return;
    }
    const switched = await switchListenSong(1, { fromAutoEnd: true });
    if (switched) return;
    for (const note of round.notes) if (note.status === 'pending') round.accept(note);
    if (!round.notes.length) round.score = 100000;
  }
  const settled = settleStats(round, { early });
  stop(); setState('result'); updateScore();
  const previous = mode === 'listen' ? 0 : readBest();
  if (mode !== 'listen') saveBest(round.score, settled.grade);
  if (!early) $('progress-fill').style.width = '100%';
  const settleHeader = settled.partial ? `提前结算 · 已完成 ${settled.played}/${settled.total} 字\n` : early ? '已完成全部谱面字点 · 提前结算\n' : '';
  const listenCopy = early ? '已提前结束欣赏\n本次不计入历史成绩' : '欣赏完成 · 满分\n本次不计入历史成绩';
  resultOverlay = {
    grade: mode === 'listen' ? (early ? '♪' : 'φ') : settled.grade,
    score: round.score.toLocaleString(),
    copy: mode === 'listen'
      ? listenCopy
      : `${settleHeader}${settled.accuracy}% 准确率\n最佳连击 ${round.maxCombo} · PERFECT ${round.perfect} · GOOD ${round.good}\n漏字 ${round.misses} · 点错 ${round.wrong}\n${round.score > previous ? '新的本地纪录' : `本地最高 ${previous.toLocaleString()} 分`}`
  };
  showResult();
}
function showResult() {
  setState('result');
  overlay(resultOverlay.grade, resultOverlay.score, resultOverlay.copy, '再弹一次', prepare);
  showGrade(resultOverlay.grade); $('overlay-label').setAttribute('aria-label', resultOverlay.grade);
}
$('board')?.addEventListener('pointerdown', event => {
  if (event.target.closest('button') || state !== 'playing') return;
  event.preventDefault(); const bounds = $('board').getBoundingClientRect();
  hit(Math.max(0, Math.min(3, Math.floor((event.clientX - bounds.left) / bounds.width * 4))));
});
document.addEventListener('keydown', event => {
  if (document.querySelector('.chart-studio[open]')) return;
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.matches('input,select,textarea')) return;
  const lane = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'].indexOf(event.code);
  if (lane >= 0 && state === 'playing') { event.preventDefault(); hit(lane); }
  if (['Space', 'Escape'].includes(event.code) && ['playing', 'countdown', 'paused', 'ready', 'result', 'listen-paused'].includes(state)) {
    event.preventDefault();
    if (event.code === 'Space' && mode === 'listen' && ['playing', 'listen-paused'].includes(state)) toggleListenPlayback();
    else state === 'paused' ? resume() : pause();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', pause);
if ($('pause')) $('pause').onclick = () => state === 'paused' ? resume() : pause();
function updatePauseMode() {
  $('pause-mode')?.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === pendingMode)));
  $('offset').disabled = pendingMode === 'rhythm';
  $('pause-mode')?.querySelectorAll('button').forEach(button => { button.disabled = !selected?.chart && !['listen', 'chart'].includes(button.dataset.value); });
}
function applyPendingMode() {
  mode = pendingMode;
  $('mode')?.querySelectorAll('button').forEach(button => { button.classList.toggle('active', button.dataset.value === mode); button.setAttribute('aria-pressed', String(button.dataset.value === mode)); });
  updateModeCopy();
}
function listenLoopMeta() {
  if (listenLoop === 'single') {
    return {
      label: '单曲循环',
      svg: '<svg class="icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 13a8 8 0 0 1 8-7h10m-4-3 4 3-4 3M25 19a8 8 0 0 1-8 7H7m4 3-4-3 4-3"/><path d="M16 12v8m-2-6 2-2"/></svg>'
    };
  }
  if (listenLoop === 'shuffle') {
    return {
      label: '随机播放',
      svg: '<svg class="icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M5 10h4c4 0 6 12 11 12h7m-4-3 4 3-4 3M5 22h4c4 0 6-12 11-12h7m-4-3 4 3-4 3"/></svg>'
    };
  }
  return {
    label: '顺序播放',
    svg: '<svg class="icon" viewBox="0 0 32 32" aria-hidden="true"><path d="M7 13a8 8 0 0 1 8-7h10m-4-3 4 3-4 3M25 19a8 8 0 0 1-8 7H7m4 3-4-3 4-3"/></svg>'
  };
}
function renderListenToggle() {
  const toggleBtn = $('listen-toggle');
  if (!toggleBtn) return;
  const playing = state === 'playing';
  toggleBtn.innerHTML = icon(playing ? 'pause' : 'play');
  toggleBtn.setAttribute('aria-label', playing ? '暂停欣赏' : '开始或继续欣赏');
  toggleBtn.title = playing ? '暂停' : '播放';
}
function renderListenControls() {
  const bar = $('listen-controls');
  if (!bar) return;
  bar.hidden = mode !== 'listen';
  const loopBtn = $('listen-loop');
  if (loopBtn) {
    const meta = listenLoopMeta();
    loopBtn.innerHTML = meta.svg;
    loopBtn.title = `${meta.label}（点击切换）`;
    loopBtn.setAttribute('aria-label', `当前：${meta.label}，点击切换`);
  }
  renderListenToggle();
}
function toggleListenPlayback() {
  if (mode !== 'listen' || !transport) return;
  if (state === 'playing') {
    pausedAt = transport.time;
    stop();
    setState('listen-paused');
    $('transport-status').textContent = `已暂停 · ${listenLoopMeta().label}`;
    return;
  }
  if (state === 'listen-paused' || state === 'ready') {
    startListenDirectly();
    return;
  }
  if (state === 'paused') {
    resume();
  }
}
async function openListenQueueDialog() {
  const dialog = $('listen-queue-dialog');
  const listEl = $('listen-queue-list');
  if (!dialog || !listEl) return;
  listEl.innerHTML = '<p class="queue-empty">正在加载曲库…</p>';
  dialog.showModal();
  const list = await getListenPlaylist();
  if (!list.length) {
    listEl.innerHTML = '<p class="queue-empty">暂无可播放歌曲</p>';
    return;
  }
  const currentKey = selected ? songKey(selected) : '';
  listEl.innerHTML = list.map((song, index) => {
    const active = songKey(song) === currentKey;
    return `<button type="button" class="queue-item${active ? ' active' : ''}" data-queue-index="${index}"><span><strong>${escape(song.title)}</strong><small>${escape(song.artist || '')}</small></span>${active ? '<em>播放中</em>' : ''}</button>`;
  }).join('');
  listEl.querySelectorAll('button[data-queue-index]').forEach(btn => {
    btn.onclick = async () => {
      const target = list[Number(btn.dataset.queueIndex)];
      dialog.close();
      if (!target) return;
      if (selected && songKey(target) === songKey(selected)) {
        if (state !== 'playing') startListenDirectly();
        return;
      }
      await selectSong(target, { autoStartListen: true });
    };
  });
}
async function getListenPlaylist() {
  if (Array.isArray(listenPlaylist) && listenPlaylist.length) return listenPlaylist;
  let remoteSongs = [];
  try { remoteSongs = (await catalogApi('library')).songs || []; }
  catch { try { remoteSongs = await (await request('./media/library.json')).json(); } catch { remoteSongs = []; } }
  const cached = await deviceSongs().catch(() => []);
  const hidden = await hiddenSongs().catch(() => new Set());
  const cachedKeys = new Set(cached.map(songKey));
  listenPlaylist = [...cached, ...remoteSongs.filter(song => !cachedKeys.has(songKey(song)))]
    .filter(song => song.available !== false && Boolean(song.audio) && !hidden.has(songKey(song)));
  return listenPlaylist;
}
async function startListenDirectly() {
  const token = ++generation;
  try {
    setState('playing');
    $('overlay').hidden = true;
    $('pause').disabled = false;
    $('pause').innerHTML = icon('pause');
    $('pause').setAttribute('aria-label', '暂停');
    $('pause').title = '暂停';
    transport.play(end, 1);
    frame = requestAnimationFrame(tick);
  } catch {
    if (token !== generation) return;
    setState('ready');
  }
}
async function switchListenSong(step = 1, { fromAutoEnd = false } = {}) {
  if (mode !== 'listen' || !selected) return false;
  const list = await getListenPlaylist();
  if (!list.length) return false;
  if (list.length === 1) {
    if (fromAutoEnd) { seekListenTo(start, true); return true; }
    seekListenTo(start, state === 'playing');
    return true;
  }
  const currentKey = songKey(selected);
  const index = list.findIndex(item => songKey(item) === currentKey);
  let target;
  if (listenLoop === 'shuffle') {
    const others = list.filter(item => songKey(item) !== currentKey);
    target = others[Math.floor(Math.random() * others.length)] || list[0];
  } else {
    const baseIndex = index >= 0 ? index : 0;
    target = list[(baseIndex + step + list.length) % list.length];
  }
  if (!target) return false;
  const autoStart = fromAutoEnd || state === 'playing' || state === 'listen-paused';
  await selectSong(target, { autoStartListen: autoStart });
  return true;
}
if ($('listen-loop')) {
  $('listen-loop').onclick = () => {
    const idx = LISTEN_LOOP_MODES.indexOf(listenLoop);
    listenLoop = LISTEN_LOOP_MODES[(idx + 1) % LISTEN_LOOP_MODES.length];
    try { localStorage.setItem('melody-listen-loop', listenLoop); } catch {}
    renderListenControls();
    if (mode === 'listen') {
      $('transport-status').textContent = `${state === 'playing' ? '欣赏中' : '已暂停'} · ${listenLoopMeta().label}`;
    }
  };
}
if ($('listen-prev')) $('listen-prev').onclick = () => { switchListenSong(-1); };
if ($('listen-toggle')) $('listen-toggle').onclick = () => { toggleListenPlayback(); };
if ($('listen-next')) $('listen-next').onclick = () => { switchListenSong(1); };
if ($('listen-queue')) $('listen-queue').onclick = () => { openListenQueueDialog(); };

function updateProgressSeekable() {
  const bar = $('progress-bar');
  if (!bar) return;
  const seekable = mode === 'listen';
  bar.classList.toggle('seekable', seekable);
  if (seekable) {
    bar.setAttribute('role', 'slider');
    bar.setAttribute('aria-label', '拖动调整欣赏播放进度');
  } else {
    bar.removeAttribute('role');
    bar.removeAttribute('aria-label');
  }
  renderListenControls();
}
function seekListenTo(targetTime, resumePlaying = false) {
  if (mode !== 'listen' || !transport || !round) return;
  audioEndedAt = 0; audioEndedTime = 0;
  const clamped = Math.max(start, Math.min(Math.max(start, end - 0.05), targetTime));
  transport.seek(clamped);
  pausedAt = clamped;
  round.perfect = 0; round.good = 0; round.misses = 0; round.wrong = 0;
  round.combo = 0; round.maxCombo = 0; round.score = 0;
  for (const note of round.notes) {
    if (note.time <= clamped) {
      note.status = 'perfect';
      round.perfect++;
      round.combo++;
      round.maxCombo = Math.max(round.maxCombo, round.combo);
      round.score += 100 + Math.min(50, Math.floor(round.combo / 10) * 5);
    } else {
      note.status = 'pending';
    }
  }
  const pct = `${end > start ? ((clamped - start) / (end - start) * 100) : 0}%`;
  $('elapsed').textContent = fmt(clamped - start);
  $('progress-fill').style.width = pct;
  if ($('progress-thumb')) $('progress-thumb').style.left = pct;
  lastLine = -1;
  updateScore();
  draw(clamped);
  updateLyrics(clamped);
  if (resumePlaying && state === 'playing') transport.play(end, 1);
}
function progressTimeFromEvent(event) {
  const rect = $('progress-bar').getBoundingClientRect();
  const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0;
  return start + ratio * Math.max(0, end - start);
}
if ($('progress-bar')) {
  const bar = $('progress-bar');
  bar.addEventListener('pointerdown', event => {
    if (mode !== 'listen' || !transport || !['playing', 'paused', 'ready', 'listen-paused'].includes(state)) return;
    event.preventDefault();
    draggingProgress = true;
    progressWasPlaying = state === 'playing';
    bar.classList.add('dragging');
    bar.setPointerCapture?.(event.pointerId);
    seekListenTo(progressTimeFromEvent(event), false);
  });
  bar.addEventListener('pointermove', event => {
    if (!draggingProgress) return;
    event.preventDefault();
    seekListenTo(progressTimeFromEvent(event), false);
  });
  const endDrag = event => {
    if (!draggingProgress) return;
    draggingProgress = false;
    bar.classList.remove('dragging');
    seekListenTo(progressTimeFromEvent(event), progressWasPlaying);
  };
  bar.addEventListener('pointerup', endDrag);
  bar.addEventListener('pointercancel', endDrag);
}
function updateModeCopy() {
  $('mode-title').textContent = mode === 'score' ? '跟上音乐，\n打出高分。' : mode === 'rhythm' ? '你的速度，\n你的旋律。' : '只管听，\n让旋律流动。';
  $('mode-help').textContent = mode === 'score' ? '下沿抵达判定线时点击，失误不会结束。' : mode === 'rhythm' ? '依次点击歌词，音乐跟着你的速度走。' : '音块自动触发，可随时点击或拖动下方进度条跳转。';
  updateProgressSeekable();
}
function resume() {
  if (pendingMode !== mode) { applyPendingMode(); prepare(); return; }
  if (settingsOrigin === 'ready') { prepare(); return; }
  if (settingsOrigin === 'result') { if (resultOverlay) showResult(); else prepare(); return; }
  begin();
}
if ($('resume')) $('resume').onclick = resume;
$('pause-mode')?.querySelectorAll('button').forEach(button => button.onclick = () => {
  if (button.dataset.value === 'chart') {
    openChartEditor({song:selected, bytes:songBytes, alignment, volume:Number($('volume').value)}).catch(error => { $('mode-change-note').textContent = error.message; });
    return;
  }
  pendingMode = button.dataset.value; updatePauseMode();
});
if ($('restart')) $('restart').onclick = () => { if (round && state === 'paused') { applyPendingMode(); prepare(); begin(); } };
if ($('settle-now')) $('settle-now').onclick = () => { if (round && state === 'paused' && settingsOrigin === 'playing') finish({ early: true }); };
if ($('leave')) $('leave').onclick = () => { stop(); location.assign('./index.html'); };
if ($('pause-leave')) $('pause-leave').onclick = () => $('leave').onclick();
for (const id of ['volume', 'pause-volume']) if ($(id)) $(id).oninput = event => { const volume = Number(event.target.value); $('volume').value = volume; if ($('pause-volume')) $('pause-volume').value = volume; menuAudio.volume = volume; if (transport) transport.volume = volume; };
if ($('offset')) $('offset').oninput = event => { offset = Number(event.target.value) / 1000; $('offset-value').textContent = `${event.target.value} ms`; };
for (const id of ['mode']) {
  $(id)?.querySelectorAll('button').forEach(button => button.onclick = () => {
    $(id).querySelectorAll('button').forEach(item => { item.classList.toggle('active', item === button); item.setAttribute('aria-pressed', String(item === button)); });
    mode = button.dataset.value;
    updateCardScores();
  });
}
function updateMenuButton() {
  if (!$('menu-sound')) return;
  $('menu-sound').innerHTML = icon('music') + `<span>${menuAudio.enabled ? '音乐已开' : '开启音乐'}</span>`;
  $('menu-sound').setAttribute('aria-pressed', String(menuAudio.enabled));
}
if ($('menu-sound')) $('menu-sound').onclick = async () => {
  menuPreference = !menuAudio.enabled;
  if (menuPreference) await menuAudio.start(); else menuAudio.stop();
  updateMenuButton();
};
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('button') || !menuPreference) return;
  if (!event.target.closest('#board')) menuAudio.click().catch(() => {});
  if (state === 'library' && !event.target.closest('#menu-sound,.song-play')) menuAudio.start().then(updateMenuButton).catch(() => {});
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { menuAudio.stop(); updateMenuButton(); }
  else if (state === 'library' && menuPreference) menuAudio.start().then(updateMenuButton).catch(() => {});
});
if ($('library')) loadLibrary().then(() => initCatalogSearch({ getLibrary: () => library, selectSong, reloadLibrary: loadLibrary }));
else if ($('play-screen')) {
  (async () => {
    const key = new URLSearchParams(location.search).get('song');
    let song = (await deviceSongs()).find(song => songKey(song) === key);
    if (!song) { try { const cached = JSON.parse(sessionStorage.getItem('melody-selected')); if (cached && !cached.device && songKey(cached) === key) song = cached; } catch {} }
    if (!song) { let seeds; try { seeds = (await catalogApi('library')).songs; } catch { seeds = await (await request('./media/library.json')).json(); } song = seeds.find(song => songKey(song) === key); }
    if (!song) throw new Error('未找到歌曲，请返回列表选择');
    await selectSong(song);
  })().catch(error => { setState('error'); overlay('MUSIC', '请选择歌曲', error.message, '返回列表', () => location.assign('./index.html')); });
}
