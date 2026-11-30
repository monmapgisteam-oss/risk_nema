"use client";

import { useEffect, useMemo, useState } from "react";
import {
  andWhere,
  yearWhere,
  BASE_YEAR,
  YEAR_FIELD,
  OVERLAY_EDIT_SERVICE,
  overlayLabel,
  type Mode,
  type Overlay,
} from "@/lib/riskConfig";
import { currentToken } from "@/lib/auth";
import {
  copyFeature,
  findIds,
  isDate,
  isNumeric,
  loadFeature,
  loadSchema,
  pointGeometry,
  updateFeature,
  type EditField,
  type LayerSchema,
} from "@/lib/editing";
import {
  classFromScore,
  classOf,
  classOptions,
  classValue,
  fieldSection,
  isClassField,
  scoreClassField,
  sectionLabel,
  sectionOrder,
} from "@/lib/classFields";
import { isFormHidden } from "@/lib/fieldLabels";
import {
  cancelMapPick,
  clearMapPick,
  startMapPick,
  useMapPick,
  type LonLat,
} from "@/lib/mapPick";
import { overlayLegendSvg } from "@/lib/mapSymbols";
import Icon from "./Icon";
import styles from "./EditPanel.module.css";

/** The object in the form (objects are edited, never added or removed). */
export type EditTarget = null | { oid: number };

type Props = {
  mode: Mode;
  /** Chosen hazard: its section of the form opens first. */
  hazard: string;
  /** Year shown on the map; "Мөр нэмэх" copies a row to another year. */
  year: number;
  /** Years present in the data (newest first). */
  years: number[];
  onYear: (year: number) => void;
  /** Object layers on the map (the ones that can be edited). */
  layers: Overlay[];
  layer: Overlay | null;
  onLayer: (id: string) => void;
  target: EditTarget;
  onTarget: (t: EditTarget) => void;
  /** After a save. */
  onSaved: () => void;
};

export const editUrl = (mode: Mode, o: Overlay) =>
  `${OVERLAY_EDIT_SERVICE[mode]}/${o.layerId}`;

/** Right-hand panel in "Өгөгдөл засах" mode: the attribute form. */
export default function EditPanel(props: Props) {
  const { mode, layers, layer, onLayer, target, onTarget } = props;

  return (
    <aside className={styles.panel} aria-label="Өгөгдөл засах">
      <header className={styles.head}>
        <span className={styles.eyebrow}>
          <Icon name="pencil" size={12} />
          Өгөгдөл засах
        </span>
        {layers.length > 1 && (
          <label className={styles.layerSelect}>
            <span>Давхарга</span>
            <select
              value={layer?.id ?? ""}
              onChange={(e) => {
                onLayer(e.target.value);
                onTarget(null);
              }}
            >
              {layers.map((o) => (
                <option key={o.id} value={o.id}>
                  {overlayLabel(o)}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {!layer ? (
        <p className={styles.empty}>
          Засах объектын давхаргаа зүүн самбарын «Объектын давхарга»-аас
          асаана уу.
        </p>
      ) : !target ? (
        <div className={styles.empty}>
          <p>
            <strong>{overlayLabel(layer)}</strong>: газрын зураг дээрх объект
            эсвэл доорх хүснэгтийн мөрийг сонгоно уу.
          </p>
        </div>
      ) : (
        <FeatureForm
          key={`${mode}:${layer.id}:${target.oid}`}
          {...props}
          layer={layer}
          target={target}
        />
      )}
    </aside>
  );
}

type Values = Record<string, string>;

const pad = (n: number) => String(n).padStart(2, "0");
function toText(f: EditField, v: unknown): string {
  if (v == null) return "";
  if (isDate(f) && typeof v === "number") {
    const d = new Date(v);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  // Single-precision noise (1.16700006) is shown rounded.
  if (typeof v === "number" && !Number.isInteger(v)) return String(Number(v.toPrecision(7)));
  return String(v);
}

/** Text from the form -> value for the server; throws a readable message. */
function fromText(f: EditField, text: string): unknown {
  const t = text.trim();
  if (!t) {
    if (!f.nullable) throw new Error(`«${f.alias}» талбарыг бөглөнө үү.`);
    return null;
  }
  if (isDate(f)) {
    const ms = Date.parse(t);
    if (Number.isNaN(ms)) throw new Error(`«${f.alias}»: огноо буруу.`);
    return ms;
  }
  if (isNumeric(f)) {
    const n = Number(t.replace(",", "."));
    if (!Number.isFinite(n)) throw new Error(`«${f.alias}»: тоо оруулна уу.`);
    if (f.type !== "esriFieldTypeDouble" && f.type !== "esriFieldTypeSingle" && !Number.isInteger(n))
      throw new Error(`«${f.alias}»: бүхэл тоо оруулна уу.`);
    return n;
  }
  return t;
}

function FeatureForm({
  mode,
  hazard,
  years,
  onYear,
  layer,
  target,
  onTarget,
  onSaved,
}: Props & { layer: Overlay; target: NonNullable<EditTarget> }) {
  const url = editUrl(mode, layer);
  const [schema, setSchema] = useState<LayerSchema | null>(null);
  const [values, setValues] = useState<Values>({});
  const [initial, setInitial] = useState<Values>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [copying, setCopying] = useState(false);
  // Year picked in the form that has no row yet: the form holds a new row
  // for it (starting from this row's values) until it is saved.
  const [draftYear, setDraftYear] = useState<number | null>(null);
  const [addedYears, setAddedYears] = useState<number[]>([]);
  const [newYear, setNewYear] = useState<string | null>(null);
  // Saved location of a point object, and a new one picked on the map.
  const [point, setPoint] = useState<LonLat | null>(null);
  const pick = useMapPick();
  const moved = pick.point;
  // A picked location belongs to this form only.
  useEffect(() => clearMapPick, []);

  useEffect(() => {
    const token = currentToken();
    if (!token) return;
    let alive = true;
    (async () => {
      try {
        const s = await loadSchema(url, token);
        if (!alive) return;
        const f = await loadFeature(url, token, s, target.oid);
        if (!alive) return;
        if (!f) throw new Error("Объект олдсонгүй.");
        const start: Values = {};
        for (const fl of s.all) start[fl.name] = toText(fl, f.attributes[fl.name]);
        setSchema(s);
        setPoint(f.point ?? null);
        setValues(start);
        setInitial(start);
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : "Ачаалж чадсангүй.");
      }
    })();
    return () => {
      alive = false;
    };
    // Loaded once per form (the form is keyed by layer + object).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = useMemo(() => schema?.fields ?? [], [schema]);
  const byName = useMemo(
    () => new Map((schema?.all ?? []).map((f) => [f.name, f])),
    [schema],
  );

  // Fields grouped: general information first, then one section per hazard.
  const sections = useMemo(() => {
    const groups = new Map<string, EditField[]>();
    for (const f of shown) {
      const id = fieldSection(f.name);
      groups.set(id, [...(groups.get(id) ?? []), f]);
    }
    return [...groups]
      .map(([id, fields]) => ({ id, fields }))
      .sort((a, b) => sectionOrder(a.id) - sectionOrder(b.id));
  }, [shown]);

  // Class fields follow their score (wf_soum -> wf_soumcl).
  const change = (f: EditField, text: string) => {
    const next: Values = { [f.name]: text };
    const target = scoreClassField(f.name);
    const classField = target ? byName.get(target) : undefined;
    if (classField) {
      // The class always follows the score (empty score -> empty class).
      const c = text.trim() ? classFromScore(Number(text.replace(",", "."))) : null;
      next[classField.name] =
        c == null ? "" : (classValue(classField, initial[classField.name] ?? "", c) ?? "");
    }
    setValues((cur) => ({ ...cur, ...next }));
  };

  const hasYearField = byName.has(YEAR_FIELD);
  const rowYear = Number(initial[YEAR_FIELD]) || BASE_YEAR;
  // Year tabs: years in the data, plus years added here ("+ Он нэмэх").
  const yearTabs = [...new Set([...years, rowYear, ...addedYears])].sort(
    (a, b) => b - a,
  );
  const shownYear = draftYear ?? rowYear;

  /** "+ Он нэмэх": a new year tab, chosen at once (its form starts empty). */
  const addYear = () => {
    const y = Number(newYear);
    if (!Number.isInteger(y) || y < 1900 || y > 2200) return;
    setNewYear(null);
    if (!yearTabs.includes(y)) setAddedYears((cur) => [...cur, y]);
    void pickYear(y);
  };

  /** The same object's key, to find its rows of other years. */
  const keyField = ["facilityid", "soum_code", "soumid", "rd_sec_id", "site_id"].find(
    (k) => byName.has(k) && initial[k],
  );

  /** Show year `y`: open its row, or start a new one from this row. */
  const pickYear = async (y: number) => {
    if (y === shownYear) return;
    if (y === rowYear) {
      setDraftYear(null);
      setValues(initial);
      return;
    }
    const token = currentToken();
    if (!token || !schema) return;
    setError(null);
    setSaved(false);
    setCopying(true);
    try {
      if (keyField) {
        const raw = initial[keyField];
        const value = Number.isFinite(Number(raw)) ? Number(raw) : `'${raw.replace(/'/g, "''")}'`;
        const ids = await findIds(
          url,
          token,
          andWhere(`${keyField} = ${value}`, yearWhere(y, true)),
        );
        if (ids.length) {
          onYear(y);
          onTarget({ oid: ids[0] });
          return;
        }
      }
      // A year without a row starts empty: the assessment fields are blank,
      // the object's general information (name, type …) stays.
      setValues(
        Object.fromEntries(
          Object.entries(initial).map(([k, v]) => {
            const f = byName.get(k);
            return [k, f && fieldSection(k) !== "" && !isFormHidden(k) ? "" : v];
          }),
        ),
      );
      setDraftYear(y);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Оны мэдээллийг уншиж чадсангүй.");
    } finally {
      setCopying(false);
    }
  };

  /** Class fields computed from a score in the form (wf_soumcl <- wf_soum). */
  const isDerived = (name: string) =>
    /_soumcl$/.test(name) && byName.has(name.replace(/cl$/, ""));

  const title = values[layer.nameField] || `#${target.oid}`;

  const save = async () => {
    const token = currentToken();
    if (!token || !schema) {
      setError("Нэвтрэлтийн хугацаа дууссан. Дахин нэвтэрнэ үү.");
      return;
    }
    setError(null);
    setSaved(false);
    try {
      // Only the changed fields are sent.
      const attributes: Record<string, unknown> = { [schema.oid]: target.oid };
      for (const [name, text] of Object.entries(values)) {
        const f = byName.get(name);
        if (f && text !== initial[name]) attributes[name] = fromText(f, text ?? "");
      }
      const geometry = moved ? pointGeometry(moved, schema.wkid) : undefined;
      setBusy(true);
      if (draftYear != null) {
        // New row of draftYear: this object's data with the form's values.
        delete attributes[schema.oid];
        const oid = await copyFeature(url, token, schema, target.oid, {
          ...attributes,
          [YEAR_FIELD]: draftYear,
        }, geometry);
        onSaved();
        onYear(draftYear);
        if (oid != null) onTarget({ oid });
        return;
      }
      await updateFeature(url, token, { attributes, geometry });
      if (moved) {
        setPoint(moved);
        clearMapPick();
      }
      setInitial(values);
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Хадгалж чадсангүй.");
    } finally {
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <div className={styles.empty}>
        <p className={styles.error}>{loadError}</p>
        <button type="button" onClick={() => onTarget(null)}>
          Буцах
        </button>
      </div>
    );
  if (!schema) return <p className={styles.empty}>Ачаалж байна…</p>;

  const dirty =
    draftYear != null ||
    moved != null ||
    Object.keys(values).some((k) => values[k] !== initial[k]);
  const isPoint = schema.geometryType === "esriGeometryPoint";
  const shownPoint = moved ?? point;

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className={styles.titleRow}>
        {/* Same symbol as the layer on the map. */}
        <span className={styles.titleIcon}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={overlayLegendSvg(layer)} alt="" width={26} height={26} />
        </span>
        <div className={styles.titleText}>
          <h3 title={title}>{title}</h3>
          <span className={styles.titleMeta}>
            <span>{overlayLabel(layer)}</span>
            <span>#{target.oid}</span>
          </span>
        </div>
      </div>

      <div className={styles.body}>


        {/* Year tabs: each year is its own row of the object. */}
        {hasYearField ? (
          <fieldset className={styles.location}>
            <legend>
              <Icon name="calendar" size={13} />
              Он
            </legend>
            <div className={styles.yearRow}>
              <select
                className={styles.yearSelect}
                aria-label="Он"
                value={shownYear}
                disabled={copying || busy}
                onChange={(e) => void pickYear(Number(e.target.value))}
              >
                {yearTabs.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              {newYear == null ? (
                <button
                  type="button"
                  className={styles.placePoint}
                  onClick={() => setNewYear("")}
                >
                  <Icon name="plus" size={14} />
                  Он нэмэх
                </button>
              ) : (
                <span className={styles.newYear}>
                  <input
                    autoFocus
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Он"
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value.replace(/\D/g, ""))}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setNewYear(null);
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addYear();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={styles.placePoint}
                    onClick={addYear}
                    disabled={newYear.length !== 4}
                  >
                    Нэмэх
                  </button>
                </span>
              )}
            </div>
          </fieldset>
        ) : (
          <p className={styles.note}>Давхаргад «on_» (он) талбар нэмэгдээгүй байна.</p>
        )}
        {draftYear != null && (
          <p className={styles.note}>
            {draftYear} оны мэдээлэл хараахан алга.
          </p>
        )}

        {isPoint && (
          <fieldset className={styles.location}>
            <legend>
              <Icon name="crosshair" size={13} />
              Байршил
            </legend>
            <div className={styles.grid}>
              <label>
                <span>Уртраг</span>
                <input readOnly value={shownPoint ? shownPoint.lon.toFixed(6) : ""} data-moved={moved ? "" : undefined} />
              </label>
              <label>
                <span>Өргөрөг</span>
                <input readOnly value={shownPoint ? shownPoint.lat.toFixed(6) : ""} data-moved={moved ? "" : undefined} />
              </label>
            </div>
            <button
              type="button"
              className={styles.placePoint}
              aria-pressed={pick.active}
              onClick={pick.active ? cancelMapPick : startMapPick}
            >
              <Icon name="crosshair" size={14} />
              {pick.active ? "Газрын зураг дээр товшино уу…" : "Зураг дээр товшиж цэг тавина"}
            </button>
            {moved && !pick.active && (
              <button type="button" className={styles.linkButton} onClick={clearMapPick}>
                Байршлыг буцаах
              </button>
            )}
          </fieldset>
        )}

        {sections.map(({ id, fields }) => (
          <details key={id || "general"} className={styles.section} open={id === "" || id === hazard}>
              <summary>
                {sectionLabel(id)}
                <span>{fields.length}</span>
              </summary>
              <div className={styles.grid}>
                {fields.map((f) => (
                  <FieldInput
                    key={f.name}
                    field={f}
                    value={values[f.name] ?? ""}
                    initial={initial[f.name] ?? ""}
                    derived={isDerived(f.name)}
                    onChange={(text) => change(f, text)}
                  />
                ))}
              </div>
            </details>
        ))}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {saved && !error && (
        <p className={styles.ok} role="status">
          <Icon name="check" size={13} /> Хадгалагдлаа.
        </p>
      )}

      <footer className={styles.foot}>
        <button type="button" onClick={() => onTarget(null)}>
          Хаах
        </button>
        <button type="submit" className={styles.primary} disabled={busy || !dirty}>
          <Icon name="check" size={14} />
          {busy ? "Хадгалж байна…" : "Хадгалах"}
        </button>
      </footer>
    </form>
  );
}

/** One field: class list, coded list, date or text/number input. */
function FieldInput({
  field: f,
  value,
  initial,
  derived,
  onChange,
}: {
  field: EditField;
  value: string;
  initial: string;
  /** Computed from a score: shown, not edited. */
  derived: boolean;
  onChange: (text: string) => void;
}) {
  let control: React.ReactNode;
  if (derived) {
    const c = classOf(value);
    const label =
      c == null ? "—" : (classOptions(f, initial || value).find((o) => classOf(o.value) === c)?.label ?? value);
    control = (
      <output className={styles.derived} data-class={c ?? undefined}>
        {label}
      </output>
    );
  } else if (isClassField(f)) {
    const options = classOptions(f, initial);
    // Keep an odd stored value selectable rather than losing it.
    const known = !value || options.some((o) => o.value === value);
    control = (
      <select value={value} onChange={(e) => onChange(e.target.value)} data-class={classOf(value) ?? undefined}>
        <option value="">—</option>
        {!known && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else if (f.codes) {
    control = (
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {f.codes.map((c) => (
          <option key={String(c.code)} value={String(c.code)}>
            {c.name}
          </option>
        ))}
      </select>
    );
  } else {
    control = (
      <input
        type={isDate(f) ? "date" : "text"}
        inputMode={isNumeric(f) ? "decimal" : undefined}
        maxLength={f.type === "esriFieldTypeString" ? f.length : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <label title={f.name}>
      <span>
        {f.alias}
        {!f.nullable && <b aria-hidden="true"> *</b>}
      </span>
      {control}
    </label>
  );
}

