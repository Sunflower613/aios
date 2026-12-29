import test from 'node:test';
import assert from 'node:assert/strict';
import {
  editableLyrics,
  reconcileLyrics,
  replaceLyricLine,
  fillWithinLines,
  previousLineEnd,
  upcomingLane,
  noteLaneColor,
  rewindTargetTime,
  releaseWordEnd,
  buildSavedChart,
  restoreEditorFromChart
} from './chart-editor.mjs';
test('loads timed Japanese and Chinese lyrics into editable lines', () => {
  assert.equal(editableLyrics('[0,1000](0,500,0)きみ(500,500,0)好'), 'きみ好');
  assert.equal(editableLyrics('[00:01]你好\n[00:02]世界'), '你好\n世界');
});
test('editing retains only matching prefix and updates line ownership', () => {
  const words = [{char:'你',line:0,start:1,end:2},{char:'好',line:0,start:2,end:3},{char:'呀',line:0,start:3,end:4}];
  const result = reconcileLyrics('你\n好啊', words);
  assert.equal(result.words.length,2);
  assert.equal(result.words[1].line,1);
  assert.equal(result.words[1].start,2);
  assert.equal(result.tokens[2].char,'啊');
});

test('replacing one sentence clears only that sentence and retains later timings', () => {
  const lines = [{text:'你好'},{text:'世界'},{text:'再见'}];
  const tokens = [...'你好世界再见'].map((char,i)=>({char,line:Math.floor(i/2)}));
  const words = tokens.map((token,i)=>({...token,start:i+1,end:i+1.5,lane:i%4}));
  const result = replaceLyricLine(lines,tokens,words,1,'星空啊');
  assert.equal(result.tokens.length,7);
  assert.deepEqual(result.words.slice(2,5),[null,null,null]);
  assert.deepEqual(result.words.slice(5),words.slice(4));
  assert.deepEqual(result.words.slice(0,2),words.slice(0,2));
});

test('automatic fill extends within sentence only and rewind uses prior sentence end', () => {
  const words=[{line:0,start:1,end:1.2},{line:0,start:2,end:2.5},{line:1,start:5,end:5.2}];
  const filled=fillWithinLines(words);
  assert.equal(filled[0].end,2);
  assert.equal(filled[1].end,2.5);
  assert.equal(previousLineEnd(words,1),2.5);
  assert.equal(previousLineEnd(words,0),0);
  assert.equal(words[0].end,1.2);
});
test('singer prefixes are excluded from editable lyric text', () => {
  assert.equal(editableLyrics('男：凉凉月色\n女：化作春泥\n【芳】阳光微凉\n【红】琴弦微凉\n【合】堕入尘网'), '凉凉月色\n化作春泥\n阳光微凉\n琴弦微凉\n堕入尘网');
});

test('制谱音符轨道与配色固定映射不随 DOM 顺序变化', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(upcomingLane), [0, 1, 2, 3, 2, 1, 0]);
  assert.deepEqual([0, 1, 2, 3, 4, -1].map(noteLaneColor), [0, 1, 2, 3, 0, 3]);
});

test('撤销定位优先回到相邻已录字附近而非直接退回上一句结尾', () => {
  const words = [
    { line: 0, start: 1.0, end: 1.5 },
    { line: 1, start: 4.0, end: 4.5 },
    { line: 1, start: 5.2, end: 5.6 },
    null
  ];
  assert.ok(Math.abs(rewindTargetTime(words, 3, 1) - 4.85) < 1e-6);
  assert.ok(Math.abs(rewindTargetTime(words, 2, 1) - 4.7) < 1e-6);
  assert.ok(Math.abs(rewindTargetTime([words[0], null], 1, 1) - 0.65) < 1e-6);
});

test('松手收音时长在音频时长未就绪或临近后字时不产生 NaN 或越界', () => {
  const words = [
    { line: 0, start: 2.0, end: 2.15 },
    { line: 0, start: 2.5, end: 2.8 }
  ];
  assert.equal(releaseWordEnd(words, 0, 3.0, 10, true), 2.5);
  assert.equal(releaseWordEnd(words, 0, 2.3, 10, false), 2.3);
  const endWithNaN = releaseWordEnd([{ line: 0, start: 1.0, end: 1.15 }], 0, 1.4, Number.NaN, false);
  assert.equal(Number.isFinite(endWithNaN), true);
  assert.ok(endWithNaN > 1.0);
});

test('支持制谱到一半保存半成品谱面并保留未录歌词与断点续录位置', () => {
  const lines = [{ text: '你好', playable: true }, { text: '世界', playable: true }];
  const tokens = [
    { char: '你', line: 0 },
    { char: '好', line: 0 },
    { char: '世', line: 1 },
    { char: '界', line: 1 }
  ];
  const words = [
    { char: '你', line: 0, start: 1.0, end: 1.2, lane: 0 },
    { char: '好', line: 0, start: 1.8, end: 2.1, lane: 1 },
    null,
    null
  ];
  assert.throws(() => buildSavedChart({ lines, tokens, words: [null, null, null, null], hash: 'abc', duration: 10, autoFill: true }), /至少录制一个字/);

  const saved = buildSavedChart({ lines, tokens, words, hash: 'abc', duration: 10, autoFill: true });
  assert.equal(saved.partial, true);
  assert.equal(saved.recordedCount, 2);
  assert.equal(saved.chart.words.length, 2);
  assert.equal(saved.chart.words[0].end, 1.8);
  assert.equal(saved.chart.totalChars, 4);
  assert.equal(saved.chart.lines.length, 2);

  const restored = restoreEditorFromChart(saved.chart, '你好\n世界');
  assert.equal(restored.lines.length, 2);
  assert.equal(restored.tokens.length, 4);
  assert.equal(restored.cursor, 2);
  assert.equal(restored.selectedLine, 1);
  assert.equal(restored.words[0]?.char, '你');
  assert.equal(restored.words[1]?.char, '好');
  assert.equal(restored.words[2], null);
  assert.equal(restored.words[3], null);
});
