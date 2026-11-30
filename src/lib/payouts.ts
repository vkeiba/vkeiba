import type { Bet, BetType } from './types';

export interface SettlementResult {
  race_id: string;
  total_pool: number;
  total_payout: number;
  bet_payouts: {
    bet_id: string;
    user_id: string;
    payout: number;
    status: 'WON' | 'LOST' | 'REFUNDED';
  }[];
  pool_breakdown: Record<string, { total: number; winners: number; payoutRate?: number; note?: string }>;
}

const BET_LEG_COUNT: Record<BetType, number> = {
  WIN: 1,
  PLACE: 1,
  QUINELLA: 2,
  WIDE: 2,
  EXACTA: 2,
  TRIO: 3,
  TRIFECTA: 3,
};

/** Parses a dash-separated runner selection into unique positive integers. */
export function parseSelectionParts(selection: string): number[] | null {
  if (typeof selection !== 'string') return null;
  const trimmed = selection.trim();
  if (!/^\d+(-\d+){0,2}$/.test(trimmed)) return null;
  const parts = trimmed.split('-').map(Number);
  if (parts.some(n => !Number.isSafeInteger(n) || n < 1)) return null;
  if (new Set(parts).size !== parts.length) return null;
  return parts;
}

/** Validates selection arity, distinct runners, and optional race post positions; normalizes unordered types. */
export function parseAndValidateSelection(
  betType: BetType,
  selection: string,
  validPostPositions?: Set<number>
): string | null {
  const parts = parseSelectionParts(selection);
  if (!parts || parts.length !== BET_LEG_COUNT[betType]) {
    return null;
  }
  if (validPostPositions && !parts.every(p => validPostPositions.has(p))) {
    return null;
  }
  if (betType === 'QUINELLA' || betType === 'WIDE' || betType === 'TRIO') {
    parts.sort((a, b) => a - b);
  }
  return parts.join('-');
}

// Normalize unordered combinations (e.g. Quinella, Trio, Wide) so post numbers are sorted
export function normalizeSelection(betType: BetType, selection: string): string {
  const parts = parseSelectionParts(selection);
  if (!parts) return selection.trim();
  if (betType === 'QUINELLA' || betType === 'WIDE' || betType === 'TRIO') {
    parts.sort((a, b) => a - b);
  }
  return parts.join('-');
}

export function calculateParimutuelSettlement(
  bets: Bet[],
  firstPos: number,
  secondPos: number,
  thirdPos: number,
  validPostPositions?: Set<number>
): SettlementResult {
  const betsByType: Record<BetType, Bet[]> = {
    WIN: bets.filter(b => b.bet_type === 'WIN'),
    PLACE: bets.filter(b => b.bet_type === 'PLACE'),
    QUINELLA: bets.filter(b => b.bet_type === 'QUINELLA'),
    WIDE: bets.filter(b => b.bet_type === 'WIDE'),
    EXACTA: bets.filter(b => b.bet_type === 'EXACTA'),
    TRIO: bets.filter(b => b.bet_type === 'TRIO'),
    TRIFECTA: bets.filter(b => b.bet_type === 'TRIFECTA'),
  };

  const betPayouts: SettlementResult['bet_payouts'] = [];
  const breakdown: SettlementResult['pool_breakdown'] = {};

  // ================= 1. WIN (単勝 - Tansho) =================
  const winSelection = `${firstPos}`;
  const winPool = betsByType.WIN.reduce((acc, b) => acc + b.stake, 0);
  const winWinningBets = betsByType.WIN.filter(b => b.selection === winSelection);
  const winWinningStake = winWinningBets.reduce((acc, b) => acc + b.stake, 0);

  if (winPool > 0) {
    if (winWinningStake > 0) {
      const rate = winPool / winWinningStake;
      breakdown.win = { total: winPool, winners: winWinningBets.length, payoutRate: rate };
      for (const b of betsByType.WIN) {
        if (b.selection === winSelection) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        } else {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.win = { total: winPool, winners: 0, note: 'Refunded (No winners)' };
      for (const b of betsByType.WIN) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 2. PLACE (複勝 - Fukusho) =================
  // In Japanese Keiba, Place pays out for top 3 finishers (1st, 2nd, 3rd)
  const placePool = betsByType.PLACE.reduce((acc, b) => acc + b.stake, 0);
  const p1Bets = betsByType.PLACE.filter(b => b.selection === `${firstPos}`);
  const p2Bets = betsByType.PLACE.filter(b => b.selection === `${secondPos}`);
  const p3Bets = betsByType.PLACE.filter(b => b.selection === `${thirdPos}`);
  const p1Stake = p1Bets.reduce((acc, b) => acc + b.stake, 0);
  const p2Stake = p2Bets.reduce((acc, b) => acc + b.stake, 0);
  const p3Stake = p3Bets.reduce((acc, b) => acc + b.stake, 0);

  const activePlaces = [
    { bets: p1Bets, stake: p1Stake },
    { bets: p2Bets, stake: p2Stake },
    { bets: p3Bets, stake: p3Stake },
  ].filter(p => p.stake > 0);

  if (placePool > 0) {
    if (activePlaces.length > 0) {
      const sharePerPlace = placePool / activePlaces.length;
      breakdown.place = { total: placePool, winners: activePlaces.reduce((sum, p) => sum + p.bets.length, 0) };
      const winningBetIds = new Set<string>();

      for (const place of activePlaces) {
        const rate = sharePerPlace / place.stake;
        for (const b of place.bets) {
          winningBetIds.add(b.id);
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        }
      }
      for (const b of betsByType.PLACE) {
        if (!winningBetIds.has(b.id)) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.place = { total: placePool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.PLACE) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 3. QUINELLA (馬連 - Umaren) =================
  // 1st & 2nd in ANY order
  const quinellaWinningCombo = [firstPos, secondPos].sort((a, b) => a - b).join('-');
  const quinellaPool = betsByType.QUINELLA.reduce((acc, b) => acc + b.stake, 0);
  const quinellaWinningBets = betsByType.QUINELLA.filter(
    b => normalizeSelection('QUINELLA', b.selection) === quinellaWinningCombo
  );
  const quinellaWinningStake = quinellaWinningBets.reduce((acc, b) => acc + b.stake, 0);

  if (quinellaPool > 0) {
    if (quinellaWinningStake > 0) {
      const rate = quinellaPool / quinellaWinningStake;
      breakdown.quinella = { total: quinellaPool, winners: quinellaWinningBets.length, payoutRate: rate };
      for (const b of betsByType.QUINELLA) {
        if (normalizeSelection('QUINELLA', b.selection) === quinellaWinningCombo) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        } else {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.quinella = { total: quinellaPool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.QUINELLA) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 4. WIDE (ワイド - Quinella Place) =================
  // Pick 2 horses that BOTH finish in top 3 in any order. (3 winning pairs: 1-2, 1-3, 2-3)
  const widePairs = [
    [firstPos, secondPos].sort((a, b) => a - b).join('-'),
    [firstPos, thirdPos].sort((a, b) => a - b).join('-'),
    [secondPos, thirdPos].sort((a, b) => a - b).join('-'),
  ];
  const widePool = betsByType.WIDE.reduce((acc, b) => acc + b.stake, 0);

  const wideWinningGroups = widePairs.map(pair => {
    const matchedBets = betsByType.WIDE.filter(b => normalizeSelection('WIDE', b.selection) === pair);
    return {
      pair,
      bets: matchedBets,
      stake: matchedBets.reduce((sum, b) => sum + b.stake, 0),
    };
  }).filter(g => g.stake > 0);

  if (widePool > 0) {
    if (wideWinningGroups.length > 0) {
      const sharePerGroup = widePool / wideWinningGroups.length;
      breakdown.wide = { total: widePool, winners: wideWinningGroups.reduce((s, g) => s + g.bets.length, 0) };
      const winningBetIds = new Set<string>();

      for (const group of wideWinningGroups) {
        const rate = sharePerGroup / group.stake;
        for (const b of group.bets) {
          winningBetIds.add(b.id);
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        }
      }
      for (const b of betsByType.WIDE) {
        if (!winningBetIds.has(b.id)) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.wide = { total: widePool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.WIDE) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 5. EXACTA (馬単 - Umatan) =================
  // 1st & 2nd in EXACT order
  const exactaSelection = `${firstPos}-${secondPos}`;
  const exactaPool = betsByType.EXACTA.reduce((acc, b) => acc + b.stake, 0);
  let exactaWinningBets = betsByType.EXACTA.filter(b => b.selection === exactaSelection);
  let exactaWinningStake = exactaWinningBets.reduce((acc, b) => acc + b.stake, 0);

  // Consolation fallback if nobody hit exact 1-2
  if (exactaWinningStake === 0 && exactaPool > 0) {
    const consolation = betsByType.EXACTA.filter(b => {
      const parts = parseSelectionParts(b.selection);
      return (
        parts !== null &&
        parts.length === 2 &&
        (!validPostPositions || parts.every(p => validPostPositions.has(p))) &&
        parts[0] === firstPos
      );
    });
    const conStake = consolation.reduce((acc, b) => acc + b.stake, 0);
    if (conStake > 0) {
      exactaWinningBets = consolation;
      exactaWinningStake = conStake;
    }
  }

  if (exactaPool > 0) {
    if (exactaWinningStake > 0) {
      const rate = exactaPool / exactaWinningStake;
      breakdown.exacta = { total: exactaPool, winners: exactaWinningBets.length, payoutRate: rate };
      for (const b of betsByType.EXACTA) {
        if (exactaWinningBets.some(wb => wb.id === b.id)) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        } else {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.exacta = { total: exactaPool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.EXACTA) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 6. TRIO (3連複 - Sanrenpuku) =================
  // Top 3 in ANY order
  const trioWinningCombo = [firstPos, secondPos, thirdPos].sort((a, b) => a - b).join('-');
  const trioPool = betsByType.TRIO.reduce((acc, b) => acc + b.stake, 0);
  const trioWinningBets = betsByType.TRIO.filter(
    b => normalizeSelection('TRIO', b.selection) === trioWinningCombo
  );
  const trioWinningStake = trioWinningBets.reduce((acc, b) => acc + b.stake, 0);

  if (trioPool > 0) {
    if (trioWinningStake > 0) {
      const rate = trioPool / trioWinningStake;
      breakdown.trio = { total: trioPool, winners: trioWinningBets.length, payoutRate: rate };
      for (const b of betsByType.TRIO) {
        if (normalizeSelection('TRIO', b.selection) === trioWinningCombo) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        } else {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.trio = { total: trioPool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.TRIO) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  // ================= 7. TRIFECTA (3連単 - Sanrentan) =================
  // 1st, 2nd, 3rd in EXACT order
  const trifectaSelection = `${firstPos}-${secondPos}-${thirdPos}`;
  const trifectaPool = betsByType.TRIFECTA.reduce((acc, b) => acc + b.stake, 0);
  let trifectaWinningBets = betsByType.TRIFECTA.filter(b => b.selection === trifectaSelection);
  let trifectaWinningStake = trifectaWinningBets.reduce((acc, b) => acc + b.stake, 0);

  // Consolation fallback if nobody hit exact 1-2-3: check 1st and 2nd exact
  if (trifectaWinningStake === 0 && trifectaPool > 0) {
    const tier2 = betsByType.TRIFECTA.filter(b => {
      const parts = parseSelectionParts(b.selection);
      return (
        parts !== null &&
        parts.length === 3 &&
        (!validPostPositions || parts.every(p => validPostPositions.has(p))) &&
        parts[0] === firstPos &&
        parts[1] === secondPos
      );
    });
    const tier2Stake = tier2.reduce((acc, b) => acc + b.stake, 0);
    if (tier2Stake > 0) {
      trifectaWinningBets = tier2;
      trifectaWinningStake = tier2Stake;
    }
  }

  if (trifectaPool > 0) {
    if (trifectaWinningStake > 0) {
      const rate = trifectaPool / trifectaWinningStake;
      breakdown.trifecta = { total: trifectaPool, winners: trifectaWinningBets.length, payoutRate: rate };
      for (const b of betsByType.TRIFECTA) {
        if (trifectaWinningBets.some(wb => wb.id === b.id)) {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: Math.round(b.stake * rate * 100) / 100, status: 'WON' });
        } else {
          betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: 0, status: 'LOST' });
        }
      }
    } else {
      breakdown.trifecta = { total: trifectaPool, winners: 0, note: 'Refunded' };
      for (const b of betsByType.TRIFECTA) {
        betPayouts.push({ bet_id: b.id, user_id: b.user_id, payout: b.stake, status: 'REFUNDED' });
      }
    }
  }

  const totalPool =
    winPool + placePool + quinellaPool + widePool + exactaPool + trioPool + trifectaPool;
  const totalPayout = betPayouts.reduce((acc, b) => acc + b.payout, 0);

  return {
    race_id: bets[0]?.race_id || '',
    total_pool: totalPool,
    total_payout: totalPayout,
    bet_payouts: betPayouts,
    pool_breakdown: breakdown,
  };
}
