"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  andWhere,
  overlayLabel,
  YEAR_FIELD,
  yearWhere,
  type Mode,
  type Overlay,
} from "@/lib/riskConfig";
import { currentToken } from "@/lib/auth";
import {
  isDate,
  loadRows,
  loadSchema,
  type EditFeature,
  type LayerSchema,
} from "@/lib/editing";
import { editUrl } from "./EditPanel";
import Icon from "./Icon";
import styles from "./AttributeTable.module.css";

type Props = {
  mode: Mode;
  layer: Overlay;
  /** Same soum filter as the map (overlayWhere). */
  where: string;
  /** Bumped after an edit: rows are read again. */
  version: number;
  /** Year of the rows ("on" field). */
  year: number;
  selectedOid: number | null;
  onRow: (row: EditFeature, oid: number) => void;
};

const LIMIT = 500;
const MIN_H = 120;
const HEIGHT_KEY = "risknema.tableHeight";
const HIDDEN_KEY = "risknema.tableHidden";
const COLS_KEY = "risknema.tableCols";
/** Coordinate columns of point layers (not attribute fields). */
const LON = "__lon";
const LAT = "__lat";
/** Technical columns hidden until the user shows them (Багана). */
const DEFAULT_HIDDEN =
  /^(globalid|created_user|created_date|last_edited_user|last_edited_date|creator|creationdate|editor|editdate)$/i;

type Result = {
  key: string;
  schema: LayerSchema | null;
  rows: EditFeature[];
  total: number;
  error: string | null;
};

const cell = (v: unknown, date: boolean) =>
  v == null
    ? ""
    : date && typeof v === "number"
      ? new Date(v).toISOString().slice(0, 10)
      : typeof v === "number" && !Number.isInteger(v)
        ? String(Math.round(v * 1e6) / 1e6)
        : String(v);

/** Records of the edited layer under the map (newest first). */
export default function AttributeTable({
  mode,
  layer,
  where,
  version,
  year,
  selectedOid,
  onRow,
}: Props) {
  const url = editUrl(mode, layer);
  const key = `${url}|${where}|${version}|${year}`;
  const [result, setResult] = useState<Result | null>(null);
  const [query, setQuery] = useState("");
  // Height set by dragging the top edge (remembered in this browser).
  const [height, setHeight] = useState(() => {
    try {
      const h = Number(window.localStorage.getItem(HEIGHT_KEY));
      return h >= MIN_H ? h : 260;
    } catch {
      return 260;
    }
  });
  // Folded down to its header (remembered in this browser).
  const [hidden, setHidden] = useState(() => {
    try {
      return window.localStorage.getItem(HIDDEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleHidden = () => {
    const next = !hidden;
    setHidden(next);
    try {
      window.localStorage.setItem(HIDDEN_KEY, next ? "1" : "0");
    } catch {
      // Not remembered; it stays as chosen for this page.
    }
  };
  // Columns the user hid, per layer (remembered in this browser).
  const colsKey = `${COLS_KEY}:${url}`;
  const [colPrefs, setColPrefs] = useState<Record<string, string[]>>({});
  /** The user's own choice, or null to use the default (DEFAULT_HIDDEN). */
  const storedCols = useMemo(() => {
    if (colPrefs[colsKey]) return colPrefs[colsKey];
    try {
      const raw = window.localStorage.getItem(colsKey);
      return raw ? (JSON.parse(raw) as string[]) : null;
    } catch {
      return null;
    }
  }, [colPrefs, colsKey]);
  const setHiddenCols = (next: Set<string>) => {
    const list = [...next];
    setColPrefs((p) => ({ ...p, [colsKey]: list }));
    try {
      window.localStorage.setItem(colsKey, JSON.stringify(list));
    } catch {
      // Not remembered; the choice holds for this page.
    }
  };
  const [colsOpen, setColsOpen] = useState(false);
  const colsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!colsOpen) return;
    const close = (e: PointerEvent) => {
      if (!colsRef.current?.contains(e.target as Node)) setColsOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setColsOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [colsOpen]);
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const max = Math.max(MIN_H, window.innerHeight * 0.75);
    let last = startH;
    const move = (ev: PointerEvent) => {
      last = Math.round(Math.min(max, Math.max(MIN_H, startH + startY - ev.clientY)));
      setHeight(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        window.localStorage.setItem(HEIGHT_KEY, String(last));
      } catch {
        // Not remembered; the table still has its height for this page.
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  useEffect(() => {
    const token = currentToken();
    if (!token) return;
    let alive = true;
    (async () => {
      try {
        const schema = await loadSchema(url, token);
        const hasYear = schema.all.some((f) => f.name === YEAR_FIELD);
        const { rows, total } = await loadRows(
          url,
          token,
          schema,
          andWhere(where, yearWhere(year, hasYear)) || "1=1",
          LIMIT,
        );
        if (alive) setResult({ key, schema, rows, total, error: null });
      } catch (e) {
        if (alive)
          setResult({
            key,
            schema: null,
            rows: [],
            total: 0,
            error: e instanceof Error ? e.message : "Ачаалж чадсангүй.",
          });
      }
    })();
    return () => {
      alive = false;
    };
  }, [key, url, where, year]);

  const ready = result?.key === key ? result : null;
  const schema = ready?.schema ?? null;
  const filtered = useMemo(() => {
    const rows = ready?.rows ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      Object.values(r.attributes).some((v) => v != null && String(v).toLowerCase().includes(q)),
    );
  }, [ready, query]);

  const isPoint = layer.geometry === "point";
  const allColumns = schema?.all ?? [];
  const hiddenCols = new Set(
    storedCols ?? allColumns.filter((c) => DEFAULT_HIDDEN.test(c.name)).map((c) => c.name),
  );
  const toggleCol = (name: string) => {
    const next = new Set(hiddenCols);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setHiddenCols(next);
  };
  const columns = allColumns.filter((c) => !hiddenCols.has(c.name));
  const showLon = isPoint && !hiddenCols.has(LON);
  const showLat = isPoint && !hiddenCols.has(LAT);
  const choices = [
    ...(isPoint
      ? [
          { name: LON, alias: "Уртраг" },
          { name: LAT, alias: "Өргөрөг" },
        ]
      : []),
    ...allColumns.map((c) => ({ name: c.name, alias: c.alias })),
  ];
  const shownCount = choices.filter((c) => !hiddenCols.has(c.name)).length;

  return (
    <section
      className={styles.table}
      aria-label="Бүртгэлийн хүснэгт"
      style={{ height: hidden ? "auto" : height }}
    >
      {!hidden && (
        <div
          className={styles.resizer}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Хүснэгтийн өндөр"
          title="Чирж өндрийг өөрчилнө"
          onPointerDown={startResize}
          onDoubleClick={() => setHeight(260)}
        />
      )}
      <header className={styles.head} data-hidden={hidden || undefined}>
        <span className={styles.title}>
          Бүртгэлийн хүснэгт
          <small>
            {overlayLabel(layer)}
            {ready && !ready.error && ` · ${filtered.length} / ${ready.total}`}
          </small>
        </span>
        <label className={styles.search}>
          <Icon name="search" size={13} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Хайх…"
          />
        </label>
        {!hidden && choices.length > 0 && (
          <div className={styles.cols} ref={colsRef}>
            <button
              type="button"
              className={styles.colsButton}
              onClick={() => setColsOpen((o) => !o)}
              aria-expanded={colsOpen}
            >
              Багана
              <small>
                {shownCount}/{choices.length}
              </small>
            </button>
            {colsOpen && (
              <div className={styles.colsMenu}>
                <div className={styles.colsActions}>
                  <button type="button" onClick={() => setHiddenCols(new Set())}>
                    Бүгдийг харуулах
                  </button>
                  <button
                    type="button"
                    onClick={() => setHiddenCols(new Set(choices.map((c) => c.name)))}
                  >
                    Бүгдийг нуух
                  </button>
                </div>
                <ul>
                  {choices.map((c) => (
                    <li key={c.name}>
                      <label title={c.name}>
                        <input
                          type="checkbox"
                          checked={!hiddenCols.has(c.name)}
                          onChange={() => toggleCol(c.name)}
                        />
                        <span>{c.alias}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          className={styles.fold}
          onClick={toggleHidden}
          aria-expanded={!hidden}
          title={hidden ? "Хүснэгтийг нээх" : "Хүснэгтийг нуух"}
        >
          <Icon name="chevron" size={14} />
        </button>
      </header>
      {hidden ? null : !ready ? (
        <p className={styles.note}>Ачаалж байна…</p>
      ) : ready.error ? (
        <p className={styles.note}>{ready.error}</p>
      ) : (
        <div className={styles.scroll}>
          <table>
            <thead>
              <tr>
                {showLon && <th>Уртраг</th>}
                {showLat && <th>Өргөрөг</th>}
                {columns.map((c) => (
                  <th key={c.name} title={c.name}>
                    {c.alias}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const oid = Number(r.attributes[schema!.oid]);
                return (
                  <tr
                    key={oid}
                    aria-selected={oid === selectedOid}
                    onClick={() => onRow(r, oid)}
                  >
                    {showLon && <td>{r.point ? r.point.lon.toFixed(6) : ""}</td>}
                    {showLat && <td>{r.point ? r.point.lat.toFixed(6) : ""}</td>}
                    {columns.map((c) => (
                      <td key={c.name}>{cell(r.attributes[c.name], isDate(c))}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {ready.total > LIMIT && (
            <p className={styles.note}>
              Сүүлийн {LIMIT} бүртгэлийг харуулж байна. Аймаг эсвэл сумаар шүүж
              нарийсгана уу.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
