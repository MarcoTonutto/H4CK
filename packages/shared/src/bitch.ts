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
