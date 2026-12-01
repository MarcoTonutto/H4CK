import { OS_APP_IDS, type OsAppId, type StoreCatalogId } from "@h4ck/shared";

/** Official shipped app icons under /icons/apps/ (split from Marco's 4×4 sheet). */
export type AppIconId = OsAppId | StoreCatalogId;

/** Every PNG shipped under /icons/apps/ (home + store). */
export const SHIPPED_APP_ICON_IDS: readonly OsAppId[] = OS_APP_IDS;

function pathFor(id: AppIconId): string {
  return `/icons/apps/${id}.png`;
}

/** Session-sticky object URLs — survive Home unmount; no HTTP revalidate. */
const blobUrls = new Map<string, string>();
/** Keep decoded bitmaps alive so remounts do not re-decode from scratch. */
const decoded = new Map<string, HTMLImageElement>();

type Listener = () => void;
const listeners = new Set<Listener>();

function notifyIconCache(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Subscribe to blob-cache readiness (for React re-render when boot preload finishes). */
export function subscribeAppIconCache(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAppIconCacheVersion(): number {
  return blobUrls.size;
}

/** Prefer in-memory blob URL; fall back to static path until preload finishes. */
export function appIconSrc(id: AppIconId): string {
  return blobUrls.get(pathFor(id)) ?? pathFor(id);
}

export function getPreloadedAppIcon(
  id: AppIconId,
): HTMLImageElement | undefined {
  return decoded.get(pathFor(id));
}

async function warmIcon(id: AppIconId): Promise<void> {
  const path = pathFor(id);
  if (blobUrls.has(path)) {
    return;
  }

  try {
    const res = await fetch(path, { cache: "force-cache" });
    if (!res.ok) {
      return;
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    blobUrls.set(path, objectUrl);

    if (typeof Image !== "undefined") {
      const img = new Image();
      img.decoding = "async";
      img.src = objectUrl;
      try {
        await img.decode();
      } catch {
        // Still keep the blob URL even if decode fails.
      }
      decoded.set(path, img);
    }
  } catch {
    // Leave path fallback in place.
  }
}

/** Fetch once → blob URL + decoded Image retained for the whole session. */
export function preloadAppIcons(): Promise<void> {
  if (typeof fetch === "undefined") {
    return Promise.resolve();
  }

  return Promise.all(SHIPPED_APP_ICON_IDS.map((id) => warmIcon(id))).then(
    () => {
      notifyIconCache();
    },
  );
}
