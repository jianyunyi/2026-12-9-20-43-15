import React, { useState } from 'react';
import { Compass } from 'lucide-react';

interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-zinc-100 via-zinc-200/70 to-zinc-100 dark:from-zinc-800 dark:via-zinc-900 dark:to-zinc-800 text-zinc-500 dark:text-zinc-400 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Compass className="w-6 h-6 opacity-60 mb-1.5" strokeWidth={1.6} />
        {fallbackLabel && (
          <span className="text-xs font-medium tracking-tight opacity-75 px-3 text-center">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
