import { describe, expect, it } from "vitest";
import { pendenciasDaFicha, type DadosDaFicha } from "@/lib/fichaResumo";
import { alturaEmCm, numeroBr } from "@/lib/rascunho";

const base: DadosDaFicha = {
  paciente: { data_nascimento: "1990-01-01", sexo: "F", altura: 1.65, account_status: "ativo" },
  anamnese: { respondido: true, respostas: { obj_objetivo: "x" } },
  ultimaAvaliacao: "2026-12-01",
  checkinPendente: false,
  checkinsNaoVistos: 0,
  temPlanoAtivo: true,
  proximoEncontro: "2026-12-20T12:00:00Z",
};
const hoje = new Date(2026, 11, 15);

describe("pendenciasDaFicha", () => {
  it("ficha em dia não pede nada", () => {
    expect(pendenciasDaFicha(base, hoje)).toEqual([]);
  });
  it("aponta o que falta no cadastro, numa frase só", () => {
    const p = pendenciasDaFicha({ ...base, paciente: { ...base.paciente, data_nascimento: null, altura: null } }, hoje);
    expect(p[0].texto).toBe("Cadastro sem data de nascimento e altura");
    expect(p[0].secao).toBe("dados");
  });
  it("avaliação com 30 dias ou mais pede nova medida", () => {
    const p = pendenciasDaFicha({ ...base, ultimaAvaliacao: "2026-11-10" }, hoje);
    expect(p.map((x) => x.id)).toContain("avaliacao");
    expect(p.find((x) => x.id === "avaliacao")?.texto).toBe("Última avaliação física há 35 dias");
  });
  it("paciente inativa não recebe cobrança de retorno, plano nem avaliação antiga", () => {
    const p = pendenciasDaFicha({
      ...base, paciente: { ...base.paciente, inativo: true }, ultimaAvaliacao: "2026-01-01", temPlanoAtivo: false, proximoEncontro: null, checkinPendente: true,
    }, hoje);
    expect(p).toEqual([]);
  });
  it("link de anamnese sem resposta é lembrete, não urgência", () => {
    const p = pendenciasDaFicha({ ...base, anamnese: { respondido: false, respostas: {} } }, hoje);
    expect(p[0]).toMatchObject({ id: "anamnese", peso: "media" });
  });
  it("urgências vêm antes dos lembretes", () => {
    const p = pendenciasDaFicha({ ...base, anamnese: null, proximoEncontro: null, checkinsNaoVistos: 2 }, hoje);
    expect(p.map((x) => x.peso)).toEqual(["alta", "alta", "media"]);
    expect(p[1].texto).toBe("2 check-ins novos para ler");
  });
  it("check-in pendente só para quem usa o portal", () => {
    expect(pendenciasDaFicha({ ...base, checkinPendente: true }, hoje).map((x) => x.id)).toContain("checkin");
    expect(pendenciasDaFicha({ ...base, checkinPendente: true, paciente: { ...base.paciente, account_status: null } }, hoje)).toEqual([]);
  });
});

describe("medidas digitadas", () => {
  it("altura do cadastro em metro ou em cm vira cm", () => {
    expect(alturaEmCm(1.65)).toBe(165);
    expect(alturaEmCm("1,7")).toBe(170);
    expect(alturaEmCm(172)).toBe(172);
    expect(alturaEmCm(null)).toBeNull();
    expect(alturaEmCm(0)).toBeNull();
  });
  it("aceita vírgula", () => {
    expect(numeroBr("72,5")).toBe("72.5");
    expect(numeroBr("72.5")).toBe("72.5");
    expect(numeroBr("72,5 kg")).toBe("72.5");
  });
});
