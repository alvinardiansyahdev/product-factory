import { useEffect, useState } from "react";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const text = await res.text();
  let body: T & { error?: string };
  try {
    body = JSON.parse(text) as T & { error?: string };
  } catch {
    throw new Error(`The server answered ${path} with ${res.status} and no JSON. Restart it with npm run web.`);
  }
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body;
}

export const post = <T,>(path: string, data: unknown) =>
  api<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

// Latest snapshot from a server-sent event stream; the server sends one whenever it changes.
export function useSnapshot<T>(url: string): { data?: T; error?: string } {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    setState({});
    const es = new EventSource(url);
    es.addEventListener("snapshot", (e) => {
      const data = JSON.parse((e as MessageEvent<string>).data) as T & { error?: string };
      setState(data && typeof data === "object" && "error" in data && Object.keys(data).length === 1 ? { error: data.error } : { data });
    });
    es.onerror = () => setState((s) => ({ ...s, error: es.readyState === EventSource.CLOSED ? "connection closed" : undefined }));
    return () => es.close();
  }, [url]);
  return state;
}

export function useHash(): string {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || "/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

export const go = (path: string) => {
  location.hash = path;
};

export const ago = (iso?: string) => {
  if (!iso) return "";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : new Date(iso).toLocaleString();
};
