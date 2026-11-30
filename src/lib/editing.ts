"use client";

import { signOut } from "./auth";
import { fieldLabel, isFormHidden } from "./fieldLabels";

/** One attribute field of an editable layer (from the layer's REST JSON). */
export type EditField = {
  name: string;
  alias: string;
  type: string;
  length?: number;
  nullable: boolean;
  /** Coded values (shown as a list), when the field has a domain. */
  codes: { code: string | number; name: string }[] | null;
};

export type LayerSchema = {
  oid: string;
  geometryType: string;
  /** Spatial reference of the layer's geometry (wkid). */
  wkid: number;
  /** Fields shown in the edit form (system, key, place and technical fields left out). */
  fields: EditField[];
  /** Every field name, for queries and the table. */
  all: EditField[];
  /** Fields the server fills itself (ids, tracking, geometry measures). */
  system: string[];
};

export type EditFeature = {
  attributes: Record<string, unknown>;
  /** Points only, in WGS84. */
  point?: { lon: number; lat: number } | null;
};

/** The token is missing or no longer accepted: sign in again. */
export class AuthError extends Error {}

const NUMERIC = new Set([
  "esriFieldTypeInteger",
  "esriFieldTypeSmallInteger",
  "esriFieldTypeBigInteger",
  "esriFieldTypeDouble",
  "esriFieldTypeSingle",
]);
export const isNumeric = (f: EditField) => NUMERIC.has(f.type);
export const isDate = (f: EditField) =>
  f.type === "esriFieldTypeDate" || f.type === "esriFieldTypeDateOnly";

async function call(url: string, params: Record<string, string>, token: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, f: "json", token }),
  });
  const data = await res.json();
  const code = data?.error?.code;
  if (code === 498 || code === 499 || code === 403) {
    if (code !== 403) signOut();
    throw new AuthError(
      code === 403
        ? "Энэ давхаргыг засах эрх таны бүртгэлд алга."
        : "Нэвтрэлтийн хугацаа дууссан. Дахин нэвтэрнэ үү.",
    );
  }
  if (data?.error)
    throw new Error(data.error.message || "ArcGIS сервер алдаа буцаалаа.");
  return data;
}

const schemaCache = new Map<string, Promise<LayerSchema>>();

/** Fields of an editable layer; tracking and system fields are read-only. */
export function loadSchema(url: string, token: string) {
  let p = schemaCache.get(url);
  if (!p) {
    p = call(url, {}, token).then((d) => {
      const track = d.editFieldsInfo ?? {};
      const system = new Set(
        [
          d.objectIdField,
          d.globalIdField,
          track.creationDateField,
          track.creatorField,
          track.editDateField,
          track.editorField,
          "Shape__Area",
          "Shape__Length",
          "shape__area",
          "shape__length",
        ].filter(Boolean),
      );
      const all: EditField[] = (d.fields ?? [])
        .filter((f: { type: string }) => f.type !== "esriFieldTypeGeometry")
        .map(
          (f: {
            name: string;
            alias?: string;
            type: string;
            length?: number;
            nullable?: boolean;
            domain?: { type: string; codedValues?: { code: string | number; name: string }[] };
          }) => ({
            name: f.name,
            alias: fieldLabel(f.name, f.alias),
            type: f.type,
            length: f.length,
            nullable: f.nullable !== false,
            codes:
              f.domain?.type === "codedValue" ? (f.domain.codedValues ?? []) : null,
          }),
        );
      return {
        system: [...system] as string[],
        oid: d.objectIdField ?? "fid",
        geometryType: d.geometryType ?? "",
        wkid:
          d.extent?.spatialReference?.latestWkid ??
          d.extent?.spatialReference?.wkid ??
          4326,
        all,
        fields: all.filter(
          (f) =>
            !system.has(f.name) &&
            !isFormHidden(f.name) &&
            f.type !== "esriFieldTypeOID" &&
            f.type !== "esriFieldTypeGlobalID",
        ),
      };
    });
    p.catch(() => schemaCache.delete(url));
    schemaCache.set(url, p);
  }
  return p;
}

const toPoint = (g: { x?: number; y?: number } | undefined) =>
  g && typeof g.x === "number" && typeof g.y === "number"
    ? { lon: g.x, lat: g.y }
    : null;

/** One feature with its point location (WGS84). */
export async function loadFeature(
  url: string,
  token: string,
  schema: LayerSchema,
  oid: number,
): Promise<EditFeature | null> {
  const d = await call(
    `${url}/query`,
    {
      objectIds: String(oid),
      outFields: "*",
      returnGeometry: String(schema.geometryType === "esriGeometryPoint"),
      outSR: "4326",
    },
    token,
  );
  const f = d.features?.[0];
  return f ? { attributes: f.attributes, point: toPoint(f.geometry) } : null;
}

/** Rows for the attribute table (newest first). */
export async function loadRows(
  url: string,
  token: string,
  schema: LayerSchema,
  where: string,
  limit: number,
) {
  const [count, page] = await Promise.all([
    call(`${url}/query`, { where, returnCountOnly: "true" }, token),
    call(
      `${url}/query`,
      {
        where,
        outFields: "*",
        orderByFields: `${schema.oid} DESC`,
        resultRecordCount: String(limit),
        returnGeometry: String(schema.geometryType === "esriGeometryPoint"),
        outSR: "4326",
      },
      token,
    ),
  ]);
  return {
    total: (count.count as number) ?? 0,
    rows: (page.features ?? []).map(
      (f: { attributes: Record<string, unknown>; geometry?: { x: number; y: number } }) => ({
        attributes: f.attributes,
        point: toPoint(f.geometry),
      }),
    ) as EditFeature[],
  };
}

type EditResult = { success: boolean; objectId?: number; error?: { description?: string } };

function check(results: EditResult[] | undefined) {
  const r = results?.[0];
  if (!r) throw new Error("Сервер хариу өгсөнгүй.");
  if (!r.success)
    throw new Error(r.error?.description || "Хадгалж чадсангүй.");
  return r.objectId;
}

type PointGeometry = { x: number; y: number; spatialReference: { wkid: number } };

/** A WGS84 location as a point in the layer's spatial reference. */
export function pointGeometry(p: { lon: number; lat: number }, wkid: number): PointGeometry {
  if (wkid === 3857 || wkid === 102100) {
    const R = 6378137;
    const lat = Math.max(-85.05112878, Math.min(85.05112878, p.lat));
    return {
      x: (R * p.lon * Math.PI) / 180,
      y: R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
      spatialReference: { wkid: 102100 },
    };
  }
  // Other references: sent in WGS84 for the server to project.
  return { x: p.lon, y: p.lat, spatialReference: { wkid: 4326 } };
}

/**
 * Save changed attributes of one object (its object id included) and, for
 * a point moved on the map, its new location.
 */
export async function updateFeature(
  url: string,
  token: string,
  f: { attributes: Record<string, unknown>; geometry?: PointGeometry },
) {
  const d = await call(
    `${url}/applyEdits`,
    {
      updates: JSON.stringify([
        f.geometry ? { attributes: f.attributes, geometry: f.geometry } : { attributes: f.attributes },
      ]),
    },
    token,
  );
  return check(d.updateResults);
}

/** Count of rows matching `where`. */
export async function countRows(url: string, token: string, where: string) {
  const d = await call(`${url}/query`, { where, returnCountOnly: "true" }, token);
  return (d.count as number) ?? 0;
}

/** Object ids matching `where` (first few). */
export async function findIds(url: string, token: string, where: string) {
  const d = await call(`${url}/query`, { where, returnIdsOnly: "true" }, token);
  return (d.objectIds as number[] | null) ?? [];
}

/**
 * Copy one object as a new row (same geometry and attributes), with
 * `changes` applied, e.g. another year. Returns the new object id.
 */
export async function copyFeature(
  url: string,
  token: string,
  schema: LayerSchema,
  oid: number,
  changes: Record<string, unknown>,
  geometry?: PointGeometry,
) {
  const d = await call(
    `${url}/query`,
    { objectIds: String(oid), outFields: "*", returnGeometry: "true" },
    token,
  );
  const f = d.features?.[0];
  if (!f) throw new Error("Хуулах объект олдсонгүй.");
  const system = new Set(schema.system.map((n) => n.toLowerCase()));
  const attributes: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f.attributes as Record<string, unknown>))
    if (!system.has(k.toLowerCase())) attributes[k] = v;
  Object.assign(attributes, changes);
  const r = await call(
    `${url}/applyEdits`,
    { adds: JSON.stringify([{ attributes, geometry: geometry ?? f.geometry }]) },
    token,
  );
  return check(r.addResults);
}
