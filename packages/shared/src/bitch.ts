/**
 * B.I.T.C.H. holder snapshots and privacy-app status API types.
 */

/** Daily holder snapshot for the B.I.T.C.H. stacked-area chart */
export interface BitchHolderSnapshot {
  dayUtc: string;
  people: number;
  companies: number;
  nations: number;
}

export interface BitchHolderCounts {
  people: number;
  companies: number;
  nations: number;
}

/**
 * One foreign holder of the caller's data copies.
 * Alpha: only `person` (other players). Companies / nations reserved for beta.
 */
export type BitchHolderKind = "person" | "company" | "nation";

export interface BitchHolderEntry {
  kind: BitchHolderKind;
  /** Account / company / nation id of the holder */
  id: string;
  /** Visible name (UserFaces nick, company name, or nation name) */
  name: string;
  /** Units of your data this holder still has on Disk (includes listed) */
  qty: number;
  /**
   * Units currently listed on BigBlackMarket. Soft escrow: still held by the
   * seller until sold; counted inside `qty`.
   */
  listedQty: number;
}

/** Authenticated list of who holds the caller's data, ordered by qty desc. */
export interface BitchHoldersResponse {
  holders: BitchHolderEntry[];
  /** Sum of `qty` across all holders */
  totalQty: number;
}

export interface BitchStatusResponse {
  installed: boolean;
  money: number;
  scanEnabled: boolean;
  continuousDeleteEnabled: boolean;
  /** ISO when continuous delete was last turned ON (billing anchor) */
  continuousDeleteOnAt: string | null;
  /** ISO of last continuous-delete fee charge */
  lastBilledAt: string | null;
  holders: BitchHolderCounts;
  /** Named holders of your data (same payload as GET /api/bitch/holders) */
  holderList: BitchHolderEntry[];
  /** Sum of quantities across holderList */
  holderTotalQty: number;
  history: BitchHolderSnapshot[];
  constants: {
    unlockPrice: number;
    continuousDeleteFee: number;
    changeAllCost: number;
    deletePerHourMin: number;
    deletePerHourMax: number;
  };
  gameDayUtc: string;
  policeLocked: boolean;
}
