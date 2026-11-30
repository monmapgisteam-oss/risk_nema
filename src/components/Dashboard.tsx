"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  overlayAssessed,
  overlayLabel,
  overlayWhere,
  SERVER_URL,
  BASE_YEAR,
  panelOverlays,
  CLASS_LABELS,
  DEFAULT_FILTERS,
  HAZARD_VARIANTS,
  ELEMENTS,
  OVERLAYS,
  OVERLAY_SERVICE,
  SOUM_LAYER_URL,
  applyFilters,
  classField,
  elementCombos,
  MODES,
  hazardLabel,
  soumOfPicked,
  type Filters,
  type Picked,
  type SoumRow,
} from "@/lib/riskConfig";
import FilterPanel from "./FilterPanel";
import ResultPanel from "./ResultPanel";
import RiskMap from "./RiskMap";
import SoumPicker from "./SoumPicker";
import PanelResizer from "./PanelResizer";
import styles from "./Dashboard.module.css";
import Icon from "./Icon";
import ClassPicker from "./ClassPicker";
import DisabledHint from "./DisabledHint";
import { useObjectDistribution } from "./useObjectDistribution";
import type { ObjectBucket } from "@/lib/objectClass";
import DashboardDrawer from "./DashboardDrawer";
import EditPanel, { type EditTarget } from "./EditPanel";
import AttributeTable from "./AttributeTable";
import { tokenParam, useAuth } from "@/lib/auth";
import HazardStats from "./HazardStats";
import { aimagRanking } from "@/lib/stats";
import { loadYears } from "@/lib/years";

const ROWS_URL = `${SOUM_LAYER_URL}/query?where=1%3D1&outFields=*&returnGeometry=false&f=json`;

/** The app opens on the hazard view, which needs a single hazard. */
const START_FILTERS: Filters = { ...DEFAULT_FILTERS, hazard: "wf" };

const NO_OVERLAYS: string[] = [];

export default function Dashboard() {
  // Rendered client-only (ssr:false), so the header slot already exists.
  const [headerSlot] = useState(() =>
    typeof document === "undefined"
      ? null
      : document.getElementById("header-slot"),
  );
  // Side panel widths in px; null = layout default.
  const [panelW, setPanelW] = useState<{
    left: number | null;
    right: number | null;
  }>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("panelWidths") ?? "null");
      if (v && typeof v === "object")
        return { left: v.left ?? null, right: v.right ?? null };
    } catch {}
    return { left: null, right: null };
  });
  const resizePanel = (side: "left" | "right", w: number | null) =>
    setPanelW((cur) => {
      const next = { ...cur, [side]: w };
      try {
        localStorage.setItem("panelWidths", JSON.stringify(next));
      } catch {}
      return next;
    });
  const [rows, setRows] = useState<SoumRow[]>([]);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState<Filters>(START_FILTERS);
  const [filterResetKey, setFilterResetKey] = useState(0);
  const [overlays, setOverlayIds] = useState<string[]>([]);
  // "Аюул": show the hazard zoning of the chosen hazard instead of V/E.
  const [hazardViewChoice, setHazardView] = useState(true);
  // Signed-in users can switch on "Өгөгдөл засах" (object layers only).
  const { editing, session } = useAuth();

  // Signed-in token for the object layers drawn by the map (FeatureLayer).
  useEffect(() => {
    let alive = true;
    import("@arcgis/core/identity/IdentityManager")
      .then(({ default: im }) => {
        if (!alive) return;
        im.destroyCredentials();
        if (session)
          im.registerToken({
            server: SERVER_URL,
            token: session.token,
            expires: session.expires,
            userId: session.username,
            ssl: true,
          });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [session]);

  // Object layers shared with the organization only need a sign-in; until
  // then they stay off (no ArcGIS sign-in pop-up).
  const [objectsPublic, setObjectsPublic] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`${OVERLAY_SERVICE.e}?f=json`)
      .then((r) => r.json())
      .then((d) => alive && setObjectsPublic(!d.error))
      .catch(() => alive && setObjectsPublic(false));
    return () => {
      alive = false;
    };
  }, []);
  const objectsLocked = objectsPublic === false && !session;
  const hazardView = hazardViewChoice && !editing;
  /** Aimag opened in the hazard panel: zoomed to and outlined on the map. */
  const [hazardAimag, setHazardAimag] = useState<string | null>(null);
  /** Zoning classes picked in the hazard panel (map + aimag list filter). */
  const [zoneClasses, setZoneClasses] = useState<number[]>([]);
  /** Chosen zoning variant per hazard (index into HAZARD_VARIANTS). */
  const [variantOf, setVariantOf] = useState<Record<string, number>>({});
  const variants = HAZARD_VARIANTS[filters.hazard] ?? [];
  const hazardZone = hazardView
    ? (variants[variantOf[filters.hazard] ?? 0] ?? variants[0] ?? null)
    : null;
  // Soum outlines over the hazard zoning; off by default.
  const [soumOutlines, setSoumOutlines] = useState(false);
  // Aimag borders in the hazard view; off by default.
  const [aimagOutlines, setAimagOutlines] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  // Vulnerability-layer attributes of the picked object (its own CVI classes).
  const [pickedVul, setPickedVul] = useState<Record<string, unknown> | null>(
    null,
  );
  const pickSeq = useRef(0);
  const [selectedFid, setSelectedFid] = useState<number | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"map" | "filters" | "results">(
    "map",
  );
  const [focus, setFocus] = useState<{ ids: number[] | null; key: number }>({
    ids: null,
    key: 0,
  });

  useEffect(() => {
    let alive = true;
    fetch(ROWS_URL)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (!d.features) throw new Error("no features");
        setRows(d.features.map((f: { attributes: SoumRow }) => f.attributes));
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  const combos = useMemo(() => elementCombos(rows[0]), [rows]);
  const aimags = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of rows) {
      const code = r.aimag_code as string;
      if (r.aimag_name && !m.has(code)) m.set(code, r.aimag_name as string);
    }
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "mn"));
  }, [rows]);

  const matched = useMemo(() => applyFilters(rows, filters), [rows, filters]);
  const classBase = useMemo(
    () => applyFilters(rows, { ...filters, classes: [] }),
    [rows, filters],
  );
  const matchedIds = useMemo(
    () =>
      rows.length && matched.length < rows.length
        ? matched.map((r) => r.fid)
        : null,
    [rows, matched],
  );
  const matchedCodes = useMemo(
    () => (matchedIds ? matched.map((r) => Number(r.code)) : null),
    [matched, matchedIds],
  );
  const areaFocus = !!filters.aimag || filters.soums.length > 0;

  // Year of the object rows (map, counts, table, edit form). The years come
  // from the data ("on" field), so a new year shows up once rows exist.
  const [yearChoice, setYear] = useState(BASE_YEAR);
  const [years, setYears] = useState<number[]>([BASE_YEAR]);
  const year = years.includes(yearChoice) ? yearChoice : BASE_YEAR;

  // Edit mode: the edited layer, the object in the form and the map tool.
  const [editLayerId, setEditLayerId] = useState("");
  // The form's object belongs to one layer; switching layers clears it.
  const [editTargetState, setEditTargetState] = useState<{
    layer: string;
    target: EditTarget;
  }>({ layer: "", target: null });
  const [editVersion, setEditVersion] = useState(0);
  const [zoomObject, setZoomObject] = useState<{
    id: string;
    oid: number;
    key: number;
  } | null>(null);
  const editLayers = editing
    ? panelOverlays(filters.mode).filter((o) => overlays.includes(o.id))
    : [];
  const editLayer =
    editLayers.find((o) => o.id === editLayerId) ?? editLayers[0] ?? null;
  const editTarget =
    editLayer && editTargetState.layer === editLayer.id
      ? editTargetState.target
      : null;
  const setEditTarget = (target: EditTarget, layer = editLayer?.id ?? "") =>
    setEditTargetState({ layer, target });

  // Object layers on the map: class counts and the class filter of the card.
  const objectDist = useObjectDistribution({
    mode: filters.mode,
    hazard: filters.hazard,
    overlays: hazardView || objectsLocked ? NO_OVERLAYS : overlays,
    codes: matchedCodes,
    areaFocus,
    version: editVersion,
    year,
  });
  useEffect(() => {
    let alive = true;
    loadYears(filters.mode)
      .then((list) => alive && setYears(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [filters.mode, editVersion, session]);
  const [objectClasses, setObjectClasses] = useState<ObjectBucket[]>([]);
  const objectFilter = useMemo(() => {
    if (!objectClasses.length || !objectDist.data) return null;
    const out: Record<string, { oid: string; ids: number[] }> = {};
    for (const [id, d] of Object.entries(objectDist.data))
      out[id] = {
        oid: d.oid,
        ids: objectClasses.flatMap((b) => d.ids[b] ?? []),
      };
    return out;
  }, [objectClasses, objectDist.data]);
  const soumOptions = useMemo(
    () =>
      rows
        .filter((r) => !filters.aimag || r.aimag_code === filters.aimag)
        .map((r) => ({
          fid: r.fid,
          name: String(r.soum_name ?? ""),
          aimag: String(r.aimag_name ?? ""),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "mn")),
    [rows, filters.aimag],
  );
  const selected = useMemo(
    () => rows.find((r) => r.fid === selectedFid) ?? null,
    [rows, selectedFid],
  );

  // Aimag ranking: every aimag, regardless of the area chosen in the toolbar.
  const aimagRanks = useMemo(() => {
    const noArea = applyFilters(rows, {
      ...filters,
      aimag: "",
      soums: [],
      q: "",
    });
    return aimagRanking(rows, noArea, filters);
  }, [rows, filters]);

  const pickedSoum = useMemo(
    () => (picked ? soumOfPicked(rows, picked) : null),
    [rows, picked],
  );

  const clearPicked = () => {
    pickSeq.current++;
    setPicked(null);
    setPickedVul(null);
  };

  const pick = (p: Picked) => {
    const seq = ++pickSeq.current;
    setPicked(p);
    // Only the object is highlighted; its soum is shown in the detail panel.
    setSelectedFid(null);
    setMobilePanel("results");
    if (p.mode === "v") {
      setPickedVul(p.attrs);
      return;
    }
    setPickedVul(null);
    // The same object in the vulnerability service shares fid and geometry.
    const twin = OVERLAYS.v.find((o) => o.id === p.overlay.id);
    if (!twin || twin.geometry === "polygon") return;
    fetch(
      `${OVERLAY_SERVICE.v}/${twin.layerId}/query?objectIds=${p.fid}&outFields=*&returnGeometry=false&f=json${tokenParam()}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (seq === pickSeq.current)
          setPickedVul(d.features?.[0]?.attributes ?? null);
      })
      .catch(() => {});
  };

  const setOverlays = (ids: string[]) => {
    setOverlayIds(ids);
    if (picked && !ids.includes(picked.overlay.id)) clearPicked();
  };

  const focusOn = (ids: number[] | null) =>
    setFocus((f) => ({ ids, key: f.key + 1 }));

  const update = (patch: Partial<Filters>) => {
    setFilters((cur) => {
      const next = { ...cur, ...patch };
      if (next.aimag !== cur.aimag) {
        next.soums = [];
        next.q = "";
      }
      // Keep the element only while it exists for the chosen indicator + hazard.
      const available = combos[`${next.mode}:${next.hazard}`] ?? [];
      if (next.element && !available.includes(next.element)) next.element = "";
      if (next.element !== cur.element || next.hazard !== cur.hazard)
        next.classes = patch.classes ?? [];
      return next;
    });
    if (patch.mode) setObjectClasses([]);
    if (patch.mode || patch.hazard) {
      // Keep only object layers of the indicator that the hazard assesses.
      const mode = patch.mode ?? filters.mode;
      const hazard = patch.hazard ?? filters.hazard;
      const ids = OVERLAYS[mode]
        .filter((o) => overlayAssessed(o, mode, hazard, combos))
        .map((o) => o.id);
      setOverlayIds((cur) => cur.filter((id) => ids.includes(id)));
      if (picked && (picked.mode !== mode || !ids.includes(picked.overlay.id)))
        clearPicked();
    }
    // Choosing an element also draws its objects (coloured by risk) on the
    // map; clearing it removes the layer again if that was the only one.
    if (patch.element !== undefined && patch.element !== filters.element) {
      const mode = patch.mode ?? filters.mode;
      const prev = filters.element;
      if (patch.element && OVERLAYS[mode].some((o) => o.id === patch.element))
        setOverlays([patch.element]);
      else if (!patch.element && overlays.length === 1 && overlays[0] === prev)
        setOverlays([]);
    }
    if (patch.aimag !== undefined || patch.soums !== undefined) {
      clearPicked();
      setSelectedFid(null);
    }
    if (patch.soums !== undefined && patch.aimag === undefined) {
      focusOn(
        patch.soums.length
          ? patch.soums
          : filters.aimag
            ? rows
                .filter((r) => r.aimag_code === filters.aimag)
                .map((r) => r.fid)
            : null,
      );
    }
    if (patch.aimag !== undefined) {
      focusOn(
        patch.aimag
          ? rows.filter((r) => r.aimag_code === patch.aimag).map((r) => r.fid)
          : null,
      );
    }
  };

  // Toggle: choosing the selected aimag again clears it.
  const selectAimag = (code: string) =>
    update({ aimag: filters.aimag === code ? "" : code });

  /**
   * Choosing a soum from a ranking list filters the map to it, exactly like
   * the toolbar soum picker (only its objects stay), and opens its detail.
   * Choosing the soum that is already the only filter clears the filter.
   * `null` just closes the detail card.
   */
  const selectSoum = (fid: number | null) => {
    if (fid == null) {
      clearPicked();
      setSelectedFid(null);
      return;
    }
    const only = filters.soums.length === 1 && filters.soums[0] === fid;
    update({ soums: only ? [] : [fid], q: "" });
    if (!only) setSelectedFid(fid);
  };

  /**
   * Dashboard → map: show an element of the current indicator on the map.
   * Turns on its object layer and, when a single hazard is chosen, colours soums by the element
   * (optionally filtered to `classes`). Without `classes`, choosing the element
   * that is already shown turns it off again.
   */
  const showElementOnMap = (el: string, classes?: number[]) => {
    const mode = filters.mode;
    const hasLayer = OVERLAYS[mode].some((o) => o.id === el);
    const canFilter = filters.hazard !== "all";
    const shown = hasLayer ? overlays.includes(el) : filters.element === el;
    if (classes === undefined && shown) {
      if (hasLayer) setOverlays(overlays.filter((id) => id !== el));
      if (filters.element === el) update({ element: "" });
      return;
    }
    update({
      mode,
      ...(canFilter ? { element: el, classes: classes ?? [] } : {}),
    });
    if (hasLayer) setOverlays([el]);
    // Re-fit the chosen area into the part of the map left visible.
    focusOn(
      filters.soums.length
        ? filters.soums
        : filters.aimag
          ? rows.filter((r) => r.aimag_code === filters.aimag).map((r) => r.fid)
          : null,
    );
    if (window.matchMedia("(max-width: 900px)").matches) setMobilePanel("map");
  };

  const reset = () => {
    setFilters(START_FILTERS);
    setHazardView(true);
    setFilterResetKey((key) => key + 1);
    setOverlayIds([]);
    clearPicked();
    setSelectedFid(null);
    // Hazard panel choices: class filter, opened aimag, zoning variants.
    setZoneClasses([]);
    setHazardAimag(null);
    setVariantOf({});
    setObjectClasses([]);
    focusOn(null);
  };

  // Name of the chosen area ("" = the whole country).
  const areaName = useMemo(() => {
    const names = filters.soums
      .map((fid) => rows.find((r) => r.fid === fid))
      .filter((r): r is SoumRow => !!r);
    const aimagName = aimags.find(([code]) => code === filters.aimag)?.[1];
    if (names.length === 1)
      return [`${names[0].soum_name} сум`, names[0].aimag_name]
        .filter(Boolean)
        .join(", ");
    if (names.length > 1 && names.length <= 3)
      return `${names.map((r) => r.soum_name).join(", ")} сум`;
    if (names.length > 3) return `${names.length} сум сонгосон`;
    if (aimagName) return `${aimagName} аймаг`;
    return "";
  }, [rows, aimags, filters.soums, filters.aimag]);

  // What the result summary describes: the chosen area plus element/class.
  const scopeLabel = useMemo(() => {
    const area = areaName;
    const extra = [
      filters.element ? ELEMENTS[filters.element] : "",
      filters.classes.length
        ? [...filters.classes]
            .sort((a, b) => a - b)
            .map((c) => CLASS_LABELS[c])
            .join(", ")
        : "",
    ].filter(Boolean);
    if (
      !area &&
      !extra.length &&
      !filters.q &&
      !filters.otherClasses.length &&
      !filters.topHaz &&
      !filters.minHigh
    )
      return "Монгол Улсын нэгдсэн үнэлгээ";
    return [area || "Монгол Улс", ...extra].join(" · ");
  }, [areaName, filters]);

  // Map caption: what the map is colouring right now.
  const classNames = (list: number[]) =>
    [...list]
      .sort((a, b) => a - b)
      .map((c) => CLASS_LABELS[c])
      .join(", ");
  const hazardName =
    filters.hazard === "all" ? "Бүх аюулт үзэгдэл" : hazardLabel(filters.hazard);
  let mapCaption: { title: string; detail: string };
  if (hazardView) {
    const aimagName = hazardAimag
      ? aimags.find(([code]) => code === hazardAimag)?.[1]
      : null;
    mapCaption = {
      title: hazardZone ? `${hazardName} · аюулын бүсчлэл` : "Аюулын бүсчлэл",
      detail: [
        hazardZone && variants.length > 1 ? hazardZone.label : "",
        aimagName ? `${aimagName} аймаг` : "Монгол Улс",
        classNames(zoneClasses),
      ]
        .filter(Boolean)
        .join(" · "),
    };
  } else {
    // Polygons, and points/lines once an area is chosen, are drawn by each
    // object's own class; otherwise points/lines by the soum element class.
    const basis = (o: (typeof OVERLAYS)["v"][number]) =>
      areaFocus || o.geometry === "polygon"
        ? "объект бүрийн үнэлгээгээр"
        : "сумын элементийн ангиллаар";
    const shown = OVERLAYS[filters.mode].filter((o) => overlays.includes(o.id));
    const layerNames = shown.map(overlayLabel);
    const bases = new Set(shown.map(basis));
    const layerText =
      bases.size === 1
        ? `${layerNames.join(", ")} · ${[...bases][0]}`
        : shown.map((o) => `${overlayLabel(o)} (${basis(o)})`).join(", ");
    const objectClassNames = objectClasses
      .map((b) => (b === "nd" ? "Өгөгдөлгүй" : CLASS_LABELS[Number(b)]))
      .join(", ");
    mapCaption = {
      title: `${hazardName} · ${MODES.find((m) => m.id === filters.mode)?.label}`,
      detail: [
        layerNames.length
          ? layerText
          : `Сумын үнэлгээ${filters.element ? `: ${ELEMENTS[filters.element]}` : ""}`,
        areaName || "Монгол Улс",
        classNames(filters.classes),
        layerNames.length ? objectClassNames : "",
        layerNames.length ? `${year} он` : "",
      ]
        .filter(Boolean)
        .join(" · "),
    };
  }

  const activeCount = [
    filters.hazard !== "all",
    !!filters.element,
    !!filters.classes.length,
    !!filters.otherClasses.length,
    !!filters.aimag,
    !!filters.soums.length,
    !!filters.q,
    !!filters.topHaz,
    filters.minHigh > 0,
    !!overlays.length,
  ].filter(Boolean).length;
  const elements = combos[`${filters.mode}:${filters.hazard}`] ?? [];
  const elementDisabledReason = elements.length
    ? undefined
    : error
      ? "Өгөгдөл ачаалагдаагүй тул элемент сонгох боломжгүй байна. Хуудсыг дахин ачаална уу."
      : !rows.length
        ? "Өгөгдөл ачаалж байгаа тул элемент сонгох боломжгүй байна. Түр хүлээнэ үү."
        : filters.hazard === "all"
          ? "Элементээр шүүхийн тулд «Аюулт үзэгдэл»-ээс нэг аюул сонгоно уу. «Бүх аюулт үзэгдэл» үед нэгдсэн дундаж үнэлгээ харагдана."
          : "Сонгосон аюул болон үнэлгээний төрөлд элементийн мэдээлэл байхгүй байна.";

  // The year filter appears once the object data holds more than one year.
  const showYears = !hazardView && years.length > 1;

  const toolbar = (
    <header className={styles.toolbar}>
      <div className={styles.toolbarTitle}>
        <nav className={styles.crumbs} aria-label="Үнэлгээ">
          <span>
            {hazardView
              ? "Аюул"
              : MODES.find((m) => m.id === filters.mode)?.label}
          </span>
          <Icon name="chevron" size={13} />
          <span aria-current={hazardZone && variants.length > 1 ? undefined : "page"}>
            {filters.hazard === "all"
              ? "Нэгдсэн үнэлгээ"
              : hazardLabel(filters.hazard)}
          </span>
          {hazardZone && variants.length > 1 && (
            <>
              <Icon name="chevron" size={13} />
              <span aria-current="page">{hazardZone.short}</span>
            </>
          )}
        </nav>
      </div>
      <div className={styles.toolbarActions}>
        <div
          className={styles.locationFilters}
          role="group"
          aria-label="Нутаг дэвсгэрээр шүүх"
        >
          <label className={styles.locationField}>
            <span>
              <Icon name="pin" size={14} />
              Аймаг
            </span>
            <select
              value={filters.aimag}
              onChange={(e) => update({ aimag: e.target.value })}
            >
              <option value="">Бүх аймаг</option>
              {aimags.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <SoumPicker
            key={filterResetKey}
            options={soumOptions}
            value={filters.soums}
            onChange={(soums) => update({ soums, q: "" })}
            placeholder={
              error
                ? "Өгөгдөл ачаалагдсангүй"
                : !rows.length
                  ? "Ачаалж байна…"
                  : "Бүх сум"
            }
            showAimag={!filters.aimag}
          />
        </div>
        <div
          className={styles.analysisFilters}
          data-year={showYears || undefined}
        >
          {showYears && (
            <label className={styles.locationField}>
              <span>
                <Icon name="calendar" size={14} />
                Он
              </span>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={styles.locationField}>
            <span>
              <Icon name="layers" size={14} />
              Элемент
            </span>
            <DisabledHint
              key={elementDisabledReason ?? "enabled"}
              label="Элемент"
              reason={elementDisabledReason}
            >
              <select
                value={filters.element}
                disabled={!elements.length}
                onChange={(e) => update({ element: e.target.value })}
              >
                <option value="">Бүгд (дундаж)</option>
                {elements.map((el) => (
                  <option key={el} value={el}>
                    {ELEMENTS[el]}
                  </option>
                ))}
              </select>
            </DisabledHint>
          </label>
          <div className={styles.locationField}>
            <span>
              <Icon name="filter" size={14} />
              Үнэлгээний ангилал
            </span>
            {/* Hazard view: the zoning classes (same as the panel's class table). */}
            <ClassPicker
              key={filterResetKey}
              value={hazardView ? zoneClasses : filters.classes}
              withZero={!hazardView && !!filters.element}
              onChange={(classes) =>
                hazardView
                  ? setZoneClasses([...classes].sort())
                  : update({ classes })
              }
            />
          </div>
        </div>
        <button
          type="button"
          className={styles.headerReset}
          onClick={reset}
          aria-label="Бүх шүүлтүүрийг цэвэрлэх"
          title="Бүх шүүлтүүрийг цэвэрлэх"
        >
          <Icon name="reset" size={15} />
          Цэвэрлэх
        </button>
      </div>
    </header>
  );

  return (
    <div className={styles.workspace} data-panel={mobilePanel}>
      {headerSlot ? createPortal(toolbar, headerSlot) : toolbar}
      <div
        className={styles.mobileTabs}
        role="group"
        aria-label="Дэлгэц сонгох"
      >
        <button
          aria-pressed={mobilePanel === "filters"}
          onClick={() => setMobilePanel("filters")}
        >
          <Icon name="filter" size={16} />
          Шүүлтүүр{activeCount > 0 && ` · ${activeCount}`}
        </button>
        <button
          aria-pressed={mobilePanel === "map"}
          onClick={() => setMobilePanel("map")}
        >
          <Icon name="map" size={16} />
          Газрын зураг
        </button>
        <button
          aria-pressed={mobilePanel === "results"}
          onClick={() => setMobilePanel("results")}
        >
          <Icon name="chart" size={16} />
          Үр дүн
        </button>
      </div>
      <div
        className={styles.dashboard}
        style={
          {
            ...(panelW.left ? { "--left-w": `${panelW.left}px` } : {}),
            ...(panelW.right ? { "--right-w": `${panelW.right}px` } : {}),
          } as React.CSSProperties
        }
      >
        <FilterPanel
          filters={filters}
          update={update}
          overlays={objectsLocked ? NO_OVERLAYS : overlays}
          setOverlays={setOverlays}
          combos={combos}
          objectsLocked={objectsLocked}
          hazardView={hazardView}
          variantOf={variantOf}
          setVariant={(hazard, i) =>
            setVariantOf((v) => ({ ...v, [hazard]: i }))
          }
          soumOutlines={soumOutlines}
          setSoumOutlines={setSoumOutlines}
          aimagOutlines={aimagOutlines}
          setAimagOutlines={setAimagOutlines}
          setHazardView={(on) => {
            setHazardView(on);
            if (on) clearPicked();
          }}
        />
        <PanelResizer
          side="left"
          label="Шүүлтүүрийн самбарын өргөн"
          min={220}
          max={520}
          onResize={(w) => resizePanel("left", w)}
        />
        <div className={styles.mapWrap}>
          <div className={styles.mapCanvas}>
            <RiskMap
              mode={filters.mode}
              hazard={filters.hazard}
              field={classField(filters)}
              showNoExp={!!filters.element}
              matchedIds={matchedIds}
              matchedCodes={matchedCodes}
              // Object layers belong to the V/E views, not the hazard view.
              overlays={hazardView || objectsLocked ? [] : overlays}
              selectedFid={selectedFid}
              selectedCode={selected ? Number(selected.code) : null}
              onSelect={(fid) => {
                clearPicked();
                setSelectedFid(fid);
                if (fid != null) setMobilePanel("results");
              }}
              picked={picked}
              onPick={(p) => {
                pick(p);
                if (editing) {
                  setEditLayerId(p.overlay.id);
                  setEditTarget({ oid: p.fid }, p.overlay.id);
                }
              }}
              focus={focus}
              onFocusMatched={() => focusOn(matchedIds)}
              hazardZone={hazardZone}
              showSoums={!hazardView || soumOutlines}
              // Hazard view: the panel toggle. V/E: shown once an aimag or
              // soums are chosen.
              showAimags={
                hazardView
                  ? aimagOutlines
                  : !!filters.aimag || filters.soums.length > 0
              }
              areaFocus={areaFocus}
              objectFilter={objectFilter}
              caption={mapCaption}
              outlineAimag={hazardView ? hazardAimag : null}
              zoneClasses={zoneClasses}
              editing={editing}
              year={year}
              refreshKey={editVersion}
              zoomObject={editing ? zoomObject : null}
            />
          </div>
          {editing && editLayer && (
            <AttributeTable
              mode={filters.mode}
              layer={editLayer}
              where={overlayWhere(editLayer, matchedCodes)}
              version={editVersion}
              year={year}
              selectedOid={editTarget && "oid" in editTarget ? editTarget.oid : null}
              onRow={(row, oid) => {
                setEditTarget({ oid });
                setZoomObject((z) => ({ id: editLayer.id, oid, key: (z?.key ?? 0) + 1 }));
                pick({ mode: filters.mode, overlay: editLayer, fid: oid, attrs: row.attributes });
              }}
            />
          )}
        </div>
        <PanelResizer
          side="right"
          label="Үр дүнгийн самбарын өргөн"
          min={320}
          max={820}
          onResize={(w) => resizePanel("right", w)}
        />
        {editing ? (
          <EditPanel
            mode={filters.mode}
            hazard={filters.hazard}
            year={year}
            years={years}
            onYear={setYear}
            layers={editLayers}
            layer={editLayer}
            onLayer={(id) => {
              setEditLayerId(id);
              clearPicked();
            }}
            target={editTarget}
            onTarget={(t) => {
              setEditTarget(t);
              if (!t) clearPicked();
            }}
            onSaved={() => setEditVersion((v) => v + 1)}
          />
        ) : (
        <ResultPanel
          filters={filters}
          update={update}
          selected={selected}
          elements={elements}
          onSelect={selectSoum}
          picked={picked}
          pickedSoum={pickedSoum}
          pickedVul={pickedVul}
          onClosePicked={clearPicked}
        >
          {hazardZone ? (
            <HazardStats
              zone={hazardZone}
              hazard={filters.hazard}
              openAimag={hazardAimag}
              classes={zoneClasses}
              onToggleClass={(c) =>
                setZoneClasses((cur) =>
                  cur.includes(c)
                    ? cur.filter((x) => x !== c)
                    : [...cur, c].sort(),
                )
              }
              onOpenAimag={(code) => {
                setHazardAimag(code);
                focusOn(
                  code
                    ? rows
                        .filter((r) => r.aimag_code === code)
                        .map((r) => r.fid)
                    : null,
                );
              }}
            />
          ) : (
            <DashboardDrawer
              docked
              filters={filters}
              update={update}
              total={rows.length}
              matched={matched}
              classBase={classBase}
              scopeLabel={scopeLabel}
              aimagRanks={aimagRanks}
              combos={combos}
              overlays={overlays}
              objectDist={objectDist}
              objectClasses={objectClasses}
              onToggleObjectClass={(b) =>
                setObjectClasses((cur) =>
                  cur.includes(b) ? cur.filter((x) => x !== b) : [...cur, b],
                )
              }
              onShowElement={showElementOnMap}
              onSelectSoum={(fid) => {
                selectSoum(fid);
                if (window.matchMedia("(max-width: 900px)").matches)
                  setMobilePanel("map");
              }}
              onSelectAimag={selectAimag}
            />
          )}
        </ResultPanel>
        )}
      </div>
      <footer className={styles.footer}>
        <span>
          <span
            className={
              error
                ? styles.errorDot
                : rows.length
                  ? styles.statusDot
                  : styles.loadingDot
            }
          />
          {error
            ? "Өгөгдөлтэй холбогдсонгүй"
            : rows.length
              ? `${rows.length} сумын өгөгдөл ачаалагдсан`
              : "Өгөгдөл ачаалж байна…"}
        </span>
        <span>
          Эх сурвалж: ОБЕГ <span className={styles.footerDivider}>/</span> Эмзэг
          байдал · Өртөх байдал
        </span>
      </footer>
    </div>
  );
}
