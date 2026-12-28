/* 学习通学习助手 · 工具栏弹窗：AI 通道（工大AI / OpenAI 兼容）、题库导入、页面开关 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- AI 通道 ---------------- */

  function aiCollect() {
    const vendor = $('aiVendor').value === 'haut' ? 'haut' : 'openai';
    if (vendor === 'haut') {
      return {
        vendor: 'haut',
        hautUser: $('hautUser').value.trim(),
        hautPass: $('hautPass').value,
        hautAppCode: $('hautAppCode').value.trim()
      };
    }
    return {
      vendor: 'openai',
      baseUrl: $('baseUrl').value.trim(),
      model: $('model').value.trim(),
      apiKey: $('apiKey').value.trim()
    };
  }

  function aiConfigured(cfg) {
    if (!cfg) return false;
    if (cfg.vendor === 'haut') return !!(cfg.hautUser && cfg.hautPass);
    return !!(cfg.baseUrl && cfg.model);
  }

  function aiBadge(cfg) {
    const b = $('aiBadge');
    if (aiConfigured(cfg)) {
      b.className = 'badge ok';
      b.textContent = cfg.vendor === 'haut' ? '工大AI' : 'OpenAI兼容';
    } else {
      b.className = 'badge warn';
      b.textContent = '未配置';
    }
  }

  function syncBoxes() {
    const v = $('aiVendor').value;
    $('hautBox').classList.toggle('hid', v !== 'haut');
    $('oaiBox').classList.toggle('hid', v === 'haut');
  }

  function aiLoad() {
    chrome.storage.local.get({ cxzAI: {} }, (c) => {
      const cfg = c.cxzAI || {};
      $('aiVendor').value = cfg.vendor === 'haut' ? 'haut' : 'openai';
      $('hautUser').value = cfg.hautUser || '';
      $('hautPass').value = cfg.hautPass || '';
      $('hautAppCode').value = cfg.hautAppCode || '';
      $('baseUrl').value = cfg.baseUrl || '';
      $('model').value = cfg.model || '';
      $('apiKey').value = cfg.apiKey || '';
      syncBoxes();
      aiBadge(cfg);
    });
  }

  $('aiVendor').onchange = syncBoxes;

  $('aiSave').onclick = function () {
    const cfg = aiCollect();
    chrome.storage.local.set({ cxzAI: cfg }, function () {
      aiBadge(cfg);
      $('aiMsg').className = 'aimsg ok';
      $('aiMsg').textContent = '已保存 AI 设置。';
    });
  };

  $('aiTest').onclick = function () {
    const cfg = aiCollect();
    chrome.storage.local.set({ cxzAI: cfg }, function () {
      aiBadge(cfg);
      $('aiMsg').className = 'aimsg';
      $('aiMsg').textContent = '正在测试（河工大AI 要登录，稍等几秒）…';
      chrome.runtime.sendMessage({ type: 'CXZ_ANS_AI', action: 'chat', prompt: '请只回复两个字：收到', config: cfg }, function (r) {
        if (chrome.runtime.lastError) {
          $('aiMsg').className = 'aimsg bad';
          $('aiMsg').textContent = '测试失败：' + chrome.runtime.lastError.message;
          return;
        }
        if (!r || !r.ok) {
          $('aiMsg').className = 'aimsg bad';
          $('aiMsg').textContent = '测试失败：' + ((r && r.error) || '没有返回');
          return;
        }
        $('aiMsg').className = 'aimsg ok';
        $('aiMsg').textContent = '连接正常，模型回复：' + String(r.text || '').slice(0, 60);
      });
    });
  };

  /* ---------------- 题库 ---------------- */

  function bankGet() {
    return new Promise((res) => {
      chrome.storage.local.get({ cxzBanks: [] }, (c) => res(Array.isArray(c.cxzBanks) ? c.cxzBanks : []));
    });
  }

  function bankRender() {
    bankGet().then((list) => {
      $('bankCnt').textContent = String(list.reduce((a, b) => a + ((b && b.items) ? b.items.length : 0), 0));
      const box = $('bankList');
      if (!list.length) {
        box.innerHTML = '<div class="empty">还没有题库，导入 .json（超星题目导出器导出的题库 JSON）</div>';
        return;
      }
      box.innerHTML = list.map((b, i) =>
        '<div class="qi"><span class="t" title="' + esc(b.name || '') + '">' + esc(b.name || ('题库 ' + (i + 1))) + '</span>' +
        '<span class="n">' + ((b.items || []).length) + ' 题</span>' +
        '<button data-bdel="' + i + '" title="移除">×</button></div>').join('');
      box.querySelectorAll('button[data-bdel]').forEach((btn) => {
        btn.onclick = async () => {
          const cur = await bankGet();
          cur.splice(Number(btn.dataset.bdel), 1);
          chrome.storage.local.set({ cxzBanks: cur }, bankRender);
        };
      });
    });
  }

  $('bankImport').onclick = () => $('bankFile').click();
  $('bankFile').onchange = async function () {
    const files = Array.from(this.files || []);
    if (!files.length) return;
    const cur = await bankGet();
    let okN = 0, badN = 0, lastErr = '';
    for (const f of files) {
      try {
        const text = await f.text();
        const r = window.CXZ_ANSWERS.parseBank(text);
        if (!r.ok) { badN++; lastErr = r.error; continue; }
        const dup = cur.findIndex((b) => b.name === r.name && b.items.length === r.items.length);
        const item = { name: r.name, subject: r.subject, items: r.items };
        if (dup >= 0) cur[dup] = item; else cur.push(item);
        okN++;
      } catch (e) { badN++; lastErr = e.message; }
    }
    this.value = '';
    chrome.storage.local.set({ cxzBanks: cur }, () => {
      bankRender();
      $('aiMsg').className = badN ? 'aimsg bad' : 'aimsg ok';
      $('aiMsg').textContent = '题库导入：成功 ' + okN + ' 个' + (badN ? ('，失败 ' + badN + ' 个（' + lastErr + '）') : '');
    });
  };

  $('bankClear').onclick = function () {
    chrome.storage.local.set({ cxzBanks: [] }, bankRender);
  };

  /* ---------------- 页面开关 ---------------- */

  chrome.storage.local.get({ cxzAnsAutoShow: true }, (c) => {
    $('autoShow').checked = c.cxzAnsAutoShow !== false;
  });
  $('autoShow').onchange = function () {
    chrome.storage.local.set({ cxzAnsAutoShow: !!this.checked });
  };

  chrome.storage.local.get({ cxzStudyExplain: true }, (c) => {
    $('studyExplain').checked = c.cxzStudyExplain !== false;
  });
  function notifyStudy() {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        const tab = tabs && tabs[0];
        if (!tab || !/chaoxing\.com/i.test(tab.url || '')) return;
        chrome.tabs.sendMessage(tab.id, { type: 'CXZ_STUDY_EXPLAIN' }, function () { void chrome.runtime.lastError; });
      });
    } catch (e) { /* 忽略 */ }
  }
  $('studyExplain').onchange = function () {
    chrome.storage.local.set({ cxzStudyExplain: !!this.checked });
    notifyStudy();
  };
  chrome.storage.local.get({ cxzAutoSelect: true }, (c) => {
    $('autoSelect').checked = c.cxzAutoSelect !== false;
  });
  $('autoSelect').onchange = function () {
    chrome.storage.local.set({ cxzAutoSelect: !!this.checked });
  };
  chrome.storage.local.get({ cxzAutoClear: true }, (c) => {
    $('autoClear').checked = c.cxzAutoClear !== false;
  });
  $('autoClear').onchange = function () {
    chrome.storage.local.set({ cxzAutoClear: !!this.checked });
  };

  $('openPanel').onclick = function () {
    $('pageMsg').className = 'aimsg';
    $('pageMsg').textContent = '正在找当前标签页…';
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      const tab = tabs && tabs[0];
      if (!tab || !/chaoxing\.com/i.test(tab.url || '')) {
        $('pageMsg').className = 'aimsg bad';
        $('pageMsg').textContent = '当前标签页不是超星页面，先打开超星考试 / 作业页。';
        return;
      }
      chrome.tabs.sendMessage(tab.id, { type: 'CXZ_ANS_TOGGLE' }, function (r) {
        if (chrome.runtime.lastError) {
          $('pageMsg').className = 'aimsg bad';
          $('pageMsg').textContent = '页面还没加载插件（刷新超星页面后再试）：' + chrome.runtime.lastError.message;
          return;
        }
        $('pageMsg').className = 'aimsg ok';
        $('pageMsg').textContent = r && r.open ? '已打开答题面板。' : '已收起答题面板。';
      });
    });
  };

  aiLoad();
  bankRender();
})();
