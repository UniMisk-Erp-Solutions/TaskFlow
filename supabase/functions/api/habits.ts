// Pure rules for the personal habit tracker (no database, no network), shared by the API and the tests.

export const HABIT_LIMIT = 50;
/** How far back a check-in can be ticked or unticked. */
export const HABIT_HISTORY_DAYS = 366;

/** check = done or not · count = an amount against a daily goal · mood = a 1–5 scale shown as emoji. */
export const HABIT_KINDS = ["check", "count", "mood"] as const;
export type HabitKind = typeof HABIT_KINDS[number];
/** Colour names the browser turns into its palette. */
export const HABIT_COLORS = ["terracotta", "ocean", "sage", "mustard", "plum", "rose", "teal", "ink"] as const;
export const MOOD_MAX = 5;
const COUNT_MAX = 100_000;

export type HabitInput = {
  name: string; icon: string; category: string; catalog_key: string | null;
  kind: HabitKind; unit: string; goal: number; color: string;
};

export function parseHabitInput(body: unknown): { fields: HabitInput } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return { error: "Give the habit a name." };
  if (name.length > 60) return { error: "Habit names must be 60 characters or fewer." };

  const icon = typeof b.icon === "string" && b.icon.trim() ? b.icon.trim() : "✅";
  // Emoji can be several joined code points (👨‍👩‍👧 is five), so allow a few, but no letters or digits.
  if ([...icon].length > 8 || /[\p{L}\p{N}]/u.test(icon)) return { error: "The icon must be a single emoji." };

  const category = typeof b.category === "string" && b.category.trim() ? b.category.trim() : "Custom";
  if (category.length > 30) return { error: "Category names must be 30 characters or fewer." };

  let catalog_key: string | null = null;
  if (b.catalog_key != null && b.catalog_key !== "") {
    if (typeof b.catalog_key !== "string" || !/^[a-z0-9-]{1,40}$/.test(b.catalog_key)) {
      return { error: "Unknown suggested habit." };
    }
    catalog_key = b.catalog_key;
  }

  const kind: HabitKind = (HABIT_KINDS as readonly string[]).includes(String(b.kind)) ? b.kind as HabitKind : "check";
  let goal = 1;
  let unit = "";
  if (kind === "mood") goal = MOOD_MAX;
  if (kind === "count") {
    goal = Number(b.goal);
    if (!Number.isInteger(goal) || goal < 1 || goal > 10_000) return { error: "Set a daily goal between 1 and 10,000." };
    unit = typeof b.unit === "string" && b.unit.trim() ? b.unit.trim().replace(/\s+/g, " ") : "times";
    if (unit.length > 16) return { error: "Units must be 16 characters or fewer." };
  }
  const color = (HABIT_COLORS as readonly string[]).includes(String(b.color)) ? String(b.color) : "terracotta";
  return { fields: { name, icon, category, catalog_key, kind, unit, goal, color } };
}

/** The amount logged for a day. 0 clears the day. Yes/no habits take 0 or 1, moods 0–5, amounts up to 100,000. */
export function parseCheckinValue(kind: HabitKind, raw: unknown): { value: number } | { error: string } {
  const value = raw === undefined || raw === null ? 1 : Number(raw);
  if (!Number.isInteger(value) || value < 0) return { error: "Log a whole number." };
  const max = kind === "check" ? 1 : kind === "mood" ? MOOD_MAX : COUNT_MAX;
  if (value > max) return { error: kind === "mood" ? "Pick a mood from 1 to 5." : `The most you can log is ${max.toLocaleString("en")}.` };
  return { value };
}

/** A check-in day must be a real YYYY-MM-DD date, not more than a day ahead of the server (time zones) and not too old. */
export function checkinDayError(day: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Use a date like 2026-12-24.";
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== day) return "That is not a real date.";
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const DAY = 86_400_000;
  if (t > today + DAY) return "You cannot tick a habit for a future day.";
  if (t < today - HABIT_HISTORY_DAYS * DAY) return "That day is too far back.";
  return null;
}

export const HIERARCHIES = ["admin_manager_employee", "admin_employee"] as const;
export type Hierarchy = typeof HIERARCHIES[number];

export function parseHierarchy(value: unknown): Hierarchy | null {
  return (HIERARCHIES as readonly string[]).includes(String(value)) ? (value as Hierarchy) : null;
}
