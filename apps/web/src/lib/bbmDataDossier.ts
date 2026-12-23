import type { TargetKind } from "@h4ck/shared";

export type DataDossierFamily = "person" | "company" | "nation";

/** Company and nation files are distinct. Player and person NPC data share the person file. */
export function dataDossierFamily(
  kind: TargetKind | string,
): DataDossierFamily {
  if (kind === "company") return "company";
  if (kind === "state") return "nation";
  return "person";
}

export const DATA_DOSSIER_STORE_SRC: Record<DataDossierFamily, string> = {
  person: "/bbm/data-dossier-person.jpg",
  company: "/bbm/data-dossier-company.jpg",
  nation: "/bbm/data-dossier-nation.jpg",
};

export function dataDossierAlt(family: DataDossierFamily): string {
  if (family === "company") return "Stolen data about a company";
  if (family === "nation") return "Stolen data about a nation";
  return "Stolen data about a person";
}
