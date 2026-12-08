"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth";
import Nav from "@/components/Nav";

const SUGESTOES = [
  "Me explica a leitura de hoje",
  "Como posso começar a orar todos os dias?",
  "Qual a diferença entre os quatro evangelhos?",
  "O que a Bíblia quer dizer com graça?",
];
const MAX_GUARDADAS = 60; // mensagens guardadas por conversa

// Negrito e itálico simples (**texto**, *texto*) sem injetar HTML
function emLinha(t) {
  return t.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
      : p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em>
      : <Fragment key={i}>{p}</Fragment>);
}

// Markdown básico das respostas: parágrafos, listas com "-" e listas numeradas
function Texto({ texto }) {
  const blocos = [];
  for (const linha of texto.split("\n")) {
    const l = linha.trim();
    const item = /^[-*•]\s+(.*)/.exec(l), num = /^\d+[.)]\s+(.*)/.exec(l);
    const ult = blocos.at(-1);
    if (item) ult?.tipo === "ul" ? ult.itens.push(item[1]) : blocos.push({ tipo: "ul", itens: [item[1]] });
    else if (num) ult?.tipo === "ol" ? ult.itens.push(num[1]) : blocos.push({ tipo: "ol", itens: [num[1]] });
    else if (l) blocos.push({ tipo: "p", texto: l.replace(/^#+\s*/, "") });
  }
  return blocos.map((b, i) =>
    b.tipo === "p" ? <p key={i}>{emLinha(b.texto)}</p>
      : b.tipo === "ul" ? <ul key={i}>{b.itens.map((x, j) => <li key={j}>{emLinha(x)}</li>)}</ul>
      : <ol key={i}>{b.itens.map((x, j) => <li key={j}>{emLinha(x)}</li>)}</ol>);
}

export default function Discipulado() {
  const { user, loading } = useAuth();
  const [msgs, setMsgs] = useState(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const fim = useRef();
  const ref = user && doc(db, "usuarios", user.uid, "discipulado", "atual");

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "usuarios", user.uid, "discipulado", "atual"))
      .then((s) => setMsgs(s.exists() ? s.data().mensagens || [] : []))
      .catch(() => setMsgs([]));
  }, [user]);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, enviando]);

  const guardar = (lista) =>
    setDoc(ref, { mensagens: lista.slice(-MAX_GUARDADAS), atualizadoEm: serverTimestamp() }).catch(() => {});

  async function enviar(conteudo) {
    const t = (conteudo ?? texto).trim();
    if (!t || enviando) return;
    setErro(""); setTexto(""); setEnviando(true);
    const lista = [...msgs, { role: "user", text: t.slice(0, 2000) }];
    setMsgs(lista);
    try {
      const r = await fetch("/api/discipulado", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ mensagens: lista }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não foi possível responder agora. Tente de novo.");
      const nova = [...lista, { role: "model", text: j.texto }];
      setMsgs(nova); guardar(nova);
    } catch (e) {
      setErro(e.message || "Sem conexão. Tente de novo.");
      setMsgs(msgs); setTexto(t); // devolve a mensagem para a caixa
    }
    setEnviando(false);
  }

  function novaConversa() {
    if (msgs.length && !window.confirm("Começar uma nova conversa? A atual será apagada.")) return;
    setMsgs([]); setErro(""); guardar([]);
  }

  if (loading) return <main><p>Carregando…</p></main>;
  if (!user) return <main><p><Link href="/">Entre para continuar</Link></p></main>;

  return (
    <main><Nav /><h1>Discipulado</h1><div className="orn">❦ ❦ ❦</div>
      <p className="peq" style={{ textAlign: "center", marginTop: 0 }}>
        Converse sobre a Bíblia, tire dúvidas e receba direção para a sua caminhada. Respostas geradas por IA: caminhe também com a sua liderança e a sua igreja.
      </p>

      {msgs === null ? <p>Carregando…</p> : (
        <>
          <div className="chat">
            {msgs.length === 0 && (
              <div className="msg ia">
                <p>Olá! 🙏 Que bom ter você aqui. Pode me perguntar o que quiser sobre a Bíblia, a fé ou a leitura do dia.</p>
                <div className="sugestoes">
                  {SUGESTOES.map((s) => <button key={s} className="btn peq" onClick={() => enviar(s)}>{s}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role === "user" ? "eu" : "ia"}`}>
                {m.role === "user" ? <p style={{ whiteSpace: "pre-wrap" }}>{m.text}</p> : <Texto texto={m.text} />}
              </div>))}
            {enviando && <div className="msg ia"><p><span className="girando">✦</span> Pensando…</p></div>}
            <div ref={fim} />
          </div>

          {erro && <p className="erro">{erro}</p>}
          <div className="caixa-chat">
            <textarea rows={2} maxLength={2000} value={texto} placeholder="Escreva sua pergunta…"
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
            <button className="btn cheio" disabled={enviando || !texto.trim()} onClick={() => enviar()}>Enviar</button>
          </div>
          {msgs.length > 0 && <p style={{ textAlign: "center" }}><button className="btn peq" onClick={novaConversa}>Nova conversa</button></p>}
        </>
      )}
    </main>
  );
}
