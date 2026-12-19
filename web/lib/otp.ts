// OTP de verificação do WhatsApp do cliente (código de 4 dígitos via Evolution).
// Em memória (1 instância pm2). Código some em 5 min; máx. 5 tentativas; reenvio a cada 60s.
import { createHmac, randomInt, timingSafeEqual } from "crypto";

type Entry = { code: string; exp: number; tries: number; lastSent: number };
const codes = new Map<string, Entry>();
const CODE_TTL = 5 * 60 * 1000;
const RESEND_COOLDOWN = 60 * 1000;
const MAX_TRIES = 5;
const TOKEN_TTL = 30 * 60 * 1000;

function secret(): string {
  return process.env.OTP_SECRET || process.env.RELAY_SECRET || process.env.FILE_ENC_KEY || "safeprint-otp-dev";
}

export function otpEnabled(): boolean {
  return process.env.OTP_ENABLED === "1" || process.env.OTP_ENABLED === "true";
}

export function canSend(phone: string): { ok: boolean; wait: number } {
  const e = codes.get(phone);
  if (e) {
    const since = Date.now() - e.lastSent;
    if (since < RESEND_COOLDOWN) return { ok: false, wait: Math.ceil((RESEND_COOLDOWN - since) / 1000) };
  }
  return { ok: true, wait: 0 };
}

export function genCode(phone: string): string {
  const code = String(randomInt(0, 10000)).padStart(4, "0");
  codes.set(phone, { code, exp: Date.now() + CODE_TTL, tries: 0, lastSent: Date.now() });
  return code;
}

export function verifyCode(phone: string, input: string): boolean {
  const e = codes.get(phone);
  if (!e) return false;
  if (Date.now() > e.exp || e.tries >= MAX_TRIES) { codes.delete(phone); return false; }
  e.tries += 1;
  const a = Buffer.from(e.code);
  const b = Buffer.from(String(input || "").replace(/\D/g, ""));
  const ok = a.length === b.length && timingSafeEqual(a, b);
  if (ok) codes.delete(phone);
  return ok;
}

// Token provando que o número foi verificado (HMAC, sem estado no servidor).
export function issueToken(phone: string): string {
  const exp = Date.now() + TOKEN_TTL;
  const h = createHmac("sha256", secret()).update(`${phone}:${exp}`).digest("hex").slice(0, 32);
  return `${exp}.${h}`;
}

export function checkToken(phone: string, token: string): boolean {
  if (!token || !token.includes(".")) return false;
  const [expS, h] = token.split(".");
  const exp = Number(expS);
  if (!exp || Date.now() > exp) return false;
  const expected = createHmac("sha256", secret()).update(`${phone}:${exp}`).digest("hex").slice(0, 32);
  const a = Buffer.from(h);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
