/* 自动答题的纯逻辑 —— 不碰 DOM、不碰 chrome.*（content/solver.js 与 node 单测共用）
 *
 * 题库匹配：题干去标点去空白后比对（先全等，再二元组 Dice ≥ 0.88）
 * 答案形态：{ keys: 'AC', texts: [], kind: 'choice'|'judge'|'blank'|'short' }
 * AI 协议：模型只许回一行 JSON
 *   作答  {"answer":"C","confidence":0.9,"reason":"..."}
 *   复核  {"verdict":"ok|fix","answer":"...","reason":"..."}
 */
(function (g) {
  'use strict';

  const TYPE_ALIAS = {
    single: 'single', '单选': 'single', '单选题': 'single', '单项选择': 'single', '单项选择 ': 'single',
    multiple: 'multiple', '多选': 'multiple', '多选题': 'multiple', '多项选择': 'multiple',
    '不定项': 'multiple', '不定项选择': 'multiple', '不定项选择题': 'multiple',
    judge: 'judge', '判断': 'judge', '判断题': 'judge', '是非': 'judge', '是非题': 'judge',
    blank: 'blank', '填空': 'blank', '填空题': 'blank',
    short: 'short', '简答': 'short', '简答题': 'short', '问答': 'short', '问答题': 'short',
    '名词解释': 'short', '论述': 'short', '论述题': 'short', '计算': 'short', '计算题': 'short',
    '分析': 'short', '分析题': 'short', '材料分析': 'short', '材料分析题': 'short'
  };

  function norm(s) {
    return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* 只留文字与数字（中文保留），去标点与空白 —— 比对用 */
  function squeeze(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[.,;:!?，。；：！？、'‘’“”"'()（）\[\]【】{}<>《》\-_—–·`~@#$%^&*+=|\\/]/g, '');
  }

  function normStem(s) {
    let t = norm(s);
    t = t.replace(/^\s*(第\s*\d+\s*题[.、．:：]?|[（(]\s*\d+\s*[)）]|\d+\s*[.、．:：)）])\s*/, '');
    return squeeze(t);
  }

  /* 超星题型串 → single/multiple/judge/blank/short；认不出回 '' */
  function typeOf(q) {
    const raw = norm(q && q.type).replace(/[,，].*$/, '').replace(/[（(].*$/, '').trim();
    if (TYPE_ALIAS[raw]) return TYPE_ALIAS[raw];
    if (/多选|多项|不定项/.test(raw)) return 'multiple';
    if (/判断|是非/.test(raw)) return 'judge';
    if (/填空/.test(raw)) return 'blank';
    if (/简答|问答|论述|名词|计算|分析|材料/.test(raw)) return 'short';
    if (/单选|单项/.test(raw)) return 'single';
    return '';
  }

  function typeName(q) {
    const t = typeOf(q);
    const map = { single: '单选题', multiple: '多选题', judge: '判断题', blank: '填空题', short: '简答题' };
    if (map[t]) return map[t];
    if (q && q.options && q.options.length) return '选择题（单选或多选）';
    return '简答题';
  }

  /* ---------------- 题库 ---------------- */

  function parseBank(raw) {
    let j = raw;
    if (typeof raw === 'string') {
      try { j = JSON.parse(raw); } catch (e) { return { ok: false, error: '不是合法的 JSON' }; }
    }
    if (!j || typeof j !== 'object' || Array.isArray(j)) return { ok: false, error: '题库得是一个 JSON 对象' };
    const list = Array.isArray(j.questions) ? j.questions : (Array.isArray(j.items) ? j.items : null);
    if (!list) return { ok: false, error: '题库里没有 questions 数组' };
    const items = [];
    list.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      const stem = norm(it.stem || it.title || it.question || '');
      if (!stem) return;
      items.push({
        type: typeOf(it),
        stem: stem,
        options: Array.isArray(it.options) ? it.options : [],
        answer: it.answer,
        blanks: it.blanks,
        analysis: it.analysis || ''
      });
    });
    if (!items.length) return { ok: false, error: '题库里没有可用的题目（缺 stem）' };
    return { ok: true, name: norm(j.name) || '未命名题库', subject: norm(j.subject) || '', items: items };
  }

  function grams(s) {
    const out = [];
    for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }

  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const ga = grams(a), gb = grams(b);
    const m = new Map();
    ga.forEach(function (x) { m.set(x, (m.get(x) || 0) + 1); });
    let hit = 0;
    gb.forEach(function (x) {
      const c = m.get(x) || 0;
      if (c > 0) { hit++; m.set(x, c - 1); }
    });
    return (2 * hit) / (ga.length + gb.length);
  }

  /* 在题库里找最像的一道；返回 { item, score, bankName, exact } 或 null */
  function matchBank(q, banks, threshold) {
    const key = normStem(q && q.stem);
    if (!key) return null;
    const th = typeof threshold === 'number' ? threshold : 0.88;
    const qt = typeOf(q);
    let best = null;
    (banks || []).forEach(function (b) {
      (b.items || []).forEach(function (it) {
        const k = normStem(it.stem);
        if (!k) return;
        let sc = 0, exact = false;
        if (k === key) { sc = 1; exact = true; }
        else {
          sc = dice(key, k);
          if (key.length > 12 && k.length > 12 && (key.indexOf(k) >= 0 || k.indexOf(key) >= 0)) sc = Math.max(sc, 0.93);
        }
        if (!exact && sc < th) return;
        let adj = sc;
        if (it.type && qt && it.type !== qt) adj -= 0.05;
        if (!best || adj > best.score) best = { item: it, score: adj, raw: sc, bankName: b.name || '', exact: exact };
      });
    });
    return best;
  }

  /* ---------------- 题库答案 → 选项字母 / 文本 ---------------- */

  function keysFromText(text) {
    const m = String(text == null ? '' : text).toUpperCase().match(/[A-H]/g);
    if (!m) return '';
    return Array.from(new Set(m)).sort().join('');
  }

  function judgeBool(ans) {
    const s = squeeze(Array.isArray(ans) ? ans[0] : ans);
    if (['对', '正确', '是', '真', 't', 'true', 'y', 'yes', '√', '✓', '1'].indexOf(s) >= 0) return true;
    if (['错', '错误', '否', '假', 'f', 'false', 'n', 'no', '×', '✗', 'x', '0'].indexOf(s) >= 0) return false;
    return null;
  }

  /* 判断题：把 对/错 落到页面选项字母上（选项顺序可能不是「对」在前） */
  function judgeKeys(ans, q) {
    const opts = (q && q.options) || [];
    const raw = Array.isArray(ans) ? ans[0] : ans;
    const letters = keysFromText(raw);
    if (opts.length && letters && /^[A-H]$/.test(letters)) {
      const hit = opts.find(function (o) { return String(o.key).toUpperCase() === letters; });
      if (hit) return { keys: letters, texts: [], kind: 'judge' };
    }
    const truth = judgeBool(raw);
    if (truth === null) return { keys: '', texts: [], kind: 'judge' };
    let key = '';
    for (const o of opts) {
      const t = squeeze(o.text);
      if (!t) continue;
      const isT = ['对', '正确', '√', 't', 'true', '是', '正确的'].indexOf(t) >= 0;
      const isF = ['错', '错误', '×', 'f', 'false', '否', '不正确的'].indexOf(t) >= 0;
      if (truth && isT) { key = o.key; break; }
      if (!truth && isF) { key = o.key; break; }
    }
    if (!key) key = truth ? 'A' : 'B';
    return { keys: String(key).toUpperCase(), texts: [truth ? '对' : '错'], kind: 'judge' };
  }

  function bankAnswer(item, q) {
    const t = (item && item.type) || typeOf(q) || '';
    const opts = (q && q.options) || [];
    if (t === 'judge') return judgeKeys(item.answer, q);
    if (t === 'blank') {
      let texts = [];
      if (Array.isArray(item.blanks) && item.blanks.length) {
        texts = item.blanks.map(function (b) { return Array.isArray(b) ? String(b[0] == null ? '' : b[0]) : String(b == null ? '' : b); });
      } else if (Array.isArray(item.answer)) {
        texts = item.answer.map(String);
      } else if (item.answer != null) {
        texts = [String(item.answer)];
      }
      return { keys: '', texts: texts, kind: 'blank' };
    }
    if (t === 'short') {
      const a = item.answer;
      const text = Array.isArray(a) ? a.join('\n') : String(a == null ? '' : a);
      return { keys: '', texts: text ? [text] : [], kind: 'short' };
    }
    /* 选择：single / multiple / 题型未知但有选项 */
    if (opts.length) {
      let keys = '';
      const a = item.answer;
      if (Array.isArray(a)) {
        keys = a.map(function (x) { return String(x).trim().toUpperCase(); })
          .filter(function (x) { return /^[A-H]$/.test(x); }).join('');
      }
      if (!keys) {
        const raw = String(a == null ? '' : a).trim();
        if (/^[A-Ha-h][A-Ha-h\s,，、]*$/.test(raw)) keys = raw.toUpperCase().replace(/[^A-H]/g, '');
        else {
          const target = squeeze(raw);
          const hit = opts.find(function (o) { return squeeze(o.text) === target; });
          if (hit) keys = String(hit.key).toUpperCase();
        }
      }
      keys = Array.from(new Set(keys.split(''))).sort().join('');
      return { keys: keys, texts: [], kind: 'choice' };
    }
    const a2 = item.answer;
    const txt = Array.isArray(a2) ? a2.join('\n') : String(a2 == null ? '' : a2);
    return { keys: '', texts: txt ? [txt] : [], kind: 'short' };
  }

  function hasAnswer(ans) {
    return !!(ans && (ans.keys || (ans.texts && ans.texts.some(function (t) { return norm(t); }))));
  }

  function displayOf(ans) {
    if (!ans) return '';
    if (ans.keys) return String(ans.keys).split('').join('、');
    return (ans.texts || []).filter(Boolean).join(' / ');
  }

  /* 复核提示里要带的「待复核作答」 */
  function answerTextOf(ans) {
    if (!ans) return '';
    if (ans.keys) return ans.keys;
    return (ans.texts || []).filter(Boolean).join('\n');
  }

  /* ---------------- AI 提示词 ---------------- */

  function questionText(q) {
    const lines = [];
    lines.push('题型：' + typeName(q));
    lines.push('题干：' + norm(q.stem));
    const opts = q.options || [];
    if (opts.length) {
      lines.push('选项：');
      opts.forEach(function (o) { lines.push(String(o.key) + '. ' + norm(o.text)); });
    }
    return lines.join('\n');
  }

  function buildAnswerPrompt(q) {
    return '请作答下面这道题。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象，不要解释、不要代码块。\n' +
      '2. 选择题：answer 填选项字母，如 "C"（多选填 "ACD"，按字母升序）；判断题：填 "对" 或 "错"；填空/简答：直接把答案文本写进 answer 字符串（多空用换行分隔）。\n' +
      '3. confidence 是 0~1 的小数，reason 不超过 30 个字。\n' +
      '示例：{"answer":"C","confidence":0.9,"reason":"依据题干条件推出"}\n\n' +
      questionText(q);
  }

  function buildReviewPrompt(q, candidate) {
    return '你是复核员。下面这道题已有另一份作答，请独立核对（不要盲从，也不要为了不同而不同）。\n' +
      '若答案正确或可接受：{"verdict":"ok","answer":"原答案","reason":"不超过30字"}\n' +
      '若答案错误或不全：{"verdict":"fix","answer":"改正后的答案","reason":"不超过30字"}\n' +
      '只输出一个 JSON 对象，不要解释、不要代码块。选择题 answer 写选项字母（多选 "ACD"），判断题写 "对"/"错"，填空/简答写文本。\n\n' +
      questionText(q) + '\n\n待复核的作答：' + (candidate || '');
  }

  /* ---------------- AI 返回解析 ---------------- */

  function extractJson(text) {
    const s = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const i = s.indexOf('{');
    const j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return null;
    const cand = s.slice(i, j + 1);
    try { return JSON.parse(cand); } catch (e) { /* 宽松 */ }
    try {
      const relaxed = cand.replace(/,\s*([}\]])/g, '$1').replace(/[\u201c\u201d]/g, '"');
      return JSON.parse(relaxed);
    } catch (e) { return null; }
  }

  function toAnswer(raw, q) {
    const opts = (q && q.options) || [];
    const t = typeOf(q);
    const hasOpts = opts.length > 0;
    if (t === 'judge') {
      if (Array.isArray(raw)) raw = raw[0];
      return judgeKeys(raw, q);
    }
    if (t === 'single' || t === 'multiple' || (!t && hasOpts && !/简答|填空/.test(q.type || ''))) {
      const text = Array.isArray(raw) ? raw.map(String).join('') : String(raw == null ? '' : raw);
      let keys = keysFromText(text);
      if (!keys) {
        const target = squeeze(text);
        const hits = opts.filter(function (o) {
          const s = squeeze(o.text);
          return s && (s === target || (target.length >= 4 && (s.indexOf(target) >= 0 || target.indexOf(s) >= 0)));
        });
        if (hits.length) keys = hits.map(function (o) { return String(o.key).toUpperCase(); }).join('');
      }
      return { keys: Array.from(new Set(keys.split(''))).sort().join(''), texts: [], kind: 'choice' };
    }
    let texts = Array.isArray(raw) ? raw.map(String) : [String(raw == null ? '' : raw)];
    if (t === 'blank') {
      /* 多个空：模型可能用换行 / 分号分隔 */
      texts = texts.reduce(function (acc, x) {
        return acc.concat(String(x).split(/\r?\n+/));
      }, []);
    }
    return { keys: '', texts: texts.map(function (x) { return norm(x); }).filter(Boolean), kind: t === 'blank' ? 'blank' : 'short' };
  }

  function aiAnswerFrom(text, q) {
    const j = extractJson(text) || {};
    let raw = j.answer != null ? j.answer : (j.answers != null ? j.answers : '');
    if (raw === '' || raw == null) {
      const m = String(text || '').match(/答案\s*[:：]\s*([^\n，,。;；]+)/);
      if (m) raw = m[1];
    }
    if (raw === '' || raw == null) return null;
    const ans = toAnswer(raw, q);
    if (!hasAnswer(ans)) return null;
    const conf = Number(j.confidence != null ? j.confidence : j.conf);
    return {
      keys: ans.keys, texts: ans.texts, kind: ans.kind,
      confidence: isFinite(conf) ? Math.max(0, Math.min(1, conf)) : null,
      reason: String(j.reason || j.explain || '').slice(0, 80)
    };
  }

  function reviewFrom(text, q) {
    const j = extractJson(text) || {};
    const v = String(j.verdict == null ? (j.result == null ? '' : j.result) : j.verdict).trim().toLowerCase();
    let verdict = '';
    if (j.verdict === true || /^(ok|yes|pass|correct|agree|right|通过|正确|对)$/.test(v)) verdict = 'ok';
    else if (j.verdict === false || /^(fix|no|fail|wrong|错误|错|改|纠正)$/.test(v)) verdict = 'fix';
    let answer = null;
    if (j.answer != null && j.answer !== '') {
      const a = toAnswer(j.answer, q);
      if (hasAnswer(a)) answer = a;
    }
    return { verdict: verdict, answer: answer, reason: String(j.reason || j.explain || '').slice(0, 80) };
  }

  /* ---------------- 比较 ---------------- */

  function sameAnswer(a, b) {
    if (!a || !b) return false;
    if (a.keys || b.keys) {
      const ks = function (k) { return Array.from(new Set(String(k || '').toUpperCase().replace(/[^A-H]/g, '').split(''))).sort().join(''); };
      return ks(a.keys) === ks(b.keys);
    }
    const x = squeeze((a.texts || []).join(''));
    const y = squeeze((b.texts || []).join(''));
    if (!x || !y) return false;
    if (x === y) return true;
    if (x.length >= 4 && y.length >= 4 && (x.indexOf(y) >= 0 || y.indexOf(x) >= 0)) return true;
    return dice(x, y) >= 0.9;
  }

  /* 把页面翻出来的题干/选项与题库条目拼一起给 AI 做选项文字的兜底（题库没选项时） */
  g.CXZ_ANSWERS = {
    norm: norm, squeeze: squeeze, normStem: normStem,
    typeOf: typeOf, typeName: typeName,
    parseBank: parseBank, matchBank: matchBank,
    bankAnswer: bankAnswer, judgeKeys: judgeKeys, keysFromText: keysFromText,
    hasAnswer: hasAnswer, displayOf: displayOf, answerTextOf: answerTextOf,
    buildAnswerPrompt: buildAnswerPrompt, buildReviewPrompt: buildReviewPrompt,
    extractJson: extractJson, toAnswer: toAnswer,
    aiAnswerFrom: aiAnswerFrom, reviewFrom: reviewFrom, sameAnswer: sameAnswer
  };
})(typeof window !== 'undefined' ? window : globalThis);
