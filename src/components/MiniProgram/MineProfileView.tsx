import { CountUp } from './CountUp';
import React, { useState } from 'react';
import { ChevronRight, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { CATEGORY_LABELS } from '../../data/freebieRadarData';
import { FreebieItem, KeywordRules, PushRule } from '../../types/radar';

interface MineProfileViewProps {
  allItems: FreebieItem[];
  claimedIds: string[];
  bookmarkedIds: string[];
  completedSteps: Record<string, string[]>;
  keywordRules: KeywordRules;
  pushRules: PushRule[];
  onTogglePushRule: (ruleId: string) => void;
  onOpenDetail: (item: FreebieItem) => void;
  onResetProgress: () => void;
  onGenerateSyncCode: () => string;
  onImportSyncCode: (rawCode: string) => { ok: boolean; error?: string };
  onCopyText: (value: string, message: string) => void;
}

type MineTab = 'claimed' | 'saved' | 'push' | 'backup';

export const MineProfileView: React.FC<MineProfileViewProps> = ({
  allItems,
  claimedIds,
  bookmarkedIds,
  completedSteps,
  keywordRules,
  pushRules,
  onTogglePushRule,
  onOpenDetail,
  onResetProgress,
  onGenerateSyncCode,
  onImportSyncCode,
  onCopyText,
}) => {
  const [subTab, setSubTab] = useState<MineTab>('claimed');
  const [exportedCode, setExportedCode] = useState<string>('');
  const [importInput, setImportInput] = useState<string>('');
  const [importError, setImportError] = useState<string | null>(null);

  const claimedItems = allItems.filter((item) => claimedIds.includes(item.id));
  const savedItems = allItems.filter((item) => bookmarkedIds.includes(item.id));
  const totalSavedYuan = claimedItems.reduce((sum, item) => sum + item.estimatedYuan, 0);
  const totalStepsDone = Object.values(completedSteps).reduce(
    (sum, steps) => sum + steps.length,
    0
  );

  const handleExportSync = () => {
    const code = onGenerateSyncCode();
    setExportedCode(code);
    onCopyText(code, '跨设备同步口令已复制，可发给「文件传输助手」保存');
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const result = onImportSyncCode(importInput);
    if (!result.ok) {
      setImportError(result.error || '同步口令无效');
      return;
    }
    setImportInput('');
  };

  const [authUser, setAuthUser] = useState<{
    userId: string;
    nickname: string;
    avatarUrl: string;
  } | null>(() => {
    try {
      const raw = window.localStorage.getItem('shibei_auth_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [authBusy, setAuthBusy] = useState(false);

  const readToken = () => {
    try {
      return window.localStorage.getItem('shibei_auth_token') || '';
    } catch {
      return '';
    }
  };

  const saveAuth = (token: string, user: typeof authUser) => {
    try {
      window.localStorage.setItem('shibei_auth_token', token);
      window.localStorage.setItem('shibei_auth_user', JSON.stringify(user));
    } catch {
      // 忽略存储失败
    }
    setAuthUser(user);
  };

  const clearAuth = () => {
    try {
      window.localStorage.removeItem('shibei_auth_token');
      window.localStorage.removeItem('shibei_auth_user');
    } catch {
      // ignore
    }
    setAuthUser(null);
  };

  // 预览环境没有 wx.login，用一次性 code 调同一个后端；
  // 后端需开 WECHAT_MOCK_LOGIN=1，真实环境会返回明确错误
  const handleLogin = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    try {
      const res = await fetch('/api/auth/wechat-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: `preview-${Date.now()}` }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.token) {
        window.alert(data?.error || '登录失败，请稍后重试');
        return;
      }
      saveAuth(data.token, data.user || null);
    } catch {
      window.alert('网络异常，请稍后重试');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    const token = readToken();
    clearAuth();
    if (!token) return;
    void fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  };

  return (
    <div className="relative px-3.5 pt-3 pb-28">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[230px] mp-veil" aria-hidden="true" />
      <div className="relative space-y-5">
      {/* 微信登录 / 个人资料 */}
      <div className="g-card flex items-center gap-3 px-3.5 py-3">
        {authUser ? (
          <>
            <span className="w-12 h-12 rounded-full shrink-0 border-2 border-[#e6e2da] bg-[#fff0e8] flex items-center justify-center text-[16px] font-black text-[#d84e14] overflow-hidden">
              {authUser.avatarUrl ? (
                <img src={authUser.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                (authUser.nickname || '微')[0]
              )}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-black text-[var(--ink-strong)] truncate">
                {authUser.nickname || '微信用户'}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                已登录 · ID {authUser.userId}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="shrink-0 h-[32px] px-3 rounded-full border-2 border-[#e6e2da] bg-white text-[12px] font-extrabold text-[var(--ink-secondary)] cursor-pointer g-press"
            >
              退出
            </button>
          </>
        ) : (
          <>
            <span className="w-12 h-12 rounded-full shrink-0 border-2 border-[#e6e2da] bg-[#f2f0eb] flex items-center justify-center text-[16px] font-black text-[var(--ink-muted)]">
              ?
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[15px] font-black text-[var(--ink-strong)]">未登录</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--ink-muted)]">
                登录后领取与收藏可跨设备同步
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogin}
              disabled={authBusy}
              className="shrink-0 h-[34px] px-3.5 rounded-full bg-[#ff6b2c] border-b-4 border-[#cc420d] text-white text-[12.5px] font-black cursor-pointer disabled:opacity-60"
            >
              {authBusy ? '登录中…' : '微信登录'}
            </button>
          </>
        )}
      </div>

      {/* Personal Savings Ledger Summary */}
      <div
        className="rounded-[24px] px-4 py-4 text-white"
        style={{
          background:
            'radial-gradient(circle at 22% -20%, rgba(255,255,255,.55) 0%, rgba(255,255,255,0) 46%), linear-gradient(135deg, #ff7a3d 0%, #ff5a1f 100%)',
          borderBottom: '6px solid #cc420d',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-extrabold text-white/90">个人羊毛账本</p>
            <p className="mt-1 text-[30px] font-black tracking-tight font-mono-num leading-none">
              ¥<CountUp value={totalSavedYuan} />
            </p>
          </div>
          <button
            type="button"
            onClick={onResetProgress}
            className="min-h-[34px] px-3 rounded-[14px] text-[11.5px] font-extrabold text-white/95 border-2 border-white/35 hover:bg-white/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>重置记录</span>
          </button>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/25 grid grid-cols-3 gap-2">
          <div>
            <p className="text-[11px] text-white/80">已领羊毛</p>
            <p className="mt-0.5 text-[17px] font-black font-mono-num">
              {claimedItems.length} 项
            </p>
          </div>
          <div>
            <p className="text-[11px] text-white/80">收藏教程</p>
            <p className="mt-0.5 text-[17px] font-black font-mono-num">
              {savedItems.length} 篇
            </p>
          </div>
          <div>
            <p className="text-[11px] text-white/80">完成步骤</p>
            <p className="mt-0.5 text-[17px] font-black font-mono-num">
              {totalStepsDone} 步
            </p>
          </div>
        </div>
      </div>

      {/* 4-Tab Segmented Control */}
      <div className="grid grid-cols-4 gap-1 p-1.5 rounded-full bg-white border-2 border-[#e6e2da] shadow-[0_6px_0_#e6e2da]">
        {[
          { id: 'claimed' as const, label: `已领 (${claimedItems.length})` },
          { id: 'saved' as const, label: `收藏 (${savedItems.length})` },
          { id: 'push' as const, label: '推送' },
          { id: 'backup' as const, label: '跨端备份' },
        ].map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[38px] px-1.5 rounded-full text-[12px] whitespace-nowrap transition-all duration-300 cursor-pointer ${
                active
                  ? 'bg-[#ff6b2c] text-white font-extrabold shadow-[0_4px_0_rgba(0,0,0,0.14)]'
                  : 'text-[var(--ink-muted)] font-bold hover:text-[var(--ink-strong)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {subTab === 'claimed' && (
        <div className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card  overflow-hidden">
          {claimedItems.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[14px] font-medium text-[var(--ink-primary)]">
                还没有已领取的羊毛记录
              </p>
              <p className="mt-1 text-[12px] text-[var(--ink-secondary)]">
                在任意教程详情页点击「标记已领取」后会自动计入省钱账本。
              </p>
            </div>
          ) : (
            claimedItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenDetail(item)}
                className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#f2f0eb] transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] text-[var(--ink-secondary)]">
                    {CATEGORY_LABELS[item.category]} · {item.sourceName} · {item.valueLabel}
                  </div>
                  <p className="mt-1 text-[14px] font-medium text-[var(--ink-strong)] truncate">
                    {item.title}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
              </button>
            ))
          )}
        </div>
      )}

      {subTab === 'saved' && (
        <div className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card  overflow-hidden">
          {savedItems.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-[14px] font-medium text-[var(--ink-primary)]">
                暂未收藏实操教程
              </p>
              <p className="mt-1 text-[12px] text-[var(--ink-secondary)]">
                遇到长期有效的配置教程可随时收藏，方便换机或续期时复查。
              </p>
            </div>
          ) : (
            savedItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenDetail(item)}
                className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-[#f2f0eb] transition-colors cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] text-[var(--ink-secondary)]">
                    {CATEGORY_LABELS[item.category]} · {item.difficulty} · {item.steps.length} 步
                  </div>
                  <p className="mt-1 text-[14px] font-medium text-[var(--ink-strong)] truncate">
                    {item.title}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
              </button>
            ))
          )}
        </div>
      )}

      {subTab === 'push' && (
        <div className="space-y-2.5">
          <p className="px-0.5 text-[12px] leading-[1.55] text-[var(--ink-secondary)]">
            复刻 freebie-radar 多路由推送机制，在微信小程序内通过订阅消息分流推送，避免群聊刷屏。
          </p>
          <div className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card  overflow-hidden">
            {pushRules.map((rule) => (
              <div
                key={rule.id}
                className="px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-[var(--ink-strong)]">
                    {rule.title}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)] leading-[1.45]">
                    {rule.subtitle}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)] font-mono-num">
                    触发频率：{rule.schedule}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  aria-label={`${rule.enabled ? '关闭' : '开启'} ${rule.title}`}
                  onClick={() => onTogglePushRule(rule.id)}
                  className="min-w-[52px] min-h-[44px] flex items-center justify-end shrink-0 cursor-pointer"
                >
                  <span
                    className={`w-[46px] h-[26px] rounded-full p-0.5 transition-colors flex items-center ${
                      rule.enabled
                        ? 'accent-bg justify-end'
                        : 'bg-[var(--oat-deep)] justify-start'
                    }`}
                  >
                    <span className="w-[22px] h-[22px] rounded-full bg-white shadow-xs" />
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'backup' && (
        <div className="space-y-4">
          {/* Export Portable Sync Code Card */}
          <section className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card p-4 space-y-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--ink-strong)]">
                免登录跨设备同步口令
              </h3>
              <p className="mt-1 text-[12px] leading-[1.55] text-[var(--ink-secondary)]">
                无需注册第三方账号，将已领账本、收藏、步骤进度、渠道开关与{' '}
                {keywordRules.subscribe.length + keywordRules.block.length} 条关键词规则打包为一条口令，发给微信「文件传输助手」即可换机恢复。
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportSync}
              className="w-full h-[46px] rounded-xl accent-bg text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>生成并复制同步口令</span>
            </button>

            {exportedCode && (
              <div className="rounded-[12px] bg-[#f2f0eb] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                  <span>最新口令预览（已写入剪贴板）</span>
                  <button
                    type="button"
                    onClick={() => onCopyText(exportedCode, '同步口令已再次复制')}
                    className="inline-flex items-center gap-1 accent-text font-medium cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>复制</span>
                  </button>
                </div>
                <p className="text-[11px] font-mono-num text-[var(--ink-secondary)] break-all line-clamp-3">
                  {exportedCode}
                </p>
              </div>
            )}
          </section>

          {/* Import / Restore Sync Code Card */}
          <section className="rounded-[18px] bg-[var(--surface)] border border-[#f4f1ea] g-card p-4 space-y-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--ink-strong)]">
                粘贴口令恢复配置
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                在另一台设备打开小程序后，粘贴以 SHIBEI1: 开头的口令即可无损还原。
              </p>
            </div>

            <form onSubmit={handleImportSubmit} className="space-y-3">
              <textarea
                rows={3}
                value={importInput}
                onChange={(e) => {
                  setImportInput(e.target.value);
                  setImportError(null);
                }}
                placeholder="在此粘贴 SHIBEI1: 开头的同步口令..."
                className="w-full p-3 rounded-[12px] bg-[#f2f0eb] border border-transparent text-[12px] font-mono-num text-[var(--ink-primary)] focus:outline-none focus:border-[var(--mist-300)] resize-none"
              />
              {importError && (
                <p className="text-[12px] text-red-600 dark:text-red-400">{importError}</p>
              )}
              <button
                type="submit"
                disabled={!importInput.trim()}
                className="w-full h-[46px] rounded-full bg-[var(--ink-strong)] text-[13px] font-medium text-[#FBFAF7] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>验证并恢复全部记录</span>
              </button>
            </form>
          </section>
        </div>
      )}
      </div>
    </div>
  );
};








