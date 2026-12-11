import React from 'react';
import logoSrc from '../assets/mornai-logo.jpg';

interface BrandLogoProps {
  className?: string;
  imgClassName?: string;
  alt?: string;
}

/**
 * Official MornAI mark.
 * Inline size variables are emitted in server-rendered markup so the source
 * image cannot flash at its natural 877px size before the app CSS is ready.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = 'grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-[0_10px_26px_rgba(15,23,42,.14)] ring-1 ring-slate-200/80',
  imgClassName = 'h-full w-full rounded-[inherit] object-cover',
  alt = 'MornAI',
}) => {
  const classes = className.split(' ').filter(Boolean);
  const sizeFor = (prefix: string, fallback?: string) => {
    const token = classes.find((value) => value.startsWith(prefix));
    if (!token) return fallback;
    const size = Number(token.slice(prefix.length));
    return Number.isFinite(size) && size > 0 ? `${size / 4}rem` : fallback;
  };

  const logoStyle = {
    '--mornai-logo-width': sizeFor('w-', '2.5rem'),
    '--mornai-logo-height': sizeFor('h-', '2.5rem'),
    '--mornai-logo-sm-width': sizeFor('sm:w-'),
    '--mornai-logo-sm-height': sizeFor('sm:h-'),
  } as unknown as React.CSSProperties;

  return (
    <span className={`${className} mornai-brand-logo`} style={logoStyle}>
      <img
        src={logoSrc}
        alt={alt}
        className={imgClassName}
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
        draggable={false}
      />
    </span>
  );
};

export { logoSrc as mornaiLogoSrc };
