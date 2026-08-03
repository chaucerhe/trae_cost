// 主应用 shell:左 rail(部门列表 / 新建 / 回收站)+ 右 main(标题 + tabs)
import { api } from '../api.js';
import { h, clear, toast, navigate, fmtInt, modal } from '../ui.js';
import { renderMembers } from './members.js';
import { renderBill } from './bill.js';
import { setAuthed } from '../main.js';

export async function renderShell(root, route, auth) {
  clear(root);

  // 全局状态
  const state = {
    departments: [],
    deptMemberCounts: {}, // id -> count
    selectedDept: null,
    loadingDepts: true,
  };

  // ---- 左 rail ----
  const railList = h('div.rail-list', { id: 'rail-list' });
  const rail = h('aside.rail', {}, [
    h('div.rail-brand', {}, [
      h('div.rail-brand-mark', {}, 'COST · CTL'),
      h('div.rail-brand-title', {}, '部门成本看板'),
      h('div.rail-brand-sub', {}, 'Trae 企业版 · 用量核算'),
    ]),
    h('div.rail-section-label', {}, '部门'),
    railList,
    h('div.rail-footer', {}, [
      h('button.btn.btn--accent.btn--sm', {
        type: 'button',
        onclick: () => promptCreateDepartment(state),
      }, '+ 新建部门'),
      h('div.rail-footer-links', {}, [
        h('a.rail-link', {
          href: '#/trash',
          onclick: (e) => { e.preventDefault(); navigate('#/trash'); },
        }, ['回收站', h('span', { 'aria-hidden': 'true' }, '→')]),
        h('button.rail-link.logout-link', {
          type: 'button',
          'aria-label': '退出登录',
          onclick: async () => {
            await api.logout();
            setAuthed(false);
            navigate('#/login');
          },
        }, ['退出登录', h('span', { 'aria-hidden': 'true' }, '↩')]),
      ]),
    ]),
  ]);

  // ---- 右 main ----
  const main = h('main.main', { id: 'main' });

  const shell = h('div.shell', {}, [rail, main]);
  root.appendChild(shell);

  // 监听部门数据变化(增删改成员后刷新 rail 的 count)
  state.notifyDeptChanged = async () => {
    await loadDepartments(state, route);
    if (route.deptId) await loadSelectedDept(state, route);
    renderMainContent(main, route, state);
  };

  // 初始加载部门列表
  await loadDepartments(state, route);
  if (route.deptId) await loadSelectedDept(state, route);
  renderMainContent(main, route, state);
}

/* ---------- 加载部门列表 ---------- */
async function loadDepartments(state, route) {
  state.loadingDepts = true;
  renderRailLoading();
  const r = await api.listDepartments();
  state.loadingDepts = false;
  if (!r.ok) {
    if (r.status === 401) { navigate('#/login'); return; }
    toast(r.error || '部门列表加载失败', 'error');
    state.departments = [];
  } else {
    state.departments = r.data || [];
  }
  // 成员计数:member_count 字段可能不存在,逐部门拉一次(数据量小可接受)
  // ponytail: N+1 查询,部门多时改后端一次性返回;当前单租户部门数有限。
  await fillMemberCounts(state);
  renderRailList(state, route);
}

async function fillMemberCounts(state) {
  const tasks = state.departments.map(async (d) => {
    const r = await api.listMembers(d.id);
    state.deptMemberCounts[d.id] = r.ok ? (r.data?.length || 0) : 0;
  });
  await Promise.all(tasks);
}

async function loadSelectedDept(state, route) {
  if (!route.deptId) {
    state.selectedDept = null;
    return;
  }
  // 优先用列表里已有的(避免多一次请求)
  const fromList = state.departments.find((d) => d.id === route.deptId);
  if (fromList) {
    state.selectedDept = fromList;
    return;
  }
  const r = await api.getDepartment(route.deptId);
  if (r.ok) state.selectedDept = r.data;
  else state.selectedDept = null;
}

/* ---------- rail 渲染 ---------- */
function renderRailLoading() {
  const list = document.getElementById('rail-list');
  if (!list) return;
  clear(list);
  for (let i = 0; i < 3; i++) {
    list.appendChild(
      h('div.rail-item', {}, [
        h('div.skeleton.skeleton-line', { style: { width: '70%', height: '13px' } }),
        h('div.skeleton', { style: { width: '24px', height: '11px' } }),
      ])
    );
  }
}

function renderRailList(state, route) {
  const list = document.getElementById('rail-list');
  if (!list) return;
  clear(list);

  if (state.departments.length === 0) {
    list.appendChild(
      h('div', { style: { padding: '16px 12px', color: 'var(--ink-3)', fontSize: '12px' } },
        '尚未创建部门')
    );
    return;
  }

  state.departments.forEach((d, i) => {
    const isActive = route.deptId === d.id;
    const count = state.deptMemberCounts[d.id] ?? null;
    const item = h('div.rail-item.fade-up' + (isActive ? '.is-active' : ''), {
      style: { animationDelay: `${i * 40}ms` },
      role: 'button',
      tabindex: '0',
      'aria-current': isActive ? 'true' : 'false',
      title: d.name, // 长名截断时显示原生 tooltip
      onclick: () => navigate(`#/departments/${d.id}/members`),
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigate(`#/departments/${d.id}/members`);
        }
      },
    }, [
      h('span.rail-item-name', {}, d.name),
      count != null
        ? h('span.rail-item-count', {}, fmtInt(count))
        : null,
    ]);
    list.appendChild(item);
  });
}

/* ---------- 主区内容 ---------- */
function renderMainContent(main, route, state) {
  clear(main);

  if (!route.deptId) {
    // 未选部门
    renderNoSelection(main, state);
    return;
  }
  if (!state.selectedDept) {
    main.appendChild(h('div.empty-state.is-error', {}, [
      h('div.empty-state-eyebrow', {}, 'NOT FOUND'),
      h('h2.empty-state-title', {}, '部门不存在'),
      h('p.empty-state-hint', {}, '该部门可能已被删除,请从左侧选择其他部门。'),
    ]));
    return;
  }

  const dept = state.selectedDept;
  const tab = route.tab === 'bill' ? 'bill' : 'members';

  // header
  main.appendChild(h('div.main-header.fade-up', {}, [
    h('div.main-header-left', {}, [
      h('div.main-header-eyebrow', {}, `部门 · #${dept.id}`),
      h('h1.main-header-title', {}, dept.name),
    ]),
    h('div', { style: { display: 'flex', gap: '12px' } }, [
      h('button.btn--danger-text', {
        type: 'button',
        'aria-label': `删除部门 ${dept.name}`,
        onclick: async () => {
          if (!confirm(`确认删除部门「${dept.name}」?关联成员将一并移入回收站,可在 30 天内恢复。`)) return;
          const r = await api.deleteDepartment(dept.id);
          if (r.ok) {
            toast(`已删除「${dept.name}」`, 'ok');
            navigate('#/departments');
          } else {
            toast(r.error || '删除失败', 'error');
          }
        },
      }, '删除部门'),
      h('button.btn--text', {
        type: 'button',
        'aria-label': `重命名部门 ${dept.name}`,
        onclick: async () => {
          const name = await modal({
            title: '重命名部门',
            label: 'DEPARTMENT',
            initialValue: dept.name,
            confirmText: '保存',
            validate: (v) => (!v ? '名称不能为空' : null),
          });
          if (name === null) return;
          const r = await api.updateDepartment(dept.id, name);
          if (r.ok) { toast('已重命名', 'ok'); state.notifyDeptChanged(); }
          else toast(r.error || '重命名失败', 'error');
        },
      }, '重命名'),
    ]),
  ]));

  // tabs — 用 <button> 元素保证键盘可达,role=tab + aria-selected
  const tabs = h('div.tabs.fade-up', { style: { animationDelay: '60ms' }, role: 'tablist' }, [
    h('button.tab' + (tab === 'members' ? '.is-active' : ''), {
      type: 'button',
      role: 'tab',
      'aria-selected': tab === 'members' ? 'true' : 'false',
      onclick: () => navigate(`#/departments/${dept.id}/members`),
    }, '成员管理'),
    h('button.tab' + (tab === 'bill' ? '.is-active' : ''), {
      type: 'button',
      role: 'tab',
      'aria-selected': tab === 'bill' ? 'true' : 'false',
      onclick: () => navigate(`#/departments/${dept.id}/bill`),
    }, '账单'),
  ]);
  main.appendChild(h('div', { style: { marginBottom: '24px' } }, tabs));

  // 内容区
  const content = h('div');
  main.appendChild(content);

  if (tab === 'members') {
    renderMembers(content, { dept, onDeptChanged: () => state.notifyDeptChanged() });
  } else {
    renderBill(content, { dept });
  }
}

function renderNoSelection(main, state) {
  if (state.departments.length === 0) {
    main.appendChild(h('div.empty-state.fade-up', { style: { marginTop: '60px' } }, [
      h('div.empty-state-eyebrow', {}, 'EMPTY'),
      h('h2.empty-state-title', {}, '尚未创建部门'),
      h('p.empty-state-hint', {}, '创建第一个部门以开始管理成员与核算成本。'),
      h('button.btn.btn--accent', {
        type: 'button',
        onclick: () => promptCreateDepartment(state),
      }, '创建部门'),
    ]));
    return;
  }
  main.appendChild(h('div.empty-state.fade-up', { style: { marginTop: '60px' } }, [
    h('div.empty-state-eyebrow', {}, 'SELECT'),
    h('h2.empty-state-title', {}, '从左侧选择部门'),
    h('p.empty-state-hint', {}, '选择一个部门以查看其成员名单与账单。'),
  ]));
}

/* ---------- 新建部门 ---------- */
async function promptCreateDepartment(state) {
  const name = await modal({
    title: '新建部门',
    label: 'DEPARTMENT',
    placeholder: '输入部门名称',
    confirmText: '创建',
    validate: (v) => (!v ? '名称不能为空' : null),
  });
  if (name === null) return;
  const r = await api.createDepartment(name);
  if (r.ok) {
    toast(`已创建「${name}」`, 'ok');
    await loadDepartments(state, { deptId: r.data.id });
    navigate(`#/departments/${r.data.id}/members`);
  } else if (r.status === 409) {
    toast('部门名称已存在', 'error');
  } else {
    toast(r.error || '创建失败', 'error');
  }
}
