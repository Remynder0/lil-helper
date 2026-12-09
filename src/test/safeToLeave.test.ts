import { describe, it, expect } from 'vitest';
import {
  PLAYER_MATCH_OUTCOME,
  convertToAppMatch,
  convertMetadataDirectlyToAppMatch,
  RawPlayerMatchHistoryEntry,
  RawMatchMetadata,
  RawMatchPlayerMetadata,
} from '../services/api/deadlockApi';

const MY_ACCOUNT_ID = 187934889;
const MY_HERO_ID = 1;

function makeHistoryEntry(
  overrides: Partial<RawPlayerMatchHistoryEntry> = {}
): RawPlayerMatchHistoryEntry {
  return {
    account_id: MY_ACCOUNT_ID,
    match_id: 130000001,
    hero_id: MY_HERO_ID,
    hero_level: 15,
    start_time: 1793000000,
    game_mode: 1,
    match_mode: 4,
    player_team: 0,
    player_kills: 5,
    player_deaths: 3,
    player_assists: 8,
    net_worth: 25000,
    last_hits: 100,
    denies: 10,
    match_duration_s: 1800,
    match_result: 1,
    player_match_outcome: PLAYER_MATCH_OUTCOME.WIN,
    ...overrides,
  };
}

function makePlayers(
  overridesByIndex: Record<number, Partial<RawMatchPlayerMetadata>> = {}
): RawMatchPlayerMetadata[] {
  const players: RawMatchPlayerMetadata[] = [];
  for (let i = 0; i < 12; i++) {
    const team = i < 6 ? 0 : 1;
    const base: RawMatchPlayerMetadata = {
      account_id: i === 0 ? MY_ACCOUNT_ID : 900000000 + i,
      hero_id: i + 1,
      team,
      assigned_lane: [1, 1, 4, 4, 6, 6][i % 6],
    };
    players.push({ ...base, ...(overridesByIndex[i] || {}) });
  }
  return players;
}

function makeMetadata(
  winningTeam: 0 | 1,
  playerOverrides: Record<number, Partial<RawMatchPlayerMetadata>> = {}
): RawMatchMetadata {
  return {
    match_info: {
      match_id: 130000001,
      duration_s: 1800,
      start_time: 1793000000,
      winning_team: winningTeam,
      game_mode: 1,
      match_mode: 4,
      players: makePlayers(playerOverrides),
    },
  };
}

describe('Safe to Leave & EPlayerMatchOutcome (0..5) – convertToAppMatch', () => {
  it('maps standard outcomes 1 (Win) and 2 (Loss) accurately', () => {
    const winMatch = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.WIN, match_result: 1 }),
      makeMetadata(0)
    );
    expect(winMatch.result).toBe('win');

    const lossMatch = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.LOSS, match_result: 2 }),
      makeMetadata(1)
    );
    expect(lossMatch.result).toBe('loss');
  });

  it('forces result to loss for outcome 3 (Penalized) even if team won or metadata is missing', () => {
    const penalizedOnTeamLoss = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED, match_result: 2 }),
      makeMetadata(1, { 0: { abandon_match_time_s: 420 } })
    );
    expect(penalizedOnTeamLoss.result).toBe('loss');

    const penalizedOnTeamWin = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED, match_result: 1 }),
      makeMetadata(0, { 0: { abandon_match_time_s: 420 } })
    );
    expect(penalizedOnTeamWin.result).toBe('loss');

    const penalizedNoMetadata = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED, match_result: 0 }),
      null
    );
    expect(penalizedNoMetadata.result).toBe('loss');
  });

  it('forces result to loss for outcome 4 (PenalizedParty) even if team won or metadata is missing', () => {
    const partyPenalizedOnTeamLoss = convertToAppMatch(
      makeHistoryEntry({
        player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED_PARTY,
        match_result: 2,
      }),
      makeMetadata(1, { 1: { abandon_match_time_s: 360 } })
    );
    expect(partyPenalizedOnTeamLoss.result).toBe('loss');

    const partyPenalizedOnTeamWin = convertToAppMatch(
      makeHistoryEntry({
        player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED_PARTY,
        match_result: 1,
      }),
      makeMetadata(0, { 1: { abandon_match_time_s: 360 } })
    );
    expect(partyPenalizedOnTeamWin.result).toBe('loss');

    const partyPenalizedNoMetadata = convertToAppMatch(
      makeHistoryEntry({
        player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED_PARTY,
        match_result: 0,
      }),
      null
    );
    expect(partyPenalizedNoMetadata.result).toBe('loss');
  });

  it('forces result to loss when current player has abandon_match_time_s > 0 regardless of outcome 5 or team victory', () => {
    const selfAbandonedWithNotScoredLoss = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 2 }),
      makeMetadata(1, { 0: { abandon_match_time_s: 500 } })
    );
    expect(selfAbandonedWithNotScoredLoss.result).toBe('loss');

    const selfAbandonedWithNotScoredWin = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 1 }),
      makeMetadata(0, { 0: { abandon_match_time_s: 500 } })
    );
    expect(selfAbandonedWithNotScoredWin.result).toBe('loss');
  });

  it('handles outcome 5 (NotScored / Safe to Leave) for non-penalized teammates and enemy leavers', () => {
    // Win + ally leaver -> win
    const winWithAllyLeaver = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 1 }),
      makeMetadata(0, { 1: { abandon_match_time_s: 600 } })
    );
    expect(winWithAllyLeaver.result).toBe('win');

    // Win + enemy leaver -> win
    const winWithEnemyLeaver = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 1 }),
      makeMetadata(0, { 7: { abandon_match_time_s: 600 } })
    );
    expect(winWithEnemyLeaver.result).toBe('win');

    // Loss + another ally leaver -> cancel (safe to leave immunity)
    const lossWithOtherAllyLeaver = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 2 }),
      makeMetadata(1, { 2: { abandon_match_time_s: 600 } })
    );
    expect(lossWithOtherAllyLeaver.result).toBe('cancel');

    // Loss + enemy leaver only -> loss
    const lossWithEnemyLeaverOnly = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.NOT_SCORED, match_result: 2 }),
      makeMetadata(1, { 8: { abandon_match_time_s: 600 } })
    );
    expect(lossWithEnemyLeaverOnly.result).toBe('loss');
  });

  it('falls back safely on outcome 0 (Invalid) using winning_team or match_result', () => {
    const winByMeta = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.INVALID, match_result: 0 }),
      makeMetadata(0)
    );
    expect(winByMeta.result).toBe('win');

    const lossByMeta = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.INVALID, match_result: 0 }),
      makeMetadata(1)
    );
    expect(lossByMeta.result).toBe('loss');

    const cancelWhenUnknown = convertToAppMatch(
      makeHistoryEntry({ player_match_outcome: PLAYER_MATCH_OUTCOME.INVALID, match_result: 0 }),
      null
    );
    expect(cancelWhenUnknown.result).toBe('cancel');
  });

  it('preserves penalized outcomes (3 and 4) in convertMetadataDirectlyToAppMatch', () => {
    const penalizedMeta = makeMetadata(0, {
      0: { player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED, abandon_match_time_s: 300 },
    });
    const penalizedMatch = convertMetadataDirectlyToAppMatch(penalizedMeta, MY_ACCOUNT_ID);
    expect(penalizedMatch?.result).toBe('loss');

    const partyMeta = makeMetadata(0, {
      0: { player_match_outcome: PLAYER_MATCH_OUTCOME.PENALIZED_PARTY },
      1: { abandon_match_time_s: 300 },
    });
    const partyMatch = convertMetadataDirectlyToAppMatch(partyMeta, MY_ACCOUNT_ID);
    expect(partyMatch?.result).toBe('loss');
  });
});
