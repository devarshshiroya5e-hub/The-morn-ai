import React from 'react';
import { motion } from 'motion/react';
import { LandingPage } from './LandingPage';
import { useHydrated } from '../lib/useHydrated';

interface PublicLandingShellProps {
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onOpenPrivacy: () => void;
  /**
   * Hides the marketing page behind an open auth dialog without unmounting it,
   * so layout and scroll position are kept and the browser stops painting it.
   */
  hideBackground?: boolean;
  children?: React.ReactNode;
}

/**
 * The public (logged-out) homepage. It is rendered both in the browser and at
 * build time (scripts/render-build.cjs), so keep it free of browser-only logic
 * during the first render.
 */
export const PublicLandingShell: React.FC<PublicLandingShellProps> = ({
  onOpenAuth,
  onOpenPrivacy,
  hideBackground = false,
  children,
}) => {
  const hydrated = useHydrated();

  return (
    <motion.div
      initial={hydrated ? { opacity: 0, y: 4, scale: 0.998 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className="mornai-public-scroll"
    >
      <div
        style={hideBackground ? { visibility: 'hidden' } : undefined}
        aria-hidden={hideBackground || undefined}
      >
        <LandingPage onOpenAuth={onOpenAuth} onOpenPrivacy={onOpenPrivacy} />
      </div>
      {children}
    </motion.div>
  );
};
