import { NextResponse } from "next/server";
import { store, listPrinters } from "@/lib/store";
import { evoGroup, evoAdmins, webhookToken, notifyGroup, evoLeaveGroup } from "@/lib/evolution";

export async function GET() {
  return NextResponse.json({ ok: true });
}

// Webhook da Evolution (MESSAGES_UPSERT). Protegido por ?token= (configurado no set do webhook).
// Só reage a mensagens do grupo configurado. Comandos: status, recarregar [n], pausar, voltar, hoje, ajuda.
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!webhookToken() || url.searchParams.get("token") !== webhookToken()) {
    return NextResponse.json({ ok: true }); // responde 200 p/ a Evolution não ficar re-tentando
  }
  const body = await req.json().catch(() => ({} as any));
  const event = String(body?.event ?? "").toLowerCase();
  const d = Array.isArray(body.data) ? body.data[0] : body.data;
  const group = evoGroup();

  // Eventos de grupo (entrou/mudou): se não for o grupo autorizado, o bot sai na hora.
  if (event.includes("group")) {
    const jid: string = d?.id || d?.groupJid || d?.key?.remoteJid || "";
    if (jid.endsWith("@g.us") && group && jid !== group) await evoLeaveGroup(jid);
    return NextResponse.json({ ok: true });
  }

  if (event !== "messages.upsert") return NextResponse.json({ ok: true });

  const key = d?.key ?? {};
  if (key.fromMe) return NextResponse.json({ ok: true });
  const remoteJid: string = key.remoteJid ?? "";
  // Mensagem em grupo não autorizado -> sai do grupo e ignora.
  if (remoteJid.endsWith("@g.us") && group && remoteJid !== group) {
    await evoLeaveGroup(remoteJid);
    return NextResponse.json({ ok: true });
  }
  if (!group || remoteJid !== group) return NextResponse.json({ ok: true }); // DM ou sem grupo: ignora

  const text: string = (d?.message?.conversation || d?.message?.extendedTextMessage?.text || "").trim();
  if (!text) return NextResponse.json({ ok: true });

  const sender = String(key.participant ?? "").replace(/\D/g, "");
  const parts = text.replace(/^\//, "").trim().split(/\s+/);
  const cmd = (parts[0] || "").toLowerCase();
  const arg = parts[1];

  const admins = evoAdmins();
  const isAdminSender = admins.length === 0 || admins.some((a) => a.slice(-11) === sender.slice(-11));

  try {
    if (cmd === "ajuda" || cmd === "comandos" || cmd === "help") {
      await notifyGroup(
        "🤖 *SafePrint — comandos*\n" +
        "• *status* — situação das máquinas\n" +
        "• *recarregar [n]* — repõe papel (ex: recarregar 500) e reativa vendas\n" +
        "• *pausar* — interrompe vendas\n" +
        "• *voltar* — reativa vendas\n" +
        "• *hoje* — faturamento e folhas do dia"
      );
      return NextResponse.json({ ok: true });
    }

    if (cmd === "status") {
      const printers = await listPrinters();
      const jobs = await store.jobs.all();
      const lines = printers.map((p) => {
        const q = jobs.filter((j) => j.printerId === p.id && (j.status === "queued" || j.status === "printing")).length;
        const emoji = p.status === "online" ? "🟢" : p.status === "maintenance" ? "🟡" : "🔴";
        const seen = p.lastSeenAt ? agoLabel(Date.now() - new Date(p.lastSeenAt).getTime()) : "sem contato";
        return `${emoji} *${p.name}*\n   📄 ${p.paperCurrent}/${p.paperCapacity} folhas · fila ${q} · visto ${seen}`;
      });
      await notifyGroup("📊 *SafePrint — status*\n" + (lines.join("\n") || "Nenhuma máquina."));
      return NextResponse.json({ ok: true });
    }

    if (cmd === "hoje" || cmd === "saldo") {
      const jobs = await store.jobs.all();
      const today = new Date().toISOString().slice(0, 10);
      const paid = jobs.filter((j) => ["queued", "printing", "done"].includes(j.status) && j.createdAt.slice(0, 10) === today);
      const rev = paid.reduce((s, j) => s + (j.totalCents ?? 0), 0);
      const sheets = paid.reduce((s, j) => s + (j.sheets ?? 0), 0);
      await notifyGroup(`💰 *Hoje*\n   ${paid.length} pedido(s) · ${sheets} folha(s)\n   R$ ${(rev / 100).toFixed(2).replace(".", ",")}`);
      return NextResponse.json({ ok: true });
    }

    // --- comandos que mudam estado ---
    if (cmd === "recarregar" || cmd === "papel") {
      if (!isAdminSender) { await notifyGroup("🔒 Só operadores autorizados podem recarregar."); return NextResponse.json({ ok: true }); }
      const printers = await listPrinters();
      const done: string[] = [];
      for (const p of printers) {
        const n = arg && /^\d+$/.test(arg) ? Math.min(Number(arg), p.paperCapacity) : p.paperCapacity;
        await store.paper.set(p.id, n);
        await store.meta.set(p.id, { status: "online" });
        done.push(`${p.name}: ${n}/${p.paperCapacity} folhas, vendas ativas`);
      }
      await notifyGroup("✅ *Papel recarregado*\n   " + done.join("\n   "));
      return NextResponse.json({ ok: true });
    }

    if (cmd === "pausar" || cmd === "parar") {
      if (!isAdminSender) { await notifyGroup("🔒 Só operadores autorizados podem pausar."); return NextResponse.json({ ok: true }); }
      const printers = await listPrinters();
      for (const p of printers) await store.meta.set(p.id, { status: "maintenance" });
      await notifyGroup("⏸️ Vendas *pausadas* em todas as máquinas.");
      return NextResponse.json({ ok: true });
    }

    if (cmd === "voltar" || cmd === "online" || cmd === "retomar") {
      if (!isAdminSender) { await notifyGroup("🔒 Só operadores autorizados podem reativar."); return NextResponse.json({ ok: true }); }
      const printers = await listPrinters();
      for (const p of printers) await store.meta.set(p.id, { status: "online" });
      await notifyGroup("▶️ Vendas *reativadas*.");
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    console.error("whatsapp cmd erro:", e);
  }

  return NextResponse.json({ ok: true });
}

function agoLabel(ms: number): string {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  return `há ${Math.floor(h / 24)}d`;
}
