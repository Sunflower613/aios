// QQ 音乐会员登录（支持 QQ 官方扫码换票 + 手动粘贴 Cookie 凭证导入）
const QQ_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const QQ_APP_ID = '716027609';
const QQ_CLIENT_ID = '100497308';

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

export function hash33(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash += (hash << 5) + text.charCodeAt(i);
  }
  return hash & 2147483647;
}

export function qqGtk(skey) {
  let hash = 5381;
  for (let i = 0; i < skey.length; i++) {
    hash += (hash << 5) + skey.charCodeAt(i);
  }
  return hash & 0x7fffffff;
}

export function parseQqCookieInput(raw) {
  const map = new Map();
  for (const segment of String(raw || '').split(/\r?\n|;/)) {
    const trimmed = segment.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key && val) map.set(key, val);
  }
  const rawUin = map.get('uin') || map.get('p_uin') || map.get('wxuin') || map.get('musicid') || '';
  const uin = rawUin.replace(/^o0*/, '').replace(/\D/g, '');
  const key = map.get('qm_keyst') || map.get('qqmusic_key') || map.get('musickey') || '';
  if (!uin || !key || !/^[\x21-\x7e]{8,512}$/.test(key)) return null;
  const cookie = `uin=${uin}; qm_keyst=${key}; qqmusic_key=${key}`;
  return { uin, key, cookie };
}

function collectCookies(res, jar) {
  const list = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  for (const line of list) {
    const first = String(line || '').split(';')[0].trim();
    const eq = first.indexOf('=');
    if (eq > 0) jar.set(first.slice(0, eq).trim(), first.slice(eq + 1).trim());
  }
}

function formatJar(jar) {
  return [...jar.entries()].filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}=${v}`).join('; ');
}

export function qqAccountAuth(device) {
  const session = sessions.get(device);
  if (!session || session.until <= Date.now()) return null;
  return { uin: session.uin, key: session.key, cookie: session.cookie, nickname: session.nickname };
}

export function qqAccountInfo(device) {
  const auth = qqAccountAuth(device);
  if (!auth) return { loggedIn: false, nickname: '' };
  return { loggedIn: true, nickname: auth.nickname || `QQ用户(${auth.uin.slice(-4)})` };
}

async function exchangeQqOAuth(ptsigUrl, nickname) {
  const parsed = new URL(ptsigUrl);
  if (!/(^|\.)qq\.com$/i.test(parsed.hostname) || parsed.protocol !== 'https:') {
    throw new Error('QQ 授权跳转地址无效');
  }
  const jar = new Map();
  // 1. 跟随 ptlogin 回调拿到 p_skey / p_uin
  let currentUrl = parsed.href;
  for (let hop = 0; hop < 4; hop++) {
    const r = await fetch(currentUrl, {
      headers: { 'User-Agent': QQ_UA, Referer: 'https://xui.ptlogin2.qq.com/', Cookie: formatJar(jar) },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000)
    });
    collectCookies(r, jar);
    await r.body?.cancel();
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      const next = new URL(loc, currentUrl);
      if (!/(^|\.)qq\.com$/i.test(next.hostname)) break;
      currentUrl = next.href;
    } else {
      break;
    }
  }

  const pSkey = jar.get('p_skey') || jar.get('skey') || '';
  const pUin = (jar.get('p_uin') || jar.get('uin') || '').replace(/^o0*/, '').replace(/\D/g, '');
  if (!pSkey) throw new Error('未获取到 QQ 授权凭据，请重新扫码或粘贴 Cookie');

  // 2. 通过 graph.qq.com 获取 QQ 音乐 OAuth code
  const gTk = qqGtk(pSkey);
  const authBody = new URLSearchParams({
    response_type: 'code',
    client_id: QQ_CLIENT_ID,
    redirect_uri: 'https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/',
    scope: 'get_user_info,get_app_friends',
    state: 'state',
    switch: '',
    from_ptlogin: '1',
    src: '1',
    update_auth: '1',
    openapi: '1010_1030',
    g_tk: String(gTk),
    auth_time: String(Date.now()),
    ui: 'A9B3B2B1-1234-4321-8888-1234567890AB'
  });
  const authRes = await fetch('https://graph.qq.com/oauth2.0/authorize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': QQ_UA,
      Referer: 'https://graph.qq.com/oauth2.0/show',
      Origin: 'https://graph.qq.com',
      Cookie: formatJar(jar)
    },
    body: authBody.toString(),
    redirect: 'manual',
    signal: AbortSignal.timeout(12000)
  });
  const authLoc = authRes.headers.get('location') || '';
  await authRes.body?.cancel();
  const code = new URL(authLoc, 'https://y.qq.com').searchParams.get('code');
  if (!code) throw new Error('QQ 音乐 OAuth 授权码获取失败，请改用粘贴 Cookie 方式登录');

  // 3. 用 code 向 musicu.fcg 换取 QQ 音乐 musickey / qm_keyst
  const loginRes = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/', 'User-Agent': QQ_UA },
    body: JSON.stringify({
      comm: { g_tk: gTk, platform: 'yqq', ct: 24, cv: 0 },
      req: {
        module: 'QQConnectLogin.LoginServer',
        method: 'QQLogin',
        param: { code }
      }
    }),
    signal: AbortSignal.timeout(12000)
  });
  const loginJson = await loginRes.json();
  const loginData = loginJson?.req?.data || {};
  const musickey = loginData.musickey || loginData.qm_keyst || '';
  const musicid = String(loginData.musicid || pUin || '').replace(/\D/g, '');
  if (!musickey || !musicid) {
    throw new Error('QQ 音乐未返回会员密钥，请使用下方粘贴 Cookie 方式导入');
  }
  return {
    uin: musicid,
    key: musickey,
    cookie: `uin=${musicid}; qm_keyst=${musickey}; qqmusic_key=${musickey}`,
    nickname: nickname || loginData.nick || `QQ用户(${musicid.slice(-4)})`
  };
}

export async function qqLoginAction(action, device, payload = {}) {
  if (action === 'logout') {
    pending.delete(device);
    sessions.delete(device);
    return { loggedIn: false, nickname: '' };
  }
  if (action === 'state') {
    return qqAccountInfo(device);
  }
  if (action === 'cookie') {
    const parsed = parseQqCookieInput(payload?.cookie);
    if (!parsed) throw new Error('请粘贴包含有效 uin 和 qm_keyst（或 qqmusic_key）的 QQ 音乐 Cookie');
    // 轻量探测凭据是否被上游明确拒绝；网络波动时不误伤
    try {
      const checkRes = await fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/', 'User-Agent': QQ_UA, Cookie: parsed.cookie },
        body: JSON.stringify({
          comm: { uin: parsed.uin, format: 'json', ct: 24, cv: 0, authst: parsed.key, tmeLoginType: 2 },
          req: {
            module: 'vkey.GetVkeyServer',
            method: 'CgiGetVkey',
            param: { guid: '2796982635', songmid: ['0039MnYb0qxYhV'], songtype: [0], uin: parsed.uin, loginflag: 1, platform: '20' }
          }
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (checkRes.ok) {
        const data = await checkRes.json();
        const code = data?.req?.code ?? data?.code;
        if (code === 1000 || code === 104003) {
          throw new Error('该 QQ 音乐 Cookie 无效或已过期，请重新复制');
        }
      }
    } catch (error) {
      if (error?.message?.includes('无效或已过期')) throw error;
    }
    const nickname = `QQ音乐(${parsed.uin.slice(-4)})`;
    sessions.set(device, { ...parsed, nickname, until: Date.now() + 24 * 3600000 });
    pending.delete(device);
    return { loggedIn: true, nickname };
  }
  if (action === 'start') {
    const qrUrl = `https://ssl.ptlogin2.qq.com/ptqrshow?appid=${QQ_APP_ID}&e=2&l=M&s=3&d=72&v=4&t=${Math.random()}&daid=383&pt_3rd_aid=${QQ_CLIENT_ID}`;
    const res = await fetch(qrUrl, {
      headers: { Referer: 'https://xui.ptlogin2.qq.com/', 'User-Agent': QQ_UA },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('获取 QQ 音乐二维码失败');
    const jar = new Map();
    collectCookies(res, jar);
    const qrsig = jar.get('qrsig');
    if (!qrsig) throw new Error('未获取到 QQ 二维码签名');
    const imgBuf = Buffer.from(await res.arrayBuffer());
    pending.set(device, { qrsig, until: Date.now() + 180000 });
    return { qrimg: `data:image/png;base64,${imgBuf.toString('base64')}` };
  }

  // check
  const entry = pending.get(device);
  if (!entry || entry.until <= Date.now()) return { code: 800 };
  const token = hash33(entry.qrsig);
  const checkUrl = `https://ssl.ptlogin2.qq.com/ptqrlogin?u1=${encodeURIComponent('https://graph.qq.com/oauth2.0/login_jump')}&ptqrtoken=${token}&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052&action=0-0-${Date.now()}&js_ver=23091516&js_type=1&login_sig=&pt_uistyle=40&aid=${QQ_APP_ID}&daid=383&pt_3rd_aid=${QQ_CLIENT_ID}&`;
  const res = await fetch(checkUrl, {
    headers: { Referer: 'https://xui.ptlogin2.qq.com/', Cookie: `qrsig=${entry.qrsig}`, 'User-Agent': QQ_UA },
    signal: AbortSignal.timeout(12000)
  });
  const text = await res.text();
  const match = text.match(/ptuiCB\('([^']*)','([^']*)','([^']*)','([^']*)','([^']*)','([^']*)'\)/);
  if (!match) return { code: 801 };
  const [, statusCode, , redirectUrl, , , nickname] = match;
  if (statusCode === '66') return { code: 801 }; // 等待扫码
  if (statusCode === '67') return { code: 802 }; // 已扫码待确认
  if (statusCode === '65' || statusCode === '68') {
    pending.delete(device);
    return { code: 800 }; // 已过期或拒绝
  }
  if (statusCode === '0' && redirectUrl) {
    if (pending.get(device) !== entry) return { code: 800 };
    const auth = await exchangeQqOAuth(redirectUrl, nickname);
    sessions.set(device, { ...auth, until: Date.now() + 24 * 3600000 });
    pending.delete(device);
    return { code: 803, loggedIn: true, nickname: auth.nickname };
  }
  return { code: 801 };
}
