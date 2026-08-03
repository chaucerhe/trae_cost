// MCP Server: 把 cost_ctl 的部门成本 API 包一层 MCP 工具，供 TRAE Work 调用。
// 复用 server/ 下的 dao + bill + trae 模块，不重复实现业务逻辑。

import dotenv from 'dotenv';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { openDb } from '../server/db.js';
import { listDepartments, getDepartment, listMembers } from '../server/dao.js';
import { buildDepartmentBill, validateSpan } from '../server/bill.js';

dotenv.config();

const DB_PATH = process.env.DB_PATH || './data/trae_cost.db';
const db = openDb(DB_PATH);

const server = new McpServer(
  { name: 'trae-cost', version: '1.0.0' },
  { instructions: '部门成本管理 MCP Server。可以查看部门列表、查看指定部门的账单明细（按成员和模型拆分）、查看所有部门的成本汇总。时间参数使用 Unix 秒。' }
);

// --- 工具 1: 列出所有部门 ---
server.registerTool(
  'list_departments',
  {
    title: '列出部门',
    description: '查看当前所有未删除的部门列表，返回每个部门的 id、名称、状态。',
  },
  async () => {
    const depts = listDepartments(db);
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            depts.map((d) => ({ id: d.id, name: d.name, status: d.status })),
            null,
            2
          ),
        },
      ],
    };
  }
);

// --- 工具 2: 查看指定部门的成本明细 ---
server.registerTool(
  'get_department_cost',
  {
    title: '部门成本明细',
    description:
      '查看指定部门的成本明细，按成员拆分，每个成员按使用的模型分别展示 token 和金额。包含部门成本总计和每个成员的成本总计。时间范围为必填参数，使用 Unix 秒。',
    inputSchema: {
      department_id: z.number().int().describe('部门 ID'),
      start_time: z
        .number()
        .int()
        .describe('查询起始时间（Unix 秒）'),
      end_time: z
        .number()
        .int()
        .describe('查询结束时间（Unix 秒）'),
    },
  },
  async ({ department_id, start_time, end_time }) => {
    const dept = getDepartment(db, department_id);
    if (!dept || dept.deleted_at) {
      return {
        content: [{ type: 'text', text: `部门 ID ${department_id} 不存在或已删除` }],
        isError: true,
      };
    }

    const span = validateSpan(start_time, end_time);
    if (!span.ok) {
      return {
        content: [{ type: 'text', text: span.error }],
        isError: true,
      };
    }

    const bill = await buildDepartmentBill(db, dept, span.start, span.end);
    return {
      content: [{ type: 'text', text: JSON.stringify(bill, null, 2) }],
    };
  }
);

// --- 工具 3: 查看所有部门的成本汇总 ---
server.registerTool(
  'get_all_departments_cost',
  {
    title: '所有部门成本汇总',
    description:
      '查看所有部门的成本汇总。遍历每个部门，按成员和模型拆分成本，并汇总每个部门的成本总计和所有部门的总成本。时间范围为必填参数，使用 Unix 秒。',
    inputSchema: {
      start_time: z
        .number()
        .int()
        .describe('查询起始时间（Unix 秒）'),
      end_time: z
        .number()
        .int()
        .describe('查询结束时间（Unix 秒）'),
    },
  },
  async ({ start_time, end_time }) => {
    const span = validateSpan(start_time, end_time);
    if (!span.ok) {
      return {
        content: [{ type: 'text', text: span.error }],
        isError: true,
      };
    }

    const depts = listDepartments(db);
    const results = [];
    // grand totals
    const grandTokens = { input: 0, output: 0 };
    const grandAmountsByCurrency = {};

    for (const dept of depts) {
      const bill = await buildDepartmentBill(db, dept, span.start, span.end);
      const members = listMembers(db, dept.id);

      results.push({
        department_id: dept.id,
        department_name: dept.name,
        member_count: members.length,
        department_totals: bill.totals,
        members: bill.members.map((m) => ({
          email: m.email,
          user_name: m.user_name,
          trae_models: m.trae_models,
          custom_models: m.custom_models,
          member_totals: m.member_totals,
        })),
      });

      grandTokens.input += bill.totals.tokens.input;
      grandTokens.output += bill.totals.tokens.output;
      for (const [cur, amt] of Object.entries(bill.totals.amounts_by_currency)) {
        grandAmountsByCurrency[cur] = (grandAmountsByCurrency[cur] || 0) + Number(amt);
      }
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              time_range: { start_time: span.start, end_time: span.end },
              department_count: depts.length,
              grand_totals: {
                tokens: grandTokens,
                amounts_by_currency: Object.fromEntries(
                  Object.entries(grandAmountsByCurrency).map(([k, v]) => [
                    k,
                    v.toFixed(6),
                  ])
                ),
              },
              departments: results,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

// 启动
const transport = new StdioServerTransport();
await server.connect(transport);
