import './index.css';
import './mornaiMotionPolish.css';
import './mornaiPerformance.css';
import './mornaiButtonStability.css';
import './mornaiAuthPerformance.css';

type FirebaseWebConfig = {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
};

const applyFirebaseConfig = (config: FirebaseWebConfig | null | undefined) => {
  if (
    !config ||
    typeof config.apiKey !== 'string' ||
    !config.apiKey.trim() ||
    typeof config.projectId !== 'string' ||
    !config.projectId.trim()
  ) {
    return false;
  }

  (window as Window & { __MORNAI_FIREBASE_CONFIG__?: FirebaseWebConfig }).__MORNAI_FIREBASE_CONFIG__ = config;
  return true;
};

const fetchFirebaseConfig = async (path: string, timeoutMs: number): Promise<FirebaseWebConfig> => {
  const response = await fetch(path, {
    cache: 'no-store',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) {
    throw new Error(`Firebase config unavailable from ${path}`);
  }

  const config = (await response.json()) as FirebaseWebConfig;
  if (!config.apiKey || !config.projectId) throw new Error(`Invalid Firebase config from ${path}`);
  return config;
};

const loadFirebaseConfig = async () => {
  if (typeof window === 'undefined') return;

  const current = (window as Window & { __MORNAI_FIREBASE_CONFIG__?: FirebaseWebConfig }).__MORNAI_FIREBASE_CONFIG__;
  if (current?.apiKey && current?.projectId) return;

  // Try Firebase Hosting and the app API concurrently. The first valid response wins,
  // avoiding the old serial 3s + 2s wait on every cold page load.
  try {
    const config = await Promise.any([
      fetchFirebaseConfig('/__/firebase/init.json', 2200),
      fetchFirebaseConfig('/api/firebase-config', 2800),
    ]);
    applyFirebaseConfig(config);
  } catch {
    // firebase.ts can still use build-time Vite settings when available.
  }
};

const hasBuildFirebaseKey =
  typeof import.meta.env.VITE_FIREBASE_API_KEY === 'string' &&
  import.meta.env.VITE_FIREBASE_API_KEY.trim().length > 0;

if (hasBuildFirebaseKey) {
  void import('./main.tsx');
} else {
  void loadFirebaseConfig()
    .catch(() => undefined)
    .finally(() => import('./main.tsx'));
}
