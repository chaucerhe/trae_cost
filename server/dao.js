// 数据访问层:部门 + 成员。所有查询默认过滤 deleted_at IS NULL。
// ponytail: 单租户本地部署,无多租户隔离;升级到 PG/MySQL 时补 tenant_id。

const now = () => Date.now();

export function createDepartment(db, { name }) {
  const t = now();
  // name 唯一仅对未删除记录生效(应用层校验,回收站内可重名)
  const exists = db
    .prepare('SELECT id FROM departments WHERE name = ? AND deleted_at IS NULL')
    .get(name);
  if (exists) {
    const err = new Error('部门名称已存在');
    err.code = 'NAME_DUPLICATE';
    throw err;
  }
  const info = db
    .prepare('INSERT INTO departments (name, status, created_at, updated_at) VALUES (?, ?, ?, ?)')
    .run(name, 'active', t, t);
  return getDepartment(db, info.lastInsertRowid);
}

export function listDepartments(db) {
  return db
    .prepare(
      'SELECT id, name, status, created_at, updated_at, deleted_at FROM departments WHERE deleted_at IS NULL ORDER BY id'
    )
    .all();
}

export function listTrash(db) {
  return db
    .prepare(
      'SELECT id, name, status, created_at, updated_at, deleted_at FROM departments WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC'
    )
    .all();
}

export function getDepartment(db, id) {
  return db
    .prepare(
      'SELECT id, name, status, created_at, updated_at, deleted_at FROM departments WHERE id = ?'
    )
    .get(id);
}

export function updateDepartment(db, id, { name }) {
  const t = now();
  const dup = db
    .prepare(
      'SELECT id FROM departments WHERE name = ? AND id != ? AND deleted_at IS NULL'
    )
    .get(name, id);
  if (dup) {
    const err = new Error('部门名称已存在');
    err.code = 'NAME_DUPLICATE';
    throw err;
  }
  const res = db
    .prepare('UPDATE departments SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .run(name, t, id);
  if (res.changes === 0) {
    const err = new Error('部门不存在或已删除');
    err.code = 'NOT_FOUND';
    throw err;
  }
  return getDepartment(db, id);
}

export function softDeleteDepartment(db, id) {
  const t = now();
  const res = db
    .prepare('UPDATE departments SET deleted_at = ?, status = ? WHERE id = ? AND deleted_at IS NULL')
    .run(t, 'deleted', id);
  if (res.changes === 0) {
    const err = new Error('部门不存在或已删除');
    err.code = 'NOT_FOUND';
    throw err;
  }
  // 级联软删成员
  db
    .prepare('UPDATE department_members SET deleted_at = ? WHERE department_id = ? AND deleted_at IS NULL')
    .run(t, id);
  return getDepartment(db, id);
}

export function restoreDepartment(db, id) {
  const t = now();
  const res = db
    .prepare(
      'UPDATE departments SET deleted_at = NULL, status = ?, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL'
    )
    .run('active', t, id);
  if (res.changes === 0) {
    const err = new Error('部门不存在或未删除');
    err.code = 'NOT_FOUND';
    throw err;
  }
  // 恢复成员关系
  db
    .prepare('UPDATE department_members SET deleted_at = NULL WHERE department_id = ?')
    .run(id);
  return getDepartment(db, id);
}

// 成员全局唯一归属:跨所有未删除部门校验 email / user_id_str
// 返回 {department_id, department_name} 或 null
export function findMemberConflict(db, { email, user_id_str }, excludeDeptId = null) {
  const rows = db
    .prepare(
      `SELECT m.department_id, d.name AS department_name
       FROM department_members m
       JOIN departments d ON d.id = m.department_id
       WHERE m.deleted_at IS NULL AND d.deleted_at IS NULL
         AND (m.email = ? OR (? IS NOT NULL AND m.user_id_str = ?))`
    )
    .all(email, user_id_str, user_id_str);
  for (const r of rows) {
    if (excludeDeptId !== null && r.department_id === excludeDeptId) continue;
    return r;
  }
  return null;
}

export function addMember(db, departmentId, { email, user_id_str, user_name }) {
  const t = now();
  // 校验部门存在且未删除
  const dept = db
    .prepare('SELECT id FROM departments WHERE id = ? AND deleted_at IS NULL')
    .get(departmentId);
  if (!dept) {
    const err = new Error('部门不存在或已删除');
    err.code = 'NOT_FOUND';
    throw err;
  }
  // 全局唯一校验
  const conflict = findMemberConflict(db, { email, user_id_str });
  if (conflict) {
    const err = new Error('该成员已属于其他部门');
    err.code = 'MEMBER_CONFLICT';
    err.current_department_id = conflict.department_id;
    err.current_department_name = conflict.department_name;
    throw err;
  }
  const info = db
    .prepare(
      'INSERT INTO department_members (department_id, email, user_id_str, user_name, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(departmentId, email, user_id_str || null, user_name || null, t);
  return getMember(db, info.lastInsertRowid);
}

export function listMembers(db, departmentId) {
  return db
    .prepare(
      'SELECT id, department_id, email, user_id_str, user_name, created_at, deleted_at FROM department_members WHERE department_id = ? AND deleted_at IS NULL ORDER BY id'
    )
    .all(departmentId);
}

export function getMember(db, memberId) {
  return db
    .prepare(
      'SELECT id, department_id, email, user_id_str, user_name, created_at, deleted_at FROM department_members WHERE id = ?'
    )
    .get(memberId);
}

export function softDeleteMember(db, departmentId, memberId) {
  const t = now();
  const res = db
    .prepare(
      'UPDATE department_members SET deleted_at = ? WHERE id = ? AND department_id = ? AND deleted_at IS NULL'
    )
    .run(t, memberId, departmentId);
  if (res.changes === 0) {
    const err = new Error('成员不存在或已删除');
    err.code = 'NOT_FOUND';
    throw err;
  }
  return getMember(db, memberId);
}
