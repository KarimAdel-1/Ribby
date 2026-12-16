import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@forge/bridge";

/** Every resolver answers { ok, data } or { ok: false, error }, so the UI never sees a stack trace. */
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export async function call<T>(name: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = (await invoke(name, payload)) as Result<T>;
  if (!res?.ok) throw new Error(res?.error ?? "Ribby couldn't complete that.");
  return res.data;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Load once, and again on `reload()`. Keeps the last data while reloading so screens don't flash. */
export function useCall<T>(name: string, payload: Record<string, unknown> | null) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(payload);
  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const reload = useCallback(async () => {
    const p = payloadRef.current;
    if (!p) return;
    setError(undefined);
    try {
      setData(await call<T>(name, p));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setLoading(false);
    }
  }, [name]);
  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload, key]);
  return { data, error, loading, reload, setData };
}

/** Poll while Ribby is working so the screen fills in by itself. */
export function usePoll(active: boolean, reload: () => void, ms = 5000) {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, ms);
    return () => clearInterval(t);
  }, [active, reload, ms]);
}

/** Run an action with busy/error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = useCallback(async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(undefined);
    try {
      return await fn();
    } catch (e) {
      setError(messageOf(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
