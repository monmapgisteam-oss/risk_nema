import { fieldLabel, isFormHidden } from "./fieldLabels";
import { fieldSection, isClassField } from "./classFields";

/** A field of a map layer, as much as the popup needs. */
type LayerField = {
  name: string;
  alias?: string | null;
  type: string;
  domain?: { type: string; codedValues?: { code: string | number; name: string }[] } | null;
};

export type PopupRow = { label: string; value: string };

/** Map layers name field types "string", "small-integer" …; REST uses esriFieldType*. */
const ESRI_TYPE: Record<string, string> = {
  string: "esriFieldTypeString",
  "small-integer": "esriFieldTypeSmallInteger",
  integer: "esriFieldTypeInteger",
  "big-integer": "esriFieldTypeBigInteger",
  double: "esriFieldTypeDouble",
  single: "esriFieldTypeSingle",
  date: "esriFieldTypeDate",
  "date-only": "esriFieldTypeDateOnly",
};
const esriType = (t: string) => ESRI_TYPE[t] ?? t;
/** Who created or last edited the row, and when. */
const TRACKING =
  /^(created_user|created_date|last_edited_user|last_edited_date|creator|creationdate|editor|editdate|creation_d)$/i;

const AIMAG = ["aimag_name", "aimagname", "aimag_na", "aimag"];
const SOUM = ["soum_name", "soum_name_", "soumname", "soum_nam"];

const text = (f: LayerField, v: unknown): string | null => {
  if (v == null) return null;
  const coded = f.domain?.type === "codedValue"
    ? f.domain.codedValues?.find((c) => String(c.code) === String(v))
    : undefined;
  if (coded) return coded.name;
  if (esriType(f.type) === "esriFieldTypeDate" && typeof v === "number")
    return new Date(v).toISOString().slice(0, 10);
  if (typeof v === "number") {
    // 0 marks a value nobody filled in (build year 0, floors 0 …).
    if (v === 0) return null;
    // Plain digits: years and numbers (1985, 105) read wrong with separators.
    return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(7)));
  }
  const s = String(v).trim();
  return s ? s : null;
};

/**
 * General information of one object for the map popup: its aimag and
 * soum, then the fields of the form's "Ерөнхий мэдээлэл" section (no keys,
 * codes, measures or assessment classes). Empty values are left out.
 */
export function popupRows(
  fields: LayerField[],
  attrs: Record<string, unknown>,
  nameField: string,
): PopupRow[] {
  const byName = new Map(fields.map((f) => [f.name, f]));
  const rows: PopupRow[] = [];
  const place = (names: string[], label: string) => {
    const f = names.map((n) => byName.get(n)).find((x) => x && text(x, attrs[x.name]));
    if (f) rows.push({ label, value: text(f, attrs[f.name])! });
  };
  place(AIMAG, "Аймаг");
  place(SOUM, "Сум");
  for (const f of fields) {
    if (
      f.name === nameField ||
      TRACKING.test(f.name) ||
      isFormHidden(f.name) ||
      fieldSection(f.name) !== ""
    )
      continue;
    // Assessment classes are in the detail panel, not here.
    if (isClassField({ name: f.name, type: esriType(f.type), alias: "", nullable: true, codes: null }))
      continue;
    const label = fieldLabel(f.name, f.alias ?? undefined);
    // Numbers and codes (Барилгын дугаар, Төрлийн код …) mean nothing to a reader.
    if (/дугаар|код|(^|[^a-z])id([^a-z]|$)/i.test(label)) continue;
    const value = text(f, attrs[f.name]);
    if (value) rows.push({ label, value });
  }
  return rows;
}
