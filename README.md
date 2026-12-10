# 拾贝雷达

拾贝雷达是一个面向微信小程序的每日福利与实操教程原型，当前包含：

- React/Vite Web 工作台：用于预览小程序界面、查看数据源状态和生成原生小程序包。
- `miniprogram/`：可导入微信开发者工具的原生小程序源码。
- Express 服务端：聚合实时来源、提供健康检查、RSS 预览和小程序 ZIP 下载。

当前目标是完成一版**可复现的内测版**。页面功能已经较完整，但正式 AppID、HTTPS 域名、微信真机调用和审核流程仍需要在真实环境中完成。

## 环境要求

- Node.js 22 LTS
- npm 10 或兼容版本
- 微信开发者工具（仅在验证原生小程序时需要）

项目使用 npm 锁文件。不要依赖本机已有的全局 Bun 或全局 TypeScript。

## 本地运行

```bash
npm install
npm run dev
```

默认地址为 `http://localhost:3000`。服务端会读取预览环境提供的 `HOST` 和 `PORT`；未设置时使用 `0.0.0.0:3000`。

常用检查命令：

```bash
npm run lint
npm run check:smoke
npm run build
```

`check:smoke` 不访问外部服务，检查小程序 JavaScript 语法、配置 JSON、同步口令、详情缺失状态和服务端启动契约。`build` 会生成 `dist/`，用于生产静态资源验证。

生产模式可以在完成构建后运行：

```bash
npm run build
NODE_ENV=production npm start
```

Windows PowerShell：

```powershell
npm run build
$env:NODE_ENV = "production"
npm start
```

## 环境变量

复制 `.env.example` 为 `.env` 后按需配置：

- `HOST`：服务监听地址，预览平台通常会自动注入。
- `PORT`：服务监听端口，预览平台通常会自动注入。
- `APP_URL`：线上公开地址，用于小程序包注入和回调来源识别。
- `FREEBIE_RADAR_API_URL`：可选的自托管 freebie-radar JSON 接口。
- `FREEBIE_RADAR_API_TOKEN`：自托管接口的可选 Bearer Token。

本项目当前不依赖 Gemini API；根目录说明不再以 AI Studio 模板为准。

## 数据口径

服务端当前有采集器的来源：

- Epic Games 官方 API
- GamerPower 限免接口
- V2EX deals 节点
- 可选的自托管 freebie-radar 接口

内置教程与离线内容会标记为“示例内容”，实时采集内容会标记为“实时抓取”，请求失败时的本地内容会标记为“离线样例”。渠道页面会区分已实现采集、仅预览抓取和尚未接入的来源。

外部来源会按接口设置超时，并使用短期缓存；外部服务不可用时不能把示例内容当成实时有效性证明。社区反馈目前仍是原型级进程内数据，正式上线前需要持久化、身份或频率控制。

## 微信小程序内测

1. 在 Web 工作台的“发布与源码”中完成健康检查。
2. 填入正式小程序 AppID 和线上 HTTPS API 地址。
3. 下载生成的 ZIP，解压后导入微信开发者工具。
4. 本地调试可以暂时关闭合法域名校验；真机内测前应配置 HTTPS request 合法域名。
5. 重点验证今日雷达、临期倒计时、详情缺失状态、外链复制、同步口令和网络失败回退。

`miniprogram/project.config.json` 和 `miniprogram/app.js` 中的游客 AppID、示例域名只用于调试占位，不能直接用于提审。

## 当前限制

- 自定义 RSS 当前为预览抓取，尚未形成持久订阅任务。
- 推送页面目前是规则界面，尚未接通微信订阅消息授权和服务端调度。
- 领取记录、收藏、步骤和规则主要保存在本机；同步口令是用户主动复制的离线迁移方式。
- 外部来源、微信开发者工具、真机和正式 HTTPS 部署需要在目标环境中单独验收。
