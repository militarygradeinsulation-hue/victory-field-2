import type { OwnerTab } from '../types/franchise';
import type { ClubTier } from './progression';

/**
 * Run the Club tiers. Each tier decides which business systems are switched on and how hard
 * the simulation pushes back. Rookie hides most levers and fixes problems for you; Pro gives
 * you the full P&L with payroll, sponsors, capacity, loans and a season budget.
 */
export interface ClubTierDef {
  id: ClubTier;
  label: string;
  tagline: string;
  bullets: string[];
  ownerTabs: OwnerTab[];
  /** multiplies ticket + concession + sponsor revenue each game day */
  revenueMult: number;
  /** multiplies payroll each game day */
  payrollMult: number;
  /** seconds between random bottlenecks */
  crisisEverySec: number;
  /** seconds you have to answer a bottleneck */
  crisisWindowMult: number;
  /** a bottleneck fixes itself after this many seconds (0 = never) */
  autoResolveSec: number;
  /** cash lost per minute while a bottleneck is open, multiplier */
  bleedMult: number;
  weatherEvents: boolean;
  trafficEvents: boolean;
  proFinance: boolean;
  startingCashBonus: number;
}

export const CLUB_TIERS: Record<ClubTier, ClubTierDef> = {
  rookie: {
    id: 'rookie',
    label: 'Rookie',
    tagline: 'Learn the basics. Your staff handles the hard parts.',
    bullets: [
      'Set ticket price and book promotions',
      'Stand problems fix themselves if you miss them',
      'Generous margins while you learn',
      'Coach explains every number',
    ],
    ownerTabs: ['overview', 'ops', 'marketing'],
    revenueMult: 1.25,
    payrollMult: 0.6,
    crisisEverySec: 55,
    crisisWindowMult: 1.6,
    autoResolveSec: 14,
    bleedMult: 0.4,
    weatherEvents: false,
    trafficEvents: false,
    proFinance: false,
    startingCashBonus: 40000,
  },
  minor: {
    id: 'minor',
    label: 'Minor League',
    tagline: 'Run the concourse. Weather and traffic fight back.',
    bullets: [
      'Pricing, staffing and stand restocks',
      'Promotions and marketing campaigns',
      'Weather and rush-hour traffic events',
      'Problems cost real money until you fix them',
    ],
    ownerTabs: ['overview', 'ops', 'staff', 'marketing'],
    revenueMult: 1,
    payrollMult: 1,
    crisisEverySec: 28,
    crisisWindowMult: 1,
    autoResolveSec: 0,
    bleedMult: 1,
    weatherEvents: true,
    trafficEvents: true,
    proFinance: false,
    startingCashBonus: 0,
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    tagline: 'Full front office. Every dollar is yours to win or lose.',
    bullets: [
      'Full P&L, payroll and a season budget',
      'Sponsors, investors and capacity projects',
      'Loans, interest and cash flow',
      'Harder, more frequent random events',
    ],
    ownerTabs: ['overview', 'ops', 'staff', 'marketing', 'deals', 'finance'],
    revenueMult: 1,
    payrollMult: 1.15,
    crisisEverySec: 19,
    crisisWindowMult: 0.8,
    autoResolveSec: 0,
    bleedMult: 1.35,
    weatherEvents: true,
    trafficEvents: true,
    proFinance: true,
    startingCashBonus: 0,
  },
};

// ---------- Pro finance: loans, capacity, season budget ----------

export interface Loan {
  id: string;
  principal: number;
  balance: number;
  ratePerGame: number; // e.g. 0.004 = 0.4% per game day
  paymentPerGame: number;
  takenDay: number;
}

export interface CapacityProject {
  id: string;
  label: string;
  seats: number;
  cost: number;
  daysToBuild: number;
}

export interface ProFinanceState {
  loans: Loan[];
  seasonBudget: number; // target net profit for the season
  seasonNet: number;
  seasonDays: number;
  building: { id: string; daysLeft: number } | null;
  built: string[];
  ledger: { day: number; revenue: number; payroll: number; interest: number; principal: number; ops: number; net: number }[];
}

export const CAPACITY_PROJECTS: CapacityProject[] = [
  { id: 'cap-lawn', label: 'Extend the outfield lawn', seats: 600, cost: 85000, daysToBuild: 4 },
  { id: 'cap-party', label: 'Party deck over left field', seats: 400, cost: 120000, daysToBuild: 6 },
  { id: 'cap-bleach', label: 'Right field bleachers', seats: 900, cost: 210000, daysToBuild: 9 },
];

export const LOAN_OFFERS = [
  { id: 'loan-s', label: 'Line of credit', principal: 50000, ratePerGame: 0.003, games: 20 },
  { id: 'loan-m', label: 'Ballpark improvement loan', principal: 150000, ratePerGame: 0.004, games: 30 },
  { id: 'loan-l', label: 'Expansion bond', principal: 400000, ratePerGame: 0.0055, games: 40 },
];

export function createProFinance(): ProFinanceState {
  return { loans: [], seasonBudget: 350000, seasonNet: 0, seasonDays: 0, building: null, built: [], ledger: [] };
}

const PF_KEY = 'vf-pro-finance-v1';
export function loadProFinance(): ProFinanceState {
  try {
    const raw = localStorage.getItem(PF_KEY);
    if (raw) return { ...createProFinance(), ...(JSON.parse(raw) as ProFinanceState) };
  } catch {
    // ignore
  }
  return createProFinance();
}
export function saveProFinance(s: ProFinanceState) {
  try {
    localStorage.setItem(PF_KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}

export function takeLoan(s: ProFinanceState, offerId: string, day: number): { state: ProFinanceState; cash: number } {
  const o = LOAN_OFFERS.find((l) => l.id === offerId);
  if (!o) return { state: s, cash: 0 };
  // amortized payment so the loan is paid off over o.games game days
  const r = o.ratePerGame;
  const pay = Math.round((o.principal * r) / (1 - Math.pow(1 + r, -o.games)));
  const loan: Loan = { id: `${o.id}-${Date.now()}`, principal: o.principal, balance: o.principal, ratePerGame: r, paymentPerGame: pay, takenDay: day };
  return { state: { ...s, loans: [...s.loans, loan] }, cash: o.principal };
}

export function startCapacityProject(s: ProFinanceState, id: string): { state: ProFinanceState; cost: number } {
  const p = CAPACITY_PROJECTS.find((c) => c.id === id);
  if (!p || s.building || s.built.includes(id)) return { state: s, cost: 0 };
  return { state: { ...s, building: { id, daysLeft: p.daysToBuild } }, cost: p.cost };
}

/** Run one game day through the Pro books. Returns the extra cash change and seats added. */
export function closeProDay(
  s: ProFinanceState,
  day: number,
  revenue: number,
  payroll: number,
  opsLoss: number,
): { state: ProFinanceState; cashDelta: number; seatsAdded: number; note?: string } {
  let interest = 0;
  let principal = 0;
  const loans = s.loans
    .map((l) => {
      const i = Math.round(l.balance * l.ratePerGame);
      const pay = Math.min(l.balance + i, l.paymentPerGame);
      interest += i;
      principal += pay - i;
      return { ...l, balance: Math.max(0, l.balance + i - pay) };
    })
    .filter((l) => l.balance > 1);
  let building = s.building;
  let built = s.built;
  let seatsAdded = 0;
  let note: string | undefined;
  if (building) {
    building = { ...building, daysLeft: building.daysLeft - 1 };
    if (building.daysLeft <= 0) {
      const p = CAPACITY_PROJECTS.find((c) => c.id === building!.id);
      seatsAdded = p?.seats ?? 0;
      built = [...built, building.id];
      note = `${p?.label ?? 'Project'} opened: +${seatsAdded} seats.`;
      building = null;
    }
  }
  const net = revenue - payroll - interest - principal - opsLoss;
  const seasonDays = s.seasonDays + 1;
  const wrap = seasonDays > 40;
  return {
    state: {
      ...s,
      loans,
      building,
      built,
      seasonDays: wrap ? 1 : seasonDays,
      seasonNet: wrap ? net : s.seasonNet + net,
      ledger: [{ day, revenue, payroll, interest, principal, ops: opsLoss, net }, ...s.ledger].slice(0, 30),
    },
    cashDelta: -(interest + principal),
    seatsAdded,
    note,
  };
}
