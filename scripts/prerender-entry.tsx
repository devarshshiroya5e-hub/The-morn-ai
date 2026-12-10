// Build-time entry for the homepage prerender. Bundled by scripts/render-build.cjs.
// It must not import Firebase or any browser-only module.
import { renderToString } from 'react-dom/server';
import { PublicLandingShell } from '../src/components/PublicLandingShell';

export const html = renderToString(
  <PublicLandingShell onOpenAuth={() => undefined} onOpenPrivacy={() => undefined} />,
);
