// 酷狗音乐会员登录（支持酷狗官方 App 扫码登录 + 手动粘贴 Cookie 凭证导入）
import { createHash } from 'node:crypto';

export const KUGOU_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
export const KUGOU_WEB_SECRET = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';
export const KUGOU_ANDROID_SECRET = 'OIlwieks28dk2k092lksi2UIkp';
export const KUGOU_APP_ID = '1005';
export const KUGOU_SRC_APP_ID = '2919';
export const KUGOU_CLIENT_VER = '20489';

const pending = new Map();
const sessions = new Map();

const cleanup = setInterval(() => {
  for (const store of [pending, sessions]) {
    for (const [device, entry] of store) {
      if (entry.until <= Date.now()) store.delete(device);
    }
  }
}, 60000);
cleanup.unref();

export function md5(text) {
  return createHash('md5').update(String(text)).digest('hex');
}

export function signKugouWeb(params, body = '') {
  const sorted = Object.keys(params)
    .map(key => `${key}=${params[key]}`)
    .sort()
    .join('');
  return md5(`${KUGOU_WEB_SECRET}${sorted}${body}${KUGOU_WEB_SECRET}`);
}

export function signKugouAndroid(params, body = '') {
  const sorted = Object.keys(params)
    .map(key => `${key}=${params[key]}`)
    .sort()
    .join('');
  return md5(`${KUGOU_ANDROID_SECRET}${sorted}${body}${KUGOU_ANDROID_SECRET}`);
}

function deviceIds(device) {
  const guid = md5(`sunflower-melody-${device || 'default'}`);
  const mid = BigInt(`0x${guid}`).toString(10);
  return { guid, mid };
}

export function parseKugouCookieInput(raw) {
  const map = new Map();
  for (const segment of String(raw || '').split(/\r?\n|;/)) {
    const trimmed = segment.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && val) map.set(key.toLowerCase(), val);
  }
  const rawUserId = map.get('userid') || map.get('kugooid') || map.get('uid') || '';
  const userid = rawUserId.replace(/\D/g, '');
  const token = map.get('token') || map.get('t') || '';
  if (!userid || userid === '0' || !token || !/^[\x21-\x7e]{16,512}$/.test(token)) {
    return null;
  }
  const dfid = map.get('dfid') || '';
  const safeDfid = /^[\x21-\x7e]{1,128}$/.test(dfid) ? dfid : '-';
  return { userid, token, dfid: safeDfid };
}

export function kugouAccountAuth(device) {
  const session = sessions.get(device);
  if (!session || session.until <= Date.now()) return null;
  return {
    userid: session.userid,
    token: session.token,
    dfid: session.dfid || '-',
    mid: session.mid,
    nickname: session.nickname
  };
}

export function kugouAccountInfo(device) {
  const auth = kugouAccountAuth(device);
  if (!auth) return { loggedIn: false, nickname: '' };
  return { loggedIn: true, nickname: auth.nickname || `酷狗用户(${auth.userid.slice(-4)})` };
}

export async function kugouLoginAction(action, device, payload = {}) {
  if (action === 'logout') {
    pending.delete(device);
    sessions.delete(device);
    return { loggedIn: false, nickname: '' };
  }
  if (action === 'state') {
    return kugouAccountInfo(device);
  }
  if (action === 'cookie') {
    const parsed = parseKugouCookieInput(payload?.cookie);
    if (!parsed) {
      throw new Error('请粘贴包含 token（或 t）与 userid（或 KugooID）的酷狗音乐 Cookie');
    }
    const { mid } = deviceIds(device);
    const nickname = `酷狗用户(${parsed.userid.slice(-4)})`;
    sessions.set(device, { ...parsed, mid, nickname, until: Date.now() + 24 * 3600000 });
    pending.delete(device);
    return { loggedIn: true, nickname };
  }
  if (action === 'start') {
    const { guid } = deviceIds(device);
    const params = {
      appid: '1001',
      type: '1',
      plat: '4',
      qrcode_txt: `https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=${KUGOU_APP_ID}&`,
      srcappid: KUGOU_SRC_APP_ID,
      clientver: KUGOU_CLIENT_VER,
      clienttime: String(Date.now()),
      mid: guid,
      uuid: guid,
      dfid: '-'
    };
    params.signature = signKugouWeb(params);
    const res = await fetch(`https://login-user.kugou.com/v2/qrcode?${new URLSearchParams(params)}`, {
      headers: { 'User-Agent': KUGOU_UA, Referer: 'https://www.kugou.com/' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error('获取酷狗登录二维码失败');
    }
    const json = await res.json();
    if (json?.status !== 1 || !json?.data?.qrcode || !json?.data?.qrcode_img) {
      throw new Error('酷狗暂未返回登录二维码，请稍后重试');
    }
    pending.set(device, { qrcode: json.data.qrcode, guid, until: Date.now() + 180000 });
    return { qrimg: json.data.qrcode_img };
  }

  // check
  const entry = pending.get(device);
  if (!entry || entry.until <= Date.now()) return { code: 800 };
  const params = {
    plat: '4',
    appid: KUGOU_APP_ID,
    srcappid: KUGOU_SRC_APP_ID,
    qrcode: entry.qrcode,
    clientver: KUGOU_CLIENT_VER,
    clienttime: String(Date.now()),
    mid: entry.guid,
    uuid: entry.guid,
    dfid: '-'
  };
  params.signature = signKugouWeb(params);
  const res = await fetch(`https://login-user.kugou.com/v2/get_userinfo_qrcode?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': KUGOU_UA, Referer: 'https://www.kugou.com/' },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    await res.body?.cancel();
    return { code: 801 };
  }
  const json = await res.json();
  const data = json?.data || {};
  const status = Number(data.status);
  if (status === 0) {
    pending.delete(device);
    return { code: 800 };
  }
  if (status === 1) return { code: 801 };
  if (status === 2) return { code: 802 };
  if (status === 4) {
    if (pending.get(device) !== entry) return { code: 800 };
    const token = String(data.token || '').trim();
    const userid = String(data.userid || '').replace(/\D/g, '');
    if (!token || !userid || userid === '0') {
      throw new Error('酷狗未返回有效登录凭据，请重试或改用粘贴 Cookie 方式登录');
    }
    const nickname = String(data.nickname || '').trim() || `酷狗用户(${userid.slice(-4)})`;
    const { mid } = deviceIds(device);
    sessions.set(device, {
      userid,
      token,
      dfid: '-',
      mid,
      nickname,
      until: Date.now() + 24 * 3600000
    });
    pending.delete(device);
    return { code: 803, loggedIn: true, nickname };
  }
  return { code: 801 };
}
