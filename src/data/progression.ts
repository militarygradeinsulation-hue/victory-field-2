/**
 * One persistent player profile for every way to play: skill tracks, levels, unlocks,
 * mini-game records and settings. Saved in localStorage with a versioned migration so
 * older saves (career, kids best score, franchise) carry over.
 */

export type SkillId = 'batting' | 'pitching' | 'fielding' | 'operations' | 'finance' | 'marketing';
export type ClubTier = 'rookie' | 'minor' | 'pro';
export type GraphicsLevel = 'auto' | 'low' | 'high' | 'ultra';
export type MiniGameId = 'derby' | 'practice' | 'fielding' | 'pitchtarget' | 'baserun';

export const SKILLS: { id: SkillId; label: string; desc: string; color: string }[] = [
  { id: 'batting', label: 'Batting', desc: 'Timing, aim and reading pitches', color: '#ef4444' },
  { id: 'pitching', label: 'Pitching', desc: 'Command, sequencing and changing speeds', color: '#3b82f6' },
  { id: 'fielding', label: 'Fielding', desc: 'Reads, routes and catches', color: '#22c55e' },
  { id: 'operations', label: 'Operations', desc: 'Queues, staffing and stands', color: '#f59e0b' },
  { id: 'finance', label: 'Finance', desc: 'Margins, cash flow and budgets', color: '#a855f7' },
  { id: 'marketing', label: 'Marketing', desc: 'Promotions, buzz and pricing', color: '#ec4899' },
];

/** XP needed to reach the next level grows slowly: 100, 150, 200 ... */
export function xpForLevel(level: number) {
  return 100 + (level - 1) * 50;
}

export function skillLevel(xp: number) {
  let lvl = 1;
  let left = xp;
  while (left >= xpForLevel(lvl) && lvl < 50) {
    left -= xpForLevel(lvl);
    lvl += 1;
  }
  return { level: lvl, into: left, need: xpForLevel(lvl) };
}

export interface MiniGameRecord {
  best: number;
  plays: number;
  last: number;
}

export interface PlayerProfile {
  version: 3;
  name: string;
  skillXp: Record<SkillId, number>;
  gamesPlayed: number;
  clubDays: number;
  records: Record<MiniGameId | 'match' | 'duel', MiniGameRecord>;
  unlocked: string[];
  seenUnlocks: string[];
  lessonsSeen: string[];
  tutorialsDone: string[];
  settings: {
    coach: boolean;
    cutscenes: boolean;
    graphics: GraphicsLevel;
    musicVolume: number; // 0..1
    musicTrack: string; // 'auto' or a track id
    camera: string; // broadcast camera id
    cosmetic: string; // uniform set id
  };
  clubTier: ClubTier;
  createdAt: number;
}

const KEY = 'vf-profile';
const emptyRecord = (): MiniGameRecord => ({ best: 0, plays: 0, last: 0 });

export function createProfile(): PlayerProfile {
  return {
    version: 3,
    name: 'Rookie',
    skillXp: { batting: 0, pitching: 0, fielding: 0, operations: 0, finance: 0, marketing: 0 },
    gamesPlayed: 0,
    clubDays: 0,
    records: {
      derby: emptyRecord(),
      practice: emptyRecord(),
      fielding: emptyRecord(),
      pitchtarget: emptyRecord(),
      baserun: emptyRecord(),
      match: emptyRecord(),
      duel: emptyRecord(),
    },
    unlocked: [],
    seenUnlocks: [],
    lessonsSeen: [],
    tutorialsDone: [],
    settings: {
      coach: true,
      cutscenes: true,
      graphics: 'auto',
      musicVolume: 0.55,
      musicTrack: 'auto',
      camera: 'broadcast',
      cosmetic: 'home',
    },
    clubTier: 'rookie',
    createdAt: Date.now(),
  };
}

/** Bring any older save shape up to the current version. */
export function migrateProfile(raw: unknown): PlayerProfile {
  const base = createProfile();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<PlayerProfile> & { version?: number; xp?: Record<string, number> };
  const out: PlayerProfile = {
    ...base,
    ...r,
    version: 3,
    skillXp: { ...base.skillXp, ...(r.skillXp ?? r.xp ?? {}) },
    records: { ...base.records, ...(r.records ?? {}) },
    settings: { ...base.settings, ...(r.settings ?? {}) },
    unlocked: Array.isArray(r.unlocked) ? r.unlocked : [],
    seenUnlocks: Array.isArray(r.seenUnlocks) ? r.seenUnlocks : [],
    lessonsSeen: Array.isArray(r.lessonsSeen) ? r.lessonsSeen : [],
    tutorialsDone: Array.isArray(r.tutorialsDone) ? r.tutorialsDone : [],
  } as PlayerProfile;
  for (const k of Object.keys(out.records) as (keyof PlayerProfile['records'])[]) {
    out.records[k] = { ...emptyRecord(), ...out.records[k] };
  }
  if (!['rookie', 'minor', 'pro'].includes(out.clubTier)) out.clubTier = 'rookie';
  return out;
}

/** First run: seed the profile from the saves that already exist on this device. */
function seedFromLegacy(p: PlayerProfile): PlayerProfile {
  try {
    const career = localStorage.getItem('vf-career-v1');
    if (career) {
      const c = JSON.parse(career) as { name?: string; xp?: number; stars?: Record<string, number> };
      if (c.name) p.name = c.name;
      const xp = Math.max(0, c.xp ?? 0);
      p.skillXp.batting += Math.round(xp * 0.7);
      p.skillXp.pitching += Math.round(xp * 0.3);
      p.gamesPlayed += Object.keys(c.stars ?? {}).length;
    }
    const best = Number(localStorage.getItem('vf-kids-best-score') || 0);
    if (best > 0) p.records.match.best = best;
    const fr = localStorage.getItem('victory-field-franchise-v1');
    if (fr) {
      const f = JSON.parse(fr) as { day?: number; totalRevenue?: number };
      const days = Math.max(0, (f.day ?? 1) - 1);
      p.clubDays = days;
      p.skillXp.operations += days * 20;
      p.skillXp.finance += days * 15;
      p.skillXp.marketing += days * 10;
    }
  } catch {
    // storage blocked
  }
  return p;
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrateProfile(JSON.parse(raw));
  } catch {
    // ignore
  }
  return seedFromLegacy(createProfile());
}

export function saveProfile(p: PlayerProfile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

// ---------- Unlocks ----------

export type UnlockKind = 'minigame' | 'tier' | 'camera' | 'environment' | 'music' | 'cosmetic' | 'upgrade';

export interface UnlockDef {
  id: string;
  kind: UnlockKind;
  label: string;
  desc: string;
  /** Plain-English requirement shown while locked */
  req: string;
  test: (p: PlayerProfile) => boolean;
}

const lvl = (p: PlayerProfile, s: SkillId) => skillLevel(p.skillXp[s]).level;
const totalLevel = (p: PlayerProfile) => SKILLS.reduce((a, s) => a + lvl(p, s.id), 0);

export const UNLOCKS: UnlockDef[] = [
  // mini-games
  { id: 'mg-practice', kind: 'minigame', label: 'Batting Practice', desc: 'Unscored swings with coaching on every pitch.', req: 'Open from the start', test: () => true },
  { id: 'mg-derby', kind: 'minigame', label: 'Home Run Derby', desc: '2 minutes on the clock. Every homer scores its distance in feet.', req: 'Open from the start', test: () => true },
  { id: 'mg-fielding', kind: 'minigame', label: 'Outfield Catch Challenge', desc: 'Read fly balls off the bat and run them down.', req: 'Play 1 game of any kind', test: (p) => p.gamesPlayed >= 1 },
  { id: 'mg-pitchtarget', kind: 'minigame', label: 'Pitching Targets', desc: 'Hit the catcher\'s target with every pitch in your arsenal.', req: 'Batting level 2 or play 2 games', test: (p) => lvl(p, 'batting') >= 2 || p.gamesPlayed >= 2 },
  { id: 'mg-baserun', kind: 'minigame', label: 'Base-Running Race', desc: 'Sprint home to home. Cut each base clean.', req: 'Fielding level 2 or play 3 games', test: (p) => lvl(p, 'fielding') >= 2 || p.gamesPlayed >= 3 },
  // club tiers
  { id: 'tier-minor', kind: 'tier', label: 'Minor League club', desc: 'Pricing, staffing, concessions, promotions, weather and traffic.', req: 'Operations level 3 or 5 club days', test: (p) => lvl(p, 'operations') >= 3 || p.clubDays >= 5 },
  { id: 'tier-pro', kind: 'tier', label: 'Pro club', desc: 'Full P&L, payroll, sponsors, capacity, loans and a season budget.', req: 'Finance level 4 and 15 club days', test: (p) => lvl(p, 'finance') >= 4 && p.clubDays >= 15 },
  // cameras
  { id: 'cam-centerfield', kind: 'camera', label: 'Center field broadcast camera', desc: 'The classic TV view over the pitcher\'s shoulder.', req: 'Open from the start', test: () => true },
  { id: 'cam-blimp', kind: 'camera', label: 'Blimp camera', desc: 'A slow high orbit over downtown.', req: 'Play 3 games', test: (p) => p.gamesPlayed >= 3 },
  { id: 'cam-dugout', kind: 'camera', label: 'Dugout rail camera', desc: 'Low and close from the third base rail.', req: 'Fielding level 2', test: (p) => lvl(p, 'fielding') >= 2 },
  // environment
  { id: 'env-night', kind: 'environment', label: 'Night games', desc: 'Lights on, sky dark, bloom up.', req: 'Play 2 games', test: (p) => p.gamesPlayed >= 2 },
  { id: 'env-weather', kind: 'environment', label: 'Weather control', desc: 'Pick rain, fog, storms or snow for any game.', req: 'Total skill level 10', test: (p) => totalLevel(p) >= 10 },
  // music
  { id: 'music-organ', kind: 'music', label: 'Ballpark organ set', desc: 'Original organ walk-ups and charge stingers.', req: 'Open from the start', test: () => true },
  { id: 'music-night', kind: 'music', label: 'Night Lights theme', desc: 'An original slow synth theme for night games.', req: 'Unlock night games', test: (p) => p.gamesPlayed >= 2 },
  { id: 'music-office', kind: 'music', label: 'Front Office groove', desc: 'Calm original music for running the club.', req: '3 club days', test: (p) => p.clubDays >= 3 },
  // cosmetics
  { id: 'cos-throwback', kind: 'cosmetic', label: 'Throwback uniforms', desc: 'Cream wool-look uniforms with navy trim.', req: 'Batting level 3', test: (p) => lvl(p, 'batting') >= 3 },
  { id: 'cos-alt', kind: 'cosmetic', label: 'Navy alternate uniforms', desc: 'Navy jerseys with red piping.', req: 'Pitching level 3', test: (p) => lvl(p, 'pitching') >= 3 },
  // stadium upgrades (unlock the option to buy them in the club)
  { id: 'up-ribbon', kind: 'upgrade', label: 'Ribbon boards (buyable)', desc: 'Adds LED ribbon boards to the club shop.', req: 'Marketing level 2', test: (p) => lvl(p, 'marketing') >= 2 },
  { id: 'up-suites', kind: 'upgrade', label: 'Club suites (buyable)', desc: 'Adds premium suites to the club shop.', req: 'Finance level 3', test: (p) => lvl(p, 'finance') >= 3 },
];

export function isUnlockedId(p: PlayerProfile, id: string) {
  const def = UNLOCKS.find((u) => u.id === id);
  if (!def) return true;
  return p.unlocked.includes(id) || def.test(p);
}

/** Recompute unlocks; returns the profile plus anything newly unlocked (for toasts). */
export function refreshUnlocks(p: PlayerProfile): { profile: PlayerProfile; fresh: UnlockDef[] } {
  const fresh: UnlockDef[] = [];
  const unlocked = new Set(p.unlocked);
  for (const u of UNLOCKS) {
    if (!unlocked.has(u.id) && u.test(p)) {
      unlocked.add(u.id);
      if (u.req !== 'Open from the start') fresh.push(u);
    }
  }
  return { profile: fresh.length || unlocked.size !== p.unlocked.length ? { ...p, unlocked: [...unlocked] } : p, fresh };
}

export interface XpAward {
  skill: SkillId;
  amount: number;
}

export function awardXp(p: PlayerProfile, awards: XpAward[], opts: { gamePlayed?: boolean; clubDay?: boolean } = {}) {
  const skillXp = { ...p.skillXp };
  const levelUps: { skill: SkillId; level: number }[] = [];
  for (const a of awards) {
    const before = skillLevel(skillXp[a.skill]).level;
    skillXp[a.skill] = Math.max(0, skillXp[a.skill] + Math.round(a.amount));
    const after = skillLevel(skillXp[a.skill]).level;
    if (after > before) levelUps.push({ skill: a.skill, level: after });
  }
  const next: PlayerProfile = {
    ...p,
    skillXp,
    gamesPlayed: p.gamesPlayed + (opts.gamePlayed ? 1 : 0),
    clubDays: p.clubDays + (opts.clubDay ? 1 : 0),
  };
  const { profile, fresh } = refreshUnlocks(next);
  return { profile, fresh, levelUps };
}

export function recordScore(p: PlayerProfile, id: keyof PlayerProfile['records'], score: number, lowerIsBetter = false) {
  const r = p.records[id] ?? emptyRecord();
  const better = r.plays === 0 || (lowerIsBetter ? score < r.best : score > r.best);
  return {
    profile: { ...p, records: { ...p.records, [id]: { best: better ? score : r.best, plays: r.plays + 1, last: score } } },
    newBest: better && r.plays > 0,
  };
}
