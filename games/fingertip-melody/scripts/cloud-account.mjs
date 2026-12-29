import cloud from 'NeteaseCloudMusicApi';

const pending = new Map(), sessions = new Map();
const cleanup = setInterval(() => {
  for (const store of [pending, sessions]) {
    for (const [device, entry] of store) {
      if (entry.until <= Date.now()) store.delete(device);
    }
  }
}, 60000);
cleanup.unref();

export function extractNeteaseCookie(rawCookie) {
  const parts = Array.isArray(rawCookie) ? rawCookie : String(rawCookie || '').split(/\r?\n|;/);
  const pairs = new Map();
  const ignore = new Set(['path', 'domain', 'expires', 'max-age', 'samesite', 'secure', 'httponly', 'priority']);
  for (const item of parts) {
    const first = String(item || '').split(';')[0].trim();
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const key = first.slice(0, eq).trim();
    const value = first.slice(eq + 1).trim();
    if (!key || !value || ignore.has(key.toLowerCase())) continue;
    pairs.set(key, value);
  }
  // 支持用户直接粘贴裸 MUSIC_U 值
  if (!pairs.has('MUSIC_U')) {
    const plain = String(rawCookie || '').trim();
    if (/^[A-Za-z0-9_-]{40,}$/.test(plain)) pairs.set('MUSIC_U', plain);
  }
  if (!pairs.has('MUSIC_U')) return '';
  return [...pairs.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function fetchNeteaseProfile(cookie) {
  try {
    const { body } = await cloud.user_account({ cookie });
    return {
      nickname: body?.profile?.nickname || '网易云会员',
      vipType: Number(body?.account?.vipType || 0),
      userId: body?.account?.id || null
    };
  } catch {
    return { nickname: '网易云用户', vipType: 0, userId: null };
  }
}

export function accountCookie(device) {
  const session = sessions.get(device);
  return session?.until > Date.now() ? session.cookie : '';
}

export function accountInfo(device) {
  const session = sessions.get(device);
  if (!session || session.until <= Date.now()) return { loggedIn: false, nickname: '' };
  return { loggedIn: true, nickname: session.nickname || '网易云用户', vipType: session.vipType || 0 };
}

export async function loginByCookie(device, rawCookie) {
  const value = extractNeteaseCookie(rawCookie);
  if (!value) throw new Error('请粘贴包含 MUSIC_U 的网易云 Cookie 或 MUSIC_U 凭证值');
  const { body } = await cloud.user_account({ cookie: value });
  if (!body?.account?.id && !body?.profile?.userId) {
    throw new Error('该网易云凭证无效或已过期，请重新复制');
  }
  const nickname = body?.profile?.nickname || '网易云用户';
  const vipType = Number(body?.account?.vipType || 0);
  sessions.set(device, { cookie: value, nickname, vipType, until: Date.now() + 24 * 3600000 });
  pending.delete(device);
  return { loggedIn: true, nickname, vipType };
}

export async function loginAction(action, device, payload = {}) {
  if (action === 'logout') {
    pending.delete(device);
    sessions.delete(device);
    return { loggedIn: false, nickname: '' };
  }
  if (action === 'cookie') {
    return loginByCookie(device, payload?.cookie);
  }
  if (action === 'start') {
    const key = (await cloud.login_qr_key({ timestamp: Date.now() })).body?.data?.unikey;
    if (!key) throw new Error('网易云暂未返回登录二维码');
    const { qrimg, qrurl } = (await cloud.login_qr_create({ key, qrimg: true, platform: 'web', timestamp: Date.now() })).body.data;
    pending.set(device, { key, until: Date.now() + 180000 });
    return { qrimg, qrurl };
  }
  if (action === 'state') return accountInfo(device);

  const entry = pending.get(device);
  if (!entry || entry.until <= Date.now()) return { code: 800 };
  const { body, cookie } = await cloud.login_qr_check({ key: entry.key, noCookie: true, timestamp: Date.now() });
  if (pending.get(device) !== entry) return { code: 800 };
  if (body.code === 803) {
    // 同时兼容 NeteaseCloudMusicApi 的外层 cookie 数组与 body.cookie 字符串
    const value = extractNeteaseCookie(Array.isArray(cookie) && cookie.length ? cookie : body.cookie);
    if (!value) throw new Error('网易云未返回有效登录凭据，请重试或改用凭证导入');
    const profile = await fetchNeteaseProfile(value);
    sessions.set(device, { cookie: value, nickname: profile.nickname, vipType: profile.vipType, until: Date.now() + 24 * 3600000 });
    pending.delete(device);
    return { code: 803, loggedIn: true, nickname: profile.nickname, vipType: profile.vipType };
  }
  if (![800, 801, 802, 803].includes(body.code)) throw new Error('网易云登录状态查询失败');
  return { code: body.code };
}

export async function downloadUrl(id, cookie) {
  const { body } = await cloud.song_download_url_v1({ id, cookie, level: 'standard' });
  const track = body.data;
  if (!track?.url || track.freeTrialInfo || (track.code && track.code !== 200)) return null;
  const url = new URL(track.url);
  if (!/\.(126\.net|163\.com)$/.test(url.hostname) || !['http:', 'https:'].includes(url.protocol)) return null;
  url.protocol = 'https:';
  return url.href;
}

export async function memberLyrics(id, cookie) {
  return (await cloud.lyric_new({ id, cookie })).body;
}
