import { useCallback, useEffect, useMemo, useState } from "react";
import {
  randomEntrepeniourSpelling,
  type EntrepeniourStatusResponse,
  type IndustrySectorId,
  type WorldNationId,
} from "@h4ck/shared";
import { fetchEntrepeniour, foundCompany } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Entrepeniour.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function EntrepeniourApp({ onClose }: Props) {
  const [brand, setBrand] = useState(() => randomEntrepeniourSpelling());
  const [data, setData] = useState<EntrepeniourStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [nationId, setNationId] = useState<WorldNationId | "">("");
  const [sectorId, setSectorId] = useState<IndustrySectorId | "">("");
  const [sideFilter, setSideFilter] = useState<"all" | "right" | "left">("all");

  const reload = useCallback(async () => {
    const status = await fetchEntrepeniour();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const sectors = useMemo(() => {
    const list = data?.sectors ?? [];
    if (sideFilter === "all") return list;
    return list.filter((s) => s.side === sideFilter);
  }, [data?.sectors, sideFilter]);

  async function onFound() {
    if (busy || !nationId || !sectorId || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await foundCompany({
        name: name.trim(),
        nationId,
        sectorId,
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not found company");
    } finally {
      setBusy(false);
    }
  }

  function goHome() {
    setBrand(randomEntrepeniourSpelling(brand));
    onClose();
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });

  const company = data?.company ?? null;

  return (
    <div className={styles.shell} data-app="entrepeniour" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={goHome}>
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>{brand}</h1>
          <p className={styles.tagline}>Incorporate · HQ · Industry</p>
        </div>
      </header>

      <main className={styles.main}>
        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading incorporation desk…" size={18} />
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {data && !data.installed ? (
          <p className={styles.note}>
            Install {data.brandCanonical} from the Store to found a company.
          </p>
        ) : null}

        {data?.installed && company ? (
          <section className={styles.company}>
            <p className={styles.kicker}>Your company</p>
            <h2 className={styles.companyName}>{company.name}</h2>
            <dl className={styles.dl}>
              <div>
                <dt>HQ</dt>
                <dd>{company.hqNationName}</dd>
              </div>
              <div>
                <dt>Sector</dt>
                <dd>
                  {company.sectorName}{" "}
                  <span className={styles.side} data-side={company.sectorSide}>
                    {company.sectorSide}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Productivity</dt>
                <dd>{company.productivity.toFixed(2)}</dd>
              </div>
              <div>
                <dt>Nation mod</dt>
                <dd>
                  affinity {(company.sectorAffinity * 100).toFixed(0)}% × HQ 1.5
                  = {company.nationMod.toFixed(3)}
                </dd>
              </div>
            </dl>
            <div className={styles.employees}>
              <p className={styles.kicker}>Employees</p>
              <ul>
                {company.employees.map((e) => (
                  <li key={e.accountId}>
                    <span>{e.nick ?? "You"}</span>
                    {e.isFounder ? (
                      <span className={styles.badge}>founder</span>
                    ) : null}
                    <span className={styles.prod}>prod {e.productivity}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className={styles.note}>{data.note}</p>
          </section>
        ) : null}

        {data?.installed && !company ? (
          <section className={styles.found}>
            <p className={styles.kicker}>Found a company</p>
            <p className={styles.blurb}>
              {data.foundingCostNow > 0 ? (
                <>
                  Pay <b>{formatMoney(data.foundingCostNow)}</b>
                  {data.accountantDiscount ? " (Accountant discount)" : ""}.{" "}
                </>
              ) : (
                <>Incorporation is free. </>
              )}
              Choose one nation and one industry sector. One company per account
              in alpha.
            </p>
            <p className={styles.wallet}>
              Wallet: <b>{formatMoney(data.money)}</b>
            </p>

            <label className={styles.field}>
              <span>Company name</span>
              <input
                value={name}
                maxLength={40}
                placeholder="e.g. Northspan Logistics"
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span>HQ nation</span>
              <select
                value={nationId}
                onChange={(e) =>
                  setNationId(e.target.value as WorldNationId | "")
                }
              >
                <option value="">Select nation…</option>
                {data.nations.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} · {n.size} · {n.axes.economy}
                  </option>
                ))}
              </select>
            </label>

            <div className={styles.sideRow} role="group" aria-label="Sector side">
              {(["all", "right", "left"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  className={styles.sideBtn}
                  data-active={sideFilter === side ? "true" : "false"}
                  onClick={() => setSideFilter(side)}
                >
                  {side === "all" ? "All sectors" : side}
                </button>
              ))}
            </div>

            <label className={styles.field}>
              <span>Industry sector</span>
              <select
                value={sectorId}
                onChange={(e) =>
                  setSectorId(e.target.value as IndustrySectorId | "")
                }
              >
                <option value="">Select sector…</option>
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.side})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              className={styles.foundBtn}
              disabled={
                busy ||
                !data.canFound ||
                !name.trim() ||
                !nationId ||
                !sectorId
              }
              aria-busy={busy}
              onClick={() => void onFound()}
            >
              <BusyLabel
                busy={busy}
                idle={
                  data.foundingCostNow > 0
                    ? `Incorporate — ${formatMoney(data.foundingCostNow)}`
                    : "Incorporate — Free"
                }
                pending="Filing…"
              />
            </button>
            {!data.canFound &&
            data.foundingCostNow > 0 &&
            data.money < data.foundingCostNow ? (
              <p className={styles.note}>Need more money in MoneyBank.</p>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
