// Default to same-origin '/api' so Vercel rewrites (and Vite dev proxy / vercel dev) route seamlessly without hardcoded ports.
let rawApiBase = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '');
if (!rawApiBase.endsWith('/api')) {
  rawApiBase = `${rawApiBase}/api`;
}
export const API_BASE = rawApiBase;
export const ASSET_BASE = API_BASE.replace(/\/api$/i, '');

const SAFE_RELATIVE_MEDIA_REGEX = /^\/uploads\/[a-zA-Z0-9._-]+$/;
const LEGACY_LOCAL_UPLOAD_REGEX = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(\/uploads\/[a-zA-Z0-9._-]+)$/i;

export function resolveMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  if (SAFE_RELATIVE_MEDIA_REGEX.test(trimmed) && !trimmed.includes('..')) {
    return `${ASSET_BASE}${trimmed}`;
  }

  const legacyMatch = trimmed.match(LEGACY_LOCAL_UPLOAD_REGEX);
  if (legacyMatch && !legacyMatch[1].includes('..')) {
    return `${ASSET_BASE}${legacyMatch[1]}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }

  return '';
}
