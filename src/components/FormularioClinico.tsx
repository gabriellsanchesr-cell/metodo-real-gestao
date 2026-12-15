import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Check, ClipboardCopy, Printer } from "lucide-react";
import { type Campo, type Respostas, type Secao, respostasEmTexto, valorLegivel, vazio } from "@/lib/formularios";

const COR_NOTA = ["", "bg-red-500", "bg-orange-500", "bg-amber-500", "bg-lime-500", "bg-emerald-500"];

interface EdicaoProps {
  secoes: Secao[];
  valores: Respostas;
  onChange: (id: string, valor: Respostas[string]) => void;
}

function CampoEdicao({ c, valor, onChange }: { c: Campo; valor: Respostas[string]; onChange: (v: Respostas[string]) => void }) {
  const id = `campo-${c.id}`;
  const rotulo = <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">{c.rotulo}</Label>;

  if (c.tipo === "nota") {
    return (
      <div className="space-y-1.5">
        {rotulo}
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={c.rotulo}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={Number(valor) === n}
              onClick={() => onChange(Number(valor) === n ? null : n)}
              className={`h-9 rounded-lg border text-sm font-semibold transition-colors ${
                Number(valor) === n ? `${COR_NOTA[n]} border-transparent text-white` : "bg-background hover:bg-muted"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        {(c.ruim || c.bom) && (
          <div className="flex justify-between gap-2 text-[10px] text-muted-foreground"><span>1 · {c.ruim}</span><span className="text-right">5 · {c.bom}</span></div>
        )}
      </div>
    );
  }

  if (c.tipo === "opcoes" || c.tipo === "simnao") {
    const opcoes = c.tipo === "simnao" ? ["Sim", "Não"] : c.opcoes ?? [];
    const atual = c.tipo === "simnao" ? (valor === true ? "Sim" : valor === false ? "Não" : "") : String(valor ?? "");
    return (
      <div className="space-y-1.5">
        {rotulo}
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={c.rotulo}>
          {opcoes.map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={atual === o}
              onClick={() => onChange(atual === o ? null : c.tipo === "simnao" ? o === "Sim" : o)}
              className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
                atual === o ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (c.tipo === "textoLongo") {
    return (
      <div className="space-y-1.5">
        {rotulo}
        <Textarea id={id} rows={3} placeholder={c.dica} value={String(valor ?? "")} onChange={(e) => onChange(e.target.value)} />
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {rotulo}
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type={c.tipo === "hora" ? "time" : "text"}
          inputMode={c.tipo === "numero" ? "decimal" : undefined}
          placeholder={c.dica}
          value={String(valor ?? "")}
          onChange={(e) => onChange(e.target.value)}
          className={c.tipo === "numero" || c.tipo === "hora" ? "max-w-[140px]" : ""}
        />
        {c.unidade && <span className="text-xs text-muted-foreground">{c.unidade}</span>}
      </div>
    </div>
  );
}

/** Atalhos para as seções, com quantos campos de cada uma já têm resposta. */
function IndiceSecoes({ secoes, valores, prefixo, soRespondidas }: { secoes: Secao[]; valores: Respostas; prefixo: string; soRespondidas?: boolean }) {
  const itens = secoes
    .map((s) => ({ s, feitos: s.campos.filter((c) => !vazio(valores[c.id])).length }))
    .filter((x) => !soRespondidas || x.feitos > 0);
  if (itens.length < 3) return null;
  return (
    <nav aria-label="Seções" className="flex flex-wrap gap-1.5 print:hidden">
      {itens.map(({ s, feitos }) => {
        const completo = feitos === s.campos.length;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => document.getElementById(`${prefixo}-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors hover:bg-muted ${
              completo ? "border-emerald-500/40 text-foreground" : "text-muted-foreground"
            }`}
          >
            {completo && <Check className="h-3 w-3 text-emerald-600" />}
            {s.titulo}
            {!soRespondidas && <span className="tabular-nums opacity-60">{feitos}/{s.campos.length}</span>}
          </button>
        );
      })}
    </nav>
  );
}

/** Preenchimento: uma seção por cartão, campos em duas colunas no computador. */
export function FormularioClinicoEdicao({ secoes, valores, onChange }: EdicaoProps) {
  return (
    <div className="space-y-4">
      <IndiceSecoes secoes={secoes} valores={valores} prefixo="secao" />
      {secoes.map((s) => (
        <Card key={s.id} id={`secao-${s.id}`} className="scroll-mt-4 rounded-xl">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-baseline justify-between gap-2 text-base">
              {s.titulo}
              <span className="text-xs font-normal tabular-nums text-muted-foreground">
                {s.campos.filter((c) => !vazio(valores[c.id])).length}/{s.campos.length}
              </span>
            </CardTitle>
            {s.descricao && <p className="text-xs text-muted-foreground">{s.descricao}</p>}
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {s.campos.map((c) => (
              <div key={c.id} className={c.largo || c.tipo === "textoLongo" ? "sm:col-span-2" : ""}>
                <CampoEdicao c={c} valor={valores[c.id]} onChange={(v) => onChange(c.id, v)} />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function escapar(t: string) {
  return t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
}

/** Abre uma versão limpa para imprimir ou salvar em PDF (Ctrl+P, "Salvar como PDF"). */
export function imprimirFormulario(titulo: string, subtitulo: string, secoes: Secao[], valores: Respostas) {
  const blocos = secoes
    .map((s) => {
      const itens = s.campos.filter((c) => !vazio(valores[c.id]));
      if (!itens.length) return "";
      return `<section><h2>${escapar(s.titulo)}</h2><dl>${itens
        .map((c) => `<div class="${c.largo || c.tipo === "textoLongo" ? "largo" : ""}"><dt>${escapar(c.rotulo)}</dt><dd>${escapar(valorLegivel(c, valores[c.id]))}</dd></div>`)
        .join("")}</dl></section>`;
    })
    .join("");
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>
<style>
@page{margin:16mm}
body{font-family:Montserrat,Arial,sans-serif;color:#06101f;margin:0;padding:24px;font-size:12px;line-height:1.45}
header{border-bottom:3px solid #004AAD;padding-bottom:10px;margin-bottom:16px}
h1{font-size:18px;margin:0;color:#004AAD}header p{margin:4px 0 0;color:#555}
section{break-inside:avoid;margin-bottom:14px}
h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#b8973a;margin:0 0 6px;border-bottom:1px solid #eee;padding-bottom:3px}
dl{display:grid;grid-template-columns:1fr 1fr;gap:6px 18px;margin:0}
dl>div.largo{grid-column:1/-1}dt{font-size:10px;color:#666}dd{margin:0;white-space:pre-wrap;font-weight:500}
</style></head><body><header><h1>${escapar(titulo)}</h1><p>${escapar(subtitulo)}</p></header>${blocos || "<p>Nada preenchido.</p>"}
<script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
  return true;
}

/** Leitura: só o que foi respondido. Notas viram barrinhas coloridas. */
export function FormularioClinicoLeitura({ secoes, valores, titulo, subtitulo }: { secoes: Secao[]; valores: Respostas; titulo?: string; subtitulo?: string }) {
  const { toast } = useToast();
  const comResposta = secoes.filter((s) => s.campos.some((c) => !vazio(valores[c.id])));
  if (!comResposta.length) return <p className="text-sm text-muted-foreground">Nada preenchido.</p>;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`${titulo ? `${titulo}\n${subtitulo ?? ""}\n\n` : ""}${respostasEmTexto(secoes, valores)}`);
      toast({ title: "Copiado", description: "Cole no WhatsApp, no e-mail ou num documento." });
    } catch {
      toast({ title: "Não consegui copiar", variant: "destructive" });
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1"><IndiceSecoes secoes={secoes} valores={valores} prefixo="leitura" soRespondidas /></div>
        <div className="flex gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={copiar}><ClipboardCopy className="h-4 w-4 mr-1" /> Copiar texto</Button>
          <Button variant="outline" size="sm" onClick={() => {
            if (!imprimirFormulario(titulo ?? "Ficha", subtitulo ?? "", secoes, valores)) toast({ title: "O navegador bloqueou a janela", description: "Libere pop-ups para este site e tente de novo." });
          }}><Printer className="h-4 w-4 mr-1" /> Imprimir / PDF</Button>
        </div>
      </div>
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr))]">
      {comResposta.map((s) => (
        <Card key={s.id} id={`leitura-${s.id}`} className="scroll-mt-4 rounded-xl break-inside-avoid">
          <CardHeader className="pb-2"><CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.titulo}</CardTitle></CardHeader>
          <CardContent className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {s.campos.filter((c) => !vazio(valores[c.id])).map((c) => {
              const v = valores[c.id];
              const largo = c.largo || c.tipo === "textoLongo";
              return (
                <div key={c.id} className={largo ? "sm:col-span-2" : ""}>
                  <p className="text-xs text-muted-foreground">{c.rotulo}</p>
                  {c.tipo === "nota" ? (
                    <div className="mt-1 flex items-center gap-2">
                      <div className="flex flex-1 gap-1" aria-hidden>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= Number(v) ? COR_NOTA[Number(v)] : "bg-muted"}`} />
                        ))}
                      </div>
                      <span className="text-xs font-semibold tabular-nums">{String(v)}/5</span>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-sm text-foreground">{valorLegivel(c, v)}</p>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}
      </div>
    </div>
  );
}
