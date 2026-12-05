import React, { useEffect, useState } from 'react';

interface InitialAvatarProps {
  name: string;
  src?: string | null;
  className?: string;
  textClassName?: string;
}

export const InitialAvatar: React.FC<InitialAvatarProps> = ({
  name,
  src,
  className = 'h-10 w-10 rounded-xl',
  textClassName = 'text-sm font-black',
}) => {
  const [retryCount, setRetryCount] = useState(0);
  const [failed, setFailed] = useState(false);

  // Reset the retry cycle whenever a different startup/profile image is supplied.
  useEffect(() => {
    setRetryCount(0);
    setFailed(false);
  }, [src]);

  // Retry transient network/CDN failures instead of permanently showing initials.
  useEffect(() => {
    if (!failed || retryCount >= 2) return;
    const delay = retryCount === 0 ? 700 : 1600;
    const timer = window.setTimeout(() => {
      setFailed(false);
      setRetryCount((count) => count + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [failed, retryCount]);

  const initial = (name.trim().charAt(0) || 'M').toUpperCase();
  const canAddCacheBuster = Boolean(src && (src.startsWith('https://') || src.startsWith('http://')));
  const imageSrc = src && retryCount > 0 && canAddCacheBuster
    ? `${src}${src.includes('?') ? '&' : '?'}mornai_retry=${retryCount}`
    : src;

  return src && !failed ? (
    <img
      key={`${src}-${retryCount}`}
      src={imageSrc || undefined}
      alt=""
      className={`${className} object-cover`}
      decoding="async"
      onError={() => {
        console.warn('MornAI startup/profile image failed to load:', imageSrc, {
          attempt: retryCount + 1,
        });
        setFailed(true);
      }}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`${className} grid place-items-center border border-violet-200 bg-gradient-to-br from-violet-100 via-white to-sky-100 text-violet-700 shadow-sm ${textClassName}`}
    >
      {initial}
    </span>
  );
};
