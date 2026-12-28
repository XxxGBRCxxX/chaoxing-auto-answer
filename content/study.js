/* 学习通学习助手 · 每题学习面板（页面 DOM）
 *   在每道题的右侧注入操作栏：AI做题 / 提供思路 / 生成例题 / 笔记
 *   答案写在题目右侧；AI解析、分步思路、例题、笔记写在题目下方。
 *   依赖：lib/answers.js、lib/study.js、lib/md.js、content/extract.js、content/solver.js（scanPairs / collectImages / fillQuestion）
 *   所有 AI 请求仍走 background.js 的 CXZ_ANS_AI 消息。
 *   注入的节点都带 data-cxz-ui 属性，extract.js / solver.js 的取题与填答会跳过它们。
 */
(function () {
  'use strict';

  const S = window.CXZ_STUDY;
  const MD = window.CXZ_MD;

  const states = [];
  let styleDone = false;

  const CSS = [
    '.cxz-side{float:right;width:250px;max-width:46%;margin:0 0 10px 14px;padding:9px 10px;border:1px solid #bfdbfe;border-radius:10px;',
    'background:#f8fbff;color:#111827;font:13px/1.5 system-ui,"Microsoft YaHei",sans-serif;box-shadow:0 1px 4px rgba(15,23,42,.08);',
    'box-sizing:border-box;position:relative;z-index:3;text-align:left}',
    '.cxz-side *{box-sizing:border-box}',
    '.cxz-bar{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}',
    '.cxz-btn{padding:4px 8px;border-radius:7px;border:1px solid #cbd5e1;background:#fff;color:#1e293b;cursor:pointer;',
    'font:600 12px/1.3 system-ui,"Microsoft YaHei",sans-serif}',
    '.cxz-btn:hover{background:#eff6ff}',
    '.cxz-btn.cxz-pri{background:#2563eb;border-color:#2563eb;color:#fff}',
    '.cxz-btn.cxz-pri:hover{background:#1d4ed8}',
    '.cxz-btn:disabled{opacity:.55;cursor:default}',
    '.cxz-ans{font-size:13px;word-break:break-word}',
    '.cxz-ansline{margin:2px 0 4px}',
    '.cxz-lab{display:inline-block;font-size:11px;color:#1d4ed8;background:#dbeafe;border-radius:5px;padding:0 5px;margin-right:4px;font-weight:700}',
    '.cxz-ansline b{color:#1d4ed8;font-size:14px}',
    '.cxz-src{font-size:11.5px;color:#64748b;margin-top:2px}',
    '.cxz-ok{color:#15803d;font-weight:700}',
    '.cxz-bad{color:#b91c1c;font-weight:700}',
    '.cxz-reason{color:#475569;font-weight:400;font-size:12px;margin-top:2px}',
    '.cxz-expl{margin:6px 0 2px;padding-top:4px;border-top:1px dashed #bfdbfe}',
    '.cxz-below{clear:both;margin:8px 0 4px;color:#111827;font:13px/1.65 system-ui,"Microsoft YaHei",sans-serif;text-align:left}',
    '.cxz-below *{box-sizing:border-box}',
    '.cxz-sec{margin-top:6px}',
    '.cxz-sec:empty{display:none}',
    '.cxz-sec-hd{font-weight:700;color:#1e3a8a;font-size:12.5px;margin:4px 0 2px;display:flex;align-items:center;gap:6px}',
    '.cxz-sec-hd .cxz-src{margin:0;font-weight:400}',
    '.cxz-md{color:#1f2937;font-size:13px;line-height:1.7;word-break:break-word}',
    '.cxz-md .cxz-p{margin:2px 0}',
    '.cxz-md .cxz-h{font-weight:700;margin:4px 0 2px}',
    '.cxz-md .cxz-ul,.cxz-md .cxz-ol{margin:2px 0 2px 18px;padding:0}',
    '.cxz-md .cxz-pre{background:#0f172a;color:#e2e8f0;border-radius:6px;padding:6px 8px;overflow:auto;font-size:12px;white-space:pre-wrap;margin:3px 0}',
    '.cxz-md code{background:#eef2f7;border-radius:4px;padding:0 3px;font-family:Consolas,monospace;font-size:12px}',
    '.cxz-md .cxz-pre code{background:transparent;padding:0}',
    '.cxz-tex{color:#b91c1c}',
    '.cxz-mathblock{overflow-x:auto;margin:4px 0}',
    '.cxz-md math{font-size:1.08em}',
    '.cxz-md .cxz-quote{border-left:3px solid #cbd5e1;margin:3px 0;padding:0 8px;color:#475569}',
    '.cxz-md .cxz-hr{border-top:1px solid #e5e7eb;margin:6px 0}',
    '.cxz-steps{margin:2px 0 2px 20px;padding:0}',
    '.cxz-steps li{margin:3px 0}',
    '.cxz-steps li .cxz-p{margin:0}',
    '.cxz-btn.cxz-next{margin-top:4px}',
    '.cxz-ex{border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin:4px 0;background:#fff}',
    '.cxz-ex-no{font-weight:700;margin-right:4px}',
    '.cxz-ex-opts{margin:3px 0 3px 8px;font-size:13px}',
    '.cxz-ex-a{margin-top:4px}',
    '.cxz-note-ta{width:100%;min-height:70px;border:1px solid #cbd5e1;border-radius:7px;padding:6px 8px;',
    'font:13px/1.5 system-ui,"Microsoft YaHei",sans-serif;resize:vertical;background:#fff;color:#111827}',
    '.cxz-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;align-items:center}',
    '.cxz-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:8px 14px;',
    'border-radius:8px;font:13px/1.4 system-ui,sans-serif;z-index:2147483600;opacity:.95;max-width:80vw;pointer-events:none}'
  ].join('');

  /* ---------------- 小工具 ---------------- */

  function ensureStyle() {
    if (styleDone || document.getElementById('__cxz_study_style')) { styleDone = true; return; }
    const st = document.createElement('style');
    st.id = '__cxz_study_style';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
    styleDone = true;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function storageGet(key, def) {
    return new Promise(function (res) {
      try {
        chrome.storage.local.get({ [key]: def }, function (c) { res(c && c[key] !== undefined ? c[key] : def); });
      } catch (e) { res(def); }
    });
  }

  function storageSet(obj) {
    return new Promise(function (res) {
      try { chrome.storage.local.set(obj, function () { res(true); }); } catch (e) { res(false); }
    });
  }

  function askAI(prompt, images) {
    return new Promise(function (res) {
      try {
        chrome.runtime.sendMessage({
          type: 'CXZ_ANS_AI', action: 'chat', prompt: prompt,
          images: (images || []).map(function (x) { return { id: x.id, url: x.url }; })
        }, function (r) {
          if (chrome.runtime.lastError) return res({ ok: false, error: chrome.runtime.lastError.message || '后台没响应' });
          if (!r) return res({ ok: false, error: '后台没响应' });
          res(r);
        });
      } catch (e) { res({ ok: false, error: e && e.message ? e.message : String(e) }); }
    });
  }

  async function aiConfig() {
    const cfg = await storageGet('cxzAI', null);
    if (!cfg) return null;
    const ok = cfg.vendor === 'haut' ? !!(cfg.hautUser && cfg.hautPass) : !!(cfg.baseUrl && cfg.model);
    return ok ? cfg : null;
  }

  async function explainOn() {
    const v = await storageGet('cxzStudyExplain', true);
    return v !== false;
  }

  function floatingToast(text) {
    try {
      const d = document.createElement('div');
      d.className = 'cxz-toast';
      d.textContent = String(text || '');
      (document.body || document.documentElement).appendChild(d);
      setTimeout(function () { try { d.remove(); } catch (e) { /* 忽略 */ } }, 3200);
    } catch (e) { /* 忽略 */ }
  }

  function scanPairs() {
    const Sol = window.__CXZ_SOLVER;
    if (!Sol || typeof Sol.scanPairs !== 'function') return [];
    try { return Sol.scanPairs() || []; } catch (e) { return []; }
  }

  function collectImagesSafe(pair) {
    const Sol = window.__CXZ_SOLVER;
    if (Sol && typeof Sol.collectImages === 'function') {
      try { return Sol.collectImages(pair); } catch (e) { /* 忽略 */ }
    }
    return { images: [], qImage: pair && pair.q, imagesNote: '' };
  }

  /* ---------------- 渲染 ---------------- */

  function renderAns(st) {
    const parts = [];
    if (st.check) {
      parts.push('<div class="' + (st.check.ok ? 'cxz-ok' : 'cxz-bad') + '">' + esc(st.check.text) + '</div>');
      if (st.check.reason) parts.push('<div class="cxz-reason cxz-md">' + MD.render(st.check.reason) + '</div>');
    }
    if (st.answerText) {
      parts.push('<div class="cxz-ansline"><span class="cxz-lab">答案</span><b>' + esc(st.answerText) + '</b></div>');
      if (st.answerObj) {
        parts.push(st.filled
          ? '<div class="cxz-src">已填入页面</div>'
          : '<button type="button" class="cxz-btn" data-act="fill">填入页面</button>');
      }
      if (st.explanation && st.explainOn) {
        parts.push('<div class="cxz-expl" data-ref="ansExplain"><div class="cxz-sec-hd">AI解析</div><div class="cxz-md">' + MD.render(st.explanation) + '</div></div>');
      }
      if (st.topic) parts.push('<div class="cxz-src">知识点：' + esc(st.topic) + '</div>');
    } else if (st.ansMsg) {
      parts.push('<div class="cxz-src">' + esc(st.ansMsg) + '</div>');
    }
    st.ansBox.innerHTML = parts.join('');
  }

  function renderExplain(st, on) {
    st.explainOn = on;
    if (st.explainBox) st.explainBox.innerHTML = '';
    renderAns(st);
  }

  function renderSteps(st) {
    const box = st.stepsBox;
    if (!st.steps || !st.steps.length) { box.innerHTML = ''; return; }
    const shown = st.steps.slice(0, Math.max(1, st.stepIdx));
    let html = '<div class="cxz-sec-hd">思路 <span class="cxz-src">' + Math.min(st.stepIdx, st.steps.length) + ' / ' + st.steps.length + ' 步</span></div>' +
      '<ol class="cxz-steps">';
    shown.forEach(function (s) { html += '<li class="cxz-md">' + MD.render(s) + '</li>'; });
    html += '</ol>';
    if (st.stepIdx < st.steps.length) html += '<button type="button" class="cxz-btn cxz-next" data-act="next">下一步</button>';
    else html += '<div class="cxz-src">思路已到末尾</div>';
    box.innerHTML = html;
  }

  function renderExamples(st) {
    const box = st.examplesBox;
    if (!st.examples.length && !st.exLoading && !st.exError) { box.innerHTML = ''; return; }
    let html = '<div class="cxz-sec-hd">例题 <span class="cxz-src">' + st.examples.length + ' 道 · 每点一次「生成例题」出一道新题</span></div>';
    st.examples.forEach(function (ex, i) {
      html += '<div class="cxz-ex">' +
        '<div class="cxz-ex-q cxz-md"><span class="cxz-ex-no">例 ' + (i + 1) + '.</span>' + MD.render(ex.question) + '</div>';
      if (ex.options && ex.options.length) {
        html += '<div class="cxz-ex-opts cxz-md">' + ex.options.map(function (o) {
          return '<div>' + esc(o.key) + '. ' + MD.inlineMd(o.text) + '</div>';
        }).join('') + '</div>';
      }
      html += '<div class="cxz-row"><button type="button" class="cxz-btn" data-act="exans" data-ex="' + i + '">查看答案</button></div>' +
        '<div class="cxz-ex-a" data-exa="' + i + '" style="display:none"><div class="cxz-md">' +
        (ex.answer ? '<p class="cxz-p"><b>答案：</b>' + esc(ex.answer) + '</p>' : '') +
        MD.render(ex.explanation) + '</div></div></div>';
    });
    if (st.exLoading) html += '<div class="cxz-src">AI 正在出新例题…</div>';
    if (st.exError) html += '<div class="cxz-bad">' + esc(st.exError) + '</div>';
    box.innerHTML = html;
  }

  function renderNote(st) {
    const box = st.noteBox;
    if (!st.noteOpen && !st.aiNote && !st.aiTopic && !st.note) { box.innerHTML = ''; return; }
    if (!st.noteOpen) {
      const brief = String(st.note || st.aiNote || '').replace(/\s+/g, ' ').slice(0, 40);
      box.innerHTML = '<div class="cxz-sec-hd">笔记 <span class="cxz-src">' + esc(brief) + '</span></div>';
      return;
    }
    const html = '<div class="cxz-sec-hd">笔记 / 知识点</div>' +
      '<textarea class="cxz-note-ta" placeholder="写下你的笔记（保存到本机浏览器）…"></textarea>' +
      '<div class="cxz-row">' +
        '<button type="button" class="cxz-btn cxz-pri" data-act="notesave">保存笔记</button>' +
        '<button type="button" class="cxz-btn" data-act="noteai">AI生成笔记</button>' +
        '<button type="button" class="cxz-btn" data-act="noteclose">收起</button>' +
      '</div>' +
      (st.noteBusy ? '<div class="cxz-src">AI 正在生成笔记…</div>' : '') +
      (st.noteMsg ? '<div class="cxz-src">' + esc(st.noteMsg) + '</div>' : '') +
      (st.aiNote ? '<div class="cxz-sec-hd">AI笔记</div><div class="cxz-md">' + MD.render(st.aiNote) + '</div>' : '') +
      (st.aiTopic ? '<div class="cxz-sec-hd">知识点总结</div><div class="cxz-md">' + MD.render(st.aiTopic) + '</div>' : '');
    box.innerHTML = html;
    const ta = box.querySelector('textarea');
    if (ta) ta.value = st.note || '';
  }

  /* ---------------- 动作 ---------------- */

  async function doSolve(st) {
    if (st.busy.solve) return;
    if (!(await aiConfig())) { st.ansMsg = '没配 AI 通道：先到工具栏弹窗配置（工大AI 或 OpenAI 兼容）。'; renderAns(st); return; }
    st.busy.solve = true;
    st.ansMsg = 'AI 正在作答…';
    renderAns(st);
    try {
      const img = collectImagesSafe(st.pair);
      const qAsk = img.images.length ? img.qImage : st.q;
      const r = await askAI((img.imagesNote || '') + S.buildSolvePrompt(qAsk), img.images);
      if (!r || !r.ok) throw new Error((r && r.error) || 'AI 作答失败');
      const out = S.solveFrom(r.text, st.q);
      if (!out.ans && !out.explanation) throw new Error('AI 没给出答案或解析');
      st.answerObj = out.ans;
      st.answerText = out.answerText || '';
      st.explanation = out.explanation || '';
      st.topic = out.topic || '';
      st.filled = false;
      st.ansMsg = st.answerText ? '' : 'AI 已给出解析（没识别到明确答案）';
      const on = await explainOn();
      st.explainOn = on;
      if (st.answerObj && (await storageGet('cxzAutoSelect', true)) !== false) {
        const Sol = window.__CXZ_SOLVER;
        if (Sol && typeof Sol.fillQuestion === 'function') {
          const autoClear = (await storageGet('cxzAutoClear', true)) !== false;
          const fr = Sol.fillQuestion(st.pair, st.answerObj, { clear: autoClear });
          st.filled = !!(fr && fr.ok);
          if (fr && fr.error) st.ansMsg = '自动选择：' + fr.error;
        }
      }
      renderAns(st);
      renderExplain(st, on);
    } catch (e) {
      st.ansMsg = '失败：' + ((e && e.message) || e);
      renderAns(st);
    } finally { st.busy.solve = false; }
  }

  function doFill(st) {
    const Sol = window.__CXZ_SOLVER;
    if (!st.answerObj) return;
    if (!Sol || typeof Sol.fillQuestion !== 'function') { st.ansMsg = '填回功能不可用'; renderAns(st); return; }
    storageGet('cxzAutoClear', true).then(function (v) {
      const r = Sol.fillQuestion(st.pair, st.answerObj, { clear: v !== false });
      st.filled = !!(r && r.ok);
      st.ansMsg = (r && r.error) ? r.error : '';
      renderAns(st);
    });
  }

  async function doHint(st) {
    if (st.busy.hint) return;
    if (!(await aiConfig())) { floatingToast('没配 AI 通道：先到工具栏弹窗配置'); return; }
    st.busy.hint = true;
    st.stepsBox.innerHTML = '<div class="cxz-sec-hd">思路</div><div class="cxz-src">AI 正在生成解题思路…</div>';
    try {
      const img = collectImagesSafe(st.pair);
      const qAsk = img.images.length ? img.qImage : st.q;
      const r = await askAI((img.imagesNote || '') + S.buildStepsPrompt(qAsk), img.images);
      if (!r || !r.ok) throw new Error((r && r.error) || '生成思路失败');
      const steps = S.stepsFrom(r.text);
      if (!steps.length) throw new Error('AI 没给出思路步骤');
      st.steps = steps;
      st.stepIdx = 1;
      renderSteps(st);
    } catch (e) {
      st.stepsBox.innerHTML = '<div class="cxz-sec-hd">思路</div><div class="cxz-bad">失败：' + esc((e && e.message) || e) + '</div>';
    } finally { st.busy.hint = false; }
  }

  async function doExample(st) {
    if (st.busy.example) return;
    if (!(await aiConfig())) { floatingToast('没配 AI 通道：先到工具栏弹窗配置'); return; }
    st.busy.example = true;
    st.exLoading = true;
    st.exError = '';
    renderExamples(st);
    try {
      const img = collectImagesSafe(st.pair);
      const qAsk = img.images.length ? img.qImage : st.q;
      const prev = st.examples.map(function (x) { return String(x.question || '').replace(/\s+/g, ' ').slice(0, 100); });
      const r = await askAI((img.imagesNote || '') + S.buildExamplePrompt(qAsk, prev), img.images);
      if (!r || !r.ok) throw new Error((r && r.error) || '生成例题失败');
      const ex = S.exampleFrom(r.text);
      if (!ex.question) throw new Error('AI 没给出例题');
      st.examples.push(ex);
    } catch (e) {
      st.exError = '失败：' + ((e && e.message) || e);
    } finally {
      st.busy.example = false;
      st.exLoading = false;
      renderExamples(st);
    }
  }

  function saveNote(st, cb) {
    if (!st.key) { if (cb) cb(false); return; }
    storageGet('cxzStudyNotes', {}).then(function (map) {
      map = (map && typeof map === 'object' && !Array.isArray(map)) ? map : {};
      const v = String(st.note || '').trim();
      if (v) map[st.key] = { note: v.slice(0, 4000), at: Date.now() };
      else delete map[st.key];
      storageSet({ cxzStudyNotes: map }).then(function (ok) { if (cb) cb(ok); });
    });
  }

  async function doNoteAI(st) {
    if (st.noteBusy) return;
    if (!(await aiConfig())) { st.noteMsg = '没配 AI 通道：先到工具栏弹窗配置。'; st.noteOpen = true; renderNote(st); return; }
    st.noteBusy = true;
    st.noteMsg = '';
    st.noteOpen = true;
    renderNote(st);
    try {
      const img = collectImagesSafe(st.pair);
      const qAsk = img.images.length ? img.qImage : st.q;
      const r = await askAI((img.imagesNote || '') + S.buildNotePrompt(qAsk, st.answerText || ''), img.images);
      if (!r || !r.ok) throw new Error((r && r.error) || 'AI 生成笔记失败');
      const out = S.noteFrom(r.text);
      if (!out.note && !out.topic) throw new Error('AI 没给出笔记');
      st.aiNote = out.note || '';
      st.aiTopic = out.topic || '';
      if (out.note) {
        st.note = (st.note ? st.note.trim() + '\n\n' : '') + out.note;
        await new Promise(function (res) { saveNote(st, res); });
      }
      st.noteMsg = 'AI 笔记已生成并保存';
    } catch (e) {
      st.noteMsg = '失败：' + ((e && e.message) || e);
    } finally {
      st.noteBusy = false;
      renderNote(st);
    }
  }

  function handleAct(st, act, target) {
    if (!act) return;
    if (act === 'solve') { doSolve(st); return; }
    if (act === 'checkq') { checkOne(st); return; }
    if (act === 'fill') { doFill(st); return; }
    if (act === 'hint') { doHint(st); return; }
    if (act === 'example') { doExample(st); return; }
    if (act === 'next') {
      if (st.steps) { st.stepIdx = Math.min(st.steps.length, st.stepIdx + 1); renderSteps(st); }
      return;
    }
    if (act === 'exans') {
      const i = target.getAttribute('data-ex');
      const box = st.examplesBox.querySelector('[data-exa="' + i + '"]');
      if (box) {
        const show = box.style.display === 'none';
        box.style.display = show ? 'block' : 'none';
        target.textContent = show ? '收起答案' : '查看答案';
      }
      return;
    }
    if (act === 'note') { st.noteOpen = !st.noteOpen; renderNote(st); return; }
    if (act === 'noteclose') { st.noteOpen = false; renderNote(st); return; }
    if (act === 'notesave') {
      const ta = st.noteBox.querySelector('textarea');
      if (ta) st.note = ta.value;
      saveNote(st, function (ok) { st.noteMsg = ok ? '已保存到本机' : '保存失败'; renderNote(st); });
      return;
    }
    if (act === 'noteai') { doNoteAI(st); return; }
  }

  /* ---------------- 每题状态 ---------------- */

  function createState(pair) {
    const el = pair.el;
    const q = pair.q;

    const side = document.createElement('div');
    side.className = 'cxz-side';
    side.setAttribute('data-cxz-ui', '1');
    side.innerHTML =
      '<div class="cxz-bar">' +
        '<button type="button" class="cxz-btn cxz-pri" data-act="solve">AI答题</button>' +
        '<button type="button" class="cxz-btn" data-act="checkq">检查</button>' +
      '</div>' +
      '<div class="cxz-ans"></div>';

    const below = document.createElement('div');
    below.className = 'cxz-below';
    below.setAttribute('data-cxz-ui', '1');
    below.innerHTML =
      '<div class="cxz-sec" data-sec="explain"></div>' +
      '<div class="cxz-sec" data-sec="steps"></div>' +
      '<div class="cxz-sec" data-sec="examples"></div>' +
      '<div class="cxz-sec" data-sec="note"></div>';

    const st = {
      el: el, q: q, pair: pair, key: S.keyOf(q) || '',
      side: side, below: below,
      ansBox: side.querySelector('.cxz-ans'),
      explainBox: below.querySelector('[data-sec="explain"]'),
      stepsBox: below.querySelector('[data-sec="steps"]'),
      examplesBox: below.querySelector('[data-sec="examples"]'),
      noteBox: below.querySelector('[data-sec="note"]'),
      answerObj: null, answerText: '', explanation: '', topic: '', ansMsg: '', filled: false,
      steps: null, stepIdx: 0, examples: [], exLoading: false, exError: '',
      note: '', aiNote: '', aiTopic: '', noteOpen: false, noteBusy: false, noteMsg: '',
      check: null, explainOn: null, busy: {}
    };

    el.insertBefore(side, el.firstChild);
    el.appendChild(below);
    el.__cxzStudy = st;

    side.addEventListener('click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      e.stopPropagation();
      if (b && side.contains(b)) { e.preventDefault(); handleAct(st, b.getAttribute('data-act'), b); }
    });
    below.addEventListener('click', function (e) {
      const b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b || !below.contains(b)) return;
      e.preventDefault();
      e.stopPropagation();
      handleAct(st, b.getAttribute('data-act'), b);
    });

    storageGet('cxzStudyNotes', {}).then(function (map) {
      if (!map || typeof map !== 'object' || Array.isArray(map) || !st.key) return;
      const rec = map[st.key];
      st.note = rec ? String((typeof rec === 'object' ? rec.note : rec) || '') : '';
      if (st.noteOpen || st.note) renderNote(st);
    });

    states.push(st);
    return st;
  }

  function ensureState(pair) {
    if (!pair || !pair.el) return null;
    let st = pair.el.__cxzStudy;
    if (st) {
      st.q = pair.q;
      st.pair = pair;
      return st;
    }
    return createState(pair);
  }

  /* ---------------- 检查（只查已做的题） ---------------- */

  async function judgePair(pair, mine, ai, banks) {
    let res = null;
    if (pair.q.correct) {
      const cmp = S.compareWithCorrect(pair.q, mine);
      if (cmp) res = { correct: cmp === 'right', reason: '', answer: pair.q.correct };
    }
    if (!res) {
      const hit = window.CXZ_ANSWERS.matchBank(pair.q, banks);
      if (hit) {
        const ans = window.CXZ_ANSWERS.bankAnswer(hit.item, pair.q);
        if (window.CXZ_ANSWERS.hasAnswer(ans)) {
          const cand = window.CXZ_ANSWERS.answerTextOf(ans);
          const cmp = S.compareWithCorrect({ type: pair.q.type, options: pair.q.options, correct: cand }, mine);
          if (cmp) res = { correct: cmp === 'right', reason: '对照题库「' + hit.bankName + '」', answer: cand };
        }
      }
    }
    if (!res && ai) {
      try {
        const img = collectImagesSafe(pair);
        const qAsk = img.images.length ? img.qImage : pair.q;
        const r = await askAI((img.imagesNote || '') + S.buildCheckPrompt(qAsk, mine), img.images);
        if (r && r.ok) {
          const c = S.checkFrom(r.text);
          if (c.correct !== null) res = { correct: c.correct, reason: c.reason, answer: c.answer };
        }
      } catch (e) { /* 忽略，稍后报无法判断 */ }
    }
    return res;
  }

  async function checkOne(st) {
    if (!st || st.busy.check) return;
    const mine = S.mineOf(st.q, st.el);
    if (!mine) {
      st.check = null;
      st.ansMsg = '这题还没做，先作答再检查';
      renderAns(st);
      floatingToast('这题还没做，先作答再检查');
      return;
    }
    st.busy.check = true;
    st.check = null;
    st.ansMsg = 'AI 正在检查…';
    renderAns(st);
    try {
      const ai = await aiConfig();
      const banksRaw = await storageGet('cxzBanks', []);
      const banks = (banksRaw || []).filter(function (b) { return b && Array.isArray(b.items); });
      const res = await judgePair(st.pair, mine, ai, banks);
      st.ansMsg = '';
      if (!res) {
        st.ansMsg = '无法判断（没配 AI 且题库未命中）';
        renderAns(st);
        return;
      }
      st.check = res.correct
        ? { ok: true, text: '✓ 回答正确', reason: res.reason || '' }
        : { ok: false, text: '✗ 回答错误' + (res.answer ? '（正确答案：' + res.answer + '）' : ''), reason: res.reason || '' };
      renderAns(st);
      floatingToast(res.correct ? '回答正确' : '回答错误');
    } finally { st.busy.check = false; }
  }

  async function checkAll() {
    const pairs = scanPairs();
    if (!pairs.length) { floatingToast('没找到题目'); return { total: 0, checked: 0, right: 0, wrong: 0, skipped: 0 }; }

    const ai = await aiConfig();
    const banksRaw = await storageGet('cxzBanks', []);
    const banks = (banksRaw || []).filter(function (b) { return b && Array.isArray(b.items); });

    let checked = 0, right = 0, wrong = 0, skipped = 0;
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const st = ensureState(pair);
      if (!st) continue;
      const mine = S.mineOf(pair.q, pair.el);
      if (!mine) { skipped++; continue; }

      st.check = null;
      st.ansMsg = '正在检查…';
      renderAns(st);

      const res = await judgePair(pair, mine, ai, banks);
      st.ansMsg = '';
      if (!res) {
        st.ansMsg = '无法判断（没配 AI 且题库未命中）';
        renderAns(st);
        continue;
      }
      checked++;
      if (res.correct) right++; else wrong++;
      st.check = res.correct
        ? { ok: true, text: '✓ 回答正确', reason: res.reason || '' }
        : { ok: false, text: '✗ 回答错误' + (res.answer ? '（正确答案：' + res.answer + '）' : ''), reason: res.reason || '' };
      renderAns(st);
    }

    const summary = '整页检查：已做 ' + checked + ' 题 · 正确 ' + right + ' · 错误 ' + wrong + ' · 未做跳过 ' + skipped;
    const U = window.__CXZ_ANS_UI;
    if (U && U.setMsg) U.setMsg(summary);
    floatingToast(summary);
    return { total: pairs.length, checked: checked, right: right, wrong: wrong, skipped: skipped };
  }

  /* 自动答题完成后，把答案 / 解析写进这一题的侧栏（放在 AI 答案下方） */
  function setResult(pair, data) {
    const st = ensureState(pair);
    if (!st) return null;
    data = data || {};
    if (data.answerObj !== undefined) st.answerObj = data.answerObj;
    if (data.answerText !== undefined) st.answerText = data.answerText || '';
    if (data.explanation !== undefined) st.explanation = data.explanation || '';
    if (data.topic !== undefined) st.topic = data.topic || '';
    if (data.filled !== undefined) st.filled = !!data.filled;
    if (data.ansMsg !== undefined) st.ansMsg = data.ansMsg || '';
    if (data.explainOn !== undefined) st.explainOn = !!data.explainOn;
    renderAns(st);
    return st;
  }

  /* ---------------- 挂载 ---------------- */

  function prune() {
    for (let i = states.length - 1; i >= 0; i--) {
      if (!states[i].el || !states[i].el.isConnected) states.splice(i, 1);
    }
  }

  async function applyExplain() {
    const on = await explainOn();
    states.forEach(function (st) {
      if (st.explanation && st.explainOn !== on) renderExplain(st, on);
      else if (!st.explanation && st.explainOn !== on) st.explainOn = on;
    });
  }

  function refresh() {
    ensureStyle();
    prune();
    const pairs = scanPairs();
    pairs.forEach(function (pair) { ensureState(pair); });
    applyExplain();
    return states.length;
  }

  function mount() {
    ensureStyle();
    refresh();
  }

  window.__CXZ_STUDY_UI = {
    mount: mount, refresh: refresh, checkAll: checkAll, checkOne: checkOne,
    applyExplain: applyExplain, setResult: setResult,
    getStates: function () { return states.slice(); }
  };
})();
