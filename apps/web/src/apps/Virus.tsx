import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  VirusDisguiseKind,
  VirusItemView,
  VirusStatusResponse,
  VirusTypeId,
} from "@h4ck/shared";
import { camouflageVirus, craftVirus, fetchVirus } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Virus.module.css";

interface Props {
  onClose: () => void;
}

type Page = "hub" | "create" | "crafting" | "camouflage" | "infections";

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatLeft(ms: number): string {
  if (ms <= 0) return "finishing";
  const totalSec = Math.ceil(ms / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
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

function CraftMeter({
  item,
  now,
}: {
  item: VirusItemView;
  now: number;
}) {
  const { pct, leftMs } = progressOf(item.craftStartedAt, item.craftEndsAt, now);
  return (
    <article className={styles.meterCard}>
      <div className={styles.meterHead}>
        <strong>{item.name}</strong>
        <span>{formatLeft(leftMs)}</span>
      </div>
      <div
        className={styles.meterTrack}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label={`${item.name} craft progress`}
      >
        <span className={styles.meterFill} style={{ width: `${pct}%` }} />
        <span className={styles.meterScan} aria-hidden="true" />
      </div>
      <p className={styles.meterPct}>{Math.round(pct)}% compiled</p>
    </article>
  );
}

export function VirusApp({ onClose }: Props) {
  const [data, setData] = useState<VirusStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<Page>("hub");
  const [craftType, setCraftType] = useState<VirusTypeId>("data_siphon");
  const [camoId, setCamoId] = useState("");
  const [disguiseKind, setDisguiseKind] = useState<VirusDisguiseKind>("card");
  const [cardId, setCardId] = useState("");
  const [packetId, setPacketId] = useState("");
  const [dataQty, setDataQty] = useState("1");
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

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

  const selectedType = useMemo(
    () => data?.types.find((t) => t.id === craftType) ?? null,
    [data, craftType],
  );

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
        <button
          type="button"
          className={styles.back}
          onClick={() => (page === "hub" ? onClose() : setPage("hub"))}
        >
          {page === "hub" ? "Home" : "Back"}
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
        {error ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}
        {data && !data.installed ? (
          <p className={styles.meta}>Buy Virus from Store.</p>
        ) : null}
        {data?.installed && page === "hub" ? (
          <nav className={styles.hub} aria-label="Virus tools">
            <p className={styles.meta}>
              Ready viruses, data, and cards live in BigBlackMarket. This bench
              only builds and disguises payloads.
            </p>
            {(
              [
                ["create", "Create", "Spend data. Compile a new virus."],
                [
                  "crafting",
                  "Crafting",
                  data.crafting.length
                    ? `${data.crafting.length} in progress`
                    : "Nothing compiling",
                ],
                ["camouflage", "Camouflage", "Dress a virus as a card or data."],
                [
                  "infections",
                  "Infections",
                  data.outgoingInfections.length
                    ? `${data.outgoingInfections.length} active`
                    : "None started",
                ],
              ] as const
            ).map(([id, title, hint]) => (
              <button
                key={id}
                type="button"
                className={styles.hubBtn}
                onClick={() => setPage(id)}
              >
                <span className={styles.hubTitle}>{title}</span>
                <span className={styles.hubHint}>{hint}</span>
              </button>
            ))}
          </nav>
        ) : null}

        {data?.installed && page === "create" ? (
          <section className={styles.panel}>
            <h2>Create</h2>
            <p className={styles.meta}>
              Costs {data.createDataCost} data. You hold {data.dataHeld}.
            </p>
            <div className={styles.typeGrid}>
              {data.types.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={styles.typeBtn}
                  data-active={craftType === t.id ? "true" : "false"}
                  onClick={() => setCraftType(t.id)}
                >
                  <strong>{t.name}</strong>
                  <span>{t.createDays} days</span>
                </button>
              ))}
            </div>
            <p className={styles.meta}>{selectedType?.blurb}</p>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const next = await craftVirus(craftType);
                  setPage("crafting");
                  return next;
                })
              }
            >
              <BusyLabel busy={busy} idle="Create virus" pending="Starting..." />
            </button>
          </section>
        ) : null}

        {data?.installed && page === "crafting" ? (
          <section className={styles.panel}>
            <h2>Crafting</h2>
            {data.crafting.length === 0 ? (
              <p className={styles.meta}>Nothing in progress.</p>
            ) : (
              <div className={styles.meterList}>
                {data.crafting.map((v) => (
                  <CraftMeter key={v.id} item={v} now={now} />
                ))}
              </div>
            )}
          </section>
        ) : null}

        {data?.installed && page === "camouflage" ? (
          <section className={styles.panel}>
            <h2>Camouflage</h2>
            <p className={styles.meta}>
              Costs {formatMoney(data.camouflageCostNow)} and takes 4 hours.
              You can pay again later to camouflage again.
            </p>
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
                      (v) => v.status === "ready" || v.status === "camouflaged",
                    )
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Look
                <select
                  value={disguiseKind}
                  onChange={(e) =>
                    setDisguiseKind(e.target.value as VirusDisguiseKind)
                  }
                >
                  <option value="card">Card</option>
                  <option value="data">Data</option>
                  <option value="card_and_data">Card and data</option>
                </select>
              </label>
            </div>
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
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Data
                <select
                  value={packetId}
                  onChange={(e) => setPacketId(e.target.value)}
                >
                  <option value="">None</option>
                  {data.packets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.subjectLabel} ×{p.qty}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Data qty
                <input
                  value={dataQty}
                  onChange={(e) => setDataQty(e.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              className={styles.btn}
              disabled={busy || !camoId}
              onClick={() =>
                void run(() =>
                  camouflageVirus({
                    virusId: camoId,
                    disguiseKind,
                    cardId: cardId || null,
                    packetId: packetId || null,
                    dataQty: Number(dataQty) || 0,
                  }),
                )
              }
            >
              Camouflage
            </button>
          </section>
        ) : null}

        {data?.installed && page === "infections" ? (
          <section className={styles.panel}>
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
