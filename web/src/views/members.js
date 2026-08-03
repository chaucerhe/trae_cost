// 成员管理视图:Trae 用户搜索 + 添加成员 + 成员列表
import { api } from '../api.js';
import {
  h, clear, debounce, fmtDateTime, toast, skeletonRow,
} from '../ui.js';

export async function renderMembers(root, { dept, onDeptChanged }) {
  clear(root);
  root.appendChild(renderAddMemberBlock(dept, onDeptChanged));
  root.appendChild(await renderMemberList(dept, onDeptChanged));
}

/* ---------- 添加成员块 ---------- */
function renderAddMemberBlock(dept, onDeptChanged) {
  const emailInput = h('input.input', {
    type: 'email',
    id: 'add-email',
    placeholder: 'user@example.com',
    autocomplete: 'off',
  });
  const nameInput = h('input.input', {
    type: 'text',
    id: 'add-user-name',
    placeholder: '从上方搜索选择,或手动输入',
    autocomplete: 'off',
  });
  const uidInput = h('input.input', {
    type: 'hidden',
    id: 'add-user-id',
  });
  const submitBtn = h('button.btn.btn--accent', { type: 'submit' }, '添加成员');
  const errorBox = h('div.inline-error', { style: { display: 'none' } }, '');

  const searchInput = h('input.input', {
    type: 'text',
    id: 'trae-search',
    placeholder: '输入姓名或邮箱搜索 Trae 成员',
    autocomplete: 'off',
    role: 'combobox',
    'aria-expanded': 'false',
    'aria-autocomplete': 'list',
    'aria-controls': 'trae-search-results',
  });
  const searchResults = h('div.search-results', {
    id: 'trae-search-results',
    role: 'listbox',
    style: { display: 'none' },
  });
  const searchWrap = h('div.search-wrap', {}, [searchInput, searchResults]);

  // 选中态索引(键盘导航)
  let highlightIdx = -1;
  let currentItems = [];

  const showError = (msg) => {
    errorBox.textContent = msg;
    errorBox.style.display = msg ? 'block' : 'none';
  };

  const closeResults = () => {
    searchResults.style.display = 'none';
    searchInput.setAttribute('aria-expanded', 'false');
    searchInput.removeAttribute('aria-activedescendant');
    highlightIdx = -1;
  };

  const applyHighlight = () => {
    const kids = searchResults.children;
    for (let i = 0; i < kids.length; i++) {
      kids[i].classList.toggle('is-highlighted', i === highlightIdx);
      if (i === highlightIdx) {
        kids[i].setAttribute('id', 'trae-search-active');
      } else {
        kids[i].removeAttribute('id');
      }
    }
    if (highlightIdx >= 0 && kids[highlightIdx]) {
      kids[highlightIdx].scrollIntoView({ block: 'nearest' });
      searchInput.setAttribute('aria-activedescendant', 'trae-search-active');
    } else {
      searchInput.removeAttribute('aria-activedescendant');
    }
  };

  const pickUser = (u) => {
    emailInput.value = u.email || '';
    nameInput.value = u.user_name || '';
    uidInput.value = u.user_id_str || '';
    closeResults();
    showError('');
    emailInput.classList.remove('has-error');
    nameInput.focus();
  };

  const renderResults = (items) => {
    clear(searchResults);
    currentItems = items;
    if (items.length === 0) {
      searchResults.appendChild(h('div.search-empty', {}, '无匹配成员'));
    } else {
      items.forEach((u, i) => {
        searchResults.appendChild(
          h('div.search-result-item', {
            role: 'option',
            tabindex: '-1',
            onclick: () => pickUser(u),
            onmouseenter: () => {
              highlightIdx = i;
              applyHighlight();
            },
          }, [
            h('div.search-result-name', {}, u.user_name || '(未命名)'),
            h('div.search-result-email', {}, u.email || '—'),
          ])
        );
      });
    }
    searchResults.style.display = 'block';
    searchInput.setAttribute('aria-expanded', 'true');
    highlightIdx = items.length > 0 ? 0 : -1;
    applyHighlight();
  };

  const doSearch = debounce(async (q) => {
    if (!q || q.trim().length < 1) {
      closeResults();
      return;
    }
    searchResults.style.display = 'block';
    clear(searchResults);
    searchResults.appendChild(h('div.search-loading', {}, '搜索中…'));
    const r = await api.searchTraeUsers(q.trim());
    if (!r.ok) {
      clear(searchResults);
      searchResults.appendChild(h('div.search-empty', {}, r.error || '搜索失败'));
      return;
    }
    renderResults(r.data.items || []);
  }, 300);

  searchInput.addEventListener('input', (e) => doSearch(e.target.value));
  searchInput.addEventListener('keydown', (e) => {
    const kids = searchResults.children;
    if (searchResults.style.display === 'none' || kids.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlightIdx = Math.min(highlightIdx + 1, currentItems.length - 1);
      applyHighlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlightIdx = Math.max(highlightIdx - 1, 0);
      applyHighlight();
    } else if (e.key === 'Enter') {
      if (highlightIdx >= 0 && currentItems[highlightIdx]) {
        e.preventDefault();
        pickUser(currentItems[highlightIdx]);
      }
    } else if (e.key === 'Escape') {
      closeResults();
    }
  });
  // 点击外部关闭:用命名引用,避免每次重渲染累积监听器
  if (!window.__costCtlOutsideClickRegistered) {
    window.__costCtlOutsideClickRegistered = true;
    document.addEventListener('click', (e) => {
      // 任何当前打开的搜索结果都在 .search-wrap 内;点不到任何 search-wrap 即关闭全部
      const wraps = document.querySelectorAll('.search-wrap');
      let anyOpen = false;
      wraps.forEach((w) => {
        if (!w.contains(e.target)) {
          const results = w.querySelector('.search-results');
          if (results && results.style.display !== 'none') {
            results.style.display = 'none';
            anyOpen = true;
          }
        }
      });
    });
  }

  const form = h('form.add-member-grid', {
    onsubmit: async (e) => {
      e.preventDefault();
      showError('');
      emailInput.classList.remove('has-error');
      const email = emailInput.value.trim();
      const user_name = nameInput.value.trim();
      const user_id_str = uidInput.value.trim() || null;
      if (!email) {
        showError('邮箱必填');
        emailInput.classList.add('has-error');
        emailInput.focus();
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = '添加中…';
      form.setAttribute('aria-busy', 'true');
      const r = await api.addMember(dept.id, { email, user_id_str, user_name });
      form.removeAttribute('aria-busy');
      submitBtn.disabled = false;
      submitBtn.textContent = '添加成员';
      if (r.ok) {
        toast(`已添加「${user_name || email}」`, 'ok');
        emailInput.value = '';
        nameInput.value = '';
        uidInput.value = '';
        searchInput.value = '';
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
    h('label.field', { for: 'trae-search' }, [
      h('span.field-label', {}, '搜索 Trae 成员'),
      searchWrap,
    ]),
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' } }, [
      h('label.field', { for: 'add-email' }, [
        h('span.field-label', {}, '邮箱 *'),
        emailInput,
      ]),
      h('label.field', { for: 'add-user-name' }, [
        h('span.field-label', {}, '姓名'),
        nameInput,
      ]),
    ]),
    h('div.add-member-submit-cell', {}, submitBtn),
  ]);

  return h('div.add-member-block.fade-up', {}, [
    h('div.add-member-block-title', {}, '添加成员'),
    form,
    errorBox,
    h('div.inline-hint', {}, '从 Trae 成员列表搜索后自动填充;成员同一时间仅属一个部门。'),
  ]);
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
      h('p.empty-state-hint', {}, '在上方搜索 Trae 成员并添加,即可在此查看部门成员名单。'),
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
