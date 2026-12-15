import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Search, User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MAIN_NAV } from "@/lib/navigation";
import { sections } from "@/components/paciente/PacienteSidebar";

/** Sem acento e em minúsculas: "Júlio" acha "julio". */
const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface PacienteBusca {
  id: string;
  nome_completo: string;
  telefone: string | null;
  email: string | null;
  ativo: boolean | null;
  inativo: boolean | null;
}

/**
 * Busca rápida (Ctrl+K ou o botão na barra de cima): abre a ficha de qualquer
 * paciente, uma seção da ficha aberta ou uma página do menu, sem tirar a mão
 * do teclado.
 */
export function BuscaRapida() {
  const [aberta, setAberta] = useState(false);
  const [pacientes, setPacientes] = useState<PacienteBusca[] | null>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fichaAberta = pathname.match(/^\/pacientes\/([0-9a-f-]{36})/)?.[1] ?? null;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAberta((v) => !v);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  // A lista vem quando a busca abre (e é refeita a cada abertura: cadastro novo aparece).
  useEffect(() => {
    if (!aberta) return;
    supabase
      .from("pacientes")
      .select("id, nome_completo, telefone, email, ativo, inativo")
      .order("nome_completo")
      .then(({ data }) => setPacientes((data as PacienteBusca[]) || []));
  }, [aberta]);

  const ordenados = useMemo(() => {
    // Quem está em acompanhamento primeiro; arquivados por último.
    const rank = (p: PacienteBusca) => (p.ativo === false ? 2 : p.inativo ? 1 : 0);
    return [...(pacientes ?? [])].sort((a, b) => rank(a) - rank(b));
  }, [pacientes]);

  const ir = (url: string) => {
    setAberta(false);
    navigate(url);
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setAberta(true)}
        className="h-9 gap-2 rounded-xl text-muted-foreground md:w-64 md:justify-start"
        aria-label="Buscar paciente"
      >
        <Search className="h-4 w-4" />
        <span className="hidden md:inline">Buscar paciente...</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[10px] font-medium md:inline">Ctrl K</kbd>
      </Button>

      <Dialog open={aberta} onOpenChange={setAberta}>
        <DialogContent className="overflow-hidden p-0 shadow-lg sm:max-w-xl">
          <DialogTitle className="sr-only">Busca rápida</DialogTitle>
          <Command
            filter={(valor, busca) => (normalizar(valor).includes(normalizar(busca).trim()) ? 1 : 0)}
            className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5"
          >
            <CommandInput placeholder="Nome, telefone, e-mail ou página..." />
            <CommandList className="max-h-[60vh]">
              <CommandEmpty>{pacientes === null ? "Carregando..." : "Nada encontrado."}</CommandEmpty>

              {fichaAberta && (
                <CommandGroup heading="Nesta ficha">
                  {sections.map((s) => {
                    const Icone = s.icon;
                    return (
                      <CommandItem key={s.id} value={`secao ${s.label}`} onSelect={() => ir(`/pacientes/${fichaAberta}${s.id === "visao-geral" ? "" : `?secao=${s.id}`}`)}>
                        <Icone className="mr-2 h-4 w-4 text-muted-foreground" /> {s.label}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              )}

              <CommandGroup heading="Pacientes">
                {ordenados.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={`${p.nome_completo} ${p.telefone ?? ""} ${(p.telefone ?? "").replace(/\D/g, "")} ${p.email ?? ""} ${p.id}`}
                    onSelect={() => ir(`/pacientes/${p.id}`)}
                  >
                    <User className="mr-2 h-4 w-4 text-muted-foreground" />
                    <span className="truncate">{p.nome_completo}</span>
                    {p.ativo === false ? (
                      <span className="ml-auto text-[10px] text-muted-foreground">arquivada</span>
                    ) : p.inativo ? (
                      <span className="ml-auto text-[10px] text-muted-foreground">inativa</span>
                    ) : p.telefone ? (
                      <span className="ml-auto text-[11px] tabular-nums text-muted-foreground">{p.telefone}</span>
                    ) : null}
                  </CommandItem>
                ))}
              </CommandGroup>

              <CommandGroup heading="Páginas">
                {MAIN_NAV.map((n) => {
                  const Icone = n.icon;
                  return (
                    <CommandItem key={n.url} value={`pagina ${n.title}`} onSelect={() => ir(n.url)}>
                      <Icone className="mr-2 h-4 w-4 text-muted-foreground" /> {n.title}
                    </CommandItem>
                  );
                })}
                <CommandItem value="pagina nova paciente cadastrar" onSelect={() => ir("/pacientes/novo")}>
                  <User className="mr-2 h-4 w-4 text-muted-foreground" /> Cadastrar paciente
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
