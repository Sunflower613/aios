import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import {
  validKugouHash,
  safeKugouMediaUrl,
  normalizeKugouCover,
  normalizeKugouTrack,
  decodeKrc,
  krcToYrcAndLrc
} from './scripts/kugou.mjs';
import {
  parseKugouCookieInput,
  signKugouWeb,
  signKugouAndroid
} from './scripts/kugou-account.mjs';

const KRC_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];

function encodeKrc(text) {
  const compressed = Buffer.from(deflateSync(Buffer.from(text, 'utf8')));
  for (let i = 0; i < compressed.length; i++) {
    compressed[i] ^= KRC_KEY[i % KRC_KEY.length];
  }
  return Buffer.concat([Buffer.from('krc1', 'ascii'), compressed]).toString('base64');
}

test('validKugouHash 规范化 32 位十六进制哈希并拒绝非法输入', () => {
  const upper = '5E7FF596F7D6021DA63AF36E91BECE4B';
  assert.equal(validKugouHash(upper), upper.toLowerCase());
  assert.equal(validKugouHash(`  ${upper}  `), upper.toLowerCase());
  assert.throws(() => validKugouHash('short'));
  assert.throws(() => validKugouHash('../secret'));
  assert.throws(() => validKugouHash('g'.repeat(32)));
});

test('safeKugouMediaUrl 与 normalizeKugouCover 严格校验域名并替换封面尺寸', () => {
  assert.equal(safeKugouMediaUrl('https://sharefs.kugou.com/a/b.mp3'), 'https://sharefs.kugou.com/a/b.mp3');
  assert.equal(safeKugouMediaUrl('http://fsandroid.kugou.com/a.mp3'), 'http://fsandroid.kugou.com/a.mp3');
  assert.equal(safeKugouMediaUrl('https://imge.kgimg.com/std.jpg'), 'https://imge.kgimg.com/std.jpg');
  assert.equal(safeKugouMediaUrl('https://evil.example/a.mp3'), '');
  assert.equal(safeKugouMediaUrl('file:///etc/passwd'), '');

  assert.equal(
    normalizeKugouCover('http://imge.kugou.com/stdmusic/{size}/20230920/test.jpg'),
    'https://imge.kugou.com/stdmusic/400/20230920/test.jpg'
  );
  assert.equal(normalizeKugouCover('http://evil.example/{size}/a.jpg'), '');
});

test('normalizeKugouTrack 兼容 complexsearch 与 mobilecdn 两种结构并清洗 HTML 标签', () => {
  const complex = normalizeKugouTrack({
    FileHash: '5E7FF596F7D6021DA63AF36E91BECE4B',
    SongName: '<em>牵丝戏</em>',
    SingerName: '银临、Aki阿杰',
    AlbumID: '568968',
    MixSongID: '123456',
    Duration: 239,
    Privilege: 8,
    PayType: 1,
    Image: 'http://imge.kugou.com/stdmusic/{size}/20221128/test.jpg'
  });
  assert.equal(complex.id, 'kugou-5e7ff596f7d6021da63af36e91bece4b');
  assert.equal(complex.source, 'kugou');
  assert.equal(complex.title, '牵丝戏');
  assert.equal(complex.albumId, '568968');
  assert.equal(complex.albumAudioId, '123456');
  assert.equal(complex.cover, 'https://imge.kugou.com/stdmusic/400/20221128/test.jpg');

  const mobile = normalizeKugouTrack({
    hash: 'B3A52A7A958BF0AED0EBFBA2E9A818B7',
    songname: '晴天 &amp; 彩虹',
    singername: '周杰伦',
    album_id: '966846',
    album_audio_id: 32100650,
    duration: 269,
    privilege: 10,
    pay_type: 3
  });
  assert.equal(mobile.sourceId, 'b3a52a7a958bf0aed0ebfba2e9a818b7');
  assert.equal(mobile.title, '晴天 & 彩虹');
  assert.equal(mobile.privilege, 10);
  assert.equal(mobile.payType, 3);
  assert.equal(mobile.albumAudioId, '32100650');
});

test('decodeKrc 与 krcToYrcAndLrc 准确解密转换原生逐字 KRC 且拒绝伪逐字均分', () => {
  const sampleKrc = [
    '[ti:测试曲]',
    '[1000,1500]<0,300,0>风<300,400,0>吹<700,800,0>过',
    '[3000,1000]<0,500,0>云<500,500,0>朵'
  ].join('\n');
  const decoded = decodeKrc(encodeKrc(sampleKrc));
  assert.match(decoded, /<0,300,0>风/);
  const { yrc, lrc } = krcToYrcAndLrc(decoded);
  assert.equal(yrc, '[1000,1500](1000,300,0)风(1300,400,0)吹(1700,800,0)过\n[3000,1000](3000,500,0)云(3500,500,0)朵');
  assert.equal(lrc, '[00:01.000]风吹过\n[00:03.000]云朵');

  // 含多汉字 token 时不伪造逐字时间轴：清空 yrc，保留 lrc
  const coarseKrc = '[1000,1200]<0,1200,0>你好世界';
  const coarse = krcToYrcAndLrc(coarseKrc);
  assert.equal(coarse.yrc, '');
  assert.equal(coarse.lrc, '[00:01.000]你好世界');

  assert.throws(() => decodeKrc(Buffer.from('bad!data').toString('base64')), /无效/);
});

test('parseKugouCookieInput 兼容 token/t 与 userid/KugooID 并校验控制字符', () => {
  const a = parseKugouCookieInput('userid=123456789; token=abcdef1234567890abcdef1234567890; dfid=xyz999');
  assert.deepEqual(a, { userid: '123456789', token: 'abcdef1234567890abcdef1234567890', dfid: 'xyz999' });

  const b = parseKugouCookieInput('KugooID=987654321; t=TokenValue1234567890');
  assert.deepEqual(b, { userid: '987654321', token: 'TokenValue1234567890', dfid: '-' });

  assert.equal(parseKugouCookieInput('userid=0; token=abcdef1234567890'), null);
  assert.equal(parseKugouCookieInput('userid=123; token=short'), null);
  assert.equal(parseKugouCookieInput('userid=123; token=bad token with space!!'), null);
  assert.equal(parseKugouCookieInput('foo=bar'), null);
});

test('signKugouWeb 与 signKugouAndroid 输出确定性 32 位小写 MD5 且与键顺序无关', () => {
  const w1 = signKugouWeb({ b: '2', a: '1' });
  const w2 = signKugouWeb({ a: '1', b: '2' });
  assert.equal(w1, w2);
  assert.match(w1, /^[a-f0-9]{32}$/);

  const a1 = signKugouAndroid({ z: '9', a: '0' });
  const a2 = signKugouAndroid({ a: '0', z: '9' });
  assert.equal(a1, a2);
  assert.match(a1, /^[a-f0-9]{32}$/);
  assert.notEqual(w1, a1);
});
