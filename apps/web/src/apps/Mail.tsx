import { useCallback, useEffect, useState } from "react";
import type { MailStatusResponse } from "@h4ck/shared";
import { fetchMail, markMailRead, sendMail } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Mail.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function MailApp({ onClose }: Props) {
  const [data, setData] = useState<MailStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"inbox" | "sent" | "compose">("inbox");
  const [toNick, setToNick] = useState("");
  const [body, setBody] = useState("");
  const [money, setMoney] = useState("0");
  const [packetId, setPacketId] = useState("");
  const [dataQty, setDataQty] = useState("0");
  const [cardId, setCardId] = useState("");
  const [virusId, setVirusId] = useState("");

  const reload = useCallback(async () => {
    const next = await fetchMail();
    setData(next);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load Mail");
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

  async function onSend() {
    setBusy(true);
    setError(null);
    try {
      const next = await sendMail({
        toNick,
        body,
        money: Number(money) || 0,
        packetId: packetId || null,
        dataQty: Number(dataQty) || 0,
        cardId: cardId || null,
        virusId: virusId || null,
      });
      setData(next);
      setBody("");
      setMoney("0");
      setPacketId("");
      setDataQty("0");
      setCardId("");
      setVirusId("");
      setTab("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send mail");
    } finally {
      setBusy(false);
    }
  }

  async function onOpen(messageId: string) {
    try {
      const next = await markMailRead(messageId);
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open mail");
    }
  }

  return (
    <div className={styles.shell} data-app="mail">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.titleBlock}>
          <p className={styles.kicker}>Mailbox</p>
          <h1 className={styles.title}>Mail</h1>
        </div>
        <span className={styles.wallet}>
          {data ? `${formatMoney(data.money)}` : ""}
        </span>
      </header>
      <div className={styles.tabs}>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "inbox"}
          onClick={() => setTab("inbox")}
        >
          Inbox{data ? ` (${data.unreadCount})` : ""}
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "sent"}
          onClick={() => setTab("sent")}
        >
          Sent
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "compose"}
          onClick={() => setTab("compose")}
        >
          Compose
        </button>
      </div>
      <div className={styles.body}>
        {phase === "loading" ? <LoadingBlock label="Loading Mail..." /> : null}
        {error ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}
        {data && !data.installed ? (
          <p className={styles.meta}>Get Mail from Store. It is free.</p>
        ) : null}
        {data?.gamberoMission.active ? (
          <p className={styles.meta}>{data.gamberoMission.hint}</p>
        ) : null}
        {data && tab === "inbox" ? (
          <section className={styles.panel}>
            <h2>Inbox</h2>
            <div className={styles.list}>
              {data.inbox.length === 0 ? (
                <p className={styles.meta}>No mail yet.</p>
              ) : null}
              {data.inbox.map((msg) => (
                <article
                  key={msg.id}
                  className={styles.item}
                  data-unread={msg.readAt ? "false" : "true"}
                >
                  <strong>
                    {msg.fromNick}
                    {msg.readAt ? "" : " · unread"}
                  </strong>
                  <p>{msg.body || "(no text)"}</p>
                  <p className={styles.meta}>
                    {msg.attachment.money > 0
                      ? `Money ${formatMoney(msg.attachment.money)}. `
                      : ""}
                    {msg.attachment.dataQty > 0
                      ? `Data ${msg.attachment.dataQty} (${msg.attachment.dataLabel ?? "data"}). `
                      : ""}
                    {msg.attachment.cardName
                      ? `Card ${msg.attachment.cardName}. `
                      : ""}
                    {msg.attachment.virusVisible
                      ? `Virus ${msg.attachment.virusName}.`
                      : ""}
                  </p>
                  {!msg.readAt ? (
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={() => void onOpen(msg.id)}
                    >
                      Mark read
                    </button>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ) : null}
        {data && tab === "sent" ? (
          <section className={styles.panel}>
            <h2>Sent</h2>
            <div className={styles.list}>
              {data.sent.length === 0 ? (
                <p className={styles.meta}>Nothing sent yet.</p>
              ) : null}
              {data.sent.map((msg) => (
                <article key={msg.id} className={styles.item}>
                  <strong>To {msg.toNick}</strong>
                  <p>{msg.body || "(no text)"}</p>
                </article>
              ))}
            </div>
          </section>
        ) : null}
        {data && tab === "compose" && data.installed ? (
          <section className={styles.panel}>
            <h2>New mail</h2>
            <div className={styles.row}>
              <label>
                To (UserFaces name)
                <input
                  value={toNick}
                  onChange={(e) => setToNick(e.target.value)}
                />
              </label>
            </div>
            <div className={styles.row}>
              <label>
                Message
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                />
              </label>
            </div>
            <div className={styles.row}>
              <label>
                Money
                <input
                  value={money}
                  onChange={(e) => setMoney(e.target.value)}
                  inputMode="numeric"
                />
              </label>
              <label>
                Data packet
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
                  inputMode="numeric"
                />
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
                      {c.name} ×{c.availableQty}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Virus
                <select
                  value={virusId}
                  onChange={(e) => setVirusId(e.target.value)}
                >
                  <option value="">None</option>
                  {data.viruses.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.youAreCreator && v.camouflaged
                        ? `${v.name} (camouflaged)`
                        : v.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              type="button"
              className={styles.btn}
              disabled={busy}
              onClick={() => void onSend()}
            >
              <BusyLabel busy={busy} idle="Send" pending="Sending..." />
            </button>
          </section>
        ) : null}
      </div>
    </div>
  );
}
