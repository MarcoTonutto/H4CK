import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  VirusCraftDataRow,
  VirusDisguiseKind,
  VirusItemView,
  VirusStatusResponse,
  VirusTypeId,
} from "@h4ck/shared";
import { AMARKET_CARDS_BY_ID } from "@h4ck/shared";

import { camouflageVirus, craftVirus, fetchVirus } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import { DataDossier, ServerPartFromName, VirusUsb } from "./BbmInventoryIcons";
import styles from "./Virus.module.css";
import { formatMoney, parseGroupedInteger } from "../lib/formatMoney";

interface Props {
  onClose: () => void;
}

type Page = "create" | "crafting" | "camouflage" | "infections";


function unitLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatLeft(ms: number): string {
  if (ms <= 0) return "finishing";
  const totalSec = Math.ceil(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (days > 0) {
    return `${unitLabel(days, "day", "days")} ${unitLabel(hours, "hour", "hours")} left`;
  }
  if (hours > 0) {
    return `${unitLabel(hours, "hour", "hours")} ${unitLabel(minutes, "minute", "minutes")} left`;
  }
  if (minutes > 0) {
    return `${unitLabel(minutes, "minute", "minutes")} left`;
  }
  return "less than 1 minute left";
}

function progressOf(startedAt: string | null, endsAt: string | null, now: number) {
  if (!endsAt) return { pct: 0, leftMs: 0 };
  const end = new Date(endsAt).getTime();
  const start = startedAt ? new Date(startedAt).getTime() : end;
  const span = Math.max(1, end - start);
  const leftMs = Math.max(0, end - now);
  const pct = Math.max(0, Math.min(100, ((now - start) / span) * 100));
  return { pct, leftMs };
}

function WaitMeter({
  name,
  startedAt,
  endsAt,
  now,
  doneLabel,
  progressLabel,
}: {
  name: string;
  startedAt: string | null;
  endsAt: string | null;
  now: number;
  doneLabel: string;
  progressLabel: string;
}) {
  const { pct, leftMs } = progressOf(startedAt, endsAt, now);
  const rounded = Math.round(pct);
  const remaining = formatLeft(leftMs);
  return (
    <article className={styles.meterCard}>
      <div className={styles.meterHead}>
        <strong>{name}</strong>
        <span>{remaining}</span>
      </div>
      <div
        className={styles.craftStage}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
        aria-valuetext={`${rounded} percent ${doneLabel}, ${remaining}`}
        aria-label={`${name} ${progressLabel}`}
      >
        <div
          className={styles.craftDial}
          style={{ ["--craft-pct" as string]: String(pct) }}
        >
          <span className={styles.craftOrbit} aria-hidden="true" />
          <span className={styles.craftCore}>
            <strong>{rounded}</strong>
            <em>percent</em>
          </span>
        </div>
        <div className={styles.craftReadout}>
          <p className={styles.meterPct}>
            {rounded} percent {doneLabel}
          </p>
          <p className={styles.meterLeft}>{remaining}</p>
          <div className={styles.meterTrack} aria-hidden="true">
            <span className={styles.meterFill} style={{ width: `${pct}%` }} />
            <span className={styles.meterScan} />
            <span className={styles.meterTicks} />
          </div>
        </div>
      </div>
    </article>
  );
}

function CraftMeter({
  item,
  now,
}: {
  item: VirusItemView;
  now: number;
}) {
  return (
    <WaitMeter
      name={item.name}
      startedAt={item.craftStartedAt}
      endsAt={item.craftEndsAt}
      now={now}
      doneLabel="compiled"
      progressLabel="craft progress"
    />
  );
}

function CamouflageMeter({
  item,
  now,
}: {
  item: VirusItemView;
  now: number;
}) {
  const { pct, leftMs } = progressOf(
    item.camouflageStartedAt,
    item.camouflageEndsAt,
    now,
  );
  const rounded = Math.round(pct);
  const remaining = formatLeft(leftMs);
  const wantsCard = Boolean(item.disguiseCardId);
  const wantsData = Boolean(item.disguiseSubjectKind);
  const card = item.disguiseCardId
    ? AMARKET_CARDS_BY_ID.get(item.disguiseCardId)
    : null;
  const targetLabel = wantsCard ? "card" : "data";
  const usbShare = Math.max(0, 1 - pct / 88);
  const targetShare = Math.min(1, pct / 88);
  return (
    <article className={styles.meterCard}>
      <div className={styles.meterHead}>
        <strong>{item.name}</strong>
        <span>{remaining}</span>
      </div>
      <div
        className={styles.mutateStage}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
        aria-valuetext={`${remaining}, becoming a ${targetLabel}`}
        aria-label={`${item.name} camouflage progress`}
      >
        <div
          className={styles.mutateScene}
          style={{
            ["--mutate-pct" as string]: String(pct),
            ["--usb-share" as string]: String(usbShare),
            ["--target-share" as string]: String(targetShare),
          }}
        >
          <div className={styles.mutateUsb}>
            <VirusUsb virusType={item.virusType} size="detail" />
          </div>
          <div className={styles.mutateTarget}>
            {wantsCard && card ? (
              <img
                className={styles.mutateCard}
                src={card.imagePath}
                alt={card.name}
              />
            ) : null}
            {wantsData ? (
              <DataDossier
                kind={item.disguiseSubjectKind ?? "npc"}
                size="detail"
              />
            ) : null}
          </div>
        </div>
        <div className={styles.craftReadout}>
          <p className={styles.meterLeft}>{remaining}</p>
          <p className={styles.meterPct}>Becoming a {targetLabel}</p>
          <div className={styles.meterTrack} aria-hidden="true">
            <span
              className={styles.meterFill}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </article>
  );
}

function craftDataKey(row: Pick<VirusCraftDataRow, "subjectKind" | "subjectId">) {
  return `${row.subjectKind}:${row.subjectId}`;
}

function virusTabs(hasCrafting: boolean): { id: Page; label: string }[] {
  const tabs: { id: Page; label: string }[] = [];
  if (hasCrafting) tabs.push({ id: "crafting", label: "Crafting" });
  tabs.push(
    { id: "create", label: "Create" },
    { id: "camouflage", label: "Camouflage" },
    { id: "infections", label: "Infections" },
  );
  return tabs;
}

export function VirusApp({ onClose }: Props) {
  const [data, setData] = useState<VirusStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [craftType, setCraftType] = useState<VirusTypeId>("data_siphon");
  const [craftQty, setCraftQty] = useState<Record<string, number>>({});
  const [craftSearch, setCraftSearch] = useState("");
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const [camoId, setCamoId] = useState("");
  const [disguiseKind, setDisguiseKind] = useState<VirusDisguiseKind>("card");
  const [cardId, setCardId] = useState("");
  const [packetId, setPacketId] = useState("");
  const [dataQty, setDataQty] = useState("1");
  const [packId, setPackId] = useState("");
  const [componentId, setComponentId] = useState("");
  const [specialId, setSpecialId] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const reload = useCallback(async () => {
    setData(await fetchVirus());
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load Virus");
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hasCrafting = Boolean(data?.crafting.length);
  const camouflaging = useMemo(
    () => data?.inventory.filter((item) => item.status === "camouflaging") ?? [],
    [data],
  );

  useEffect(() => {
    if (camouflaging.length === 0) return;
    const ends = camouflaging
      .map((item) =>
        item.camouflageEndsAt
          ? new Date(item.camouflageEndsAt).getTime()
          : Number.POSITIVE_INFINITY,
      )
      .filter((value) => Number.isFinite(value));
    if (ends.length === 0) return;
    const waitMs = Math.max(0, Math.min(...ends) - Date.now()) + 400;
    const id = window.setTimeout(() => {
      void reload().catch(() => {
        /* keep the last status if the refresh fails */
      });
    }, waitMs);
    return () => window.clearTimeout(id);
  }, [camouflaging, reload]);

  const tabs = useMemo(() => virusTabs(hasCrafting), [hasCrafting]);
  const activePage: Page =
    page && (page !== "crafting" || hasCrafting)
      ? page
      : hasCrafting
        ? "crafting"
        : "create";

  useEffect(() => {
    if (!data?.installed) return;
    if (page === null || (page === "crafting" && !hasCrafting)) {
      setPage(hasCrafting ? "crafting" : "create");
    }
  }, [data, hasCrafting, page]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

  const selectedCraftData = useMemo(() => {
    if (!data) return [];
    return data.craftData
      .map((row) => {
        const key = craftDataKey(row);
        const qty = Math.min(
          row.qty,
          Math.max(0, Math.floor(craftQty[key] ?? 0)),
        );
        return { ...row, chosen: qty };
      })
      .filter((row) => row.chosen > 0);
  }, [craftQty, data]);

  const selectedCraftTotal = selectedCraftData.reduce(
    (sum, row) => sum + row.chosen,
    0,
  );

  const visibleCraftData = useMemo(() => {
    if (!data) return [];
    const query = craftSearch.trim().toLowerCase();
    const rows = query
      ? data.craftData.filter((row) =>
          row.subjectLabel.toLowerCase().includes(query),
        )
      : data.craftData;
    return [...rows].sort((a, b) => {
      const aChosen =
        Math.min(a.qty, Math.max(0, Math.floor(craftQty[craftDataKey(a)] ?? 0))) >
        0
          ? 0
          : 1;
      const bChosen =
        Math.min(b.qty, Math.max(0, Math.floor(craftQty[craftDataKey(b)] ?? 0))) >
        0
          ? 0
          : 1;
      if (aChosen !== bChosen) return aChosen - bChosen;
      return a.subjectLabel.localeCompare(b.subjectLabel);
    });
  }, [craftQty, craftSearch, data]);

  function setCraftChoice(key: string, qty: number, max: number) {
    setError(null);
    const nextQty = Math.min(max, Math.max(0, Math.floor(qty)));
    setCraftQty((prev) => {
      const next = { ...prev };
      if (nextQty > 0) next[key] = nextQty;
      else delete next[key];
      return next;
    });
  }

  useEffect(() => {
    if (!data) return;
    setCraftQty((prev) => {
      const next: Record<string, number> = {};
      for (const row of data.craftData) {
        const key = craftDataKey(row);
        const current = Math.floor(prev[key] ?? 0);
        if (current > 0) next[key] = Math.min(row.qty, current);
      }
      return next;
    });
  }, [data]);

  useEffect(() => {
    if (!error) return;
    createButtonRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);

  async function run(action: () => Promise<VirusStatusResponse>) {
    setBusy(true);
    setError(null);
    try {
      setData(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell} data-app="virus">
      <div className={styles.scanlines} aria-hidden="true" />
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.titleBlock}>
          <p className={styles.kicker}>Unauthorized payload bench</p>
          <h1 className={styles.title}>Virus</h1>
        </div>
        <span className={styles.wallet}>
          {data ? formatMoney(data.money) : ""}
        </span>
      </header>
      <div className={styles.body}>
        {phase === "loading" ? <LoadingBlock label="Loading Virus..." /> : null}
        {error && activePage !== "create" ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}
        {data && !data.installed ? (
          <p className={styles.meta}>Buy Virus from Store.</p>
        ) : null}
        {data?.installed ? (
          <>
            {activePage !== "create" ? (
              <p className={styles.meta}>
                Ready viruses, data, and cards live in BigBlackMarket. This bench
                only builds and disguises payloads.
              </p>
            ) : null}
            <nav
              className={styles.tabs}
              role="tablist"
              aria-label="Virus tools"
            >
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`virus-tab-${tab.id}`}
                  className={styles.tab}
                  aria-selected={activePage === tab.id}
                  aria-controls={`virus-panel-${tab.id}`}
                  data-active={activePage === tab.id ? "true" : "false"}
                  onClick={() => {
                    setError(null);
                    setPage(tab.id);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </>
        ) : null}

        {data?.installed && activePage === "create" ? (
          <section
            className={`${styles.panel} ${styles.createPanel}`}
            role="tabpanel"
            id="virus-panel-create"
            aria-labelledby="virus-tab-create"
          >
            <h2>Create</h2>
            <p className={styles.meta}>
              Costs {data.createDataCost} data. Choose which free data to use.
            </p>
            <label className={styles.craftTypeSelect}>
              Virus type
              <select
                value={craftType}
                onChange={(e) => setCraftType(e.target.value as VirusTypeId)}
              >
                {data.types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}, {unitLabel(t.createDays, "day", "days")}
                  </option>
                ))}
              </select>
            </label>
            {data.craftData.length === 0 ? (
              <p className={styles.meta}>No free data to use.</p>
            ) : (
              <>
                <label className={styles.craftSearch}>
                  Search targets
                  <input
                    value={craftSearch}
                    onChange={(e) => setCraftSearch(e.target.value)}
                    placeholder="Target name"
                    autoComplete="off"
                  />
                </label>
                {selectedCraftData.length > 0 ? (
                  <div className={styles.craftSelected}>
                    <p className={styles.craftSelectedText}>
                      {selectedCraftData
                        .map((row) => `${row.subjectLabel} ${row.chosen}`)
                        .join(", ")}
                    </p>
                    <button
                      type="button"
                      className={styles.craftAction}
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setCraftQty({});
                      }}
                    >
                      Clear selection
                    </button>
                  </div>
                ) : null}
                {visibleCraftData.length === 0 ? (
                  <p className={styles.meta}>No matching free data.</p>
                ) : (
                  <div className={styles.craftDataList}>
                    {visibleCraftData.map((row) => {
                      const key = craftDataKey(row);
                      const chosen = Math.min(
                        row.qty,
                        Math.max(0, Math.floor(craftQty[key] ?? 0)),
                      );
                      const remaining = Math.max(
                        0,
                        data.createDataCost - (selectedCraftTotal - chosen),
                      );
                      return (
                        <div key={key} className={styles.craftDataRow}>
                          <div className={styles.craftDataHead}>
                            <span>
                              {row.subjectLabel} ×{formatMoney(row.qty)}
                            </span>
                            <strong className={styles.craftDataValue}>
                              Using {chosen}
                            </strong>
                          </div>
                          <div className={styles.craftDataControls}>
                            <input
                              className={styles.craftQtyInput}
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={row.qty}
                              step={1}
                              value={chosen}
                              disabled={busy || row.qty < 1}
                              placeholder="Quantity"
                              aria-label={`Quantity of data to use from ${row.subjectLabel}`}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const next =
                                  raw === "" ? 0 : Number(e.target.value);
                                setCraftChoice(
                                  key,
                                  Number.isFinite(next) ? next : 0,
                                  row.qty,
                                );
                              }}
                            />
                            <button
                              type="button"
                              className={styles.craftAction}
                              disabled={busy || row.qty < 1}
                              onClick={() =>
                                setCraftChoice(key, row.qty, row.qty)
                              }
                            >
                              Use all
                            </button>
                            <button
                              type="button"
                              className={styles.craftAction}
                              disabled={busy || remaining < 1}
                              onClick={() =>
                                setCraftChoice(
                                  key,
                                  Math.min(row.qty, remaining),
                                  row.qty,
                                )
                              }
                            >
                              Fill remaining
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
            <div className={styles.craftFooter}>
              <p className={styles.meta}>
                Selected {selectedCraftTotal} of {data.createDataCost} data.
              </p>
              {error ? (
                <div className={styles.error} role="alert">
                  {error}
                </div>
              ) : null}
              <button
                type="button"
                className={styles.btn}
                disabled={busy}
                ref={createButtonRef}
                onClick={() =>
                  void run(async () => {
                    if (selectedCraftTotal !== data.createDataCost) {
                      throw new Error(
                        `Choose exactly ${formatMoney(data.createDataCost)} data. You chose ${formatMoney(selectedCraftTotal)}.`,
                      );
                    }
                    const next = await craftVirus(
                      craftType,
                      selectedCraftData.map((row) => ({
                        subjectKind: row.subjectKind,
                        subjectId: row.subjectId,
                        qty: row.chosen,
                      })),
                    );
                    setCraftQty({});
                    setCraftSearch("");
                    setPage("crafting");
                    return next;
                  })
                }
              >
                <BusyLabel
                  busy={busy}
                  idle="Create virus"
                  pending="Starting..."
                />
              </button>
            </div>
          </section>
        ) : null}

        {data?.installed && activePage === "crafting" && hasCrafting ? (
          <section
            className={styles.panel}
            role="tabpanel"
            id="virus-panel-crafting"
            aria-labelledby="virus-tab-crafting"
          >
            <h2>Crafting</h2>
            <div className={styles.meterList}>
              {data.crafting.map((v) => (
                <CraftMeter key={v.id} item={v} now={now} />
              ))}
            </div>
          </section>
        ) : null}

        {data?.installed && activePage === "camouflage" ? (
          <section
            className={styles.panel}
            role="tabpanel"
            id="virus-panel-camouflage"
            aria-labelledby="virus-tab-camouflage"
          >
            <h2>Camouflage</h2>
            <p className={styles.meta}>
              Costs {formatMoney(data.camouflageCostNow)} and takes 4 hours.
              Choose data from one target, one card, one pack, or one part. The virus is used up.
              You can see which of your objects are infected.
            </p>
            {camouflaging.length > 0 ? (
              <div className={styles.meterList}>
                {camouflaging.map((item) => (
                  <CamouflageMeter key={item.id} item={item} now={now} />
                ))}
              </div>
            ) : null}
            <div className={styles.row}>
              <label>
                Virus
                <select
                  value={camoId}
                  onChange={(e) => setCamoId(e.target.value)}
                >
                  <option value="">Pick</option>
                  {data.inventory
                    .filter(
                      (v) =>
                        ((v.status === "ready" || v.status === "camouflaged") &&
                          !v.locked) ||
                        v.status === "listed_amarket" ||
                        v.status === "listed_market",
                    )
                    .map((v) => {
                      const forSale =
                        v.status === "listed_amarket" ||
                        v.status === "listed_market";
                      return (
                        <option key={v.id} value={v.id} disabled={forSale}>
                          {forSale
                            ? `${v.name} · For sale on BigBlackMarket`
                            : v.name}
                        </option>
                      );
                    })}
                </select>
              </label>
              <label>
                Group
                <select
                  value={disguiseKind}
                  onChange={(e) => {
                    const next = e.target.value as VirusDisguiseKind;
                    setDisguiseKind(next);
                    if (next === "card") {
                      setPacketId("");
                      setDataQty("1");
                      setPackId("");
                      setComponentId("");
                    } else if (next === "data") {
                      setCardId("");
                      setPackId("");
                      setComponentId("");
                    } else if (next === "pack") {
                      setCardId("");
                      setPacketId("");
                      setComponentId("");
                    } else {
                      setCardId("");
                      setPacketId("");
                      setPackId("");
                    }
                  }}
                >
                  <option value="card">Cards</option>
                  <option value="data">Data</option>
                  <option value="pack">Packs</option>
                  <option value="component">Parts</option>
                  <option value="special">Specials</option>
                </select>
              </label>
            </div>
            {data.inventory.some(
              (v) =>
                v.status === "listed_amarket" || v.status === "listed_market",
            ) ? (
              <div className={styles.meterList}>
                {data.inventory
                  .filter(
                    (v) =>
                      v.status === "listed_amarket" ||
                      v.status === "listed_market",
                  )
                  .map((v) => (
                    <article key={v.id} className={styles.infectedCard}>
                      <div className={styles.meterHead}>
                        <strong>{v.name}</strong>
                        <span className={styles.meta}>For sale</span>
                      </div>
                      <p className={styles.meta}>
                        This virus is for sale on BigBlackMarket. You can
                        camouflage it after you cancel the listing.
                      </p>
                    </article>
                  ))}
              </div>
            ) : null}
            {disguiseKind === "card" ? (
              <div className={styles.row}>
                <label>
                  Card
                  <select
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                  >
                    <option value="">None</option>
                    {data.cards.map((c) => (
                      <option key={c.cardId} value={c.cardId}>
                        {c.name} ×{formatMoney(c.availableQty)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : disguiseKind === "pack" ? (
              <div className={styles.row}>
                <label>
                  Pack
                  <select
                    value={packId}
                    onChange={(e) => setPackId(e.target.value)}
                  >
                    <option value="">None</option>
                    {(data.packs ?? []).map((pack) => (
                      <option key={pack.id} value={pack.id}>
                        {pack.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : disguiseKind === "component" ? (
              <div className={styles.row}>
                <label>
                  Part
                  <select
                    value={componentId}
                    onChange={(e) => setComponentId(e.target.value)}
                  >
                    <option value="">None</option>
                    {(data.components ?? []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                {componentId ? (
                  <ServerPartFromName
                    name={
                      (data.components ?? []).find(
                        (item) => item.id === componentId,
                      )?.name ?? ""
                    }
                    size="detail"
                  />
                ) : null}
              </div>
            ) : disguiseKind === "special" ? (
              <div className={styles.row}>
                <label>
                  Special item
                  <select
                    value={specialId}
                    onChange={(e) => setSpecialId(e.target.value)}
                  >
                    <option value="">None</option>
                    {(data.specials ?? []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <div className={styles.row}>
                <label>
                  Data
                  <select
                    value={packetId}
                    onChange={(e) => setPacketId(e.target.value)}
                  >
                    <option value="">None</option>
                    {data.packets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.subjectLabel} ×{formatMoney(p.qty)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Data quantity
                  <input
                    value={dataQty}
                    onChange={(e) => setDataQty(e.target.value)}
                  />
                </label>
              </div>
            )}
            <button
              type="button"
              className={styles.btn}
              disabled={busy || !camoId}
              onClick={() =>
                void run(() =>
                  camouflageVirus({
                    virusId: camoId,
                    disguiseKind,
                    cardId: disguiseKind === "card" ? cardId || null : null,
                    packetId: disguiseKind === "data" ? packetId || null : null,
                    dataQty:
                      disguiseKind === "data" ? parseGroupedInteger(dataQty) || 0 : 0,
                    cardQty: 1,
                    packId: disguiseKind === "pack" ? packId || null : null,
                    componentId:
                      disguiseKind === "component"
                        ? componentId || null
                        : null,
                    specialId:
                      disguiseKind === "special" ? specialId || null : null,
                  }),
                )
              }
            >
              Camouflage
            </button>
            {data.infectedObjects.length > 0 ? (
              <div className={styles.meterList}>
                <h2>Infected objects</h2>
                <p className={styles.meta}>
                  Only you can see these marks. When you list a card or data on
                  BigBlackMarket, only you can see whether it has a virus
                  attached.
                </p>
                {data.infectedObjects.map((item, index) => (
                  <article
                    key={`${item.kind}-${item.label}-${index}`}
                    className={styles.infectedCard}
                  >
                    <div className={styles.meterHead}>
                      <strong>
                        {item.kind === "card" ? "Card" : "Data"} · {item.label}
                      </strong>
                      <span className={styles.infectedBadge}>Infected</span>
                    </div>
                    <p className={styles.meta}>
                      {formatMoney(item.qty)} {item.kind === "card" ? "copies" : "data"} in
                      this group
                    </p>
                  </article>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {data?.installed && activePage === "infections" ? (
          <section
            className={styles.panel}
            role="tabpanel"
            id="virus-panel-infections"
            aria-labelledby="virus-tab-infections"
          >
            <h2>Active infections you started</h2>
            {data.outgoingInfections.length === 0 ? (
              <p className={styles.meta}>None.</p>
            ) : (
              data.outgoingInfections.map((inf) => (
                <p key={inf.id} className={styles.infectRow}>
                  {inf.name} on {inf.victimNick}
                </p>
              ))
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
