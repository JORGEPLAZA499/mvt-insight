import { type RevolutEnv, REVOLUT_API_VERSION, revolutApiBase } from "./revolut-core";

// Read env per request (Workers bind env at request time).
export function revolutKeys(env: RevolutEnv) {
  const p = env === "live" ? "REVOLUT_LIVE_" : "REVOLUT_SANDBOX_";
  return { apiKey: process.env[`${p}API_KEY`] ?? "", webhookSecret: process.env[`${p}WEBHOOK_SECRET`] ?? "" };
}

export async function revolutRequest(env: RevolutEnv, path: string, init?: { method?: string; body?: unknown }) {
  if (init?.method && init.method !== "GET" || init?.body) throw new Error("legacy_checkout_disabled");
  const { apiKey } = revolutKeys(env);
  if (!apiKey) throw new Error("revolut_not_configured");
  const resp = await fetch(`${revolutApiBase(env)}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Revolut-Api-Version": REVOLUT_API_VERSION,
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const text = await resp.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  return { status: resp.status, ok: resp.ok, json };
}
