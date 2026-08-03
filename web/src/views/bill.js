// 账单视图:时间区间 + 3 张摘要卡片 + 成员明细(可排序 / 可展开)
import { api } from '../api.js';
import {
  h, clear, fmtInt, fmtAmount, currencySymbol,
  dateStrToSec, todayDateStr, firstOfMonthDateStr,
  skeletonRow,
} from '../ui.js';

const MAX_SPAN_DAYS = 180;

export function renderBill(root, { dept }) {
  clear(root);

  // 本视图状态
  const state = {
    startStr: firstOfMonthDateStr(),
    endStr: todayDateStr(),
    bill: null,
    loading: false,
    error: null,
    sortKey: 'total', // input | output | total | amount
    sortDir: 'desc',
    expanded: new Set(), // email set
  };

  const rangeBlock = renderRangeBlock(state, () => loadBill());
  const summaryWrap = h('div');
  const detailWrap = h('div');

  root.append(rangeBlock, summaryWrap, detailWrap);

  // 初始加载
  loadBill();

  async function loadBill() {
    const startSec = dateStrToSec(state.startStr);
    const endSec = dateStrToSec(state.endStr);
    // 端值用 end 当天 23:59:59
    const endSecEod = endSec != null ? endSec + 86399 : null;

    // 客户端校验:跨度
    const rangeErrEl = document.getElementById('bill-range-error');
    if (rangeErrEl) rangeErrEl.remove();
    if (startSec == null || endSecEod == null) {
      renderRangeError(rangeBlock, '请选择有效的开始与结束日期');
      return;
    }
    if (startSec >= endSecEod) {
      renderRangeError(rangeBlock, '开始日期需早于结束日期');
      return;
    }
    const days = (endSecEod - startSec) / 86400;
    if (days > MAX_SPAN_DAYS) {
      renderRangeError(rangeBlock, `时间跨度 ${days.toFixed(1)} 天,超过 ${MAX_SPAN_DAYS} 天上限`);
      return;
    }

    state.loading = true;
    state.error = null;
    state.bill = null;
    state.expanded.clear();
    summaryWrap.setAttribute('aria-busy', 'true');
    detailWrap.setAttribute('aria-busy', 'true');
    renderSummaryLoading(summaryWrap);
    renderDetailLoading(detailWrap);

    const r = await api.getBill(dept.id, startSec, endSecEod);
    state.loading = false;
    summaryWrap.removeAttribute('aria-busy');
    detailWrap.removeAttribute('aria-busy');
    if (!r.ok) {
      state.error = r;
      renderSummaryError(summaryWrap, r);
      renderDetailError(detailWrap, r);
      return;
    }
    state.bill = r.data;
    renderSummary(summaryWrap, state);
    renderDetail(detailWrap, state);
  }
}

/* ---------- 时间区间 ---------- */
function renderRangeBlock(state, onSubmit) {
  const startInput = h('input.input', {
    type: 'date',
    id: 'bill-start',
    value: state.startStr,
    onchange: (e) => { state.startStr = e.target.value; },
  });
  const endInput = h('input.input', {
    type: 'date',
    id: 'bill-end',
    value: state.endStr,
    onchange: (e) => { state.endStr = e.target.value; },
  });
  const submitBtn = h('button.btn.btn--accent.btn--sm', {
    type: 'button',
    onclick: onSubmit,
  }, '查询');

  return h('div.bill-range.fade-up', {}, [
    h('label.field', { for: 'bill-start' }, [
      h('span.field-label', {}, '开始日期'),
      startInput,
    ]),
    h('label.field', { for: 'bill-end' }, [
      h('span.field-label', {}, '结束日期'),
      endInput,
    ]),
    h('div', { style: { marginBottom: '0' } }, submitBtn),
    h('div.inline-hint', { style: { marginBottom: '0', flex: '1 1 100%' } },
      `单次查询 ≤ ${MAX_SPAN_DAYS} 天 · 默认本月`),
  ]);
}

function renderRangeError(rangeBlock, msg) {
  const existing = document.getElementById('bill-range-error');
  if (existing) existing.remove();
  rangeBlock.appendChild(
    h('div.inline-error', { id: 'bill-range-error', style: { flex: '1 1 100%' } }, msg)
  );
}

/* ---------- 摘要卡片 ---------- */
function renderSummaryLoading(wrap) {
  clear(wrap);
  wrap.appendChild(h('div.summary-row', {}, [0, 1, 2].map(() =>
    h('div.summary-card', {}, [
      h('div.skeleton.skeleton-line.short', { style: { height: '10px' } }),
      h('div.skeleton', { style: { height: '40px', width: '160px' } }),
      h('div.skeleton.skeleton-line.short'),
    ])
  )));
}

function renderSummaryError(wrap, r) {
  clear(wrap);
  wrap.appendChild(h('div.empty-state.is-error', {}, [
    h('div.empty-state-eyebrow', {}, 'ERROR'),
    h('h2.empty-state-title', {}, '账单加载失败'),
    h('p.empty-state-hint', {}, describeError(r)),
  ]));
}

function renderSummary(wrap, state) {
  clear(wrap);
  const bill = state.bill;
  const totals = bill.totals || {};
  const tokens = totals.tokens || { input: 0, output: 0 };
  const amounts = totals.amounts_by_currency || {};
  const memberCount = (bill.members || []).length;

  const totalTokens = (tokens.input || 0) + (tokens.output || 0);

  // 卡片 1:总 token — 主数字 dominant,input/output 作为 sub
  const card1 = h('div.summary-card.fade-up', {}, [
    h('div.summary-card-label', {}, '总 Token 消耗'),
    h('div.summary-big', {}, fmtInt(totalTokens)),
    h('div.summary-sub', {}, [
      '输入 ',
      h('span.mono', {}, fmtInt(tokens.input || 0)),
      '  ·  输出 ',
      h('span.mono', {}, fmtInt(tokens.output || 0)),
    ]),
  ]);

  // 卡片 2:消耗金额 — 多币种分行,币种 tag 左对齐 + 数字右对齐(tabular-nums 小数点对齐)
  const curKeys = Object.keys(amounts);
  const card2 = h('div.summary-card.fade-up', { style: { animationDelay: '80ms' } }, [
    h('div.summary-card-label', {}, '消耗金额'),
    curKeys.length > 0
      ? h('div.summary-amounts', {}, curKeys.map((cur) =>
          h('div.summary-amount-line', {}, [
            h('span.cur', {}, cur),
            h('span.amt', {}, currencySymbol(cur) + fmtAmount(amounts[cur])),
          ])
        ))
      : h('div.summary-amount-line.is-empty', {}, '—'),
    h('div.summary-sub', {}, '仅含 Trae 内置模型'),
  ]);

  // 卡片 3:成员数
  const card3 = h('div.summary-card.fade-up', { style: { animationDelay: '160ms' } }, [
    h('div.summary-card-label', {}, '成员数'),
    h('div.summary-big', {}, fmtInt(memberCount)),
    h('div.summary-sub', {}, '本部门参与统计的成员'),
  ]);

  wrap.appendChild(h('div.summary-row', {}, [card1, card2, card3]));
}

/* ---------- 账单明细 ---------- */
function renderDetailLoading(wrap) {
  clear(wrap);
  wrap.appendChild(h('div.bill-section-head', {}, [
    h('div.bill-section-title', {}, '账单明细'),
  ]));
  wrap.appendChild(h('div.bill-table-wrap', {}, h('table.bill-table', {}, [
    h('thead', {}, h('tr', {}, [
      h('th', { style: { width: '28px' } }, ''),
      h('th', {}, '成员'),
      h('th', {}, '模型'),
      h('th', {}, '来源'),
      h('th.num', {}, '输入'),
      h('th.num', {}, '输出'),
      h('th.num', {}, '消耗金额'),
    ])),
    h('tbody', {}, [skeletonRow(7), skeletonRow(7), skeletonRow(7)]),
  ])));
}

function renderDetailError(wrap, r) {
  clear(wrap);
  wrap.appendChild(h('div.empty-state.is-error', {}, [
    h('div.empty-state-eyebrow', {}, 'ERROR'),
    h('h2.empty-state-title', {}, '明细加载失败'),
    h('p.empty-state-hint', {}, describeError(r)),
  ]));
}

function renderDetail(wrap, state) {
  clear(wrap);
  const bill = state.bill;
  const members = bill.members || [];

  if (members.length === 0) {
    wrap.appendChild(h('div.empty-state.fade-up', {}, [
      h('div.empty-state-eyebrow', {}, 'NO DATA'),
      h('h2.empty-state-title', {}, '所选时间区间内无用量数据'),
      h('p.empty-state-hint', {}, '尝试调整时间区间,或先在「成员管理」中添加成员。'),
    ]));
    return;
  }

  // 扁平化为模型行:每成员每模型一行,带 source 标记与 amount(仅 Trae 有)
  const rows = flattenToModelRows(members);
  const sorted = sortModelRows(rows, state.sortKey, state.sortDir);

  wrap.appendChild(h('div.bill-section-head', {}, [
    h('div.bill-section-title', {}, '账单明细'),
    h('div.tracked-sm.muted', {}, `共 ${rows.length} 行 · ${members.length} 人`),
  ]));

  let currentThead = buildThead();
  function buildThead() {
    return h('thead', {}, h('tr', {}, [
      h('th', { style: { width: '28px' } }, ''),
      thSortable('成员', 'member', state, rerenderDetail),
      thSortable('模型', 'model', state, rerenderDetail),
      h('th', {}, '来源'),
      thSortable('输入', 'input', state, rerenderDetail),
      thSortable('输出', 'output', state, rerenderDetail),
      thSortable('消耗金额', 'amount', state, rerenderDetail),
    ]));
  }

  function rerenderDetail() {
    const tbody = document.getElementById('bill-tbody');
    if (!tbody) return;
    clear(tbody);
    const reSorted = sortModelRows(rows, state.sortKey, state.sortDir);
    reSorted.forEach((r, i) => tbody.appendChild(renderModelRow(r, state, rerenderDetail, i)));
    const newHead = buildThead();
    currentThead.replaceWith(newHead);
    currentThead = newHead;
  }

  const tbody = h('tbody', { id: 'bill-tbody' }, sorted.map((r, i) =>
    renderModelRow(r, state, rerenderDetail, i)
  ));

  const table = h('table.bill-table', {}, [currentThead, tbody]);
  wrap.appendChild(h('div.bill-table-wrap.fade-up', {}, table));
}

// 把 members 扁平化为模型粒度行;同一成员多模型 → 多行
function flattenToModelRows(members) {
  const out = [];
  for (const m of members) {
    const email = m.email || '';
    const name = m.user_name || '(未命名)';
    for (const u of (m.trae_models || [])) {
      out.push({
        email, name,
        model_name: u.model_name || '—',
        source: 'Trae',
        input: u.input_tokens || 0,
        output: u.output_tokens || 0,
        amount: u.amount?.total_amount,
        currency: u.amount?.currency,
        basic: u.amount?.basic_amount,
        pay_go: u.amount?.pay_go_amount,
      });
    }
    for (const u of (m.custom_models || [])) {
      out.push({
        email, name,
        model_name: u.model_name || '—',
        source: 'Custom',
        input: u.input_tokens || 0,
        output: u.output_tokens || 0,
        amount: null, currency: null, basic: null, pay_go: null,
      });
    }
  }
  return out;
}

function renderModelRow(r, state, onRerender, idx) {
  const isExpanded = state.expanded.has(r.email);
  const totalTokens = r.input + r.output;
  // 金额:Trae 显示,Customer 显示 "—"
  const amountStr = r.source === 'Trae' && r.amount != null
    ? `${currencySymbol(r.currency || 'CNY')}${fmtAmount(r.amount)}`
    : '—';
  const amountTitle = r.source === 'Trae' && r.amount != null
    ? `基础 ${fmtAmount(r.basic)} · 按量 ${fmtAmount(r.pay_go)} · ${r.currency}`
    : '自定义模型不计金额';

  const toggleBtn = h('button.toggle-cell', {
    type: 'button',
    'aria-expanded': isExpanded ? 'true' : 'false',
    'aria-label': isExpanded ? `收起 ${r.name} 的成员汇总` : `展开 ${r.name} 的成员汇总`,
    onclick: () => {
      if (state.expanded.has(r.email)) state.expanded.delete(r.email);
      else state.expanded.add(r.email);
      onRerender();
    },
  }, h('span.caret', { 'aria-hidden': 'true' }, '▸'));

  const mainRow = h('tr' + (isExpanded ? '.is-expanded' : ''), {
    style: { animationDelay: `${Math.min(idx * 30, 400)}ms` },
  }, [
    h('td', {}, toggleBtn),
    h('td.col-member', {}, [
      h('span.col-member-name', { title: r.name }, r.name),
      h('span.col-member-email', { title: r.email || '—' }, r.email || '—'),
    ]),
    h('td.col-model', {}, h('span', { title: r.model_name }, r.model_name)),
    h('td', {}, h('span.source-tag.source-' + r.source.toLowerCase(), {}, r.source)),
    h('td.num', {}, fmtInt(r.input)),
    h('td.num', {}, fmtInt(r.output)),
    h('td.col-amount', { title: amountTitle }, amountStr),
  ]);

  if (isExpanded) {
    // 展开显示该成员的全部模型汇总 + token/金额小计
    const detailRow = h('tr.detail-row', {}, h('td', { colspan: 7 }, renderMemberSummary(r.email, state.bill)));
    return [mainRow, detailRow];
  }
  return mainRow;
}

// 展开行:列出该成员所有模型 + 该成员 token/金额小计
function renderMemberSummary(email, bill) {
  const m = (bill.members || []).find((x) => x.email === email);
  if (!m) return h('div', {}, '—');
  const t = m.member_totals?.tokens || { input: 0, output: 0 };
  const total = (t.input || 0) + (t.output || 0);
  const amounts = m.member_totals?.amounts_by_currency || {};
  const curKeys = Object.keys(amounts);
  const subtotalStr = curKeys.length > 0
    ? curKeys.map((cur) => `${cur} ${currencySymbol(cur)}${fmtAmount(amounts[cur])}`).join(' · ')
    : '—';

  return h('div.detail-inner', {}, [
    h('div.detail-col', {}, [
      h('div.detail-subhead', {}, `${m.user_name || '(未命名)'} · 全部模型`),
      h('div.sub-table-scroll', {}, h('table.sub-table', {}, [
        h('thead', {}, h('tr', {}, [
          h('th', {}, '模型'),
          h('th', {}, '来源'),
          h('th.num', {}, '输入'),
          h('th.num', {}, '输出'),
          h('th.num', {}, '合计'),
          h('th.num', {}, '基础'),
          h('th.num', {}, '按量'),
          h('th.num', {}, '金额'),
          h('th', {}, '币种'),
        ])),
        h('tbody', {}, [
          ...(m.trae_models || []).map((u) => h('tr', {}, [
            h('td', {}, u.model_name || '—'),
            h('td', {}, h('span.source-tag.source-trae', {}, 'Trae')),
            h('td.num', {}, fmtInt(u.input_tokens || 0)),
            h('td.num', {}, fmtInt(u.output_tokens || 0)),
            h('td.num', {}, fmtInt((u.input_tokens || 0) + (u.output_tokens || 0))),
            h('td.num', {}, fmtAmount(u.amount?.basic_amount)),
            h('td.num', {}, fmtAmount(u.amount?.pay_go_amount)),
            h('td.num', {}, fmtAmount(u.amount?.total_amount)),
            h('td', {}, h('span.cur-tag', {}, u.amount?.currency || '—')),
          ])),
          ...(m.custom_models || []).map((u) => h('tr', {}, [
            h('td', {}, u.model_name || '—'),
            h('td', {}, h('span.source-tag.source-custom', {}, 'Custom')),
            h('td.num', {}, fmtInt(u.input_tokens || 0)),
            h('td.num', {}, fmtInt(u.output_tokens || 0)),
            h('td.num', {}, fmtInt((u.input_tokens || 0) + (u.output_tokens || 0))),
            h('td.num', {}, '—'),
            h('td.num', {}, '—'),
            h('td.num', {}, '—'),
            h('td', {}, '—'),
          ])),
        ]),
      ])),
    ]),
    h('div.detail-col', {}, [
      h('div.detail-subhead', {}, '成员小计'),
      h('div.member-summary-block', {}, [
        h('div.member-summary-line', {}, [
          h('span.ms-label', {}, 'Token 合计'),
          h('span.ms-value.mono', {}, `${fmtInt(total)} (输入 ${fmtInt(t.input || 0)} · 输出 ${fmtInt(t.output || 0)})`),
        ]),
        h('div.member-summary-line', {}, [
          h('span.ms-label', {}, '消耗金额'),
          h('span.ms-value.mono', { title: '仅 Trae 内置模型' }, subtotalStr),
        ]),
        h('div.member-summary-line', {}, [
          h('span.ms-label', {}, '模型数'),
          h('span.ms-value.mono', {}, String((m.trae_models?.length || 0) + (m.custom_models?.length || 0))),
        ]),
      ]),
    ]),
  ]);
}

function thSortable(label, key, state, onClick) {
  const isActive = state.sortKey === key;
  const ind = isActive ? (state.sortDir === 'desc' ? '↓' : '↑') : '';
  const ariaSort = isActive
    ? (state.sortDir === 'desc' ? 'descending' : 'ascending')
    : 'none';
  return h('th.num.sortable' + (isActive ? '.is-active' : ''), {
    'aria-sort': ariaSort,
  }, h('button', {
    type: 'button',
    onclick: () => {
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.sortKey = key;
        state.sortDir = 'desc';
      }
      onClick();
    },
  }, [label, ind ? h('span.sort-ind', { 'aria-hidden': 'true' }, ind) : '']));
}

/* ---------- 排序(模型行粒度) ---------- */
function sortModelRows(rows, key, dir) {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let va, vb;
    if (key === 'member') {
      va = (a.name || '').toLowerCase();
      vb = (b.name || '').toLowerCase();
      if (va < vb) return -1 * sign;
      if (va > vb) return 1 * sign;
      return 0;
    }
    if (key === 'model') {
      va = (a.model_name || '').toLowerCase();
      vb = (b.model_name || '').toLowerCase();
      if (va < vb) return -1 * sign;
      if (va > vb) return 1 * sign;
      return 0;
    }
    if (key === 'input') { va = a.input; vb = b.input; }
    else if (key === 'output') { va = a.output; vb = b.output; }
    else if (key === 'amount') {
      va = a.source === 'Trae' ? (Number(a.amount) || 0) : 0;
      vb = b.source === 'Trae' ? (Number(b.amount) || 0) : 0;
    } else { va = 0; vb = 0; }
    if (va < vb) return -1 * sign;
    if (va > vb) return 1 * sign;
    return 0;
  });
}

function sumAmounts(map) {
  let s = 0;
  for (const v of Object.values(map || {})) s += Number(v) || 0;
  return s;
}

/* ---------- 错误描述 ---------- */
function describeError(r) {
  if (r.networkError) return '网络连接失败,请检查后端服务是否运行';
  if (r.status === 429) return 'Trae API 限流,请稍后重试';
  if (r.status === 502) return 'Trae API 调用失败,请检查凭据或稍后重试';
  if (r.status === 401) return '会话已过期,请重新登录';
  return r.error || '未知错误';
}
