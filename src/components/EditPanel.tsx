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
  const [copyYear, setCopyYear] = useState<number | null>(null);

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

  // Class fields filled from their score (wf_soum -> wf_soumcl).
  const [autoFilled, setAutoFilled] = useState<Set<string>>(new Set());
  const change = (f: EditField, text: string) => {
    const next: Values = { [f.name]: text };
    const target = scoreClassField(f.name);
    const classField = target ? byName.get(target) : undefined;
    let auto: string | null = null;
    if (classField && text.trim()) {
      const c = classFromScore(Number(text.replace(",", ".")));
      const v = c == null ? undefined : classValue(classField, initial[classField.name] ?? "", c);
      if (v != null) {
        next[classField.name] = v;
        auto = classField.name;
      }
    }
    setValues((cur) => ({ ...cur, ...next }));
    setAutoFilled((cur) => {
      const s = new Set(cur);
      s.delete(f.name);
      if (auto) s.add(auto);
      return s;
    });
  };

  const hasYearField = byName.has(YEAR_FIELD);
  const rowYear = Number(initial[YEAR_FIELD]) || BASE_YEAR;
  // Years to copy to: those in the data plus the one before the oldest.
  const copyYears = [...new Set([...years, Math.min(...years) - 1])]
    .filter((y) => y !== rowYear)
    .sort((a, b) => b - a);
  const copyTarget =
    copyYear != null && copyYears.includes(copyYear) ? copyYear : copyYears[0];

  /** Copy this object as a row of `y` (or open it if it already exists). */
  const copyTo = async (y: number) => {
    const token = currentToken();
    if (!token || !schema) return;
    setError(null);
    setCopying(true);
    try {
      // The same object in another year: same facility id (when there is one).
      const key = byName.has("facilityid") && initial.facilityid ? "facilityid" : null;
      if (key) {
        const value = Number(initial[key]) || `'${initial[key].replace(/'/g, "''")}'`;
        // The current year also counts rows without a year.
        const ids = await findIds(url, token, andWhere(`${key} = ${value}`, yearWhere(y, true)));
        if (ids.length) {
          onYear(y);
          onTarget({ oid: ids[0] });
          return;
        }
      }
      const oid = await copyFeature(url, token, schema, target.oid, { [YEAR_FIELD]: y });
      onSaved();
      onYear(y);
      if (oid != null) onTarget({ oid });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Мөр нэмж чадсангүй.");
    } finally {
      setCopying(false);
    }
  };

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
      setBusy(true);
      await updateFeature(url, token, { attributes });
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

  const dirty = Object.keys(values).some((k) => values[k] !== initial[k]);

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className={styles.titleRow}>
        <span className={styles.kicker}>
          {overlayLabel(layer)} · #{target.oid}
        </span>
        <h3>{title}</h3>
      </div>

      <div className={styles.body}>


        {/* The row's year; other years are copies of the object. */}
        <div className={styles.years}>
          <span>Он</span>
          <b>{rowYear}</b>
          {hasYearField ? (
            <span className={styles.copy}>
              <select
                value={copyTarget}
                onChange={(e) => setCopyYear(Number(e.target.value))}
                aria-label="Аль оны мөр нэмэх"
              >
                {copyYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={copying || busy}
                onClick={() => void copyTo(copyTarget)}
                title={`Энэ объектын ${copyTarget} оны мөрийг үүсгэж (эсвэл нээж), утгыг нь засна`}
              >
                <Icon name="plus" size={13} />
                оны мөр нэмэх
              </button>
            </span>
          ) : (
            <small>Давхаргад «on» (он) талбар нэмэгдээгүй байна.</small>
          )}
        </div>

        {sections.map(({ id, fields }) => (
          <details
            key={id || "general"}
            className={styles.section}
            open={id === "" || id === hazard}
          >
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
                  auto={autoFilled.has(f.name)}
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
  auto,
  onChange,
}: {
  field: EditField;
  value: string;
  initial: string;
  auto: boolean;
  onChange: (text: string) => void;
}) {
  let control: React.ReactNode;
  if (isClassField(f)) {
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
        {auto && <em> · онооноос</em>}
      </span>
      {control}
    </label>
  );
}

