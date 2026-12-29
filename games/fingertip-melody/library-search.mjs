import { downloadSong, importSong, isValidCoverFile } from './device-library.mjs';
import { mergeResults, resourceGroup } from './catalog.mjs';
import { catalogApi as api } from './service.mjs';
import { importArchive } from './song-archive.mjs';

const SOURCE_META = {
  netease: {
    label: '网易云音乐',
    placeholder: '搜索歌名或歌手',
    idle: '已下载优先 · 当前音源：网易云音乐',
    done: '已下载 → 网易云逐字 → 网易云普通 → 会员 · 下载后自动制谱'
  },
  qq: {
    label: 'QQ音乐',
    placeholder: '搜索 QQ 音乐歌名或歌手',
    idle: '已下载优先 · 当前音源：QQ音乐',
    done: '已下载 → QQ音乐可下载 → QQ音乐会员 · 下载后自动制谱'
  },
  video: {
    label: '视频音源',
    placeholder: '搜索视频/MV，或粘贴 B站 BV 号/链接',
    idle: '已下载优先 · 当前音源：视频音源（自动提取纯音频）',
    done: '视频音源下载后自动提取音轨并保留封面，可直接欣赏或进入制谱模式'
  }
};

function safeRemoteCover(url) {
  if (!url || typeof url !== 'string') return '';
  try {
    const parsed = new URL(url, location.href);
    return ['http:', 'https:', 'blob:'].includes(parsed.protocol) ? parsed.href : '';
  } catch { return ''; }
}

export function initCatalogSearch({ getLibrary, selectSong, reloadLibrary }) {
  const input = document.getElementById('catalog-query'), results = document.getElementById('catalog-results');
  const status = document.getElementById('catalog-status'), cards = document.getElementById('song-list');
  const sourceTabs = document.getElementById('catalog-sources');
  const titles = { local: '已下载曲库', yrc: '网络 · 逐字歌曲', audio: '网络 · 可下载音源', member: '会员与付费歌曲', unavailable: '暂不可用' };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const spinner = document.getElementById('search-loading'), memberDialog = document.getElementById('member-login');
  let activeSource = 'netease';
  let shown = {};
  let downloading = new Set();
  let remote = [], jobs = [], timer, version = 0, controller;
  const busy = job => ['queued', 'downloading', 'aligning'].includes(job?.stage);
  const trackKey = song => `${song.source || 'netease'}:${song.sourceId}`;
  let loggedIn = false, attempt = 0;
  const logout = document.getElementById('cloud-logout');
  function setAccount(value) { loggedIn = value; logout.hidden = !value; }
  api('login/state').then(data => setAccount(data.loggedIn)).catch(() => {});
  logout.onclick = async () => { await api('login/logout', { method: 'POST' }); setAccount(false); runSearch(); };
  const openLogin = document.getElementById('login-open');
  function clearLink() { openLogin.hidden = true; openLogin.removeAttribute('href'); }
  memberDialog.onclose = () => { attempt++; clearLink(); };
  const retry = document.getElementById('login-retry');
  retry.onclick = startLogin;

  async function startLogin() {
    const token = ++attempt, message = document.getElementById('login-message'), image = document.getElementById('login-qr');
    clearLink(); retry.hidden = true; image.hidden = true; message.textContent = '正在获取二维码…';
    try {
      const data = await api('login/start', { method: 'POST' });
      if (token !== attempt) return;
      if (!data.qrurl) throw new Error('曲库服务版本过旧，请双击启动曲库.cmd重启');
      const url = new URL(data.qrurl);
      if (url.origin !== 'https://music.163.com' || url.pathname !== '/login') throw new Error('授权链接无效，请刷新二维码');
      openLogin.href = url.href; openLogin.hidden = false;
      image.src = data.qrimg; image.hidden = false; message.textContent = '用网易云音乐 App 扫码，或点下方按钮授权后返回游戏。';
      while (token === attempt) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (token !== attempt) return;
        const { code } = await api('login/check');
        if (token !== attempt) return;
        if (code === 803) { setAccount(true); memberDialog.close(); runSearch(); return; }
        if (code === 800) throw new Error('二维码已过期');
        if (code === 802) message.textContent = '已扫码，请在手机上确认';
      }
    } catch (error) { if (token === attempt) { clearLink(); image.hidden = true; message.textContent = error.message; retry.hidden = false; } }
  }

  function sourceLabel(song) {
    if (song.source === 'qq') return 'QQ音乐';
    if (song.source === 'bilibili') return 'B站视频 · 提取音轨';
    return song.hasLyrics ? '网易云音乐' : '网易云音乐 · 暂无可用歌词';
  }

  function render() {
    const query = input.value.trim();
    cards.hidden = Boolean(query); results.hidden = !query;
    if (!query) { results.replaceChildren(); return; }
    const songs = mergeResults(getLibrary(), remote, query);
    let group; const counts = {}, totals = {};
    songs.forEach(song => { const key = resourceGroup(song); totals[key] = (totals[key] || 0) + 1; });
    results.innerHTML = songs.map((song, index) => {
      const next = resourceGroup(song);
      counts[next] = (counts[next] || 0) + 1;
      if (counts[next] > (shown[next] || 10)) return '';
      const heading = next !== group ? `<h3 class="search-group">${titles[next]}</h3>` : ''; group = next;
      const job = jobs.findLast(j => j.songId === song.sourceId);
      const playable = song.local && Boolean(song.audio);
      const member = song.access === 'member' || song.access === 'purchase';
      const loading = downloading.has(trackKey(song));
      const downloadable = ['authorized', 'public'].includes(song.access) || (song.local && !playable && song.source !== 'upload');
      const label = loading ? (song.source === 'bilibili' ? '提取中' : '下载中') : busy(job) ? job.message : playable ? '播放' : downloadable ? (job?.stage === 'error' ? '重试' : song.local ? '重新制谱' : song.source === 'bilibili' ? '提取音轨' : '下载') : song.source === 'upload' ? '待制谱' : song.access === 'member' ? '需会员' : song.access === 'purchase' ? '需购买' : '不可用';
      const note = busy(job) ? '' : job?.stage === 'error' ? job.message : song.local ? (playable ? (song.chart ? '已下载 · 可演奏' : '已下载 · 仅音频') : song.downloadNote || '已下载 · 等待制谱') : sourceLabel(song);
      const badge = song.hasYrc || song.timing === 'provider-character-timestamps'
        ? '<span class="word-badge">逐字</span>'
        : song.source === 'qq'
          ? '<span class="word-badge source-qq">QQ音乐</span>'
          : song.source === 'bilibili'
            ? '<span class="word-badge source-video">视频</span>'
            : '';
      const cover = safeRemoteCover(song.cover);
      const coverHtml = cover
        ? `<img src="${escape(cover)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">`
        : '';
      return `${heading}<article class="search-row"><div class="search-cover">${coverHtml}${icon(playable ? 'music' : 'cloud')}</div><div class="search-info"><strong>${escape(song.title)}</strong>${badge}<p>${escape(song.artist)} · ${Math.floor((song.duration || 0) / 60)}:${String(Math.floor((song.duration || 0) % 60)).padStart(2, '0')}</p><small>${escape(note)}</small></div><button class="search-action" data-song="${index}" ${loading || (!playable && !downloadable && !member) ? 'disabled' : ''} aria-label="${escape(label + ' ' + song.title)}">${loading ? '<span class="spinner"></span>' : icon(playable ? 'play' : 'download')}<span>${escape(label)}</span></button></article>${counts[next] === (shown[next] || 10) && totals[next] > counts[next] ? `<button class="load-more plain-button" data-more="${next}">加载更多 · ${titles[next]}</button>` : ''}`;
    }).join('') || '<p class="search-empty">暂时没有匹配的歌曲</p>';

    results.querySelectorAll('[data-more]').forEach(button => button.onclick = () => { shown[button.dataset.more] = (shown[button.dataset.more] || 10) + 10; render(); });
    results.querySelectorAll('button[data-song]').forEach(button => button.onclick = async () => {
      const song = songs[Number(button.dataset.song)];
      if (song.local && song.audio) { selectSong(song); return; }
      if (['member', 'purchase'].includes(song.access)) {
        if (song.source === 'qq') {
          status.textContent = '该 QQ 音乐曲目需平台会员，可切换到「视频音源」搜索同名 MV/翻唱或本地上传';
          return;
        }
        if (loggedIn) { status.textContent = '当前账号未获得此录音的下载权限'; return; }
        memberDialog.showModal(); startLogin(); return;
      }
      const key = trackKey(song);
      button.disabled = true; downloading.add(key); render();
      try {
        await downloadSong(song, message => { status.textContent = message; });
        await reloadLibrary(); downloading.delete(key); render();
      } catch (error) {
        status.textContent = error.message; downloading.delete(key); button.disabled = false; await reloadLibrary(); render();
      }
    });
  }

  function runSearch() {
    clearTimeout(timer); controller?.abort(); const current = ++version;
    const meta = SOURCE_META[activeSource] || SOURCE_META.netease;
    shown = {}; remote = []; spinner.hidden = !input.value.trim(); render();
    status.textContent = input.value.trim() ? `正在通过${meta.label}查找…` : meta.idle;
    if (!input.value.trim()) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const data = await api(`search?source=${encodeURIComponent(activeSource)}&q=${encodeURIComponent(input.value.trim())}`, { signal: controller.signal });
        if (current !== version) return;
        spinner.hidden = true; remote = data.songs || []; status.textContent = meta.done; render();
      } catch (error) {
        if (current === version && error.name !== 'AbortError') {
          spinner.hidden = true; status.textContent = error.message + '，本地歌曲仍可搜索';
        }
      }
    }, 350);
  }

  sourceTabs?.querySelectorAll('button[data-source]').forEach(button => {
    button.onclick = () => {
      const next = button.dataset.source;
      if (!SOURCE_META[next] || next === activeSource) return;
      activeSource = next;
      sourceTabs.querySelectorAll('button[data-source]').forEach(tab => {
        const active = tab === button;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      });
      input.placeholder = SOURCE_META[activeSource].placeholder;
      runSearch();
    };
  });

  input.addEventListener('input', runSearch);
  document.getElementById('catalog-search').onsubmit = event => { event.preventDefault(); runSearch(); };

  const uploadForm = document.getElementById('song-upload');
  const coverInput = uploadForm?.querySelector('input[name="cover"]');
  const coverPreview = document.getElementById('upload-cover-preview');
  const coverImg = document.getElementById('upload-cover-img');
  const coverName = document.getElementById('upload-cover-name');
  const coverClear = document.getElementById('upload-cover-clear');
  let coverPreviewUrl = '';
  function resetUploadCover() {
    if (coverPreviewUrl) { URL.revokeObjectURL(coverPreviewUrl); coverPreviewUrl = ''; }
    if (coverInput) coverInput.value = '';
    if (coverImg) coverImg.removeAttribute('src');
    if (coverName) coverName.textContent = '';
    if (coverPreview) coverPreview.hidden = true;
  }
  coverInput?.addEventListener('change', () => {
    const file = coverInput.files?.[0];
    if (!file) { resetUploadCover(); return; }
    if (!isValidCoverFile(file)) {
      resetUploadCover();
      document.getElementById('upload-status').textContent = '封面仅支持 15MB 以内的 JPG、PNG、WebP、GIF 或 AVIF 图片';
      return;
    }
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    coverPreviewUrl = URL.createObjectURL(file);
    coverImg.src = coverPreviewUrl;
    coverName.textContent = file.name;
    coverPreview.hidden = false;
  });
  coverClear?.addEventListener('click', resetUploadCover);
  window.addEventListener('pagehide', () => { if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl); });

  uploadForm.onsubmit = async event => {
    event.preventDefault(); const form = event.currentTarget, button = form.querySelector('button[type="submit"]');
    const output = document.getElementById('upload-status'); button.disabled = true; output.textContent = '正在导入…';
    try {
      const data = new FormData(form);
      if (data.get('archive')?.size) {
        await importArchive(data.get('archive'), message => { output.textContent = message; });
      } else {
        const metadata = {};
        if (data.get('title')?.trim()) metadata.title = data.get('title').trim();
        const cover = data.get('cover');
        if (cover?.size) metadata.coverFile = cover;
        await importSong(data.get('audio'), data.get('lyrics'), metadata, message => { output.textContent = message; });
      }
      form.reset();
      resetUploadCover();
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; await reloadLibrary(); render(); }
  };
  document.addEventListener('melody-library-changed', render);
}
