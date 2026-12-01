import { type RevolutEnv, type CardMode, REVOLUT_API_VERSION, revolutApiBase, resolveCardMode } from "./revolut-core";

// Read env per request (Workers bind env at request time).
export function revolutKeys(env: RevolutEnv) {
  const p = env === "live" ? "REVOLUT_LIVE_" : "REVOLUT_SANDBOX_";
  return { apiKey: process.env[`${p}API_KEY`] ?? "", webhookSecret: process.env[`${p}WEBHOOK_SECRET`] ?? "" };
}

export function isRevolutLiveGateOn(): boolean {
  return process.env.REVOLUT_LIVE_ENABLED === "true";
}

export function cardModeFor(isTestAccount: boolean): CardMode {
  const live = revolutKeys("live");
  const sb = revolutKeys("sandbox");
  return resolveCardMode({
    liveGate: process.env.REVOLUT_LIVE_ENABLED,
    liveKey: live.apiKey, liveWebhookSecret: live.webhookSecret,
    sandboxKey: sb.apiKey, sandboxWebhookSecret: sb.webhookSecret, isTestAccount,
  });
}

export async function revolutRequest(env: RevolutEnv, path: string, init?: { method?: string; body?: unknown }) {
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
