# freebie-relay · Cloudflare 中转 Worker

国内网络访问不到一部分源（`linux.do`、`rsshub`、Telegram 等）。这个 Worker 部署在
Cloudflare 上，由它去抓，本地项目再从中转取回。

## 为什么需要它

本地实测的探测结果（`node scripts/probe-sources.mjs`）：

| 原因 | 数量 |
|---|---|
| ECONNREFUSED | 14 |
| 超时 | 12 |
| HTTP 403 | 5 |
| 域名解析失败 | 1 |

46/78 能直连，32 个不能。不能的那批里包含上游最有价值的 `linux.do` 福利源。

## 三道安全闸（别删）

这是**带鉴权的定向代理**，不是开放代理。少任何一道，它就会变成别人白嫖的翻墙出口，
账单算你的头上：

1. **`Authorization: Bearer <RELAY_TOKEN>`** —— 不对直接 401
2. **域名白名单** —— 只能抓 `ALLOWED_HOSTS` 里的 host，其余 403；跟随重定向后**再核一次**
3. **体积上限 3MB** —— 超了 413

另外只允许 `GET` + `http(s)`。

## 部署

```bash
cd worker/freebie-relay

# 1. 生成白名单（源目录变了就重跑）
node ../../scripts/gen-relay-allowlist.mjs
# 把输出的 ALLOWED_HOSTS 整行粘进 wrangler.toml

# 2. 安装并登录
npm install
npx wrangler login

# 3. 注入密钥（不要写进 wrangler.toml）
npx wrangler secret put RELAY_TOKEN
# 随便生成一个强随机串，例如：
#   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"

# 4. 部署
npx wrangler deploy
```

部署成功后会得到 `https://freebie-relay.<子域>.workers.dev`。

## 本地调试

```bash
# .dev.vars 已被 .gitignore 忽略
echo 'RELAY_TOKEN=dev-token-please-change' > .dev.vars
npx wrangler dev
```

## 接到本地项目

在项目根的 `.env` 里：

```bash
RELAY_URL="https://freebie-relay.xxx.workers.dev"
RELAY_TOKEN="刚才 secret put 的那串"
```

重启服务后，采集器会变成**先直连、失败再回退中转**。想全部走中转就加：

```bash
RELAY_ONLY=1
```

## 自检

```bash
curl https://freebie-relay.xxx.workers.dev/health
# {"ok":true,"hosts":71}

curl -H "Authorization: Bearer <token>" \
  "https://freebie-relay.xxx.workers.dev/p?u=https%3A%2F%2Flinux.do%2Fc%2F36%2Fl%2Flatest.json"
```

不带 token 应当返回 401；抓白名单外的域名应当返回 403。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 探活，返回白名单域名数 |
| GET | `/p?u=<encoded url>` | 抓取并原样透传上游响应 |

## 说明

Worker 只做**透传**，不做解析。解析在本地后端（`server/rssCollector.ts`，有测试覆盖）。
这样 Worker 保持很薄，改解析规则不需要重新部署，出错面也小。