import { CLASS_LABELS } from "./riskConfig";
import type { EditField } from "./editing";

/**
 * 1–5 class fields of the object layers and how their values are written.
 * Integer fields hold 0–5; text fields hold "3. Moderate" or "Moderate".
 */
const EN: Record<number, string> = {
  1: "Very Low",
  2: "Low",
  3: "Moderate",
  4: "High",
  5: "Very High",
};
const BY_EN: Record<string, number> = {
  "very low": 1,
  verylow: 1,
  low: 2,
  moderate: 3,
  high: 4,
  "very high": 5,
  veryhigh: 5,
};

// Per-hazard classes, plus the multi-hazard and physical index classes
// (text fields such as `cvi`, `pvi`, `mhei` hold "3. Moderate"; a numeric
// `mhei` is an index and stays a number).
const CLASS_NAME =
  /^([a-z]+_(soumcl|cvi|expcl|expclas|el345|vl45|evi|[a-z]+_el)|cvi_[a-z]+|cvi|cvi_mhei|mhei|mhei_el345|mhei_expcl|pvi\w*)$/;

export function isClassField(f: EditField) {
  return (
    CLASS_NAME.test(f.name) &&
    (f.type === "esriFieldTypeString" ||
      f.type === "esriFieldTypeSmallInteger" ||
      f.type === "esriFieldTypeInteger")
  );
}

/** Class (0–5) of a stored value, or null. */
export function classOf(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const n = Number(t.slice(0, 1));
  if (/^\d/.test(t) && Number.isInteger(n)) return n;
  return BY_EN[t] ?? null;
}

export type ClassOption = { value: string; label: string };

/**
 * Choices of a class field, written in the same form as `current` (the
 * stored value), so the layer keeps one consistent format.
 */
export function classOptions(f: EditField, current: string): ClassOption[] {
  const zero = /_el$|soumcl$/.test(f.name);
  const levels = zero ? [1, 2, 3, 4, 5, 0] : [1, 2, 3, 4, 5];
  const numeric = f.type !== "esriFieldTypeString";
  const plain = !numeric && current.trim() !== "" && !/^\d/.test(current.trim());
  const compact = plain && /^(VeryHigh|VeryLow)$/.test(current.trim());
  return levels
    .filter((c) => numeric || c > 0)
    .map((c) => ({
      value: numeric
        ? String(c)
        : plain
          ? compact
            ? EN[c].replace(" ", "")
            : EN[c]
          : `${c}. ${EN[c]}`,
      label: `${c ? `${c} · ` : ""}${CLASS_LABELS[c]}`,
    }));
}

/** Option value of class `c` for a field, in the field's own format. */
export function classValue(f: EditField, current: string, c: number) {
  return classOptions(f, current).find((o) => classOf(o.value) === c)?.value;
}

/** Score field -> its class field (`wf_soum` -> `wf_soumcl`). */
export const scoreClassField = (name: string) =>
  /_soum$/.test(name) ? `${name}cl` : null;

/** Class of a 1–5 score: nearest whole number (2.5 -> 3); 0 stays 0. */
export function classFromScore(score: number): number | null {
  if (!Number.isFinite(score)) return null;
  if (score === 0) return 0;
  return Math.min(5, Math.max(1, Math.floor(score + 0.5)));
}

const HAZARDS: Record<string, string> = {
  eq: "Газар хөдлөлт",
  ds: "Шороон шуурга",
  ws: "Салхин шуурга",
  ss: "Цасан шуурга",
  dr: "Ган",
  dz: "Зуд",
  fl: "Үер",
  wf: "Ой, хээрийн гал түймэр",
  zd: "Зооноз",
  lt: "Аянга",
  mh: "Олон аюул",
  all: "Нэгдсэн",
};
const HAZARD_ORDER = Object.keys(HAZARDS);

/** Form section of a field: a hazard, or "" for general information. */
export function fieldSection(name: string) {
  const cvi = /^cvi_([a-z]+)$/.exec(name);
  if (cvi && HAZARDS[cvi[1]]) return cvi[1];
  if (/^mhei/.test(name)) return "mh";
  const m = /^([a-z]+)_/.exec(name);
  return m && HAZARDS[m[1]] ? m[1] : "";
}
export const sectionLabel = (id: string) => HAZARDS[id] ?? "Ерөнхий мэдээлэл";
export const sectionOrder = (id: string) =>
  id ? HAZARD_ORDER.indexOf(id) + 1 : 0;
