import { Match, LaneColor, LANE_LABELS } from '../../types/match';
import { HEROES, getHeroById, Hero } from '../../data/heroes';
import { DraftAction, LaneDifficulty, BestActionsAdvisorResult } from './types';
import { getSampleThreshold, getLaneSampleThreshold } from './global';
import { calculateLaneDominance } from './lanes';
import { DRAFT_ADVISOR_CONFIG } from '../../config';

type LaneSlotsMap = Record<LaneColor, { allies: number[]; enemies: number[] }>;

interface WinRateStats {
  /** Total appearances (including cancelled matches), matching Analytics threshold counters */
  appearances: number;
  wins: number;
  losses: number;
  /** Decided matches (wins + losses), denominator for winRate */
  decided: number;
  winRate: number | null;
}

interface PlacementEvaluation {
  projectedWinRate: number;
  isRepresentative: boolean;
  threshold: number;
  laneDifficulty: LaneDifficulty;
  laneMatchupShift: number;
  laneColorShift: number;
}

const LANE_DIFFICULTY_RANK: Record<LaneDifficulty, number> = {
  favorable: 3,
  neutral: 2,
  unknown: 1,
  hard: 0,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeMatchWinStats(matchList: Match[]): WinRateStats {
  let wins = 0;
  let losses = 0;
  for (const m of matchList) {
    if (m.result === 'win') wins += 1;
    else if (m.result === 'loss') losses += 1;
  }
  const decided = wins + losses;
  return {
    appearances: matchList.length,
    wins,
    losses,
    decided,
    winRate: decided > 0 ? (wins / decided) * 100 : null,
  };
}

/**
 * Computes account-wide lane color winrate deltas relative to overall laned account WR,
 * using the exact global representativeness threshold (getSampleThreshold: 5/10).
 * Returns null if below threshold so sub-threshold lane noise is completely ignored.
 */
function computeAccountLaneColorDeltas(
  matches: Match[]
): Record<LaneColor, number | null> {
  const accountThreshold = getSampleThreshold(matches.length);
  const lanedMatches = matches.filter((m) => m.lane !== undefined);
  const accountBase = computeMatchWinStats(lanedMatches);

  const result: Record<LaneColor, number | null> = {
    yellow: null,
    blue: null,
    green: null,
  };

  if (accountBase.winRate === null) return result;

  for (const color of ['yellow', 'blue', 'green'] as const) {
    const stats = computeMatchWinStats(lanedMatches.filter((m) => m.lane === color));
    if (stats.appearances >= accountThreshold && stats.winRate !== null) {
      result[color] = stats.winRate - accountBase.winRate;
    }
  }

  return result;
}

/**
 * Evaluates a candidate hero + lane placement using strict Analytics thresholds
 * and fixed weights (0% below threshold, 100% of raw win rate at/above threshold):
 *
 * 1. Hero mastery (exact WR on H) — primary anchor weight (10.0)
 * 2. Direct lane opponents & partner (gameWinRate when laning, >= getLaneSampleThreshold;
 *    falls back to global matchup/synergy >= getSampleThreshold at 0.5x weight if no direct lane data)
 * 3. Out-of-lane 6v6 enemies & allies (>= getSampleThreshold)
 * 4. Lane color affinity (exact hero WR on lane L >= getLaneSampleThreshold, or account delta fallback >= getSampleThreshold)
 */
function evaluateDraftPlacement(
  matches: Match[],
  heroId: number,
  targetLane: LaneColor,
  partnerId: number | null,
  opponents: number[],
  otherAllies: number[],
  otherEnemies: number[],
  accountColorDeltas: Record<LaneColor, number | null>
): PlacementEvaluation {
  const globalThreshold = getSampleThreshold(matches.length);
  const laneThreshold = getLaneSampleThreshold(matches.length);
  const heroMatches = matches.filter((m) => m.myHeroId === heroId);
  const heroStats = computeMatchWinStats(heroMatches);
  const isRepresentative = heroMatches.length >= globalThreshold;

  if (heroStats.decided === 0 || heroStats.winRate === null) {
    return {
      projectedWinRate: 50,
      isRepresentative: false,
      threshold: globalThreshold,
      laneDifficulty: 'unknown',
      laneMatchupShift: 0,
      laneColorShift: 0,
    };
  }

  const masteryWr = heroStats.winRate;

  let weightedSum = masteryWr * DRAFT_ADVISOR_CONFIG.HERO_MASTERY_WEIGHT;
  let totalWeight = DRAFT_ADVISOR_CONFIG.HERO_MASTERY_WEIGHT;

  // Track individual shifts relative to masteryWr so swapReason reflects actual drivers
  let laneWeightedSum = 0;
  let laneTotalWeight = 0;

  // 1. Direct lane opponents [E1, E2] (using actual match winrate, never laneOutcome)
  for (const oppId of opponents) {
    const directStats = computeMatchWinStats(
      heroMatches.filter((m) => m.laneOpponents?.includes(oppId))
    );
    if (directStats.appearances >= laneThreshold && directStats.winRate !== null) {
      const w = DRAFT_ADVISOR_CONFIG.LANE_OPPONENT_DIRECT_WEIGHT;
      weightedSum += directStats.winRate * w;
      totalWeight += w;
      laneWeightedSum += (directStats.winRate - masteryWr) * w;
      laneTotalWeight += w;
    } else {
      const globalEnemy = computeMatchWinStats(
        heroMatches.filter((m) => m.enemies.includes(oppId))
      );
      if (globalEnemy.appearances >= globalThreshold && globalEnemy.winRate !== null) {
        const w =
          DRAFT_ADVISOR_CONFIG.LANE_OPPONENT_DIRECT_WEIGHT *
          DRAFT_ADVISOR_CONFIG.GLOBAL_FALLBACK_MULTIPLIER;
        weightedSum += globalEnemy.winRate * w;
        totalWeight += w;
        laneWeightedSum += (globalEnemy.winRate - masteryWr) * w;
        laneTotalWeight += w;
      }
    }
  }

  // 2. Direct lane partner P
  if (partnerId !== null) {
    const directPartner = computeMatchWinStats(
      heroMatches.filter((m) => m.laneAllyId === partnerId)
    );
    if (directPartner.appearances >= laneThreshold && directPartner.winRate !== null) {
      const w = DRAFT_ADVISOR_CONFIG.LANE_PARTNER_DIRECT_WEIGHT;
      weightedSum += directPartner.winRate * w;
      totalWeight += w;
      laneWeightedSum += (directPartner.winRate - masteryWr) * w;
      laneTotalWeight += w;
    } else {
      const globalPartner = computeMatchWinStats(
        heroMatches.filter((m) => m.allies.includes(partnerId))
      );
      if (globalPartner.appearances >= globalThreshold && globalPartner.winRate !== null) {
        const w =
          DRAFT_ADVISOR_CONFIG.LANE_PARTNER_DIRECT_WEIGHT *
          DRAFT_ADVISOR_CONFIG.GLOBAL_FALLBACK_MULTIPLIER;
        weightedSum += globalPartner.winRate * w;
        totalWeight += w;
        laneWeightedSum += (globalPartner.winRate - masteryWr) * w;
        laneTotalWeight += w;
      }
    }
  }

  // 3. Out-of-lane 6v6 enemies (4) & allies (4)
  for (const enemyId of otherEnemies) {
    const stats = computeMatchWinStats(
      heroMatches.filter((m) => m.enemies.includes(enemyId))
    );
    if (stats.appearances >= globalThreshold && stats.winRate !== null) {
      const w = DRAFT_ADVISOR_CONFIG.TEAM_6V6_ENEMY_WEIGHT;
      weightedSum += stats.winRate * w;
      totalWeight += w;
    }
  }

  for (const allyId of otherAllies) {
    const stats = computeMatchWinStats(
      heroMatches.filter((m) => m.allies.includes(allyId))
    );
    if (stats.appearances >= globalThreshold && stats.winRate !== null) {
      const w = DRAFT_ADVISOR_CONFIG.TEAM_6V6_ALLY_WEIGHT;
      weightedSum += stats.winRate * w;
      totalWeight += w;
    }
  }

  // 4. Lane color affinity (hero on target lane >= laneThreshold, else account delta >= globalThreshold)
  let laneColorShift = 0;
  const heroOnLaneStats = computeMatchWinStats(
    heroMatches.filter((m) => m.lane === targetLane)
  );
  if (heroOnLaneStats.appearances >= laneThreshold && heroOnLaneStats.winRate !== null) {
    const w = DRAFT_ADVISOR_CONFIG.LANE_COLOR_HERO_WEIGHT;
    weightedSum += heroOnLaneStats.winRate * w;
    totalWeight += w;
    laneColorShift = heroOnLaneStats.winRate - masteryWr;
  } else {
    const accountDelta = accountColorDeltas[targetLane];
    if (accountDelta !== null) {
      const w = DRAFT_ADVISOR_CONFIG.LANE_COLOR_ACCOUNT_FALLBACK_WEIGHT;
      const estimatedColorWr = clamp(masteryWr + accountDelta, 0, 100);
      weightedSum += estimatedColorWr * w;
      totalWeight += w;
      laneColorShift = estimatedColorWr - masteryWr;
    }
  }

  const projectedWinRate = Math.round(clamp(weightedSum / totalWeight, 0, 100));
  const laneDifficulty = computeLaneDifficulty(
    heroMatches,
    opponents,
    partnerId,
    laneThreshold
  );
  const laneMatchupShift = laneTotalWeight > 0 ? laneWeightedSum / laneTotalWeight : 0;

  return {
    projectedWinRate,
    isRepresentative,
    threshold: globalThreshold,
    laneDifficulty,
    laneMatchupShift,
    laneColorShift,
  };
}

/**
 * Computes a separate early-game lane difficulty badge from m.laneOutcome (won/even/lost),
 * completely decoupled from projectedWinRate.
 */
function computeLaneDifficulty(
  heroMatches: Match[],
  opponents: number[],
  partnerId: number | null,
  laneThreshold: number
): LaneDifficulty {
  const relevant = heroMatches.filter((m) => {
    if (!m.laneOutcome) return false;
    const sharesOpp = opponents.some((oppId) => m.laneOpponents?.includes(oppId));
    const sharesPartner = partnerId !== null && m.laneAllyId === partnerId;
    return sharesOpp || sharesPartner;
  });

  if (relevant.length < laneThreshold) return 'unknown';

  let laneWins = 0;
  let laneEvens = 0;
  let laneLosses = 0;
  for (const m of relevant) {
    if (m.laneOutcome === 'won') laneWins += 1;
    else if (m.laneOutcome === 'even') laneEvens += 1;
    else if (m.laneOutcome === 'lost') laneLosses += 1;
  }

  const dominance = calculateLaneDominance(laneWins, laneEvens, laneLosses);
  if (
    dominance >= DRAFT_ADVISOR_CONFIG.LANE_DIFFICULTY_FAVORABLE_MIN_DOMINANCE &&
    laneWins > laneLosses
  ) {
    return 'favorable';
  }
  if (dominance < DRAFT_ADVISOR_CONFIG.LANE_DIFFICULTY_HARD_MAX_DOMINANCE) {
    return 'hard';
  }
  return 'neutral';
}

function buildSwapReason(
  swapEval: PlacementEvaluation,
  baseLaneEval: PlacementEvaluation | undefined,
  targetLane: LaneColor,
  oppNames: string
): string {
  if (!baseLaneEval) {
    return `Better matchup & lane conditions on ${LANE_LABELS[targetLane]}`;
  }

  const matchupGain = swapEval.laneMatchupShift - baseLaneEval.laneMatchupShift;
  const colorGain = swapEval.laneColorShift - baseLaneEval.laneColorShift;

  if (matchupGain >= 1 && colorGain >= 1) {
    return `Better matchup (${oppNames || LANE_LABELS[targetLane]}) & favorable lane conditions`;
  }
  if (colorGain >= 1 && colorGain > matchupGain) {
    return `Better winrate conditions on ${LANE_LABELS[targetLane]}`;
  }
  return `Better lane matchup vs ${oppNames || 'opponents'}`;
}

/**
 * Global optimization engine:
 * Evaluates all combinations of:
 * - (Current Hero OR any available non-picked non-banned Hero)
 * x
 * - (Current Lane OR any lane swap with an ally)
 *
 * Uses exact Analytics representativeness thresholds (no Bayesian smoothing) and
 * fixed weights prioritizing hero mastery while factoring all 12 heroes and lane color.
 */
export function calculateBestDraftActions(
  matches: Match[],
  currentMyHeroId: number,
  assignedLane: LaneColor,
  lanes: LaneSlotsMap,
  allUnavailableHeroIds: number[]
): BestActionsAdvisorResult {
  const accountColorDeltas = computeAccountLaneColorDeltas(matches);
  const currentLaneData = lanes[assignedLane];
  const currentPartnerId = currentLaneData.allies.find((id) => id !== currentMyHeroId) || null;
  const currentOpponentIds = currentLaneData.enemies;

  const getOutOfLaneHeroes = (
    targetLane: LaneColor,
    swapWithAllyId: number | null,
    candidateHeroId: number
  ): { otherAllies: number[]; otherEnemies: number[] } => {
    const otherAllies: number[] = [];
    const otherEnemies: number[] = [];

    for (const laneKey of ['yellow', 'blue', 'green'] as const) {
      if (laneKey === targetLane) continue;
      for (const allyId of lanes[laneKey].allies) {
        if (allyId !== currentMyHeroId && allyId !== candidateHeroId) {
          otherAllies.push(allyId);
        }
      }
      if (
        swapWithAllyId !== null &&
        laneKey === assignedLane &&
        !otherAllies.includes(swapWithAllyId)
      ) {
        otherAllies.push(swapWithAllyId);
      }
      for (const enemyId of lanes[laneKey].enemies) {
        otherEnemies.push(enemyId);
      }
    }

    return { otherAllies, otherEnemies };
  };

  const baselineOutOfLane = getOutOfLaneHeroes(assignedLane, null, currentMyHeroId);
  const baselineEval = evaluateDraftPlacement(
    matches,
    currentMyHeroId,
    assignedLane,
    currentPartnerId,
    currentOpponentIds,
    baselineOutOfLane.otherAllies,
    baselineOutOfLane.otherEnemies,
    accountColorDeltas
  );
  const currentWr = baselineEval.projectedWinRate;
  const threshold = getSampleThreshold(matches.length);

  // Count matches played per hero
  const heroMatchCounts = new Map<number, number>();
  for (const m of matches) {
    heroMatchCounts.set(m.myHeroId, (heroMatchCounts.get(m.myHeroId) || 0) + 1);
  }

  // Candidate heroes to switch to:
  // Must be representative (>= threshold games) to be proposed as an option,
  // not already picked in the match or banned.
  const representativeSwitchHeroes = HEROES.filter(
    (h) =>
      h.id !== currentMyHeroId &&
      !allUnavailableHeroIds.includes(h.id) &&
      (heroMatchCounts.get(h.id) || 0) >= threshold
  ).map((h) => h.id);

  // Graceful fallback only if user has zero representative heroes in history
  const switchCandidates = representativeSwitchHeroes.length > 0
    ? representativeSwitchHeroes
    : HEROES.filter(
        (h) =>
          h.id !== currentMyHeroId &&
          !allUnavailableHeroIds.includes(h.id) &&
          (heroMatchCounts.get(h.id) || 0) > 0
      ).map((h) => h.id);

  const availableHeroIds = [currentMyHeroId, ...switchCandidates];

  interface LaneOption {
    lane: LaneColor;
    swapWithAllyId: number | null;
    partnerId: number | null;
    opponents: number[];
  }

  const laneOptions: LaneOption[] = [
    {
      lane: assignedLane,
      swapWithAllyId: null,
      partnerId: currentPartnerId,
      opponents: currentOpponentIds,
    },
  ];

  const otherLanes = (['yellow', 'blue', 'green'] as const).filter((l) => l !== assignedLane);
  for (const otherLane of otherLanes) {
    const alliesOnOtherLane = lanes[otherLane].allies;
    const oppsOnOtherLane = lanes[otherLane].enemies;

    for (const targetAllyId of alliesOnOtherLane) {
      const remainingPartnerId = alliesOnOtherLane.find((id) => id !== targetAllyId) || null;
      laneOptions.push({
        lane: otherLane,
        swapWithAllyId: targetAllyId,
        partnerId: remainingPartnerId,
        opponents: oppsOnOtherLane,
      });
    }
  }

  const candidateActions: DraftAction[] = [];

  for (const heroId of availableHeroIds) {
    const isSameHero = heroId === currentMyHeroId;
    const heroObj = getHeroById(heroId);

    const assignedOutOfLane = getOutOfLaneHeroes(assignedLane, null, heroId);
    const assignedLaneEval = evaluateDraftPlacement(
      matches,
      heroId,
      assignedLane,
      currentPartnerId,
      currentOpponentIds,
      assignedOutOfLane.otherAllies,
      assignedOutOfLane.otherEnemies,
      accountColorDeltas
    );

    for (const laneOpt of laneOptions) {
      const isSameLane = laneOpt.lane === assignedLane && laneOpt.swapWithAllyId === null;
      const evaluation = isSameLane
        ? assignedLaneEval
        : (() => {
            const outOfLane = getOutOfLaneHeroes(laneOpt.lane, laneOpt.swapWithAllyId, heroId);
            return evaluateDraftPlacement(
              matches,
              heroId,
              laneOpt.lane,
              laneOpt.partnerId,
              laneOpt.opponents,
              outOfLane.otherAllies,
              outOfLane.otherEnemies,
              accountColorDeltas
            );
          })();

      const delta = evaluation.projectedWinRate - currentWr;

      let type: DraftAction['type'] = 'stay_current';
      let title = '';
      let description = '';
      let swapReason: string | undefined;

      const targetAllyObj = laneOpt.swapWithAllyId ? getHeroById(laneOpt.swapWithAllyId) : null;
      const partnerObj = laneOpt.partnerId ? getHeroById(laneOpt.partnerId) : null;
      const oppNames = laneOpt.opponents
        .map((id) => getHeroById(id)?.name || `#${id}`)
        .join(' & ');

      if (isSameHero && isSameLane) {
        type = 'stay_current';
        title = `Keep ${heroObj?.name} on ${LANE_LABELS[assignedLane]}`;
        description = `Maintain your current setup facing ${oppNames}.`;
      } else if (!isSameHero && isSameLane) {
        type = 'switch_hero_only';
        title = `Switch Hero to ${heroObj?.name} (Stay on ${LANE_LABELS[assignedLane]})`;
        description = `Switch to ${heroObj?.name} without changing lane to face ${oppNames}.`;
      } else if (isSameHero && !isSameLane) {
        type = 'swap_lane_only';
        swapReason = buildSwapReason(evaluation, assignedLaneEval, laneOpt.lane, oppNames);
        title = `Swap Lane to ${LANE_LABELS[laneOpt.lane]} (with ${targetAllyObj?.name})`;
        description = `Keep ${heroObj?.name} and ask ${targetAllyObj?.name} to swap (${swapReason.toLowerCase()}) alongside ${partnerObj?.name || 'partner'}.`;
      } else {
        type = 'swap_lane_and_switch_hero';
        swapReason = buildSwapReason(evaluation, assignedLaneEval, laneOpt.lane, oppNames);
        title = `Swap to ${LANE_LABELS[laneOpt.lane]} (with ${targetAllyObj?.name}) AND Switch to ${heroObj?.name}`;
        description = `Ask ${targetAllyObj?.name} to swap lane AND switch hero to ${heroObj?.name} (${swapReason.toLowerCase()}).`;
      }

      candidateActions.push({
        id: `${heroId}-${laneOpt.lane}-${laneOpt.swapWithAllyId || 'none'}`,
        type,
        heroId,
        hero: heroObj,
        lane: laneOpt.lane,
        laneSwapWithAllyId: laneOpt.swapWithAllyId,
        duoPartnerId: laneOpt.partnerId,
        opponents: laneOpt.opponents,
        projectedWinRate: evaluation.projectedWinRate,
        deltaVsCurrent: delta,
        isSwapRequested: laneOpt.swapWithAllyId !== null,
        isRepresentative: evaluation.isRepresentative,
        threshold: evaluation.threshold,
        laneDifficulty: evaluation.laneDifficulty,
        swapReason,
        title,
        description,
      });
    }
  }

  candidateActions.sort((a, b) => {
    if (a.isRepresentative !== b.isRepresentative) {
      return a.isRepresentative ? -1 : 1;
    }
    if (b.projectedWinRate !== a.projectedWinRate) {
      return b.projectedWinRate - a.projectedWinRate;
    }
    const diffA = LANE_DIFFICULTY_RANK[a.laneDifficulty ?? 'unknown'];
    const diffB = LANE_DIFFICULTY_RANK[b.laneDifficulty ?? 'unknown'];
    if (diffB !== diffA) {
      return diffB - diffA;
    }
    if (!a.isSwapRequested && b.isSwapRequested) return -1;
    if (a.isSwapRequested && !b.isSwapRequested) return 1;
    return 0;
  });

  const representativeActions = candidateActions.filter((a) => a.isRepresentative);
  const eligibleActions =
    representativeActions.length > 0 ? representativeActions : candidateActions;

  const bestSafeActionWithoutSwap =
    eligibleActions.find((a) => !a.isSwapRequested) || eligibleActions[0] || candidateActions[0];

  const topSwapCandidate = eligibleActions.find((a) => a.isSwapRequested);
  const swapMeetsMinGain =
    topSwapCandidate !== undefined &&
    bestSafeActionWithoutSwap !== undefined &&
    topSwapCandidate.projectedWinRate - bestSafeActionWithoutSwap.projectedWinRate >=
      DRAFT_ADVISOR_CONFIG.MIN_SWAP_GAIN_POINTS;

  const bestOverallAction = swapMeetsMinGain
    ? topSwapCandidate
    : bestSafeActionWithoutSwap;

  const allRankedActions = swapMeetsMinGain
    ? eligibleActions.slice(0, 10)
    : [
        bestSafeActionWithoutSwap,
        ...eligibleActions.filter((a) => a.id !== bestSafeActionWithoutSwap?.id),
      ].slice(0, 10);

  return {
    currentProjectedWinRate: currentWr,
    currentHero: getHeroById(currentMyHeroId),
    currentLane: assignedLane,
    currentPartner: currentPartnerId ? getHeroById(currentPartnerId) : undefined,
    currentOpponents: currentOpponentIds
      .map((id) => getHeroById(id))
      .filter((h): h is Hero => h !== undefined),
    bestOverallAction,
    bestSafeActionWithoutSwap,
    allRankedActions,
  };
}
