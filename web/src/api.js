// API 封装:统一 fetch,自动处理 JSON / 错误 / 凭证。
// ponytail: 单租户本地部署,credentials:'include' 即可;若上 SaaS 需补 CSRF/refresh。

const BASE = '/api';

/**
 * 统一请求入口。返回 { ok, status, data, error }。
 * 401 时由调用方决定是否跳转登录。
 */
async function request(method, path, { body, query } = {}) {
  let url = BASE + path;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue;
      qs.append(k, v);
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  const opts = {
    method,
    headers: {},
    credentials: 'include',
  };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    // 网络错误(后端未启动 / 断网)
    return { ok: false, status: 0, error: '网络连接失败,请检查后端服务', networkError: true };
  }
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const error =
      (data && (data.error || data.message)) ||
      `请求失败 (HTTP ${res.status})`;
    return { ok: false, status: res.status, error, data };
  }
  return { ok: true, status: res.status, data };
}

export const api = {
  // auth
  login: (password) => request('POST', '/auth/login', { body: { password } }),
  logout: () => request('POST', '/auth/logout'),
  health: () => request('GET', '/health'),

  // departments
  listDepartments: () => request('GET', '/departments'),
  createDepartment: (name) => request('POST', '/departments', { body: { name } }),
  getDepartment: (id) => request('GET', `/departments/${id}`),
  updateDepartment: (id, name) => request('PATCH', `/departments/${id}`, { body: { name } }),
  deleteDepartment: (id) => request('DELETE', `/departments/${id}`),
  restoreDepartment: (id) => request('POST', `/departments/${id}/restore`),
  listTrash: () => request('GET', '/departments/trash'),

  // members
  listMembers: (deptId) => request('GET', `/departments/${deptId}/members`),
  addMember: (deptId, { email, user_id_str, user_name }) =>
    request('POST', `/departments/${deptId}/members`, {
      body: { email, user_id_str, user_name },
    }),
  deleteMember: (deptId, memberId) =>
    request('DELETE', `/departments/${deptId}/members/${memberId}`),

  // trae users
  listTraeUsers: (page = 1, pageSize = 100) =>
    request('GET', '/trae/users', { query: { page, page_size: pageSize } }),

  // bill
  getBill: (deptId, startSec, endSec) =>
    request('GET', `/departments/${deptId}/bill`, { query: { start: startSec, end: endSec } }),
};
