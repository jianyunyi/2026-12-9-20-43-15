import React from 'react';
import { ChevronLeft, MoreHorizontal, CircleDot, Wifi, BatteryFull, Signal } from 'lucide-react';

interface WeChatHeaderProps {
  title: string;
  showBack: boolean;
  onBack: () => void;
  onOpenCapsuleMenu: () => void;
  onCapsuleExit: () => void;
  showStatusBar?: boolean;
}

export const WeChatHeader: React.FC<WeChatHeaderProps> = ({
  title,
  showBack,
  onBack,
  onOpenCapsuleMenu,
  onCapsuleExit,
  showStatusBar = true,
}) => {
  return (
    <div className="sticky top-0 z-30 bg-white/95 dark:bg-[#14181F]/95 backdrop-blur-md border-b border-zinc-200/70 dark:border-zinc-800/80 select-none">
      {/* Simulated iOS status bar only when displayed inside desktop simulator frame */}
      {showStatusBar && (
        <div className="hidden lg:grid grid-cols-3 items-center px-6 pt-2.5 pb-1 text-[12px] font-semibold text-zinc-900 dark:text-zinc-100 font-mono-num">
          <span>09:41</span>
          <div className="flex justify-center" aria-hidden="true">
            <span className="w-[78px] h-[20px] rounded-full bg-zinc-950 dark:bg-black" />
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <Signal className="w-3.5 h-3.5" strokeWidth={2.2} />
            <Wifi className="w-3.5 h-3.5" strokeWidth={2.2} />
            <BatteryFull className="w-4 h-4" strokeWidth={2.2} />
          </div>
        </div>
      )}

      {/* Official WeChat Mini Program 52px Navigation Bar */}
      <div className="h-[52px] px-3 flex items-center justify-between gap-2">
        {/* Left Zone: Back chevron on subpages, clean visual symmetry on root tabs */}
        <div className="w-[88px] flex items-center">
          {showBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="返回上一页"
              className="min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-full text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 btn-tactile cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" strokeWidth={2} />
            </button>
          )}
        </div>

        {/* Center Zone: Page Title */}
        <h2 className="flex-1 text-center text-[16px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
          {title}
        </h2>

        {/* Right Zone: Authentic WeChat Capsule Button */}
        <div className="w-[88px] flex items-center justify-end">
          <div className="flex items-center h-[32px] rounded-full border border-zinc-200 dark:border-zinc-700 bg-white/80 dark:bg-zinc-900/80 overflow-hidden">
            <button
              type="button"
              onClick={onOpenCapsuleMenu}
              aria-label="小程序更多选项"
              className="w-[42px] h-full flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" strokeWidth={2.2} />
            </button>
            <div className="w-[1px] h-4 bg-zinc-200 dark:bg-zinc-700" aria-hidden="true" />
            <button
              type="button"
              onClick={onCapsuleExit}
              aria-label="回到首页"
              className="w-[42px] h-full flex items-center justify-center text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <CircleDot className="w-4 h-4" strokeWidth={2.1} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
