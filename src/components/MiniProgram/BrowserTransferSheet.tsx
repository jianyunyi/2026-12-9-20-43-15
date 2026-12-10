import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, QrCode, Share2, Smartphone, X } from 'lucide-react';
import { FreebieItem } from '../../types/radar';

interface BrowserTransferSheetProps {
  item: FreebieItem;
  open: boolean;
  onClose: () => void;
  onCopyText: (value: string, message: string) => void;
}

function detectPlatformHint(entryUrl: string): {
  host: string;
  targetApp: string;
  tip: string;
} {
  try {
    const parsed = new URL(entryUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host.includes('epicgames')) {
      return {
        host,
        targetApp: 'Safari / Chrome 浏览器',
        tip: 'Epic 商店在微信内置浏览器易拦截登录，建议粘贴到系统浏览器合并加入购物车领取。',
      };
    }
    if (host.includes('steampowered')) {
      return {
        host,
        targetApp: 'Steam 手机 App 或系统浏览器',
        tip: '粘贴到系统浏览器后点击「在 Steam 中打开」，可跳过网页二次登录直接入库。',
      };
    }
    if (host.includes('openrouter') || host.includes('cloudflare') || host.includes('github')) {
      return {
        host,
        targetApp: '电脑浏览器（推荐发给文件传输助手）',
        tip: '涉及控制台配置或 Key 生成，发给微信「文件传输助手」在电脑端打开操作最快。',
      };
    }
    if (host.includes('apple.com')) {
      return {
        host,
        targetApp: 'iPhone 自带 Safari 浏览器',
        tip: '在 Safari 地址栏粘贴打开会自动唤起 App Store / Apple Music 完成兑换。',
      };
    }
    return {
      host,
      targetApp: 'Safari / Chrome 系统浏览器',
      tip: '微信内禁止直接打开第三方领取页，粘贴到系统浏览器即可 30 秒完成领取。',
    };
  } catch {
    return {
      host: '官方领取页',
      targetApp: '系统默认浏览器',
      tip: '复制链接后切到手机自带浏览器打开即可完成领取。',
    };
  }
}

export const BrowserTransferSheet: React.FC<BrowserTransferSheetProps> = ({
  item,
  open,
  onClose,
  onCopyText,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const platform = detectPlatformHint(item.entryUrl);

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(item.entryUrl, {
      width: 200,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#18181B',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [open, item.entryUrl]);

  if (!open) return null;

  const commandCardText = [
    `【拾贝雷达 · 每日羊毛】${item.title}`,
    `预估价值：${item.valueLabel} ｜ 时效：${item.expiryText}`,
    `直达入口：${item.entryUrl}`,
    `打开方式：复制上方链接到${platform.targetApp}打开`,
  ].join('\n');

  return (
    <div
      className="fixed lg:absolute inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[86%] overflow-y-auto mp-scroll rounded-t-3xl bg-white dark:bg-[#1A2029] border-t border-zinc-200 dark:border-zinc-800 px-5 pt-3 pb-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="微信端外链中转指引"
      >
        <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium accent-text">
              已自动复制直达链接 · 微信外链中转
            </p>
            <h4 className="mt-0.5 text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">
              30 秒跨 App 打开指引
            </h4>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭中转指引"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* QR Code + Host Info Card */}
        <div className="rounded-2xl bg-[#F6F7F8] dark:bg-[#12161E] border border-zinc-200/80 dark:border-zinc-800 p-4 flex items-center gap-4">
          <div className="w-[104px] h-[104px] rounded-xl bg-white p-1.5 border border-zinc-200/80 shrink-0 flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`${item.title} 领取入口二维码`}
                className="w-full h-full object-contain"
              />
            ) : (
              <QrCode className="w-8 h-8 text-zinc-400" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[12px] font-mono-num font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {platform.host}
            </p>
            <p className="text-[12px] leading-[1.5] text-zinc-600 dark:text-zinc-400">
              {platform.tip}
            </p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
              支持另一台设备扫码直达，或截图相册长按识别
            </p>
          </div>
        </div>

        {/* 3-Step Visual Browser Opening Guide */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-700 dark:text-zinc-300">
            <Smartphone className="w-3.5 h-3.5 accent-text" />
            <span>推荐打开步骤（目标：{platform.targetApp}）</span>
          </div>
          <ol className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/80 text-[13px]">
            <li className="px-3.5 py-2.5 flex items-start gap-2.5">
              <span className="font-mono-num text-[12px] font-semibold accent-text mt-0.5">01</span>
              <span className="text-zinc-700 dark:text-zinc-300 leading-[1.5]">
                链接已自动写入剪贴板，也可点下方「复制口令卡片」发给微信「文件传输助手」。
              </span>
            </li>
            <li className="px-3.5 py-2.5 flex items-start gap-2.5">
              <span className="font-mono-num text-[12px] font-semibold accent-text mt-0.5">02</span>
              <span className="text-zinc-700 dark:text-zinc-300 leading-[1.5]">
                上滑切回桌面，打开 <span className="font-medium text-zinc-900 dark:text-zinc-100">{platform.targetApp}</span>。
              </span>
            </li>
            <li className="px-3.5 py-2.5 flex items-start gap-2.5">
              <span className="font-mono-num text-[12px] font-semibold accent-text mt-0.5">03</span>
              <span className="text-zinc-700 dark:text-zinc-300 leading-[1.5]">
                点击顶部地址栏「粘贴并前往」，完成领取后回到本页勾选记入账本。
              </span>
            </li>
          </ol>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onCopyText(commandCardText, '口令卡片已复制，可发给「文件传输助手」')
            }
            className="h-[46px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[13px] font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>复制口令卡片</span>
          </button>

          <button
            type="button"
            onClick={() => onCopyText(item.entryUrl, '直达链接已再次复制，去浏览器粘贴即可')}
            className="h-[46px] px-3 rounded-xl accent-bg text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>复制直达链接</span>
          </button>
        </div>
      </div>
    </div>
  );
};
