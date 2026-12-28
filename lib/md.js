/* 学习通学习助手 · 纯逻辑：轻量 Markdown + LaTeX(MathML) 渲染（不碰 DOM / chrome.*，node 可测）
 *   - 行内：`code` **加粗** *斜体* [文字](http(s)://…) $行内公式$
 *   - 块：```代码块```、$$块公式$$、# 标题、- / 1. 列表、> 引用、--- 分隔线、段落
 *   - 公式走浏览器原生 MathML（Chrome 109+ 支持），不依赖任何 CDN / 外部库。
 *     支持 \frac \sqrt \text \mathrm \mathbf \left \right、上下标、希腊字母、常用运算符与函数名；
 *     解析不了的公式原样输出成 <code class="cxz-tex">$...$</code>，不会丢内容。
 */
(function (g) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------------- TeX → MathML ---------------- */

  const GREEK = {
    alpha: '\u03b1', beta: '\u03b2', gamma: '\u03b3', delta: '\u03b4', epsilon: '\u03b5', varepsilon: '\u03b5',
    zeta: '\u03b6', eta: '\u03b7', theta: '\u03b8', vartheta: '\u03d1', iota: '\u03b9', kappa: '\u03ba',
    lambda: '\u03bb', mu: '\u03bc', nu: '\u03bd', xi: '\u03be', pi: '\u03c0', rho: '\u03c1', sigma: '\u03c3',
    tau: '\u03c4', upsilon: '\u03c5', phi: '\u03c6', varphi: '\u03c6', chi: '\u03c7', psi: '\u03c8', omega: '\u03c9',
    Gamma: '\u0393', Delta: '\u0394', Theta: '\u0398', Lambda: '\u039b', Xi: '\u039e', Pi: '\u03a0',
    Sigma: '\u03a3', Phi: '\u03a6', Psi: '\u03a8', Omega: '\u03a9'
  };

  const OPS = {
    cdot: '\u00b7', times: '\u00d7', div: '\u00f7', pm: '\u00b1', mp: '\u2213', le: '\u2264', leq: '\u2264',
    ge: '\u2265', geq: '\u2265', ne: '\u2260', neq: '\u2260', approx: '\u2248', equiv: '\u2261',
    in: '\u2208', notin: '\u2209', subset: '\u2282', subseteq: '\u2286', cup: '\u222a', cap: '\u2229',
    to: '\u2192', rightarrow: '\u2192', leftarrow: '\u2190', Rightarrow: '\u21d2', Leftarrow: '\u21d0',
    leftrightarrow: '\u2194', infty: '\u221e', partial: '\u2202', nabla: '\u2207', forall: '\u2200',
    exists: '\u2203', sum: '\u2211', prod: '\u220f', int: '\u222b', oint: '\u222e', angle: '\u2220',
    perp: '\u22a5', parallel: '\u2225', cong: '\u2245', sim: '\u223c', propto: '\u221d', circ: '\u2218',
    degree: '\u00b0', prime: '\u2032', therefore: '\u2234', because: '\u2235', emptyset: '\u2205',
    varnothing: '\u2205', langle: '\u27e8', rangle: '\u27e9', lfloor: '\u230a', rfloor: '\u230b',
    lceil: '\u2308', rceil: '\u2309', lvert: '|', rvert: '|', vert: '|', mid: '|', cdots: '\u22ef',
    ldots: '\u2026', dots: '\u2026', vdots: '\u22ee', ddots: '\u22f1', lbrace: '{', rbrace: '}',
    arrow: '\u2192', mapsto: '\u21a6', triangle: '\u25b3', square: '\u25a1'
  };

  const FUNCS = {
    lim: 1, sin: 1, cos: 1, tan: 1, cot: 1, sec: 1, csc: 1, arcsin: 1, arccos: 1, arctan: 1,
    log: 1, ln: 1, lg: 1, exp: 1, max: 1, min: 1, sup: 1, inf: 1, det: 1, gcd: 1, lcm: 1
  };

  function TeX(src) { this.s = String(src || ''); this.i = 0; }

  TeX.prototype.eof = function () { return this.i >= this.s.length; };
  TeX.prototype.peek = function () { return this.s.charAt(this.i); };

  TeX.prototype.skipSpaces = function () {
    while (!this.eof() && /\s/.test(this.s.charAt(this.i))) this.i++;
  };

  TeX.prototype.readCmd = function () {
    this.i++; // 吃掉反斜杠
    let name = '';
    if (/[A-Za-z]/.test(this.peek())) {
      while (!this.eof() && /[A-Za-z]/.test(this.peek())) { name += this.s.charAt(this.i); this.i++; }
      if (this.peek() === '*') this.i++; // \operatorname* 之类
    } else if (!this.eof()) {
      name = this.s.charAt(this.i); this.i++;
    }
    return name;
  };

  TeX.prototype.rawArg = function () {
    this.skipSpaces();
    if (this.peek() !== '{') {
      const ch = this.peek(); if (ch) this.i++;
      return ch || '';
    }
    this.i++;
    let depth = 1, out = '';
    while (!this.eof() && depth > 0) {
      const ch = this.s.charAt(this.i);
      this.i++;
      if (ch === '{') { depth++; out += ch; }
      else if (ch === '}') { depth--; if (depth > 0) out += ch; }
      else out += ch;
    }
    return out;
  };

  TeX.prototype.arg = function () {
    this.skipSpaces();
    if (this.eof()) return '';
    if (this.peek() === '{') {
      this.i++;
      const inner = this.row('}');
      if (this.peek() === '}') this.i++;
      return inner;
    }
    if (this.peek() === '\\') return this.cmd(this.readCmd());
    const ch = this.peek(); this.i++;
    if (/[0-9]/.test(ch)) {
      let n = ch;
      while (!this.eof() && /[0-9.]/.test(this.peek())) { n += this.s.charAt(this.i); this.i++; }
      return '<mn>' + esc(n) + '</mn>';
    }
    if (/[A-Za-z]/.test(ch)) return '<mi>' + esc(ch) + '</mi>';
    return '<mo>' + esc(ch) + '</mo>';
  };

  TeX.prototype.cmd = function (c) {
    if (c === 'frac' || c === 'dfrac' || c === 'tfrac' || c === 'cfrac') {
      const a = this.arg(), b = this.arg();
      return '<mfrac><mrow>' + a + '</mrow><mrow>' + b + '</mrow></mfrac>';
    }
    if (c === 'sqrt') {
      this.skipSpaces();
      if (this.peek() === '[') {
        this.i++;
        const idx = this.row(']');
        if (this.peek() === ']') this.i++;
        const body = this.arg();
        return '<mroot><mrow>' + body + '</mrow><mrow>' + idx + '</mrow></mroot>';
      }
      const body = this.arg();
      return '<msqrt><mrow>' + body + '</mrow></msqrt>';
    }
    if (c === 'text' || c === 'textrm' || c === 'mbox' || c === 'textbf' || c === 'textit') {
      const raw = this.rawArg();
      return (c === 'textbf' ? '<mtext mathvariant="bold">' : c === 'textit' ? '<mtext mathvariant="italic">' : '<mtext>') + esc(raw) + '</mtext>';
    }
    if (c === 'mathrm' || c === 'operatorname' || c === 'mathbf' || c === 'mathit' || c === 'mathbb' || c === 'mathcal' || c === 'boldsymbol' || c === 'mathsf' || c === 'mathtt') {
      const body = this.arg();
      let mv = 'normal';
      if (c === 'mathit') mv = 'italic';
      else if (c === 'mathbf' || c === 'boldsymbol' || c === 'mathsf' || c === 'mathtt') mv = 'bold';
      else if (c === 'mathbb' || c === 'mathcal') mv = 'double-struck';
      return '<mstyle mathvariant="' + mv + '"><mrow>' + body + '</mrow></mstyle>';
    }
    if (c === 'left' || c === 'right') {
      this.skipSpaces();
      let d = this.peek();
      if (d === '\\') {
        const cc = this.readCmd();
        const map = { lbrace: '{', rbrace: '}', vert: '|', lvert: '|', rvert: '|', langle: '\u27e8', rangle: '\u27e9' };
        return '<mo>' + esc(map[cc] || '') + '</mo>';
      }
      if (d === '.') { this.i++; return ''; }
      if (d) this.i++;
      return '<mo>' + esc(d) + '</mo>';
    }
    if (c === '\\') return '<mspace linebreak="newline"/>';
    if (c === ',' || c === ';' || c === ':' || c === '!' || c === ' ') return '<mspace width="0.25em"/>';
    if (c === 'quad') return '<mspace width="1em"/>';
    if (c === 'qquad') return '<mspace width="2em"/>';
    if (c === '{' || c === '}' || c === '%' || c === '$' || c === '#' || c === '&' || c === '_') return '<mo>' + esc(c) + '</mo>';
    if (GREEK[c]) return '<mi>' + GREEK[c] + '</mi>';
    if (FUNCS[c]) return '<mi mathvariant="normal">' + c + '</mi>';
    if (OPS[c] != null) return '<mo>' + esc(OPS[c]) + '</mo>';
    return '<mtext>' + esc('\\' + c) + '</mtext>';
  };

  TeX.prototype.atom = function () {
    const ch = this.peek();
    if (ch === '{') {
      this.i++;
      const inner = this.row('}');
      if (this.peek() === '}') this.i++;
      return '<mrow>' + inner + '</mrow>';
    }
    if (ch === '\\') return this.cmd(this.readCmd());
    if (/[0-9]/.test(ch)) {
      let n = '';
      while (!this.eof() && /[0-9.]/.test(this.peek())) { n += this.s.charAt(this.i); this.i++; }
      return '<mn>' + esc(n) + '</mn>';
    }
    if (/[A-Za-z]/.test(ch)) { this.i++; return '<mi>' + esc(ch) + '</mi>'; }
    if (ch === '~') { this.i++; return '<mspace width="0.3em"/>'; }
    if (ch === "'") { this.i++; return '<mo>\u2032</mo>'; }
    if ('+-=<>/,;:!?()[]|*'.indexOf(ch) >= 0) { this.i++; return '<mo>' + esc(ch) + '</mo>'; }
    this.i++;
    return '<mi>' + esc(ch) + '</mi>';
  };

  TeX.prototype.row = function (stop) {
    const out = [];
    while (!this.eof()) {
      this.skipSpaces();
      if (this.eof()) break;
      const ch = this.peek();
      if (stop && ch === stop) break;
      if (ch === '}') break;
      if (ch === '^' || ch === '_') {
        this.i++;
        const arg = this.arg();
        const base = out.length ? out.pop() : '<mrow></mrow>';
        out.push(ch === '^'
          ? '<msup>' + base + '<mrow>' + arg + '</mrow></msup>'
          : '<msub>' + base + '<mrow>' + arg + '</mrow></msub>');
        continue;
      }
      const atom = this.atom();
      if (atom) out.push(atom);
    }
    return out.join('');
  };

  function texToMathML(src, display) {
    const s = String(src == null ? '' : src).trim();
    if (!s) return '';
    try {
      const p = new TeX(s);
      const body = p.row(null);
      if (!body) return '';
      return '<math' + (display ? ' display="block"' : '') +
        ' xmlns="http://www.w3.org/1998/Math/MathML"><mrow>' + body + '</mrow></math>';
    } catch (e) { return ''; }
  }

  /* ---------------- Markdown 行内 / 块 ---------------- */

  function inlineMd(text) {
    const s = String(text == null ? '' : text);
    let out = '';
    let buf = '';
    const flush = function () {
      if (!buf) return;
      let t = esc(buf);
      t = t.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
      t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
      t = t.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
      out += t;
      buf = '';
    };
    let i = 0;
    while (i < s.length) {
      const ch = s.charAt(i);
      if (ch === '`') {
        const j = s.indexOf('`', i + 1);
        if (j > i) {
          flush();
          out += '<code>' + esc(s.slice(i + 1, j)) + '</code>';
          i = j + 1;
          continue;
        }
      }
      if (ch === '$') {
        if (s.charAt(i + 1) === '$') {
          const j = s.indexOf('$$', i + 2);
          if (j > i) {
            const m = texToMathML(s.slice(i + 2, j), true);
            if (m) { flush(); out += m; }
            else buf += s.slice(i, j + 2);
            i = j + 2;
            continue;
          }
        } else {
          let j = i + 1;
          while (j < s.length && s.charAt(j) !== '$' && s.charAt(j) !== '\n') j++;
          if (j < s.length && s.charAt(j) === '$' && j > i + 1) {
            const raw = s.slice(i + 1, j);
            /* 行内公式两头不许有空白：避免把「价格 $5 和 $6」这种金额当成公式 */
            if (/^\s|\s$/.test(raw)) { buf += ch; i++; continue; }
            const m = texToMathML(raw, false);
            if (m) { flush(); out += m; }
            else { flush(); out += '<code class="cxz-tex">' + esc('$' + raw + '$') + '</code>'; }
            i = j + 1;
            continue;
          }
        }
      }
      buf += ch;
      i++;
    }
    flush();
    return out;
  }

  const LIST_RE = /^\s*([-*+]|\d+[.)])\s+/;

  function render(md) {
    const text = String(md == null ? '' : md).replace(/\r\n?/g, '\n');
    if (!text.trim()) return '';
    const lines = text.split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (/^\s*```/.test(line)) {
        const code = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i])) { code.push(lines[i]); i++; }
        i++;
        out.push('<pre class="cxz-pre"><code>' + esc(code.join('\n')) + '</code></pre>');
        continue;
      }

      if (/^\s*\$\$/.test(line)) {
        let body = line.replace(/^\s*\$\$/, '');
        if (/\$\$\s*$/.test(body)) {
          body = body.replace(/\$\$\s*$/, '');
        } else {
          i++;
          while (i < lines.length && !/\$\$\s*$/.test(lines[i])) { body += '\n' + lines[i]; i++; }
          if (i < lines.length) body += '\n' + lines[i].replace(/\$\$\s*$/, '');
        }
        i++;
        const m = texToMathML(body, true);
        out.push(m ? '<div class="cxz-mathblock">' + m + '</div>' : '<pre class="cxz-pre">' + esc('$$' + body + '$$') + '</pre>');
        continue;
      }

      const hm = line.match(/^\s*(#{1,4})\s+(.*)$/);
      if (hm) {
        const lv = Math.min(4, hm[1].length);
        out.push('<div class="cxz-h cxz-h' + lv + '">' + inlineMd(hm[2]) + '</div>');
        i++;
        continue;
      }

      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { out.push('<div class="cxz-hr"></div>'); i++; continue; }

      if (!line.trim()) { i++; continue; }

      if (LIST_RE.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && LIST_RE.test(lines[i])) {
          items.push('<li>' + inlineMd(lines[i].replace(LIST_RE, '')) + '</li>');
          i++;
        }
        out.push(ordered ? '<ol class="cxz-ol">' + items.join('') + '</ol>' : '<ul class="cxz-ul">' + items.join('') + '</ul>');
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const q = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        out.push('<blockquote class="cxz-quote">' + render(q.join('\n')) + '</blockquote>');
        continue;
      }

      const p = [];
      while (i < lines.length && lines[i].trim() &&
             !/^\s*(```|\$\$|#{1,4}\s|>\s?)/.test(lines[i]) && !LIST_RE.test(lines[i])) {
        p.push(lines[i]);
        i++;
      }
      out.push('<p class="cxz-p">' + p.map(inlineMd).join('<br>') + '</p>');
    }
    return out.join('');
  }

  g.CXZ_MD = { esc: esc, render: render, inlineMd: inlineMd, texToMathML: texToMathML };
})(typeof window !== 'undefined' ? window : globalThis);
