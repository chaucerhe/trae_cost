import { Router } from 'express';
import { loginHandler, logoutHandler, authMiddleware } from '../auth.js';
import {
  createDepartment,
  listDepartments,
  listTrash,
  getDepartment,
  updateDepartment,
  softDeleteDepartment,
  restoreDepartment,
  addMember,
  listMembers,
  softDeleteMember,
  findMemberConflict,
} from '../dao.js';
import { listUsers } from '../trae.js';
import { buildDepartmentBill, validateSpan } from '../bill.js';

export function createApiRouter({ db }) {
  const router = Router();

  // 公开
  router.get('/health', (req, res) => {
    res.json({ ok: true, time: Date.now() });
  });
  router.post('/auth/login', loginHandler);
  router.post('/auth/logout', logoutHandler);

  // 以下全部需鉴权
  router.use(authMiddleware);

  // --- 部门 ---
  router.post('/departments', (req, res) => {
    const { name } = req.body || {};
    if (!name || !name.trim()) return res.status(400).json({ error: '部门名称必填' });
    try {
      const d = createDepartment(db, { name: name.trim() });
      res.status(201).json(d);
    } catch (e) {
      if (e.code === 'NAME_DUPLICATE') return res.status(409).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/departments', (req, res) => {
    res.json(listDepartments(db));
  });

  router.get('/departments/trash', (req, res) => {
    res.json(listTrash(db));
  });

  router.get('/departments/:id', (req, res) => {
    const d = getDepartment(db, Number(req.params.id));
    if (!d) return res.status(404).json({ error: '部门不存在' });
    res.json(d);
  });

  router.patch('/departments/:id', (req, res) => {
    const { name } = req.body || {};
    if (!name || !name.trim()) return res.status(400).json({ error: '部门名称必填' });
    try {
      const d = updateDepartment(db, Number(req.params.id), { name: name.trim() });
      res.json(d);
    } catch (e) {
      if (e.code === 'NAME_DUPLICATE') return res.status(409).json({ error: e.message });
      if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  router.delete('/departments/:id', (req, res) => {
    try {
      softDeleteDepartment(db, Number(req.params.id));
      res.json({ ok: true });
    } catch (e) {
      if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/departments/:id/restore', (req, res) => {
    try {
      const d = restoreDepartment(db, Number(req.params.id));
      res.json(d);
    } catch (e) {
      if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  // --- 部门成员 ---
  router.post('/departments/:id/members', async (req, res) => {
    const deptId = Number(req.params.id);
    const { email, user_id_str, user_name } = req.body || {};
    if (!email || !email.trim()) return res.status(400).json({ error: 'email 必填' });

    const dept = getDepartment(db, deptId);
    if (!dept || dept.deleted_at) {
      return res.status(404).json({ error: '部门不存在或已删除' });
    }

    // 校验邮箱在 Trae 成员列表中(分页遍历,直到匹配或耗尽)
    try {
      let traeUser = null;
      let page = 1;
      const pageSize = 100;
      while (true) {
        const data = await listUsers(page, pageSize);
        const items = data.items || [];
        const hit = items.find(
          (u) => u.email && u.email.toLowerCase() === email.toLowerCase()
        );
        if (hit) {
          traeUser = hit;
          break;
        }
        const total = data.pagination?.total || 0;
        if (page * pageSize >= total) break;
        page++;
      }
      if (!traeUser) {
        return res.status(404).json({ error: '该邮箱不在 Trae 成员列表中' });
      }
      const finalUserIdStr = traeUser.user_id_str || (traeUser.user_id != null ? String(traeUser.user_id) : null) || user_id_str || null;
      const finalUserName = traeUser.user_name || user_name || null;

      // 全局唯一归属校验
      const conflict = findMemberConflict(db, { email, user_id_str: finalUserIdStr });
      if (conflict) {
        return res.status(409).json({
          error: `该成员已属于部门「${conflict.department_name}」,如需调整请先从原部门移除`,
          current_department_id: conflict.department_id,
          current_department_name: conflict.department_name,
        });
      }

      const member = addMember(db, deptId, {
        email,
        user_id_str: finalUserIdStr,
        user_name: finalUserName,
      });
      res.status(201).json(member);
    } catch (e) {
      if (e.code === 'MEMBER_CONFLICT') {
        return res.status(409).json({
          error: e.message,
          current_department_id: e.current_department_id,
          current_department_name: e.current_department_name,
        });
      }
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/departments/:id/members', (req, res) => {
    res.json(listMembers(db, Number(req.params.id)));
  });

  router.delete('/departments/:id/members/:memberId', (req, res) => {
    try {
      softDeleteMember(db, Number(req.params.id), Number(req.params.memberId));
      res.json({ ok: true });
    } catch (e) {
      if (e.code === 'NOT_FOUND') return res.status(404).json({ error: e.message });
      res.status(500).json({ error: e.message });
    }
  });

  // --- 账单 ---
  router.get('/departments/:id/bill', async (req, res) => {
    const deptId = Number(req.params.id);
    const { start, end } = req.query;
    const span = validateSpan(start, end);
    if (!span.ok) return res.status(span.status).json({ error: span.error });

    const dept = getDepartment(db, deptId);
    if (!dept || dept.deleted_at) {
      return res.status(404).json({ error: '部门不存在或已删除' });
    }
    try {
      const bill = await buildDepartmentBill(db, dept, span.start, span.end);
      res.json(bill);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // --- Trae 用户搜索 ---
  router.get('/trae/users', async (req, res) => {
    const q = (req.query.q || '').toString().toLowerCase();
    const page = Number(req.query.page || 1);
    try {
      const data = await listUsers(page, 100);
      let items = data.items || [];
      if (q) {
        items = items.filter(
          (u) =>
            (u.user_name || '').toLowerCase().includes(q) ||
            (u.email || '').toLowerCase().includes(q)
        );
      }
      res.json({
        items: items.map((u) => ({
          user_id_str: u.user_id_str || String(u.user_id || ''),
          user_name: u.user_name,
          email: u.email,
          role: u.role,
          status: u.status,
          join_time: u.join_time,
        })),
        pagination: data.pagination,
      });
    } catch (e) {
      res.status(502).json({ error: `Trae API 调用失败: ${e.message}` });
    }
  });

  return router;
}
