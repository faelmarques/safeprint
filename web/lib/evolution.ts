// Cliente server-side da Evolution API (WhatsApp). A chave NUNCA vai ao navegador:
// o /admin fala com /api/admin/whatsapp, e só o servidor fala com a Evolution.
import fs from "fs";
import path from "path";

type EvoConfig = { url: string; apikey: string; instance: string; group?: string };

function fromMonitorFile(): Record<string, string> {
  const cfg: Record<string, string> = {};
  try {
    const p = path.join(process.cwd(), "..", "monitor", "config.env");
    for (const line of fs.readFileSync(p, "utf-8").split("\n")) {
      const l = line.trim();
      if (l && !l.startsWith("#") && l.includes("=")) {
        const [k, ...v] = l.split("=");
        cfg[k.trim()] = v.join("=").trim();
      }
    }
  } catch {}
  return cfg;
}

export function evoConfig(): EvoConfig | null {
  const f = fromMonitorFile();
  const url = (process.env.EVOLUTION_URL || f.EVOLUTION_URL || "").replace(/\/$/, "");
  const apikey = process.env.EVOLUTION_API_KEY || f.EVOLUTION_API_KEY || "";
  const instance = process.env.EVOLUTION_INSTANCE || f.INSTANCE || "safeprint";
  const group = process.env.EVOLUTION_GROUP_ID || f.GROUP_ID || "";
  if (!url || !apikey) return null;
  return { url, apikey, instance, group };
}

export function evoEnabled(): boolean {
  return evoConfig() !== null;
}

async function evo(pathname: string, init?: RequestInit) {
  const c = evoConfig();
  if (!c) throw new Error("Evolution não configurada");
  const r = await fetch(`${c.url}${pathname}`, {
    ...init,
    headers: { "Content-Type": "application/json", apikey: c.apikey, ...(init?.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

export async function evoState(): Promise<string> {
  const c = evoConfig();
  if (!c) return "disabled";
  try {
    const { ok, data } = await evo(`/instance/connectionState/${c.instance}`);
    return (data?.instance?.state || data?.state || (ok ? "unknown" : "error")) as string;
  } catch {
    return "error";
  }
}

export async function evoConnect(): Promise<{ base64?: string; pairingCode?: string }> {
  const c = evoConfig();
  if (!c) return {};
  try {
    let { ok, status, data } = await evo(`/instance/connect/${c.instance}`);
    if (!ok && (status === 404 || status === 400)) {
      // Instância ainda não existe — cria (já retorna o QR).
      const created = await evo(`/instance/create`, {
        method: "POST",
        body: JSON.stringify({ instanceName: c.instance, integration: "WHATSAPP-BAILEYS", qrcode: true }),
      });
      data = created.data?.qrcode ?? created.data;
    }
    return { base64: data?.base64 || data?.qrcode?.base64, pairingCode: data?.pairingCode || data?.code };
  } catch {
    return {};
  }
}

// Normaliza número BR: aceita com DDD (10/11 díg.) e prefixa 55 se faltar o país.
export function normalizeBrNumber(raw: string): string {
  const d = String(raw).replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return "55" + d;
  return d;
}

export function evoGroup(): string {
  return evoConfig()?.group ?? "";
}

// Lista de números (só dígitos) autorizados a dar comandos que mudam estado.
// Vazio = qualquer membro do grupo pode (grupo é privado dos operadores).
export function evoAdmins(): string[] {
  return (process.env.EVOLUTION_ADMINS || "")
    .split(",").map((s) => s.replace(/\D/g, "")).filter(Boolean);
}

export function webhookToken(): string {
  return process.env.WHATSAPP_WEBHOOK_TOKEN || process.env.RELAY_SECRET || "";
}

export async function evoListGroups(): Promise<{ id: string; subject: string }[]> {
  const c = evoConfig();
  if (!c) return [];
  try {
    const { data } = await evo(`/group/fetchAllGroups/${c.instance}?getParticipants=false`);
    const arr = Array.isArray(data) ? data : (data?.groups ?? []);
    return arr.map((g: any) => ({ id: g?.id ?? "", subject: g?.subject ?? "" })).filter((g: any) => g.id);
  } catch {
    return [];
  }
}

export async function evoLeaveGroup(groupJid: string): Promise<boolean> {
  const c = evoConfig();
  if (!c || !groupJid) return false;
  try {
    const { ok } = await evo(`/group/leaveGroup/${c.instance}?groupJid=${encodeURIComponent(groupJid)}`, { method: "DELETE" });
    return ok;
  } catch {
    return false;
  }
}

// Sai de todos os grupos, menos o configurado. Retorna os que deixou.
export async function evoLeaveOtherGroups(): Promise<{ left: string[]; kept: string }> {
  const keep = evoGroup();
  const left: string[] = [];
  for (const g of await evoListGroups()) {
    if (keep && g.id === keep) continue;
    if (await evoLeaveGroup(g.id)) left.push(g.subject || g.id);
  }
  return { left, kept: keep };
}

// Envia aviso ao grupo configurado (silencioso se não houver grupo).
export async function notifyGroup(text: string): Promise<boolean> {
  const g = evoGroup();
  if (!g) return false;
  const r = await evoSendText(g, text);
  return r.ok;
}

// Configura (idempotente) o webhook de entrada da instância, para o grupo poder
// mandar comandos. Chamado quando o /admin abre a aba WhatsApp.
export async function evoSetWebhook(baseUrl: string): Promise<boolean> {
  const c = evoConfig();
  const tok = webhookToken();
  if (!c || !baseUrl || !tok) return false;
  const url = `${baseUrl.replace(/\/$/, "")}/api/whatsapp/webhook?token=${encodeURIComponent(tok)}`;
  try {
    const { ok } = await evo(`/webhook/set/${c.instance}`, {
      method: "POST",
      body: JSON.stringify({ webhook: { enabled: true, url, events: ["MESSAGES_UPSERT", "GROUPS_UPSERT", "GROUP_PARTICIPANTS_UPDATE"], webhookByEvents: false, webhookBase64: false } }),
    });
    return ok;
  } catch {
    return false;
  }
}

export async function evoSendText(number: string, text: string): Promise<{ ok: boolean; status: number; error?: string }> {
  const c = evoConfig();
  if (!c) return { ok: false, status: 503, error: "Evolution não configurada" };
  try {
    const { ok, status, data } = await evo(`/message/sendText/${c.instance}`, {
      method: "POST",
      body: JSON.stringify({ number, text }),
    });
    return { ok, status, error: ok ? undefined : (data?.message || data?.error || "falha ao enviar") };
  } catch {
    return { ok: false, status: 502, error: "Evolution inacessível" };
  }
}
