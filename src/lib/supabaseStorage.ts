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

// Verify the actual unauthenticated public-object GET and preserve the response
// details. An Image.onerror event hides the HTTP status and Supabase error body,
// which makes private-bucket and missing-object failures indistinguishable.
async function verifyPublicImageUrl(publicUrl: string): Promise<void> {
  const retryDelays = [0, 1200];
  let lastFailure = 'The public image request failed.';

  for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
    if (retryDelays[attempt] > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, retryDelays[attempt]));
    }

    const probeUrl = new URL(publicUrl);
    probeUrl.searchParams.set('mornai_public_check', Date.now() + '-' + attempt);

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
      let response: Response;
      try {
        response = await fetch(probeUrl.toString(), {
          method: 'GET',
          cache: 'no-store',
          credentials: 'omit',
          redirect: 'follow',
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      if (!response.ok) {
        const responseText = await response.text().catch(() => '');
        let detail = '';
        try {
          const payload = JSON.parse(responseText) as {
            message?: string;
            error?: string;
            error_description?: string;
            statusCode?: string | number;
            code?: string;
          };
          detail = payload.message || payload.error_description || payload.error || payload.code || '';
        } catch {
          detail = responseText.replace(/\s+/g, ' ').slice(0, 240);
        }

        throw new Error(
          'Public URL returned HTTP ' + response.status +
          (response.statusText ? ' (' + response.statusText + ')' : '') + '.' +
          (detail ? ' Supabase response: ' + detail : '')
        );
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().startsWith('image/')) {
        const responseText = await response.text().catch(() => '');
        throw new Error(
          'Public URL returned HTTP ' + response.status +
          ' but its Content-Type was "' + (contentType || 'missing') + '", not an image.' +
          (responseText ? ' Response: ' + responseText.replace(/\s+/g, ' ').slice(0, 180) : '')
        );
      }

      const imageBlob = await response.blob();
      if (!imageBlob.size) {
        throw new Error('The public URL returned an empty image file.');
      }

      const objectUrl = URL.createObjectURL(imageBlob);
      try {
        await new Promise<void>((resolve, reject) => {
          const image = new Image();
          const decodeTimeoutId = window.setTimeout(() => {
            image.onload = null;
            image.onerror = null;
            reject(new Error('The public URL returned image bytes, but the browser could not decode them before timeout.'));
          }, 6000);

          image.onload = () => {
            window.clearTimeout(decodeTimeoutId);
            if (image.naturalWidth > 0 && image.naturalHeight > 0) {
              resolve();
            } else {
              reject(new Error('The public URL returned image bytes with no readable dimensions.'));
            }
          };

          image.onerror = () => {
            window.clearTimeout(decodeTimeoutId);
            reject(new Error('Supabase returned HTTP 200, but the downloaded file is not a decodable image.'));
          };

          image.src = objectUrl;
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }

      return;
    } catch (error) {
      lastFailure = error instanceof Error
        ? error.name === 'AbortError'
          ? 'The public image request timed out after 12 seconds.'
          : error.message
        : String(error);

      // A missing object or private bucket will not recover on a retry.
      if (/HTTP 4\d{2}/.test(lastFailure)) break;
    }
  }

  const failure = new Error(
    'Supabase accepted the upload, but the public image URL could not be verified. ' +
    lastFailure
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
    // Preserve the uploaded object on verification failure. Automatically
    // deleting it hides whether Storage created the object and prevents useful
    // diagnostics in the Supabase dashboard.
    const errorCode = verificationError && typeof verificationError === 'object' && 'code' in verificationError
      ? String((verificationError as { code?: unknown }).code || 'unknown')
      : 'unknown';
    console.error('MornAI public image verification failed:', errorCode);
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
