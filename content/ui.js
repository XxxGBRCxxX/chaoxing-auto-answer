/* 超星自动答题 · 页面悬浮球 + 答题面板（Shadow DOM，独立于宿主页样式）
 * 宿主 id = __cxz_ans_host；面板里的控件用 data-ref 暴露给 solver.js：
 *   svInfo svMsg svList svTip svScanBtn svRunBtn svStopBtn svSubmitBtn svAuto
 *   三颗模式按钮 [data-smode] = bank-ai / ai-ai / bank
 */
(function () {
  'use strict';

  var HOST_ID = '__cxz_ans_host';
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box}',
    '.fab{position:fixed;right:18px;bottom:96px;width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,#2563eb,#1d4ed8);',
    'color:#fff;display:flex;align-items:center;justify-content:center;font:700 20px/1 system-ui,"Microsoft YaHei",sans-serif;',
    'cursor:pointer;box-shadow:0 6px 18px rgba(37,99,235,.45);z-index:2147483000;user-select:none;border:2px solid rgba(255,255,255,.85)}',
    '.fab:hover{transform:scale(1.06)}',
    '.fab .badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#ef4444;color:#fff;',
    'font:700 11px/20px system-ui,sans-serif;text-align:center;display:none}',
    '.fab .badge.on{display:block}',
    '.panel{position:fixed;right:18px;bottom:158px;width:420px;max-width:calc(100vw - 24px);max-height:calc(100vh - 180px);',
    'display:none;flex-direction:column;background:#fff;color:#111827;border-radius:14px;box-shadow:0 18px 50px rgba(15,23,42,.35);',
    'z-index:2147483000;font:13px/1.5 system-ui,"Microsoft YaHei",sans-serif;overflow:hidden;border:1px solid #e5e7eb}',
    '.panel.open{display:flex}',
    '.hd{display:flex;align-items:center;gap:8px;padding:10px 12px;background:linear-gradient(135deg,#1e3a8a,#2563eb);color:#fff}',
    '.hd .t{flex:1;font-weight:700;font-size:14px}',
    '.hd button{background:rgba(255,255,255,.18);border:0;color:#fff;width:26px;height:26px;border-radius:7px;cursor:pointer;font-size:14px;line-height:1}',
    '.hd button:hover{background:rgba(255,255,255,.32)}',
    '.bd{padding:10px 12px;display:flex;flex-direction:column;gap:8px;overflow:auto}',
    '.row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
    '.smode{flex:1;min-width:96px;padding:6px 4px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;border-radius:8px;',
    'cursor:pointer;font:600 12px/1.2 system-ui,sans-serif}',
    '.smode.on{background:#2563eb;border-color:#2563eb;color:#fff}',
    '.tip{color:#64748b;font-size:11.5px;min-height:16px}',
    '.info{color:#1d4ed8;font-size:12px;font-weight:600}',
    '.btns{display:flex;gap:6px;flex-wrap:wrap}',
    '.btn{padding:7px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#1e293b;cursor:pointer;',
    'font:600 12.5px/1.2 system-ui,sans-serif}',
    '.btn:hover{background:#f1f5f9}',
    '.btn.pri{background:#2563eb;border-color:#2563eb;color:#fff}',
    '.btn.pri:hover{background:#1d4ed8}',
    '.btn.dan{background:#fff;border-color:#fca5a5;color:#b91c1c}',
    '.btn.dan:hover{background:#fef2f2}',
    '.msg{color:#334155;font-size:12px;background:#f1f5f9;border-radius:8px;padding:6px 8px;min-height:26px;word-break:break-word}',
    '.list{display:flex;flex-direction:column;gap:4px;max-height:230px;overflow:auto}',
    '.tl{color:#94a3b8;font-size:12px;padding:6px 2px}',
    '.qrow{display:flex;align-items:flex-start;gap:6px;padding:5px 6px;border-radius:8px;background:#f8fafc;border:1px solid #eef2f7;font-size:12px}',
    '.qi{flex:0 0 auto;min-width:20px;height:20px;padding:0 4px;border-radius:6px;background:#e0e7ff;color:#3730a3;font-weight:700;',
    'text-align:center;line-height:20px}',
    '.qt{flex:1;min-width:0;word-break:break-word;color:#1e293b}',
    '.qt b{color:#1d4ed8}',
    '.fs{flex:0 0 auto;font-size:11px;color:#64748b;white-space:nowrap}',
    '.fs.ok{color:#15803d;font-weight:600}',
    '.fs.err{color:#b91c1c}',
    '.chk{display:flex;align-items:center;gap:5px;color:#334155;font-size:12px;cursor:pointer;user-select:none}',
    '.chk input{accent-color:#2563eb}',
    '.prog{display:none;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;background:#eff6ff;border:1px solid #bfdbfe}',
    '.prog.on{display:flex}',
    '.prog .bar{flex:1;height:6px;border-radius:3px;background:#dbeafe;overflow:hidden}',
    '.prog .bar i{display:block;height:100%;width:0;background:#2563eb;border-radius:3px;transition:width .2s}',
    '.prog .pt{font:600 11.5px/1.2 system-ui,sans-serif;color:#1d4ed8;white-space:nowrap}'
  ].join('');

  var HTML =
    '<div class="fab" data-ref="fab" title="学习通学习助手（Alt+A 开关面板）">✍<span class="badge" data-ref="badge">0</span></div>' +
    '<div class="panel" data-ref="panel">' +
      '<div class="hd"><span class="t">学习通学习助手</span>' +
        '<button data-ref="min" title="收起">—</button><button data-ref="close" title="关闭">×</button></div>' +
      '<div class="bd">' +
        '<div class="row">' +
          '<button class="smode on" data-smode="bank-ai">题库+AI复核</button>' +
          '<button class="smode" data-smode="ai-ai">纯AI+AI复核</button>' +
          '<button class="smode" data-smode="bank">仅题库</button>' +
        '</div>' +
        '<div class="tip" data-ref="svTip">先查题库，命中后交 AI 复核；没命中由 AI 作答再复核。图片题的图会随题一起发给 AI。</div>' +
        '<label class="chk"><input type="checkbox" data-ref="svExplain" checked>自动解析：答完自动生成该题解析（放在 AI 答案下方）</label>' +
        '<label class="chk"><input type="checkbox" data-ref="svAutoSelect" checked>自动选择正确选项（AI答题后自动点选页面）</label>' +
        '<label class="chk"><input type="checkbox" data-ref="svAutoClear" checked>自动清除已选的选项（再作答前先取消原已选）</label>' +
        '<label class="chk"><input type="checkbox" data-ref="svAuto">答完所有题后自动点「提交 / 交卷」，并自动点确认弹窗</label>' +
        '<div class="info" data-ref="svInfo"></div>' +
        '<div class="prog" data-ref="svProg"><div class="bar"><i data-ref="svProgBar"></i></div><span class="pt" data-ref="svProgT"></span></div>' +
        '<div class="btns">' +
          '<button class="btn" data-ref="svScanBtn">扫描题目</button>' +
          '<button class="btn pri" data-ref="svRunBtn">开始自动答题</button>' +
          '<button class="btn" data-ref="svStopBtn">停止</button>' +
          '<button class="btn" data-ref="svCheckBtn">检查整页已做题</button>' +
          '<button class="btn dan" data-ref="svSubmitBtn">提交试卷</button>' +
        '</div>' +
        '<div class="msg" data-ref="svMsg"></div>' +
        '<div class="list" data-ref="svList"><div class="tl">还没有答题结果。点「开始自动答题」。</div></div>' +
      '</div>' +
    '</div>';

  function ensureHost() {
    var host = document.getElementById(HOST_ID);
    if (host) return host;
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.all = 'initial';
    var sr = host.attachShadow({ mode: 'open' });
    var st = document.createElement('style');
    st.textContent = CSS;
    sr.appendChild(st);
    var wrap = document.createElement('div');
    wrap.innerHTML = HTML;
    sr.appendChild(wrap);
    (document.body || document.documentElement).appendChild(host);
    return host;
  }

  function toggle(force) {
    var host = ensureHost();
    var sr = host.shadowRoot;
    var panel = sr.querySelector('[data-ref="panel"]');
    var fab = sr.querySelector('[data-ref="fab"]');
    var open = (force !== undefined) ? !!force : !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    fab.style.display = open ? 'none' : 'flex';
    return open;
  }

  function show() { return toggle(true); }
  function hide() { return toggle(false); }

  function toast(text) {
    var host = ensureHost();
    var sr = host.shadowRoot;
    var fab = sr.querySelector('[data-ref="fab"]');
    if (fab) { fab.style.display = 'flex'; }
  }

  var lastCount = 0;
  var progActive = false;

  function setBadge(n) {
    lastCount = Number(n) || 0;
    if (progActive) return;
    var host = ensureHost();
    var sr = host.shadowRoot;
    var b = sr.querySelector('[data-ref="badge"]');
    if (!b) return;
    b.textContent = String(lastCount);
    b.classList.toggle('on', lastCount > 0);
  }

  function setProgress(done, total, text) {
    var host = ensureHost();
    var sr = host.shadowRoot;
    var box = sr.querySelector('[data-ref="svProg"]');
    var bar = sr.querySelector('[data-ref="svProgBar"]');
    var t = sr.querySelector('[data-ref="svProgT"]');
    var b = sr.querySelector('[data-ref="badge"]');
    if (!box) return;
    if (!total || total <= 0) {
      progActive = false;
      box.classList.remove('on');
      if (bar) bar.style.width = '0%';
      if (t) t.textContent = '';
      if (b) { b.textContent = String(lastCount); b.classList.toggle('on', lastCount > 0); }
      return;
    }
    progActive = true;
    box.classList.add('on');
    var d = Math.max(0, Math.min(total, Number(done) || 0));
    var pct = Math.round((d / total) * 100);
    if (bar) bar.style.width = pct + '%';
    if (t) t.textContent = (text ? text + ' · ' : '') + d + ' / ' + total + '（' + pct + '%）';
    if (b) { b.textContent = d + '/' + total; b.classList.add('on'); }
  }

  var refs = null;
  function mount() {
    var host = ensureHost();
    var sr = host.shadowRoot;
    refs = sr;
    sr.querySelector('[data-ref="fab"]').addEventListener('click', function () { toggle(true); });
    sr.querySelector('[data-ref="min"]').addEventListener('click', function () { toggle(false); });
    sr.querySelector('[data-ref="close"]').addEventListener('click', function () { toggle(false); });
    return sr;
  }

  window.__CXZ_ANS_UI = {
    mount: mount, toggle: toggle, show: show, hide: hide,
    toast: toast, setBadge: setBadge, setProgress: setProgress,
    setMsg: function (t) {
      var h = document.getElementById(HOST_ID);
      if (!h || !h.shadowRoot) return;
      var m = h.shadowRoot.querySelector('[data-ref="svMsg"]');
      if (m) m.textContent = String(t == null ? '' : t);
    },
    isOpen: function () {
      var h = document.getElementById(HOST_ID);
      if (!h) return false;
      var p = h.shadowRoot.querySelector('[data-ref="panel"]');
      return !!(p && p.classList.contains('open'));
    }
  };
})();
