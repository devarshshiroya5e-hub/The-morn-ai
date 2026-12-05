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
  const [broken, setBroken] = useState(false);
  // A previous URL may have failed before the profile received a new Supabase URL.
  // Reset the fallback whenever src changes so the newly uploaded image is retried.
  useEffect(() => {
    setBroken(false);
  }, [src]);
  const initial = (name.trim().charAt(0) || 'M').toUpperCase();

  return src && !broken ? (
    <img
      key={src}
      src={src}
      alt=""
      className={`${className} object-cover`}
      decoding="async"
      onError={() => {
        console.warn('MornAI image failed to load:', src);
        setBroken(true);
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
