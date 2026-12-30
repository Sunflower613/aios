import { downloadSong, importSong, isValidCoverFile } from './device-library.mjs';
import { mergeResults, resourceGroup } from './catalog.mjs';
import { catalogApi as api } from './service.mjs';
import { importArchive } from './song-archive.mjs';

const SOURCE_META = {
  music: {
    label: '网易云 + QQ + 酷狗',
    placeholder: '搜索网易云、QQ 与酷狗音乐歌名或歌手',
    idle: '已下载优先 · 同时搜索网易云、QQ 与酷狗音乐',
    done: '已合并展示网易云、QQ 与酷狗音乐 · 已下载 → 逐字 → 可下载 → 会员'
  },
  video: {
    label: '视频音源',
    placeholder: '搜索视频/MV，或粘贴 B站 BV 号/链接',
    idle: '已下载优先 · 视频音源（自动提取音轨并匹配歌词）',
    done: '视频音源下载时自动提取纯音频并匹配歌词，可直接演奏或欣赏'
  }
};

const LOGIN_PROVIDERS = {
  netease: {
    prefix: 'login',
    title: '网易云音乐会员',
    scanPrompt: '请使用「网易云音乐 App」扫一扫下方二维码（不要直接在浏览器打开网页版登录）。',
    cookieHint: '若已在网页版登录网易云，可按 F12 复制请求头 Cookie 或 MUSIC_U 的值粘贴到下方：',
    cookiePlaceholder: '粘贴包含 MUSIC_U=... 的 Cookie，或直接粘贴 MUSIC_U 值'
  },
  qq: {
    prefix: 'qq-login',
    title: 'QQ音乐会员',
    scanPrompt: '请使用「手机 QQ」扫一扫下方二维码并确认授权登录 QQ 音乐。',
    cookieHint: '若扫码受限，可在网页版 y.qq.com 登录后复制包含 uin 与 qm_keyst（或 qqmusic_key）的 Cookie 粘贴到下方：',
    cookiePlaceholder: '粘贴包含 uin=...; qm_keyst=... 的 QQ 音乐 Cookie'
  },
  kugou: {
    prefix: 'kugou-login',
    title: '酷狗音乐会员',
    scanPrompt: '请使用「酷狗音乐 App」扫一扫下方二维码并确认授权登录。',
    cookieHint: '若扫码受限，可粘贴包含 token（或 t）与 userid（或 KugooID）的酷狗 Cookie：',
    cookiePlaceholder: '粘贴包含 token=...; userid=... 的酷狗音乐 Cookie'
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
  const loginTitle = document.getElementById('login-title');
  const loginMessage = document.getElementById('login-message');
  const loginQr = document.getElementById('login-qr');
  const retry = document.getElementById('login-retry');
  const cookiePanel = document.getElementById('login-cookie-panel');
  const cookieHint = document.getElementById('login-cookie-hint');
  const cookieInput = document.getElementById('login-cookie-input');
  const cookieSubmit = document.getElementById('login-cookie-submit');
  const neteaseBtn = document.getElementById('netease-account');
  const qqBtn = document.getElementById('qq-account');
  const kugouBtn = document.getElementById('kugou-account');

  let activeSource = 'music';
  let loginProvider = 'netease';
  let shown = {};
  let downloading = new Set();
  let remote = [], jobs = [], timer, version = 0, controller;
  const busy = job => ['queued', 'downloading', 'aligning'].includes(job?.stage);
  const trackKey = song => `${song.source || 'netease'}:${song.sourceId}`;

  const accounts = {
    netease: { loggedIn: false, nickname: '' },
    qq: { loggedIn: false, nickname: '' },
    kugou: { loggedIn: false, nickname: '' }
  };
  let attempt = 0;

  function renderAccountButtons() {
    if (neteaseBtn) {
      const a = accounts.netease;
      neteaseBtn.textContent = a.loggedIn ? `网易云：${a.nickname || '已登录'} · 退出` : '网易云登录';
      neteaseBtn.classList.toggle('logged-in', a.loggedIn);
    }
    if (qqBtn) {
      const a = accounts.qq;
      qqBtn.textContent = a.loggedIn ? `QQ音乐：${a.nickname || '已登录'} · 退出` : 'QQ音乐登录';
      qqBtn.classList.toggle('logged-in', a.loggedIn);
    }
    if (kugouBtn) {
      const a = accounts.kugou;
      kugouBtn.textContent = a.loggedIn ? `酷狗：${a.nickname || '已登录'} · 退出` : '酷狗登录';
      kugouBtn.classList.toggle('logged-in', a.loggedIn);
    }
  }

  function setAccount(provider, info) {
    accounts[provider] = { loggedIn: Boolean(info?.loggedIn), nickname: info?.nickname || '' };
    renderAccountButtons();
  }

  api('login/state').then(data => setAccount('netease', data)).catch(() => {});
  api('qq-login/state').then(data => setAccount('qq', data)).catch(() => {});
  api('kugou-login/state').then(data => setAccount('kugou', data)).catch(() => {});

  async function handleAccountButton(provider) {
    if (accounts[provider].loggedIn) {
      const prefix = LOGIN_PROVIDERS[provider].prefix;
      await api(`${prefix}/logout`, { method: 'POST' }).catch(() => {});
      setAccount(provider, { loggedIn: false, nickname: '' });
      status.textContent = `已退出${LOGIN_PROVIDERS[provider].title}账号`;
      runSearch();
      return;
    }
    openLoginDialog(provider);
  }

  if (neteaseBtn) neteaseBtn.onclick = () => handleAccountButton('netease');
  if (qqBtn) qqBtn.onclick = () => handleAccountButton('qq');
  if (kugouBtn) kugouBtn.onclick = () => handleAccountButton('kugou');

  memberDialog.onclose = () => { attempt++; };
  retry.onclick = () => startLogin(loginProvider);

  function openLoginDialog(provider) {
    loginProvider = LOGIN_PROVIDERS[provider] ? provider : 'netease';
    const meta = LOGIN_PROVIDERS[loginProvider];
    if (loginTitle) loginTitle.textContent = meta.title;
    if (cookieHint) cookieHint.textContent = meta.cookieHint;
    if (cookieInput) { cookieInput.value = ''; cookieInput.placeholder = meta.cookiePlaceholder; }
    if (cookiePanel) cookiePanel.open = false;
    memberDialog.showModal();
    startLogin(loginProvider);
  }

  async function startLogin(provider) {
    const meta = LOGIN_PROVIDERS[provider] || LOGIN_PROVIDERS.netease;
    const token = ++attempt;
    retry.hidden = true;
    loginQr.hidden = true;
    loginMessage.textContent = '正在获取登录二维码…';
    try {
      const data = await api(`${meta.prefix}/start`, { method: 'POST' });
      if (token !== attempt) return;
      if (!data.qrimg) throw new Error('未能获取登录二维码，请稍后重试');
      loginQr.src = data.qrimg;
      loginQr.hidden = false;
      loginMessage.textContent = meta.scanPrompt;
      while (token === attempt) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (token !== attempt) return;
        const result = await api(`${meta.prefix}/check`);
        if (token !== attempt) return;
        if (result.code === 803) {
          setAccount(provider, { loggedIn: true, nickname: result.nickname || '' });
          memberDialog.close();
          status.textContent = `${meta.title}登录成功${result.nickname ? `（${result.nickname}）` : ''}，正在刷新曲库权限…`;
          runSearch();
          return;
        }
        if (result.code === 800) throw new Error('二维码已过期，请刷新二维码');
        if (result.code === 802) loginMessage.textContent = '已扫码，请在手机 App 上点击确认授权…';
      }
    } catch (error) {
      if (token === attempt) {
        loginQr.hidden = true;
        loginMessage.textContent = error.message;
        retry.hidden = false;
      }
    }
  }

  if (cookieSubmit) {
    cookieSubmit.onclick = async () => {
      const raw = cookieInput?.value?.trim();
      if (!raw) { loginMessage.textContent = '请先粘贴 Cookie 凭证'; return; }
      const meta = LOGIN_PROVIDERS[loginProvider] || LOGIN_PROVIDERS.netease;
      cookieSubmit.disabled = true;
      loginMessage.textContent = '正在验证登录凭证…';
      try {
        const result = await api(`${meta.prefix}/cookie`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: raw })
        });
        attempt++;
        setAccount(loginProvider, { loggedIn: true, nickname: result.nickname || '' });
        if (cookieInput) cookieInput.value = '';
        memberDialog.close();
        status.textContent = `${meta.title}凭证导入成功${result.nickname ? `（${result.nickname}）` : ''}，正在刷新曲库…`;
        runSearch();
      } catch (error) {
        loginMessage.textContent = error.message;
      } finally {
        cookieSubmit.disabled = false;
      }
    };
  }

  function sourceLabel(song) {
    if (song.source === 'qq') return 'QQ音乐';
    if (song.source === 'kugou') return song.hasYrc ? '酷狗音乐 · 原生逐字' : '酷狗音乐';
    if (song.source === 'bilibili') return 'B站视频 · 自动提取音轨并匹配歌词';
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
      const badges = [];
      if (song.hasYrc || song.timing === 'provider-character-timestamps') badges.push('<span class="word-badge">逐字</span>');
      if (song.source === 'qq') badges.push('<span class="word-badge source-qq">QQ音乐</span>');
      else if (song.source === 'kugou') badges.push('<span class="word-badge source-kugou">酷狗</span>');
      else if (song.source === 'netease') badges.push('<span class="word-badge source-netease">网易云</span>');
      else if (song.source === 'bilibili') badges.push('<span class="word-badge source-video">视频</span>');
      const cover = safeRemoteCover(song.cover);
      const coverHtml = cover
        ? `<img src="${escape(cover)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">`
        : '';
      return `${heading}<article class="search-row"><div class="search-cover">${coverHtml}${icon(playable ? 'music' : 'cloud')}</div><div class="search-info"><strong>${escape(song.title)}</strong>${badges.join('')}<p>${escape(song.artist)} · ${Math.floor((song.duration || 0) / 60)}:${String(Math.floor((song.duration || 0) % 60)).padStart(2, '0')}</p><small>${escape(note)}</small></div><button class="search-action" data-song="${index}" ${loading || (!playable && !downloadable && !member) ? 'disabled' : ''} aria-label="${escape(label + ' ' + song.title)}">${loading ? '<span class="spinner"></span>' : icon(playable ? 'play' : 'download')}<span>${escape(label)}</span></button></article>${counts[next] === (shown[next] || 10) && totals[next] > counts[next] ? `<button class="load-more plain-button" data-more="${next}">加载更多 · ${titles[next]}</button>` : ''}`;
    }).join('') || '<p class="search-empty">暂时没有匹配的歌曲</p>';

    results.querySelectorAll('[data-more]').forEach(button => button.onclick = () => { shown[button.dataset.more] = (shown[button.dataset.more] || 10) + 10; render(); });
    results.querySelectorAll('button[data-song]').forEach(button => button.onclick = async () => {
      const song = songs[Number(button.dataset.song)];
      if (song.local && song.audio) { selectSong(song); return; }
      if (['member', 'purchase'].includes(song.access)) {
        const provider = song.source === 'qq' ? 'qq' : song.source === 'kugou' ? 'kugou' : 'netease';
        if (accounts[provider].loggedIn) {
          status.textContent = `当前${LOGIN_PROVIDERS[provider].title}账号未获得此曲目下载权限，可尝试切换「视频音源」`;
          return;
        }
        openLoginDialog(provider);
        return;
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
    const meta = SOURCE_META[activeSource] || SOURCE_META.music;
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
