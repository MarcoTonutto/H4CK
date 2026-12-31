import {
  isVirusTypeId,
  showcaseDataImagePath,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  type ServerComponentKind,
  type ShowcaseItemKind,
} from "@h4ck/shared";
import { packImageSrc } from "./AmarketPackOpening";
import { VirusUsbStick } from "./BbmVirusUsb";
import { parseServerPartLabel, useServerPartSnapshot } from "./ServerPartModel";
import styles from "./UserFacesShowcase.module.css";

function PartArt({
  kind,
  level,
}: {
  kind: ServerComponentKind;
  level: number;
}) {
  const image = useServerPartSnapshot(kind, level);
  return image ? <img src={image} alt="" /> : null;
}

/** Square picture of any showcase object. The name is always shown next to it. */
export function ShowcaseArt({
  kind,
  name,
  imagePath,
}: {
  kind: ShowcaseItemKind;
  name: string;
  imagePath?: string;
}) {
  let art = null;
  if (kind === "virus") {
    const type = VIRUS_TYPE_IDS.find((id) => VIRUS_TYPE_NAMES[id] === name);
    if (type && isVirusTypeId(type)) {
      art = (
        <span className={styles.virusArt}>
          <VirusUsbStick virusType={type} rotate={false} size="detail" />
        </span>
      );
    }
  } else if (kind === "component") {
    const part = parseServerPartLabel(name);
    if (part) art = <PartArt kind={part.kind} level={part.level} />;
  } else {
    const src =
      imagePath ??
      (kind === "pack"
        ? packImageSrc(name.startsWith("Premium") ? "premium" : "standard")
        : kind === "data"
          ? showcaseDataImagePath("npc")
          : undefined);
    if (src) art = <img src={src} alt="" loading="lazy" />;
  }
  return (
    <span className={styles.art} data-kind={kind} aria-hidden="true">
      {art}
    </span>
  );
}
