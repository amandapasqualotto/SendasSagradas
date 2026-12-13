"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth";
import { dataHoje } from "@/lib/palavra";
import CartaoPalavra from "@/components/CartaoPalavra";
import Nav from "@/components/Nav";

export default function PalavraDoDia() {
  const { user, loading } = useAuth();
  const hoje = dataHoje();
  const [atual, setAtual] = useState(undefined);
  const [erro, setErro] = useState("");
  const [historico, setHistorico] = useState([]);
  const [salvas, setSalvas] = useState(new Set());
  const [filtro, setFiltro] = useState("todas");
  const [aberta, setAberta] = useState(null);

  // Palavra de hoje: lê do banco; se ainda não existe, pede para o servidor gerar
  useEffect(() => {
    if (!user) return;
    let pediu = false;
    return onSnapshot(doc(db, "palavras", hoje), async (s) => {
      const p = s.exists() ? s.data() : null;
      setAtual(p);
      if ((!p || p.status !== "pronto") && !pediu) {
        pediu = true;
        try {
          const r = await fetch("/api/palavra", { method: "POST", headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
          if (!r.ok) setErro((await r.json().catch(() => ({}))).erro || "Não foi possível preparar a palavra de hoje.");
        } catch { setErro("Sem conexão. Tente de novo."); }
      }
    }, () => setAtual(null));
  }, [user, hoje]);

  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, "palavras"), orderBy("data", "desc"), limit(120)))
      .then((s) => setHistorico(s.docs.map((d) => d.data()).filter((p) => p.status === "pronto" && p.data !== hoje)))
      .catch(() => {});
    return onSnapshot(collection(db, "usuarios", user.uid, "palavras_salvas"), (s) => setSalvas(new Set(s.docs.map((d) => d.id))));
  }, [user, hoje]);

  function alternarSalva(p) {
    const r = doc(db, "usuarios", user.uid, "palavras_salvas", p.data);
    salvas.has(p.data) ? deleteDoc(r) : setDoc(r, { data: p.data, referencia: p.referencia, titulo: p.titulo, salvaEm: serverTimestamp() });
  }

  if (loading) return <main><p>Carregando…</p></main>;
  if (!user) return <main><p><Link href="/">Entre para continuar</Link></p></main>;
  const lista = filtro === "salvas" ? historico.filter((p) => salvas.has(p.data)) : historico;
  const pronta = atual?.status === "pronto";

  return (
    <main><Nav /><h1>Palavra do dia</h1><div className="orn">❦ ❦ ❦</div>
      <div className="card">
        {pronta ? <CartaoPalavra p={atual} salva={salvas.has(atual.data)} aoSalvar={() => alternarSalva(atual)} />
          : erro ? <p className="erro">{erro}</p>
          : <p><span className="girando">✦</span> Preparando a palavra de hoje…</p>}
      </div>

      <h2 className="secao">Dias anteriores</h2>
      <div className="filtros">
        <button className={`btn peq ${filtro === "todas" ? "cheio" : ""}`} onClick={() => setFiltro("todas")}>Todas</button>
        <button className={`btn peq ${filtro === "salvas" ? "cheio" : ""}`} onClick={() => setFiltro("salvas")}>♥ Salvas</button>
      </div>
      {lista.length === 0 ? <p className="peq" style={{ textAlign: "center" }}>
          {filtro === "salvas" ? "Você ainda não salvou nenhuma palavra. Toque em ♡ Salvar para guardar." : "As palavras dos próximos dias vão aparecer aqui."}</p>
        : lista.map((p) => (
          <div key={p.data} className="card">
            {aberta === p.data
              ? <CartaoPalavra p={p} salva={salvas.has(p.data)} aoSalvar={() => alternarSalva(p)} />
              : <CartaoPalavra p={p} compacto />}
            <p style={{ margin: 0 }}><button className="btn peq" onClick={() => setAberta(aberta === p.data ? null : p.data)}>{aberta === p.data ? "Fechar" : "Ler a mensagem"}</button></p>
          </div>))}
    </main>
  );
}
