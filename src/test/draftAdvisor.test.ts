import { describe, it, expect } from 'vitest';
import { calculateBestDraftActions } from '../services/analytics/draftAdvisor';
import { DRAFT_ADVISOR_CONFIG } from '../config';
import { Match, LaneColor } from '../types/match';

let matchCounter = 1;

function makeMatch(overrides: Partial<Match> = {}): Match {
  const idx = matchCounter++;
  return {
    id: `m_${idx}`,
    date: `2026-10-${String(((idx - 1) % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
    side: 'hidden_king',
    myHeroId: 1, // Infernus
    allies: [2, 3, 4, 5, 6],
    enemies: [10, 11, 12, 13, 14, 15],
    result: 'win',
    ...overrides,
  };
}

function buildStandardLanes(
  overrides: Partial<Record<LaneColor, { allies: number[]; enemies: number[] }>> = {}
): Record<LaneColor, { allies: number[]; enemies: number[] }> {
  return {
    yellow: { allies: [1, 2], enemies: [10, 11] },
    blue: { allies: [3, 4], enemies: [12, 13] },
    green: { allies: [5, 6], enemies: [14, 15] },
    ...overrides,
  };
}

describe('Draft Advisor v2 – Hero Mastery, 6v6 Team, Lane Difficulty & Lane Swap', () => {
  it('prioritizes hero mastery over a narrow lane matchup advantage (realistic X vs Z)', () => {
    const matches: Match[] = [];

    // Hero X (id 1): 25 games total, 15 wins / 10 losses (60% WR overall)
    // Includes 5 direct lane games against Enemy Y (id 10): 2 wins / 3 losses (40% match WR)
    for (let i = 0; i < 2; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'win', lane: 'yellow', laneOpponents: [10, 20], enemies: [10, 20, 21, 22, 23, 24] }));
    }
    for (let i = 0; i < 3; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'loss', lane: 'yellow', laneOpponents: [10, 20], enemies: [10, 20, 21, 22, 23, 24] }));
    }
    for (let i = 0; i < 13; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'win', lane: 'yellow', laneOpponents: [25, 26], enemies: [25, 26, 27, 28, 29, 30] }));
    }
    for (let i = 0; i < 7; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'loss', lane: 'yellow', laneOpponents: [25, 26], enemies: [25, 26, 27, 28, 29, 30] }));
    }

    // Hero Z (id 7): 10 games total, 5 wins / 5 losses (50% WR overall)
    // Includes 5 direct lane games against Enemy Y (id 10): 3 wins / 2 losses (60% match WR)
    for (let i = 0; i < 3; i++) {
      matches.push(makeMatch({ myHeroId: 7, result: 'win', lane: 'yellow', laneOpponents: [10, 20], enemies: [10, 20, 21, 22, 23, 24] }));
    }
    for (let i = 0; i < 2; i++) {
      matches.push(makeMatch({ myHeroId: 7, result: 'loss', lane: 'yellow', laneOpponents: [10, 20], enemies: [10, 20, 21, 22, 23, 24] }));
    }
    for (let i = 0; i < 2; i++) {
      matches.push(makeMatch({ myHeroId: 7, result: 'win', lane: 'yellow', laneOpponents: [25, 26], enemies: [25, 26, 27, 28, 29, 30] }));
    }
    for (let i = 0; i < 3; i++) {
      matches.push(makeMatch({ myHeroId: 7, result: 'loss', lane: 'yellow', laneOpponents: [25, 26], enemies: [25, 26, 27, 28, 29, 30] }));
    }

    const lanes = buildStandardLanes({
      yellow: { allies: [1, 2], enemies: [10, 11] },
    });

    const result = calculateBestDraftActions(matches, 1, 'yellow', lanes, [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]);
    const actionX = result.allRankedActions.find((a) => a.heroId === 1 && !a.isSwapRequested);
    const actionZ = result.allRankedActions.find((a) => a.heroId === 7 && !a.isSwapRequested);

    expect(actionX).toBeDefined();
    expect(actionZ).toBeDefined();
    expect(actionX!.projectedWinRate).toBeGreaterThan(actionZ!.projectedWinRate);
    expect(result.bestSafeActionWithoutSwap.heroId).toBe(1);
  });

  it('decouples laneOutcome from projectedWinRate and computes separate laneDifficulty badges', () => {
    const matches: Match[] = [];

    // Hero 1 wins 8 of 10 matches against [10, 11], despite losing EVERY early lane phase
    for (let i = 0; i < 8; i++) {
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'win',
          lane: 'yellow',
          laneOutcome: 'lost',
          laneOpponents: [10, 11],
          enemies: [10, 11, 20, 21, 22, 23],
        })
      );
    }
    for (let i = 0; i < 2; i++) {
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'loss',
          lane: 'yellow',
          laneOutcome: 'lost',
          laneOpponents: [10, 11],
          enemies: [10, 11, 20, 21, 22, 23],
        })
      );
    }

    // Hero 7 has favorable laneOutcome against [10, 11] (all won), yet loses 8 of 10 games
    for (let i = 0; i < 2; i++) {
      matches.push(
        makeMatch({
          myHeroId: 7,
          result: 'win',
          lane: 'yellow',
          laneOutcome: 'won',
          laneOpponents: [10, 11],
          enemies: [10, 11, 20, 21, 22, 23],
        })
      );
    }
    for (let i = 0; i < 8; i++) {
      matches.push(
        makeMatch({
          myHeroId: 7,
          result: 'loss',
          lane: 'yellow',
          laneOutcome: 'won',
          laneOpponents: [10, 11],
          enemies: [10, 11, 20, 21, 22, 23],
        })
      );
    }

    const lanes = buildStandardLanes();
    const res = calculateBestDraftActions(matches, 1, 'yellow', lanes, [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]);

    // Compare Hero 1 (h1) vs Hero 7 (h7) first (10 total actions -> both stay inside top-10 allRankedActions)
    const h1 = res.allRankedActions.find((a) => a.heroId === 1 && !a.isSwapRequested)!;
    const h7 = res.allRankedActions.find((a) => a.heroId === 7 && !a.isSwapRequested)!;

    // Projected WR strictly reflects match wins/losses, not laneOutcome
    expect(h1).toBeDefined();
    expect(h7).toBeDefined();
    expect(h1.projectedWinRate).toBeGreaterThan(60);
    expect(h7.projectedWinRate).toBeLessThan(40);

    // Separate laneDifficulty reflects laneOutcome accurately
    expect(h1.laneDifficulty).toBe('hard');
    expect(h7.laneDifficulty).toBe('favorable');

    // Hero 8 alone with all-even laneOutcomes should be 'neutral', never 'favorable'
    const evenMatches: Match[] = [];
    for (let i = 0; i < 5; i++) {
      evenMatches.push(
        makeMatch({
          myHeroId: 8,
          result: i < 3 ? 'win' : 'loss',
          lane: 'yellow',
          laneOutcome: 'even',
          laneOpponents: [10, 11],
          enemies: [10, 11, 20, 21, 22, 23],
        })
      );
    }
    const resEvenOnly = calculateBestDraftActions(
      evenMatches,
      8,
      'yellow',
      buildStandardLanes({ yellow: { allies: [8, 2], enemies: [10, 11] } }),
      [8, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resEvenOnly.bestSafeActionWithoutSwap.laneDifficulty).toBe('neutral');
  });

  it('incorporates the 4 out-of-lane enemies and 4 out-of-lane allies (full 6v6 view)', () => {
    const matches: Match[] = [];

    // Hero 1: 60% overall (12W 8L), wins strongly against out-of-lane enemies [12, 13, 14, 15]
    for (let i = 0; i < 12; i++) {
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'win',
          laneOpponents: [40, 41],
          allies: [3, 4, 5, 6, 30],
          enemies: [12, 13, 14, 15, 40, 41],
        })
      );
    }
    for (let i = 0; i < 8; i++) {
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'loss',
          laneOpponents: [40, 41],
          enemies: [40, 41, 42, 43, 44, 45],
        })
      );
    }

    // Hero 7: same 60% overall (12W 8L), but loses consistently when [12, 13, 14, 15] are on enemy team
    for (let i = 0; i < 12; i++) {
      matches.push(
        makeMatch({
          myHeroId: 7,
          result: 'win',
          laneOpponents: [40, 41],
          enemies: [40, 41, 42, 43, 44, 45],
        })
      );
    }
    for (let i = 0; i < 8; i++) {
      matches.push(
        makeMatch({
          myHeroId: 7,
          result: 'loss',
          laneOpponents: [40, 41],
          enemies: [12, 13, 14, 15, 40, 41],
        })
      );
    }

    const lanes = buildStandardLanes();
    const res = calculateBestDraftActions(matches, 1, 'yellow', lanes, [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]);
    const h1 = res.allRankedActions.find((a) => a.heroId === 1 && !a.isSwapRequested)!;
    const h7 = res.allRankedActions.find((a) => a.heroId === 7 && !a.isSwapRequested)!;

    expect(h1.projectedWinRate).toBeGreaterThan(h7.projectedWinRate);
  });

  it('recomputes matchup and suggests a lane swap when gain >= MIN_SWAP_GAIN_POINTS', () => {
    const matches: Match[] = [];

    // Hero 1: loses vs current yellow opponents [10, 11], dominates green opponents [14, 15]
    for (let i = 0; i < 10; i++) {
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'loss',
          lane: 'yellow',
          laneOutcome: 'lost',
          laneOpponents: [10, 11],
          enemies: [10, 11, 12, 13, 40, 41],
        })
      );
      matches.push(
        makeMatch({
          myHeroId: 1,
          result: 'win',
          lane: 'green',
          laneOutcome: 'won',
          laneOpponents: [14, 15],
          enemies: [42, 43, 12, 13, 14, 15],
        })
      );
    }

    const lanes = buildStandardLanes();
    const res = calculateBestDraftActions(matches, 1, 'yellow', lanes, [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]);

    expect(res.bestOverallAction.isSwapRequested).toBe(true);
    expect(res.bestOverallAction.lane).toBe('green');
    expect(res.bestOverallAction.projectedWinRate - res.bestSafeActionWithoutSwap.projectedWinRate).toBeGreaterThanOrEqual(
      DRAFT_ADVISOR_CONFIG.MIN_SWAP_GAIN_POINTS
    );
    expect(res.bestOverallAction.swapReason).toBeDefined();
    expect(res.bestSafeActionWithoutSwap.isSwapRequested).toBe(false);
    expect(res.bestSafeActionWithoutSwap.lane).toBe('yellow');
  });

  it('respects lane color representativeness threshold and falls back to account lane affinity', () => {
    // 1. Sub-threshold coincidence on Hero 1 (only 1 match on green with total < 50 -> threshold = 2):
    // Even if that 1 match on green is a win and yellow is 50%, delta color must NOT trigger a fake swap.
    const smallSampleMatches: Match[] = [
      makeMatch({ myHeroId: 1, result: 'win', lane: 'yellow' }),
      makeMatch({ myHeroId: 1, result: 'loss', lane: 'yellow' }),
      makeMatch({ myHeroId: 1, result: 'win', lane: 'yellow' }),
      makeMatch({ myHeroId: 1, result: 'loss', lane: 'yellow' }),
      makeMatch({ myHeroId: 1, result: 'win', lane: 'green' }), // 100% on green, only 1 game (< threshold 2)
    ];

    const lanes = buildStandardLanes();
    const resSmall = calculateBestDraftActions(
      smallSampleMatches,
      1,
      'yellow',
      lanes,
      [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resSmall.bestOverallAction.isSwapRequested).toBe(false);

    // 2. Representative Hero x Lane color affinity (12 games on yellow: 2W 10L; 12 games on blue: 11W 1L)
    const colorMatches: Match[] = [];
    for (let i = 0; i < 12; i++) {
      colorMatches.push(makeMatch({ myHeroId: 1, result: i < 2 ? 'win' : 'loss', lane: 'yellow' }));
      colorMatches.push(makeMatch({ myHeroId: 1, result: i < 11 ? 'win' : 'loss', lane: 'blue' }));
    }
    const resColor = calculateBestDraftActions(
      colorMatches,
      1,
      'yellow',
      lanes,
      [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resColor.bestOverallAction.isSwapRequested).toBe(true);
    expect(resColor.bestOverallAction.lane).toBe('blue');
    expect(resColor.bestOverallAction.swapReason).toContain('Blue Lane');

    // 3. Account-level fallback: Hero 7 has 0 games on blue, but account has strong representative WR on blue
    const accountColorMatches: Match[] = [...colorMatches];
    for (let i = 0; i < 6; i++) {
      accountColorMatches.push(makeMatch({ myHeroId: 7, result: i < 3 ? 'win' : 'loss' })); // no lane data on hero 7
    }
    const resAccountFallback = calculateBestDraftActions(
      accountColorMatches,
      7,
      'yellow',
      buildStandardLanes({ yellow: { allies: [7, 2], enemies: [10, 11] } }),
      [7, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resAccountFallback.bestOverallAction.lane).toBe('blue');
  });

  it('does not recommend a lane swap when improvement is below MIN_SWAP_GAIN_POINTS', () => {
    // Same hero across neutral lanes with negligible difference (< 3 pts)
    const matches: Match[] = [];
    for (let i = 0; i < 6; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'win', lane: 'yellow', enemies: [10, 11, 12, 13, 14, 15] }));
      matches.push(makeMatch({ myHeroId: 1, result: 'loss', lane: 'yellow', enemies: [10, 11, 12, 13, 14, 15] }));
    }
    // Just 1 extra win on blue -> very small color gain (< 3 pts)
    matches.push(makeMatch({ myHeroId: 1, result: 'win', lane: 'blue', enemies: [10, 11, 12, 13, 14, 15] }));
    matches.push(makeMatch({ myHeroId: 1, result: 'win', lane: 'blue', enemies: [10, 11, 12, 13, 14, 15] }));
    matches.push(makeMatch({ myHeroId: 1, result: 'loss', lane: 'blue', enemies: [10, 11, 12, 13, 14, 15] }));

    const res = calculateBestDraftActions(
      matches,
      1,
      'yellow',
      buildStandardLanes(),
      [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );

    expect(res.bestOverallAction.isSwapRequested).toBe(false);
    expect(res.bestOverallAction.type).toBe('stay_current');
  });

  it('computes exact Analytics win rates without Bayesian smoothing and strictly ignores sub-threshold factors', () => {
    // Hero 1: 6W 4L = exact 60% WR (no lane color, no allies/matchups overlapping the draft above threshold)
    // Even with 1 loss (0%) vs enemy 10 in lane (< laneThreshold 2), score MUST remain exact 60%
    const matches: Match[] = [];
    for (let i = 0; i < 6; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'win', allies: [40, 41, 42, 43, 44], enemies: [20, 21, 22, 23, 24, 25] }));
    }
    for (let i = 0; i < 3; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'loss', allies: [40, 41, 42, 43, 44], enemies: [20, 21, 22, 23, 24, 25] }));
    }
    matches.push(
      makeMatch({
        myHeroId: 1,
        result: 'loss',
        lane: 'yellow',
        laneOpponents: [10, 11],
        allies: [40, 41, 42, 43, 44],
        enemies: [10, 11, 22, 23, 24, 25],
      })
    );

    const resExact = calculateBestDraftActions(
      matches,
      1,
      'yellow',
      buildStandardLanes(),
      [1, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resExact.currentProjectedWinRate).toBe(60);

    // Hero 7: 15W 10L = 60% WR overall (25g, no lane colors, non-overlapping allies/other enemies).
    // Includes 5 direct lane games vs enemy 10 (2W 3L = 40% >= laneThreshold 2).
    // Hand calculation: (60 * 10 + 40 * 2) / (10 + 2) = 680 / 12 = 56.67 -> 57%
    const formulaMatches: Match[] = [];
    for (let i = 0; i < 2; i++) {
      formulaMatches.push(
        makeMatch({ myHeroId: 7, result: 'win', allies: [40, 41, 42, 43, 44], laneOpponents: [10], enemies: [10, 20, 21, 22, 23, 24] })
      );
    }
    for (let i = 0; i < 3; i++) {
      formulaMatches.push(
        makeMatch({ myHeroId: 7, result: 'loss', allies: [40, 41, 42, 43, 44], laneOpponents: [10], enemies: [10, 20, 21, 22, 23, 24] })
      );
    }
    for (let i = 0; i < 13; i++) {
      formulaMatches.push(
        makeMatch({ myHeroId: 7, result: 'win', allies: [40, 41, 42, 43, 44], enemies: [25, 26, 27, 28, 29, 30] })
      );
    }
    for (let i = 0; i < 7; i++) {
      formulaMatches.push(
        makeMatch({ myHeroId: 7, result: 'loss', allies: [40, 41, 42, 43, 44], enemies: [25, 26, 27, 28, 29, 30] })
      );
    }

    const resFormula = calculateBestDraftActions(
      formulaMatches,
      7,
      'yellow',
      buildStandardLanes({ yellow: { allies: [7, 2], enemies: [10, 11] } }),
      [7, 2, 3, 4, 5, 6, 10, 11, 12, 13, 14, 15]
    );
    expect(resFormula.currentProjectedWinRate).toBe(57);
  });

  it('excludes banned and already picked heroes from switch candidates', () => {
    const matches: Match[] = [];
    for (let i = 0; i < 8; i++) {
      matches.push(makeMatch({ myHeroId: 1, result: 'loss' }));
      matches.push(makeMatch({ myHeroId: 7, result: 'win' })); // Hero 7 is banned/unavailable
      matches.push(makeMatch({ myHeroId: 8, result: 'win' })); // Hero 8 is available
    }

    const res = calculateBestDraftActions(
      matches,
      1,
      'yellow',
      buildStandardLanes(),
      [1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15]
    );

    expect(res.allRankedActions.some((a) => a.heroId === 7)).toBe(false);
    expect(res.bestSafeActionWithoutSwap.heroId).toBe(8);
  });
});
