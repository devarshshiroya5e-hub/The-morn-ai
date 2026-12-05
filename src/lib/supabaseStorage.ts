import { auth } from './firebase';

export const MORNAI_BRAND_BUCKET = 'startup-brand-assets';

export type StartupBrandImageKind = 'logo' | 'wallpaper';

interface UploadStartupBrandAssetOptions {
  ownerUid: string;
  startupId: string;
  imageKind: StartupBrandImageKind;
  fileName: string;
  blob: Blob;
  contentType: string;
  extension: string;
  onProgress?: (progress: number) => void;
}

interface SupabaseStorageConfig {
  baseUrl: string;
  publishableKey: string;
}

interface SupabaseStorageError extends Error {
  code?: string;
  status?: number;
}

const allowedContentTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const allowedExtensions = new Set(['png', 'jpg', 'jpeg', 'webp']);

function getSupabaseStorageConfig(): SupabaseStorageConfig {
  const configuredUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!configuredUrl || !publishableKey) {
    throw new Error(
      'Supabase image storage is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to the deployment environment.'
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(configuredUrl);
  } catch {
    throw new Error('The Supabase Project URL is invalid. Check the VITE_SUPABASE_URL setting.');
  }

  if (
    parsedUrl.protocol !== 'https:' ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash ||
    parsedUrl.pathname !== '/'
  ) {
    throw new Error('The Supabase Project URL must be the HTTPS project origin, without a path or query string.');
  }

  return {
    baseUrl: parsedUrl.origin,
    publishableKey,
  };
}

function assertPathSegment(value: string, label: string): string {
  if (
    !value ||
    value === '.' ||
    value === '..' ||
    value.includes('/') ||
    value.includes('\\') ||
    value.trim() !== value
  ) {
    throw new Error(`Invalid ${label} for Supabase image storage.`);
  }

  return value;
}

function encodeObjectPath(path: string): string {
  return path.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

function createStorageError(status: number, responseText: string): SupabaseStorageError {
  let detail = '';
  try {
    const payload = JSON.parse(responseText) as {
      message?: string;
      error?: string;
      error_description?: string;
    };
    detail = payload.message || payload.error_description || payload.error || '';
  } catch {
    detail = responseText.slice(0, 240);
  }

  const message = status === 403
    ? 'Supabase Storage blocked this upload or deletion. Check the Firebase integration and the MornAI Storage policies.'
    : detail
      ? `Supabase Storage request failed: ${detail}`
      : `Supabase Storage request failed with HTTP ${status}.`;

  const error = new Error(message) as SupabaseStorageError;
  error.status = status;
  error.code = status === 403 ? 'supabase/forbidden' : `supabase/http-${status}`;
  return error;
}

async function getFirebaseAccess(ownerUid: string) {
  await auth.authStateReady();
  const user = auth.currentUser;

  if (!user || user.uid !== ownerUid) {
    throw new Error('Your Firebase sign-in session is missing or does not match this account. Refresh the page and try again.');
  }

  const idToken = await user.getIdToken(false);
  if (!idToken) {
    throw new Error('Could not obtain a Firebase sign-in token. Sign in again and retry.');
  }

  return idToken;
}

function makeObjectPath(
  ownerUid: string,
  startupId: string,
  imageKind: StartupBrandImageKind,
  fileName: string,
  extension: string,
): string {
  const uidFolder = assertPathSegment(ownerUid, 'Firebase user ID');
  const startupFolder = assertPathSegment(startupId, 'startup ID');
  const safeExtension = extension.toLowerCase().replace(/^\./, '');
  if (!allowedExtensions.has(safeExtension)) {
    throw new Error('Only PNG, JPG and WebP images are supported.');
  }

  const safeBaseName = fileName
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(-56) || imageKind;
  const uniqueId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return `${uidFolder}/${startupFolder}/brand/${imageKind}-${uniqueId}-${safeBaseName}.${safeExtension}`;
}

function buildPublicUrl(baseUrl: string, objectPath: string): string {
  return `${baseUrl}/storage/v1/object/public/${MORNAI_BRAND_BUCKET}/${encodeObjectPath(objectPath)}`;
}

// Verify the same unauthenticated image request that the browser makes for a
// public bucket URL. A successful authenticated upload alone does not prove
// that the returned public URL is readable or contains decodable image bytes.
async function verifyPublicImageUrl(publicUrl: string): Promise<void> {
  const retryDelays = [0, 600, 1400];
  let lastFailure = 'The public image request failed.';

  for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
    if (retryDelays[attempt] > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        const probeUrl = new URL(publicUrl);
        probeUrl.searchParams.set('mornai_public_check', `${Date.now()}-${attempt}`);

        const timeoutId = window.setTimeout(() => {
          image.onload = null;
          image.onerror = null;
          reject(new Error('Timed out while loading the public image URL.'));
        }, 6000);

        image.onload = () => {
          window.clearTimeout(timeoutId);
          if (image.naturalWidth > 0 && image.naturalHeight > 0) {
            resolve();
          } else {
            reject(new Error('The public URL returned an image with no readable dimensions.'));
          }
        };

        image.onerror = () => {
          window.clearTimeout(timeoutId);
          reject(new Error('The public image URL could not be loaded. Confirm the bucket is public and the uploaded object exists.'));
        };

        image.src = probeUrl.toString();
      });
      return;
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    }
  }

  const failure = new Error(
    `Supabase accepted the upload, but its public image URL is not displaying. ${lastFailure} Public URL: ${publicUrl}`
  ) as SupabaseStorageError;
  failure.code = 'supabase/public-image-unavailable';
  throw failure;
}

function getOwnedObjectPathFromPublicUrl(publicUrl: string, ownerUid: string, baseUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(publicUrl);
  } catch {
    return null;
  }

  if (parsed.origin !== baseUrl) return null;

  const prefix = `/storage/v1/object/public/${MORNAI_BRAND_BUCKET}/`;
  if (!parsed.pathname.startsWith(prefix)) return null;

  let objectPath: string;
  try {
    objectPath = parsed.pathname
      .slice(prefix.length)
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .join('/');
  } catch {
    return null;
  }

  const parts = objectPath.split('/');
  if (
    parts.length < 4 ||
    parts[0] !== ownerUid ||
    parts[2] !== 'brand' ||
    !['logo', 'wallpaper'].some((kind) => parts[3].startsWith(kind + '-'))
  ) {
    return null;
  }

  return objectPath;
}

export async function uploadStartupBrandAsset({
  ownerUid,
  startupId,
  imageKind,
  fileName,
  blob,
  contentType,
  extension,
  onProgress,
}: UploadStartupBrandAssetOptions): Promise<{ objectPath: string; publicUrl: string }> {
  if (!allowedContentTypes.has(contentType)) {
    throw new Error('Only PNG, JPG and WebP images are supported.');
  }
  if (!blob.size || blob.size > 10 * 1024 * 1024) {
    throw new Error('The image must be greater than 0 bytes and no larger than 10 MB.');
  }

  const config = getSupabaseStorageConfig();
  const idToken = await getFirebaseAccess(ownerUid);
  const objectPath = makeObjectPath(ownerUid, startupId, imageKind, fileName, extension);
  const endpoint = `${config.baseUrl}/storage/v1/object/${MORNAI_BRAND_BUCKET}/${encodeObjectPath(objectPath)}`;

  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', endpoint, true);
    request.timeout = 120_000;
    request.setRequestHeader('apikey', config.publishableKey);
    request.setRequestHeader('Authorization', `Bearer ${idToken}`);
    request.setRequestHeader('Content-Type', contentType);
    request.setRequestHeader('Cache-Control', 'max-age=31536000, immutable');
    request.setRequestHeader('x-upsert', 'false');

    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };

    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress?.(100);
        resolve();
        return;
      }

      reject(createStorageError(request.status, request.responseText || ''));
    };
    request.onerror = () => {
      const error = new Error('Network error while uploading the image to Supabase. Check your connection and retry.') as SupabaseStorageError;
      error.code = 'supabase/network';
      reject(error);
    };
    request.ontimeout = () => {
      const error = new Error('The image upload timed out. Check your connection and retry.') as SupabaseStorageError;
      error.code = 'supabase/timeout';
      reject(error);
    };
    request.onabort = () => {
      const error = new Error('The image upload was cancelled.') as SupabaseStorageError;
      error.code = 'supabase/aborted';
      reject(error);
    };

    request.send(blob);
  });

  const publicUrl = buildPublicUrl(config.baseUrl, objectPath);
  try {
    await verifyPublicImageUrl(publicUrl);
  } catch (verificationError) {
    // Do not persist a URL that cannot be displayed. Clean up the object rather
    // than leave unusable files behind when users retry their upload.
    await deleteStartupBrandAssetPath(objectPath, ownerUid).catch((cleanupError) => {
      console.warn('Could not clean up an image whose public URL failed verification:', cleanupError);
    });
    console.error('MornAI public image verification failed:', publicUrl, verificationError);
    throw verificationError;
  }

  return { objectPath, publicUrl };
}

export async function deleteStartupBrandAssetPath(objectPath: string, ownerUid: string): Promise<void> {
  const config = getSupabaseStorageConfig();
  const parts = objectPath.split('/');
  if (
    parts.length < 4 ||
    parts[0] !== ownerUid ||
    parts[2] !== 'brand' ||
    !['logo', 'wallpaper'].some((kind) => parts[3].startsWith(kind + '-'))
  ) {
    throw new Error('Refusing to delete an image outside this account’s MornAI brand-assets folder.');
  }

  const idToken = await getFirebaseAccess(ownerUid);
  const response = await fetch(`${config.baseUrl}/storage/v1/object/${MORNAI_BRAND_BUCKET}`, {
    method: 'DELETE',
    headers: {
      apikey: config.publishableKey,
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefixes: [objectPath] }),
  });

  if (!response.ok) {
    throw createStorageError(response.status, await response.text());
  }
}

export async function deleteStartupBrandAssetByUrl(publicUrl: string, ownerUid: string): Promise<void> {
  const config = getSupabaseStorageConfig();
  const objectPath = getOwnedObjectPathFromPublicUrl(publicUrl, ownerUid, config.baseUrl);
  // Ignore Firebase Storage URLs, unrelated hosts and files outside the owner's folder.
  if (!objectPath) return;
  await deleteStartupBrandAssetPath(objectPath, ownerUid);
}
