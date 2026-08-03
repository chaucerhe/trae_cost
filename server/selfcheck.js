// DAO 自检:创建内存库,跑通部门/成员 CRUD + 唯一性 + 软删 + 恢复。
// 运行:node server/selfcheck.js
import assert from 'node:assert';
import { openDb } from './db.js';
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
} from './dao.js';

const db = openDb(':memory:');

// 1) 创建部门
const d1 = createDepartment(db, { name: '工程部' });
assert.ok(d1.id, '应返回部门 ID');
assert.strictEqual(d1.name, '工程部');
assert.strictEqual(d1.status, 'active');
assert.strictEqual(d1.deleted_at, null);
console.log('✓ 创建部门');

// 2) name 唯一(应用层)
assert.throws(() => createDepartment(db, { name: '工程部' }), /已存在/);
console.log('✓ name 唯一校验');

// 3) 列表 + 详情
const d2 = createDepartment(db, { name: '设计部' });
const list = listDepartments(db);
assert.strictEqual(list.length, 2, '应有两个未删除部门');
assert.strictEqual(getDepartment(db, d2.id).name, '设计部');
console.log('✓ 列表 + 详情');

// 4) 更新
const updated = updateDepartment(db, d1.id, { name: '工程一组' });
assert.strictEqual(updated.name, '工程一组');
assert.throws(() => updateDepartment(db, d2.id, { name: '工程一组' }), /已存在/);
console.log('✓ 更新 + name 冲突');

// 5) 添加成员 + 全局唯一校验
const m1 = addMember(db, d1.id, { email: 'a@x.com', user_id_str: 'u1', user_name: 'A' });
assert.ok(m1.id);
assert.strictEqual(listMembers(db, d1.id).length, 1);

// 加入 d2 时应冲突
const conflict = findMemberConflict(db, { email: 'a@x.com', user_id_str: 'u1' });
assert.ok(conflict, '应检测到冲突');
assert.strictEqual(conflict.department_id, d1.id);
assert.strictEqual(conflict.department_name, '工程一组');
console.log('✓ 成员全局唯一冲突检测');

// addMember 自身也应抛
let threw = false;
try {
  addMember(db, d2.id, { email: 'a@x.com', user_id_str: 'u1', user_name: 'A' });
} catch (e) {
  threw = true;
  assert.strictEqual(e.code, 'MEMBER_CONFLICT');
  assert.strictEqual(e.current_department_id, d1.id);
}
assert.ok(threw, 'addMember 应抛 MEMBER_CONFLICT');
console.log('✓ addMember 抛 MEMBER_CONFLICT + 含 current_department');

// 6) 软删部门 → 级联软删成员
softDeleteDepartment(db, d1.id);
assert.strictEqual(listDepartments(db).length, 1, '软删后列表应少一个');
assert.strictEqual(listMembers(db, d1.id).length, 0, '级联软删成员');
assert.ok(listTrash(db).find((d) => d.id === d1.id), '应在回收站');
console.log('✓ 软删 + 级联 + 回收站');

// 7) 软删后该成员可重新加入其它部门
const mReadd = addMember(db, d2.id, { email: 'a@x.com', user_id_str: 'u1', user_name: 'A' });
assert.ok(mReadd.id);
console.log('✓ 软删部门后成员可重新归属');

// 8) 软删成员
softDeleteMember(db, d2.id, mReadd.id);
assert.strictEqual(listMembers(db, d2.id).length, 0);
console.log('✓ 软删成员');

// 9) 恢复部门 → 成员关系也恢复
restoreDepartment(db, d1.id);
const restoredDept = getDepartment(db, d1.id);
assert.strictEqual(restoredDept.deleted_at, null);
assert.strictEqual(restoredDept.status, 'active');
const restoredMembers = listMembers(db, d1.id);
assert.strictEqual(restoredMembers.length, 1, '恢复后成员关系应一并恢复');
assert.strictEqual(restoredMembers[0].email, 'a@x.com');
console.log('✓ 恢复部门 + 成员关系');

// 10) 软删后再恢复,二次软删
softDeleteDepartment(db, d1.id);
restoreDepartment(db, d1.id);
assert.strictEqual(getDepartment(db, d1.id).status, 'active');
console.log('✓ 二次软删/恢复循环');

console.log('\n✅ selfcheck 全部通过');
process.exit(0);
