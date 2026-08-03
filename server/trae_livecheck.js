// Trae live-API 联调测试:取 token + listUsers。
// 运行:node server/trae_livecheck.js
import 'dotenv/config';
import { pingToken, listUsers } from './trae.js';

try {
  console.log('→ 获取 token...');
  const t = await pingToken();
  console.log('✓ token 获取成功,expireAt=', new Date(t.expireAt).toISOString());

  console.log('→ 调用 listUsers(page=1, pageSize=10)...');
  const data = await listUsers(1, 10);
  const items = data.items || [];
  console.log(`✓ listUsers 返回 ${items.length} 条(共 ${data.pagination?.total ?? '?'} 条)`);
  if (items[0]) {
    console.log('  样例:', {
      user_id_str: items[0].user_id_str,
      user_name: items[0].user_name,
      email: items[0].email,
      role: items[0].role,
      status: items[0].status,
    });
  }
  process.exit(0);
} catch (e) {
  console.error('✗ 测试失败:', e.message);
  if (e.payload) console.error('payload:', JSON.stringify(e.payload));
  process.exit(1);
}
