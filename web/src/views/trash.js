// 回收站视图:已软删部门列表 + 恢复
import { api } from '../api.js';
import { h, clear, fmtDate, toast, navigate } from '../ui.js';

export async function renderTrash(root) {
  clear(root);
  root.appendChild(h('div.main-header', {}, [
    h('div.main-header-left', {}, [
      h('div.main-header-eyebrow', {}, 'ARCHIVE · 回收站'),
      h('h1.main-header-title', {}, '已删除部门'),
    ]),
    h('button.btn.btn--ghost.btn--sm', {
      type: 'button',
      onclick: () => navigate('#/departments'),
    }, '返回列表'),
  ]));

  const listWrap = h('div');
  root.appendChild(listWrap);
  renderLoading(listWrap);

  const r = await api.listTrash();
  clear(listWrap);
  if (!r.ok) {
    listWrap.appendChild(renderError(r));
    return;
  }
  const items = r.data || [];
  if (items.length === 0) {
    listWrap.appendChild(
      h('div.empty-state.fade-up', {}, [
        h('div.empty-state-eyebrow', {}, 'EMPTY'),
        h('h2.empty-state-title', {}, '回收站为空'),
        h('p.empty-state-hint', {}, '已删除的部门会出现在此处,可在 30 天内恢复。'),
      ])
    );
    return;
  }

  const list = h('div.trash-list');
  items.forEach((d, i) => {
    const node = h('div.trash-item.fade-up', { style: { animationDelay: `${i * 50}ms` } }, [
      h('div', {}, [
        h('div.trash-item-name', {}, d.name || `部门 #${d.id}`),
        h('div.trash-item-meta', {}, `删除于 ${fmtDate(d.deleted_at)}`),
      ]),
      h('button.btn.btn--accent.btn--sm', {
        type: 'button',
        'aria-label': `恢复部门 ${d.name || `#${d.id}`}`,
        onclick: async () => {
          const rr = await api.restoreDepartment(d.id);
          if (rr.ok) {
            toast(`已恢复「${d.name}」`, 'ok');
            navigate(`#/departments/${d.id}/members`);
          } else {
            toast(rr.error || '恢复失败', 'error');
          }
        },
      }, '恢复'),
    ]);
    list.appendChild(node);
  });
  listWrap.appendChild(list);
}

function renderLoading(wrap) {
  for (let i = 0; i < 3; i++) {
    wrap.appendChild(
      h('div.trash-item', {}, [
        h('div', {}, [
          h('div.skeleton.skeleton-line', { style: { width: '180px', height: '18px' } }),
          h('div.skeleton.skeleton-line.short', { style: { width: '120px', height: '11px', marginTop: '6px' } }),
        ]),
        h('div.skeleton', { style: { width: '60px', height: '24px' } }),
      ])
    );
  }
}

function renderError(r) {
  return h('div.empty-state.is-error', {}, [
    h('div.empty-state-eyebrow', {}, 'ERROR'),
    h('h2.empty-state-title', {}, '加载失败'),
    h('p.empty-state-hint', {}, r.error || '请稍后重试'),
  ]);
}
