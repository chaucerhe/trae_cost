// 成员管理视图:Trae 成员选择 + 添加成员 + 成员列表
import { api } from '../api.js';
import {
  h, clear, fmtDateTime, toast, skeletonRow,
} from '../ui.js';

export async function renderMembers(root, { dept, onDeptChanged }) {
  clear(root);
  root.appendChild(renderAddMemberBlock(dept, onDeptChanged));
  root.appendChild(await renderMemberList(dept, onDeptChanged));
}

/* ---------- 添加成员块 ---------- */
function renderAddMemberBlock(dept, onDeptChanged) {
  const submitBtn = h('button.btn.btn--accent', { type: 'submit' }, '添加成员');
  const errorBox = h('div.inline-error', { style: { display: 'none' } }, '');

  const select = h('select.input', { id: 'trae-user-select' }, [
    h('option', { value: '' }, '— 选择 Trae 成员 —'),
  ]);
  const loadingOpt = h('option', { disabled: true, selected: true }, '加载成员列表…');
  select.appendChild(loadingOpt);

  let traeUsers = [];

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.style.display = msg ? 'block' : 'none';
  };

  (async () => {
    try {
      const users = await fetchAllTraeUsers();
      traeUsers = users;
      select.removeChild(loadingOpt);
      users.forEach((u) => {
        const label = `${u.user_name || '(未命名)'} (${u.email || '—'})`;
        select.appendChild(h('option', { value: u.user_id_str || u.email || '' }, label));
      });
    } catch (e) {
      loadingOpt.textContent = '成员列表加载失败';
      showError(e.message || '成员列表加载失败');
    }
  })();

  const form = h('form.add-member-grid', {
    onsubmit: async (e) => {
      e.preventDefault();
      showError('');
      select.classList.remove('has-error');
      const val = select.value;
      if (!val) {
        showError('请选择成员');
        select.classList.add('has-error');
        select.focus();
        return;
      }
      const user = traeUsers.find((u) => (u.user_id_str || u.email) === val);
      if (!user) {
        showError('所选成员无效');
        return;
      }
      const { email, user_id_str, user_name } = user;
      submitBtn.disabled = true;
      submitBtn.textContent = '添加中…';
      form.setAttribute('aria-busy', 'true');
      const r = await api.addMember(dept.id, { email, user_id_str, user_name });
      form.removeAttribute('aria-busy');
      submitBtn.disabled = false;
      submitBtn.textContent = '添加成员';
      if (r.ok) {
        toast(`已添加「${user_name || email}」`, 'ok');
        select.value = '';
        onDeptChanged();
      } else if (r.status === 409 && r.data && r.data.current_department_name) {
        showError(`已在部门「${r.data.current_department_name}」,如需调整请先从原部门移除`);
      } else if (r.status === 404) {
        showError(r.error || '该邮箱不在 Trae 成员列表中');
      } else {
        showError(r.error || '添加失败');
      }
    },
  }, [
    h('label.field', { for: 'trae-user-select' }, [
      h('span.field-label', {}, '选择 Trae 成员'),
      select,
    ]),
    h('div.add-member-submit-cell', {}, submitBtn),
  ]);

  return h('div.add-member-block.fade-up', {}, [
    h('div.add-member-block-title', {}, '添加成员'),
    form,
    errorBox,
    h('div.inline-hint', {}, '从 Trae 成员列表中选择;成员同一时间仅属一个部门。'),
  ]);
}

async function fetchAllTraeUsers() {
  const pageSize = 100;
  let page = 1;
  let all = [];
  while (true) {
    const r = await api.listTraeUsers(page, pageSize);
    if (!r.ok) throw new Error(r.error || '加载失败');
    const items = r.data.items || [];
    all = all.concat(items);
    const total = r.data.pagination?.total || 0;
    if (all.length >= total || items.length === 0) break;
    page++;
  }
  return all;
}

/* ---------- 成员列表 ---------- */
async function renderMemberList(dept, onDeptChanged) {
  const wrap = h('div');
  wrap.appendChild(h('div.bill-section-head', {}, [
    h('div.bill-section-title', {}, '成员名单'),
  ]));
  const tableWrap = h('div.bill-table-wrap');
  wrap.appendChild(tableWrap);
  renderListLoading(tableWrap);

  const r = await api.listMembers(dept.id);
  clear(tableWrap);
  if (!r.ok) {
    tableWrap.appendChild(h('div.empty-state.is-error', {}, [
      h('div.empty-state-eyebrow', {}, 'ERROR'),
      h('h2.empty-state-title', {}, '加载失败'),
      h('p.empty-state-hint', {}, r.error || '请稍后重试'),
    ]));
    return wrap;
  }
  const members = r.data || [];
  if (members.length === 0) {
    tableWrap.appendChild(h('div.empty-state.fade-up', {}, [
      h('div.empty-state-eyebrow', {}, 'EMPTY'),
      h('h2.empty-state-title', {}, '尚未添加成员'),
      h('p.empty-state-hint', {}, '在上方从 Trae 成员列表中选择并添加,即可在此查看部门成员名单。'),
    ]));
    return wrap;
  }

  const table = h('table.member-table', {}, [
    h('thead', {}, h('tr', {}, [
      h('th', {}, '姓名'),
      h('th', {}, '邮箱'),
      h('th', {}, 'User ID'),
      h('th', {}, '加入时间'),
      h('th.col-action', {}, '操作'),
    ])),
    h('tbody', {}, members.map((m, i) =>
      h('tr.fade-up', { style: { animationDelay: `${Math.min(i * 30, 400)}ms` } }, [
        h('td.col-name', { title: m.user_name || '(未命名)' }, m.user_name || '(未命名)'),
        h('td.col-email', { title: m.email || '—' }, m.email || '—'),
        h('td.col-uid', { title: m.user_id_str || '—' }, m.user_id_str || '—'),
        h('td.col-date', {}, fmtDateTime(m.created_at / 1000)),
        h('td.col-action', {}, h('button.btn--danger-text', {
          type: 'button',
          'aria-label': `移除成员 ${m.user_name || m.email}`,
          onclick: async () => {
            if (!confirm(`确认从「${dept.name}」移除成员「${m.user_name || m.email}」?`)) return;
            const rr = await api.deleteMember(dept.id, m.id);
            if (rr.ok) {
              toast('已移除', 'ok');
              onDeptChanged();
            } else {
              toast(rr.error || '移除失败', 'error');
            }
          },
        }, '移除')),
      ])
    )),
  ]);
  tableWrap.appendChild(table);
  return wrap;
}

function renderListLoading(wrap) {
  const table = h('table.member-table', {}, [
    h('thead', {}, h('tr', {}, [
      h('th', {}, '姓名'),
      h('th', {}, '邮箱'),
      h('th', {}, 'User ID'),
      h('th', {}, '加入时间'),
      h('th.col-action', {}, '操作'),
    ])),
    h('tbody', {}, [skeletonRow(5), skeletonRow(5), skeletonRow(5)]),
  ]);
  wrap.appendChild(table);
}
