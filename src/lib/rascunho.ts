import { useEffect } from "react";

/**
 * Rascunho local do que está sendo digitado (anamnese, retorno, avaliação).
 * Fica no navegador, por formulário, e some quando o formulário é salvo.
 * Se a página recarregar, a aba fechar ou a internet cair, nada se perde.
 */

const PREFIXO = "rascunho:";
const VALIDADE_MS = 1000 * 60 * 60 * 24 * 14; // 14 dias

interface Guardado<T> { em: number; dados: T }

export function lerRascunho<T>(chave: string): { dados: T; em: Date } | null {
  try {
    const bruto = localStorage.getItem(PREFIXO + chave);
    if (!bruto) return null;
    const g = JSON.parse(bruto) as Guardado<T>;
    if (!g || typeof g.em !== "number" || Date.now() - g.em > VALIDADE_MS) {
      localStorage.removeItem(PREFIXO + chave);
      return null;
    }
    return { dados: g.dados, em: new Date(g.em) };
  } catch {
    return null;
  }
}

export function salvarRascunho<T>(chave: string, dados: T) {
  try {
    localStorage.setItem(PREFIXO + chave, JSON.stringify({ em: Date.now(), dados } satisfies Guardado<T>));
  } catch {
    /* sem espaço ou modo privado: segue sem rascunho */
  }
}

export function apagarRascunho(chave: string) {
  try { localStorage.removeItem(PREFIXO + chave); } catch { /* opcional */ }
}

/**
 * Grava o rascunho a cada mudança (com um pequeno atraso) enquanto `ativo`
 * (passe true só quando o conteúdo for diferente do que foi carregado).
 * Também avisa antes de fechar ou recarregar a aba com algo não salvo.
 */
export function useRascunho<T>(chave: string | null, dados: T, ativo: boolean) {
  // Quem chama passa `ativo` só quando há mudança em relação ao que foi carregado.
  useEffect(() => {
    if (!chave || !ativo) return;
    const t = window.setTimeout(() => salvarRascunho(chave, dados), 400);
    return () => window.clearTimeout(t);
  }, [chave, dados, ativo]);

  useEffect(() => {
    if (!ativo) return;
    const aviso = (e: BeforeUnloadEvent) => {
      if (chave && lerRascunho(chave)) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [chave, ativo]);
}

/** "há 5 min", "hoje às 14:20", "12/12 às 09:10". */
export function quandoFoi(d: Date): string {
  const min = Math.round((Date.now() - d.getTime()) / 60000);
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return `hoje às ${hora}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hora}`;
}

/** Número digitado com vírgula ou ponto ("72,5" ou "72.5") para o banco. */
export function numeroBr(v: string): string {
  return v.replace(/[^\d,.-]/g, "").replace(",", ".");
}

/** Altura do cadastro (em metro, às vezes digitada em cm) para centímetros. */
export function alturaEmCm(v: unknown): number | null {
  const n = Number(String(v ?? "").replace(",", "."));
  if (!n || n <= 0) return null;
  return n < 3 ? Math.round(n * 100) : Math.round(n);
}
