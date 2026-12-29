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

/* ---- 答案形态工具（未配题库后只保留通用函数） ---- */
{
  const a1 = { keys: 'B', texts: [], kind: 'choice' };
  ok(A.hasAnswer(a1), 'hasAnswer 选项');
  eq(A.displayOf(a1), 'B', 'displayOf');
  eq(A.answerTextOf(a1), 'B', 'answerTextOf');
  const qj = { type: 'judge', stem: '函数可导必连续', options: [{ key: 'A', text: '对' }, { key: 'B', text: '错' }] };
  eq(A.judgeKeys('对', qj).keys, 'A', '判断题 对 → A');
  ok(!A.hasAnswer({ keys: '', texts: [] }), 'hasAnswer 空答案');
  const tb = A.toAnswer('2', { type: 'blank', stem: '1+1=___' });
  eq(tb.texts[0], '2', 'toAnswer 填空题文本');
  const ts = A.toAnswer('略', { type: 'short', stem: '简述极限定义' });
  eq(ts.texts[0], '略', 'toAnswer 简答题文本');
}

/* ---- JSON 回包宽松解析（LaTeX 反斜杠未按 JSON 转义 / 尾逗号 / 中文引号） ---- */
{
  const raw = '{"steps":["第一步：\\( f(x) \\) 可导","第二步：\\( g(x) \\) 不可导"]}';
  const j = A.extractJson(raw);
  ok(!!j && Array.isArray(j.steps) && j.steps.length === 2, 'extractJson 修非法反斜杠转义');
  ok(j && j.steps[0].indexOf('\\( f(x) \\)') >= 0, 'extractJson 保留 LaTeX \\( \\)');
  const j2 = A.extractJson('```json\n{"answer":"A","reason":"因为 \\\\frac{1}{2}",}\n```');
  ok(j2 && j2.answer === 'A', 'extractJson 去代码块 + 尾逗号');
  const j3 = A.extractJson('{"answer":"B","reason":"x\\ny"}');
  ok(j3 && j3.reason === 'x\ny', 'extractJson 正常 \\n 不变');
  ok(A.extractJson('不是 JSON') === null, 'extractJson 无对象返回 null');
  const j4 = A.extractJson('{"steps":["a","b"]}\n{"steps":["c","d"]}');
  ok(!!j4 && j4.steps.length === 2 && j4.steps[0] === 'a', 'extractJson 多个对象取第一个');
  const j5 = A.extractJson('好的：\n{"answer":"C","reason":"含 { 字符 } 的原因"} 以上');
  ok(j5 && j5.answer === 'C', 'extractJson 跳过花括号前的说明文字');
  const S = globalThis.CXZ_STUDY;
  if (S && S.stepsFrom) {
    const st = S.stepsFrom('{"steps":["第一步：\\( x \\) 可导","第二步：再看 \\[ y \\]"]}');
    ok(st.length === 2 && st[0] === '\\( x \\) 可导' || (st.length === 2 && st[0].indexOf('可导') >= 0), 'stepsFrom 解析带 LaTeX 的思路 JSON');
  }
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
