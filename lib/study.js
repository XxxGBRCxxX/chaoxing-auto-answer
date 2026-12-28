/* 学习通学习助手 · 纯逻辑（不碰 DOM / chrome.*，node 可测）
 *
 * 每题学习面板用到的提示词与回包解析：
 *   AI做题   → {"answer":"...","explanation":"Markdown/LaTeX 解析","topic":"知识点"}
 *   提供思路 → {"steps":["第一步…","第二步…"]}
 *   生成例题 → {"question":"…","options":["A. …","B. …"],"answer":"…","explanation":"…"}
 *   检查作答 → {"correct":true|false,"answer":"正确答案","reason":"…"}
 *   笔记     → {"note":"Markdown 笔记","topic":"知识点总结"}
 * 依赖 lib/answers.js（window.CXZ_ANSWERS / globalThis.CXZ_ANSWERS）。
 */
(function (g) {
  'use strict';

  function A() { return g.CXZ_ANSWERS; }

  function keyOf(q) {
    const a = A();
    if (!a || !a.normStem) return String((q && q.stem) || '').slice(0, 120);
    return a.normStem(q && q.stem).slice(0, 120);
  }

  function questionBlock(q) {
    const a = A();
    const lines = [];
    lines.push('题型：' + a.typeName(q));
    lines.push('题干：' + a.norm(q.stem));
    if (q.mine) lines.push('（当前页面已作答：' + a.norm(q.mine) + '）');
    const opts = q.options || [];
    if (opts.length) {
      lines.push('选项：');
      opts.forEach(function (o) { lines.push(String(o.key) + '. ' + a.norm(o.text)); });
    }
    return lines.join('\n');
  }

  /* ---------------- 提示词 ---------------- */

  function buildSolvePrompt(q) {
    return '请作答下面这道题，并给出解析与知识点。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象，不要解释、不要代码块。\n' +
      '2. answer：选择题填选项字母（多选按字母升序，如 "ACD"）；判断题填 "对" 或 "错"；填空/简答直接写答案文本（多空用换行分隔）。\n' +
      '3. explanation：简洁的解题解析，可用 Markdown，数学公式用 $...$ 包起来（如 $x^2+1$）。\n' +
      '4. topic：这道题考的知识点（不超过 30 字）。\n' +
      '示例：{"answer":"C","explanation":"由题意得……所以选 C。","topic":"数列极限"}\n\n' +
      questionBlock(q);
  }

  function buildStepsPrompt(q) {
    return '请为下面这道题设计循序渐进的解题思路，供学生一步一步跟着想（不要一上来就给出最终答案）。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象：{"steps":["第一步……","第二步……"]}，不要解释、不要代码块。\n' +
      '2. 4~7 步；每一步只说这一步该做什么、为什么，步骤之间递进，最后一步再得出答案。\n' +
      '3. 数学公式用 $...$ 包起来。每一步不超过 80 字。\n\n' +
      questionBlock(q);
  }

  function buildExamplePrompt(q, existing) {
    const ex = (existing || []).map(function (s) { return '- ' + String(s).replace(/\s+/g, ' ').slice(0, 120); }).join('\n');
    return '请出一道与下面这道原题同题型、同知识点、难度相近的「新例题」（不要照抄原题，也不要重复已经出过的题）。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象：{"question":"题干","options":["A. ...","B. ..."],"answer":"B","explanation":"解析"}，不要解释、不要代码块。\n' +
      '2. 原题有选项才给 options，没有选项就省略 options。\n' +
      '3. answer 写答案（选择题写字母，判断题写 对/错，其余写文本）。\n' +
      '4. 数学公式用 $...$ 包起来。\n' +
      '5. 先把结果完整算出来再定答案：answer 必须与 explanation 最后一步算出的结果一致，且正确结果必须在 options 里（算出的结果不在选项里就改选项）；explanation 最后一句写明「选 X」。\n' +
      '6. 题干本身必须数学上成立、可解，不要出定义不清或条件矛盾的题。\n' +
      (ex ? '\n已经出过的例题（不要重复）：\n' + ex + '\n' : '') +
      '\n原题：\n' + questionBlock(q);
  }

  function buildCheckPrompt(q, mine) {
    return '下面这道题已有学生的作答，请判断它是否正确。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象：{"correct":true,"answer":"正确答案","reason":"不超过60字的原因"}，不要解释、不要代码块。\n' +
      '2. 选择/判断题 answer 写选项字母（多选 "ACD"），判断题也可写 对/错；填空/简答写文本。\n' +
      '3. 数学公式用 $...$。\n\n' +
      questionBlock(q) + '\n\n学生的作答：' + String(mine == null ? '' : mine);
  }

  function buildExplainPrompt(q, answerText) {
    return '下面这道题的正确答案已经确定，请写出这道题的解题解析和知识点总结。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象：{"explanation":"解析（Markdown，可用 $...$ 公式，讲清为什么是这个答案、关键步骤）","topic":"知识点（不超过30字）"}，不要解释、不要代码块。\n' +
      '2. 解析放在答案下方展示，尽量简洁。\n' +
      (answerText ? '\n正确答案：' + String(answerText) + '\n' : '') +
      '\n题目：\n' + questionBlock(q);
  }

  function buildNotePrompt(q, answerText) {
    return '请为下面这道题生成学习笔记和知识点总结。\n' +
      '要求：\n' +
      '1. 只输出一个 JSON 对象：{"note":"学习笔记（Markdown，可用 $...$ 公式，3~6 行要点）","topic":"知识点总结（Markdown 列表）"}，不要解释、不要代码块。\n' +
      (answerText ? '\n已知答案：' + String(answerText) + '\n' : '') +
      '\n题目：\n' + questionBlock(q);
  }

  /* ---------------- 回包解析 ---------------- */

  function asText(v) {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(asText).filter(Boolean).join('\n');
    if (typeof v === 'object') return String(v.text || v.content || v.step || v.detail || v.question || '');
    return String(v);
  }

  function solveFrom(text, q) {
    const a = A();
    const j = a.extractJson(text) || {};
    let exp = '';
    if (j.explanation != null) exp = asText(j.explanation);
    else if (j.analysis != null) exp = asText(j.analysis);
    else if (j.explain != null) exp = asText(j.explain);
    const topic = String(j.topic || j.knowledge || j.knowledgePoint || '').trim().slice(0, 120);
    let ans = a.aiAnswerFrom(text, q);
    if (!ans && j.answer != null && j.answer !== '') {
      const t = a.toAnswer(asText(j.answer), q);
      if (a.hasAnswer(t)) ans = { keys: t.keys, texts: t.texts, kind: t.kind, confidence: null, reason: '' };
    }
    if (!exp) {
      const raw = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
      if (raw && raw.indexOf('{"') !== 0) exp = raw;
      else if (j.reason) exp = asText(j.reason);
    }
    return {
      ans: ans,
      answerText: ans ? a.displayOf(ans) : '',
      explanation: String(exp || '').trim(),
      topic: topic,
      raw: String(text || '')
    };
  }

  function stepsFrom(text) {
    const a = A();
    const j = a.extractJson(text) || {};
    let arr = null;
    if (Array.isArray(j.steps)) arr = j.steps;
    else if (typeof j.steps === 'string') arr = j.steps.split(/\n+/);
    else if (Array.isArray(j.hints)) arr = j.hints;
    if (!arr) {
      const raw = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '');
      arr = String(raw).split(/\n+/).map(function (l) {
        return l.replace(/^\s*(?:第\s*[0-9一二三四五六七八九十]+\s*步|步骤\s*[0-9一二三四五六七八九十]+|\d+\s*[.、．:：)）]|[-*•])\s*/, '').trim();
      }).filter(Boolean);
    }
    return arr.map(asText).map(function (s) {
      return String(s || '').replace(/^\s*(?:第\s*[0-9一二三四五六七八九十]+\s*步|步骤\s*[0-9一二三四五六七八九十]+|\d+\s*[.、．:：)）]|[-*•])\s*/, '').trim();
    }).filter(Boolean).slice(0, 24);
  }

  function exampleFrom(text) {
    const a = A();
    const j = a.extractJson(text) || {};
    let question = asText(j.question || j.stem || j.q || '').trim();
    if (!question) {
      question = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    }
    let options = [];
    if (Array.isArray(j.options)) {
      options = j.options.map(function (o, i) {
        if (o && typeof o === 'object') {
          const k = String(o.key || String.fromCharCode(65 + i)).toUpperCase();
          return { key: k, text: asText(o.text == null ? '' : o.text).trim() };
        }
        const s = String(o == null ? '' : o).trim();
        const m = s.match(/^([A-H])\s*[.、．:：)）]\s*([\s\S]+)$/);
        return m ? { key: m[1], text: m[2].trim() } : { key: String.fromCharCode(65 + i), text: s };
      }).filter(function (o) { return o.text; });
    }
    return {
      question: question,
      options: options,
      answer: j.answer != null ? asText(j.answer) : '',
      explanation: asText(j.explanation || j.analysis || '').trim(),
      raw: String(text || '')
    };
  }

  function checkFrom(text) {
    const a = A();
    const j = a.extractJson(text) || {};
    let correct = null;
    const v = j.verdict != null ? String(j.verdict).trim().toLowerCase() : '';
    const cv = j.correct;
    if (cv === true || cv === 'true' || cv === 'yes' || cv === 1 || cv === '1') correct = true;
    else if (cv === false || cv === 'false' || cv === 'no' || cv === 0 || cv === '0') correct = false;
    if (correct === null) {
      if (/^(ok|yes|true|pass|correct|right|正确|对|通过|答对)$/.test(v)) correct = true;
      else if (/^(no|false|fail|wrong|incorrect|错误|错|不对|不正确|答错)$/.test(v)) correct = false;
    }
    if (correct === null) {
      const s = String(text || '');
      if (/正确|答对|对的/.test(s) && !/不正确|错误|不对|答错/.test(s)) correct = true;
      else if (/错误|不正确|答错|不对/.test(s)) correct = false;
    }
    const reason = asText(j.reason || j.explanation || j.analysis || '').trim();
    return {
      correct: correct,
      reason: reason.slice(0, 600),
      answer: j.answer != null ? asText(j.answer) : '',
      verdict: v || (correct === true ? 'correct' : correct === false ? 'wrong' : ''),
      raw: String(text || '')
    };
  }

  function explainFrom(text) {
    const a = A();
    const j = a.extractJson(text) || {};
    let exp = '';
    if (j.explanation != null) exp = asText(j.explanation);
    else if (j.analysis != null) exp = asText(j.analysis);
    else if (j.explain != null) exp = asText(j.explain);
    const topic = String(j.topic || j.knowledge || j.knowledgePoint || '').trim().slice(0, 120);
    if (!exp) {
      const raw = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
      if (raw && raw.indexOf('{"') !== 0) exp = raw;
      else if (j.reason) exp = asText(j.reason);
    }
    return { explanation: String(exp || '').trim(), topic: topic, raw: String(text || '') };
  }

  function noteFrom(text) {
    const a = A();
    const j = a.extractJson(text) || {};
    let note = asText(j.note || j.summary || '').trim();
    const topic = asText(j.topic || j.knowledge || j.knowledgePoint || '').trim();
    if (!note) note = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    return { note: note, topic: topic, raw: String(text || '') };
  }

  /* ---------------- 对照答案 ---------------- */

  function toKeys(q, raw) {
    const a = A();
    if (!(q && Array.isArray(q.options) && q.options.length)) return '';
    const t = a.toAnswer(raw, q);
    return (t && t.keys) ? t.keys : '';
  }

  /* 与页面给出的「正确答案」对照：'right' | 'wrong' | null（信息不足） */
  function compareWithCorrect(q, mine) {
    const a = A();
    const m = a.norm(mine), c = a.norm(q && q.correct);
    if (!m || !c) return null;
    if (q && Array.isArray(q.options) && q.options.length) {
      const mk = toKeys(q, m), ck = toKeys(q, c);
      if (mk && ck) return mk === ck ? 'right' : 'wrong';
    }
    const ms = a.squeeze(m), cs = a.squeeze(c);
    if (!ms || !cs) return null;
    if (ms === cs) return 'right';
    if (ms.length >= 4 && cs.length >= 4 && (ms.indexOf(cs) >= 0 || cs.indexOf(ms) >= 0)) return 'right';
    return 'wrong';
  }

  /* 从页面 DOM 读作答（q.mine 为空时的兜底）：选中的 radio/checkbox、超星「选中」样式、文本框 */
  function mineFromDom(el, q) {
    if (!el) return '';
    const a = A();
    const own = function (n) { return n && n.closest && n.closest('[data-cxz-ui]'); };
    let inputs = Array.from(el.querySelectorAll('input[type=radio]:checked, input[type=checkbox]:checked')).filter(function (n) { return !own(n); });
    if (inputs.length) {
      const keys = inputs.map(function (i) { return String(i.value || '').trim().toUpperCase(); })
        .filter(function (v) { return /^[A-H]$/.test(v); });
      if (keys.length) return Array.from(new Set(keys)).sort().join('');
    }
    const picked = Array.from(el.querySelectorAll('[class*="check_answer_dx"]')).filter(function (n) { return !own(n); });
    if (picked.length) {
      const keys = [];
      picked.forEach(function (n) {
        const t = a.norm(n.innerText || '');
        const km = t.match(/^([A-H])\b/);
        if (km) { keys.push(km[1]); return; }
        const sq = a.squeeze(t);
        const hit = (q && q.options || []).find(function (o) { const s = a.squeeze(o.text); return s && sq.indexOf(s.slice(0, 12)) >= 0; });
        if (hit) keys.push(String(hit.key).toUpperCase());
      });
      if (keys.length) return Array.from(new Set(keys)).sort().join('');
    }
    const fields = Array.from(el.querySelectorAll('textarea, input[type=text], input[type=""], input:not([type])'))
      .filter(function (f) { return !own(f) && !f.disabled && !f.readOnly && String(f.value || '').trim(); });
    if (fields.length) {
      return fields.map(function (f) { return a.norm(f.value); }).filter(Boolean).join('；');
    }
    if (q && Array.isArray(q.blanks) && q.blanks.length) return q.blanks.join('；');
    return '';
  }

  function mineOf(q, el) {
    const m = A().norm(q && q.mine);
    if (m) return m;
    return mineFromDom(el, q);
  }

  g.CXZ_STUDY = {
    keyOf: keyOf, questionBlock: questionBlock,
    buildSolvePrompt: buildSolvePrompt, buildStepsPrompt: buildStepsPrompt,
    buildExamplePrompt: buildExamplePrompt, buildCheckPrompt: buildCheckPrompt,
    buildExplainPrompt: buildExplainPrompt, buildNotePrompt: buildNotePrompt,
    solveFrom: solveFrom, stepsFrom: stepsFrom, exampleFrom: exampleFrom,
    checkFrom: checkFrom, explainFrom: explainFrom, noteFrom: noteFrom,
    toKeys: toKeys, compareWithCorrect: compareWithCorrect,
    mineFromDom: mineFromDom, mineOf: mineOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
