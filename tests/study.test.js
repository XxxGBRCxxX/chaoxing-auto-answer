/* 学习通学习助手 · 纯逻辑离线测试（node tests/study.test.js）
 * 只测 lib/study.js —— 不依赖 DOM / chrome / 网络。DOM 相关的 mineFromDom 用极简假元素验证。
 */
'use strict';

globalThis.window = globalThis;
require('../lib/answers.js');
require('../lib/study.js');
const S = globalThis.CXZ_STUDY;
const A = globalThis.CXZ_ANSWERS;

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; }
  else { fail++; console.log('FAIL: ' + name); }
}
function eq(got, want, name) {
  ok(got === want, name + ' → got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want));
}
function includes(hay, needle, name) {
  ok(String(hay || '').indexOf(needle) >= 0, name + ' 应包含 ' + JSON.stringify(needle));
}

const qSingle = {
  type: 'single', stem: '1+1=?', options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }, { key: 'C', text: '3' }]
};
const qMulti = {
  type: 'multiple', stem: '下列哪些是质数？',
  options: [{ key: 'A', text: '2' }, { key: 'B', text: '3' }, { key: 'C', text: '4' }]
};
const qJudge = { type: 'judge', stem: '地球是圆的', options: [{ key: 'A', text: '对' }, { key: 'B', text: '错' }] };

/* ---- keyOf ---- */
ok(S.keyOf(qSingle).length > 0, 'keyOf 非空');
eq(S.keyOf(qSingle), S.keyOf({ type: 'single', stem: '1+1=?', options: [] }), 'keyOf 只看题干');
ok(S.keyOf(qSingle) !== S.keyOf({ type: 'single', stem: '2+2=?', options: [] }), 'keyOf 区分不同题干');

/* ---- 提示词 ---- */
const sp = S.buildSolvePrompt(qSingle);
includes(sp, '1+1=?', 'buildSolvePrompt 含题干');
includes(sp, 'A. 1', 'buildSolvePrompt 含选项');
includes(sp, 'JSON', 'buildSolvePrompt 要求 JSON');
includes(sp, '解析', 'buildSolvePrompt 要求解析');
ok(sp.length < 4000, 'buildSolvePrompt 不太长');

const stp = S.buildStepsPrompt(qSingle);
includes(stp, 'JSON', 'buildStepsPrompt 要求 JSON');
includes(stp, 'steps', 'buildStepsPrompt 要 steps 数组');

const exp = S.buildExamplePrompt(qSingle, ['旧题一', '旧题二']);
includes(exp, '旧题一', 'buildExamplePrompt 带已出过题');
includes(exp, 'JSON', 'buildExamplePrompt 要求 JSON');

const cp = S.buildCheckPrompt(qSingle, 'B');
includes(cp, '1+1=?', 'buildCheckPrompt 含题干');
includes(cp, 'B', 'buildCheckPrompt 含我的答案');
ok(cp.indexOf('B') > cp.indexOf('我的答案') - 1, 'buildCheckPrompt 标出我的答案');

const np = S.buildNotePrompt(qSingle, 'B');
includes(np, 'JSON', 'buildNotePrompt 要求 JSON');
includes(np, 'topic', 'buildNotePrompt 要知识点');
includes(np, 'note', 'buildNotePrompt 要笔记');

/* ---- solveFrom ---- */
const r1 = S.solveFrom('{"answer":"B","explanation":"因为 $1+1=2$","topic":"加法"}', qSingle);
eq(r1.answerText, 'B', 'solveFrom 单选答案');
eq(r1.explanation, '因为 $1+1=2$', 'solveFrom 解析');
eq(r1.topic, '加法', 'solveFrom 知识点');
ok(r1.ans && r1.ans.keys === 'B', 'solveFrom 生成答案对象');

const r2 = S.solveFrom('```json\n{"answer":"B. 2","explanation":"选项 B 是 2"}\n```', qSingle);
eq(r2.answerText, 'B', 'solveFrom 去代码围栏 + 选项文字转字母');

const r3 = S.solveFrom('{"answer":"2"}', qSingle);
eq(r3.answerText, 'B', 'solveFrom 用选项文字定位字母');

const r4 = S.solveFrom('{"answer":"对"}', qJudge);
eq(r4.answerText, 'A', 'solveFrom 判断题「对」→ A');

const r5 = S.solveFrom('{"answer":"A,B","explanation":"2 和 3 是质数"}', qMulti);
ok(r5.ans && r5.ans.keys === 'AB', 'solveFrom 多选答案去逗号');

const r6 = S.solveFrom('完全不是 JSON 的自由回答：答案是 B', qSingle);
ok(r6 && typeof r6.answerText === 'string', 'solveFrom 非 JSON 不崩');

/* ---- stepsFrom ---- */
const s1 = S.stepsFrom('{"steps":["第一步 看题意","第二步 列方程","求解"]}');
ok(Array.isArray(s1) && s1.length === 3, 'stepsFrom JSON 数组');
eq(s1[0], '看题意', 'stepsFrom 去「第一步」前缀');
eq(s1[1], '列方程', 'stepsFrom 去「第二步」前缀');

const s2 = S.stepsFrom('1. 读题\n2. 列式\n- 求解');
ok(s2.length === 3, 'stepsFrom 纯文本分行');
eq(s2[0], '读题', 'stepsFrom 去编号');
eq(s2[2], '求解', 'stepsFrom 去短横线');

const s3 = S.stepsFrom('{"steps":"先看题干\n再列方程"}');
ok(s3.length === 2, 'stepsFrom steps 为字符串');

ok(S.stepsFrom('').length === 0, 'stepsFrom 空文本');

/* 模型把 LaTeX 的 \( \) 直接写进 JSON 字符串（非法转义）→ 仍能解出步骤，且 LaTeX 原样保留 */
const s4 = S.stepsFrom('{"steps":["第一步：\\( f(x) \\) 在 \\( x_0 \\) 可导","第二步：\\( g(x) \\) 不可导"]}');
ok(s4.length === 2, 'stepsFrom 修 LaTeX 反斜杠转义');
ok(s4[0].indexOf('\\( f(x) \\)') >= 0, 'stepsFrom 保留 LaTeX 括号');
ok(s4[0].indexOf('{') < 0 && s4[0].indexOf('steps') < 0, 'stepsFrom 不再把整段 JSON 当步骤');

/* ---- exampleFrom ---- */
const ex1 = S.exampleFrom('{"question":"2+2=?","options":["A. 3","B. 4"],"answer":"B","explanation":"等于 4"}');
includes(ex1.question, '2+2=?', 'exampleFrom 题干');
ok(Array.isArray(ex1.options) && ex1.options.length === 2, 'exampleFrom 选项');
eq(ex1.options[1].key, 'B', 'exampleFrom 选项 key');
includes(ex1.options[1].text, '4', 'exampleFrom 选项文字');
eq(ex1.answer, 'B', 'exampleFrom 答案');
includes(ex1.explanation, '等于 4', 'exampleFrom 解析');

const ex2 = S.exampleFrom('题目：3+3=?\n答案：6');
includes(ex2.question, '3+3=?', 'exampleFrom 非 JSON 兜底');

/* ---- checkFrom ---- */
eq(S.checkFrom('{"correct":true,"reason":"与正确答案一致"}').correct, true, 'checkFrom true');
eq(S.checkFrom('{"correct":false,"answer":"C","reason":"应为 3"}').correct, false, 'checkFrom false');
eq(S.checkFrom('{"correct":false,"answer":"C"}').answer, 'C', 'checkFrom 正确答案');
eq(S.checkFrom('{"verdict":"wrong","reason":"漏选"}').correct, false, 'checkFrom verdict wrong');
eq(S.checkFrom('{"verdict":"正确"}').correct, true, 'checkFrom verdict 中文');
eq(S.checkFrom('回答正确，因为等式成立').correct, true, 'checkFrom 纯文本正确');
eq(S.checkFrom('回答错误，少了一步').correct, false, 'checkFrom 纯文本错误');
eq(S.checkFrom('这道题我看不出来').correct, null, 'checkFrom 说不清回 null');

/* ---- noteFrom ---- */
const n1 = S.noteFrom('{"note":"- 记住公式 a^2+b^2=c^2","topic":"勾股定理"}');
includes(n1.note, 'a^2+b^2=c^2', 'noteFrom 笔记');
eq(n1.topic, '勾股定理', 'noteFrom 知识点');
const n2 = S.noteFrom('随便一段不是 JSON 的笔记');
ok(n2.note.length > 0, 'noteFrom 非 JSON 兜底');

/* ---- toKeys / compareWithCorrect ---- */
eq(S.toKeys(qSingle, 'B'), 'B', 'toKeys 字母');
eq(S.toKeys(qSingle, '2'), 'B', 'toKeys 选项文字');
eq(S.toKeys(qSingle, 'B. 2'), 'B', 'toKeys 字母加文字');
eq(S.toKeys(qMulti, 'A,B'), 'AB', 'toKeys 多选逗号');
eq(S.toKeys(qMulti, 'BA'), 'AB', 'toKeys 多选排序');
eq(S.toKeys(qJudge, '对'), 'A', 'toKeys 判断对');
eq(S.toKeys(qJudge, '错'), 'B', 'toKeys 判断错');

const withCorrect = (q, c) => Object.assign({}, q, { correct: c });
eq(S.compareWithCorrect(withCorrect(qSingle, 'B'), 'B'), 'right', '比较 单选 正确');
eq(S.compareWithCorrect(withCorrect(qSingle, 'B'), 'A'), 'wrong', '比较 单选 错误');
eq(S.compareWithCorrect(withCorrect(qSingle, 'B'), 'b'), 'right', '比较 忽略大小写');
eq(S.compareWithCorrect(withCorrect(qMulti, 'AB'), 'A,B'), 'right', '比较 多选 正确');
eq(S.compareWithCorrect(withCorrect(qMulti, 'AB'), 'A'), 'wrong', '比较 多选 漏选');
eq(S.compareWithCorrect(withCorrect(qJudge, '对'), '对'), 'right', '比较 判断 正确');
eq(S.compareWithCorrect(withCorrect(qJudge, '对'), 'A'), 'right', '比较 判断 字母');
eq(S.compareWithCorrect(withCorrect({ type: 'blank', options: [] }, 'hello'), ' hello '), 'right', '比较 填空 去空格');
eq(S.compareWithCorrect(withCorrect({ type: 'blank', options: [] }, 'hello world'), 'goodbye'), 'wrong', '比较 填空 不同');
ok(S.compareWithCorrect(withCorrect(qSingle, 'B'), '') === null, '没作答回 null');
ok(S.compareWithCorrect({ type: 'single', options: [] }, 'B') === null, '没正确答案回 null');

/* ---- mineOf / mineFromDom（假元素） ---- */
function fakeEl(opts) {
  const o = opts || {};
  return {
    querySelectorAll: function (sel) {
      if (/radio|checkbox/.test(sel)) return o.inputs || [];
      if (/check_answer_dx/.test(sel)) return o.picked || [];
      if (/textarea/.test(sel)) return o.fields || [];
      return [];
    }
  };
}
const pickedRadio = {
  value: 'B', closest: function () { return null; }
};
eq(S.mineFromDom(fakeEl({ inputs: [pickedRadio] }), qSingle), 'B', 'mineFromDom 选中 radio');
const ownRadio = { value: 'B', closest: function (sel) { return sel === '[data-cxz-ui]' ? {} : null; } };
eq(S.mineFromDom(fakeEl({ inputs: [ownRadio] }), qSingle), '', 'mineFromDom 跳过自己注入的 UI');
const pickedLi = { innerText: 'B. 2', closest: function () { return null; } };
eq(S.mineFromDom(fakeEl({ picked: [pickedLi] }), qSingle), 'B', 'mineFromDom 超星选中样式');
const field = { value: '我的填空', disabled: false, readOnly: false, closest: function () { return null; } };
eq(S.mineFromDom(fakeEl({ fields: [field] }), { type: 'blank', options: [] }), '我的填空', 'mineFromDom 文本框');
eq(S.mineFromDom(fakeEl({}), { type: 'blank', options: [], blanks: ['甲的答案'] }), '甲的答案', 'mineFromDom 兜底 q.blanks');
eq(S.mineOf(Object.assign({}, qSingle, { mine: 'B' }), null), 'B', 'mineOf 用 q.mine');
eq(S.mineOf(qSingle, null), '', 'mineOf 无 DOM 无 mine 回空串');

/* ---- questionBlock ---- */
const qb = S.questionBlock(Object.assign({}, qSingle, { mine: 'B' }));
includes(qb, '单选题', 'questionBlock 题型');
includes(qb, '1+1=?', 'questionBlock 题干');
includes(qb, '当前页面已作答', 'questionBlock 已作答');
includes(qb, 'A. 1', 'questionBlock 选项');

/* ---- buildExplainPrompt / explainFrom（2.1.0 自动解析） ---- */
const ep = S.buildExplainPrompt(qSingle, 'B');
includes(ep, '1+1=?', 'buildExplainPrompt 含题干');
includes(ep, '正确答案：B', 'buildExplainPrompt 含正确答案');
includes(ep, 'explanation', 'buildExplainPrompt 要 JSON');
includes(ep, 'topic', 'buildExplainPrompt 要 topic');
ok(S.buildExplainPrompt(qMulti, '').indexOf('正确答案：') < 0, 'buildExplainPrompt 空答案不输出答案行');
const exE1 = S.explainFrom('{"explanation":"因为 1+1=2，所以选 B。","topic":"加法"}');
eq(exE1.explanation, '因为 1+1=2，所以选 B。', 'explainFrom explanation');
eq(exE1.topic, '加法', 'explainFrom topic');
const exE2 = S.explainFrom('```json\n{"analysis":"用公式 $x^2$ 计算","knowledge":"代数"}\n```');
eq(exE2.explanation, '用公式 $x^2$ 计算', 'explainFrom analysis 别名');
eq(exE2.topic, '代数', 'explainFrom knowledge 别名');
const exE3 = S.explainFrom('直接一段解析，不是 JSON');
eq(exE3.explanation, '直接一段解析，不是 JSON', 'explainFrom 纯文本兜底');
const exE4 = S.explainFrom('{"reason":"不应被当成解析"}');
eq(exE4.explanation, '不应被当成解析', 'explainFrom 无 explanation 时回落到 reason');
ok(S.explainFrom('').explanation === '' && S.explainFrom('').topic === '', 'explainFrom 空串');

console.log('study.test.js: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
