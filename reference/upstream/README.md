# 上游原文（第三方）

本目录下的文件**复制自**开源项目 [ZiChuanLan/freebie-radar](https://github.com/ZiChuanLan/freebie-radar)，
用于生成 `config/sources-catalog.json` 与 `worker/freebie-relay/allowlist.txt`。

| 文件 | 上游路径 |
|---|---|
| `seeds.upstream.ts` | `src/server/collectors/index.ts` |
| `channels.upstream.ts` | `src/server/channels.ts` |
| `docs-sources.md` | `docs/data-sources.md` |

**许可证**：MIT License，Copyright (c) 2026 ZiChuanLan。保留上游版权声明。

**这些文件不参与编译**（`tsconfig.json` 已排除 `reference`），只是可复现的数据来源。
重新生成：

```bash
node scripts/extract-seeds.mjs      # → config/sources-catalog.json
node scripts/gen-relay-allowlist.mjs # → worker/freebie-relay/allowlist.txt
```

如果不需要可复现性，可以删除本目录——上面两个生成物已经提交入库。