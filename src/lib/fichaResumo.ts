/**
 * O que a ficha da paciente pede do nutri agora (Visão Geral).
 * Função pura, com teste: a tela só desenha a lista.
 */
import { differenceInCalendarDays } from "date-fns";
import { dataLocal } from "@/lib/datas";
import { alturaEmCm } from "@/lib/rascunho";

export type SecaoDaFicha = "dados" | "anamnese" | "avaliacoes" | "checkin" | "retornos" | "consultas" | "plano";

export interface Pendencia {
  id: string;
  texto: string;
  detalhe?: string;
  secao: SecaoDaFicha;
  /** alta: impede um cálculo ou um passo do método; media: vale lembrar. */
  peso: "alta" | "media";
}

export interface DadosDaFicha {
  paciente: {
    data_nascimento?: string | null;
    sexo?: string | null;
    altura?: number | string | null;
    account_status?: string | null;
    inativo?: boolean | null;
    ativo?: boolean | null;
  };
  anamnese: { respondido?: boolean | null; respostas?: Record<string, unknown> | null; token?: string | null } | null;
  ultimaAvaliacao: string | null; // data_avaliacao
  checkinPendente: boolean;
  checkinsNaoVistos: number;
  temPlanoAtivo: boolean;
  proximoEncontro: string | null; // ISO da próxima consulta ou retorno
}

export const DIAS_PARA_NOVA_AVALIACAO = 30;

export function pendenciasDaFicha(d: DadosDaFicha, hoje: Date = new Date()): Pendencia[] {
  const out: Pendencia[] = [];
  const p = d.paciente;
  const acompanha = p.ativo !== false && p.inativo !== true;

  const faltaCadastro = [
    !p.data_nascimento && "data de nascimento",
    !p.sexo && "sexo",
    !alturaEmCm(p.altura) && "altura",
  ].filter(Boolean) as string[];
  if (faltaCadastro.length) {
    out.push({
      id: "cadastro",
      texto: `Cadastro sem ${juntar(faltaCadastro)}`,
      detalhe: "Sem isso a composição corporal e o gasto energético não saem.",
      secao: "dados",
      peso: "alta",
    });
  }

  const respondeu = !!d.anamnese && (d.anamnese.respondido === true || Object.keys(d.anamnese.respostas ?? {}).length > 0);
  if (!d.anamnese) {
    out.push({ id: "anamnese", texto: "Anamnese ainda não preenchida", detalhe: "Envie o link ou preencha na consulta.", secao: "anamnese", peso: "alta" });
  } else if (!respondeu) {
    out.push({ id: "anamnese", texto: "Link da anamnese enviado, sem resposta", detalhe: "Vale lembrar a paciente.", secao: "anamnese", peso: "media" });
  }

  if (!d.ultimaAvaliacao) {
    out.push({ id: "avaliacao", texto: "Nenhuma avaliação física registrada", secao: "avaliacoes", peso: "alta" });
  } else {
    const dias = differenceInCalendarDays(hoje, dataLocal(d.ultimaAvaliacao));
    if (acompanha && dias >= DIAS_PARA_NOVA_AVALIACAO) {
      out.push({ id: "avaliacao", texto: `Última avaliação física há ${dias} dias`, detalhe: "Hora de medir de novo.", secao: "avaliacoes", peso: "media" });
    }
  }

  if (d.checkinsNaoVistos > 0) {
    out.push({
      id: "checkins-novos",
      texto: d.checkinsNaoVistos === 1 ? "1 check-in novo para ler" : `${d.checkinsNaoVistos} check-ins novos para ler`,
      secao: "checkin",
      peso: "alta",
    });
  }
  if (acompanha && p.account_status === "ativo" && d.checkinPendente) {
    out.push({ id: "checkin", texto: "Ainda não respondeu o check-in desta semana", secao: "checkin", peso: "media" });
  }

  if (acompanha && !d.temPlanoAtivo) {
    out.push({ id: "plano", texto: "Sem plano alimentar ativo no sistema", secao: "plano", peso: "media" });
  }

  if (acompanha && !d.proximoEncontro) {
    out.push({ id: "retorno", texto: "Sem retorno marcado", detalhe: "Marque a próxima consulta para não perder o ritmo.", secao: "retornos", peso: "media" });
  }

  return out.sort((a, b) => (a.peso === b.peso ? 0 : a.peso === "alta" ? -1 : 1));
}

function juntar(itens: string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}
