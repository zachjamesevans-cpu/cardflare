import AsyncStorage from "@react-native-async-storage/async-storage";

import type { MatchCard } from "../api";

/**
 * STRUCTURED TRADE PROPOSALS, ON THIS PHONE ONLY (experiment
 * "proposals", src/lab-flags.ts).
 *
 * The real two-way offer already exists (trade_offers, src/lib/trades/
 * trade-offers.ts: give / get lines with quantities, a note, counter,
 * accept, decline) and confirming a trade moves cards between binders.
 * This prototype explores what it would add - a cash difference and an
 * explicit Mark completed - WITHOUT touching it: proposals live in
 * AsyncStorage, nothing is sent to anybody, no inventory, balance,
 * reward or trade record changes. The screen says so on its face.
 */

export type ProposalStatus = "draft" | "sent" | "countered" | "accepted" | "declined" | "completed";

export interface ProposalLine {
  card: MatchCard;
  quantity: number;
}

export interface Proposal {
  id: string;
  playerId: string;
  name: string;
  give: ProposalLine[];
  get: ProposalLine[];
  /** Positive: you add cash. Negative: they add cash. Whole dollars. */
  cash: number;
  note: string;
  status: ProposalStatus;
  round: number;
  updatedAt: string;
}

const KEY = "cardflare.lab.proposals";

async function readAll(): Promise<Proposal[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Proposal[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveProposal(proposal: Proposal): Promise<void> {
  const all = (await readAll()).filter((entry) => entry.id !== proposal.id);
  all.unshift({ ...proposal, updatedAt: new Date().toISOString() });
  await AsyncStorage.setItem(KEY, JSON.stringify(all.slice(0, 50))).catch(() => {});
}

export async function proposalWith(playerId: string): Promise<Proposal | null> {
  const all = await readAll();
  return all.find((entry) => entry.playerId === playerId && entry.status !== "completed" && entry.status !== "declined") ?? null;
}

/** Which actions a proposal in this state offers. */
export function proposalActions(status: ProposalStatus): ("send" | "accept" | "counter" | "decline" | "complete")[] {
  switch (status) {
    case "draft":
      return ["send"];
    case "sent":
    case "countered":
      return ["accept", "counter", "decline"];
    case "accepted":
      return ["complete"];
    default:
      return [];
  }
}

export function cashLine(cash: number, name: string): string | null {
  if (!cash) return null;
  return cash > 0 ? `You add $${cash}` : `${name.split(" ")[0]} adds $${-cash}`;
}

export const STATUS_WORDS: Record<ProposalStatus, string> = {
  draft: "Draft",
  sent: "Proposed",
  countered: "Countered",
  accepted: "Accepted",
  declined: "Declined",
  completed: "Completed",
};
