"use client";

import { useEffect, useRef, useState } from "react";
import { setEditing, signIn, signOut, useAuth } from "@/lib/auth";
import Icon from "./Icon";
import styles from "./AuthControls.module.css";

/** Header: sign in with an ArcGIS account, then toggle the edit mode. */
export default function AuthControls() {
  const { session, editing } = useAuth();
  const [open, setOpen] = useState(false);

  if (!session)
    return (
      <>
        <button
          type="button"
          className={styles.login}
          onClick={() => setOpen(true)}
        >
          <Icon name="user" size={15} />
          Нэвтрэх
        </button>
        {open && <LoginDialog onClose={() => setOpen(false)} />}
      </>
    );

  return (
    <div className={styles.signedIn}>
      <button
        type="button"
        className={styles.edit}
        aria-pressed={editing}
        onClick={() => setEditing(!editing)}
        title={editing ? "Засварын горимоос гарах" : "Өгөгдөл засах горимд орох"}
      >
        <Icon name="pencil" size={14} />
        Өгөгдөл засах
      </button>
      <span className={styles.user} title={session.username}>
        <Icon name="user" size={14} />
        {session.fullName}
      </span>
      <button type="button" className={styles.logout} onClick={signOut}>
        <Icon name="logout" size={14} />
        Гарах
      </button>
    </div>
  );
}

function LoginDialog({ onClose }: { onClose: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className={styles.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-title"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError(null);
          try {
            await signIn(username, password);
            onClose();
          } catch (err) {
            setError(err instanceof Error ? err.message : "Нэвтэрч чадсангүй.");
            setBusy(false);
          }
        }}
      >
        <h2 id="login-title">Нэвтрэх</h2>
        <p>arcgis.ubhub.mn-ийн бүртгэлээрээ нэвтэрнэ.</p>
        <label>
          <span>Нэвтрэх нэр</span>
          <input
            ref={first}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label>
          <span>Нууц үг</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button type="button" onClick={onClose}>
            Болих
          </button>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Нэвтэрч байна…" : "Нэвтрэх"}
          </button>
        </div>
      </form>
    </div>
  );
}
