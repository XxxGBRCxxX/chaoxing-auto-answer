/* 河工大AI（chat.haut.edu.cn）统一身份登录 + 对话客户端（超星题目导出器 service worker 版）
 *
 * 协议链与 U校园助手 / iTest Studio 里的 haut_ai.py 完全一致：
 *   0) 预热 https://chat.haut.edu.cn/ ，从落点 /chat/<appCode> 取应用码
 *   1) GET CAS /cas/login?service=<webvpn>，抠 lt / execution / form action
 *   2) POST 同一地址 username=学号 password="{gilight}_"+b64(明文)
 *   3) GET CAS /cas/login?service=<callback?current=b64(quote(target))> → 落点 access_token（console 票）
 *   4) GET /console/api/account/profile（Bearer console）→ user_id
 *   5) GET /api/passport?access_token=<console>&user_id=<id>（X-App-Code）→ Web 票
 *   对话：POST /api/chat-messages（SSE 流），取 event=message 的 answer 累加。
 *
 * Cookie 交给浏览器自己管（credentials: 'include' + host_permissions <all_urls>），
 * 这里只缓存 console / web 两张票（chrome.storage.local 的 cxhHautState）。
 */

const AI_HOST = 'https://chat.haut.edu.cn';
const CAS_HOST = 'https://mapp.haut.edu.cn';
const CALLBACK = AI_HOST + '/console/api/auth/cas/callback';
const TARGET_PAGE = AI_HOST + '/ai-capability-center';
const DEFAULT_APP_CODE = '8CwKb6wDWZvP5NzQ';
const WEBVPN_SERVICE = 'https://webvpn.haut.edu.cn/rump_frontend/loginFromCas/';
const STATE_KEY = 'cxzHautState';
const HTML_HEADERS = { accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };

function trim(v) { return v == null ? '' : String(v).trim(); }

function b64utf8(s) {
  const bytes = new TextEncoder().encode(String(s));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/* 照 Python quote(s, safe="/")：只放行字母数字与 -_.~/，其余按 UTF-8 字节 %XX */
export function quoteTarget(s) {
  let out = '';
  for (const ch of String(s)) {
    if (/^[A-Za-z0-9\-_.~/]$/.test(ch)) {
      out += ch;
    } else {
      for (const b of new TextEncoder().encode(ch)) out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
  }
  return out;
}

export function currentOf(target) {
  return b64utf8(quoteTarget(target || TARGET_PAGE));
}

export function loginUrl(target) {
  return CAS_HOST + '/cas/login?service=' + encodeURIComponent(
    CALLBACK + '?current=' + currentOf(target || TARGET_PAGE));
}

export function webvpnLoginUrl() {
  return CAS_HOST + '/cas/login?service=' + encodeURIComponent(WEBVPN_SERVICE);
}

export function encodePassword(plain) {
  return '{gilight}_' + b64utf8(String(plain == null ? '' : plain));
}

export function tokenFromUrl(u) {
  const m = /[?&]access_token=([A-Za-z0-9_.\-]+)/.exec(String(u || ''));
  return m ? m[1] : '';
}

export function appCodeOfUrl(u) {
  const m = /\/chat\/([A-Za-z0-9]+)/.exec(String(u || ''));
  return m ? m[1] : '';
}

function hiddenFields(html) {
  const out = {};
  const re = /<input\b[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const tag = m[0];
    const n = /\bname\s*=\s*"([^"]*)"/i.exec(tag);
    const v = /\bvalue\s*=\s*"([^"]*)"/i.exec(tag);
    if (n) out[n[1]] = v ? v[1] : '';
  }
  return out;
}

function formAction(html) {
  const m = /<form\b[^>]*\baction\s*=\s*"([^"]*)"/i.exec(String(html || ''));
  return m ? m[1] : '';
}

function errorTextOf(html) {
  const m = /<div[^>]*class="[^"]*errors[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(String(html || ''))
    || /id="msg"[^>]*>([\s\S]*?)</i.exec(String(html || ''));
  if (!m) return '';
  return m[1].replace(/<[^>]+>/g, '').trim().slice(0, 200);
}

function jsonMessageOf(body) {
  try {
    const j = JSON.parse(body || '{}');
    if (j && j.message) return String(j.message).slice(0, 200);
  } catch (e) { /* not json */ }
  return String(body || '').replace(/\s+/g, ' ').slice(0, 160);
}

async function req(url, opts) {
  let r;
  try {
    r = await fetch(url, Object.assign({ redirect: 'follow', credentials: 'include' }, opts || {}));
  } catch (e) {
    throw new Error('连不上 ' + (new URL(url)).host + '：' + (e && e.message ? e.message : e));
  }
  const text = await r.text();
  return { status: r.status, url: r.url, text };
}

function storageGet(key) {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return resolve(null);
    chrome.storage.local.get(key, (c) => resolve(c ? c[key] : null));
  });
}

function storageSet(obj) {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return resolve();
    chrome.storage.local.set(obj, () => resolve());
  });
}

async function finishConsole(consoleToken, appCode, name) {
  const prof = await req(AI_HOST + '/console/api/account/profile', {
    headers: { accept: 'application/json', authorization: 'Bearer ' + consoleToken }
  });
  let uid = '';
  try { uid = String(JSON.parse(prof.text || '{}').id || ''); } catch (e) { uid = ''; }
  if (!uid) throw new Error('拿到 console 票但 profile 里没有 user_id（HTTP ' + prof.status + '）');

  const pas = await req(AI_HOST + '/api/passport?access_token=' + encodeURIComponent(consoleToken)
    + '&user_id=' + encodeURIComponent(uid),
    { headers: { accept: 'application/json', 'x-app-code': appCode } });
  let web = '';
  try { web = String(JSON.parse(pas.text || '{}').access_token || ''); } catch (e) { web = ''; }
  if (!web) throw new Error('拿到票但 /api/passport 没给 Web 票（HTTP ' + pas.status + '）');

  return { token: web, consoleToken: consoleToken, appCode: appCode, user: { id: uid, name: name || uid } };
}

async function needTicket(appCode) {
  let lastWhy = '';
  for (const target of [TARGET_PAGE, AI_HOST + '/chat/' + appCode]) {
    const hop = await req(loginUrl(target), { headers: HTML_HEADERS });
    const tk = tokenFromUrl(hop.url);
    if (tk) return tk;
    if (hop.status === 500) lastWhy = 'Dify 的 callback 直接 500（' + jsonMessageOf(hop.text) + '）';
    else if (hop.url.includes('/cas/login')) lastWhy = 'Dify 不认这张票，跳回了统一认证登录页';
    else lastWhy = '落点不是带票的页面（HTTP ' + hop.status + '）';
  }
  throw new Error('没拿到票：' + (lastWhy || 'CAS 没给出票'));
}

export async function casLogin(username, password, appCodeIn) {
  const u = trim(username);
  const p = String(password == null ? '' : password);
  if (!u || !p) throw new Error('河工大AI 需要填学号和密码');

  const warm = await req(AI_HOST + '/', { headers: HTML_HEADERS });
  const appCode = trim(appCodeIn) || appCodeOfUrl(warm.url) || DEFAULT_APP_CODE;

  const entry = webvpnLoginUrl();
  const page = await req(entry, { headers: HTML_HEADERS });
  const hasForm = page.text.includes('name="password"') || page.text.includes('id="fm1"');

  if (hasForm) {
    if (page.text.includes('验证码') || /captcha/i.test(page.text)) {
      throw new Error('这次统一认证要验证码，自动登录过不去');
    }
    const fields = hiddenFields(page.text);
    const lt = fields.lt || '';
    const execution = fields.execution || lt || 'e1s1';
    const action = formAction(page.text);
    let postUrl = entry;
    try { postUrl = new URL(action, entry).href; } catch (e) { postUrl = entry; }
    postUrl = postUrl.replace(/;jsessionid=[^?]*/i, '');

    const form = new URLSearchParams();
    form.set('username', u);
    form.set('password', encodePassword(p));
    form.set('execution', execution);
    form.set('_eventId', fields._eventId || 'submit');
    if (lt) form.set('lt', lt);

    const posted = await req(postUrl, {
      method: 'POST',
      headers: Object.assign({}, HTML_HEADERS, { 'content-type': 'application/x-www-form-urlencoded' }),
      body: form.toString()
    });
    if (posted.text.includes('name="password"')) {
      const err = errorTextOf(posted.text);
      throw new Error('登录没通过：' + (err || '账号或密码不对（认证页原样回显了登录表单）'));
    }
  }
  // hasForm=false：浏览器里已经有有效 CAS 登录态（TGC）——CAS 直接发票跳走，不用再 POST 密码

  let consoleToken;
  try {
    consoleToken = await needTicket(appCode);
  } catch (e) {
    if (!hasForm) throw new Error('统一认证页没有登录表单，且复用人已登录的票也失败（HTTP ' + page.status + '）：' + e.message);
    throw e;
  }
  return finishConsole(consoleToken, appCode, u);
}

/* ---------------- 状态缓存（同一学号 + 同一应用码复用票） ---------------- */

let memState = null;

async function ensureState(cfg, force) {
  const u = trim(cfg && cfg.hautUser);
  const p = cfg && cfg.hautPass != null ? String(cfg.hautPass) : '';
  const app = trim(cfg && cfg.hautAppCode);
  if (!u || !p) throw new Error('河工大AI 通道需要填学号和密码');

  if (!force && memState && memState.username === u && (memState.userApp || '') === app && memState.token) {
    return memState;
  }
  if (!force) {
    const saved = await storageGet(STATE_KEY);
    if (saved && saved.username === u && (saved.userApp || '') === app && saved.token) {
      memState = saved;
      return saved;
    }
  }
  const st = await casLogin(u, p, app);
  const out = {
    username: u, userApp: app, appCode: st.appCode,
    consoleToken: st.consoleToken, token: st.token, user: st.user, savedAt: Date.now()
  };
  memState = out;
  await storageSet({ [STATE_KEY]: out });
  return out;
}

export function clearHautState() {
  memState = null;
  return storageSet({ [STATE_KEY]: null });
}

/* ---------------- 对话 ---------------- */

export function buildQuery(sys, prompt) {
  const s = trim(sys);
  const q = prompt == null ? '' : String(prompt);
  if (!s) return q.trim();
  return '【系统要求】\n' + s + '\n\n【当前问题】\n' + q.trim();
}

export function parseSse(text) {
  const answer = [];
  let convId = '';
  let msgId = '';
  let events = 0;
  let error = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let ev;
    try { ev = JSON.parse(payload); } catch (e) { continue; }
    if (!ev || typeof ev !== 'object') continue;
    events++;
    if (ev.event === 'error') {
      error = String(ev.message || ev.code || payload).slice(0, 300);
      break;
    }
    if (ev.event === 'message' && typeof ev.answer === 'string') answer.push(ev.answer);
    if (ev.conversation_id) convId = ev.conversation_id;
    if (ev.message_id) msgId = ev.message_id;
  }
  return { text: answer.join(''), conversationId: convId, messageId: msgId, events: events, error: error };
}

function chatHeaders(st) {
  return {
    'content-type': 'application/json',
    accept: 'text/event-stream',
    'x-app-code': st.appCode || DEFAULT_APP_CODE,
    authorization: 'Bearer ' + (st.consoleToken || st.token || ''),
    authorizationother: 'Bearer ' + (st.token || '')
  };
}

/* 上传一张图片到河工大AI（Dify 文件上传接口），返回 upload_file_id。
 * 身体是 multipart/form-data：file + user；头要带账号票（console 优先）。 */
export async function uploadImage(st, img) {
  const b64 = String((img && img.b64) || '');
  if (!b64) throw new Error('图片内容为空');
  let bin;
  try {
    bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch (e) {
    throw new Error('图片 base64 解码失败');
  }
  const fd = new FormData();
  fd.append('file', new Blob([bin], { type: (img && img.mime) || 'image/png' }), (img && img.name) || 'image.png');
  fd.append('user', 'chaoxing-auto-answer');
  const r = await fetch(AI_HOST + '/api/files/upload', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'x-app-code': st.appCode || DEFAULT_APP_CODE,
      authorization: 'Bearer ' + (st.consoleToken || st.token || ''),
      authorizationother: 'Bearer ' + (st.token || '')
    },
    body: fd
  });
  let text = '';
  try { text = await r.text(); } catch (e) { text = ''; }
  if (r.status === 401 || r.status === 403) throw new Error('河工大AI 未授权（图片上传 HTTP ' + r.status + '）');
  if (!r.ok) throw new Error('河工大AI 图片上传失败 HTTP ' + r.status + '：' + jsonMessageOf(text));
  let j = {};
  try { j = JSON.parse(text || '{}'); } catch (e) { j = {}; }
  const id = j && (j.id || (j.data && j.data.id));
  if (!id) throw new Error('河工大AI 图片上传后没拿到文件 ID');
  return String(id);
}

export async function hautChat(prompt, sys, cfg, timeoutMs, images) {
  const query = buildQuery(sys, prompt);
  if (!query) throw new Error('对话内容为空');
  const limit = timeoutMs || 180000;
  let st = await ensureState(cfg, false);
  const imageList = Array.isArray(images) ? images.filter((x) => x && x.b64) : [];

  for (let attempt = 0; attempt < 2; attempt++) {
    let fileRefs = [];
    if (imageList.length) {
      try {
        for (const im of imageList) {
          const id = await uploadImage(st, im);
          fileRefs.push({ type: 'image', transfer_method: 'local_file', upload_file_id: id });
        }
      } catch (e) {
        if (/未授权/.test(String(e && e.message ? e.message : e)) && attempt === 0) {
          st = await ensureState(cfg, true);
          continue;
        }
        throw e;
      }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), limit);
    let r;
    let text;
    try {
      r = await fetch(AI_HOST + '/api/chat-messages', {
        method: 'POST',
        credentials: 'include',
        signal: ctrl.signal,
        headers: chatHeaders(st),
        body: JSON.stringify({
          inputs: {},
          query: query,
          response_mode: 'streaming',
          conversation_id: '',
          user: 'chaoxing-auto-answer',
          files: fileRefs
        })
      });
      text = await r.text();
    } catch (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') throw new Error('河工大AI 应答超时');
      throw new Error('连不上河工大AI：' + (e && e.message ? e.message : e));
    }
    clearTimeout(timer);

    if (r.status === 401 || r.status === 403) {
      if (attempt === 0) { st = await ensureState(cfg, true); continue; }
      throw new Error('河工大AI 未授权（HTTP ' + r.status + '）');
    }
    if (r.status >= 400) {
      throw new Error('河工大AI 返回 HTTP ' + r.status + '：' + jsonMessageOf(text));
    }
    const res = parseSse(text);
    if (res.error) throw new Error('河工大AI 返回错误：' + res.error);
    if (!res.text.trim()) throw new Error('河工大AI 没返回内容（收到 ' + res.events + ' 个事件）');
    return res.text.trim();
  }
  throw new Error('河工大AI 未授权');
}

export const HautAi = { casLogin, hautChat, uploadImage, clearHautState, quoteTarget, currentOf, loginUrl, encodePassword, tokenFromUrl, parseSse };
