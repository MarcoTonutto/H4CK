import { OS_APP_IDS, type OsAppId, type StoreCatalogId } from "@h4ck/shared";

/** Official shipped app icons under /icons/apps/ (split from Marco's 4×4 sheet). */
export type AppIconId = OsAppId | StoreCatalogId;

/** Every PNG shipped under /icons/apps/ (home + store). */
export const SHIPPED_APP_ICON_IDS: readonly OsAppId[] = OS_APP_IDS;

export function appIconSrc(id: AppIconId): string {
  return `/icons/apps/${id}.png`;
}

/** Decoded bitmaps retained for the session so home/store never re-fetch. */
const preloaded = new Map<string, HTMLImageElement>();

export function getPreloadedAppIcon(
  id: AppIconId,
): HTMLImageElement | undefined {
  return preloaded.get(appIconSrc(id));
}

/** Warm HTTP cache + keep decoded images alive from boot. */
export function preloadAppIcons(): Promise<void> {
  if (typeof Image === "undefined") {
    return Promise.resolve();
  }

  return Promise.all(
    SHIPPED_APP_ICON_IDS.map((id) => {
      const src = appIconSrc(id);
      const existing = preloaded.get(src);
      if (existing?.complete && existing.naturalWidth > 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          preloaded.set(src, img);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = src;
      });
    }),
  ).then(() => undefined);
}
