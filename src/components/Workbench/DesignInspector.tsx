import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Layers,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
} from 'lucide-react';
import {
  AccentPreset,
  FeedDensity,
  FreebieItem,
  MiniTab,
  RadarSource,
  WorkbenchSection,
} from '../../types/radar';
import { ReleaseCenterSection } from './ReleaseCenterSection';

export interface LiveSourceStatus {
  id: string;
  name: string;
  status: 'live' | 'fallback';
  count: number;
}

interface MiniFileEntry {
  path: string;
  size: number;
}

interface DesignInspectorProps {
  section: WorkbenchSection;
  activeTab: MiniTab;
  selectedItem: FreebieItem | null;
  onJumpToScreen: (target: MiniTab | 'detail') => void;
  isDark: boolean;
  onSetDark: (dark: boolean) => void;
  accent: AccentPreset;
  onSetAccent: (accent: AccentPreset) => void;
  density: FeedDensity;
  onSetDensity: (density: FeedDensity) => void;
  directFreeOnly: boolean;
  onToggleDirectFree: () => void;
  onSimulateEmptyState: () => void;
  onResetAll: () => void;
  sources: RadarSource[];
  onCopyText: (value: string, message: string) => void;
  isRefreshing: boolean;
  onRefreshFeed: () => void;
  lastSyncedAt: string | null;
  liveSources: LiveSourceStatus[];
}

const ACCENT_OPTIONS: Array<{
  id: AccentPreset;
  name: string;
  hex: string;
  note: string;
}> = [
  { id: 'wechat', name: '微信翠绿', hex: '#07C160', note: '原生微信生态亲和度最高' },
  { id: 'vermilion', name: '拾贝暖橙', hex: '#DC4E1C', note: '强化优惠与每日发现感' },
  { id: 'cobalt', name: '深海靛蓝', hex: '#1D4ED8', note: '偏极客工具与开发者气质' },
];

const SCREEN_CARDS: Array<{
  id: MiniTab | 'detail';
  index: string;
  title: string;
  desc: string;
}> = [
  {
    id: 'today',
    index: '01',
    title: '今日雷达首页',
    desc: '置顶编辑精选、24 小时临期倒计时专区、关键词订阅高亮与失效自动降权',
  },
  {
    id: 'detail',
    index: '02',
    title: '分步实操详情页',
    desc: '一键全选步骤清单、微信外链二维码中转、风控避坑与实效性投票反馈',
  },
  {
    id: 'guides',
    index: '03',
    title: '实操教程库',
    desc: '按入门/进阶/长期筛选图文教程，实时同步单篇完成进度条与个人收藏',
  },
  {
    id: 'sources',
    index: '04',
    title: '渠道与关键词规则',
    desc: 'freebie-radar 渠道开关、自定义 RSS 订阅与个人关键词订阅/黑名单屏蔽',
  },
  {
    id: 'mine',
    index: '05',
    title: '我的账本与跨端备份',
    desc: '省钱累计账单、微信服务通知路由，以及免登录 SHIBEI1 跨设备同步口令',
  },
];

export const DesignInspector: React.FC<DesignInspectorProps> = ({
  section,
  activeTab,
  selectedItem,
  onJumpToScreen,
  isDark,
  onSetDark,
  accent,
  onSetAccent,
  density,
  onSetDensity,
  directFreeOnly,
  onToggleDirectFree,
  onSimulateEmptyState,
  onResetAll,
  sources,
  onCopyText,
  isRefreshing,
  onRefreshFeed,
  lastSyncedAt,
  liveSources,
}) => {
  const [miniFiles, setMiniFiles] = useState<MiniFileEntry[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string>('app.json');
  const [fileContent, setFileContent] = useState<string>('');
  const [loadingFile, setLoadingFile] = useState(false);

  const currentScreenId: MiniTab | 'detail' = selectedItem ? 'detail' : activeTab;
  const activeAccentObj = ACCENT_OPTIONS.find((a) => a.id === accent) ?? ACCENT_OPTIONS[0];
  const enabledSourcesCount = sources.filter((s) => s.enabled).length;

  useEffect(() => {
    if (section !== 'channels') return;
    if (miniFiles.length > 0) return;

    fetch('/api/miniprogram/files')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.files) && data.files.length > 0) {
          setMiniFiles(data.files);
          const defaultFile =
            data.files.find((f: MiniFileEntry) => f.path === 'pages/today/index.wxml')?.path ||
            data.files[0].path;
          setSelectedFilePath(defaultFile);
        }
      })
      .catch(() => {
        // Ignore preview fetch errors
      });
  }, [section, miniFiles.length]);

  useEffect(() => {
    if (section !== 'channels' || !selectedFilePath) return;
    setLoadingFile(true);
    fetch(`/api/miniprogram/file?path=${encodeURIComponent(selectedFilePath)}`)
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.content === 'string') {
          setFileContent(data.content);
        }
      })
      .catch(() => {
        setFileContent('// 无法加载文件内容');
      })
      .finally(() => setLoadingFile(false));
  }, [section, selectedFilePath]);

  const syncedTimeText = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '尚未同步';

  return (
    <div className="space-y-8 pb-12">
      {/* Section 1: Live Prototype Controls & Page Switcher */}
      {section === 'prototype' && (
        <>
          <section className="space-y-3">
            <p className="text-[13px] font-medium accent-text">
              内测构建 · 实时聚合 freebie-radar 渠道与原生微信小程序工程
            </p>
            <h1 className="text-[30px] leading-[1.22] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              拾贝雷达微信小程序工作台
            </h1>
            <p className="text-[15px] leading-[1.65] text-zinc-600 dark:text-zinc-400 max-w-2xl">
              左侧小程序已集成临期倒计时置顶、微信外链二维码中转、关键词订阅屏蔽与免登录跨端同步口令，并将实时抓取与示例内容明确区分。切换到顶栏「发布与源码」完成预检后，再填入正式 AppID 和 HTTPS 域名生成小程序包。
            </p>
          </section>

          {/* Theme, Accent & Density Live Controls */}
          <section className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">
                  视觉主题与实时数据控制
                </h2>
                <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                  最近同步：{syncedTimeText}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onRefreshFeed}
                  disabled={isRefreshing}
                  className="min-h-[40px] px-3.5 rounded-xl accent-bg text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>{isRefreshing ? '拉取中' : '同步实时数据'}</span>
                </button>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[13px] font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重置状态</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* Light / Dark Toggle */}
              <div className="space-y-2">
                <span className="block text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                  微信外观模式
                </span>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() => onSetDark(false)}
                    className={`min-h-[40px] rounded-lg text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      !isDark
                        ? 'bg-white text-zinc-900 shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>浅色标准</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDark(true)}
                    className={`min-h-[40px] rounded-lg text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>深色夜间</span>
                  </button>
                </div>
              </div>

              {/* Density Toggle */}
              <div className="space-y-2">
                <span className="block text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                  今日信息流密度
                </span>
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() => onSetDensity('standard')}
                    className={`min-h-[40px] rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                      density === 'standard'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    标准阅读（带摘要）
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDensity('compact')}
                    className={`min-h-[40px] rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                      density === 'compact'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    紧凑扫读（高密）
                  </button>
                </div>
              </div>
            </div>

            {/* Accent Color Presets */}
            <div className="space-y-2.5">
              <span className="block text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                品牌强调色方案（10% 交互强调预算）
              </span>
              <div className="grid grid-cols-3 gap-3">
                {ACCENT_OPTIONS.map((opt) => {
                  const active = accent === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSetAccent(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'accent-border accent-soft-bg'
                          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="w-4 h-4 rounded-full shrink-0"
                          style={{ backgroundColor: opt.hex }}
                        />
                        {active && <Check className="w-4 h-4 accent-text" />}
                      </div>
                      <p className="mt-2 text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                        {opt.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                        {opt.hex}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 5 Core Screens Quick Switcher */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">
                小程序 5 大核心界面直达
              </h2>
              <span className="text-[12px] text-zinc-500 dark:text-zinc-400">
                点击卡片同步切换左侧预览
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {SCREEN_CARDS.map((card) => {
                const isActive = currentScreenId === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => onJumpToScreen(card.id)}
                    className={`p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-[#1A2029] accent-border'
                        : 'bg-white dark:bg-[#161B22] border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-mono-num text-zinc-400 dark:text-zinc-500">
                        {card.index}.
                      </span>
                      {isActive && (
                        <span className="text-[12px] font-medium accent-text">当前预览</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                      {card.title}
                    </p>
                    <p className="mt-1 text-[13px] leading-[1.5] text-zinc-500 dark:text-zinc-400">
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Edge State Verification Triggers */}
          <section className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                导出原生微信小程序或走查边界状态
              </h3>
              <p className="mt-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                已按确认稿生成可直接导入微信开发者工具的 WXML / WXSS 工程包
              </p>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={onToggleDirectFree}
                className={`min-h-[40px] px-3.5 rounded-xl border text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  directFreeOnly
                    ? 'accent-border accent-soft-bg accent-text'
                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                {directFreeOnly ? '已启用：仅直接免费' : '切换：仅直接免费'}
              </button>
              <button
                type="button"
                onClick={onSimulateEmptyState}
                className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[13px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
              >
                演示空列表
              </button>
              <a
                href="/api/miniprogram/download"
                download="shibei-radar-miniprogram.zip"
                className="min-h-[40px] px-4 rounded-xl accent-bg text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下载小程序包 (.zip)</span>
              </a>
            </div>
          </section>
        </>
      )}

      {/* Section 2: Information Architecture & User Journey */}
      {section === 'flows' && (
        <section className="space-y-6">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              页面信息架构与用户操作闭环
            </h1>
            <p className="mt-1.5 text-[14px] leading-[1.6] text-zinc-600 dark:text-zinc-400">
              遵循微信小程序「4 Tab 扁平主干 + 1 层详情页」的轻量结构，缩短用户从发现羊毛到完成领取的点击路径。
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
            {[
              {
                step: '01',
                stage: '多源采集与降噪',
                detail:
                  '后端由 freebie-radar 引擎实时拉取 Epic Games、GamerPower、V2EX 与自定义 RSS 源，执行黑名单拦截与正交分类。',
                target: 'sources' as const,
                cta: '预览渠道管理页',
              },
              {
                step: '02',
                stage: '今日雷达快速扫读',
                detail:
                  '小程序首屏展示置顶精选与今日已领进度环，默认允许一键勾选「仅看直接免费」，隐藏抽奖与复杂门槛活动。',
                target: 'today' as const,
                cta: '预览今日首页',
              },
              {
                step: '03',
                stage: '分步实操与参数复制',
                detail:
                  '进入详情页后按 01/02/03 步骤勾选跟做，调用 wx.setClipboardData 一键复制入口与参数，底部常驻「复制入口」与「标记已领取」。',
                target: 'detail' as const,
                cta: '预览分步详情页',
              },
              {
                step: '04',
                stage: '账本沉淀与订阅路由',
                detail:
                  '完成领取自动累计预估省下金额并写入本地存储，并可在「我的」中配置微信服务通知分流规则。',
                target: 'mine' as const,
                cta: '预览我的清单页',
              },
            ].map((node) => (
              <div key={node.step} className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-mono-num accent-text font-semibold">
                      {node.step}.
                    </span>
                    <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                      {node.stage}
                    </h3>
                  </div>
                  <p className="text-[13px] leading-[1.6] text-zinc-600 dark:text-zinc-400">
                    {node.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToScreen(node.target)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{node.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-3">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              移动端单手拇指热区与固定栏占比核算
            </h3>
            <div className="grid grid-cols-3 gap-4 pt-1">
              <div>
                <p className="text-[12px] text-zinc-500 dark:text-zinc-400">顶栏 + 底栏总高</p>
                <p className="mt-1 text-[20px] font-semibold font-mono-num text-zinc-900 dark:text-zinc-100">
                  116px
                </p>
                <p className="mt-0.5 text-[12px] text-zinc-400">占 844px 屏高 13.7%（&lt;15%）</p>
              </div>
              <div>
                <p className="text-[12px] text-zinc-500 dark:text-zinc-400">最小触控热区</p>
                <p className="mt-1 text-[20px] font-semibold font-mono-num text-zinc-900 dark:text-zinc-100">
                  44×44px
                </p>
                <p className="mt-0.5 text-[12px] text-zinc-400">对应小程序 88×88rpx</p>
              </div>
              <div>
                <p className="text-[12px] text-zinc-500 dark:text-zinc-400">内容区留白率</p>
                <p className="mt-1 text-[20px] font-semibold font-mono-num text-zinc-900 dark:text-zinc-100">
                  86.3%
                </p>
                <p className="mt-0.5 text-[12px] text-zinc-400">无弹窗遮挡与悬浮广告</p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Section 3: Design System Tokens (WXSS / rpx Ready) */}
      {section === 'tokens' && (
        <section className="space-y-6">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              微信小程序视觉规范与 rpx 设计令牌
            </h1>
            <p className="mt-1.5 text-[14px] leading-[1.6] text-zinc-600 dark:text-zinc-400">
              基于 750rpx 标准设计稿推导，已完整落地至导出的 <span className="font-mono-num">miniprogram/app.wxss</span> 中。
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              60-30-10 色彩系统（当前：{isDark ? '深色模式' : '浅色模式'} · {activeAccentObj.name}）
            </h3>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              {[
                {
                  name: '60% 画布底色',
                  hex: isDark ? '#0E1218' : '#F6F7F8',
                  usage: '页面背景 Canvas',
                },
                {
                  name: '30% 卡片容器',
                  hex: isDark ? '#1A2029' : '#FFFFFF',
                  usage: '列表与模块表面',
                },
                {
                  name: '主文墨色',
                  hex: isDark ? '#F4F4F5' : '#18181B',
                  usage: '标题与核心数值',
                },
                {
                  name: '10% 交互强调',
                  hex: activeAccentObj.hex,
                  usage: '主 CTA / 选中态',
                },
              ].map((swatch) => (
                <div
                  key={swatch.name}
                  className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 p-3 space-y-2.5"
                >
                  <div
                    className="h-10 w-full rounded-lg border border-black/5 dark:border-white/10"
                    style={{ backgroundColor: swatch.hex }}
                  />
                  <div>
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                      {swatch.name}
                    </p>
                    <p className="text-[12px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      {swatch.hex}
                    </p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                      {swatch.usage}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                字阶与微信小程序 rpx 对照表
              </h3>
            </div>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-[13px]">
              {[
                { role: '详情页主标题', rpx: '40rpx', px: '20px / 600', sample: '硅基流动免费额度配置指南' },
                { role: '导航栏 / 区块标题', rpx: '32rpx', px: '16px / 600', sample: '拾贝雷达 · 分步实操清单' },
                { role: '信息流卡片标题', rpx: '30rpx', px: '15px / 600', sample: 'Epic 本周喜加二永久入库' },
                { role: '正文与步骤说明', rpx: '26–28rpx', px: '13–14px / 400', sample: '打开控制台生成免费 Key' },
                { role: '无边框元数据', rpx: '24rpx', px: '12px / 400', sample: 'AI 额度 · 直接免费 · Linux.do' },
                { role: '金额与倒计时', rpx: 'Tabular', px: 'JetBrains Mono', sample: '价值 ¥140 · 剩 2 天 11 小时' },
              ].map((row) => (
                <div
                  key={row.role}
                  className="px-5 py-3 grid grid-cols-12 items-center gap-3"
                >
                  <span className="col-span-4 font-medium text-zinc-900 dark:text-zinc-100">
                    {row.role}
                  </span>
                  <span className="col-span-3 font-mono-num text-zinc-500 dark:text-zinc-400">
                    {row.rpx} ({row.px})
                  </span>
                  <span className="col-span-5 text-zinc-600 dark:text-zinc-300 truncate">
                    {row.sample}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Section 4: Release Center + Live freebie-radar Pipeline + Native WeChat Mini Program Code Export */}
      {section === 'channels' && (
        <section className="space-y-6">
          <div>
            <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              发布与微信小程序打包中心
            </h1>
            <p className="mt-1.5 text-[14px] leading-[1.6] text-zinc-600 dark:text-zinc-400">
              在线完成服务预检、注入正式 AppID 与线上 HTTPS 域名，一键导出含{' '}
              <span className="font-mono-num text-zinc-800 dark:text-zinc-200">DEPLOY_GUIDE.md</span>{' '}
              的原生微信开发者工具提审工程包。
            </p>
          </div>

          <ReleaseCenterSection
            liveSources={liveSources}
            enabledSourcesCount={enabledSourcesCount}
            totalSourcesCount={sources.length}
            onCopyText={onCopyText}
          />

          {/* Live Upstream Sync Summary */}
          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                  实时渠道拉取结果（/api/radar/feed）
                </h3>
                <p className="mt-0.5 text-[12px] text-zinc-500 dark:text-zinc-400 font-mono-num">
                  最近同步：{syncedTimeText} · 当前开启 {enabledSourcesCount}/{sources.length} 源
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshFeed}
                disabled={isRefreshing}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? '同步中...' : '强制刷新渠道'}</span>
              </button>
            </div>

            {liveSources.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {liveSources.map((src) => (
                  <div
                    key={src.id}
                    className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3"
                  >
                    <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {src.name}
                    </p>
                    <p className="mt-1 text-[12px] font-mono-num text-zinc-500 dark:text-zinc-400">
                      {src.status === 'live'
                        ? `实时拉取 ${src.count} 条`
                        : '暂用本地保底库'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Native WeChat Mini Program Code Explorer */}
          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="w-4 h-4 accent-text shrink-0" />
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  原生微信小程序源码预览（miniprogram/）
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onCopyText(fileContent, `已复制 ${selectedFilePath}`)}
                disabled={!fileContent}
                className="min-h-[34px] px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[12px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>复制当前文件</span>
              </button>
            </div>

            <div className="grid grid-cols-12 min-h-[340px]">
              <div className="col-span-4 border-r border-zinc-100 dark:border-zinc-800 max-h-[380px] overflow-y-auto divide-y divide-zinc-100/80 dark:divide-zinc-800/60">
                {miniFiles.map((file) => {
                  const active = selectedFilePath === file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedFilePath(file.path)}
                      className={`w-full px-3.5 py-2.5 text-left text-[12px] font-mono-num transition-colors cursor-pointer truncate block ${
                        active
                          ? 'accent-soft-bg accent-text font-semibold'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      {file.path}
                    </button>
                  );
                })}
              </div>
              <div className="col-span-8 bg-zinc-50/70 dark:bg-[#0D1117] p-4 max-h-[380px] overflow-auto">
                {loadingFile ? (
                  <p className="text-[12px] text-zinc-500 font-mono-num">正在读取文件...</p>
                ) : (
                  <pre className="text-[12px] leading-[1.6] font-mono-num text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap break-all">
                    {fileContent}
                  </pre>
                )}
              </div>
            </div>
          </div>

          {/* Orthogonal Field Mapping Table */}
          <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 accent-text" />
                <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
                  freebie-radar 正交字段与微信端映射
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    'https://github.com/ZiChuanLan/freebie-radar',
                    '已复制 GitHub 仓库地址'
                  )
                }
                className="text-[12px] font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>GitHub 仓库</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-[13px]">
              {[
                {
                  field: 'kind (内容形态)',
                  values: 'freebie / deal / opensource / info',
                  uiSlot: '详情页首行分类标识 + 黑名单自动过滤 noise',
                },
                {
                  field: 'obtain (获取方式)',
                  values: 'free / conditional / trial / promo / lottery',
                  uiSlot: '首页「仅看直接免费」核心开关，隔离抽奖与门槛',
                },
                {
                  field: 'category (垂直领域)',
                  values: 'ai / game / cloud / software / media / dev / vps',
                  uiSlot: '首页横向单行筛选 Tabs 与教程库主题分组',
                },
                {
                  field: 'FREEBIE_RADAR_API_URL',
                  values: '环境变量可选配置（仅服务端读取）',
                  uiSlot: '支持直连你自托管的 freebie-radar 实例 JSON 接口',
                },
              ].map((item) => (
                <div key={item.field} className="px-5 py-3.5 grid grid-cols-12 gap-3">
                  <div className="col-span-3 font-mono-num font-medium text-zinc-900 dark:text-zinc-100">
                    {item.field}
                  </div>
                  <div className="col-span-4 font-mono-num text-[12px] text-zinc-500 dark:text-zinc-400">
                    {item.values}
                  </div>
                  <div className="col-span-5 text-zinc-700 dark:text-zinc-300">
                    {item.uiSlot}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
