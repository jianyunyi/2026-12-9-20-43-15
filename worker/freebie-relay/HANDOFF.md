# 交接单：部署 freebie-relay 到 Cloudflare

> 给执行方（AI 或人）的完整任务说明。目标只有一个：把这个 Worker 部署上线，
> 拿到 `https://...workers.dev` 地址与一个 `RELAY_TOKEN`，交回给本项目。

---

## 0. 先读这一段

**不要尝试用浏览器自动化去登录用户的 Cloudflare 账号。** OAuth 登录页需要邮箱密码、
可能有 2FA，自动化既不可靠也不该碰用户凭证。

**正确做法**：让用户自己在 Cloudflare 后台创建一个 API Token（约 30 秒），
你把 Token 作为环境变量交给 `wrangler deploy`。这样全程不需要登录浏览器。

---

## 1. 需要用户提供什么（只有一样）

在 https://dash.cloudflare.com/profile/api-tokens 创建 Token：

- 模板选 **Edit Cloudflare Workers**
- 权限至少要：`Account → Workers Scripts → Edit`
- Account Resources：选用户自己的账号
- 创建后**只显示一次**，让用户复制给你

用户把 Token 交给你后，你只在本次会话里用，**不要写进任何文件、不要提交**。

---

## 2. 环境要求

- Node.js ≥ 18
- 项目根目录：仓库根（含 `worker/freebie-relay/`、`config/sources-catalog.json`）
- 能访问 npm registry 与 `api.cloudflare.com`

---

## 3. 执行步骤

### 3.1 生成域名白名单

```bash
node scripts/gen-relay-allowlist.mjs
```

它会打印一行 `ALLOWED_HOSTS = "..."`，并写入 `worker/freebie-relay/allowlist.txt`。

把这一行**整行替换**到 `worker/freebie-relay/wrangler.toml` 的 `[vars]` 段里
（原文件里那行是占位，只有 4 个域名）。

### 3.2 安装依赖

```bash
cd worker/freebie-relay
npm install
```

### 3.3 设置密钥并部署

```bash
# 生成一个强随机 token（32 字节十六进制）
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 用 API Token 部署（不需要 wrangler login / 浏览器）
export CLOUDFLARE_API_TOKEN="<用户给你的 Token>"
npx wrangler secret put RELAY_TOKEN       # 粘贴上一步生成的随机串
npx wrangler deploy
```

Windows PowerShell 里环境变量写法：

```powershell
$env:CLOUDFLARE_API_TOKEN = "<用户给你的 Token>"
npx wrangler secret put RELAY_TOKEN
npx wrangler deploy
```

部署成功会输出形如：

```
https://freebie-relay.<子域>.workers.dev
```

**把这个 URL 和刚才的 RELAY_TOKEN 记下来，第 4 步要用，最后要交回。**

---

## 4. 验收（必须逐条跑通）

把 `<URL>` 与 `<TOKEN>` 替换成实际值。

### 4.1 探活

```bash
curl -s "<URL>/health"
```

期望：`{"ok":true,"hosts":<大于 50 的数字>}`

> 如果 `hosts` 只有 4，说明第 3.1 步的白名单没粘进 wrangler.toml，回去重做。

### 4.2 未授权必须被拒

```bash
curl -s -o /dev/null -w "%{http_code}\n" "<URL>/p?u=https%3A%2F%2Flinux.do%2F"
```

期望：`401`

### 4.3 白名单外必须被拒

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "Authorization: Bearer <TOKEN>" \
  "<URL>/p?u=https%3A%2F%2Fexample.com%2F"
```

期望：`403`

### 4.4 真正的目标：能抓到国内连不上的源

```bash
curl -s -H "Authorization: Bearer <TOKEN>" \
  "<URL>/p?u=https%3A%2F%2Flinux.do%2Fc%2F36%2Fl%2Flatest.json" | head -c 300
```

期望：返回 JSON（含 `topic_list` 之类字段），**不是** 502 / 超时 / Cloudflare 拦截页。

> 这一步是整件事的价值所在。如果失败，记录具体状态码与响应前 200 字符。

---

## 5. 交回给本项目的内容

请原样提供以下 5 项：

1. Worker URL：`https://...workers.dev`
2. `RELAY_TOKEN` 的值（本项目要写进自己的 `.env`）
3. `/health` 的完整输出
4. 4.4 那条命令的响应前 300 字符（成功或失败都要）
5. 任何一步的报错原文

拿到之后，本项目会在根目录 `.env` 里配置：

```bash
RELAY_URL="https://...workers.dev"
RELAY_TOKEN="..."
```

然后重启服务，采集器自动变成「先直连、失败回退中转」。

---

## 6. 硬约束（别违反）

- **不要把 RELAY_TOKEN 写进 wrangler.toml 或任何提交进仓库的文件**，只能用 `wrangler secret put`
- **不要移除 Worker 里的三道闸**（鉴权 / 域名白名单 / 3MB 体积上限）。
  少了任何一道，这个 Worker 就是别人可以白嫖的公开代理，流量账单算用户头上
- **不要为了让某个源通过而把白名单改成 `*`**
- 免费额度足够：Worker 只做透传，且有 60 秒 Cache API 缓存

---

## 7. 排错

| 现象 | 原因 | 处理 |
|---|---|---|
| `hosts: 4` | 白名单没粘进 wrangler.toml | 重做 3.1 |
| 部署报 `Authentication error` | API Token 权限不足 | 需要 `Workers Scripts: Edit` |
| 4.4 返回 502 `upstream_failed` | Worker 出口也连不上该站 | 记录状态码，交回本项目评估 |
| 4.4 返回 HTML 挑战页 | 站点有 Cloudflare 盾 | 同上，属于上游限制 |
| 部署后访问 404 | 路径不对，只有 `/health` 与 `/p` | 确认用 `/p?u=...` |