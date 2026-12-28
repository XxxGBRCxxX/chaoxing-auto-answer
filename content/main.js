/* 超星自动答题 · 内容脚本入口：挂悬浮球 / Alt+A 开关面板 / 角标显示题目数 */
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

  function mountAll() {
    var U = window.__CXZ_ANS_UI;
    var S = window.__CXZ_SOLVER;
    if (!U) return;
    U.mount();
    if (S && typeof S.bindUI === 'function') S.bindUI();
    var n = scanCount();
    if (n > 0) {
      U.setBadge(n);
      U.toast('发现 ' + n + ' 题');
    }
  }

  ready(function () {
    if (/passport|sso|login/i.test(location.pathname + location.search)) return;
    try {
      chrome.storage.local.get({ cxzAnsAutoShow: true }, function (c) {
        if (c && c.cxzAnsAutoShow === false) return;
        mountAll();
      });
    } catch (e) {
      mountAll();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.altKey && (e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      var U = window.__CXZ_ANS_UI;
      if (!U) return;
      U.toggle();
      if (U.isOpen()) {
        var S = window.__CXZ_SOLVER;
        if (S && typeof S.bindUI === 'function') S.bindUI();
      }
    }
  }, true);

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (!msg || msg.type !== 'CXZ_ANS_TOGGLE') return;
    var U = window.__CXZ_ANS_UI;
    if (!U) { reply({ ok: false, error: '页面还没加载好，刷新页面重试' }); return; }
    var open = U.toggle();
    if (open) {
      var S = window.__CXZ_SOLVER;
      if (S && typeof S.bindUI === 'function') S.bindUI();
    }
    reply({ ok: true, open: open });
  });
})();
