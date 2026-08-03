// 共享 UI 工具:DOM 创建 / 格式化 / 骨架 / toast / hash 路由
// ponytail: 无框架,el() 仅为最小封装;若引入 lit/preact 可替换。

/* ---------- DOM ---------- */
/**
 * 创建元素。h('div.card', {onclick}, [children])
 * class 用 '.' 连写,同 string-classnames 习惯。
 */
export function h(sel, props = {}, children = []) {
  const parts = String(sel).split('.');
  const tag = parts[0] || 'div';
  const el = document.createElement(tag);
  if (parts.length > 1) el.className = parts.slice(1).join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class' || k === 'className') {
      el.className = el.className ? `${el.className} ${v}` : v;
    } else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
    } else if (k === 'style' && typeof v === 'object') {
      Object.assign(el.style, v);
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'html') {
      el.innerHTML = v;
    } else if (k in el && typeof el[k] !== 'function') {
      try { el[k] = v; } catch { el.setAttribute(k, v); }
    } else {
      el.setAttribute(k, v);
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  if (children === null || children === undefined || children === false) return;
  if (Array.isArray(children)) {
    for (const c of children) appendChildren(el, c);
    return;
  }
  if (children instanceof Node) {
    el.appendChild(children);
    return;
  }
  // 数字/字符串
  el.appendChild(document.createTextNode(String(children)));
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/* ---------- 文本工具 ---------- */
/** 金额字符串(6 位小数)→ 2 位小数字符串 */
export function fmtAmount(s) {
  const n = Number(s);
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

/** 整数千分位 */
export function fmtInt(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/** 币种符号 */
export function currencySymbol(cur) {
  return cur === 'USD' ? '$' : cur === 'CNY' ? '¥' : '';
}

/** Unix 秒 → YYYY-MM-DD HH:mm */
export function fmtDateTime(sec) {
  if (!sec) return '—';
  const d = new Date(sec * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Unix 毫秒 → YYYY-MM-DD */
export function fmtDate(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** YYYY-MM-DD → 本地 Unix 秒(当天 00:00:00) */
export function dateStrToSec(dateStr) {
  if (!dateStr) return null;
  const ms = Date.parse(`${dateStr}T00:00:00`);
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

/** 今日 YYYY-MM-DD */
export function todayDateStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 当月第一天 YYYY-MM-DD */
export function firstOfMonthDateStr() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}

/** 防抖 */
export function debounce(fn, ms = 300) {
  let t = null;
  return function (...args) {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      fn.apply(this, args);
    }, ms);
  };
}

/* ---------- 骨架片段 ---------- */
export function skeletonRow(cols = 5) {
  const tds = [];
  for (let i = 0; i < cols; i++) {
    tds.push(h('td', {}, h('.skeleton.skeleton-line')));
  }
  return h('tr', {}, tds);
}

/* ---------- toast ---------- */
let toastHost = null;
function ensureToastHost() {
  if (!toastHost) toastHost = document.getElementById('toast-host');
  return toastHost;
}
export function toast(msg, kind = 'info', ttl = 3200) {
  const host = ensureToastHost();
  if (!host) return;
  const cls = kind === 'error' ? 'toast is-error' : kind === 'ok' ? 'toast is-ok' : 'toast';
  const role = kind === 'error' ? 'alert' : 'status';
  const node = h(`div.${cls.split(' ').join('.')}`, { role }, msg);
  host.appendChild(node);
  setTimeout(() => {
    node.style.transition = 'opacity 220ms var(--ease-out, ease), transform 220ms var(--ease-out, ease)';
    node.style.opacity = '0';
    node.style.transform = 'translateX(12px)';
    setTimeout(() => node.remove(), 240);
  }, ttl);
}

/* ---------- 入场 stagger ---------- */
/** 给容器内的子元素按顺序添加 fade-up,带递增 animation-delay */
export function staggerChildren(container, step = 50, max = 600) {
  const kids = container.children;
  for (let i = 0; i < kids.length; i++) {
    const delay = Math.min(i * step, max);
    kids[i].classList.add('fade-up');
    kids[i].style.animationDelay = `${delay}ms`;
  }
}

/* ---------- modal ---------- */
export function modal({
  title,
  label,
  initialValue = '',
  placeholder = '',
  confirmText = '确定',
  cancelText = '取消',
  validate = () => null,
} = {}) {
  return new Promise((resolve) => {
    const input = h('input.modal-input', {
      type: 'text',
      value: initialValue,
      placeholder,
      autocomplete: 'off',
      spellcheck: false,
    });
    let closed = false;
    const close = (val) => {
      if (closed) return;
      closed = true;
      overlay.classList.add('is-closing');
      setTimeout(() => overlay.remove(), 180);
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const errNode = h('div.modal-error', { role: 'alert' });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(null); }
      else if (e.key === 'Enter') { e.preventDefault(); doConfirm(); }
    };
    const doConfirm = () => {
      const val = input.value.trim();
      const err = validate(val);
      if (err) {
        errNode.textContent = err;
        input.classList.add('is-invalid');
        input.focus();
        return;
      }
      close(val);
    };
    const cancelBtn = h('button.btn.btn--ghost', { type: 'button', onclick: () => close(null) }, cancelText);
    const okBtn = h('button.btn.btn--accent', { type: 'button', onclick: doConfirm }, confirmText);
    const dialog = h('div.modal-dialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      h('div.modal-eyebrow', {}, label || ''),
      h('h2.modal-title', {}, title),
      input,
      errNode,
      h('div.modal-actions', {}, [cancelBtn, okBtn]),
    ]);
    const overlay = h('div.modal-overlay', {
      onclick: (e) => { if (e.target === overlay) close(null); },
    }, dialog);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      input.focus();
      input.select();
    });
  });
}

/* ---------- hash 路由 ---------- */
/** 解析当前 hash,返回 { view, deptId, tab } */
export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  // 形如: login | trash | departments / :id / members | bill
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 0) return { view: 'root' };
  if (parts[0] === 'login') return { view: 'login' };
  if (parts[0] === 'trash') return { view: 'trash' };
  if (parts[0] === 'departments') {
    const id = parts[1] ? Number(parts[1]) : null;
    const tab = parts[2] === 'bill' ? 'bill' : 'members';
    return { view: 'department', deptId: id, tab };
  }
  return { view: 'root' };
}

export function navigate(hash) {
  if (location.hash === hash) {
    // 强制触发(同 hash 也要刷新)
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = hash;
  }
}
