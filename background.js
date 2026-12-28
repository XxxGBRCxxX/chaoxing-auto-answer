/* 超星自动答题 · 后台：AI 通道（河工大AI 学号密码 / OpenAI 兼容接口），支持带图提问
 *
 * 内容脚本只发 { type:'CXZ_ANS_AI', action:'chat', prompt, images:[{url,id}] }，
 * 后台负责：
 *   - 把图片（页面里的 img src）带登录态抓成字节 → base64；
 *   - 河工大AI：hautChat(prompt, '', cfg, 180000, images)（上传文件 → files 传图）；
 *   - OpenAI 兼容：messages[0].content = [{type:'text'}, {type:'image_url', image_url:{url:'data:...'}}]。
 * 配置存在 chrome.storage.local 的 cxzAI：{ vendor:'haut'|'openai', hautUser, hautPass, hautAppCode, baseUrl, model, apiKey }
 */

import { hautChat } from './lib/haut-ai.js';

'use strict';

const IMG_MAX_COUNT = 10;
const IMG_MAX_BYTES = 8 * 1024 * 1024;
const IMG_TIMEOUT_MS = 20000;

function storageLocalGet(key, def) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get({ [key]: def }, (c) => resolve(c && c[key] !== undefined ? c[key] : def));
    } catch (e) { resolve(def); }
  });
}

function normBase(baseUrl) {
  return String(baseUrl || '').trim().replace(/\/+$/, '');
}

function toB64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(s);
}

function extOfMime(ct) {
  const c = String(ct || '').toLowerCase();
  if (c.indexOf('jpeg') >= 0 || c.indexOf('jpg') >= 0) return 'jpg';
  if (c.indexOf('gif') >= 0) return 'gif';
  if (c.indexOf('webp') >= 0) return 'webp';
  if (c.indexOf('bmp') >= 0) return 'bmp';
  return 'png';
}

async function fetchOneImage(item, idx) {
  const url = String((item && item.url) || '').trim();
  if (!/^https?:\/\//i.test(url) && !url.startsWith('data:')) {
    throw new Error('图片地址无效');
  }
  if (url.startsWith('data:')) {
    const m = /^data:([^;,]+)?;base64,(.*)$/s.exec(url);
    if (!m) throw new Error('图片 data URL 解析失败');
    return { ok: true, id: String((item && item.id) || ('图' + (idx + 1))), mime: m[1] || 'image/png', b64: m[2] };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), IMG_TIMEOUT_MS);
  let r;
  try {
    r = await fetch(url, { credentials: 'include', signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') throw new Error('图片下载超时');
    throw new Error('图片下载失败：' + (e && e.message ? e.message : e));
  }
  clearTimeout(timer);
  if (!r.ok) throw new Error('图片 HTTP ' + r.status);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!buf.length) throw new Error('图片是空的');
  if (buf.length > IMG_MAX_BYTES) throw new Error('图片太大（' + Math.round(buf.length / 1024) + 'KB）');
  const ct = (r.headers.get('content-type') || 'image/png').toLowerCase();
  let mime = ct.indexOf('image/') === 0 ? ct.split(';')[0] : 'image/' + extOfMime(ct);
  if (mime === 'image/jpg') mime = 'image/jpeg';
  return { ok: true, id: String((item && item.id) || ('图' + (idx + 1))), mime: mime, b64: toB64(buf) };
}

async function fetchImages(list) {
  const src = Array.isArray(list) ? list.slice(0, IMG_MAX_COUNT) : [];
  const out = [];
  const errors = [];
  for (let i = 0; i < src.length; i++) {
    try {
      const im = await fetchOneImage(src[i], i);
      out.push({ id: im.id, name: im.id + '.' + extOfMime(im.mime), mime: im.mime, b64: im.b64 });
    } catch (e) {
      errors.push(String((src[i] && src[i].id) || ('图' + (i + 1))) + '：' + ((e && e.message) || String(e)));
    }
  }
  return { images: out, errors: errors };
}

async function aiChatOpenAI(cfg, prompt, images, timeoutMs) {
  const base = normBase(cfg.baseUrl);
  if (!base) throw new Error('没填 AI 接口地址（baseUrl）');
  if (!cfg.model) throw new Error('没填模型名（model）');
  const url = /\/chat\/completions$/i.test(base) ? base : base + '/chat/completions';
  const key = String(cfg.apiKey || '').trim();
  let content = String(prompt || '');
  if (images && images.length) {
    const parts = [{ type: 'text', text: content }];
    for (const im of images) {
      if (!im || !im.b64) continue;
      parts.push({ type: 'image_url', image_url: { url: 'data:' + (im.mime || 'image/png') + ';base64,' + im.b64 } });
    }
    content = parts;
  }
  const body = {
    model: cfg.model,
    temperature: 0,
    stream: false,
    messages: [{ role: 'user', content: content }]
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 180000);
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: Object.assign({ 'content-type': 'application/json' }, key ? { authorization: 'Bearer ' + key } : {}),
      body: JSON.stringify(body)
    });
  } catch (e) {
    clearTimeout(timer);
    if (e && e.name === 'AbortError') throw new Error('AI 接口超时');
    throw new Error('连不上 AI 接口：' + (e && e.message ? e.message : e));
  }
  clearTimeout(timer);
  const text = await r.text();
  if (!r.ok) throw new Error('AI 接口 HTTP ' + r.status + '：' + text.replace(/\s+/g, ' ').slice(0, 160));
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('AI 接口返回的不是 JSON：' + text.replace(/\s+/g, ' ').slice(0, 120)); }
  const ch = data && data.choices && data.choices[0];
  let out = ch && (ch.message ? ch.message.content : ch.text);
  if (Array.isArray(out)) out = out.map((x) => (x && typeof x === 'object') ? (x.text || '') : String(x || '')).join('');
  out = String(out == null ? '' : out).trim();
  if (!out) throw new Error('AI 接口返回了空内容');
  return out;
}

async function aiChat(msg) {
  const saved = await storageLocalGet('cxzAI', {});
  const cfg = Object.assign({}, saved, (msg && msg.config) || {});
  const prompt = String((msg && msg.prompt) || '');
  if (!prompt.trim()) throw new Error('对话内容为空');

  const fi = await fetchImages(msg && msg.images);
  const images = fi.images;
  const imgNote = fi.errors.length ? ('（有 ' + fi.errors.length + ' 张图片没抓到：' + fi.errors.join('；').slice(0, 120) + '）') : '';
  const fullPrompt = imgNote ? (prompt + '\n\n' + imgNote) : prompt;

  const vendor = String(cfg.vendor || 'openai').toLowerCase();
  if (vendor === 'haut') {
    const text = await hautChat(fullPrompt, '', {
      hautUser: cfg.hautUser || '', hautPass: cfg.hautPass || '', hautAppCode: cfg.hautAppCode || ''
    }, 180000, images);
    return { ok: true, text: text, vendor: 'haut', images: images.length, imageErrors: fi.errors };
  }
  const text = await aiChatOpenAI(cfg, fullPrompt, images, 180000);
  return { ok: true, text: text, vendor: 'openai', images: images.length, imageErrors: fi.errors };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg) return;
  if (msg.type === 'CXZ_ANS_AI') {
    aiChat(msg)
      .then((r) => reply(r))
      .catch((e) => reply({ ok: false, error: (e && e.message) ? e.message : String(e) }));
    return true;
  }
});
