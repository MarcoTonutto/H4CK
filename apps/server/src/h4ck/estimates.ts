/** Duration, success chance, and target estimate helpers for H4CK attacks. */
import {
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  NETWORK_TECH_SUCCESS_BONUS,
  SOFTWARE_ENGINEER_TIME_FACTOR,
  computeScamTake,
  scamPctFromPackets,
  disinfoStrengthMult,
  hackDurationMinutes,
  hackSuccessChance,
  nationIdFromStateTargetId,
  spySuccessChanceFromSteal,
  statePowerFromSeed,
  worldNpcStealDurationMsOverride,
  nationPowerBounds,
  type HackTarget,
  type HackType,
  type TargetKind,
  type TemporaryEffectView,
  type WorldNationId,
  WORLD_NATION_LIST,
  applyVirusHackMods,
} from "@h4ck/shared";
import { applyLoadedTemporaryEffects } from "./temporaryEffects.js";
import type { AttackerPreview } from "./types.js";

function nationPowerBoundsFromSeed(): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const n of WORLD_NATION_LIST) {
    const p = statePowerFromSeed(n.id);
    if (p < min) min = p;
    if (p > max) max = p;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 1, max: 1 };
  }
  return { min, max };
}

/** Effective Sec for disinfo success: base Sec × soft strength mult (≤1.5). */
export function disinfoEffectiveSec(
  targetId: string,
  baseSec: number,
  livePowers?: ReadonlyMap<WorldNationId, number>,
): number {
  const nationId = nationIdFromStateTargetId(targetId);
  if (!nationId) return baseSec;
  if (livePowers && livePowers.size > 0) {
    const { min, max } = nationPowerBounds(livePowers);
    const power = livePowers.get(nationId) ?? statePowerFromSeed(nationId);
    return baseSec * disinfoStrengthMult(power, min, max);
  }
  const { min, max } = nationPowerBoundsFromSeed();
  const mult = disinfoStrengthMult(statePowerFromSeed(nationId), min, max);
  return baseSec * mult;
}
export function hackDurationMs(opts: {
  hackType: HackType;
  secTarget: number;
  speed: number;
  targetKind: TargetKind;
  activeJobId: string | null;
  /** When set, Steal may use a tutorial-only fixed duration (e.g. DunaTheDog). */
  targetId?: string | null;
  /**
   * True while the attacker's Gambero tutorial is unfinished.
   * Required for DunaTheDog's short Steal; false/omitted → normal person floor.
   */
  tutorialInProgress?: boolean;
  /** Combined Bandwidth keep-factor (1 = no change). */
  syndicateDurationMult?: number;
}): number {
  if (
    opts.hackType === "steal_data" ||
    opts.hackType === "spy" ||
    opts.hackType === "hidden_port" ||
    opts.hackType === "sabotage" ||
    opts.hackType === "block_services"
  ) {
    const fixed = worldNpcStealDurationMsOverride(opts.targetId, {
      tutorialInProgress: opts.tutorialInProgress === true,
    });
    if (fixed != null) return fixed;
  }
  let minutes = hackDurationMinutes({
    hackType: opts.hackType,
    secTarget: opts.secTarget,
    speed: opts.speed,
    targetKind: opts.targetKind,
  });
  if (opts.activeJobId === "software_engineer") {
    minutes *= SOFTWARE_ENGINEER_TIME_FACTOR;
  }
  if (
    opts.syndicateDurationMult != null &&
    Number.isFinite(opts.syndicateDurationMult)
  ) {
    minutes *= opts.syndicateDurationMult;
  }
  return Math.max(1_000, Math.round(minutes * 60_000));
}

export function successChance(
  power: number,
  secTarget: number,
  activeJobId: string | null,
  hackType?: HackType,
  syndicateSuccessBonus = 0,
): number {
  let chance = hackSuccessChance(power, secTarget);
  if (activeJobId === "network_technician") {
    chance = Math.min(1, chance + NETWORK_TECH_SUCCESS_BONUS);
  }
  if (syndicateSuccessBonus > 0) {
    chance = Math.min(1, chance + syndicateSuccessBonus);
  }
  if (hackType === "spy") {
    chance = spySuccessChanceFromSteal(chance);
  }
  return Math.round(chance * 1000) / 1000;
}

function withTemporaryEffects(
  base: { successChance: number; durationMs: number },
  attacker: AttackerPreview,
  effects: TemporaryEffectView[] | undefined,
): { successChance: number; durationMs: number } {
  if (!effects || effects.length === 0) return base;
  return applyLoadedTemporaryEffects({
    successChance: base.successChance,
    durationMs: base.durationMs,
    effects,
    attackerAccountId: attacker.accountId,
  });
}

export function estimateForTarget(
  attacker: AttackerPreview,
  targetKind: TargetKind,
  secTarget: number,
  opts?: {
    targetId?: string;
    packetsHeld?: number;
    victimBalance?: number;
    /** Active temporary effects on this subject (already loaded). */
    effects?: TemporaryEffectView[];
    /** Live nation powers for Disinformation strength. */
    nationPowers?: ReadonlyMap<WorldNationId, number>;
  },
): HackTarget["estimates"] {
  const effects = opts?.effects;
  const stealBase = withTemporaryEffects(
    {
      successChance: successChance(
        attacker.power,
        secTarget,
        attacker.activeJobId,
        "steal_data",
      ),
      durationMs: hackDurationMs({
        hackType: "steal_data",
        secTarget,
        speed: attacker.speed,
        targetKind,
        activeJobId: attacker.activeJobId,
        targetId: opts?.targetId,
        tutorialInProgress: attacker.tutorialInProgress,
      }),
    },
    attacker,
    effects,
  );
  const scamBase = withTemporaryEffects(
    {
      successChance: successChance(
        attacker.power,
        secTarget,
        attacker.activeJobId,
        "scam",
      ),
      durationMs: hackDurationMs({
        hackType: "scam",
        secTarget,
        speed: attacker.speed,
        targetKind,
        activeJobId: attacker.activeJobId,
        targetId: opts?.targetId,
        tutorialInProgress: attacker.tutorialInProgress,
      }),
    },
    attacker,
    effects,
  );
  const packetsHeld = Math.max(0, Math.floor(opts?.packetsHeld ?? 0));
  const victimBalance = Math.max(0, Number(opts?.victimBalance ?? 0));
  const isState = targetKind === "state";
  const scamPct = scamPctFromPackets(packetsHeld);
  const estimatedPayout = computeScamTake(victimBalance, packetsHeld);
  const spyBase = withTemporaryEffects(
    {
      successChance: successChance(
        attacker.power,
        secTarget,
        attacker.activeJobId,
        "spy",
      ),
      durationMs: hackDurationMs({
        hackType: "spy",
        secTarget,
        speed: attacker.speed,
        targetKind,
        activeJobId: attacker.activeJobId,
        targetId: opts?.targetId,
        tutorialInProgress: attacker.tutorialInProgress,
      }),
    },
    attacker,
    effects,
  );
  const hiddenPortBase = withTemporaryEffects(
    {
      successChance: successChance(
        attacker.power,
        secTarget,
        attacker.activeJobId,
        "hidden_port",
      ),
      durationMs: hackDurationMs({
        hackType: "hidden_port",
        secTarget,
        speed: attacker.speed,
        targetKind,
        activeJobId: attacker.activeJobId,
        targetId: opts?.targetId,
        tutorialInProgress: attacker.tutorialInProgress,
      }),
    },
    attacker,
    effects,
  );
  const estimates: NonNullable<HackTarget["estimates"]> = {
    steal_data: {
      successChance: stealBase.successChance,
      durationMs: stealBase.durationMs,
    },
    scam: {
      successChance: scamBase.successChance,
      durationMs: scamBase.durationMs,
      packetsHeld,
      scamPct,
      estimatedPayout,
    },
    spy: {
      successChance: spyBase.successChance,
      durationMs: spyBase.durationMs,
    },
    hidden_port: {
      successChance: hiddenPortBase.successChance,
      durationMs: hiddenPortBase.durationMs,
    },
  };
  if (targetKind === "company") {
    const sabotageBase = withTemporaryEffects(
      {
        successChance: successChance(
          attacker.power,
          secTarget,
          attacker.activeJobId,
          "sabotage",
        ),
        durationMs: hackDurationMs({
          hackType: "sabotage",
          secTarget,
          speed: attacker.speed,
          targetKind,
          activeJobId: attacker.activeJobId,
          targetId: opts?.targetId,
          tutorialInProgress: attacker.tutorialInProgress,
        }),
      },
      attacker,
      effects,
    );
    estimates.sabotage = {
      successChance: sabotageBase.successChance,
      durationMs: sabotageBase.durationMs,
    };
  }
  if (isState && opts?.targetId) {
    const blockBase = withTemporaryEffects(
      {
        successChance: successChance(
          attacker.power,
          secTarget,
          attacker.activeJobId,
          "block_services",
        ),
        durationMs: hackDurationMs({
          hackType: "block_services",
          secTarget,
          speed: attacker.speed,
          targetKind,
          activeJobId: attacker.activeJobId,
          targetId: opts.targetId,
          tutorialInProgress: attacker.tutorialInProgress,
        }),
      },
      attacker,
      effects,
    );
    estimates.block_services = {
      successChance: blockBase.successChance,
      durationMs: blockBase.durationMs,
    };
    const disinfoSec = disinfoEffectiveSec(
      opts.targetId,
      secTarget,
      opts.nationPowers,
    );
    const disinfoBase = withTemporaryEffects(
      {
        successChance: successChance(
          attacker.power,
          disinfoSec,
          attacker.activeJobId,
          "disinfo",
        ),
        durationMs: hackDurationMs({
          hackType: "disinfo",
          secTarget,
          speed: attacker.speed,
          targetKind,
          activeJobId: attacker.activeJobId,
          targetId: opts.targetId,
        }),
      },
      attacker,
      effects,
    );
    estimates.disinfo = {
      successChance: disinfoBase.successChance,
      durationMs: disinfoBase.durationMs,
    };
    const electoralBase = withTemporaryEffects(
      {
        successChance: successChance(
          attacker.power,
          disinfoSec,
          attacker.activeJobId,
          "electoral_interference",
        ),
        durationMs: hackDurationMs({
          hackType: "electoral_interference",
          secTarget,
          speed: attacker.speed,
          targetKind,
          activeJobId: attacker.activeJobId,
          targetId: opts.targetId,
        }),
      },
      attacker,
      effects,
    );
    estimates.electoral_interference = {
      successChance: electoralBase.successChance,
      durationMs: electoralBase.durationMs,
    };
  }
  if (targetKind === "player" || targetKind === "company") {
    // Fixed service job; shields do not alter planting odds.
    estimates.counter_hack = {
      successChance: COUNTER_HACK_SUCCESS_CHANCE,
      durationMs: COUNTER_HACK_JOB_MS,
    };
  }
  const virusMods = attacker.virusMods;
  if (virusMods) {
    const apply = (row: { successChance: number; durationMs: number }) =>
      applyVirusHackMods(row, virusMods);
    if (estimates.steal_data) {
      estimates.steal_data = apply(estimates.steal_data);
    }
    if (estimates.scam) {
      estimates.scam = { ...estimates.scam, ...apply(estimates.scam) };
    }
    if (estimates.spy) {
      estimates.spy = apply(estimates.spy);
    }
    if (estimates.hidden_port) {
      estimates.hidden_port = apply(estimates.hidden_port);
    }
    if (estimates.sabotage) {
      estimates.sabotage = apply(estimates.sabotage);
    }
    if (estimates.block_services) {
      estimates.block_services = apply(estimates.block_services);
    }
    if (estimates.disinfo) {
      estimates.disinfo = apply(estimates.disinfo);
    }
    if (estimates.electoral_interference) {
      estimates.electoral_interference = apply(
        estimates.electoral_interference,
      );
    }
    if (estimates.counter_hack) {
      estimates.counter_hack = apply(estimates.counter_hack);
    }
  }
  return estimates;
}
