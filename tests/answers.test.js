/* 超星自动答题 · 纯逻辑离线测试（node tests/answers.test.js）
 * 只测 lib/answers.js —— 不依赖 DOM / chrome / 网络。
 */
'use strict';

require('../lib/answers.js');
const A = globalThis.CXZ_ANSWERS;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; }
  else { fail++; console.log('FAIL: ' + name); }
}
function eq(got, want, name) {
  ok(got === want, name + ' → got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));
}

/* ---- 题型归一 ---- */
eq(A.typeOf({ type: '单选题' }), 'single', 'typeOf 单选题');
eq(A.typeOf({ type: '多选题' }), 'multiple', 'typeOf 多选题');
eq(A.typeOf({ type: '判断题' }), 'judge', 'typeOf 判断题');
eq(A.typeOf({ type: '填空题' }), 'blank', 'typeOf 填空题');
eq(A.typeOf({ type: '简答题' }), 'short', 'typeOf 简答题');
ok(A.typeOf({ type: '' }) === '' || A.typeOf({ type: '' }) === 'single', 'typeOf 空串不崩');

/* ---- 题干归一 ---- */
eq(A.normStem('1. 下列说法正确的是（ ）'), A.normStem('下列说法正确的是'), 'normStem 去题号');
eq(A.normStem('（2）下列说法正确的是'), A.normStem('下列说法正确的是'), 'normStem 去（2）');

/* ---- 题库解析 ---- */
{
  const r = A.parseBank(JSON.stringify({
    name: '高数题库', subject: '高数',
    questions: [
      { type: 'single', stem: '1. 极限 lim x→0 sin x / x 等于', options: [{ key: 'A', text: '0' }, { key: 'B', text: '1' }], answer: 'B' },
      { type: 'judge', stem: '函数可导必连续', answer: '对' },
      { type: 'blank', stem: '1+1=___', answer: '2' }
    ]
  }));
  ok(r.ok, 'parseBank ok');
  eq(r.items.length, 3, 'parseBank items');
  eq(r.name, '高数题库', 'parseBank name');
}
ok(!A.parseBank('not json').ok, 'parseBank 非 JSON');
ok(!A.parseBank('{"questions":[]}').ok, 'parseBank 空题目');

/* ---- 题库匹配 + 取答案 ---- */
{
  const banks = [{
    name: '题库A',
    items: [{
      type: 'single', stem: '极限 lim x→0 sin x / x 等于',
      options: [{ key: 'A', text: '0' }, { key: 'B', text: '1' }], answer: 'B'
    }]
  }];
  const q = { type: 'single', stem: '1、极限 lim x→0 sin x / x 等于', options: [{ key: 'A', text: '0' }, { key: 'B', text: '1' }] };
  const hit = A.matchBank(q, banks);
  ok(!!hit, 'matchBank 命中');
  eq(hit && hit.bankName, '题库A', 'matchBank 题库名');
  const ans = A.bankAnswer(hit.item, q);
  eq(ans.keys, 'B', 'bankAnswer 选项字母');
  ok(A.hasAnswer(ans), 'hasAnswer');
  eq(A.displayOf(ans), 'B', 'displayOf');
  eq(A.answerTextOf(ans), 'B', 'answerTextOf');
  const none = A.matchBank({ type: 'single', stem: '完全不相干的一道题', options: [] }, banks);
  eq(none, null, 'matchBank 不命中');
}

/* ---- 题库答案 → 判断/填空/简答 ---- */
{
  const qj = { type: 'judge', stem: '函数可导必连续', options: [{ key: 'A', text: '对' }, { key: 'B', text: '错' }] };
  const aj = A.bankAnswer({ type: 'judge', answer: '对' }, qj);
  eq(aj.keys, 'A', '判断题 对 → A');
  const qb = { type: 'blank', stem: '1+1=___' };
  const ab = A.bankAnswer({ type: 'blank', answer: '2' }, qb);
  eq(ab.texts[0], '2', '填空题文本');
  const qs = { type: 'short', stem: '简述极限定义' };
  const as = A.bankAnswer({ type: 'short', answer: '略' }, qs);
  eq(as.texts[0], '略', '简答题文本');
}

/* ---- AI 提示词 + 回包解析 ---- */
{
  const q = {
    type: 'single', stem: '如图，阴影部分的面积是多少？',
    options: [{ key: 'A', text: 'π/5 [图1]' }, { key: 'B', text: 'π/3' }]
  };
  const p = A.buildAnswerPrompt(q);
  ok(p.indexOf('如图，阴影部分的面积是多少') >= 0, 'buildAnswerPrompt 含题干');
  ok(p.indexOf('A. π/5 [图1]') >= 0, 'buildAnswerPrompt 含图标记选项');
  ok(p.indexOf('JSON') >= 0, 'buildAnswerPrompt 要求 JSON');

  const a1 = A.aiAnswerFrom('{"answer":"A","confidence":0.9,"reason":"看图"}', q);
  ok(a1 && a1.keys === 'A', 'aiAnswerFrom 解析 A');
  const a2 = A.aiAnswerFrom('```json\n{"answer":"AB","confidence":0.8,"reason":"多选"}\n```', { type: 'multiple', stem: 'x', options: [{ key: 'A', text: 'a' }, { key: 'B', text: 'b' }] });
  ok(a2 && a2.keys === 'AB', 'aiAnswerFrom 解析多选 + 代码块');

  const rp = A.buildReviewPrompt(q, 'A');
  ok(rp.indexOf('待复核的作答：A') >= 0, 'buildReviewPrompt 含待复核作答');
  const r1 = A.reviewFrom('{"verdict":"fix","answer":"B","reason":"错"}', q);
  eq(r1.verdict, 'fix', 'reviewFrom verdict fix');
  ok(r1.answer && r1.answer.keys === 'B', 'reviewFrom 改正答案 B');
  const r2 = A.reviewFrom('{"verdict":"ok","answer":"A","reason":"对"}', q);
  eq(r2.verdict, 'ok', 'reviewFrom verdict ok');
  ok(A.sameAnswer(r2.answer, a1), 'sameAnswer A == A');
  ok(!A.sameAnswer(r1.answer, a1), 'sameAnswer B != A');
}

console.log('answers.test.js: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
