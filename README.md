# 自在东湖 RSS 服务

基于 [自在东湖](https://github.com/SoilZhu/ChillEast) 的湖南农业大学通知公告与学术活动聚合服务，运行在 Cloudflare Workers + R2 上。

> ⚠️ **这不是学校官方服务。** 本项目与湖南农业大学无关。

在线服务：[https://rss.chilleast.soilzhu.su](https://rss.chilleast.soilzhu.su)

---

## 如何使用？

### 1. RSS 阅读器订阅

将以下链接直接添加到任意 RSS 阅读器（如 Follow、ReadYou、NetNewsWire、Fluent Reader、FreshRSS 等）：

- **全校通知公告（合并去重）**：`https://rss.chilleast.soilzhu.su/notify/rss`
- **全校学术活动（合并去重）**：`https://rss.chilleast.soilzhu.su/activity/rss`
- **单个学院 / 部门**：先访问 [站点目录](https://rss.chilleast.soilzhu.su/notify) 或 [活动目录](https://rss.chilleast.soilzhu.su/activity) 找到对应站点，例如 `/notify/rss/jjxy`

### 2. 客户端 / 脚本接入（JSON）

为 `ChillEast` 客户端与脚本提供轻量 JSON 接口，无需自行解析 XML：

- **通知公告 JSON**：`https://rss.chilleast.soilzhu.su/notify/json`（或 `/notify/json/<slug>`）
- **学术活动 JSON**：`https://rss.chilleast.soilzhu.su/activity/json`（或 `/activity/json/<slug>`）
- **正文提取**：使用每条记录中的 `fullUrl`（`/full/<id>`），按需抓取并清洗正文 HTML，存入 R2 永久缓存；附件直接 302 重定向到原链接。

---

## 路由

| 路径 | 说明 |
| --- | --- |
| `/notify` | 通知公告站点索引页 |
| `/notify/rss` | 通知公告全校合并 RSS（按标题+日期跨站去重） |
| `/notify/rss/<slug>` | 单个通知公告站 RSS，例如 `/notify/rss/jjxy` |
| `/notify/json` | 通知公告全校合并 JSON（供客户端直接消费） |
| `/notify/json/<slug>` | 单个通知公告站 JSON |
| `/activity` | 学术活动站点索引页 |
| `/activity/rss` | 学术活动全校合并 RSS |
| `/activity/rss/<slug>` | 单个活动站 RSS，例如 `/activity/rss/www-hd` |
| `/activity/json` | 学术活动全校合并 JSON |
| `/activity/json/<slug>` | 单个活动站 JSON |
| `/full/<id>` | 按需抓取正文，返回 HTML 并写入 R2 |
| `/status` | 各站健康状态与归档条目数（键为 `notify` / `activity`） |
| `/sources` | 源配置 JSON |
| `/admin/poll?shard=N&token=...` | 手动触发一个分片（需 secret） |

> 保留 `/`、`/rss`、`/rss/<slug>`、`/hd`、`/hd/rss`、`/hd/rss/<slug>` 作为旧路径别名，其 `atom:link rel="self"` 均归一化到上述规范路径。

`?limit=N` 控制每页条目数（默认 200，上限 2000），`?page=N` 翻页（从 1 起）；`limit=all` 忽略 `page`、一次返回最多 2000 条。全校合并索引 `all/*.json` 保留最近 2000 条以控制免费版 CPU 耗时，单站 `sites/<slug>.json` 保留完整归档。

---

## 自部署（Cloudflare Workers）

### 1. 创建 R2 Bucket 与配置密钥

```bash
npm install
npx wrangler r2 bucket create chilleast-rss
npx wrangler secret put ADMIN_TOKEN          # 可选：用于手动触发分片抓取
```

### 2. 部署

```bash
npm run typecheck
npm test
npx wrangler deploy
```

> **Cloudflare Workers Builds 建议**：关联 GitHub 仓库后，将 Build command 设为 `npm ci && npm test && npm run typecheck`，Deploy command 设为 `npx wrangler deploy`，确保测试与类型检查通过后再自动上线。

部署后 Cron 每 5 分钟执行 1 个分片（共 12 个分片），约 1 小时覆盖全部 66 个源；也可使用 `ADMIN_TOKEN` 手动跑完首轮分片：

```bash
for i in $(seq 0 11); do
  curl -s "https://<你的域名>/admin/poll?shard=$i&token=<ADMIN_TOKEN>"
  echo ""
done
```

---

## 本地开发与测试

```bash
npm test            # 运行全部单元测试
npm run typecheck   # TypeScript 类型检查
npm run dev         # 本地启动 Worker（默认 8787 端口）
```

本地调试命令示例：

```bash
curl http://localhost:8787/cdn-cgi/local/scheduled
curl "http://localhost:8787/admin/poll?shard=0&token=localtesttoken"
curl http://localhost:8787/notify/json?limit=5
curl http://localhost:8787/status
```

---

## 关联项目

- [ChillEast（自在东湖）](https://github.com/SoilZhu/ChillEast)：Flutter 校园服务客户端
- [chilleast-mcp](https://github.com/SoilZhu/chilleast-mcp)：自在东湖 MCP 服务
- [chilleast-cli](https://github.com/SoilZhu/chilleast-cli)：自在东湖 CLI

## 寻求帮助

- 邮件反馈：`soilzhu80@gmail.com`
- Telegram：`@mintrainy`
- Issue 反馈
