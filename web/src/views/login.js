// 登录视图:单一密码输入,成功后跳 #departments
import { api } from '../api.js';
import { h, clear, navigate } from '../ui.js';
import { setAuthed } from '../main.js';

export function renderLogin(root) {
  clear(root);

  const errorEl = h('div.login-error', { id: 'login-error', role: 'alert', ariaLive: 'assertive' }, '');
  const input = h('input.input', {
    type: 'password',
    id: 'login-password',
    name: 'password',
    placeholder: '输入管理员口令',
    autocomplete: 'current-password',
    required: true,
    'aria-describedby': 'login-error',
  });
  const submitBtn = h('button.btn.btn--accent.btn--block', { type: 'submit' }, '进入');

  const form = h(
    'form.login-form',
    {
      onsubmit: async (e) => {
        e.preventDefault();
        errorEl.textContent = '';
        errorEl.classList.remove('show');
        input.classList.remove('has-error');
        const pwd = input.value;
        if (!pwd) {
          errorEl.textContent = '请输入口令';
          errorEl.classList.add('show');
          input.classList.add('has-error');
          input.focus();
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = '验证中…';
        form.setAttribute('aria-busy', 'true');
        const r = await api.login(pwd);
        form.removeAttribute('aria-busy');
        submitBtn.disabled = false;
        submitBtn.textContent = '进入';
        if (r.ok) {
          setAuthed(true);
          navigate('#/departments');
        } else {
          errorEl.textContent = r.status === 401 ? '口令错误' : r.error || '登录失败';
          errorEl.classList.add('show');
          input.classList.add('has-error');
          input.focus();
          input.select();
        }
      },
    },
    [
      h('label.field', { for: 'login-password' }, [
        h('span.field-label', {}, '管理员口令'),
        input,
      ]),
      errorEl,
      submitBtn,
    ]
  );

  const card = h('div.login-card.fade-up', {}, [
    h('div.login-eyebrow', {}, 'COST CTL · ADMIN'),
    h('h1.login-title', {}, '部门成本看板'),
    h('p.login-sub', {}, '单租户本地部署 · 请输入管理员口令以继续'),
    form,
  ]);

  const wrap = h('div.login-wrap', {}, card);
  root.appendChild(wrap);
  setTimeout(() => input.focus(), 60);
}
