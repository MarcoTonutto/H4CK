import type { OsAppId, StoreCatalogId } from "@h4ck/shared";

/** Official shipped app icons under /icons/apps/ (split from Marco's 4×4 sheet). */
export type AppIconId = OsAppId | StoreCatalogId;

export function appIconSrc(id: AppIconId): string {
  return `/icons/apps/${id}.png`;
}
