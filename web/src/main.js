// 入口:hash 路由 + 鉴权检查 + 视图分发
import { api } from './api.js';
import { parseHash, navigate } from './ui.js';
import { renderLogin } from './views/login.js';
import { renderShell } from './views/shell.js';
import { renderTrash } from './views/trash.js';

const root = document.getElementById('app');

// 鉴权状态(启动时探测一次)
let authChecked = false;
let isAuthed = false;

// 供 logout 调用:重置鉴权状态,使 route() 不再把 #/login 弹回 #/departments
export function setAuthed(v) {
  isAuthed = !!v;
  if (!isAuthed) authChecked = false; // 下次 route 时重新探测
}

async function checkAuth() {
  // 用 health 探测是否需要鉴权?health 是公开的。改用 departments 探测。
  const r = await api.listDepartments();
  isAuthed = r.ok || r.status !== 401;
  authChecked = true;
}

async function route() {
  if (!authChecked) await checkAuth();
  const route = parseHash();
  // 未登录 → 一律去 login
  if (!isAuthed && route.view !== 'login') {
    navigate('#/login');
    return;
  }
  // 已登录却停在 login → 跳部门列表
  if (isAuthed && route.view === 'login') {
    navigate('#/departments');
    return;
  }

  switch (route.view) {
    case 'login':
      renderLogin(root);
      break;
    case 'trash':
      if (!isAuthed) { navigate('#/login'); return; }
      renderTrash(root);
      break;
    case 'department':
      if (!isAuthed) { navigate('#/login'); return; }
      await renderShell(root, route, { isAuthed });
      break;
    case 'root':
    default:
      if (!isAuthed) {
        navigate('#/login');
      } else {
        navigate('#/departments');
      }
      return;
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', route);

// 若 DOM 已就绪(脚本 type=module 默认 defer),直接触发
if (document.readyState !== 'loading') {
  route();
}
