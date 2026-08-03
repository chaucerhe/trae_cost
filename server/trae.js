// Trae OpenAPI 客户端:token 缓存 + 全局节流 + 错误重试。
// ponytail: 内存 token 缓存单进程;水平扩展时改 Redis 共享,否则多实例会各自取 token 浪费配额。

import dotenv from 'dotenv';
dotenv.config();

const TRAE_HOST = process.env.TRAE_HOST || 'https://console.enterprise.trae.cn';
const APP_ID = process.env.TRAE_APP_ID;
const APP_SECRET = process.env.TRAE_APP_SECRET;

// 节流:读 5 QPS,写 3 QPS,全局 per app credential
const READ_QPS = 5;
const WRITE_QPS = 3;
const READ_INTERVAL = 1000 / READ_QPS;
const WRITE_INTERVAL = 1000 / WRITE_QPS;

let readQueue = Promise.resolve();
let writeQueue = Promise.resolve();
let readLastScheduled = 0;
let writeLastScheduled = 0;

function throttleRead(task) {
  readQueue = readQueue.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, readLastScheduled + READ_INTERVAL - now);
    if (wait > 0) await sleep(wait);
    readLastScheduled = Date.now();
    return task();
  });
  return readQueue;
}

function throttleWrite(task) {
  writeQueue = writeQueue.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, writeLastScheduled + WRITE_INTERVAL - now);
    if (wait > 0) await sleep(wait);
    writeLastScheduled = Date.now();
    return task();
  });
  return writeQueue;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// token 缓存
let tokenCache = { token: null, expireAt: 0 }; // expireAt: ms epoch
const TOKEN_REFRESH_LEAD = 5 * 60 * 1000; // 提前 5 分钟刷新

async function fetchToken() {
  const body = { app_id: APP_ID, app_secret: APP_SECRET };
  const res = await fetch(`${TRAE_HOST}/openapi/v1/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  // 兼容两种返回结构:顶层 access_token 或 data.access_token
  const token = json.access_token || json.data?.access_token;
  const expireSec = json.expire || json.data?.expire || 7200;
  if (!res.ok || !token) {
    throw new Error(`Trae token 获取失败: HTTP ${res.status} ${JSON.stringify(json)}`);
  }
  tokenCache = {
    token,
    expireAt: Date.now() + expireSec * 1000,
  };
  return tokenCache.token;
}

async function getToken() {
  if (!tokenCache.token || Date.now() >= tokenCache.expireAt - TOKEN_REFRESH_LEAD) {
    await fetchToken();
  }
  return tokenCache.token;
}

// 强制刷新(收到 1002 时调用)
async function refreshToken() {
  tokenCache = { token: null, expireAt: 0 };
  return fetchToken();
}

// 通用请求封装:自动带 token,1002 重试一次,429 退避重试一次
async function traeRequest(pathname, { method = 'GET', body, isWrite = false } = {}) {
  const doFetch = async (token) => {
    const opts = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    return fetch(`${TRAE_HOST}${pathname}`, opts);
  };

  const runner = isWrite ? throttleWrite : throttleRead;

  return runner(async () => {
    let token = await getToken();
    let res = await doFetch(token);
    let json = await safeJson(res);

    // 1002 token 过期:重新取 token 并重试一次
    if (json && json.code === 1002) {
      token = await refreshToken();
      res = await doFetch(token);
      json = await safeJson(res);
    }

    // 429 限流:读 Retry-After 等待后重试一次
    if (res.status === 429) {
      const retryAfter = parseFloat(res.headers.get('Retry-After') || '1');
      await sleep(retryAfter * 1000);
      token = await getToken();
      res = await doFetch(token);
      json = await safeJson(res);
    }

    if (!res.ok) {
      const err = new Error(`Trae API ${pathname} 失败: HTTP ${res.status} ${JSON.stringify(json)}`);
      err.status = res.status;
      err.payload = json;
      throw err;
    }
    if (json && json.code !== 0 && json.code !== undefined) {
      const err = new Error(`Trae API ${pathname} 业务错误: code=${json.code} ${json.message || ''}`);
      err.payload = json;
      throw err;
    }
    return json;
  });
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// listUsers 透传分页
export async function listUsers(page = 1, pageSize = 100) {
  const json = await traeRequest(
    `/openapi/v1/users?page=${page}&page_size=${pageSize}`
  );
  return json.data;
}

// queryUserModelUsage:单批 ≤ 100 人,超出自动分批并合并
// emails 与 user_ids 都可为空数组,但 Trae 要求至少其一非空
export async function queryUserModelUsage(startTime, endTime, emails = [], userIds = []) {
  const MAX = 100;
  // 优先用 emails(若同时给 emails 与 userIds,Trae 会去重)
  const primary = emails.length > 0 ? emails : userIds;
  if (primary.length === 0) {
    return { items: [] };
  }
  const key = emails.length > 0 ? 'emails' : 'user_ids';

  const batches = [];
  for (let i = 0; i < primary.length; i += MAX) {
    batches.push(primary.slice(i, i + MAX));
  }

  const results = [];
  for (const batch of batches) {
    const payload = { start_time: startTime, end_time: endTime };
    payload[key] = batch;
    const json = await traeRequest('/openapi/v1/statistics/user-model-usage', {
      method: 'POST',
      body: payload,
      isWrite: false,
    });
    if (json.data && Array.isArray(json.data.items)) {
      results.push(...json.data.items);
    }
  }
  return { items: results };
}

// 供 selfcheck / 联调测试使用
export async function pingToken() {
  await fetchToken();
  return { ok: true, expireAt: tokenCache.expireAt };
}

export { traeRequest };
