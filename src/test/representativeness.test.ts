import { describe, it, expect } from 'vitest';
import { getSampleThreshold, getLaneSampleThreshold } from '../services/analytics/global';
import { calculateEnemyMatchups, calculateAllySynergies } from '../services/analytics/matchups';
import { calculateLaneAnalytics } from '../services/analytics/lanes';
import { Match } from '../types/match';

function makeMatch(idx: number, overrides: Partial<Match> = {}): Match {
  return {
    id: `m_${idx}`,
    date: '2026-10-15T12:00:00.000Z',
    side: 'hidden_king',
    myHeroId: 1,
    allies: [2, 3, 4, 5, 6],
    enemies: [10, 11, 12, 13, 14, 15],
    result: 'win',
    ...overrides,
  };
}

describe('Representativeness Rules (5/10 & 2/3/5) and Matchup/Lane Engines', () => {
  it('enforces exact 5/10 boundary on getSampleThreshold', () => {
    expect(getSampleThreshold(0)).toBe(5);
    expect(getSampleThreshold(99)).toBe(5);
    expect(getSampleThreshold(100)).toBe(10);
    expect(getSampleThreshold(250)).toBe(10);
  });

  it('enforces exact 2/3/5 boundaries on getLaneSampleThreshold', () => {
    expect(getLaneSampleThreshold(0)).toBe(2);
    expect(getLaneSampleThreshold(49)).toBe(2);
    expect(getLaneSampleThreshold(50)).toBe(3);
    expect(getLaneSampleThreshold(99)).toBe(3);
    expect(getLaneSampleThreshold(100)).toBe(5);
  });

  it('computes enemy matchups and ally synergies accurately with hero filter and cancel exclusion', () => {
    const matches: Match[] = [];
    // 5 decided games vs enemy 10 on Hero 1 (3W 2L -> 60% WR, representative since total < 100 -> 5)
    for (let i = 0; i < 3; i++) {
      matches.push(makeMatch(i, { myHeroId: 1, allies: [2, 3, 4, 5, 6], enemies: [10, 11, 12, 13, 14, 15], result: 'win' }));
    }
    for (let i = 3; i < 5; i++) {
      matches.push(makeMatch(i, { myHeroId: 1, allies: [2, 3, 4, 5, 6], enemies: [10, 11, 12, 13, 14, 15], result: 'loss' }));
    }
    // 1 cancelled game with enemy 10 and ally 2 -> must NOT change winRate
    matches.push(makeMatch(99, { myHeroId: 1, allies: [2, 3, 4, 5, 6], enemies: [10, 11, 12, 13, 14, 15], result: 'cancel' }));
    // Another hero (Hero 7) losing to enemy 10 -> excluded when filtering by Hero 1
    matches.push(makeMatch(100, { myHeroId: 7, enemies: [10, 11, 12, 13, 14, 15], result: 'loss' }));

    const enemiesForHero1 = calculateEnemyMatchups(matches, 1);
    const enemy10 = enemiesForHero1.find((e) => e.enemyHeroId === 10)!;
    expect(enemy10.matchesAgainst).toBe(6);
    expect(enemy10.cancels).toBe(1);
    expect(enemy10.winRate).toBe(60);
    expect(enemy10.isRepresentative).toBe(true);

    const alliesForHero1 = calculateAllySynergies(matches, 1);
    const ally2 = alliesForHero1.find((a) => a.allyHeroId === 2)!;
    expect(ally2.matchesWith).toBe(6);
    expect(ally2.winRate).toBe(60);
    expect(ally2.isRepresentative).toBe(true);
  });

  it('computes lane conversion rates and direct lane opponent gameWinRate vs laneWinRate separately', () => {
    const matches: Match[] = [
      makeMatch(1, { lane: 'yellow', laneOutcome: 'won', laneAllyId: 2, laneOpponents: [10, 11], result: 'win' }),
      makeMatch(2, { lane: 'yellow', laneOutcome: 'won', laneAllyId: 2, laneOpponents: [10, 11], result: 'loss' }),
      makeMatch(3, { lane: 'yellow', laneOutcome: 'lost', laneAllyId: 2, laneOpponents: [10, 11], result: 'win' }),
      makeMatch(4, { lane: 'blue', laneOutcome: 'even', laneAllyId: 3, laneOpponents: [12, 13], result: 'win' }),
    ];

    const summary = calculateLaneAnalytics(matches);
    expect(summary.totalLaneTrackedMatches).toBe(4);
    expect(summary.lanes.yellow.matches).toBe(3);
    expect(summary.lanes.yellow.winRate).toBe(67); // 2W 1L
    expect(summary.outcomes.won.conversionWinRate).toBe(50); // 1W 1L when lane won
    expect(summary.outcomes.lost.conversionWinRate).toBe(100); // 1W 0L when lane lost

    const opp10 = summary.opponents.find((o) => o.opponentHeroId === 10)!;
    expect(opp10.laneWinRate).toBe(67); // 2 laneWins / (2 laneWins + 1 laneLoss)
    expect(opp10.gameWinRate).toBe(67); // 2 gameWins / 3 games
    expect(opp10.isRepresentative).toBe(true); // 3 >= threshold 2
  });
});
