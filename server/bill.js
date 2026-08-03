// 账单聚合:拉部门成员用量 → 按 spec 口径汇总。
// 内置模型(Trae):逐模型展示 tokens + 金额(basic/pay_go/total),按币种分组合计。
// 自定义模型(Custom):仅 tokens,无金额。部门合计 token 含两源,金额仅含 Trae。

import { queryUserModelUsage } from './trae.js';
import { listMembers } from './dao.js';

const MAX_SPAN_DAYS = 180;
const SEC_PER_DAY = 86400;

export function validateSpan(start, end) {
  const s = Number(start);
  const e = Number(end);
  if (!Number.isFinite(s) || !Number.isFinite(e)) {
    return { ok: false, status: 400, error: 'start / end 必须为数字(Unix 秒)' };
  }
  if (s >= e) return { ok: false, status: 400, error: 'start 必须小于 end' };
  const days = (e - s) / SEC_PER_DAY;
  if (days > MAX_SPAN_DAYS) {
    return { ok: false, status: 400, error: `时间跨度 ${days.toFixed(1)} 天,超过 ${MAX_SPAN_DAYS} 天上限` };
  }
  return { ok: true, start: s, end: e };
}

// 6 位小数字符串求和,避免浮点误差:转整数求和后还原
function sumDecimal(amountStrs) {
  const SCALE = 1e6;
  let sum = 0;
  for (const s of amountStrs) {
    if (s === null || s === undefined || s === '') continue;
    const n = Number(s);
    if (Number.isFinite(n)) sum += Math.round(n * SCALE);
  }
  // 保留 6 位小数,不省略尾零(前端按需 trim)
  const sign = sum < 0 ? '-' : '';
  const abs = Math.abs(sum);
  const intPart = Math.floor(abs / SCALE);
  const fracPart = abs % SCALE;
  return `${sign}${intPart}.${fracPart.toString().padStart(6, '0')}`;
}

export async function buildDepartmentBill(db, department, start, end) {
  const members = listMembers(db, department.id);
  if (members.length === 0) {
    return emptyBill(department, start, end);
  }
  const emails = members.map((m) => m.email);
  const { items } = await queryUserModelUsage(start, end, emails);

  const memberUsageMap = new Map();
  for (const it of items) {
    memberUsageMap.set(it.email, it.model_usage || []);
  }

  // 部门合计:token 含两源,金额仅 Trae 源、按币种
  const deptTokens = { input: 0, output: 0 };
  const deptAmountsByCurrency = {};

  const memberResults = members.map((m) => {
    const usage = memberUsageMap.get(m.email) || [];
    const traeModels = [];
    const customModels = [];
    const memTokens = { input: 0, output: 0 };
    const memAmounts = {};

    for (const u of usage) {
      const input = Number(u.usage?.input_tokens || 0);
      const output = Number(u.usage?.output_tokens || 0);
      memTokens.input += input;
      memTokens.output += output;

      const base = {
        model_name: u.model_name,
        model_type: u.model_type,
        input_tokens: input,
        output_tokens: output,
      };

      if (u.model_source === 'Trae' && u.amount && u.amount.total_amount !== undefined && u.amount.total_amount !== null) {
        const amt = {
          basic_amount: u.amount.basic_amount,
          pay_go_amount: u.amount.pay_go_amount,
          total_amount: u.amount.total_amount,
          currency: u.amount.currency || 'CNY',
        };
        traeModels.push({ ...base, amount: amt });
        const cur = amt.currency;
        memAmounts[cur] = (memAmounts[cur] || []);
        memAmounts[cur].push(amt.total_amount);
        const arr = deptAmountsByCurrency[cur] || [];
        arr.push(amt.total_amount);
        deptAmountsByCurrency[cur] = arr;
      } else {
        customModels.push(base);
      }
    }

    deptTokens.input += memTokens.input;
    deptTokens.output += memTokens.output;

    return {
      email: m.email,
      user_name: m.user_name,
      trae_models: traeModels,
      custom_models: customModels,
      member_totals: {
        tokens: memTokens,
        amounts_by_currency: stringifyAmounts(memAmounts),
      },
    };
  });

  return {
    department: { id: department.id, name: department.name },
    time_range: { start_time: start, end_time: end },
    totals: {
      tokens: deptTokens,
      amounts_by_currency: stringifyAmounts(deptAmountsByCurrency),
    },
    members: memberResults,
  };
}

function stringifyAmounts(map) {
  const out = {};
  for (const [cur, arr] of Object.entries(map)) {
    out[cur] = sumDecimal(arr);
  }
  return out;
}

function emptyBill(department, start, end) {
  return {
    department: { id: department.id, name: department.name },
    time_range: { start_time: start, end_time: end },
    totals: { tokens: { input: 0, output: 0 }, amounts_by_currency: {} },
    members: [],
  };
}
