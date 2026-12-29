import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256FallbackHex, sha256Hex, randomId } from './crypto-utils.mjs';

test('纯 JS SHA-256 回退实现与 Node 原生 SHA-256 在各类边界输入下完全一致', async () => {
  const samples = [
    new Uint8Array(0),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('指尖旋律 · 封面与谱面哈希校验'),
    new Uint8Array(55).fill(0x61),
    new Uint8Array(56).fill(0x62),
    new Uint8Array(64).fill(0x63),
    new Uint8Array(128).map((_, i) => i & 0xff),
    new Uint8Array(65537).map((_, i) => (i * 31 + 7) & 0xff)
  ];
  for (const sample of samples) {
    const expected = createHash('sha256').update(sample).digest('hex');
    assert.equal(sha256FallbackHex(sample), expected);
    assert.equal(await sha256Hex(sample.buffer), expected);
  }
});

test('randomId 总是生成合法的 UUID v4 字符串', () => {
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    const id = randomId();
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    seen.add(id);
  }
  assert.equal(seen.size, 20);
});
