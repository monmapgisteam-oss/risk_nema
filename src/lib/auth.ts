"use client";

import { useSyncExternalStore } from "react";

/** A signed-in ArcGIS (arcgis.ubhub.mn) user and their token. */
export type Session = {
  username: string;
  fullName: string;
  token: string;
  /** Token expiry, epoch ms. */
  expires: number;
};

type State = {
  session: Session | null;
  /** "Өгөгдөл засах" mode is on (only while signed in). */
  editing: boolean;
};

const KEY = "risknema.session";
let state: State = { session: null, editing: false };
let loaded = false;
const listeners = new Set<() => void>();

/** Session survives a reload of the tab, but not closing it. */
function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    const s = raw ? (JSON.parse(raw) as Session) : null;
    if (s && s.token && s.expires > Date.now()) state = { ...state, session: s };
  } catch {
    // Storage may be blocked; the user simply signs in again.
  }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  if (!state.session) state.editing = false;
  try {
    if (state.session)
      window.sessionStorage.setItem(KEY, JSON.stringify(state.session));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Ignore storage errors (private mode etc.).
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => {
  load();
  return state;
};
const SERVER: State = { session: null, editing: false };

export function useAuth() {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER);
}

export async function signIn(username: string, password: string) {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token)
    throw new Error(data.error ?? "Нэвтэрч чадсангүй.");
  set({ session: data as Session, editing: true });
}

export const signOut = () => set({ session: null, editing: false });

export const setEditing = (on: boolean) =>
  set({ editing: on && !!state.session });

/** "&token=…" for REST requests, or "" when signed out. */
export function tokenParam() {
  const t = currentToken();
  return t ? `&token=${encodeURIComponent(t)}` : "";
}

/** Current token, or null when signed out or expired. */
export function currentToken() {
  const s = state.session;
  if (!s) return null;
  if (s.expires <= Date.now()) {
    signOut();
    return null;
  }
  return s.token;
}
