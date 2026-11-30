"use client";

import {
  BASE_YEAR,
  OVERLAY_SERVICE,
  YEAR_FIELD,
  panelOverlays,
  type Mode,
} from "./riskConfig";
import { tokenParam } from "./auth";

/**
 * Years present in the object layers of a view (distinct "on" values).
 * Rows without a year are the current one, so BASE_YEAR is always there.
 * Layers without the year field are skipped. Newest year first.
 */
export async function loadYears(mode: Mode): Promise<number[]> {
  const years = new Set<number>([BASE_YEAR]);
  const q = new URLSearchParams({
    where: `${YEAR_FIELD} IS NOT NULL`,
    outFields: YEAR_FIELD,
    returnDistinctValues: "true",
    returnGeometry: "false",
    f: "json",
  });
  await Promise.all(
    panelOverlays(mode).map(async (o) => {
      try {
        const d = await (
          await fetch(`${OVERLAY_SERVICE[mode]}/${o.layerId}/query?${q}${tokenParam()}`)
        ).json();
        for (const f of d.features ?? []) {
          const y = Number(f.attributes?.[YEAR_FIELD]);
          if (Number.isInteger(y) && y > 1900 && y < 2200) years.add(y);
        }
      } catch {
        // A layer that cannot be read simply adds no year.
      }
    }),
  );
  return [...years].sort((a, b) => b - a);
}
