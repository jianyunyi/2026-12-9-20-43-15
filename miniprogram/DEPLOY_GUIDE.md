# 拾贝雷达 · 上线部署手册

本文档覆盖**服务端上线**与**微信小程序提审**两条线。上线前请逐项勾选文末清单。

---

## 一、服务端部署

### 1. 构建与启动

```bash
npm ci
npm run build        # 产出 dist/（前端）与 dist-server/（服务端）
NODE_ENV=production npm start
```

> `npm start` 运行的是编译产物 `dist-server/server.js`，不再用 tsx 解释执行 TS。
> 构建用 tsc 而非 esbuild：部分环境的安全软件会拦截 esbuild 原生二进制的写盘。

### 2. 必设环境变量

复制 `.env.example` 为 `.env` 并按实际修改：

| 变量 | 说明 |
|---|---|
| `NODE_ENV` | 生产必须为 `production`，否则会以 vite 开发中间件启动 |
| `HOST` / `PORT` | 容器内通常 `0.0.0.0:3000` |
| `APP_URL` | 对外 HTTPS 地址，用于生成小程序发布包下载链接 |
| `TRUST_PROXY` | **加了 Nginx/负载均衡就必须设**（单层填 `1`）。不设会导致 `req.ip` 全是代理地址，限流把所有用户算成一个人 |
| `LOG_LEVEL` | `info` 起步；排障临时调 `debug` |
| `SHIBEI_DATA_DIR` | 数据落盘目录，默认 `./data` |

### 3. 数据持久化

投票增量（`feedback-deltas.json`）与搜索热词（`search-insights.json`）写在 `SHIBEI_DATA_DIR`。

**容器部署必须挂载持久卷**，否则每次发布都会清零：

```yaml
volumes:
  - shibei-data:/app/data
```

### 4. 反向代理要求

- 必须终止 TLS（微信要求 HTTPS）
- 传递 `X-Forwarded-For` / `X-Forwarded-Proto`，并设置 `TRUST_PROXY`
- 建议客户端超时 ≥ 30s（`/api/radar/feed` 首次抓取需访问上游站点）

### 5. 观测

- 日志为 JSON Lines：`info` 走 stdout，`warn`/`error` 走 stderr，可直接被采集器解析
- 每次请求带 `X-Request-Id`，日志中同名字段可串联整条链路
- 健康检查：`GET /api/health`（含 `searchStatsSize`、`feedbackDeltaCount` 等状态）

建议对以下日志事件配告警：

| 事件 | 含义 |
|---|---|
| `persist_write_failed` | 磁盘写失败（盘满/权限），数据将丢失 |
| `persist_load_failed` | 数据文件损坏，已降级为空表 |
| `upstream_source_failed` | 上游抓取源失败，对应内容会退化为样例 |
| `unhandled_request_error` | 未捕获异常 |
| `rate_limit_exceeded` | 触发限流（持续大量说明被刷） |

### 6. 进程与关闭

已实现优雅关闭：收到 `SIGTERM` / `SIGINT` 时先落盘再断开连接，10 秒未完成则强制退出。
请使用支持发送 SIGTERM 的进程管理器（Docker、systemd、PM2、K8s），**不要用 `kill -9`**。

---

## 二、微信小程序

### 1. 配置后端地址

编辑 `miniprogram/config.js`：

```js
const API_BASE_BY_ENV = {
  develop: 'http://127.0.0.1:3100',              // 开发者工具
  trial:   'https://your-domain.example.com',    // 体验版
  release: 'https://your-domain.example.com',    // 正式版
};
```

地址按 `envVersion` 自动选择。**若仍保留占位域名 `your-shibei-radar-server.example.com`，
小程序启动时会弹出「后端未配置」提示**，不会静默展示样例数据。

### 2. 微信公众平台配置（必做）

1. **开发管理 → 开发设置 → 服务器域名**：把上面的 HTTPS 域名加入 **request 合法域名**
2. **设置 → 基本设置 → 服务类目**：`工具 > 信息查询` 或 `工具 > 效率`
3. **设置 → 服务内容声明 → 用户隐私保护指引**：
   - 勾选「剪切板」（复制优惠入口与同步口令需要）
   - 说明搜索关键词会**匿名**用于生成热门搜索（落盘保留 7 天，不含用户标识）

### 3. 导入与真机验证

1. 微信开发者工具 → 导入项目 → 选择 `miniprogram/` 目录
2. 本地调试可临时勾选「不校验合法域名」；**提审前必须取消**
3. 真机逐页验证：今日雷达、搜索历史/热门、分步详情、收藏、外链中转、周期复盘、跨端同步

### 4. 提审

1. 确认真机能正常拉取 `/api/radar/feed`（不是样例数据）
2. 上传 → 填版本号 → 设体验版内测 → 提交审核 → 发布

---

## 三、上线前检查清单

### 服务端

- [ ] `NODE_ENV=production`
- [ ] `TRUST_PROXY` 已按代理层数设置
- [ ] `data/` 已挂载持久卷
- [ ] HTTPS 证书有效且未过期
- [ ] `GET /api/health` 返回 `status: ok`
- [ ] 日志能在采集端看到 `http_request` 记录
- [ ] 进程管理器会发送 SIGTERM

### 小程序

- [ ] `config.js` 已填写真实域名（无 `example.com`）
- [ ] request 合法域名已登记
- [ ] 隐私保护指引已提交并通过
- [ ] 真机确认非「离线样例」数据
- [ ] 「不校验合法域名」已取消

### 已知边界（非阻塞，但要知道）

- 限流为**单实例内存**计数，多副本时实际阈值会放大 N 倍；需严格限流请换 Redis
- 投票与热词是单进程内存态，**多副本部署会导致各实例数据不一致**，当前应保持单实例
- 推送规则目前只是本地开关，未接微信订阅消息，不会真正发送通知
---

## 微信登录配置

个人中心的「微信登录」需要服务端持有 **AppSecret**（小程序密钥），流程是：

```
小程序 wx.login() → code → 你的服务端 → api.weixin.qq.com/sns/jscode2session → openid
                                          ↓
                                    签发自有 token → 小程序本地保存
```

**客户端永远拿不到 openid**，只拿到服务端生成的短 userId；token 可过期、可注销。

### 1. 服务端环境变量

```bash
WECHAT_APPID="wx0e68056c44f916d0"
WECHAT_SECRET="微信公众平台 → 开发管理 → 开发设置 → 生成 AppSecret"
```

未配置 `WECHAT_SECRET` 时，`/api/auth/wechat-login` 返回 **503** 并提示「服务端未配置微信登录」，
前端会把这个提示原样弹给用户——不会静默失败。

### 2. 本地联调（无需真实密钥）

```bash
WECHAT_MOCK_LOGIN=1 npm run dev
```

此时任意 code 都会被映射成一个稳定的假 openid，用于走通登录、资料、数据同步全链路。

> ⚠️ `NODE_ENV=production` 下该开关**强制失效**，不会因为误配而在线上放开。

### 3. 请求域名白名单

微信要求小程序只能请求已在后台配置的 HTTPS 域名：

- 微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → request 合法域名
- 填入你的 API 域名，并确保走 HTTPS

`config.js` 里 release 环境的 `PLACEHOLDER_HOST` 需要替换成同一个域名。

### 4. 隐私协议

使用头像昵称能力（`open-type="chooseAvatar"` / `type="nickname"`）前，
必须在微信公众平台提交并生效**《用户隐私保护指引》**，声明收集「头像、昵称」。
未生效时真机上点击头像会失败。

### 5. 数据同步行为

登录成功后，小程序会把本地的「已领 / 已收藏 / 已完成步骤」推到服务端，
服务端做**并集合并**后返回权威结果，再写回本地。因此：

- 换设备登录不会丢记录
- 两台设备各自领过的，合并后都保留
- 退出登录只清本地 token，**不删记录**

接口清单：

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth/wechat-login` | code 换 token |
| GET | `/api/auth/me` | 校验 token / 取资料 |
| PUT | `/api/auth/profile` | 改昵称头像 |
| POST | `/api/auth/logout` | 注销 token |
| GET/PUT | `/api/user/state` | 拉取 / 合并上报用户数据 |

登录接口限流 **20 次/分钟/IP**，超出返回 429。
