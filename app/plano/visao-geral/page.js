"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import plano from "@/data/plano-365-dias.json";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth";
import { useProgresso } from "@/lib/progresso";
import Nav from "@/components/Nav";

const sem = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const DIAS = plano.dias.map((d) => ({ ...d, refs: d.capitulos.map((c) => c.referencia).join(" · ") }));

export default function VisaoGeral() {
  const { user, loading } = useAuth();
  const carregados = useProgresso(user);
  const [feitos, setFeitos] = useState(null);
  const [busca, setBusca] = useState("");
  useEffect(() => { if (carregados) setFeitos(new Set(carregados)); }, [carregados]);

  const lista = useMemo(() => {
    const b = sem(busca.trim());
    return b ? DIAS.filter((d) => sem(d.refs).includes(b) || String(d.numero) === b) : DIAS;
  }, [busca]);

  // A bolinha marca/desmarca o dia como concluído, sem precisar abrir o dia
  async function alternar(n) {
    const feito = feitos.has(n);
    const novo = new Set(feitos);
    feito ? novo.delete(n) : novo.add(n);
    setFeitos(novo);
    try {
      await setDoc(doc(db, "usuarios", user.uid, "progresso", String(n)),
        feito ? { concluido: false } : { concluido: true, concluidoEm: serverTimestamp() }, { merge: true });
      if (!feito) await setDoc(doc(db, "usuarios", user.uid), { ultimaLeitura: serverTimestamp() }, { merge: true });
    } catch {
      setFeitos(feitos); // desfaz se não salvou
    }
  }

  if (loading) return <main><p>Carregando…</p></main>;
  if (!user) return <main><p><Link href="/">Entre para continuar</Link></p></main>;

  return (
    <main><Nav /><h1>Visão geral do plano</h1><div className="orn">❦ ❦ ❦</div>
      <div className="card">
        <input placeholder="Buscar um livro (ex.: Romanos) ou o número do dia" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <p className="peq" style={{ margin: ".6em 0 0" }}>Toque na bolinha para marcar um dia como lido (ou desmarcar).</p>
      </div>
      <div className="card">
        {lista.length === 0 ? <p className="peq" style={{ textAlign: "center" }}>Nada encontrado.</p> : (
          <ul className="lista-dias">
            {lista.map((d) => {
              const ok = feitos?.has(d.numero);
              return (
                <li key={d.numero} className={ok ? "ok" : ""}>
                  <button className="num" disabled={!feitos} onClick={() => alternar(d.numero)}
                    aria-label={ok ? `Desmarcar o Dia ${d.numero}` : `Marcar o Dia ${d.numero} como lido`}
                    title={ok ? "Desmarcar" : "Marcar como lido"}>{ok ? "✓" : d.numero}</button>
                  <Link href={`/dia/${d.numero}`}>
                    <span><strong>Dia {d.numero}</strong>{d.origemCalendario ? <span className="peq"> · {d.origemCalendario.dia}/{String(d.origemCalendario.mes).padStart(2, "0")}</span> : null}<br />{d.refs}</span>
                  </Link>
                </li>);
            })}
          </ul>)}
      </div>
    </main>
  );
}
