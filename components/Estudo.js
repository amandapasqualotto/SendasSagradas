"use client";
import { Fragment, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import MapaBiblico, { lugaresNoMapa } from "./MapaBiblico";

// Bloco de estudo gerado pela IA (estudos/{id}). Se ainda não existe, mostra o botão para gerar.
export default function Estudo({ id, user, rotulo = "Estudar este trecho", abertoInicial = false }) {
  const [est, setEst] = useState(undefined);
  const [aberto, setAberto] = useState(abertoInicial);
  const [erro, setErro] = useState("");
  const [pedindo, setPedindo] = useState(false);

  useEffect(
    () => onSnapshot(doc(db, "estudos", id), (s) => setEst(s.exists() ? s.data() : null), () => setEst(null)),
    [id]
  );

  async function gerar() {
    setErro(""); setPedindo(true); setAberto(true);
    try {
      const r = await fetch("/api/estudo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ id }),
      });
      const j = await r.json().catch(() => ({}));
      // sem mensagem do servidor = a conexão caiu ou demorou demais (comum no celular): o servidor pode
      // continuar gerando, e o estudo aparece sozinho quando ficar pronto
      if (!r.ok) setErro(j.erro || "A conexão demorou demais. Se o estudo não aparecer em 1 ou 2 minutos, tente de novo.");
    } catch { setErro("A conexão caiu. Se o estudo não aparecer em 1 ou 2 minutos, tente de novo."); }
    setPedindo(false);
  }

  const pronto = est?.status === "pronto";
  useEffect(() => { if (pronto) setErro(""); }, [pronto, est?.versao]);
  const antigo = pronto && est.tipo === "trecho" && !(est.versao >= 4); // feito antes das línguas originais / do mapa
  // "gerando" travado (o servidor caiu no meio): depois de 5 min libera o botão de novo
  const iniciado = est?.iniciadoEm?.toMillis?.() || 0;
  const gerandoAgora = est?.status === "gerando" && (!iniciado || Date.now() - iniciado < 330000);
  const gerando = pedindo || gerandoAgora;

  return (
    <div className="bloco-estudo">
      {est === undefined ? <p className="peq">Carregando…</p>
        : pronto ? <button className="btn cheio peq" onClick={() => setAberto(!aberto)}>{aberto ? "Fechar estudo" : `📖 ${rotulo}`}</button>
        : gerando ? <p className="peq"><span className="girando">✦</span> Preparando o estudo… pode levar até 1 minuto. Mantenha esta tela aberta.</p>
        : <button className="btn cheio peq" onClick={gerar}>✦ {rotulo}</button>}
      {erro && <p className="erro">{erro}</p>}
      {antigo && !gerando && <p className="peq">Há uma versão nova deste estudo, com línguas originais e mapa. <button className="btn peq" onClick={gerar}>Atualizar estudo</button></p>}
      {pronto && aberto && <Conteudo e={est} />}
    </div>
  );
}

const Lista = ({ itens, chave, valor }) => (
  <ul>{itens.map((x, i) => <li key={i}><strong>{x[chave]}:</strong> {x[valor]}</li>)}</ul>
);

function Conteudo({ e }) {
  if (e.tipo === "geral") return (
    <div className="estudo">
      <p>{e.oQueEsperar}</p>
      <blockquote><strong>Mensagem do dia:</strong> {e.mensagemPrincipal}</blockquote>
      <h3>Como as leituras se conectam</h3><p>{e.ligacaoEntreLeituras}</p>
      {e.temas?.length > 0 && <p className="temas">{e.temas.map((t, i) => <span key={i}>{t}</span>)}</p>}
    </div>
  );
  if (e.tipo === "oracao") return (
    <div className="estudo">
      {e.aplicacoes?.length > 0 && <><h3>Para a vida</h3><ul>{e.aplicacoes.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
      {e.perguntasReflexao?.length > 0 && <><h3>Perguntas para reflexão</h3><ol>{e.perguntasReflexao.map((a, i) => <li key={i}>{a}</li>)}</ol></>}
      {e.oracao && <><h3>Oração</h3><p><em>{e.oracao}</em></p></>}
    </div>
  );
  return (
    <div className="estudo">
      <p>{e.resumo}</p>
      {e.mensagem && <blockquote><strong>Mensagem central:</strong> {e.mensagem}</blockquote>}
      {secoes(e).sort((a, b) => a[0].localeCompare(b[0], "pt")).map(([titulo, el]) => <Fragment key={titulo}>{el}</Fragment>)}
      {e.versiculoChave && <p className="chave">★ <strong>{e.versiculoChave.referencia}</strong> — {e.versiculoChave.motivo}</p>}
    </div>
  );
}

// Tópicos do estudo de um trecho, em ordem alfabética do título (resumo, mensagem e versículo-chave ficam fora)
function secoes(e) {
  const t = [];
  const add = (titulo, cond, corpo) => cond && t.push([titulo, titulo.startsWith("Geografia") ? corpo : <details><summary>{titulo}</summary>{corpo}</details>]);
  add("Autoria e data", e.autoriaEData, <p>{e.autoriaEData}</p>);
  add("Contexto histórico", e.contextoHistorico, <p>{e.contextoHistorico}</p>);
  add("Personagens", e.personagens?.length, <Lista itens={e.personagens || []} chave="nome" valor="descricao" />);
  add("Povos e culturas", e.povosECulturas, <p>{e.povosECulturas}</p>);
  add("Geografia: antes e hoje", e.geografia?.length, <Geografia itens={e.geografia || []} />);
  add("Conexões com outras partes da Bíblia", e.conexoes?.length, <Lista itens={e.conexoes || []} chave="referencia" valor="explicacao" />);
  add("Línguas originais", e.originais?.length, <ul className="originais">{(e.originais || []).map((o, i) => (
    <li key={i}><strong>“{o.palavra}”</strong> — <em>{o.original}</em><br />{o.sentido}{o.observacao && <><br /><span className="peq">{o.observacao}</span></>}</li>))}</ul>);
  add("Glossário", e.glossario?.length, <Lista itens={e.glossario || []} chave="termo" valor="significado" />);
  return t;
}

// Geografia: mapa atual + comparação entre a época bíblica e hoje. O mapa só é montado quando a seção abre.
function Geografia({ itens }) {
  const [aberta, setAberta] = useState(false);
  const temMapa = lugaresNoMapa(itens).length > 0;
  return (
    <details onToggle={(ev) => setAberta(ev.currentTarget.open)}><summary>Geografia: antes e hoje</summary>
      {aberta && temMapa && <MapaBiblico lugares={itens} />}
      {temMapa && <p className="peq">Mapa atual. Toque num ponto para comparar com a época bíblica. Pontos dourados: localização provável.</p>}
      <ul className="geografia">{itens.map((g, i) => (
        <li key={i}>
          <strong>{g.lugar}</strong>{g.certeza === "provável" && <span className="selo"> localização provável</span>}{g.certeza === "incerta" && <span className="selo"> localização incerta</span>}
          {g.antigamente && <><br /><span className="peq">Na época:</span> {g.antigamente}</>}
          {g.hoje && <><br /><span className="peq">Hoje:</span> {g.hoje}</>}
          {g.descricao && <><br />{g.descricao}</>}
        </li>))}
      </ul>
    </details>
  );
}
