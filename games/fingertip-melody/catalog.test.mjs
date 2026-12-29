import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { mergeResults, resourceGroup } from './catalog.mjs';
import { accessFor, validId } from './scripts/netease.mjs';
import { validQqMid, normalizeQqTrack, safeQqMediaUrl } from './scripts/qqmusic.mjs';
import { validBvid, extractBvid, parseDurationText, stripHtmlTags, safeBiliMediaUrl, pickBestDashAudio, cleanVideoSearchQuery, findMatchingLyrics } from './scripts/video-source.mjs';
import { extractNeteaseCookie } from './scripts/cloud-account.mjs';
import { hash33, qqGtk, parseQqCookieInput } from './scripts/qq-account.mjs';
import { createServer, allowedOrigin, safeStaticPath, yrcToLrc, receiveUpload } from './scripts/server.mjs';

test('local > public YRC > public LRC > membership, with recording-specific deduplication', () => {
  const track = (id, props = {}) => ({ source: 'netease', sourceId: id, title: '光年之外', artist: '甲', ...props });
  const local = [track('1'), track('5', { available: false }), track('6', { title: '其他歌' })];
  const remote = [track('4', { access: 'member', hasYrc: true }), track('3', { access: 'public' }), track('2', { access: 'public', hasYrc: true }), track('1'), track('1', { source: 'other', access: 'public' })];
  const result = mergeResults(local, remote, ' 光年 ');
  assert.deepEqual(result.map(s => resourceGroup(s)), ['local', 'yrc', 'audio', 'audio', 'member']);
  assert.equal(result.filter(s => s.sourceId === '1').length, 2);
});
test('unavailable audio is not automatically labelled membership', () => {
  assert.equal(accessFor(true, 8), 'public');
  assert.equal(accessFor(true, 1), 'public');
  assert.equal(accessFor(false, 0), 'unavailable');
  assert.equal(accessFor(false, 1), 'member');
  assert.equal(accessFor(false, 4), 'purchase');
  assert.throws(() => validId('../secret'));
});
test('YRC import keeps sentence timing; invalid uploads are rejected before file writes', async () => {
  assert.equal(yrcToLrc('[61234,800](61234,300,0)花(61534,500,0)开'), '[01:01.234]花开');
  const form = new FormData();
  form.set('audio', new Blob(['invalid']), 'secret.exe');
  await assert.rejects(receiveUpload(form), /格式/);
  form.set('audio', new Blob(['invalid']), 'song.mp3'); form.set('lyrics', new Blob(['untimed text']), 'song.lrc');
  await assert.rejects(receiveUpload(form), /时间轴/);
});
test('local server denies traversal, model folders and remote origins', async () => {
  const root = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
  for (const pathname of ['/../secret', '/%2e%2e/secret', '/games/fingertip-melody/.venv/a', '/game-api/server.js', '/games/fingertip-melody/scripts/align.py']) assert.equal(await safeStaticPath(root, pathname), null);
  assert.equal(await safeStaticPath(root, '/games/fingertip-melody/index.html'), path.join(root, 'games/fingertip-melody/index.html'));
  assert.equal(allowedOrigin('https://localhost.evil.test'), false);
  assert.equal(allowedOrigin('http://127.0.0.1:8765'), true);
});
test('legacy download API rejects cross-site requests and cannot change the shared library', async t => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/melody/download`;
  const post = headers => fetch(url, { method: 'POST', headers, body: '{}' });
  assert.equal((await post({ Origin: 'https://evil.test', 'Content-Type': 'application/json' })).status, 403);
  assert.equal((await post({ 'Content-Type': 'text/plain' })).status, 410);
  assert.equal((await post({ 'Content-Type': 'application/json' })).status, 410);
  assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({source: 'netease', id: '../foo'}) })).status, 410);
});
test('deployed API accepts the configured site and isolates uploaded catalog/media by browser cookie', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'melody-http-'));
  const owner = 'a'.repeat(64), stranger = 'b'.repeat(64);
  await writeFile(path.join(folder, 'private.mp3'), 'audio fixture');
  const songs = [{source:'netease',sourceId:'1',audio:'./media/public.mp3'}, {source:'upload',sourceId:'private',owner,title:'Private title',audio:'./media/private.mp3'}];
  const server = createServer({origins:['https://game.example'],readCatalog:async()=>songs,mediaRoot:folder});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve)); assert.equal(path.dirname(path.resolve(folder)),path.resolve(tmpdir())); await rm(folder,{recursive:true});});
  const base=`http://127.0.0.1:${server.address().port}/api/melody/`;
  const headers={Origin:'https://game.example',Cookie:`melody_device=${owner}`};
  const allowed=await fetch(base+'library',{headers});
  assert.equal(allowed.status,200); assert.equal(allowed.headers.get('access-control-allow-credentials'),'true');
  const library=(await allowed.json()).songs;
  assert.equal(library.length,2); assert.equal(library[1].owner,undefined); assert.equal(library[1].audio,'/api/melody/media/private.mp3');
  assert.equal((await fetch(base+'media/private.mp3',{headers})).status,200);
  const other={...headers,Cookie:`melody_device=${stranger}`};
  assert.equal((await (await fetch(base+'library',{headers:other})).json()).songs.length,1);
  assert.equal((await fetch(base+'media/private.mp3',{headers:other})).status,404);
  assert.equal((await fetch(base+'library',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await fetch(base+'download',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
  const fresh=await fetch(base+'health'); assert.match(fresh.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/); assert.match(fresh.headers.get('set-cookie'),/Secure/);
});

test('advanced switch is advertised only by an available worker; rejected requests never enter alignment', async t => {
  let ready = false;
  const server = createServer({ probeAdvanced: async () => ready });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api/melody/`;
  assert.deepEqual(await (await fetch(base + 'capabilities')).json(), { whisperx: false });
  const form = new FormData();
  form.set('audio', new Blob(['test']), 'song.mp3');
  form.set('lyrics', new Blob(['[00:01]花开']), 'song.lrc');
  form.set('backend', 'whisperx');
  assert.equal((await fetch(base + 'prepare', { method: 'POST', body: form })).status, 503);
  form.set('backend', 'unknown');
  assert.equal((await fetch(base + 'prepare', { method: 'POST', body: form })).status, 400);
  ready = true;
  assert.deepEqual(await (await fetch(base + 'capabilities')).json(), { whisperx: true });
});

test('QQ 音乐与视频音源解析校验拒绝非法编号与非白名单媒体地址', async t => {
  assert.equal(validQqMid('0039MnYb0qxYhV'), '0039MnYb0qxYhV');
  assert.throws(() => validQqMid('../bad'));
  const qqTrack = normalizeQqTrack({ mid: '0039MnYb0qxYhV', name: '晴天', singer: [{ name: '周杰伦' }], interval: 269, album: { mid: '000MkMni19ClKG' }, pay: { pay_play: 1 } });
  assert.equal(qqTrack.source, 'qq');
  assert.equal(qqTrack.cover, 'https://y.gtimg.cn/music/photo_new/T002R300x300M000000MkMni19ClKG.jpg');
  assert.match(safeQqMediaUrl(['https://aqqmusic.tc.qq.com/'], 'C400test.m4a?vkey=1'), /^https:\/\/aqqmusic\.tc\.qq\.com\//);
  assert.equal(safeQqMediaUrl(['https://evil.example/'], 'a.m4a'), '');

  assert.equal(validBvid('BV1d4411N7zD'), 'BV1d4411N7zD');
  assert.throws(() => validBvid('not-a-bvid'));
  assert.equal(extractBvid('https://www.bilibili.com/video/BV1d4411N7zD/?spm=1'), 'BV1d4411N7zD');
  assert.equal(parseDurationText('5:17'), 317);
  assert.equal(parseDurationText('1:02:03'), 3723);
  assert.equal(stripHtmlTags('周杰伦 - <em class="keyword">晴天</em>'), '周杰伦 - 晴天');
  assert.equal(safeBiliMediaUrl('https://xy123.bilivideo.cn/upgcxcode/a.m4s'), 'https://xy123.bilivideo.cn/upgcxcode/a.m4s');
  assert.equal(safeBiliMediaUrl('https://evil.example/a.m4s'), '');
  const picked = pickBestDashAudio([
    { codecs: 'fLaC', bandwidth: 500000 },
    { codecs: 'mp4a.40.2', bandwidth: 64000 },
    { codecs: 'mp4a.40.2', bandwidth: 132000 }
  ]);
  assert.equal(picked?.bandwidth, 132000);

  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/melody/search?source=unknown&q=test`);
  assert.equal(res.status, 400);
});

test('网易云与QQ音乐凭证提取、视频标题清洗与自动匹配歌词逻辑准确', async () => {
  assert.equal(extractNeteaseCookie(['MUSIC_U=abc123; Path=/; HttpOnly', '__csrf=xyz; Path=/']), 'MUSIC_U=abc123; __csrf=xyz');
  assert.equal(extractNeteaseCookie('MUSIC_U=token_val_123456; other=1'), 'MUSIC_U=token_val_123456; other=1');
  assert.equal(extractNeteaseCookie('a'.repeat(48)), `MUSIC_U=${'a'.repeat(48)}`);
  assert.equal(extractNeteaseCookie('other=123'), '');

  assert.equal(hash33('abc') > 0, true);
  assert.equal(qqGtk('skey123') > 0, true);
  const qqParsed = parseQqCookieInput('p_uin=o0012345678; qm_keyst=Q_H_L_testkey; foo=bar');
  assert.equal(qqParsed?.uin, '12345678');
  assert.equal(qqParsed?.key, 'Q_H_L_testkey');
  assert.equal(parseQqCookieInput('uin=12345'), null);

  assert.equal(cleanVideoSearchQuery('【4K修复】周杰伦 - 晴天MV 2160P修复版'), '周杰伦 - 晴天');
  assert.equal(cleanVideoSearchQuery('【Hi-Res无损音质】｜《晴天》- 周杰伦'), '晴天 周杰伦');

  const matched = await findMatchingLyrics(
    { title: '【4K修复】《晴天》- 周杰伦 MV', artist: '某UP主', duration: 270 },
    {
      searchNetease: async () => [
        { source: 'netease', sourceId: '100', title: '晴天', artist: '周杰伦', duration: 269, hasYrc: true }
      ],
      neteaseLyrics: async () => ({ yrc: { lyric: '[0,1000](0,500,0)故(500,500,0)事' }, lrc: { lyric: '[00:00]故事' } }),
      searchQqFn: async () => [],
      qqLyricsFn: async () => ({ lrc: '' })
    }
  );
  assert.match(matched.yrc, /\(0,500,0\)故/);
  assert.match(matched.lrc, /故事/);
});
