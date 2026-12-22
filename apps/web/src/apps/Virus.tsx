import { useCallback, useEffect, useState } from "react";
import type { VirusDisguiseKind, VirusStatusResponse, VirusTypeId } from "@h4ck/shared";
import {
  camouflageVirus,
  craftVirus,
  fetchVirus,
  listVirusOnAmarket,
  listVirusOnMarket,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Virus.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatLeft(iso: string | null): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "finishing";
  const hours = Math.ceil(ms / 3_600_000);
  if (hours >= 24) return `${Math.ceil(hours / 24)} days left`;
  return `${hours} hours left`;
}

export function VirusApp({ onClose }: Props) {
  const [data, setData] = useState<VirusStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [craftType, setCraftType] = useState<VirusTypeId>("data_siphon");
  const [camoId, setCamoId] = useState("");
  const [disguiseKind, setDisguiseKind] = useState<VirusDisguiseKind>("card");
  const [cardId, setCardId] = useState("");
  const [packetId, setPacketId] = useState("");
  const [dataQty, setDataQty] = useState("1");
  const [listId, setListId] = useState("");
  const [listPrice, setListPrice] = useState("0");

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

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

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
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.titleBlock}>
          <p className={styles.kicker}>Payload bench</p>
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
        {data?.installed ? (
          <>
            <section className={styles.panel}>
              <h2>Create</h2>
              <p className={styles.meta}>
                Costs {data.createDataCost} data. You hold {data.dataHeld}.
              </p>
              <div className={styles.row}>
                <label>
                  Type
                  <select
                    value={craftType}
                    onChange={(e) => setCraftType(e.target.value as VirusTypeId)}
                  >
                    {data.types.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} · {t.createDays} days
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className={styles.meta}>
                {data.types.find((t) => t.id === craftType)?.blurb}
              </p>
              <button
                type="button"
                className={styles.btn}
                disabled={busy}
                onClick={() => void run(() => craftVirus(craftType))}
              >
                <BusyLabel busy={busy} idle="Create virus" pending="Starting..." />
              </button>
            </section>
            <section className={styles.panel}>
              <h2>Crafting</h2>
              {data.crafting.length === 0 ? (
                <p className={styles.meta}>Nothing in progress.</p>
              ) : (
                data.crafting.map((v) => (
                  <p key={v.id}>
                    {v.name}: {formatLeft(v.craftEndsAt)}
                  </p>
                ))
              )}
            </section>
            <section className={styles.panel}>
              <h2>Inventory</h2>
              <div className={styles.list}>
                {data.inventory.length === 0 ? (
                  <p className={styles.meta}>No ready virus.</p>
                ) : null}
                {data.inventory.map((v) => (
                  <article key={v.id} className={styles.item}>
                    <strong>
                      {v.youAreCreator || !v.camouflaged ? v.name : "Item"}
                    </strong>
                    <p className={styles.meta}>
                      {v.status}
                      {v.camouflaged ? " · camouflaged" : ""}
                      {v.status === "camouflaging"
                        ? ` · ${formatLeft(v.camouflageEndsAt)}`
                        : ""}
                    </p>
                    {v.camouflaged && v.youAreCreator ? (
                      <p className={styles.meta}>
                        Looks like {v.disguiseCardName ?? "data"}
                        {v.disguiseDataQty > 0
                          ? ` and ${v.disguiseDataQty} data`
                          : ""}
                      </p>
                    ) : null}
                  </article>
                ))}
              </div>
            </section>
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
            <section className={styles.panel}>
              <h2>Sell</h2>
              <p className={styles.meta}>
                A plain virus can go on Amarket. A camouflaged card can go on
                Amarket. Camouflaged data can go on BigBlackMarket.
              </p>
              <div className={styles.row}>
                <label>
                  Virus
                  <select
                    value={listId}
                    onChange={(e) => setListId(e.target.value)}
                  >
                    <option value="">Pick</option>
                    {data.inventory
                      .filter(
                        (v) => v.status === "ready" || v.status === "camouflaged",
                      )
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} · {v.status}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Price
                  <input
                    value={listPrice}
                    onChange={(e) => setListPrice(e.target.value)}
                  />
                </label>
              </div>
              <div className={styles.row}>
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy || !listId}
                  onClick={() =>
                    void run(() =>
                      listVirusOnAmarket(listId, Number(listPrice) || 0),
                    )
                  }
                >
                  List on Amarket
                </button>
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy || !listId}
                  onClick={() =>
                    void run(() =>
                      listVirusOnMarket(listId, Number(listPrice) || 0),
                    )
                  }
                >
                  List on BigBlackMarket
                </button>
              </div>
            </section>
            <section className={styles.panel}>
              <h2>Active infections you started</h2>
              {data.outgoingInfections.length === 0 ? (
                <p className={styles.meta}>None.</p>
              ) : (
                data.outgoingInfections.map((inf) => (
                  <p key={inf.id}>
                    {inf.name} on {inf.victimNick}
                  </p>
                ))
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
