import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Rocket,
} from 'lucide-react';
import { LiveSourceStatus } from './DesignInspector';

interface HealthPayload {
  status: string;
  appName: string;
  version: string;
  serverOrigin: string;
  miniProgramFileCount: number;
  distBuilt: boolean;
  customRadarApiConfigured: boolean;
  timestamp: string;
}

interface ReleaseCenterSectionProps {
  liveSources: LiveSourceStatus[];
  enabledSourcesCount: number;
  totalSourcesCount: number;
  onCopyText: (value: string, message: string) => void;
}

const RELEASE_CHECKLIST_KEY = 'shibei_release_checklist_v1';

const RELEASE_STEPS: Array<{ id: string; title: string; detail: string }> = [
  {
    id: 'domain',
    title: '配置微信 request 合法域名',
    detail: '在微信公众平台「开发管理 → 服务器域名」中填入下方自动识别的 HTTPS 域名。',
  },
  {
    id: 'import',
    title: '微信开发者工具导入并真机预览',
    detail: '解压下载的工程包，使用微信开发者工具导入，扫码验证临期倒计时、外链中转与同步口令。',
  },
  {
    id: 'privacy',
    title: '填写服务类目与剪切板隐私声明',
    detail: '推荐类目「工具 → 信息查询」，在隐私保护指引中补充「用于复制活动入口与跨端同步口令」。',
  },
  {
    id: 'submit',
    title: '上传 1.0.0 版本并提交微信审核',
    detail: '确认关闭「不校验合法域名」后上传代码，先发体验版核对，再正式提交审核发布。',
  },
];

function readChecklist(): string[] {
  try {
    const raw = window.localStorage.getItem(RELEASE_CHECKLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const ReleaseCenterSection: React.FC<ReleaseCenterSectionProps> = ({
  liveSources,
  enabledSourcesCount,
  totalSourcesCount,
  onCopyText,
}) => {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [checking, setChecking] = useState(false);

  const [appId, setAppId] = useState(
    () =>
      (typeof window !== 'undefined'
        ? window.localStorage.getItem('shibei_project_appid')
        : null) || 'wx0e68056c44f916d0'
  );
  const [projectName, setProjectName] = useState('拾贝雷达');
  const [apiBaseUrl, setApiBaseUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [checkedSteps, setCheckedSteps] = useState<string[]>(() => readChecklist());

  // 记住用户改过的 AppID，重开页面不用重填
  useEffect(() => {
    try {
      window.localStorage.setItem('shibei_project_appid', appId);
    } catch {
      // 存储不可用时忽略
    }
  }, [appId]);

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as HealthPayload;
        setHealth(data);
        if (data.serverOrigin) {
          setApiBaseUrl((prev) => (prev ? prev : data.serverOrigin));
        }
      }
    } catch {
      // Keep previous health state if offline
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    runHealthCheck();
  }, [runHealthCheck]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RELEASE_CHECKLIST_KEY, JSON.stringify(checkedSteps));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [checkedSteps]);

  const trimmedAppId = appId.trim();
  const isAppIdValid =
    trimmedAppId === 'touristappid' || /^wx[a-zA-Z0-9]{16}$/.test(trimmedAppId);

  const trimmedApiBase = apiBaseUrl.trim();
  let isApiBaseValid = false;
  let isHttpsApi = false;
  try {
    if (trimmedApiBase) {
      const parsed = new URL(trimmedApiBase);
      isApiBaseValid = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      isHttpsApi = parsed.protocol === 'https:';
    }
  } catch {
    isApiBaseValid = false;
  }

  const buildDownloadUrl = () => {
    const params = new URLSearchParams();
    if (isAppIdValid) params.set('appid', trimmedAppId);
    if (isApiBaseValid) params.set('apiBase', trimmedApiBase);
    if (projectName.trim()) params.set('projectName', projectName.trim().slice(0, 40));
    return `/api/miniprogram/download?${params.toString()}`;
  };

  const toggleReleaseStep = (id: string) => {
    setCheckedSteps((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const liveChannelHits = liveSources.filter((s) => s.status === 'live').length;
  const liveSourceStatus =
    liveSources.length === 0
      ? '等待首次同步'
      : liveChannelHits > 0
        ? `${liveChannelHits} 个实时源在线`
        : '仅使用本地样例';
  const checklistPct = Math.round((checkedSteps.length / RELEASE_STEPS.length) * 100);

  return (
    <div className="space-y-6">
      {/* Release Readiness Pre-Flight Check */}
      <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Rocket className="w-4 h-4 accent-text shrink-0" />
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                发布前自动预检（实时服务与工程完整度）
              </h3>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                版本 v{health?.version ?? '1.0.0'} · 原生包共 {health?.miniProgramFileCount ?? '—'} 个文件
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={runHealthCheck}
            disabled={checking}
            className="min-h-[36px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 btn-tactile cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? '检测中' : '重新检测'}</span>
          </button>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-[13px]">
          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                实时数据聚合接口 (/api/radar/feed)
              </p>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                已开启 {enabledSourcesCount}/{totalSourcesCount} 个渠道 · 实时连通 {liveChannelHits} 个外部源
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 text-[12px] font-medium whitespace-nowrap shrink-0 ${
                liveChannelHits > 0
                  ? 'accent-text'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {liveChannelHits > 0 ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertCircle className="w-4 h-4" />
              )}
              <span>{liveSourceStatus}</span>
            </span>
          </div>

          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                原生微信小程序源码工程 (miniprogram/)
              </p>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                含 5 大完整页面、懒加载优化、SHIBEI1 跨端同步与上线部署手册 (DEPLOY_GUIDE.md)
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-[12px] font-medium accent-text whitespace-nowrap shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>{health?.miniProgramFileCount ?? 0} 个文件</span>
            </span>
          </div>

          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                微信 request 合法域名（HTTPS）
              </p>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400 font-mono-num truncate">
                {trimmedApiBase || '请填写已部署的 HTTPS 服务地址'}
              </p>
            </div>
            {isHttpsApi ? (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium accent-text whitespace-nowrap shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                <span>符合 HTTPS</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                <AlertCircle className="w-4 h-4" />
                <span>提审需 HTTPS</span>
              </span>
            )}
          </div>

          <div className="px-5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-zinc-900 dark:text-zinc-100">
                自托管 freebie-radar 环境变量
              </p>
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                {health?.customRadarApiConfigured
                  ? '已检测到 FREEBIE_RADAR_API_URL，优先接入自托管实例'
                  : '选填项：当前使用内置 Epic / GamerPower / V2EX 直连聚合'}
              </p>
            </div>
            <span className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
              {health?.customRadarApiConfigured ? '已接入自托管' : '默认内置源'}
            </span>
          </div>
        </div>
      </div>

      {/* Parameterized WeChat Mini Program Release Packager */}
      <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4">
        <div>
          <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
            微信小程序正式发布包生成器
          </h3>
          <p className="mt-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
            填写你的正式 AppID 与线上 HTTPS 后端域名，下载时自动注入至{' '}
            <span className="font-mono-num">project.config.json</span> 与{' '}
            <span className="font-mono-num">app.js</span>，解压即可直接导入微信开发者工具提审。
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="release-appid"
              className="block text-[12px] font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
            >
              微信小程序 AppID（游客调试填 touristappid）
            </label>
            <input
              id="release-appid"
              type="text"
              value={appId}
              onChange={(e) => setAppId(e.target.value)}
              placeholder="wx1234567890abcdef"
              className="w-full h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[13px] font-mono-num text-zinc-900 dark:text-zinc-100"
            />
            {!isAppIdValid && (
              <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                需为 touristappid 或以 wx 开头的 18 位 AppID
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="release-project-name"
              className="block text-[12px] font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
            >
              小程序项目名称
            </label>
            <input
              id="release-project-name"
              type="text"
              value={projectName}
              maxLength={40}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="拾贝雷达"
              className="w-full h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[13px] text-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="release-api-base"
              className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400"
            >
              线上后端 API 域名（写入 app.js 与微信 request 合法域名）
            </label>
            <button
              type="button"
              onClick={() =>
                onCopyText(trimmedApiBase, '已复制 HTTPS 域名，可直接粘贴至微信公众平台')
              }
              disabled={!trimmedApiBase}
              className="text-[12px] font-medium accent-text inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
            >
              <Copy className="w-3 h-3" />
              <span>复制合法域名</span>
            </button>
          </div>
          <input
            id="release-api-base"
            type="url"
            value={apiBaseUrl}
            onChange={(e) => setApiBaseUrl(e.target.value)}
            placeholder="https://your-production-domain.example.com"
            className="w-full h-[42px] px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[13px] font-mono-num text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
            打包内容已自动同步所有最新界面、关键词过滤与同步口令代码。
          </p>
          <a
            href={buildDownloadUrl()}
            download="shibei-radar-miniprogram.zip"
            className="min-h-[44px] px-5 rounded-xl accent-bg text-white text-[13px] font-semibold inline-flex items-center gap-2 whitespace-nowrap btn-tactile"
          >
            <Download className="w-4 h-4" />
            <span>生成并下载正式发布包 (.zip)</span>
          </a>
        </div>
      </div>

      {/* Interactive 4-Step Submission Checklist */}
      <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              微信小程序提审上线核对清单
            </h3>
            <span className="text-[12px] font-mono-num text-zinc-500 dark:text-zinc-400">
              {checkedSteps.length}/{RELEASE_STEPS.length} ({checklistPct}%)
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full accent-bg transition-all duration-300"
              style={{ width: `${checklistPct}%` }}
            />
          </div>
        </div>

        <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {RELEASE_STEPS.map((step, index) => {
            const done = checkedSteps.includes(step.id);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => toggleReleaseStep(step.id)}
                className="w-full px-5 py-3.5 text-left flex items-start gap-3 hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
              >
                <span
                  className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-mono-num font-semibold shrink-0 transition-colors ${
                    done
                      ? 'accent-bg text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : `0${index + 1}`}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-[14px] font-semibold ${
                      done
                        ? 'text-zinc-400 dark:text-zinc-500 line-through'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-[1.55] text-zinc-500 dark:text-zinc-400">
                    {step.detail}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};


