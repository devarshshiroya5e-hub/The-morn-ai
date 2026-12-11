import React from 'react';
import logoSrc from '../assets/mornai-logo.jpg';

interface BrandLogoProps {
  className?: string;
  imgClassName?: string;
  alt?: string;
}

/**
 * Official MornAI mark.
 * Inline size variables are emitted in the server-rendered markup so the natural
 * 877px source image cannot flash at full size before the app stylesheet loads.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = 'grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-[0_10px_26px_rgba(15,23,42,.14)] ring-1 ring-slate-200/80',
  imgClassName = 'h-full w-full rounded-[inherit] object-cover',
  alt = 'MornAI',
}) => {
  const remSize = (pattern: RegExp, fallback: string) => {
    const match = className.match(pattern);
    return match ? `${Number(match[1]) / 4}rem` : fallback;
  };

  const logoStyle = {
    '--mornai-logo-width': remSize(/(?:^|\\s)w-(\\d+(?:\\.\\d+)?)(?=\\s|$)/, '2.5rem'),
    '--mornai-logo-height': remSize(/(?:^|\\s)h-(\\d+(?:\\.\\d+)?)(?=\\s|$)/, '2.5rem'),
    '--mornai-logo-sm-width': remSize(/(?:^|\\s)sm:w-(\\d+(?:\\.\\d+)?)(?=\\s|$)/, ''),
    '--mornai-logo-sm-height': remSize(/(?:^|\\s)sm:h-(\\d+(?:\\.\\d+)?)(?=\\s|$)/, ''),
  } as React.CSSProperties;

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
