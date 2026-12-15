import { AvaliacaoVisual } from "@/components/AvaliacaoVisual";
import { baixarAvaliacaoHtml } from "@/lib/avaliacaoArquivo";
import { MEDIDAS_CORPO } from "@/lib/checkin";
import { isoLocal } from "@/lib/datas";
import { alturaEmCm, apagarRascunho, lerRascunho, numeroBr, quandoFoi, useRascunho } from "@/lib/rascunho";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Plus, ArrowLeft, Save, Trash2, TrendingUp, TrendingDown, Scale, Activity, BarChart3, ChevronRight, Calendar, Eye, FileDown, Upload, Sparkles, X, Loader2,
} from "lucide-react";
import { ExportPdfModal } from "@/components/pdf/ExportPdfModal";
import { ImportarAvaliacaoModal } from "@/components/paciente/ImportarAvaliacaoModal";
import {
  calcIdade, calcIMC, pesoIdeal, calcRCQ, calcCMB, calcComposicao, classificarGordura,
  normalizarSexo, type Protocolo,
} from "@/lib/antropometria";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AvisarPacienteToggle } from "@/components/AvisarPacienteToggle";
import { avisarPaciente } from "@/lib/notificacoes";
import { AvisarAgoraButton } from "@/components/AvisarAgoraButton";

// Parse YYYY-MM-DD as local date to avoid timezone shifting by -1 day
const parseLocalDate = (s: string | null | undefined): Date => {
  if (!s) return new Date(NaN);
  const iso = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(+iso[1], +iso[2] - 1, +iso[3]);
  return new Date(s);
};
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";

interface Props { paciente: any; }

// ─── Protocols & Formulas ───────────────────────────────────────────
const PROTOCOLS: Record<string, { label: string; fields: string[] }> = {
  pollock3: { label: "Pollock 3 dobras", fields: ["dobra_peitoral", "dobra_abdominal", "dobra_coxa"] },
  pollock7: { label: "Pollock 7 dobras", fields: ["dobra_peitoral", "dobra_axilar_media", "dobra_triceps", "dobra_subescapular", "dobra_abdominal", "dobra_suprailiaca", "dobra_coxa"] },
  petroski: { label: "Petroski", fields: ["dobra_subescapular", "dobra_triceps", "dobra_suprailiaca", "dobra_panturrilha"] },
  guedes: { label: "Guedes", fields: ["dobra_subescapular", "dobra_suprailiaca", "dobra_abdominal"] },
  durnin: { label: "Durnin & Womersley", fields: ["dobra_biceps", "dobra_triceps", "dobra_subescapular", "dobra_suprailiaca"] },
  faulkner: { label: "Faulkner", fields: ["dobra_triceps", "dobra_subescapular", "dobra_suprailiaca", "dobra_abdominal"] },
};

const FOLD_FIELDS: { key: string; label: string }[] = [
  { key: "dobra_triceps", label: "Tricipital" },
  { key: "dobra_biceps", label: "Bicipital" },
  { key: "dobra_abdominal", label: "Abdominal" },
  { key: "dobra_subescapular", label: "Subescapular" },
  { key: "dobra_axilar_media", label: "Axilar média" },
  { key: "dobra_coxa", label: "Coxa" },
  { key: "dobra_toracica", label: "Torácica" },
  { key: "dobra_suprailiaca", label: "Suprailíaca" },
  { key: "dobra_panturrilha", label: "Panturrilha" },
  { key: "dobra_supraespinhal", label: "Supraespinhal" },
  { key: "dobra_peitoral", label: "Peitoral" },
];

// A lista mora em src/lib/checkin.ts: o check-in da paciente usa as mesmas medidas.
const CIRC_FIELDS = MEDIDAS_CORPO;

const BIO_FIELDS: { key: string; label: string; unit: string }[] = [
  { key: "bio_percentual_gordura", label: "% Gordura", unit: "%" },
  { key: "bio_percentual_ideal", label: "% Ideal de gordura", unit: "%" },
  { key: "bio_massa_gorda", label: "Massa de gordura", unit: "kg" },
  { key: "bio_percentual_massa_muscular", label: "% Massa muscular", unit: "%" },
  { key: "bio_massa_muscular", label: "Massa muscular", unit: "kg" },
  { key: "bio_agua_corporal", label: "Água corporal total", unit: "%" },
  { key: "bio_peso_osseo", label: "Peso ósseo", unit: "kg" },
  { key: "bio_massa_livre_gordura", label: "Massa livre de gordura", unit: "kg" },
  { key: "bio_gordura_visceral", label: "Gordura visceral", unit: "" },
  { key: "bio_idade_metabolica", label: "Idade metabólica", unit: "anos" },
  { key: "bio_metabolismo_basal", label: "Metabolismo basal", unit: "kcal" },
];

// As contas vivem em @/lib/antropometria, com teste de regressão.
// Aqui ficam só os invólucros que acrescentam a cor da interface.

function corIMC(classificacao: string | null) {
  if (!classificacao) return "text-muted-foreground";
  if (classificacao === "Normal") return "text-success";
  if (classificacao === "Baixo peso" || classificacao === "Sobrepeso") return "text-warning";
  return "text-destructive";
}

function corRisco(risco: string | null) {
  if (!risco) return "text-muted-foreground";
  if (risco === "Normal") return "text-success";
  if (risco === "Moderado") return "text-warning";
  return "text-destructive";
}

function corGordura(classificacao: string | null) {
  if (!classificacao) return "text-muted-foreground";
  if (classificacao === "Excelente" || classificacao === "Bom") return "text-success";
  if (classificacao === "Elevado") return "text-destructive";
  return "text-warning";
}

function calcAge(dob: string | null): number | null {
  return calcIdade(dob);
}

function calcIMCUI(peso: number | null, alturaCm: number | null) {
  const r = calcIMC(peso, alturaCm);
  return { imc: r.imc, class: r.classificacao, color: corIMC(r.classificacao) };
}

function idealWeightRange(alturaCm: number | null) {
  return pesoIdeal(alturaCm);
}

function calcRCQUI(cintura: number | null, quadril: number | null, sexo: string | null) {
  const r = calcRCQ(cintura, quadril, normalizarSexo(sexo));
  return { rcq: r.rcq, risk: r.risco, color: corRisco(r.risco) };
}

/**
 * Composição corporal. Devolve também o que faltou, para a tela poder
 * dizer por que não calculou em vez de mostrar um traço mudo.
 */
function calcBodyFat(form: Record<string, any>, sexo: string | null, age: number | null) {
  const sexoNorm = normalizarSexo(sexo);
  const protocolo = form.protocolo_dobras as Protocolo | undefined;
  if (!protocolo) return { pctGordura: null, density: null, faltando: [] as string[] };
  if (!sexoNorm) return { pctGordura: null, density: null, faltando: ["sexo do paciente"] };
  // Guedes e Faulkner não usam a idade; os outros não calculam sem ela.
  const usaIdade = protocolo !== "guedes" && protocolo !== "faulkner";
  if (usaIdade && age === null) return { pctGordura: null, density: null, faltando: ["data de nascimento"] };

  const r = calcComposicao({
    protocolo,
    sexo: sexoNorm,
    idade: age ?? 0,
    dobras: form,
    pesoKg: Number(form.peso) || null,
    alturaCm: Number(form.altura) || null,
  });
  return { pctGordura: r.pctGordura, density: r.densidade, faltando: r.faltando };
}

function fatClassification(pct: number | null, sexo: string | null) {
  const label = classificarGordura(pct, normalizarSexo(sexo));
  return { label: label || "—", color: corGordura(label) };
}

// ─── Component ──────────────────────────────────────────────────────
export function AvaliacoesFisicasSection({ paciente }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [avaliacoes, setAvaliacoes] = useState<any[]>([]);
  const [view, setView] = useState<"list" | "form">("list");
  const [avisar, setAvisar] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [showCharts, setShowCharts] = useState(false);
  const [chartMetric, setChartMetric] = useState("peso");
  const [showPrevList, setShowPrevList] = useState(false);
  const [showExportPdf, setShowExportPdf] = useState(false);
  const [showImport, setShowImport] = useState(false);

  // Cópias locais: completar nascimento ou sexo aqui mesmo recalcula na hora,
  // sem recarregar a ficha. Sem eles a composição não sai (Pollock usa a idade).
  const [nascimento, setNascimento] = useState<string | null>(paciente.data_nascimento ?? null);
  const [sexo, setSexo] = useState<string | null>(paciente.sexo ?? null);
  const [novoNascimento, setNovoNascimento] = useState("");
  const [novoSexo, setNovoSexo] = useState("");
  const [salvandoDado, setSalvandoDado] = useState(false);
  useEffect(() => {
    setNascimento(paciente.data_nascimento ?? null);
    setSexo(paciente.sexo ?? null);
  }, [paciente.id, paciente.data_nascimento, paciente.sexo]);
  const age = calcAge(nascimento);

  const completarCadastro = async (campos: { data_nascimento?: string; sexo?: string }) => {
    setSalvandoDado(true);
    const { error } = await supabase.from("pacientes").update(campos).eq("id", paciente.id);
    setSalvandoDado(false);
    if (error) {
      toast({ title: "Não consegui salvar no cadastro", description: error.message, variant: "destructive" });
      return;
    }
    if (campos.data_nascimento) setNascimento(campos.data_nascimento);
    if (campos.sexo) setSexo(campos.sexo);
    toast({ title: "Cadastro atualizado", description: "A composição corporal foi recalculada." });
  };

  const [carregou, setCarregou] = useState(false);
  useEffect(() => { setCarregou(false); loadAvaliacoes(); }, [paciente.id]);

  const loadAvaliacoes = async () => {
    const { data } = await supabase
      .from("avaliacoes_fisicas")
      .select("*")
      .eq("paciente_id", paciente.id)
      .order("data_avaliacao", { ascending: false });
    setAvaliacoes(data || []);
    setCarregou(true);
  };

  // O que não muda de uma avaliação para a outra num adulto: entra pronto.
  const CAMPOS_ESTAVEIS = ["altura", "altura_sentado", "altura_joelho", "envergadura", "diam_punho", "diam_femur", "diam_biacromial", "diam_bicrista", "protocolo_dobras"];
  const [rascunhoEm, setRascunhoEm] = useState<Date | null>(null);
  const [formOriginal, setFormOriginal] = useState<string>("");
  const chaveRascunho = view === "form" ? `avaliacao:${paciente.id}:${editId ?? "nova"}` : null;

  const abrirFormulario = (base: Record<string, any>, id: string | null) => {
    const r = lerRascunho<Record<string, any>>(`avaliacao:${paciente.id}:${id ?? "nova"}`);
    setForm(r ? { ...base, ...r.dados } : base);
    setRascunhoEm(r ? r.em : null);
    setFormOriginal(JSON.stringify(base));
    setEditId(id);
    setView("form");
  };

  const newForm = () => {
    const ultima = avaliacoes[0];
    const base: Record<string, any> = { data_avaliacao: isoLocal(), protocolo_dobras: null };
    if (ultima) for (const k of CAMPOS_ESTAVEIS) if (ultima[k] != null && ultima[k] !== "") base[k] = ultima[k];
    // Sem avaliação anterior com altura: a do cadastro (em metro) vira cm.
    if (!base.altura) {
      const cm = alturaEmCm(paciente.altura);
      if (cm) base.altura = cm;
    }
    abrirFormulario(base, null);
  };

  const editForm = (av: any) => abrirFormulario({ ...av }, av.id);

  // Havia uma avaliação sendo digitada (a página recarregou, a aba fechou): reabre ela.
  useEffect(() => {
    if (!carregou || view !== "list") return;
    if (lerRascunho(`avaliacao:${paciente.id}:nova`)) { newForm(); return; }
    const editada = avaliacoes.find((a) => lerRascunho(`avaliacao:${paciente.id}:${a.id}`));
    if (editada) editForm(editada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carregou]);

  const setField = (key: string, val: any) => setForm(f => ({ ...f, [key]: val }));
  const setNumero = (key: string, val: string) => setField(key, numeroBr(val));
  const alterado = view === "form" && JSON.stringify(form) !== formOriginal;
  useRascunho(chaveRascunho, form, view === "form" && alterado);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState<string | null>(null);
  const voltarParaLista = (forcar = false) => {
    if (alterado && !forcar) { setConfirmarSaida(true); return; }
    if (chaveRascunho) apagarRascunho(chaveRascunho);
    setRascunhoEm(null);
    setView("list");
  };

  const previousAv = useMemo(() => {
    if (!editId) return avaliacoes[0] || null;
    const idx = avaliacoes.findIndex(a => a.id === editId);
    return idx >= 0 && idx < avaliacoes.length - 1 ? avaliacoes[idx + 1] : null;
  }, [avaliacoes, editId]);

  // Real-time calculations
  const imcCalc = calcIMCUI(Number(form.peso) || null, Number(form.altura) || null);
  const idealW = idealWeightRange(Number(form.altura) || null);
  const rcqCalc = calcRCQUI(Number(form.circ_cintura) || null, Number(form.circ_quadril) || null, sexo);
  const cmb = calcCMB(Number(form.circ_braco_dir) || null, Number(form.dobra_triceps) || null);
  const bodyFat = calcBodyFat(form, sexo, age);
  const fatClass = fatClassification(bodyFat.pctGordura, sexo);
  const dobrasFaltando = bodyFat.faltando
    .filter((f) => f.startsWith("dobra_"))
    .map((f) => FOLD_FIELDS.find((x) => x.key === f)?.label ?? f);
  const outrosFaltando = bodyFat.faltando.filter((f) => !f.startsWith("dobra_") && f !== "sexo do paciente" && f !== "data de nascimento");
  const whr = (Number(form.circ_cintura) && Number(form.altura))
    ? Math.round((Number(form.circ_cintura) / Number(form.altura)) * 100) / 100
    : null;

  // Computed masses
  const massaGorda = (bodyFat.pctGordura && form.peso)
    ? Math.round(Number(form.peso) * bodyFat.pctGordura / 100 * 10) / 10 : null;
  const massaMagra = (massaGorda !== null && form.peso)
    ? Math.round((Number(form.peso) - massaGorda) * 10) / 10 : null;

  // A avaliação com os valores calculados já aplicados. O comparativo e o PDF
  // liam só o que estava gravado; quem foi salvo antes de o cálculo sair
  // (ex.: cadastro sem nascimento) ficava com traço mesmo depois de corrigir.
  const formCalculado: typeof form = {
    ...form,
    ...(imcCalc.imc ? { imc: imcCalc.imc, classificacao_imc: imcCalc.class } : {}),
    ...(rcqCalc.rcq ? { relacao_cintura_quadril: rcqCalc.rcq } : {}),
    ...(bodyFat.pctGordura !== null ? { percentual_gordura_dobras: bodyFat.pctGordura } : {}),
    ...(massaGorda !== null ? { massa_gorda_kg: massaGorda } : {}),
    ...(massaMagra !== null ? { massa_magra_kg: massaMagra } : {}),
  };
  const pacienteAtual = { ...paciente, data_nascimento: nascimento, sexo };
  // Material visual (feedback físico): a avaliação aberta entra com os valores da tela, calculados.
  const [verVisual, setVerVisual] = useState(false);
  const [baixandoVisual, setBaixandoVisual] = useState(false);
  // Avaliações marcadas na lista para o comparativo. Com duas ou mais, o
  // material mostra só elas (da mais antiga à mais recente).
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const alternarSelecao = (id: string) => setSelecionadas((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const comAberta = editId ? [...avaliacoes.filter((a) => a.id !== editId), { ...formCalculado, id: editId }] : avaliacoes;
  const usarSelecao = selecionadas.length >= 2 && (!editId || selecionadas.includes(editId));
  const avaliacoesParaVisual = usarSelecao ? comAberta.filter((a) => selecionadas.includes(a.id)) : comAberta;
  const ordemSel = [...avaliacoesParaVisual].sort((a, b) => String(a.data_avaliacao).localeCompare(String(b.data_avaliacao)));
  const comparacaoDaSelecao = usarSelecao ? ordemSel[0]?.id ?? null : null;
  // Na lista: o material abre sem entrar no formulário.
  const [visualDaLista, setVisualDaLista] = useState<string | null>(null);
  const abrirComparativo = () => setVisualDaLista(ordemSel[ordemSel.length - 1]?.id ?? null);
  const baixarComparativo = async (avaliacaoId: string) => {
    setBaixandoVisual(true);
    try { await baixarAvaliacaoHtml(pacienteAtual, avaliacoesParaVisual, avaliacaoId, comparacaoDaSelecao); } finally { setBaixandoVisual(false); }
  };

  // Sum of folds
  const sumFolds = FOLD_FIELDS.reduce((s, f) => s + (Number(form[f.key]) || 0), 0);

  // ─── Save ─────────────────────────────────────────────────────────
  const saveAvaliacao = async () => {
    if (!user) return;
    setSaving(true);
    try {
      // Com os campos calculados (IMC, RCQ, %GC, massas).
      const payload: Record<string, any> = { ...formCalculado };

      // Clean non-DB fields
      delete payload.id; delete payload.created_at; delete payload.updated_at;

      // Convert empty strings to null (avoids "invalid input syntax for type numeric" on empty numeric fields)
      for (const k of Object.keys(payload)) {
        if (payload[k] === "") payload[k] = null;
      }

      if (editId) {
        const { error } = await supabase.from("avaliacoes_fisicas").update(payload as any).eq("id", editId);
        if (error) throw error;
      } else {
        payload.paciente_id = paciente.id;
        payload.user_id = user.id;
        const { error } = await supabase.from("avaliacoes_fisicas").insert(payload as any);
        if (error) throw error;
      }
      if (chaveRascunho) apagarRascunho(chaveRascunho);
      setRascunhoEm(null);
      // Cadastro sem altura: guarda a medida (em metro, como o cadastro usa).
      if (!alturaEmCm(paciente.altura) && Number(payload.altura) > 0) {
        await supabase.from("pacientes").update({ altura: Math.round(Number(payload.altura)) / 100 }).eq("id", paciente.id);
      }
      toast({ title: "Avaliação salva!" });
      if (!editId && avisar) avisarPaciente(paciente.id, "avaliacao_registrada");
      setAvisar(false);
      loadAvaliacoes();
      setView("list");
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally { setSaving(false); }
  };

  const deleteAvaliacao = async (id: string) => {
    const { error } = await supabase.from("avaliacoes_fisicas").delete().eq("id", id);
    if (error) { toast({ title: "Não consegui excluir", description: error.message, variant: "destructive" }); return; }
    apagarRascunho(`avaliacao:${paciente.id}:${id}`);
    setSelecionadas((s) => s.filter((x) => x !== id));
    toast({ title: "Avaliação excluída" });
    loadAvaliacoes();
  };

  // ─── Chart data ───────────────────────────────────────────────────
  const chartData = useMemo(() =>
    [...avaliacoes].reverse().map(a => ({
      date: format(parseLocalDate(a.data_avaliacao), "dd/MM/yy"),
      value: a[chartMetric] ?? null,
    })).filter(d => d.value !== null),
    [avaliacoes, chartMetric]
  );

  const chartMetrics = [
    { value: "peso", label: "Peso" },
    { value: "imc", label: "IMC" },
    { value: "percentual_gordura_dobras", label: "% Gordura (dobras)" },
    { value: "massa_magra_kg", label: "Massa Magra" },
    { value: "circ_cintura", label: "Cintura" },
    { value: "circ_quadril", label: "Quadril" },
  ];

  // ─── LIST VIEW ────────────────────────────────────────────────────
  if (view === "list") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" /> Avaliação Antropométrica
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowCharts(true)}>
              <BarChart3 className="h-4 w-4 mr-1" /> Evolução
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
              <Upload className="h-4 w-4 mr-1" /> Importar histórico
            </Button>
            <Button size="sm" onClick={newForm} className="bg-primary text-primary-foreground">
              <Plus className="h-4 w-4 mr-1" /> Nova Avaliação
            </Button>
          </div>
        </div>

        {avaliacoes.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-primary/5 px-4 py-2.5 text-sm">
            {selecionadas.length === 0 ? (
              <span className="text-muted-foreground">Marque duas ou mais avaliações para ver e baixar o comparativo só delas.</span>
            ) : (
              <>
                <span className="font-medium text-foreground">
                  {selecionadas.length} selecionada{selecionadas.length > 1 ? "s" : ""}
                  {selecionadas.length === 1 && <span className="font-normal text-muted-foreground">: marque mais uma para comparar</span>}
                </span>
                <div className="ml-auto flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" className="rounded-xl" disabled={selecionadas.length < 2} onClick={abrirComparativo}>
                    <Eye className="h-4 w-4 mr-1" /> Ver comparativo
                  </Button>
                  <Button size="sm" variant="outline" className="rounded-xl" disabled={selecionadas.length < 2 || baixandoVisual}
                    onClick={() => baixarComparativo(ordemSel[ordemSel.length - 1].id)}>
                    {baixandoVisual ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileDown className="h-4 w-4 mr-1" />} Baixar comparativo
                  </Button>
                  <Button size="sm" variant="ghost" className="rounded-xl" onClick={() => setSelecionadas([])}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {visualDaLista && (
          // "Ver" de uma avaliação fora da seleção abre com todas, comparando com a primeira.
          <AvaliacaoVisual
            paciente={pacienteAtual}
            avaliacoes={usarSelecao && selecionadas.includes(visualDaLista) ? avaliacoesParaVisual : comAberta}
            avaliacaoId={visualDaLista}
            comparacaoInicial={usarSelecao && selecionadas.includes(visualDaLista) ? comparacaoDaSelecao : null}
            onVoltar={() => setVisualDaLista(null)}
          />
        )}

        {avaliacoes.length === 0 ? (
          <Card className="border-border rounded-xl p-8 text-center">
            <Scale className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">Nenhuma avaliação registrada.</p>
            <Button className="mt-4" onClick={newForm}><Plus className="h-4 w-4 mr-1" /> Criar primeira</Button>
          </Card>
        ) : (
          <div className="grid gap-3">
            {avaliacoes.map((av, idx) => {
              const prev = idx < avaliacoes.length - 1 ? avaliacoes[idx + 1] : null;
              return (
                <Card key={av.id} className="border-border rounded-xl hover:shadow-md transition cursor-pointer" onClick={() => editForm(av)}>
                  <CardContent className="p-4 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      {avaliacoes.length > 1 && (
                        <div onClick={(e) => e.stopPropagation()} className="-ml-1 p-1">
                          <Checkbox
                            checked={selecionadas.includes(av.id)}
                            onCheckedChange={() => alternarSelecao(av.id)}
                            aria-label={`Selecionar a avaliação de ${format(parseLocalDate(av.data_avaliacao), "dd/MM/yyyy")} para o comparativo`}
                          />
                        </div>
                      )}
                      <div className="bg-primary/10 rounded-lg p-2">
                        <Calendar className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-sm">{format(parseLocalDate(av.data_avaliacao), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })}</p>
                          {av.origem === "importado_ia" && (
                            <Badge variant="outline" className="text-[10px] gap-1 border-primary/40 text-primary">
                              <Sparkles className="h-2.5 w-2.5" /> IA
                            </Badge>
                          )}
                          {av.pdf_origem_url && (
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                const { data: signed } = await supabase.storage
                                  .from("documentos-pdf")
                                  .createSignedUrl(av.pdf_origem_url, 300);
                                if (signed?.signedUrl) window.open(signed.signedUrl, "_blank");
                              }}
                              className="text-[10px] text-primary hover:underline inline-flex items-center gap-1"
                            >
                              <FileDown className="h-2.5 w-2.5" /> PDF original
                            </button>
                          )}
                        </div>
                        <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                          {av.peso && <span>{br(av.peso)} kg</span>}
                          {av.imc && <span>IMC {br(Math.round(Number(av.imc) * 10) / 10)}</span>}
                          {(av.percentual_gordura_dobras || av.bio_percentual_gordura) && <span>%GC {br(av.percentual_gordura_dobras || av.bio_percentual_gordura)}%</span>}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost" size="sm" className="h-8 rounded-lg"
                        onClick={(e) => { e.stopPropagation(); setVisualDaLista(av.id); }}
                      >
                        <Eye className="h-4 w-4 mr-1" /> Ver
                      </Button>
                      {/* O card inteiro abre a avaliação: o aviso não pode propagar o clique. */}
                      <div onClick={(e) => e.stopPropagation()}>
                        <AvisarAgoraButton
                          pacienteId={paciente.id}
                          oQue={`a avaliação de ${format(parseLocalDate(av.data_avaliacao), "dd/MM/yyyy")}`}
                          opcoes={[{ tipo: "avaliacao_registrada", rotulo: "Avaliação registrada" }]}
                        />
                      </div>
                      {prev && av.peso && prev.peso && (
                        <DeltaBadge current={av.peso} previous={prev.peso} unit="kg" invert />
                      )}
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Charts Modal */}
        <Dialog open={showCharts} onOpenChange={setShowCharts}>
          <DialogContent className="max-w-2xl">
            <DialogHeader><DialogTitle>Gráficos de Evolução</DialogTitle></DialogHeader>
            <Select value={chartMetric} onValueChange={setChartMetric}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {chartMetrics.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="value" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <p className="text-center text-sm text-muted-foreground py-8">Sem dados para exibir.</p>}
          </DialogContent>
        </Dialog>

        <ImportarAvaliacaoModal
          open={showImport}
          onOpenChange={setShowImport}
          pacienteId={paciente.id}
          onImported={() => {
            loadAvaliacoes();
          }}
        />
      </div>
    );
  }

  // ─── FORM VIEW (two-column) ───────────────────────────────────────
  const usedFields = form.protocolo_dobras ? PROTOCOLS[form.protocolo_dobras]?.fields || [] : [];

  return (
    <div className="space-y-4">
      {form.origem === "importado_ia" && !editId && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex items-center gap-2 text-sm">
          <Sparkles className="h-4 w-4 text-primary" />
          <span className="text-foreground">Avaliação importada por IA — revise os dados antes de salvar.</span>
        </div>
      )}
      {rascunhoEm && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex flex-wrap items-center gap-2 text-sm">
          <Save className="h-4 w-4 text-primary" />
          <span className="text-foreground">Recuperei o que você tinha digitado {quandoFoi(rascunhoEm)} e ainda não tinha salvo.</span>
          <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => {
            if (chaveRascunho) apagarRascunho(chaveRascunho);
            setForm(JSON.parse(formOriginal || "{}"));
            setRascunhoEm(null);
          }}>Descartar</Button>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => voltarParaLista()} aria-label="Voltar para a lista">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h2 className="text-lg font-bold text-foreground">Avaliação Antropométrica</h2>
            <p className="text-xs text-muted-foreground">
              Data: {form.data_avaliacao ? format(parseLocalDate(form.data_avaliacao), "dd/MM/yyyy") : "—"} | {paciente.nome_completo}{age !== null ? `, ${age} anos` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {editId && (
            <>
              <Button variant="outline" size="sm" onClick={() => setVerVisual(true)}>
                <Sparkles className="h-4 w-4 mr-1" /> Ver como a paciente vê
              </Button>
              <Button variant="outline" size="sm" disabled={baixandoVisual} onClick={async () => {
                setBaixandoVisual(true);
                try { await baixarAvaliacaoHtml(pacienteAtual, avaliacoesParaVisual, editId, comparacaoDaSelecao); } finally { setBaixandoVisual(false); }
              }}>
                <FileDown className="h-4 w-4 mr-1" /> Material visual (HTML)
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowExportPdf(true)}>
                <FileDown className="h-4 w-4 mr-1" /> Exportar PDF
              </Button>
              <Button variant="destructive" size="sm" onClick={() => setConfirmarExclusao(editId)}>
                <Trash2 className="h-4 w-4 mr-1" /> Excluir
              </Button>
            </>
          )}
          <Button size="sm" onClick={saveAvaliacao} disabled={saving} className="bg-primary text-primary-foreground">
            <Save className="h-4 w-4 mr-1" /> Salvar
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* LEFT COLUMN */}
        <div className="lg:col-span-3">
          <Accordion type="multiple" defaultValue={["dados-basicos", "dobras", "circunferencias"]} className="space-y-3">
            {/* Section 1 — Basic */}
            <AccordionItem value="dados-basicos" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">1</span>
                  Dados Antropométricos Básicos
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <FormField label="Data" type="date" value={form.data_avaliacao || ""} onChange={v => setField("data_avaliacao", v)} />
                  <FormField label="Peso (kg)" value={form.peso ?? ""} onChange={v => setNumero("peso", v)} anterior={previousAv?.peso} />
                  <FormField label="Altura (cm)" value={form.altura ?? ""} onChange={v => setNumero("altura", v)} anterior={previousAv?.altura} />
                  <FormField label="Altura sentado (cm)" value={form.altura_sentado ?? ""} onChange={v => setNumero("altura_sentado", v)} hint="Opcional" />
                  <FormField label="Altura joelho (cm)" value={form.altura_joelho ?? ""} onChange={v => setNumero("altura_joelho", v)} hint="Opcional" />
                  <FormField label="Envergadura (cm)" value={form.envergadura ?? ""} onChange={v => setNumero("envergadura", v)} hint="Opcional" />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Section 2 — Folds */}
            <AccordionItem value="dobras" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">2</span>
                  Dobras Cutâneas (mm)
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4 space-y-3">
                <div>
                  <Label className="text-xs font-medium text-muted-foreground">Protocolo</Label>
                  <Select value={form.protocolo_dobras || ""} onValueChange={v => setField("protocolo_dobras", v)}>
                    <SelectTrigger className="h-11 rounded-lg bg-muted/50 mt-1">
                      <SelectValue placeholder="Selecione o protocolo" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROTOCOLS).map(([k, v]) => (
                        <SelectItem key={k} value={k}>{v.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {FOLD_FIELDS.map(f => {
                    const isUsed = usedFields.includes(f.key);
                    return (
                      <div key={f.key} className={isUsed ? "ring-2 ring-primary/30 rounded-lg p-1" : ""}>
                        <FormField label={f.label} value={form[f.key] ?? ""} onChange={v => setNumero(f.key, v)}
                          highlight={isUsed} anterior={previousAv?.[f.key]} />
                      </div>
                    );
                  })}
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Section 3 — Circumferences */}
            <AccordionItem value="circunferencias" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">3</span>
                  Circunferências Corporais (cm)
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <p className="text-xs text-muted-foreground mb-3">Importantes para calcular RCQ, CMB e outros indicadores.</p>
                <div className="grid grid-cols-2 gap-3">
                  {CIRC_FIELDS.map(f => (
                    <FormField key={f.key} label={f.label} value={form[f.key] ?? ""} onChange={v => setNumero(f.key, v)} anterior={previousAv?.[f.key]} />
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Section 4 — Bone Diameter */}
            <AccordionItem value="diametro" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">4</span>
                  Diâmetro Ósseo (cm)
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Punho" value={form.diam_punho ?? ""} onChange={v => setNumero("diam_punho", v)} />
                  <FormField label="Fêmur" value={form.diam_femur ?? ""} onChange={v => setNumero("diam_femur", v)} />
                  <FormField label="Biacromial" value={form.diam_biacromial ?? ""} onChange={v => setNumero("diam_biacromial", v)} />
                  <FormField label="Bicrista ilíaca" value={form.diam_bicrista ?? ""} onChange={v => setNumero("diam_bicrista", v)} />
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Section 5 — Bioimpedance */}
            <AccordionItem value="bio" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">5</span>
                  Bioimpedância
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <p className="text-xs text-muted-foreground mb-3">Preencha com os dados fornecidos pelo aparelho.</p>
                <div className="grid grid-cols-2 gap-3">
                  {BIO_FIELDS.map(f => (
                    <FormField key={f.key} label={f.unit ? `${f.label} (${f.unit})` : f.label} value={form[f.key] ?? ""} onChange={v => setNumero(f.key, v)} anterior={previousAv?.[f.key]} />
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>

            {/* Section 6 — Observations */}
            <AccordionItem value="obs" className="border border-border rounded-xl overflow-hidden">
              <AccordionTrigger className="px-4 py-3 text-sm font-semibold hover:no-underline">
                <span className="flex items-center gap-2">
                  <span className="bg-primary text-primary-foreground rounded-full w-6 h-6 flex items-center justify-center text-xs">6</span>
                  Observações
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-4 pb-4">
                <Textarea value={form.observacoes || ""} onChange={e => setField("observacoes", e.target.value)}
                  placeholder="Observações da avaliação..." rows={4} className="rounded-lg bg-muted/50" />
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {/* Full-width save */}
          {!editId && <AvisarPacienteToggle checked={avisar} onCheckedChange={setAvisar} className="mt-4" />}
          <Button onClick={saveAvaliacao} disabled={saving}
            className="w-full h-[52px] rounded-xl bg-primary text-primary-foreground text-base font-semibold mt-4">
            <Save className="h-5 w-5 mr-2" /> Salvar Avaliação
          </Button>
        </div>

        {/* RIGHT COLUMN — Results */}
        <div className="lg:col-span-2">
          <div className="lg:sticky lg:top-4 space-y-4">
            {/* Pesos e Medidas */}
            <Card className="border-border rounded-xl shadow-sm border-l-4 border-l-primary">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" /> Pesos e Medidas
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-0">
                <ResultRow label="Peso atual" value={form.peso ? `${form.peso} kg` : "—"} />
                <ResultRow label="Altura" value={form.altura ? `${form.altura} cm` : "—"} />
                <ResultRow label="IMC" value={imcCalc.imc ? String(imcCalc.imc) : "—"} />
                <ResultRow label="Classificação IMC" value={imcCalc.class || "—"} className={imcCalc.color} />
                <ResultRow label="Faixa de peso ideal" value={idealW ? `${idealW.min} a ${idealW.max} kg` : "—"} />
                <ResultRow label="RCQ" value={rcqCalc.rcq ? String(rcqCalc.rcq) : "—"} />
                <ResultRow label="Risco metabólico (RCQ)" value={rcqCalc.risk || "—"} className={rcqCalc.color} />
                <ResultRow label="CMB" value={cmb ? `${cmb} cm` : "—"} />
                <ResultRow label="Rel. Cintura/Estatura" value={whr ? String(whr) : "—"} />
              </CardContent>
            </Card>

            {/* Dobras */}
            <Card className="border-border rounded-xl shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" /> Dobras e Composição
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-0">
                <ResultRow label="% Gordura" value={bodyFat.pctGordura !== null ? `${bodyFat.pctGordura}%` : "—"} />
                <ResultRow label="Classificação %GC" value={fatClass.label} className={fatClass.color} />
                <ResultRow label="Massa de gordura" value={massaGorda !== null ? `${massaGorda} kg` : "—"} />
                <ResultRow label="Massa magra" value={massaMagra !== null ? `${massaMagra} kg` : "—"} />
                <ResultRow label="Somatório de dobras" value={sumFolds > 0 ? `${sumFolds} mm` : "—"} />
                <ResultRow label="Densidade corporal" value={bodyFat.density ? String(bodyFat.density) : "—"} />
                <ResultRow label="Protocolo" value={form.protocolo_dobras ? PROTOCOLS[form.protocolo_dobras]?.label : "—"} small />
                {bodyFat.faltando.length > 0 && (
                  <div className="mt-3 space-y-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-xs">
                    <p className="font-semibold text-foreground">Por que a composição não foi calculada</p>
                    {bodyFat.faltando.includes("sexo do paciente") && (
                      <div className="space-y-1.5">
                        <p className="text-muted-foreground">O cadastro não tem o sexo, e cada sexo usa uma equação diferente.</p>
                        <div className="flex gap-2">
                          <Select value={novoSexo} onValueChange={setNovoSexo}>
                            <SelectTrigger className="h-8 rounded-lg text-xs"><SelectValue placeholder="Sexo" /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="feminino">Feminino</SelectItem>
                              <SelectItem value="masculino">Masculino</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button size="sm" className="h-8 rounded-lg" disabled={!novoSexo || salvandoDado}
                            onClick={() => completarCadastro({ sexo: novoSexo })}>Salvar</Button>
                        </div>
                      </div>
                    )}
                    {bodyFat.faltando.includes("data de nascimento") && (
                      <div className="space-y-1.5">
                        <p className="text-muted-foreground">O cadastro não tem a data de nascimento, e a equação usa a idade.</p>
                        <div className="flex gap-2">
                          <Input type="date" value={novoNascimento} onChange={(e) => setNovoNascimento(e.target.value)} className="h-8 rounded-lg text-xs" />
                          <Button size="sm" className="h-8 rounded-lg" disabled={!novoNascimento || salvandoDado}
                            onClick={() => completarCadastro({ data_nascimento: novoNascimento })}>Salvar</Button>
                        </div>
                      </div>
                    )}
                    {dobrasFaltando.length > 0 && (
                      <p className="text-muted-foreground">
                        Faltam dobras deste protocolo: <span className="font-medium text-foreground">{dobrasFaltando.join(", ")}</span>.
                      </p>
                    )}
                    {outrosFaltando.length > 0 && (
                      <p className="text-muted-foreground">Falta preencher: {outrosFaltando.join(", ")}.</p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Bioimpedance */}
            {(form.bio_percentual_gordura || form.bio_massa_muscular) && (
              <Card className="border-border rounded-xl shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-primary" /> Bioimpedância
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-0">
                  {BIO_FIELDS.map(f => (
                    form[f.key] ? <ResultRow key={f.key} label={f.label} value={`${form[f.key]} ${f.unit}`} /> : null
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Comparison */}
            {previousAv && (
              <Card className="border-border rounded-xl shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold">Comparativo com Anterior</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {format(parseLocalDate(previousAv.data_avaliacao), "dd/MM/yyyy")}
                  </p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-0">
                    {[
                      { label: "Peso", key: "peso", unit: "kg", invert: true },
                      { label: "IMC", key: "imc", unit: "", invert: true },
                      { label: "Cintura", key: "circ_cintura", unit: "cm", invert: true },
                      { label: "Quadril", key: "circ_quadril", unit: "cm", invert: false },
                      { label: "% Gordura", key: "percentual_gordura_dobras", unit: "%", invert: true },
                      { label: "Massa Magra", key: "massa_magra_kg", unit: "kg", invert: false },
                    ].map(({ label, key, unit, invert }) => {
                      const cur = Number(formCalculado[key]) || null;
                      const prev = Number(previousAv[key]) || null;
                      return (
                        <div key={key} className="flex items-center justify-between py-2 border-b border-border/30 text-xs">
                          <span className="text-muted-foreground">{label}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground/60 w-14 text-right">{prev ?? "—"}</span>
                            <span className="font-medium w-14 text-right">{cur ?? "—"}</span>
                            {cur !== null && prev !== null && <DeltaBadge current={cur} previous={prev} unit={unit} invert={invert} />}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>

      <AlertDialog open={confirmarSaida} onOpenChange={setConfirmarSaida}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sair sem salvar?</AlertDialogTitle>
            <AlertDialogDescription>As medidas que você digitou nesta avaliação ainda não foram salvas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => voltarParaLista(true)}>Sair e descartar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmarExclusao} onOpenChange={(v) => !v && setConfirmarExclusao(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta avaliação?</AlertDialogTitle>
            <AlertDialogDescription>
              A avaliação de {form.data_avaliacao ? format(parseLocalDate(form.data_avaliacao), "dd/MM/yyyy") : "—"} sai do histórico, dos gráficos e do comparativo. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => {
              if (confirmarExclusao) deleteAvaliacao(confirmarExclusao);
              setConfirmarExclusao(null);
              voltarParaLista(true);
            }}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {verVisual && editId && (
        <AvaliacaoVisual paciente={pacienteAtual} avaliacoes={avaliacoesParaVisual} avaliacaoId={editId} comparacaoInicial={comparacaoDaSelecao} onVoltar={() => setVerVisual(false)} />
      )}

      {showExportPdf && editId && (
        <ExportPdfModal
          open={showExportPdf}
          onOpenChange={setShowExportPdf}
          type="avaliacao"
          paciente={pacienteAtual}
          avaliacaoData={formCalculado}
          historicoAvaliacoes={(() => {
            const others = avaliacoes.filter(a => a.id !== editId);
            return [...others, { ...formCalculado, id: editId }]
              .filter(a => a && a.data_avaliacao)
              .sort((a, b) => String(a.data_avaliacao || "").localeCompare(String(b.data_avaliacao || "")));
          })()}

        />
      )}
    </div>
  );
}

// ─── Helper Components ──────────────────────────────────────────────
/** Campo de medida. Aceita vírgula; mostra o valor da avaliação anterior como referência. */
function FormField({ label, value, onChange, hint, type = "number", highlight, anterior }: {
  label: string; value: string | number; onChange: (v: string) => void; hint?: string; type?: string; highlight?: boolean;
  anterior?: number | string | null;
}) {
  const temAnterior = anterior !== null && anterior !== undefined && anterior !== "";
  const anteriorTxt = temAnterior ? String(anterior).replace(".", ",") : "";
  const exibido = type === "number" ? String(value ?? "").replace(".", ",") : String(value ?? "");
  return (
    <div>
      <Label className={`flex items-baseline justify-between gap-1 text-xs font-medium ${highlight ? "text-primary" : "text-muted-foreground"}`}>
        <span>{label}{hint && <span className="ml-1 text-[10px] opacity-60">({hint})</span>}</span>
        {temAnterior && <span className="text-[10px] font-normal text-muted-foreground/70 tabular-nums" title="Valor da avaliação anterior">antes {anteriorTxt}</span>}
      </Label>
      <Input
        type={type === "number" ? "text" : type}
        inputMode={type === "number" ? "decimal" : undefined}
        value={exibido}
        onChange={e => onChange(e.target.value)}
        className="h-11 rounded-lg bg-muted/50 border-border mt-1 tabular-nums placeholder:text-muted-foreground/40" />
    </div>
  );
}

/** Número no jeito brasileiro: 72.5 vira "72,5". */
const br = (v: unknown) => String(v).replace(".", ",");

function ResultRow({ label, value, className = "", small }: { label: string; value: string; className?: string; small?: boolean }) {
  return (
    <div className="flex justify-between items-center py-2 border-b border-border/30 last:border-0 hover:bg-accent/20 px-2 -mx-2 rounded transition">
      <span className={`${small ? "text-xs" : "text-xs"} text-muted-foreground`}>{label}</span>
      <span className={`font-medium text-xs ${className || "text-foreground"}`}>{value}</span>
    </div>
  );
}

function DeltaBadge({ current, previous, unit, invert }: { current: number; previous: number; unit: string; invert?: boolean }) {
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return <Badge variant="secondary" className="text-[10px] px-1.5">= 0</Badge>;
  const isPositive = diff > 0;
  const isGood = invert ? !isPositive : isPositive;
  return (
    <Badge className={`text-[10px] px-1.5 ${isGood ? "bg-success/15 text-success border-success/30" : "bg-destructive/15 text-destructive border-destructive/30"}`} variant="outline">
      {isPositive ? <TrendingUp className="h-3 w-3 mr-0.5" /> : <TrendingDown className="h-3 w-3 mr-0.5" />}
      {isPositive ? "+" : ""}{br(diff)}{unit ? ` ${unit}` : ""}
    </Badge>
  );
}
