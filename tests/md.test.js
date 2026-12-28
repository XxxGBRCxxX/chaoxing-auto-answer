/* 学习通学习助手 · Markdown / TeX 渲染离线测试（node tests/md.test.js）
 * 只测 lib/md.js —— 不依赖 DOM / chrome / 网络。
 */
'use strict';

globalThis.window = globalThis;
require('../lib/md.js');
const MD = globalThis.CXZ_MD;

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

/* ---- esc ---- */
eq(MD.esc('<b>&"\'</b>'), '&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;', 'esc 转义特殊字符');

/* ---- texToMathML ---- */
const m1 = MD.texToMathML('x^2', false);
includes(m1, '<math', 'tex 上标 math');
includes(m1, '<msup>', 'tex 上标 msup');
includes(m1, '<mn>2</mn>', 'tex 上标数字');

const m2 = MD.texToMathML('\\frac{1}{2}', false);
includes(m2, '<mfrac>', 'tex 分数 mfrac');
includes(m2, '<mn>1</mn>', 'tex 分子');

const m3 = MD.texToMathML('\\sqrt{9}+\\sqrt[3]{8}', false);
includes(m3, '<msqrt>', 'tex 平方根');
includes(m3, '<mroot>', 'tex n 次根');

const m4 = MD.texToMathML('a_1 \\le b_2', false);
includes(m4, '<msub>', 'tex 下标 msub');
includes(m4, '≤', 'tex 小于等于');

const m5 = MD.texToMathML('\\text{当 } x > 0', false);
includes(m5, '<mtext>', 'tex 文本');
includes(m5, '&gt;', 'tex 大于号转义');

const m6 = MD.texToMathML('\\left( \\frac{a}{b} \\right)', false);
includes(m6, '<mo>(</mo>', 'tex left 括号');

const m7 = MD.texToMathML('\\alpha + \\beta + \\pi', false);
includes(m7, 'α', 'tex 希腊字母 alpha');
includes(m7, 'β', 'tex 希腊字母 beta');
includes(m7, 'π', 'tex 希腊字母 pi');

const m8 = MD.texToMathML('a^2+b^2=c^2', true);
includes(m8, 'display="block"', 'tex block 显示');
includes(m8, '<mo>=</mo>', 'tex 等号');

const m9 = MD.texToMathML('x^{', false);
ok(typeof m9 === 'string', 'tex 不完整输入不崩');

/* ---- inlineMd ---- */
const i1 = MD.inlineMd('**粗体** 和 *斜体* 和 `code`');
includes(i1, '<strong>粗体</strong>', 'inlineMd 粗体');
includes(i1, '<em>斜体</em>', 'inlineMd 斜体');
includes(i1, '<code>code</code>', 'inlineMd 行内代码');
ok(i1.indexOf('**') < 0, 'inlineMd 不再留星号');

const i2 = MD.inlineMd('结果 $x^2$ 完');
includes(i2, '<math', 'inlineMd 行内公式');
includes(i2, '<msup>', 'inlineMd 行内公式上标');

const i3 = MD.inlineMd('价格 $5 和 $6');
ok(i3.indexOf('<math') < 0, 'inlineMd 未闭合 $ 不当作公式');

const i4 = MD.inlineMd('看 [链接](https://example.com/a) 吧');
includes(i4, '<a ', 'inlineMd 链接');
includes(i4, 'https://example.com/a', 'inlineMd 链接地址');
includes(i4, 'target="_blank"', 'inlineMd 链接新窗口');

const i5 = MD.inlineMd('<script>alert(1)</script>');
ok(i5.indexOf('<script') < 0, 'inlineMd 转义 HTML');

const i6 = MD.inlineMd('$$a+b$$');
includes(i6, '<math', 'inlineMd $$…$$ 成公式');

/* ---- render ---- */
const r1 = MD.render('# 标题一\n## 标题二');
includes(r1, 'cxz-h1', 'render h1');
includes(r1, 'cxz-h2', 'render h2');
includes(r1, '标题二', 'render 标题文字');

const r2 = MD.render('- 甲\n- 乙\n\n1. 一\n2. 二');
includes(r2, '<ul class="cxz-ul">', 'render 无序列表');
includes(r2, '<ol class="cxz-ol">', 'render 有序列表');
includes(r2, '<li>甲</li>', 'render 列表项');

const r3 = MD.render('第一段\n\n第二段');
includes(r3, '<p class="cxz-p">第一段</p>', 'render 段落 1');
includes(r3, '<p class="cxz-p">第二段</p>', 'render 段落 2');

const r4 = MD.render('```py\nx = 1\nprint(x)\n```');
includes(r4, '<pre class="cxz-pre">', 'render 代码块');
includes(r4, 'x = 1', 'render 代码块内容');
ok(r4.indexOf('<script') < 0, 'render 代码块不执行');

const r5 = MD.render('$$\\frac{a}{b}$$');
includes(r5, 'cxz-mathblock', 'render 块公式容器');
includes(r5, '<mfrac>', 'render 块公式 mfrac');

const r6 = MD.render('> 引用一句');
includes(r6, 'cxz-quote', 'render 引用');

const r7 = MD.render('---');
includes(r7, 'cxz-hr', 'render 分隔线');

const r8 = MD.render('');
eq(r8, '', 'render 空串回空');

const r9 = MD.render('普通文字 <img src=x onerror=alert(1)>');
ok(r9.indexOf('<img') < 0, 'render 转义 HTML 标签');
includes(r9, '&lt;img', 'render 显示原 HTML 标签文本');

const r10 = MD.render('- 第一行 **粗** 和 $a+b$\n  - 子项缩进');
includes(r10, '<strong>粗</strong>', 'render 列表里的粗体');
includes(r10, '<math', 'render 列表里的公式');

const r11 = MD.render('行内 $\\frac{1}{2}$ 后换行\n\n$$\\sqrt{2}$$');
includes(r11, '<mfrac>', 'render 行内分式');
includes(r11, '<msqrt>', 'render 块根式');

const r12 = MD.render('```\n代码\n```');
includes(r12, '<code>代码</code>', 'render 无语言代码块');

const r13 = MD.render('#### 四级');
includes(r13, 'cxz-h4', 'render h4');

console.log('md.test.js: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
