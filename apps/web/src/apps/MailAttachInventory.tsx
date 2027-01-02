import { useMemo, useState } from "react";
import {
  AMARKET_CARDS_BY_ID,
  formatMoney,
  type MailStatusResponse,
} from "@h4ck/shared";
import {
  CamouflagedVirusIcon,
  DataDossier,
  ServerPartFromName,
  VirusUsb,
} from "./BbmInventoryIcons";
import { packImageSrc } from "./AmarketPackOpening";
import styles from "./Mail.module.css";

export interface MailAttachSelection {
  dataKey: string;
  dataQty: number;
  cardId: string;
  virusId: string;
  packId: string;
  componentId: string;
  specialId: string;
}

type InventoryFilter =
  | "all"
  | "data"
  | "cards"
  | "packs"
  | "parts"
  | "specials"
  | "viruses";

const FILTERS: Array<{ id: InventoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "data", label: "Data" },
  { id: "cards", label: "Cards" },
  { id: "packs", label: "Packs" },
  { id: "parts", label: "Parts" },
  { id: "specials", label: "Specials" },
  { id: "viruses", label: "Viruses" },
];

export function copyNameWithoutMark(name: string): string {
  return name.replace(/ · Infected$/u, "");
}

export function packetChoiceId(
  packet: MailStatusResponse["packets"][number],
): string {
  return packet.packetId ?? `${packet.subjectKind}:${packet.subjectId}`;
}

export function cardChoiceId(card: MailStatusResponse["cards"][number]): string {
  return card.groupId ?? card.cardId;
}

export function sendQtyForPacket(
  packet: MailStatusResponse["packets"][number] | null,
  dataQty: number,
): number {
  if (!packet) return 0;
  if (packet.infected) return packet.qty;
  return Math.min(Math.max(1, dataQty), packet.qty);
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

function matchesQuery(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLowerCase().includes(query);
}

export function MailAttachInventory({
  data,
  selection,
  busy,
  onChange,
  onCancel,
  onDone,
}: {
  data: MailStatusResponse;
  selection: MailAttachSelection;
  busy: boolean;
  onChange: (next: MailAttachSelection) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [filter, setFilter] = useState<InventoryFilter>("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const selectedPacket =
    data.packets.find((packet) => packetChoiceId(packet) === selection.dataKey) ??
    null;
  const sendDataQty = sendQtyForPacket(selectedPacket, selection.dataQty);

  const packets = useMemo(
    () =>
      data.packets.filter((packet) =>
        matchesQuery(copyNameWithoutMark(packet.subjectLabel), q),
      ),
    [data.packets, q],
  );
  const cards = useMemo(
    () =>
      data.cards.filter((card) =>
        matchesQuery(copyNameWithoutMark(card.name), q),
      ),
    [data.cards, q],
  );
  const packs = useMemo(
    () =>
      (data.packs ?? []).filter((pack) =>
        matchesQuery(copyNameWithoutMark(pack.name), q),
      ),
    [data.packs, q],
  );
  const components = useMemo(
    () =>
      (data.components ?? []).filter((item) =>
        matchesQuery(copyNameWithoutMark(item.name), q),
      ),
    [data.components, q],
  );
  const viruses = useMemo(
    () =>
      data.viruses.filter((virus) => {
        const name =
          virus.youAreCreator && virus.camouflaged
            ? `${virus.name} camouflaged`
            : virus.name;
        return matchesQuery(name, q);
      }),
    [data.viruses, q],
  );

  const showData = filter === "all" || filter === "data";
  const showCards = filter === "all" || filter === "cards";
  const showPacks = filter === "all" || filter === "packs";
  const showParts = filter === "all" || filter === "parts";
  const showSpecials = filter === "all" || filter === "specials";
  const showViruses = filter === "all" || filter === "viruses";
  const emptyInventory =
    packets.length +
      cards.length +
      packs.length +
      components.length +
      (data.specials ?? []).length +
      viruses.length ===
    0;

  function pickData(nextKey: string) {
    if (selection.dataKey === nextKey) {
      onChange({ ...selection, dataKey: "", dataQty: 0 });
      return;
    }
    const next = data.packets.find((packet) => packetChoiceId(packet) === nextKey);
    onChange({
      ...selection,
      dataKey: nextKey,
      dataQty: next ? (next.infected ? next.qty : 1) : 0,
    });
  }

  function pickOne(
    field: "cardId" | "packId" | "componentId" | "specialId" | "virusId",
    nextId: string,
  ) {
    onChange({
      ...selection,
      [field]: selection[field] === nextId ? "" : nextId,
    });
  }

  return (
    <div
      className={styles.attachOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mail-attach-title"
      data-testid="mail-attach-window"
    >
      <div className={styles.attachWindow}>
        <header className={styles.attachHeader}>
          <div>
            <p className={styles.kicker}>Inventory</p>
            <h2 id="mail-attach-title" className={styles.attachTitle}>
              Attach objects
            </h2>
          </div>
          <button
            type="button"
            className={styles.btn}
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
        </header>
        <p className={styles.meta}>
          Choose what to attach. You can send data, a card, a pack, a server
          part, and a virus. Tap a selected object to remove it.
        </p>
        <label className={styles.attachSearch}>
          Search inventory
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name of an object"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <div
          className={styles.attachFilters}
          role="tablist"
          aria-label="Inventory groups"
        >
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={styles.attachFilter}
              data-active={filter === item.id ? "true" : "false"}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className={styles.attachBody}>
          {emptyInventory ? (
            <p className={styles.meta}>No objects you can attach.</p>
          ) : null}
          {showData ? (
            <section className={styles.attachGroup}>
              <h3>Data</h3>
              {packets.length === 0 ? (
                <p className={styles.meta}>No data in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {packets.map((packet) => {
                    const id = packetChoiceId(packet);
                    const selected = selection.dataKey === id;
                    const infected = Boolean(packet.infected);
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-infected={infected ? "true" : "false"}
                          data-attach-id={id}
                          data-testid="mail-attach-data-choice"
                          onClick={() => pickData(id)}
                        >
                          <DataDossier kind={packet.subjectKind} size="row" />
                          <span className={styles.attachItemText}>
                            <strong>
                              {copyNameWithoutMark(packet.subjectLabel)} ×
                              {formatMoney(packet.qty)}
                            </strong>
                            <CopyVirusStatus infected={infected} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {selectedPacket && (filter === "all" || filter === "data") ? (
                <>
                  <p
                    className={
                      selectedPacket.infected
                        ? styles.copyVirusNotice
                        : styles.copyCleanNotice
                    }
                    data-testid="mail-attach-data-notice"
                  >
                    {selectedPacket.infected
                      ? "This copy has a virus. Only you can see this."
                      : "This copy has no virus."}
                  </p>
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
                      onChange={(event) =>
                        onChange({
                          ...selection,
                          dataQty: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                </>
              ) : null}
            </section>
          ) : null}
          {showCards ? (
            <section className={styles.attachGroup}>
              <h3>Cards</h3>
              {cards.length === 0 ? (
                <p className={styles.meta}>No cards in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {cards.map((card) => {
                    const id = cardChoiceId(card);
                    const selected = selection.cardId === id;
                    const infected = Boolean(card.infected);
                    const art = AMARKET_CARDS_BY_ID.get(card.cardId);
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-infected={infected ? "true" : "false"}
                          data-attach-id={id}
                          data-testid="mail-attach-card-choice"
                          onClick={() => pickOne("cardId", id)}
                        >
                          {art ? (
                            <img
                              className={styles.attachCardArt}
                              src={art.imagePath}
                              alt=""
                            />
                          ) : null}
                          <span className={styles.attachItemText}>
                            <strong>
                              {copyNameWithoutMark(card.name)} ×
                              {formatMoney(card.availableQty)}
                            </strong>
                            <CopyVirusStatus infected={infected} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {selection.cardId && (filter === "all" || filter === "cards") ? (
                <p
                  className={
                    data.cards.find(
                      (card) => cardChoiceId(card) === selection.cardId,
                    )?.infected
                      ? styles.copyVirusNotice
                      : styles.copyCleanNotice
                  }
                  data-testid="mail-attach-card-notice"
                >
                  {data.cards.find(
                    (card) => cardChoiceId(card) === selection.cardId,
                  )?.infected
                    ? "This copy has a virus. Only you can see this."
                    : "This copy has no virus."}
                </p>
              ) : null}
            </section>
          ) : null}
          {showPacks ? (
            <section className={styles.attachGroup}>
              <h3>Packs</h3>
              {packs.length === 0 ? (
                <p className={styles.meta}>No packs in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {packs.map((pack) => {
                    const selected = selection.packId === pack.id;
                    const infected = Boolean(pack.infected);
                    return (
                      <li key={pack.id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-infected={infected ? "true" : "false"}
                          data-attach-id={pack.id}
                          data-testid="mail-attach-pack-choice"
                          onClick={() => pickOne("packId", pack.id)}
                        >
                          <img
                            className={styles.attachCardArt}
                            src={packImageSrc(pack.kind)}
                            alt=""
                          />
                          <span className={styles.attachItemText}>
                            <strong>{copyNameWithoutMark(pack.name)}</strong>
                            <CopyVirusStatus infected={infected} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {selection.packId && (filter === "all" || filter === "packs") ? (
                <p
                  className={
                    (data.packs ?? []).find(
                      (pack) => pack.id === selection.packId,
                    )?.infected
                      ? styles.copyVirusNotice
                      : styles.copyCleanNotice
                  }
                  data-testid="mail-attach-pack-notice"
                >
                  {(data.packs ?? []).find(
                    (pack) => pack.id === selection.packId,
                  )?.infected
                    ? "This copy has a virus. Only you can see this."
                    : "This copy has no virus."}
                </p>
              ) : null}
            </section>
          ) : null}
          {showParts ? (
            <section className={styles.attachGroup}>
              <h3>Server parts</h3>
              {components.length === 0 ? (
                <p className={styles.meta}>No server parts in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {components.map((item) => {
                    const selected = selection.componentId === item.id;
                    const infected = Boolean(item.infected);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-infected={infected ? "true" : "false"}
                          data-attach-id={item.id}
                          data-testid="mail-attach-part-choice"
                          onClick={() => pickOne("componentId", item.id)}
                        >
                          <ServerPartFromName name={item.name} size="row" />
                          <span className={styles.attachItemText}>
                            <strong>{copyNameWithoutMark(item.name)}</strong>
                            <CopyVirusStatus infected={infected} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {selection.componentId &&
              (filter === "all" || filter === "parts") ? (
                <p
                  className={
                    (data.components ?? []).find(
                      (item) => item.id === selection.componentId,
                    )?.infected
                      ? styles.copyVirusNotice
                      : styles.copyCleanNotice
                  }
                  data-testid="mail-attach-part-notice"
                >
                  {(data.components ?? []).find(
                    (item) => item.id === selection.componentId,
                  )?.infected
                    ? "This copy has a virus. Only you can see this."
                    : "This copy has no virus."}
                </p>
              ) : null}
            </section>
          ) : null}
          {showSpecials ? (
            <section className={styles.attachGroup}>
              <h3>Special items</h3>
              {(data.specials ?? []).length === 0 ? (
                <p className={styles.meta}>No special items in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {(data.specials ?? []).map((item) => {
                    const selected = selection.specialId === item.id;
                    const infected = Boolean(item.infected);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-infected={infected ? "true" : "false"}
                          onClick={() => pickOne("specialId", item.id)}
                        >
                          <span className={styles.attachItemText}>
                            <strong>{copyNameWithoutMark(item.name)}</strong>
                            <CopyVirusStatus infected={infected} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}
          {showViruses ? (
            <section className={styles.attachGroup}>
              <h3>Viruses</h3>
              {viruses.length === 0 ? (
                <p className={styles.meta}>No viruses in inventory.</p>
              ) : (
                <ul className={styles.attachListPick}>
                  {viruses.map((virus) => {
                    const selected = selection.virusId === virus.id;
                    const camouflaged = virus.camouflaged;
                    const label =
                      virus.youAreCreator && virus.camouflaged
                        ? `${virus.name} (camouflaged)`
                        : virus.name;
                    return (
                      <li key={virus.id}>
                        <button
                          type="button"
                          className={styles.attachItem}
                          data-selected={selected ? "true" : "false"}
                          data-attach-id={virus.id}
                          data-testid="mail-attach-virus-choice"
                          onClick={() => pickOne("virusId", virus.id)}
                        >
                          {camouflaged ? (
                            <CamouflagedVirusIcon />
                          ) : (
                            <VirusUsb virusType={virus.virusType} size="row" />
                          )}
                          <span className={styles.attachItemText}>
                            <strong>{label}</strong>
                            <span className={styles.meta}>
                              {virus.status === "camouflaged"
                                ? "Camouflaged"
                                : "Ready"}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}
        </div>
        <div className={styles.attachActions}>
          <button
            type="button"
            className={styles.btn}
            disabled={busy}
            onClick={onDone}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
