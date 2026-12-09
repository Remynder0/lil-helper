import { describe, it, expect } from 'vitest';
import {
  mapRawLaneToLaneColor,
  mapObjectiveToRawLane,
  computeLaneOutcome,
  calculateLaneOutcome,
} from '../services/api/laneOutcome';
import { RawMatchPlayerMetadata, RawMatchObjective } from '../services/api/deadlockApi';

describe('Lane Outcome Rule & Heuristics (laneOutcome.ts)', () => {
  it('maps all valid raw lane codes (1, 4, 6) and rejects unknown codes', () => {
    expect(mapRawLaneToLaneColor(1)).toBe('yellow');
    expect(mapRawLaneToLaneColor(4)).toBe('blue');
    expect(mapRawLaneToLaneColor(6)).toBe('green');
    expect(mapRawLaneToLaneColor(undefined)).toBeUndefined();
    expect(mapRawLaneToLaneColor(99)).toBeUndefined();
  });

  it('maps Source 2 objective IDs (1=Yellow, 4=Blue, 3=Green) to raw lane codes', () => {
    expect(mapObjectiveToRawLane(1)).toBe(1);
    expect(mapObjectiveToRawLane(4)).toBe(4);
    expect(mapObjectiveToRawLane(3)).toBe(6);
    expect(mapObjectiveToRawLane(2)).toBeNull();
  });

  it('returns undefined when both duo soul samples are zero/missing', () => {
    expect(computeLaneOutcome({ myLaneSouls: 0, enemyLaneSouls: 0 })).toBeUndefined();
  });

  it('applies Rule 1: soul difference >= 5000 / <= -5000 decides lane regardless of guardians', () => {
    expect(computeLaneOutcome({ myLaneSouls: 20000, enemyLaneSouls: 15000 })).toBe('won');
    expect(computeLaneOutcome({ myLaneSouls: 14000, enemyLaneSouls: 19000 })).toBe('lost');
    // Boundary just under 5000 without guardian edge remains even
    expect(computeLaneOutcome({ myLaneSouls: 19999, enemyLaneSouls: 15000 })).toBe('even');
  });

  it('applies Rule 2: guardian time advantage >= 240s / <= -240s decides lane independently', () => {
    expect(
      computeLaneOutcome(
        { myLaneSouls: 15000, enemyLaneSouls: 15000 },
        { myGuardianDestroyedAt: 700, enemyGuardianDestroyedAt: 460 } // +240s
      )
    ).toBe('won');

    expect(
      computeLaneOutcome(
        { myLaneSouls: 15000, enemyLaneSouls: 15000 },
        { myGuardianDestroyedAt: 460, enemyGuardianDestroyedAt: 700 } // -240s
      )
    ).toBe('lost');
  });

  it('applies Rule 3: combined >= 3000 soul diff AND >= 120s guardian advantage', () => {
    expect(
      computeLaneOutcome(
        { myLaneSouls: 18000, enemyLaneSouls: 15000 },
        { myGuardianDestroyedAt: 620, enemyGuardianDestroyedAt: 500 } // +3000 & +120s
      )
    ).toBe('won');

    expect(
      computeLaneOutcome(
        { myLaneSouls: 15000, enemyLaneSouls: 18000 },
        { myGuardianDestroyedAt: 500, enemyGuardianDestroyedAt: 620 } // -3000 & -120s
      )
    ).toBe('lost');

    // Only 119s guardian edge with +3000 souls -> even
    expect(
      computeLaneOutcome(
        { myLaneSouls: 18000, enemyLaneSouls: 15000 },
        { myGuardianDestroyedAt: 619, enemyGuardianDestroyedAt: 500 }
      )
    ).toBe('even');
  });

  it('prefers T=720s and falls back to T=540s in calculateLaneOutcome', () => {
    const playersAt540: RawMatchPlayerMetadata[] = [
      { account_id: 1, hero_id: 1, team: 0, assigned_lane: 1, stats: [{ time_stamp_s: 540, net_worth: 12000, kills: 2, deaths: 0, assists: 1 }] },
      { account_id: 2, hero_id: 2, team: 0, assigned_lane: 1, stats: [{ time_stamp_s: 540, net_worth: 11000, kills: 1, deaths: 0, assists: 2 }] },
      { account_id: 3, hero_id: 3, team: 1, assigned_lane: 1, stats: [{ time_stamp_s: 540, net_worth: 8500, kills: 0, deaths: 2, assists: 0 }] },
      { account_id: 4, hero_id: 4, team: 1, assigned_lane: 1, stats: [{ time_stamp_s: 540, net_worth: 8500, kills: 0, deaths: 1, assists: 0 }] },
    ];
    // 23000 vs 17000 at 540s -> diff +6000 -> won
    expect(calculateLaneOutcome(playersAt540, undefined, 1, 0)).toBe('won');

    // Now provide T=720s where enemy turned it around (+6000 for enemy) and enemy took guardian 250s earlier
    playersAt540[0].stats!.push({ time_stamp_s: 720, net_worth: 14000, kills: 2, deaths: 2, assists: 1 });
    playersAt540[1].stats!.push({ time_stamp_s: 720, net_worth: 14000, kills: 1, deaths: 2, assists: 2 });
    playersAt540[2].stats!.push({ time_stamp_s: 720, net_worth: 17000, kills: 2, deaths: 2, assists: 2 });
    playersAt540[3].stats!.push({ time_stamp_s: 720, net_worth: 17000, kills: 2, deaths: 1, assists: 2 });

    const objectives: RawMatchObjective[] = [
      { team: 0, team_objective_id: 1, destroyed_time_s: 450 },
      { team: 1, team_objective_id: 1, destroyed_time_s: 700 },
    ];
    expect(calculateLaneOutcome(playersAt540, objectives, 1, 0)).toBe('lost');
  });
});
