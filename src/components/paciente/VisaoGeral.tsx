import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ContratoSection } from "@/components/paciente/ContratoSection";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle, CalendarDays, ChevronRight, ClipboardCheck, ClipboardList, Info, Minus, MessagesSquare, Ruler,
  TrendingDown, TrendingUp, Utensils,
} from "lucide-react";
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import type { SectionId } from "./PacienteSidebar";
import { historicoDePeso } from "@/lib/painel";
import { checkinPendente, mediaDoCheckin, pontosDeAtencao, type Checkin } from "@/lib/checkin";
import { listarCheckins } from "@/lib/checkinApi";
import { notasBaixas, vazio, type Respostas } from "@/lib/formularios";
import { RETORNO_SECOES } from "@/lib/retornoModelo";
import { pendenciasDaFicha } from "@/lib/fichaResumo";
import { rotuloFase } from "@/lib/fases";
import { formatarData } from "@/lib/vencimento";

interface Props {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  paciente: any;
  onNavigate: (section: SectionId) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Respostas da anamnese que mais pesam no dia a dia da consulta. */
const DA_ANAMNESE: [string, string][] = [
  ["obj_objetivo", "Objetivo"],
  ["obj_prazos", "Prazo"],
  ["ali_alergias", "Alergias e intolerâncias"],
  ["med_condicoes", "Condições de saúde"],
  ["med_medicamentos", "Medicamentos"],
  ["ali_detesta", "Não gosta de"],
  ["ali_intestino", "Intestino"],
  ["ali_suplementos", "Suplementos"],
  ["treino_atividades", "Treino"],
];

const num = (v: unknown) => String(v).replace(".", ",");
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

interface Dados {
  pesos: { data: string; peso: number }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  avaliacoes: any[];
  ultimaConsulta: string | null;
  proximaConsulta: string | null;
  proximoRetorno: string | null;
  temPlano: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  anamnese: any | null;
  ultimoRetorno: { data_hora: string; respostas: Respostas } | null;
  checkins: Checkin[];
  semTabelaCheckin: boolean;
}

/**
 * Visão geral: a ficha de leitura da paciente. Em uma tela, o que pede ação,
 * os números do corpo, o que ela contou na anamnese, o que foi combinado no
 * último retorno e como foi a última semana.
 */
export function VisaoGeral({ paciente, onNavigate }: Props) {
  const [d, setD] = useState<Dados | null>(null);

  const carregar = useCallback(async () => {
    const agora = new Date().toISOString();
    const [avs, acomp, chk, ultimaRealizada, proximaAgendada, planos, anam, rets] = await Promise.all([
      supabase.from("avaliacoes_fisicas")
        .select("id, data_avaliacao, peso, created_at, percentual_gordura_dobras, bio_percentual_gordura, massa_magra_kg, bio_massa_muscular, circ_cintura, circ_quadril, imc")
        .eq("paciente_id", paciente.id).order("data_avaliacao", { ascending: false }).limit(30),
      supabase.from("acompanhamentos").select("data_registro, peso, created_at").eq("paciente_id", paciente.id)
        .not("peso", "is", null).order("data_registro", { ascending: false }).limit(60),
      listarCheckins(paciente.id, 12),
      supabase.from("consultas").select("data_hora").eq("paciente_id", paciente.id).eq("status", "realizado").lte("data_hora", agora).order("data_hora", { ascending: false }).limit(1),
      supabase.from("consultas").select("data_hora").eq("paciente_id", paciente.id).eq("status", "agendado").gt("data_hora", agora).order("data_hora", { ascending: true }).limit(1),
      supabase.from("planos_alimentares").select("id").eq("paciente_id", paciente.id).eq("status", "ativo").eq("is_template", false).limit(1),
      supabase.from("anamneses").select("*").eq("paciente_id", paciente.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      db.from("retornos").select("data_hora, respostas").eq("paciente_id", paciente.id).order("data_hora", { ascending: false }).limit(20),
    ]);
    const avaliacoes = avs.data || [];
    const retornos: { data_hora: string; respostas: Respostas | null }[] = rets.error ? [] : rets.data || [];
    const ultimoRetorno = retornos.find((r) => r.data_hora <= agora && r.respostas && Object.values(r.respostas).some((v) => !vazio(v)));
    const futuros = retornos.filter((r) => r.data_hora > agora).sort((a, b) => a.data_hora.localeCompare(b.data_hora));
    setD({
      pesos: historicoDePeso(avaliacoes, acomp.data || [], chk.checkins),
      avaliacoes,
      ultimaConsulta: ultimaRealizada.data?.[0]?.data_hora ?? null,
      proximaConsulta: proximaAgendada.data?.[0]?.data_hora ?? null,
      proximoRetorno: futuros[0]?.data_hora ?? null,
      temPlano: (planos.data || []).length > 0,
      anamnese: anam.data ?? null,
      ultimoRetorno: ultimoRetorno ? { data_hora: ultimoRetorno.data_hora, respostas: ultimoRetorno.respostas ?? {} } : null,
      checkins: chk.checkins,
      semTabelaCheckin: chk.semTabela,
    });
  }, [paciente.id]);

  useEffect(() => { carregar(); }, [carregar]);

  const pendencias = useMemo(() => {
    if (!d) return [];
    const proximo = [d.proximaConsulta, d.proximoRetorno].filter(Boolean).sort()[0] ?? null;
    return pendenciasDaFicha({
      paciente,
      anamnese: d.anamnese,
      ultimaAvaliacao: d.avaliacoes[0]?.data_avaliacao ?? null,
      checkinPendente: !d.semTabelaCheckin && checkinPendente(d.checkins),
      checkinsNaoVistos: d.checkins.filter((c) => !c.visto_nutri).length,
      temPlanoAtivo: d.temPlano,
      proximoEncontro: proximo,
    });
  }, [d, paciente]);

  if (!d) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Card key={i} className="rounded-xl"><CardContent className="p-5">
            <div className="mb-3 h-4 w-24 animate-pulse rounded bg-muted" />
            <div className="h-8 w-16 animate-pulse rounded bg-muted" />
          </CardContent></Card>
        ))}
      </div>
    );
  }

  const [pesoAtual, pesoAnterior] = d.pesos;
  const pesoInicial = d.pesos[d.pesos.length - 1];
  const variacao = pesoAtual && pesoAnterior ? Math.round((pesoAtual.peso - pesoAnterior.peso) * 10) / 10 : null;
  const desdeInicio = pesoAtual && pesoInicial && d.pesos.length > 1 ? Math.round((pesoAtual.peso - pesoInicial.peso) * 10) / 10 : null;
  const serie = [...d.pesos].reverse().slice(-20).map((p) => ({ data: formatarData(p.data), peso: p.peso }));

  const [av, avAnt] = d.avaliacoes;
  const gordura = (a: typeof av) => a?.percentual_gordura_dobras ?? a?.bio_percentual_gordura ?? null;
  const magra = (a: typeof av) => a?.massa_magra_kg ?? null;

  const proximo = [d.proximaConsulta, d.proximoRetorno].filter(Boolean).sort()[0] as string | undefined;
  const ultimoCheckin = d.checkins[0];
  const respostasAnamnese: Respostas = d.anamnese?.respostas ?? {};
  const itensAnamnese = DA_ANAMNESE.filter(([k]) => !vazio(respostasAnamnese[k]));
  const notasCheckin = d.checkins.map((c) => c.seguiu_plano).filter((n): n is number => n != null).slice(0, 4);
  const adesao = notasCheckin.length ? Math.round((notasCheckin.reduce((a, b) => a + b, 0) / notasCheckin.length) * 20) : null;

  return (
    <div className="space-y-5">
      <ContratoSection paciente={paciente} compacto onAbrir={() => onNavigate("contrato")} />

      {/* O que pede ação */}
      {pendencias.length > 0 && (
        <Card className="rounded-xl border-warning/30">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4 text-warning" /> Para resolver</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1.5 sm:grid-cols-2">
            {pendencias.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onNavigate(p.secao)}
                className="group flex items-start gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-border hover:bg-muted/50"
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${p.peso === "alta" ? "bg-destructive" : "bg-warning"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground">{p.texto}</span>
                  {p.detalhe && <span className="block text-xs text-muted-foreground">{p.detalhe}</span>}
                </span>
                <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </button>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Números */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi titulo="Peso atual" onClick={() => onNavigate("acompanhamento")}
          valor={pesoAtual ? `${num(pesoAtual.peso)} kg` : "—"}
          rodape={pesoAtual ? `em ${formatarData(pesoAtual.data)}` : "sem registro"}
          extra={variacao !== null && <Delta v={variacao} unidade="kg" menorMelhor />} />
        <Kpi titulo="Desde o início" onClick={() => onNavigate("acompanhamento")}
          valor={desdeInicio !== null ? `${desdeInicio > 0 ? "+" : ""}${num(desdeInicio)} kg` : "—"}
          rodape={pesoInicial && d.pesos.length > 1 ? `de ${num(pesoInicial.peso)} kg em ${formatarData(pesoInicial.data)}` : "precisa de dois registros"} />
        <Kpi titulo="Adesão ao plano" onClick={() => onNavigate("checkin")}
          valor={adesao !== null ? `${adesao}%` : "—"}
          rodape={adesao !== null ? (notasCheckin.length === 1 ? "nota do último check-in" : `média dos últimos ${notasCheckin.length} check-ins`) : "sem check-in"} />
        <Kpi titulo="Próximo encontro" onClick={() => onNavigate(d.proximoRetorno && proximo === d.proximoRetorno ? "retornos" : "consultas")}
          valor={proximo ? dataHora(proximo) : "Nenhum"}
          rodape={d.ultimaConsulta ? `última consulta em ${new Date(d.ultimaConsulta).toLocaleDateString("pt-BR")}` : "nenhuma consulta realizada"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Corpo */}
        <Card className="rounded-xl">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><Ruler className="h-4 w-4 text-primary" /> Corpo</CardTitle>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onNavigate("avaliacoes")}>Avaliações <ChevronRight className="ml-0.5 h-3.5 w-3.5" /></Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {serie.length > 1 ? (
              <div className="h-24">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={serie} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                    <YAxis hide domain={["dataMin - 1", "dataMax + 1"]} />
                    <Tooltip formatter={(v: number) => [`${num(v)} kg`, "Peso"]} labelFormatter={(l) => String(l)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                    <Line type="monotone" dataKey="peso" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2.5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">O gráfico aparece a partir do segundo peso registrado.</p>
            )}
            {av ? (
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">
                  Última avaliação em {formatarData(av.data_avaliacao)}{avAnt ? `, comparada com ${formatarData(avAnt.data_avaliacao)}` : ""}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Medida rotulo="% gordura" valor={gordura(av)} anterior={gordura(avAnt)} unidade="%" menorMelhor />
                  <Medida rotulo="Massa magra" valor={magra(av)} anterior={magra(avAnt)} unidade="kg" />
                  <Medida rotulo="Cintura" valor={av.circ_cintura} anterior={avAnt?.circ_cintura} unidade="cm" menorMelhor />
                  <Medida rotulo="Quadril" valor={av.circ_quadril} anterior={avAnt?.circ_quadril} unidade="cm" />
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhuma avaliação física ainda.</p>
            )}
          </CardContent>
        </Card>

        {/* Última semana */}
        <Card className="rounded-xl">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><ClipboardCheck className="h-4 w-4 text-primary" /> Último check-in</CardTitle>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onNavigate("checkin")}>Check-ins <ChevronRight className="ml-0.5 h-3.5 w-3.5" /></Button>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {ultimoCheckin ? (
              <>
                <p className="flex flex-wrap items-center gap-1.5 text-xs">
                  <b>Semana de {formatarData(ultimoCheckin.semana)}</b>
                  {mediaDoCheckin(ultimoCheckin) != null && <Badge variant="outline" className="text-[10px]">média {num(mediaDoCheckin(ultimoCheckin))}</Badge>}
                  {ultimoCheckin.peso != null && <Badge variant="outline" className="text-[10px]">{num(ultimoCheckin.peso)} kg</Badge>}
                  {!ultimoCheckin.visto_nutri && <Badge className="text-[10px]">novo</Badge>}
                </p>
                {pontosDeAtencao(ultimoCheckin).length === 0 ? (
                  <p className="text-muted-foreground">Nenhuma nota baixa nem dificuldade relatada.</p>
                ) : pontosDeAtencao(ultimoCheckin).map((p) => (
                  <p key={p.rotulo} className="text-xs">
                    <span className="font-medium">{p.rotulo}{p.nota != null ? ` (${p.nota}/5)` : ""}:</span>{" "}
                    <span className="text-muted-foreground">{p.texto ?? "sem comentário"}</span>
                  </p>
                ))}
                {ultimoCheckin.conquista && <p className="text-xs"><span className="font-medium">Conquista:</span> <span className="text-muted-foreground">{ultimoCheckin.conquista}</span></p>}
              </>
            ) : (
              <p className="text-muted-foreground">
                {paciente.account_status === "ativo" ? "Ainda não respondeu nenhum check-in." : "Check-in é pelo portal, e ela não usa o portal."}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Último retorno */}
        <Card className="rounded-xl">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><MessagesSquare className="h-4 w-4 text-primary" /> Combinado no último retorno</CardTitle>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onNavigate("retornos")}>Retornos <ChevronRight className="ml-0.5 h-3.5 w-3.5" /></Button>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {d.ultimoRetorno ? (
              <>
                <p className="text-xs text-muted-foreground">{new Date(d.ultimoRetorno.data_hora).toLocaleDateString("pt-BR")}
                  {!vazio(d.ultimoRetorno.respostas.adesao_geral) && ` · adesão ${d.ultimoRetorno.respostas.adesao_geral}/5`}
                </p>
                {([["metas", "Metas"], ["ajustes_plano", "Ajustes no plano"], ["orientacoes", "Orientações"], ["suplementacao", "Suplementação"]] as const)
                  .filter(([k]) => !vazio(d.ultimoRetorno!.respostas[k]))
                  .map(([k, t]) => (
                    <div key={k}><p className="text-xs font-medium text-muted-foreground">{t}</p><p className="whitespace-pre-wrap">{String(d.ultimoRetorno!.respostas[k])}</p></div>
                  ))}
                {notasBaixas(RETORNO_SECOES, d.ultimoRetorno.respostas).length > 0 && (
                  <p className="text-xs text-warning">
                    Atenção: {notasBaixas(RETORNO_SECOES, d.ultimoRetorno.respostas).map((b) => `${b.campo.rotulo} ${b.nota}/5`).join(", ")}
                  </p>
                )}
                {(["metas", "ajustes_plano", "orientacoes", "suplementacao"] as const).every((k) => vazio(d.ultimoRetorno!.respostas[k])) && (
                  <p className="text-muted-foreground">A conduta não foi preenchida nesse retorno.</p>
                )}
              </>
            ) : <p className="text-muted-foreground">Nenhum retorno preenchido ainda.</p>}
          </CardContent>
        </Card>

        {/* Anamnese */}
        <Card className="rounded-xl">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="flex items-center gap-2 text-sm"><ClipboardList className="h-4 w-4 text-primary" /> Da anamnese</CardTitle>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onNavigate("anamnese")}>Anamnese <ChevronRight className="ml-0.5 h-3.5 w-3.5" /></Button>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {itensAnamnese.length ? itensAnamnese.map(([k, t]) => (
              <div key={k} className="grid grid-cols-[130px_1fr] gap-2">
                <p className="text-xs text-muted-foreground">{t}</p>
                <p className="line-clamp-3 whitespace-pre-wrap">{String(respostasAnamnese[k])}</p>
              </div>
            )) : (
              <p className="flex items-center gap-1.5 text-muted-foreground"><Info className="h-3.5 w-3.5" /> Anamnese no modelo novo ainda não preenchida.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1"><Utensils className="h-3.5 w-3.5" /> Plano: {d.temPlano ? "ativo" : "nenhum ativo"}</span>
        <span>·</span>
        <span>Fase R.E.A.L.: <b className="text-foreground">{rotuloFase(paciente.fase_real)}</b></span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onNavigate("retornos")}><MessagesSquare className="mr-1 h-4 w-4" /> Novo retorno</Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("avaliacoes")}><Ruler className="mr-1 h-4 w-4" /> Nova avaliação</Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate("consultas")}><CalendarDays className="mr-1 h-4 w-4" /> Consultas</Button>
        </div>
      </div>
    </div>
  );
}

function Kpi({ titulo, valor, rodape, extra, onClick }: { titulo: string; valor: string; rodape: string; extra?: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-xl border bg-card p-4 text-left transition hover:border-primary/40 hover:shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{titulo}</span>
        {extra}
      </div>
      <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{valor}</p>
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{rodape}</p>
    </button>
  );
}

function Delta({ v, unidade, menorMelhor }: { v: number; unidade: string; menorMelhor?: boolean }) {
  if (v === 0) return <span className="inline-flex items-center text-[11px] text-muted-foreground"><Minus className="h-3 w-3" /></span>;
  const bom = menorMelhor ? v < 0 : v > 0;
  const Icone = v > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-medium tabular-nums ${bom ? "text-success" : "text-destructive"}`}>
      <Icone className="h-3 w-3" />{v > 0 ? "+" : ""}{num(v)} {unidade}
    </span>
  );
}

function Medida({ rotulo, valor, anterior, unidade, menorMelhor }: {
  rotulo: string; valor: unknown; anterior?: unknown; unidade: string; menorMelhor?: boolean;
}) {
  const v = Number(valor) || null;
  const a = Number(anterior) || null;
  const diff = v !== null && a !== null ? Math.round((v - a) * 10) / 10 : null;
  return (
    <div className="rounded-lg bg-muted/40 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{rotulo}</p>
      <p className="text-sm font-semibold tabular-nums">{v !== null ? `${num(v)} ${unidade}` : "—"}</p>
      {diff !== null && <Delta v={diff} unidade={unidade} menorMelhor={menorMelhor} />}
    </div>
  );
}
