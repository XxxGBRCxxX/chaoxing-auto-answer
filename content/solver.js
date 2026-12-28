/* 超星自动答题：读题 → 题库匹配 → AI 作答 / AI 复核（图片题把题干/选项里的图一起发给 AI）→ 填回页面 → 可选自动提交
 *
 * 两种主模式：
 *   bank-ai  先查题库；命中就交 AI 复核，没命中由 AI 作答再复核
 *   ai-ai    纯 AI 作答，再让 AI 复核自己
 *   bank     只查题库（不调 AI）
 * AI 通道在工具栏弹窗里配（工大AI 学号密码 / OpenAI 兼容接口），题库也那边导入。
 * 所有 AI 请求都经 background.js 的 CXZ_ANS_AI 消息发出（绕开页面 CSP）。
 */
(function () {
  'use strict';

  const A = window.CXZ_ANSWERS;
  const X = window.CXZ_EXTRACT;

  let running = false;
  let stopFlag = false;
  let view = { results: [], msg: '', mode: 'bank-ai' };

  function norm(s) { return String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }

  function storageGet(key, def) {
    return new Promise(function (res) {
      try {
        chrome.storage.local.get({ [key]: def }, function (c) { res(c && c[key] !== undefined ? c[key] : def); });
      } catch (e) { res(def); }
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

  function shadowRoot() {
    const h = document.getElementById('__cxz_ans_host');
    return h ? h.shadowRoot : null;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------------- 页面上取题 ---------------- */

  /* 选项容器（DOM）识别：给 collectImages 判断一张图属于题干还是某个选项 */
  function optionIndexFor(img, el, q) {
    const opts = q.options || [];
    let node = img.parentElement;
    for (let d = 0; d < 8 && node && node !== el; d++, node = node.parentElement) {
      const raw = norm(node.innerText || '');
      if (!raw || raw.length > 500) continue;
      const t = A.squeeze(raw);
      for (let i = 0; i < opts.length; i++) {
        const ot = A.squeeze(opts[i].text || '');
        if (ot && ot !== '（图）' && t.indexOf(ot.slice(0, 10)) >= 0 && t.length <= ot.length + 60) return i;
      }
      // 纯图选项：innerText 只剩「A.」/「A」，按字母对上选项的 key
      const km = raw.match(/^([A-H])(?:\s*[.、．:：)）]\s*|\s+|$)/);
      if (km && raw.length <= 40) {
        for (let i = 0; i < opts.length; i++) {
          if (String(opts[i].key || '').toUpperCase() === km[1]) return i;
        }
      }
    }
    return -1;
  }

  function isNoiseImg(im) {
    const cls = String((im && im.className) || '');
    if (/ans-latex-moudle|ans-edrawmath-moudle|marking_|answerIcon|icon_|nav_|logo/i.test(cls)) return true;
    const src = String((im && (im.currentSrc || im.src || im.getAttribute('data-src'))) || '');
    if (!/^https?:\/\//i.test(src)) return true;
    const w = Number(im.naturalWidth || im.width || im.getAttribute('width') || 0);
    const h = Number(im.naturalHeight || im.height || im.getAttribute('height') || 0);
    if (w && h && w <= 26 && h <= 26 && /icon|logo|btn/i.test(src + cls)) return true;
    return false;
  }

  /* 收集这道题在页面里的图片（去重，最多 8 张），并给出带 [图N] 标记的题面副本（题干 + 选项）。
   * 返回 { images:[{id,url}], qImage: 带标记的题面, imagesNote: 给 AI 的说明行 } */
  function collectImages(pair) {
    const el = pair && pair.el;
    const q = (pair && pair.q) || {};
    const opts = q.options || [];
    const list = [];
    const seen = {};
    const optImgs = opts.map(function () { return []; });
    const stemImgs = [];
    /* 解析阶段从 DOM 读出的选项图归属（纯图选项靠它，比按文字反查稳） */
    const urlOwner = {};
    opts.forEach(function (o, i) {
      (o.images || []).forEach(function (im) { if (im && im.url) urlOwner[im.url] = i; });
    });
    if (el) {
      const imgs = Array.from(el.querySelectorAll('img'));
      for (const im of imgs) {
        if (im.closest && im.closest('[data-cxz-ui]')) continue;
        if (isNoiseImg(im)) continue;
        const url = String(im.currentSrc || im.src || im.getAttribute('data-src') || '');
        if (!/^https?:\/\//i.test(url) || seen[url]) continue;
        let idx = (urlOwner[url] !== undefined) ? urlOwner[url] : optionIndexFor(im, el, q);
        if (idx < 0) {
          /* 选项容器里能查到选项文字，但可能是嵌套出来的（例如 img 的 alt = 选项文字） */
          const alt = norm(im.alt || '');
          if (alt) {
            for (let i = 0; i < opts.length; i++) {
              if (A.squeeze(opts[i].text || '') === A.squeeze(alt)) { idx = i; break; }
            }
          }
        }
        seen[url] = true;
        const id = '图' + (list.length + 1);
        list.push({ id: id, url: url });
        if (idx >= 0) optImgs[idx].push(id); else stemImgs.push(id);
      }
    }
    const mark = function (ids) { return ids.length ? ' ' + ids.map(function (x) { return '[' + x + ']'; }).join('') : ''; };
    const qImage = {
      type: q.type,
      stem: norm(q.stem) + mark(stemImgs),
      options: opts.map(function (o, i) {
        const base = norm(o.text) || (optImgs[i].length ? '（见图片）' : '');
        return { key: o.key, text: base + mark(optImgs[i]) };
      })
    };
    const note = list.length
      ? ('【图片说明】本题附带 ' + list.length + ' 张图片，编号 ' + list.map(function (x) { return x.id; }).join('、') +
         '，按编号顺序随本消息一起发送（图1 是第 1 张，以此类推）。题干或选项里的 [图X] 指的就是对应那张图片，请结合图片内容作答。\n\n')
      : '';
    return { images: list, qImage: qImage, imagesNote: note };
  }

  /* 比对用的纯文本：把公式（$...$）与标点空白都去掉。
   * 超星「作业详情」页的公式是 <img class="ans-latex-moudle">，innerText 里读不到，
   * 而题干 stem 里带着 $...$ 公式；不剥公式就永远对不上（会错配到下一题）。 */
  function plainOf(s) {
    return A.normStem(String(s == null ? '' : s).replace(/\$[^$]*\$/g, ' '));
  }

  function scanPairs() {
    if (!X || typeof X.parse !== 'function') return [];
    const data = X.parse();
    const els = X.containers();
    const used = new Set();
    const pairs = [];
    (data.questions || []).forEach(function (q) {
      const key = plainOf(q.stem).slice(0, 16);
      let el = null;
      for (let i = 0; i < els.length; i++) {
        if (used.has(i)) continue;
        const t = A.normStem(els[i].innerText || '');
        if (!key) { el = els[i]; used.add(i); break; }
        if (t.indexOf(key) >= 0) { el = els[i]; used.add(i); break; }
        const tf = X.richText ? plainOf(X.richText(els[i])) : '';
        if (tf && tf.indexOf(key) >= 0) { el = els[i]; used.add(i); break; }
        const hitOpt = (q.options || []).some(function (o) {
          const s = A.squeeze(o.text).slice(0, 10);
          return s && t.indexOf(s) >= 0;
        });
        if (hitOpt) { el = els[i]; used.add(i); break; }
      }
      pairs.push({ q: q, el: el });
    });
    // 兜底：还有没对上的，且剩下没被用掉的元素数量正好一致，就按顺序配对
    const missQ = pairs.filter(function (p) { return !p.el; });
    const freeEl = [];
    for (let i = 0; i < els.length; i++) if (!used.has(i)) freeEl.push(els[i]);
    if (missQ.length && missQ.length === freeEl.length) {
      missQ.forEach(function (p, i) { p.el = freeEl[i]; });
    }
    return pairs;
  }

  function checkedCount(el) {
    if (!el) return 0;
    let n = el.querySelectorAll('.check_answer, .check_answer_dx, [class*="check_answer"]').length;
    n += el.querySelectorAll('input[type=radio]:checked, input[type=checkbox]:checked').length;
    return n;
  }

  function findOptionTarget(el, q, opt) {
    if (!el) return null;
    const key = String(opt.key || '').toUpperCase();
    /* 原生 radio/checkbox */
    const inputs = Array.from(el.querySelectorAll('input[type=radio], input[type=checkbox]'));
    for (const inp of inputs) {
      if (String(inp.value || '').trim().toUpperCase() === key) return inp;
    }
    const want = A.squeeze(opt.text);
    const wantShort = want.slice(0, 12);
    const keyRe = new RegExp('^' + key + '\\s*[.、．:：)）]?\\s*', 'i');
    const narrow = '.answerBg, .answer_p, .option, .optionLi, li, label, .check_answer';
    const wide = '.textDIV, .eidtDiv, span, div, p';
    function pick(sel, allowKeyOnly) {
      let best = null, bestLen = 1e9;
      Array.from(el.querySelectorAll(sel)).forEach(function (c) {
        if (c.closest && c.closest('[data-cxz-ui]')) return;
        const raw = norm(c.innerText);
        const t = A.squeeze(raw);
        if (!t) return;
        let score = -1;
        if (wantShort && t === wantShort) score = 4;
        else if (wantShort && t.indexOf(wantShort) >= 0 && t.length <= want.length + 24) score = 3;
        else if (allowKeyOnly && keyRe.test(raw) && t.length <= Math.max(12, want.length + 24)) score = 2;
        else if (!wantShort && keyRe.test(raw) && t.length <= 12) score = 2;
        if (score <= 0) return;
        const len = raw.length;
        if (!best || score > best.score || (score === best.score && len < bestLen)) {
          best = { node: c, score: score };
          bestLen = len;
        }
      });
      return best;
    }
    let best = pick(narrow, true) || pick(wide, false);
    if (!best) {
      /* 纯图选项：li 里只有字母（甚至字母都没有，只有图）时按选项顺序认领 li */
      const optIdx = (q.options || []).findIndex(function (o) { return String(o.key || '').toUpperCase() === key; });
      if (optIdx >= 0) {
        const uls = el.querySelectorAll('ul.mark_letter, ul.qtDetail, ul.Zy_ulTop, ul.mark_item');
        for (const ul of uls) {
          const lis = Array.from(ul.querySelectorAll('li')).filter(function (n) {
            return norm(n.innerText).length || n.querySelector('img');
          });
          if (lis.length >= 2 && optIdx < lis.length) {
            const li = lis[optIdx];
            const raw = norm(li.innerText || '');
            const km = raw.match(/^([A-H])(?:\s*[.、．:：)）]\s*|\s+|$)/);
            if (!km || km[1] === key) return li;
          }
        }
      }
      return null;
    }
    let node = best.node;
    /* 超星的点击事件常挂在 .answerBg 上 */
    const bg = node.closest ? node.closest('.answerBg') : null;
    if (bg && el.contains(bg)) node = bg;
    else if (node.parentElement && node.parentElement.classList &&
             node.parentElement.classList.contains('answerBg') && el.contains(node.parentElement)) {
      node = node.parentElement;
    }
    return node;
  }

  function clickOption(el, node) {
    if (!node) return false;
    const before = checkedCount(el);
    try { node.click(); } catch (e) { /* 忽略 */ }
    if (checkedCount(el) !== before) return true;
    let p = node.parentElement;
    for (let i = 0; i < 3 && p && p !== el; i++, p = p.parentElement) {
      try { p.click(); } catch (e) { /* 忽略 */ }
      if (checkedCount(el) !== before) return true;
    }
    ['mousedown', 'mouseup', 'click'].forEach(function (t) {
      try { node.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })); } catch (e) { /* 忽略 */ }
    });
    return checkedCount(el) !== before;
  }

  function sleepMs(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* 取消这道题已经选中的选项（多选逐个再点一次取消；单选点新选项时会自动替换） */
  function clearSelections(el) {
    if (!el) return 0;
    const before = checkedCount(el);
    const own = function (n) { return n && n.closest && n.closest('[data-cxz-ui]'); };
    Array.from(el.querySelectorAll('input[type=checkbox]:checked, input[type=radio]:checked')).forEach(function (inp) {
      if (own(inp)) return;
      if (inp.type === 'checkbox') { try { inp.click(); } catch (e) { /* 忽略 */ } }
    });
    const picked = Array.from(el.querySelectorAll('[class*="check_answer_dx"], .check_answer')).filter(function (n) {
      return !own(n) && /check_answer/.test(String(n.className || ''));
    });
    const targets = [];
    picked.forEach(function (n) {
      const t = (n.closest && n.closest('.answerBg, .answer_p, li, label, .option, .optionLi')) || n;
      if (!own(t) && targets.indexOf(t) < 0) targets.push(t);
    });
    targets.forEach(function (t) { try { t.click(); } catch (e) { /* 忽略 */ } });
    picked.forEach(function (n) { if (!own(n)) { try { n.click(); } catch (e) { /* 忽略 */ } } });
    return Math.max(0, before - checkedCount(el));
  }

  function setNativeValue(field, value) {
    const tag = field.tagName;
    if (tag === 'INPUT') {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(field, value);
    } else if (tag === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(field, value);
    } else {
      field.textContent = value;
    }
    try { field.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { /* 忽略 */ }
    try { field.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* 忽略 */ }
    try { field.dispatchEvent(new Event('blur', { bubbles: true })); } catch (e) { /* 忽略 */ }
  }

  function fillTexts(el, q, texts) {
    if (!el) return false;
    const vals = (texts || []).map(function (t) { return String(t == null ? '' : t); }).filter(Boolean);
    if (!vals.length) return false;
    const fields = Array.from(el.querySelectorAll('textarea, input[type=text], input[type=""], input:not([type]), [contenteditable="true"], .eidtDiv'))
      .filter(function (f) { return !f.disabled && !f.readOnly && f.offsetParent !== null && !(f.closest && f.closest('[data-cxz-ui]')); });
    let done = 0;
    if (fields.length) {
      fields.forEach(function (f, i) {
        if (i >= vals.length) return;
        setNativeValue(f, vals[i]);
        done++;
      });
      if (done) return true;
    }
    /* 编辑器 iframe（UEditor / 超星富文本） */
    const frames = Array.from(el.querySelectorAll('iframe'));
    for (const fr of frames) {
      try {
        const doc = fr.contentDocument;
        if (!doc || !doc.body) continue;
        doc.body.innerHTML = '<p>' + esc(vals.join('\n')).replace(/\n/g, '</p><p>') + '</p>';
        doc.body.dispatchEvent(new Event('input', { bubbles: true }));
        /* 保存按钮（超星 saveQuestion / 保存答案） */
        const saveBtn = doc.querySelector('[onclick*="saveQuestion"], [onclick*="saveAnswer"]') ||
          el.querySelector('[onclick*="saveQuestion"], [onclick*="saveAnswer"]');
        if (saveBtn) { try { saveBtn.click(); } catch (e) { /* 忽略 */ } }
        return true;
      } catch (e) { /* 跨域 iframe，跳过 */ }
    }
    const ce = el.querySelector('[contenteditable="true"]');
    if (ce) return false;
    return false;
  }

  function fillQuestion(pair, ans, opts) {
    const el = pair.el, q = pair.q;
    if (!el) return { ok: false, error: '找不到这道题在页面里的位置' };
    opts = opts || {};
    if (opts.clear !== false && ans.keys) clearSelections(el);
    if (ans.keys) {
      const keys = String(ans.keys).toUpperCase().split('').filter(Boolean);
      let ok = 0, miss = [];
      keys.forEach(function (k) {
        const opt = (q.options || []).find(function (o) { return String(o.key).toUpperCase() === k; });
        if (!opt) { miss.push(k); return; }
        const target = findOptionTarget(el, q, opt);
        if (target && clickOption(el, target)) ok++;
        else if (target) ok++;           /* 已勾 / 找不到反馈类名：算点过了 */
        else miss.push(k);
      });
      if (ok > 0) return { ok: true, error: miss.length ? ('没找到选项 ' + miss.join('、')) : '' };
      return { ok: false, error: '没找到选项：' + keys.join('、') };
    }
    if (ans.texts && ans.texts.length) {
      const ok = fillTexts(el, q, ans.texts);
      return { ok: ok, error: ok ? '' : '没找到可填的输入框' };
    }
    return { ok: false, error: '答案为空' };
  }

  function findSubmitButton() {
    const re = /^(提\s*交|交\s*卷|提交答案|提交作业|保存并提交|提交试卷|提交考试|交卷并查看结果)$/;
    const cands = Array.from(document.querySelectorAll('button, a, input[type=button], input[type=submit], div[onclick], span[onclick]'));
    for (const c of cands) {
      const t = norm(c.innerText || c.value || '');
      if (t && re.test(t) && c.offsetParent !== null) return c;
    }
    return null;
  }

  /* ---------------- 渲染 ---------------- */

  function paint() {
    const sr = shadowRoot();
    if (!sr) return;
    const list = sr.querySelector('[data-ref="svList"]');
    const msg = sr.querySelector('[data-ref="svMsg"]');
    const info = sr.querySelector('[data-ref="svInfo"]');
    if (info) info.textContent = view.info || '';
    if (msg) msg.textContent = view.msg || '';
    if (!list) return;
    if (!view.results.length) { list.innerHTML = '<div class="tl">还没有答题结果。点「开始自动答题」。</div>'; return; }
    list.innerHTML = view.results.map(function (r) {
      const cls = r.filled ? 'ok' : 'err';
      return '<div class="qrow">' +
        '<span class="qi">' + esc(r.no) + '</span>' +
        '<span class="qt" title="' + esc(r.stem) + '">' + esc(r.stem) + ' → <b>' + esc(r.answer || '—') + '</b></span>' +
        '<span class="fs ' + cls + '">' + esc(r.filled ? '已填' : (r.error || '未填')) + '</span>' +
        '<span class="fs">' + esc(r.source || '') + '</span>' +
        '</div>';
    }).join('');
  }

  /* ---------------- 主流程 ---------------- */

  async function solve() {
    if (running) return;
    running = true;
    stopFlag = false;
    view.results = [];
    const sr = shadowRoot();
    const modeBtn = sr ? sr.querySelector('[data-smode].on') : null;
    const mode = modeBtn ? modeBtn.dataset.smode : (view.mode || 'bank-ai');
    const autoChk = sr ? sr.querySelector('[data-ref="svAuto"]') : null;
    const autoSubmit = !!(autoChk && autoChk.checked);
    const explainOn = (await storageGet('cxzStudyExplain', true)) !== false;
    const autoClear = (await storageGet('cxzAutoClear', true)) !== false;
    const U = window.__CXZ_ANS_UI;
    const STU = window.CXZ_STUDY;

    const ai = await storageGet('cxzAI', null);
    const banksRaw = await storageGet('cxzBanks', []);
    const banks = (banksRaw || []).filter(function (b) { return b && Array.isArray(b.items); });
    const bankCount = banks.reduce(function (a, b) { return a + b.items.length; }, 0);
    const aiOn = !!(ai && (ai.vendor === 'haut' ? (ai.hautUser && ai.hautPass) : (ai.baseUrl && ai.model)));
    const useAI = mode !== 'bank';
    if (useAI && !aiOn) {
      view.msg = '没配 AI 通道：到工具栏弹窗填「工大AI」学号密码，或 OpenAI 兼容接口，再点开始。';
      view.results = [];
      paint();
      running = false;
      return;
    }
    if (mode !== 'ai-ai' && !bankCount && !aiOn) {
      view.msg = '题库是空的，也没配 AI 通道。';
      paint();
      running = false;
      return;
    }

    const pairs = scanPairs();
    view.info = '识别到 ' + pairs.length + ' 题 · 题库 ' + bankCount + ' 题 · AI ' + (aiOn ? (ai.vendor === 'haut' ? '工大AI' : 'OpenAI兼容') : '未配置');
    view.msg = '开始答题（' + (mode === 'bank-ai' ? '题库+AI复核' : mode === 'ai-ai' ? '纯AI+AI复核' : '仅题库') + '）…';
    paint();

    for (let i = 0; i < pairs.length; i++) {
      if (stopFlag) break;
      const pair = pairs[i], q = pair.q;
      const no = q.no || (i + 1);
      view.msg = '正在处理第 ' + no + ' / ' + pairs.length + ' 题…';
      paint();
      if (U && U.setProgress) U.setProgress(i, pairs.length, '正在答题');
      const rec = { no: no, stem: norm(q.stem).slice(0, 36) || ('第 ' + no + ' 题'), answer: '', source: '', filled: false, error: '' };
      try {
        const imgInfo = collectImages(pair);
        const qAsk = imgInfo.images.length ? imgInfo.qImage : q;
        const askPrefix = imgInfo.imagesNote || '';
        let ans = null;
        let src = '';
        const bank = mode !== 'ai-ai' ? A.matchBank(q, banks) : null;
        if (bank) {
          ans = A.bankAnswer(bank.item, q);
          if (A.hasAnswer(ans)) src = '题库「' + bank.bankName + '」';
          else ans = null;
        }
        if (!ans) {
          if (!aiOn) { rec.error = '题库未命中'; rec.source = '仅题库'; view.results.push(rec); paint(); continue; }
          const r1 = await askAI(askPrefix + A.buildAnswerPrompt(qAsk), imgInfo.images);
          if (!r1 || !r1.ok) throw new Error((r1 && r1.error) || 'AI 作答失败');
          ans = A.aiAnswerFrom(r1.text, q);
          if (!ans) throw new Error('AI 作答没给出可用答案');
          src = (mode === 'ai-ai' ? 'AI作答' : 'AI作答(题库未命中)');
        }
        if (useAI) {
          const cand = A.answerTextOf(ans);
          const rv = await askAI(askPrefix + A.buildReviewPrompt(qAsk, cand), imgInfo.images);
          if (rv && rv.ok) {
            const rvx = A.reviewFrom(rv.text, q);
            if (rvx.verdict === 'fix' && rvx.answer && !A.sameAnswer(rvx.answer, ans)) {
              ans = rvx.answer;
              src += ' → AI纠正';
            } else if (rvx.verdict === 'ok' || (rvx.answer && A.sameAnswer(rvx.answer, ans))) {
              src += ' · AI复核✓';
            } else {
              src += ' · AI复核:' + (rvx.reason || '未表态');
            }
          } else {
            src += ' · 复核失败';
          }
        } else {
          src += '（未复核）';
        }
        if (imgInfo.images.length) src += ' · 带图' + imgInfo.images.length + '张';
        rec.answer = A.displayOf(ans);
        rec.source = src;
        const f = fillQuestion(pair, ans, { clear: autoClear });
        rec.filled = f.ok;
        rec.error = f.error || '';
        let explanation = '', topic = '';
        if (explainOn && STU && typeof STU.buildExplainPrompt === 'function') {
          try {
            const r2 = await askAI(askPrefix + STU.buildExplainPrompt(qAsk, A.answerTextOf(ans)), imgInfo.images);
            if (r2 && r2.ok) {
              const ex = STU.explainFrom(r2.text);
              explanation = ex.explanation || '';
              topic = ex.topic || '';
            }
          } catch (e) { /* 解析失败不影响答案 */ }
        }
        const SU = window.__CXZ_STUDY_UI;
        if (SU && SU.setResult) {
          SU.setResult(pair, {
            answerObj: ans, answerText: A.answerTextOf(ans), explanation: explanation, topic: topic,
            filled: f.ok, ansMsg: f.ok ? '' : (f.error || ''), explainOn: explainOn
          });
        }
      } catch (e) {
        rec.error = (e && e.message) ? e.message : String(e);
        rec.source = rec.source || '';
      }
      view.results.push(rec);
      if (U && U.setProgress) U.setProgress(i + 1, pairs.length, '正在答题');
      paint();
    }
    view.msg = stopFlag ? ('已停止，已处理 ' + view.results.length + ' 题') : ('答题完成：' + view.results.filter(function (r) { return r.filled; }).length + ' / ' + pairs.length + ' 已填');
    paint();
    if (U && U.setProgress) U.setProgress(0, 0);
    running = false;
    if (!stopFlag && autoSubmit && pairs.length > 0 &&
        view.results.filter(function (r) { return r.filled; }).length === pairs.length) {
      submitPaper();
    }
  }

  function findConfirmButton(exclude) {
    const re = /^(确\s*定|确\s*认|确\s*认提\s*交|确\s*定提\s*交|是|是的|好|好的|OK|ok)$/;
    const cands = Array.from(document.querySelectorAll('button, a, input[type=button], input[type=submit], div[onclick], span[onclick], .layui-layer-btn0, .el-button--primary'));
    let pick = null;
    for (const c of cands) {
      if (c === exclude) continue;
      if (c.closest && c.closest('#__cxz_ans_host')) continue;
      const t = norm(c.innerText || c.value || '');
      if (!t || !re.test(t)) continue;
      if (c.offsetParent === null) continue;
      const r = c.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      pick = c;
    }
    return pick;
  }

  async function submitPaper() {
    const btn = findSubmitButton();
    if (!btn) { view.msg = '没找到「提交 / 交卷」按钮，请在页面上手动提交。'; paint(); return false; }
    const label = norm(btn.innerText || btn.value || '提交');
    btn.click();
    view.msg = '已点「' + label + '」，正在自动确认弹窗…';
    paint();
    let confirmed = 0;
    for (let round = 0; round < 3; round++) {
      let hit = null;
      for (let i = 0; i < 12 && !hit; i++) {
        await sleepMs(350);
        hit = findConfirmButton(btn);
      }
      if (!hit) break;
      try { hit.click(); } catch (e) { /* 忽略 */ }
      confirmed++;
      view.msg = '已点「' + label + '」并自动确认弹窗' + (confirmed > 1 ? ' ×' + confirmed : '') + '。';
      paint();
      await sleepMs(600);
    }
    if (!confirmed) {
      view.msg = '已点「' + label + '」，没发现确认弹窗，请手动看一眼。';
      paint();
    }
    return true;
  }

  function bindUI() {
    const sr = shadowRoot();
    if (!sr) return;
    const modeBtns = sr.querySelectorAll('[data-smode]');
    modeBtns.forEach(function (b) {
      b.onclick = function () {
        modeBtns.forEach(function (x) { x.classList.toggle('on', x === b); });
        view.mode = b.dataset.smode;
        const tip = sr.querySelector('[data-ref="svTip"]');
        if (tip) tip.textContent = b.dataset.smode === 'ai-ai'
          ? '每题先让 AI 作答，再让 AI 复核自己（复核与原答案不一致就用复核答案）。'
          : b.dataset.smode === 'bank'
            ? '只查导进来的题库，不调用 AI。'
            : '先查题库，命中后交 AI 复核；没命中由 AI 作答再复核。';
      };
    });
    const scanBtn = sr.querySelector('[data-ref="svScanBtn"]');
    if (scanBtn) scanBtn.onclick = async function () {
      const pairs = scanPairs();
      const banksRaw = await storageGet('cxzBanks', []);
      const n = (banksRaw || []).reduce(function (a, b) { return a + ((b && b.items) ? b.items.length : 0); }, 0);
      view.info = '识别到 ' + pairs.length + ' 题 · 题库 ' + n + ' 题';
      view.results = pairs.map(function (p) { return { no: p.q.no, stem: norm(p.q.stem).slice(0, 36), answer: '', source: '', filled: false, error: '未答' }; });
      view.msg = '已扫描 ' + pairs.length + ' 题。';
      paint();
    };
    const runBtn = sr.querySelector('[data-ref="svRunBtn"]');
    if (runBtn) runBtn.onclick = function () { solve(); };
    const stopBtn = sr.querySelector('[data-ref="svStopBtn"]');
    if (stopBtn) stopBtn.onclick = function () { stopFlag = true; view.msg = '正在停止（当前题答完即停）…'; paint(); };
    const subBtn = sr.querySelector('[data-ref="svSubmitBtn"]');
    if (subBtn) subBtn.onclick = function () { submitPaper(); };
    const expChk = sr.querySelector('[data-ref="svExplain"]');
    if (expChk) expChk.onchange = function () {
      try { chrome.storage.local.set({ cxzStudyExplain: !!expChk.checked }); } catch (e) { /* 忽略 */ }
      if (window.__CXZ_STUDY_UI && window.__CXZ_STUDY_UI.applyExplain) window.__CXZ_STUDY_UI.applyExplain();
    };
    const selChk = sr.querySelector('[data-ref="svAutoSelect"]');
    if (selChk) selChk.onchange = function () {
      try { chrome.storage.local.set({ cxzAutoSelect: !!selChk.checked }); } catch (e) { /* 忽略 */ }
    };
    const clrChk = sr.querySelector('[data-ref="svAutoClear"]');
    if (clrChk) clrChk.onchange = function () {
      try { chrome.storage.local.set({ cxzAutoClear: !!clrChk.checked }); } catch (e) { /* 忽略 */ }
    };
    const chkBtn = sr.querySelector('[data-ref="svCheckBtn"]');
    if (chkBtn) chkBtn.onclick = function () {
      if (window.__CXZ_STUDY_UI && window.__CXZ_STUDY_UI.checkAll) window.__CXZ_STUDY_UI.checkAll();
    };
    paint();
  }

  window.__CXZ_SOLVER = {
    bindUI: bindUI, solve: solve, submit: submitPaper,
    scanPairs: scanPairs, fillQuestion: fillQuestion, clearSelections: clearSelections,
    collectImages: collectImages,
    getResults: function () { return view.results.slice(); }
  };
})();
