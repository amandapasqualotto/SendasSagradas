"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { dataPorExtenso } from "@/lib/palavra";

// Cartão com a palavra de um dia
export default function CartaoPalavra({ p, salva, aoSalvar, compacto }) {
  const router = useRouter();
  const [aviso, setAviso] = useState("");
  async function copiar() {
    await navigator.clipboard.writeText(`“${p.versiculo}” (${p.referencia})\n\n${p.titulo}\n${p.mensagem}`).catch(() => {});
    setAviso("Copiado ✓"); setTimeout(() => setAviso(""), 1500);
  }
  return (
    <div className="palavra">
      <p className="tema-dia"><span>{p.tema}</span> <span className="peq">{dataPorExtenso(p.data)}</span></p>
      <h2>{p.titulo}</h2>
      <blockquote className="versiculo-dia">“{p.versiculo}”<br /><Link className="peq" href={`/biblia/${p.codigo.toLowerCase()}/${p.capitulo}`}>{p.referencia}</Link></blockquote>
      {!compacto && <>
        {p.mensagem.split(/\n+/).map((t, i) => <p key={i}>{t}</p>)}
        <p><strong>Para viver hoje:</strong> {p.aplicacao}</p>
        <p><strong>Para refletir:</strong> {p.reflexao}</p>
        <p><em>{p.oracao}</em></p>
        <p className="botoes">
          <button className={`btn peq ${salva ? "cheio" : ""}`} onClick={aoSalvar}>{salva ? "♥ Salva" : "♡ Salvar"}</button>
          <button className="btn peq" onClick={copiar}>{aviso || "Copiar"}</button>
          <button className="btn peq" onClick={() => router.push(`/mural?ref=${encodeURIComponent(p.referencia)}&texto=${encodeURIComponent(p.versiculo)}`)}>Compartilhar no mural</button>
        </p>
      </>}
    </div>
  );
}

