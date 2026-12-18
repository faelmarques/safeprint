"use client";

import { useEffect, useMemo, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { LogoMark } from "@/components/Logo";
import { IconPin } from "@/components/Icons";
import { brl, calcTotal } from "@/lib/pricing";
import { DEFAULT_TIERS, type PriceTier, type Printer } from "@/lib/printers";

type Promo = { enabled: boolean; title: string; description: string };
type Site = { siteName: string; tagline: string; footerNote: string };

const STEPS = [
  { t: "Escaneie o QR da máquina", d: "O QR colado na caixa abre o site já com aquela impressora selecionada. No computador, digite o código de 6 dígitos ao lado do QR." },
  { t: "Envie o arquivo", d: "PDF, JPG ou PNG, até 5 por pedido. Escolha páginas, cópias e quantas páginas por folha. O valor aparece na hora." },
  { t: "Pague no Pix", d: "Informe o WhatsApp, gere o Pix e pague. A liberação é automática assim que o pagamento confirma." },
  { t: "Retire na saída da caixa", d: "O site mostra sua posição na fila e avisa quando as folhas estiverem prontas." },
];

const GUARANTEES = [
  { t: "Pagou, imprimiu", d: "A impressão libera sozinha no instante em que o Pix confirma. Sem operador no meio." },
  { t: "Falhou, devolveu", d: "Se a máquina registra erro, o estorno do Pix é automático. Você não paga pelo que não saiu." },
  { t: "Acabou, apagou", d: "Seu arquivo vai criptografado, imprime e é apagado — em até 24h, sem rastro. EXIF das fotos removido." },
];

const FAQS = [
  { q: "Preciso criar conta ou instalar aplicativo?", a: "Não. Tudo roda no navegador do celular. A única informação pedida é o seu WhatsApp, na hora do pagamento: usamos para avisar sobre o pedido e para falar com você caso precise de reembolso. Sem senha, sem cadastro." },
  { q: "Que tipo de impressão é feita?", a: "Preto e branco, laser, papel A4, somente frente. Você pode colocar 2, 4, 6 ou 9 páginas por folha para gastar menos." },
  { q: "E se a impressão sair com defeito ou não sair?", a: "Se a máquina registrar falha, o Pix é estornado automaticamente. Para outros problemas (folhas faltando, impressão borrada), abra a solicitação no fim do pedido com uma foto e respondemos pelo WhatsApp." },
  { q: "O que acontece com o meu arquivo?", a: "Ele é enviado criptografado, fica guardado só até a impressão e é apagado em seguida, com prazo máximo de 24 horas. Fotos têm os metadados (EXIF) removidos antes do envio." },
  { q: "A máquina está sem papel ou offline. E agora?", a: "O site não aceita novos pedidos para máquinas offline ou sem papel suficiente, então você não paga por algo que não vai sair." },
];

function rangeLabel(t: PriceTier, next?: PriceTier) {
  if (next) return next.minSheets - 1 === t.minSheets ? `${t.minSheets} folha${t.minSheets > 1 ? "s" : ""}` : `${t.minSheets} a ${next.minSheets - 1} folhas`;
  return `${t.minSheets} ou mais folhas`;
}

export default function Landing() {
  const [printers, setPrinters] = useState<Printer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [promo, setPromo] = useState<Promo | null>(null);
  const [site, setSite] = useState<Site>({ siteName: "SafePrint", tagline: "Impressão autoatendimento", footerNote: "Arquivos excluídos em até 24h" });

  useEffect(() => {
    fetch("/api/printers")
      .then((r) => r.json())
      .then((d) => {
        setPrinters(d.printers ?? []);
        setPromo(d.promo ?? null);
        if (d.site) setSite((s) => ({ ...s, ...d.site }));
      })
      .catch(() => setFailed(true))
      .finally(() => setLoaded(true));
  }, []);

  const online = printers.filter((p) => p.status === "online").length;
  const tiers = useMemo(() => {
    const t = printers[0]?.tiers?.length ? printers[0].tiers : DEFAULT_TIERS;
    return [...t].sort((a, b) => a.minSheets - b.minSheets);
  }, [printers]);
  const cheapest = tiers[tiers.length - 1];
  const example = calcTotal(12, tiers);

  return (
    <main className="min-h-screen">
      <SiteHeader nav name={site.siteName} width="max-w-6xl" />

      {promo?.enabled && promo.title && (
        <div className="bg-brand-600 text-white">
          <p className="mx-auto max-w-6xl px-5 py-2 text-sm">
            <span className="font-semibold">{promo.title}</span>
            {promo.description ? <span className="text-white/85">. {promo.description}</span> : null}
          </p>
        </div>
      )}

      {/* HERO */}
      <section className="mx-auto max-w-6xl px-5 pt-14 pb-20 md:pt-24 md:pb-28 grid md:grid-cols-[1.1fr_1fr] gap-14 items-center">
        <div>
          <span className="inline-flex items-center gap-2 text-[13px] font-medium text-ink-600 border border-ink-200 rounded-full pl-2 pr-3 py-1">
            <span className={`size-2 rounded-full ${online > 0 ? "bg-emerald-500 live-dot" : "bg-ink-300"}`} />
            {!loaded ? "Verificando máquinas…" : online > 0 ? `${online} máquina${online > 1 ? "s" : ""} on-line agora · Franca/SP` : "Nenhuma máquina on-line no momento"}
          </span>
          <h1 className="font-semibold tracking-[-0.035em] text-[clamp(2.7rem,7.5vw,4.25rem)] leading-[1.0] mt-6 text-balance">
            Impressão self-service,<br className="hidden sm:block" /> <span className="text-brand-600">sem fila e sem app.</span>
          </h1>
          <p className="text-ink-600 text-[17px] md:text-[18px] leading-relaxed mt-6 max-w-md">
            Mande o arquivo pelo celular, pague no Pix e retire as folhas na caixa. A máquina imprime sozinha quando o pagamento cai.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-9">
            <a href="/imprimir" className="bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg px-7 py-3.5 text-[15px] transition-colors">Imprimir agora</a>
            <a href="#precos" className="btn-ghost !py-3.5 !px-6 !text-[15px]">Ver preços</a>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 mt-11 max-w-lg">
            {[
              ["Sem conta", "nem app"],
              ["Pix", "na hora"],
              ["Estorno", "automático"],
              ["Arquivo", "apagado em 24h"],
            ].map(([a, b]) => (
              <div key={a} className="border-l border-ink-200 pl-3">
                <dt className="font-semibold text-[15px] text-ink-900 leading-tight">{a}</dt>
                <dd className="text-[13px] text-ink-500 leading-tight mt-0.5">{b}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Comprovante: o recibo do Pix e a folha que sai da máquina são o mesmo objeto. */}
        <div className="receipt-wrap mx-auto w-full max-w-[340px] md:ml-auto md:rotate-1" role="img" aria-label="Exemplo de comprovante de um pedido de 12 folhas">
          <div className="receipt px-6 pt-6 pb-7 text-[13px] text-ink-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <LogoMark size={22} />
                <span className="font-sans font-semibold text-[15px] text-ink-900">SafePrint</span>
              </div>
              <span className="mono text-[11px] text-ink-400">#A7K2</span>
            </div>
            <p className="mt-4 text-ink-500">Exemplo de pedido</p>
            <div className="dash my-3" />
            <dl className="space-y-1.5">
              <Row k="Máquina" v={printers[0]?.name ?? "UniFACEF — Bloco A"} />
              <Row k="Arquivo" v="trabalho-final.pdf" />
              <Row k="Páginas" v="12" />
              <Row k="Cópias" v="1" />
              <Row k="Folhas" v={`12 × ${brl(example.unitCents)}`} />
            </dl>
            <div className="dash my-3" />
            <div className="flex items-baseline justify-between">
              <span className="text-ink-600">Total</span>
              <span className="text-[24px] font-semibold tracking-tight text-ink-900">{brl(example.totalCents)}</span>
            </div>
            <div className="dash my-3" />
            <div className="flex items-center justify-between">
              <span className="text-ink-500">Pix confirmado</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-600 font-semibold"><span className="size-1.5 rounded-full bg-emerald-500" />pago</span>
            </div>
            <div className="flex items-center justify-between text-ink-500 mt-1">
              <span>Na fila</span>
              <span className="mono">próxima</span>
            </div>
          </div>
        </div>
      </section>

      {/* OPERAÇÃO — faixa escura, dá gravidade de plataforma */}
      <section className="bg-[#14171f] text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <p className="text-[13px] font-medium uppercase tracking-[0.18em] text-white/40">Como funciona por dentro</p>
          <div className="grid md:grid-cols-3 gap-x-10 gap-y-10 mt-8">
            {GUARANTEES.map((g, i) => (
              <div key={g.t} className="relative">
                <span className="mono text-[13px] text-brand-400">0{i + 1}</span>
                <h3 className="text-[22px] font-semibold tracking-tight mt-3">{g.t}</h3>
                <p className="text-[15px] leading-relaxed text-white/55 mt-2.5">{g.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA */}
      <section id="como" className="border-t border-ink-100 scroll-mt-14">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24 grid md:grid-cols-[1fr_1.7fr] gap-12">
          <div>
            <h2 className="font-semibold tracking-tight text-[30px] leading-[1.1]">Do celular ao papel em quatro passos</h2>
            <p className="text-ink-600 mt-4 max-w-xs">Leva cerca de um minuto, contando o Pix.</p>
          </div>
          <ol className="divide-y divide-ink-100 border-y border-ink-100">
            {STEPS.map((s, i) => (
              <li key={s.t} className="py-6 grid grid-cols-[2.5rem_1fr] gap-4 items-start">
                <span className="mono text-sm text-brand-600 font-medium pt-1">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p className="font-semibold text-[17px] tracking-tight">{s.t}</p>
                  <p className="text-[15px] text-ink-600 mt-1.5 leading-relaxed max-w-lg">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* PREÇOS */}
      <section id="precos" className="border-t border-ink-100 bg-surface scroll-mt-14">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24 grid md:grid-cols-[1fr_1.7fr] gap-12">
          <div>
            <h2 className="font-semibold tracking-tight text-[30px] leading-[1.1]">Mais folhas, menos por folha</h2>
            <p className="text-ink-600 mt-4 max-w-xs">O valor é por folha de papel, não por página. Com 2 páginas por folha, o pedido sai mais barato.</p>
            <a href="/imprimir" className="inline-flex items-center gap-1.5 text-brand-600 font-medium text-[15px] mt-5 hover:underline">Calcular meu pedido →</a>
          </div>
          <div>
            <div className="border-y border-ink-100 divide-y divide-ink-100">
              {tiers.map((t, i) => {
                const best = t.minSheets === cheapest.minSheets;
                return (
                  <div key={t.minSheets} className={`flex items-center justify-between gap-4 py-5 ${best ? "-mx-4 px-4 rounded-lg bg-brand-50/60 dark:bg-brand-500/10" : ""}`}>
                    <div className="flex items-center gap-3">
                      <span className="text-[15px] md:text-[17px]">{rangeLabel(t, tiers[i + 1])}</span>
                      {best && <span className="chip !border-brand-200 !bg-brand-50 !text-brand-700 dark:!bg-brand-500/15 dark:!text-brand-300">melhor preço</span>}
                    </div>
                    <span className="mono text-[20px] md:text-[22px] font-semibold tracking-tight">{brl(t.pricePerSheetCents)}</span>
                  </div>
                );
              })}
            </div>
            <p className="text-[13px] text-ink-500 mt-5">Preto e branco · laser · A4 · somente frente. Cupons entram na etapa de ajustes.</p>
          </div>
        </div>
      </section>

      {/* MÁQUINAS */}
      <section id="maquinas" className="border-t border-ink-100 scroll-mt-14">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24 grid md:grid-cols-[1fr_1.7fr] gap-12">
          <div>
            <h2 className="font-semibold tracking-tight text-[30px] leading-[1.1]">Onde imprimir</h2>
            <p className="text-ink-600 mt-4 max-w-xs">Cada máquina tem um QR e um código de 6 dígitos colados na caixa.</p>
          </div>
          <ul className="divide-y divide-ink-100 border-y border-ink-100">
            {!loaded && [0, 1].map((i) => (
              <li key={i} className="py-6"><div className="h-4 w-48 rounded bg-ink-100" /><div className="h-3 w-72 max-w-full rounded bg-ink-100 mt-3" /></li>
            ))}
            {loaded && failed && <li className="py-6 text-sm text-ink-600">Não foi possível carregar as máquinas agora. Atualize a página em instantes.</li>}
            {loaded && !failed && !printers.length && <li className="py-6 text-sm text-ink-600">Nenhuma máquina cadastrada ainda.</li>}
            {printers.map((p) => (
              <li key={p.id} className="py-6 flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-[17px] tracking-tight">{p.name}</p>
                  <p className="text-[15px] text-ink-600 mt-1">{p.location}</p>
                  {p.address && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.address)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm text-brand-600 hover:underline mt-2.5"
                    >
                      <IconPin size={14} />{p.address}
                    </a>
                  )}
                </div>
                <span className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-medium ${p.status === "online" ? "text-emerald-700 dark:text-emerald-400" : "text-ink-500"}`}>
                  <span className={`size-1.5 rounded-full ${p.status === "online" ? "bg-emerald-500 live-dot" : "bg-ink-300"}`} />
                  {p.status === "online" ? "Disponível" : p.status === "maintenance" ? "Em pausa" : "Offline"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* DÚVIDAS */}
      <section id="duvidas" className="border-t border-ink-100 bg-surface scroll-mt-14">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24 grid md:grid-cols-[1fr_1.7fr] gap-12">
          <h2 className="font-semibold tracking-tight text-[30px] leading-[1.1]">Perguntas frequentes</h2>
          <div className="divide-y divide-ink-100 border-y border-ink-100">
            {FAQS.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="font-semibold text-[16px] tracking-tight cursor-pointer list-none flex justify-between items-center gap-4">
                  {f.q}
                  <span className="text-ink-400 text-xl leading-none shrink-0 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="text-[15px] text-ink-600 mt-3 leading-relaxed pr-8 max-w-xl">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final */}
      <section className="border-t border-ink-100">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <h2 className="font-semibold tracking-[-0.02em] text-[28px] md:text-[34px] leading-tight max-w-md">Tem o que imprimir? Leva um minuto.</h2>
          <a href="/imprimir" className="bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg px-8 py-4 text-[16px] transition-colors self-start sm:self-auto">Imprimir agora</a>
        </div>
      </section>

      <footer className="bg-[#14171f] text-white/60">
        <div className="mx-auto max-w-6xl px-5 py-12 flex flex-col md:flex-row gap-4 md:items-center md:justify-between text-sm">
          <div className="flex items-center gap-2.5">
            <LogoMark size={20} />
            <span className="font-semibold text-white">{site.siteName}</span>
            <span className="text-white/35">· {site.tagline}</span>
          </div>
          <p>{site.footerNote} · <a href="/privacidade" className="underline hover:text-white">Política de privacidade</a></p>
        </div>
      </footer>
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-ink-500">{k}</dt>
      <dd className="text-right text-ink-900 break-all">{v}</dd>
    </div>
  );
}
