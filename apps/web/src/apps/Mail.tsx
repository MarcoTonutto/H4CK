import { useCallback, useEffect, useState } from "react";
import type { MailMessageView, MailStatusResponse } from "@h4ck/shared";
import {
  downloadMailAttachments,
  fetchMail,
  markMailRead,
  searchUserFaces,
  sendMail,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { formatMoney, parseGroupedInteger } from "../lib/formatMoney";
import { resolveLoadPhase } from "../lib/loadState";
import {
  MailAttachInventory,
  cardChoiceId,
  copyNameWithoutMark,
  packetChoiceId,
  sendQtyForPacket,
  type MailAttachSelection,
} from "./MailAttachInventory";
import { ServerPartFromName } from "./BbmInventoryIcons";
import styles from "./Mail.module.css";

const TO_SEARCH_DEBOUNCE_MS = 180;

const EMPTY_ATTACH: MailAttachSelection = {
  dataKey: "",
  dataQty: 0,
  cardId: "",
  virusId: "",
  packId: "",
  componentId: "",
  specialId: "",
};

interface Props {
  onClose: () => void;
}

function mailTitle(title: string): string {
  return title.trim() ? title : "(no title)";
}

function attachmentLines(msg: MailMessageView): string[] {
  const lines: string[] = [];
  if (msg.attachment.money > 0) {
    lines.push(`Money ${formatMoney(msg.attachment.money)}`);
  }
  if (msg.attachment.dataQty > 0) {
    lines.push(
      `Data ${formatMoney(msg.attachment.dataQty)} (${msg.attachment.dataLabel ?? "data"})`,
    );
  }
  if (msg.attachment.cardName) {
    lines.push(`Card ${msg.attachment.cardName}`);
  }
  if (msg.attachment.packName) {
    lines.push(`Pack ${msg.attachment.packName}`);
  }
  if (msg.attachment.componentName) {
    lines.push(`Part ${msg.attachment.componentName}`);
  }
  if (msg.attachment.virusVisible) {
    lines.push(`Virus ${msg.attachment.virusName}`);
  }
  if (msg.mine && msg.attachment.hasVirus) {
    lines.push("Infected attachment");
  }
  return lines;
}

function CopyVirusStatus({ infected }: { infected: boolean }) {
  return (
    <span
      className={infected ? styles.copyVirusAttached : styles.copyVirusNone}
      data-testid="mail-copy-virus-status"
      data-infected={infected ? "true" : "false"}
    >
      {infected ? "Virus attached" : "No virus attached"}
    </span>
  );
}

export function MailApp({ onClose }: Props) {
  const [data, setData] = useState<MailStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"inbox" | "sent" | "compose">("inbox");
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [toNick, setToNick] = useState("");
  const [toHits, setToHits] = useState<Array<{ id: string; nick: string }>>([]);
  const [toSearchBusy, setToSearchBusy] = useState(false);
  const [toSearchSettled, setToSearchSettled] = useState(false);
  const [toPicked, setToPicked] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [money, setMoney] = useState("0");
  const [attach, setAttach] = useState<MailAttachSelection>(EMPTY_ATTACH);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachDraft, setAttachDraft] =
    useState<MailAttachSelection>(EMPTY_ATTACH);
  const [replyToNick, setReplyToNick] = useState<string | null>(null);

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
  const selectedPacket =
    data?.packets.find(
      (packet) => packetChoiceId(packet) === attach.dataKey,
    ) ?? null;
  const selectedCard =
    data?.cards.find((card) => cardChoiceId(card) === attach.cardId) ?? null;
  const selectedPack =
    data?.packs?.find((pack) => pack.id === attach.packId) ?? null;
  const selectedComponent =
    data?.components?.find((item) => item.id === attach.componentId) ?? null;
  const selectedSpecial =
    data?.specials?.find((item) => item.id === attach.specialId) ?? null;
  const selectedVirus =
    data?.viruses.find((virus) => virus.id === attach.virusId) ?? null;
  const sendDataQty = sendQtyForPacket(selectedPacket, attach.dataQty);
  const openedMail = data?.inbox.find((msg) => msg.id === openedId) ?? null;
  const hasAttachedObjects = Boolean(
    selectedPacket ||
      selectedCard ||
      selectedPack ||
      selectedComponent ||
      selectedSpecial ||
      selectedVirus,
  );

  function resetCompose() {
    setTitle("");
    setBody("");
    setMoney("0");
    setAttach(EMPTY_ATTACH);
    setAttachDraft(EMPTY_ATTACH);
    setAttachOpen(false);
    setReplyToNick(null);
    setToHits([]);
    setToSearchBusy(false);
    setToSearchSettled(false);
    setToPicked(false);
  }

  useEffect(() => {
    if (tab !== "compose" || replyToNick || toPicked) {
      setToHits([]);
      setToSearchBusy(false);
      setToSearchSettled(false);
      return;
    }
    let cancelled = false;
    const q = toNick.trim();
    if (q.length < 1) {
      setToHits([]);
      setToSearchSettled(false);
      setToSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }
    const handle = window.setTimeout(() => {
      setToSearchBusy(true);
      void searchUserFaces(q)
        .then((res) => {
          if (cancelled) return;
          setToHits(
            res.results
              .filter((hit) => hit.kind === "player")
              .map((hit) => ({ id: hit.id, nick: hit.nick })),
          );
          setToSearchSettled(true);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Name search failed");
          setToHits([]);
          setToSearchSettled(true);
        })
        .finally(() => {
          if (!cancelled) setToSearchBusy(false);
        });
    }, TO_SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [tab, replyToNick, toNick, toPicked]);

  async function onSend() {
    setBusy(true);
    setError(null);
    try {
      if (attach.cardId && !selectedCard) {
        throw new Error("The selected card is no longer available");
      }
      const qty = selectedPacket ? Math.min(sendDataQty, selectedPacket.qty) : 0;
      const next = await sendMail({
        toNick: replyToNick ?? toNick,
        title,
        body,
        money: parseGroupedInteger(money) || 0,
        packetId:
          selectedPacket && qty > 0 ? (selectedPacket.packetId ?? null) : null,
        dataSubjectKind:
          selectedPacket && qty > 0 && !selectedPacket.packetId
            ? selectedPacket.subjectKind
            : null,
        dataSubjectId:
          selectedPacket && qty > 0 && !selectedPacket.packetId
            ? selectedPacket.subjectId
            : null,
        dataQty: qty,
        cardId: selectedCard?.cardId ?? null,
        ...(selectedCard?.groupId
          ? { infectedCardId: selectedCard.groupId }
          : {}),
        cardQty: selectedCard
          ? selectedCard.infected
            ? selectedCard.availableQty
            : 1
          : undefined,
        virusId: attach.virusId || null,
        packId: attach.packId || null,
        componentId: attach.componentId || null,
        specialId: attach.specialId || null,
      });
      setData(next);
      resetCompose();
      setToNick("");
      setTab("sent");
      setOpenedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send mail");
    } finally {
      setBusy(false);
    }
  }

  async function onOpen(messageId: string) {
    setError(null);
    try {
      const next = await markMailRead(messageId);
      setData(next);
      setOpenedId(messageId);
      setTab("inbox");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open mail");
    }
  }

  async function onDownload(messageId: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await downloadMailAttachments(messageId);
      setData(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not download attachments",
      );
    } finally {
      setBusy(false);
    }
  }

  function onReply(msg: MailMessageView) {
    resetCompose();
    setReplyToNick(msg.fromNick);
    setToNick(msg.fromNick);
    setTitle(msg.title ? `Re: ${msg.title}` : "Re:");
    setTab("compose");
  }

  function openInventory() {
    setAttachDraft(attach);
    setAttachOpen(true);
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
          onClick={() => {
            setTab("inbox");
            setOpenedId(null);
            setAttachOpen(false);
          }}
        >
          Inbox{data ? ` (${data.unreadCount})` : ""}
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "sent"}
          onClick={() => {
            setTab("sent");
            setOpenedId(null);
            setAttachOpen(false);
          }}
        >
          Sent
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "compose"}
          onClick={() => {
            setTab("compose");
            setOpenedId(null);
            setReplyToNick(null);
            setAttachOpen(false);
          }}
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
        {data && tab === "inbox" && !openedMail ? (
          <section className={styles.panel}>
            <h2>Inbox</h2>
            <div className={styles.list}>
              {data.inbox.length === 0 ? (
                <p className={styles.meta}>No mail yet.</p>
              ) : null}
              {data.inbox.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  className={styles.itemButton}
                  data-unread={msg.readAt ? "false" : "true"}
                  onClick={() => void onOpen(msg.id)}
                >
                  <strong>
                    {msg.fromNick}
                    {msg.readAt ? "" : " · unread"}
                  </strong>
                  <span className={styles.subject}>{mailTitle(msg.title)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {data && tab === "inbox" && openedMail ? (
          <section className={styles.panel}>
            <button
              type="button"
              className={styles.btn}
              onClick={() => setOpenedId(null)}
            >
              Back to Inbox
            </button>
            <article className={styles.letter}>
              <p className={styles.meta}>From {openedMail.fromNick}</p>
              <h2>{mailTitle(openedMail.title)}</h2>
              <p>{openedMail.body || "(no text)"}</p>
              {attachmentLines(openedMail).length > 0 ? (
                <ul className={styles.attachList}>
                  {attachmentLines(openedMail).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              {openedMail.attachmentsPending ? (
                <p className={styles.meta}>
                  Attachments stay on this mail until you download them.
                </p>
              ) : null}
              {openedMail.attachmentsPending ? (
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy}
                  onClick={() => void onDownload(openedMail.id)}
                >
                  <BusyLabel
                    busy={busy}
                    idle="Download attachments"
                    pending="Downloading..."
                  />
                </button>
              ) : null}
              <button
                type="button"
                className={styles.btn}
                onClick={() => onReply(openedMail)}
              >
                Reply
              </button>
            </article>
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
                  <p className={styles.subject}>{mailTitle(msg.title)}</p>
                  <p>{msg.body || "(no text)"}</p>
                  {attachmentLines(msg).length > 0 ? (
                    <ul className={styles.attachList}>
                      {attachmentLines(msg).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                </article>
              ))}
            </div>
          </section>
        ) : null}
        {data && tab === "compose" && data.installed ? (
          <section className={styles.panel}>
            <h2>{replyToNick ? `Reply to ${replyToNick}` : "New mail"}</h2>
            <div className={styles.row}>
              <div className={styles.toField}>
                <label htmlFor="mail-compose-to">To (UserFaces name)</label>
                <input
                  id="mail-compose-to"
                  value={replyToNick ?? toNick}
                  onChange={(e) => {
                    setToNick(e.target.value);
                    setToPicked(false);
                    setToSearchSettled(false);
                  }}
                  readOnly={Boolean(replyToNick)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={
                    replyToNick ? undefined : "Part of a UserFaces name"
                  }
                  aria-autocomplete={replyToNick ? undefined : "list"}
                  aria-controls={
                    replyToNick ? undefined : "mail-to-suggestions"
                  }
                  aria-expanded={
                    !replyToNick &&
                    !toPicked &&
                    toNick.trim().length > 0 &&
                    toHits.length > 0
                  }
                />
                {!replyToNick && !toPicked && toNick.trim().length > 0 ? (
                  <div
                    id="mail-to-suggestions"
                    className={styles.suggestList}
                    role="listbox"
                    aria-label="Matching UserFaces names"
                    aria-live="polite"
                  >
                    {toSearchBusy && !toSearchSettled ? (
                      <p className={styles.meta}>Searching...</p>
                    ) : null}
                    {toSearchSettled && toHits.length === 0 ? (
                      <p className={styles.meta}>No matching names.</p>
                    ) : null}
                    {toHits.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        className={styles.suggestItem}
                        role="option"
                        onClick={() => {
                          setToNick(hit.nick);
                          setToPicked(true);
                          setToHits([]);
                          setToSearchSettled(false);
                        }}
                      >
                        {hit.nick}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <div className={styles.row}>
              <label>
                Title
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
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
            </div>
            <div className={styles.attachSummary} data-testid="mail-attach-summary">
              <p className={styles.copyPickerLabel}>Attachments</p>
              {hasAttachedObjects ? (
                <ul className={styles.attachChosen}>
                  {selectedPacket ? (
                    <li>
                      <span>
                        Data {formatMoney(sendDataQty)} (
                        {copyNameWithoutMark(selectedPacket.subjectLabel)})
                      </span>
                      <CopyVirusStatus
                        infected={Boolean(selectedPacket.infected)}
                      />
                    </li>
                  ) : null}
                  {selectedCard ? (
                    <li>
                      <span>
                        Card {copyNameWithoutMark(selectedCard.name)}
                      </span>
                      <CopyVirusStatus
                        infected={Boolean(selectedCard.infected)}
                      />
                    </li>
                  ) : null}
                  {selectedPack ? (
                    <li>
                      <span>
                        Pack {copyNameWithoutMark(selectedPack.name)}
                      </span>
                      <CopyVirusStatus
                        infected={Boolean(selectedPack.infected)}
                      />
                    </li>
                  ) : null}
                  {selectedComponent ? (
                    <li>
                      <ServerPartFromName
                        name={selectedComponent.name}
                        size="row"
                      />
                      <span>
                        Part {copyNameWithoutMark(selectedComponent.name)}
                      </span>
                      <CopyVirusStatus
                        infected={Boolean(selectedComponent.infected)}
                      />
                    </li>
                  ) : null}
                  {selectedSpecial ? (
                    <li>
                      <span>
                        Special {copyNameWithoutMark(selectedSpecial.name)}
                      </span>
                      <CopyVirusStatus
                        infected={Boolean(selectedSpecial.infected)}
                      />
                    </li>
                  ) : null}
                  {selectedVirus ? (
                    <li>
                      <span>
                        Virus{" "}
                        {selectedVirus.youAreCreator &&
                        selectedVirus.camouflaged
                          ? `${selectedVirus.name} (camouflaged)`
                          : selectedVirus.name}
                      </span>
                    </li>
                  ) : null}
                </ul>
              ) : (
                <p className={styles.meta}>No objects attached.</p>
              )}
              {selectedPacket?.infected ||
              selectedCard?.infected ||
              selectedPack?.infected ||
              selectedComponent?.infected ? (
                <p
                  className={styles.copyVirusNotice}
                  data-testid="mail-attach-sender-notice"
                >
                  An attached copy has a virus. Only you can see this.
                </p>
              ) : selectedPacket ||
                selectedCard ||
                selectedPack ||
                selectedComponent ? (
                <p className={styles.copyCleanNotice}>
                  The attached copies have no virus.
                </p>
              ) : null}
              {selectedPacket ? (
                <label className={styles.dataQtyBox}>
                  Data to send:{" "}
                  <strong className={styles.dataQtyValue}>
                    {formatMoney(sendDataQty)} / {formatMoney(selectedPacket.qty)}
                  </strong>
                  <input
                    className={styles.dataQtySlider}
                    type="range"
                    min={1}
                    max={Math.max(1, selectedPacket.qty)}
                    step={1}
                    value={sendDataQty}
                    disabled={
                      busy ||
                      selectedPacket.qty < 1 ||
                      Boolean(selectedPacket.infected)
                    }
                    aria-label="Data to send"
                    onChange={(e) =>
                      setAttach((current) => ({
                        ...current,
                        dataQty: Number(e.target.value),
                      }))
                    }
                  />
                </label>
              ) : null}
              <button
                type="button"
                className={styles.btn}
                data-testid="mail-attach-open"
                onClick={openInventory}
              >
                Attach from inventory
              </button>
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
      {data && attachOpen && tab === "compose" && data.installed ? (
        <MailAttachInventory
          data={data}
          selection={attachDraft}
          busy={busy}
          onChange={setAttachDraft}
          onCancel={() => setAttachOpen(false)}
          onDone={() => {
            setAttach(attachDraft);
            setAttachOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
