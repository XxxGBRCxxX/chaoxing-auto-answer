/* 学习通学习助手 · 内容脚本入口：挂悬浮球 / Alt+A 开关面板 / 每题学习面板 / 角标显示题目数 */
(function () {
  'use strict';

  function ready(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }

  function scanCount() {
    try {
      var X = window.CXZ_EXTRACT;
      if (!X || typeof X.parse !== 'function') return 0;
      var d = X.parse();
      return (d && d.questions) ? d.questions.length : 0;
    } catch (e) { return 0; }
  }

  var studyObserver = null;
  var studyTimer = 0;

  function findHost() {
    var U = window.__CXZ_ANS_UI;
    if (U && typeof U.hostEl === 'function') { try { return U.hostEl(); } catch (e) { /* 忽略 */ } }
    return document.getElementById('__cxz_ans_host');
  }

  function syncExplainCheck() {
    try {
      chrome.storage.local.get({ cxzStudyExplain: true, cxzAutoSelect: true, cxzAutoClear: true }, function (c) {
        var host = findHost();
        var sr = host && host.shadowRoot;
        if (!sr) return;
        var chk = sr.querySelector('[data-ref="svExplain"]');
        if (chk) chk.checked = !(c && c.cxzStudyExplain === false);
        var sel = sr.querySelector('[data-ref="svAutoSelect"]');
        if (sel) sel.checked = !(c && c.cxzAutoSelect === false);
        var clr = sr.querySelector('[data-ref="svAutoClear"]');
        if (clr) clr.checked = !(c && c.cxzAutoClear === false);
      });
    } catch (e) { /* 忽略 */ }
  }

  function refreshStudy() {
    var St = window.__CXZ_STUDY_UI;
    if (!St || typeof St.refresh !== 'function') return;
    try {
      St.refresh();
      var n = scanCount();
      /* 题目可能是后加载的：有题了就把面板按钮交给本帧（bindUI 自己判 0 题不绑） */
      if (n > 0) {
        var S = window.__CXZ_SOLVER;
        if (S && typeof S.bindUI === 'function') S.bindUI();
      }
      var U = window.__CXZ_ANS_UI;
      if (U && n > 0) U.setBadge(n);
    } catch (e) { /* 忽略 */ }
  }

  function watchStudy() {
    if (studyObserver || typeof MutationObserver !== 'function') { refreshStudy(); return; }
    var root = document.body || document.documentElement;
    if (!root) return;
    studyObserver = new MutationObserver(function () {
      if (studyTimer) return;
      studyTimer = setTimeout(function () {
        studyTimer = 0;
        refreshStudy();
      }, 350);
    });
    studyObserver.observe(root, { childList: true, subtree: true });
  }

  function mountAll() {
    var U = window.__CXZ_ANS_UI;
    var S = window.__CXZ_SOLVER;
    if (!U) return;
    U.mount();
    if (S && typeof S.bindUI === 'function') S.bindUI();
    syncExplainCheck();
    refreshStudy();
    watchStudy();
    var n = scanCount();
    if (n > 0) {
      U.setBadge(n);
      U.toast('发现 ' + n + ' 题');
    }
  }

  function isTopFrame() {
    try { return window.top === window; } catch (e) { return true; }
  }

  /* 非顶层帧（章节自测内嵌页）：脚本跑时题目还没出来（异步渲染 / 切换章节不刷新页面），
     等题目出现再把本帧激活；顶层帧一律激活。 */
  function watchForQuestions() {
    if (typeof MutationObserver !== 'function') return;
    var root = document.body || document.documentElement;
    if (!root) return;
    var timer = 0;
    var obs = new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = 0;
        if (scanCount() > 0) {
          try { obs.disconnect(); } catch (e) { /* 忽略 */ }
          start();
        }
      }, 350);
    });
    obs.observe(root, { childList: true, subtree: true });
  }

  function start() {
    try {
      chrome.storage.local.get({ cxzAnsAutoShow: true }, function (c) {
        if (c && c.cxzAnsAutoShow === false) return;
        mountAll();
      });
    } catch (e) {
      mountAll();
    }
  }

  ready(function () {
    if (/passport|sso|login/i.test(location.pathname + location.search)) return;
    /* all_frames：章节自测的题目在子帧里。没有题的子帧一律不挂（顶层无题页也不挂，
       等有题的子帧把宿主挂到顶层文档后，顶层脚本照样能开关同一块面板）。 */
    if (isTopFrame() || scanCount() > 0) { start(); return; }
    watchForQuestions();
  });

  function hasPanel() {
    var U = window.__CXZ_ANS_UI;
    if (!U) return false;
    try { return typeof U.hasHost === 'function' ? !!U.hasHost() : !!document.getElementById('__cxz_ans_host'); } catch (e) { return false; }
  }

  document.addEventListener('keydown', function (e) {
    if (e.altKey && (e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      var U = window.__CXZ_ANS_UI;
      if (!U || !hasPanel()) return;
      U.toggle();
      if (U.isOpen()) {
        var S = window.__CXZ_SOLVER;
        if (S && typeof S.bindUI === 'function') S.bindUI();
        syncExplainCheck();
        refreshStudy();
      }
    }
  }, true);

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (msg && msg.type === 'CXZ_STUDY_EXPLAIN') {
      syncExplainCheck();
      refreshStudy();
      reply({ ok: true });
      return;
    }
    if (!msg || msg.type !== 'CXZ_ANS_TOGGLE') return;
    var U = window.__CXZ_ANS_UI;
    if (!U) { reply({ ok: false, error: '页面还没加载好，刷新页面重试' }); return; }
    if (!hasPanel()) { reply({ ok: false, error: '当前页面没有答题面板（先进作业 / 章节自测页，或刷新一下页面）' }); return; }
    var open = U.toggle();
    if (open) {
      var S = window.__CXZ_SOLVER;
      if (S && typeof S.bindUI === 'function') S.bindUI();
      syncExplainCheck();
      refreshStudy();
    }
    reply({ ok: true, open: open });
  });
})();
