"use client";

import { useSyncExternalStore } from "react";

/** A location in WGS84. */
export type LonLat = { lon: number; lat: number };

/**
 * "Зураг дээр товшиж цэг тавина": the edit form asks for a click on the
 * map; the map answers with the clicked location and shows it as a marker
 * until the form saves or closes.
 */
type State = {
  /** Waiting for a click on the map. */
  active: boolean;
  /** New location chosen on the map (not saved yet). */
  point: LonLat | null;
};

let state: State = { active: false, point: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => state;
const SERVER: State = { active: false, point: null };

export const useMapPick = () => useSyncExternalStore(subscribe, getSnapshot, () => SERVER);

/** Current state, for event handlers outside React. */
export const mapPickState = () => state;

export const startMapPick = () => set({ active: true });
export const cancelMapPick = () => set({ active: false });
export const setPickedPoint = (point: LonLat) => set({ active: false, point });
export const clearMapPick = () => set({ active: false, point: null });
