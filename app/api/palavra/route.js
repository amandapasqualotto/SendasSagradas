// POST /api/palavra -> a Palavra do dia de hoje (gera uma única vez por data e guarda em palavras/{AAAA-MM-DD})
// A IA escolhe o versículo e escreve a mensagem; o TEXTO do versículo vem da Bíblia Livre (API bíblica),
// nunca da IA. Versículos usados nos últimos dias são evitados.
import { getAdmin, usuarioDaRequisicao } from "@/lib/firebase-admin";
import { gerar, mensagemErro, S, N, obj } from "@/lib/gemini";
import { buscarPorCodigo } from "@/lib/biblia.mjs";
import { porCodigo, referencia } from "@/lib/livros";
import { dataHoje, temaDoDia } from "@/lib/palavra";

export const maxDuration = 120;
const SCHEMA = obj({
  titulo: S,
  livro: S, capitulo: N, versiculoInicio: N, versiculoFim: N,
  mensagem: S, aplicacao: S, reflexao: S, oracao: S,
});
const CODIGOS = Object.keys(porCodigo).join(", ");

async function gerarPalavra(db, data, tema) {
  const recentes = await db.collection("palavras").orderBy("data", "desc").limit(60).get();
  const usados = recentes.docs.map((d) => d.data().referencia).filter(Boolean);

  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    const { dados: r, modelo } = await gerar(`Você escreve a "Palavra do dia" de um aplicativo cristão de leitura bíblica,
em português do Brasil, para cristãos de diferentes denominações.

Tema de hoje: ${tema}.

Escolha UM versículo (ou trecho curto de até 3 versículos seguidos) que fale bem desse tema e escreva:
- "titulo": um título curto e inspirador (até 8 palavras).
- "livro": o código do livro, um destes: ${CODIGOS}. "capitulo", "versiculoInicio" e "versiculoFim" (igual ao início se for um só).
- "mensagem": uma mensagem de 120 a 180 palavras, em 2 ou 3 parágrafos, explicando o versículo no contexto e
  aplicando o tema à vida de hoje. Tom acolhedor, sem jargão. Não reescreva o versículo inteiro: ele será mostrado à parte.
- "aplicacao": uma atitude prática e concreta para viver o tema hoje (1 frase).
- "reflexao": uma pergunta para meditar (1 frase).
- "oracao": uma oração curta em primeira pessoa (2 ou 3 frases).
Use só referências que existem de fato, com a numeração das Bíblias em português.
${usados.length ? `Não use nenhuma destas referências, já usadas nos últimos dias: ${usados.join("; ")}.` : ""}`, SCHEMA, 0.8);

    const livro = porCodigo[r.livro];
    const v1 = r.versiculoInicio, v2 = Math.max(r.versiculoFim || v1, v1);
    if (!livro || !(r.capitulo >= 1 && r.capitulo <= livro.caps) || !(v1 >= 1) || v2 - v1 > 2) continue;
    const versos = await buscarPorCodigo(r.livro, r.capitulo, r.capitulo, `${v1}-${v2}`).catch(() => []);
    if (!versos.length) continue;
    const ref = referencia(r.livro, r.capitulo, r.capitulo, v1 === v2 ? `${v1}` : `${v1}-${v2}`);
    if (usados.includes(ref)) continue;
    return {
      data, tema, titulo: r.titulo, referencia: ref, codigo: r.livro, capitulo: r.capitulo,
      versiculo: versos.map((v) => v.t).join(" "),
      mensagem: r.mensagem, aplicacao: r.aplicacao, reflexao: r.reflexao, oracao: r.oracao, modelo,
    };
  }
  throw new Error("Não consegui escolher um versículo válido.");
}

export async function POST(req) {
  const user = await usuarioDaRequisicao(req);
  if (!user) return Response.json({ erro: "Faça login." }, { status: 401 });

  const { db, FieldValue } = getAdmin();
  const data = dataHoje();
  const ref = db.doc(`palavras/${data}`);

  // trava: só uma pessoa gera a palavra do dia; as outras esperam e leem a mesma
  const estado = await db.runTransaction(async (t) => {
    const s = await t.get(ref);
    if (s.exists) {
      const p = s.data();
      if (p.status === "pronto") return "pronto";
      if (Date.now() - (p.iniciadoEm?.toMillis?.() || 0) < 150000) return "gerando";
    }
    t.set(ref, { status: "gerando", data, iniciadoEm: FieldValue.serverTimestamp() });
    return "ok";
  });
  if (estado !== "ok") return Response.json({ status: estado, data });

  try {
    const palavra = await gerarPalavra(db, data, temaDoDia(data));
    await ref.set({ status: "pronto", ...palavra, geradoEm: FieldValue.serverTimestamp() });
    return Response.json({ status: "pronto", data });
  } catch (e) {
    console.error("palavra do dia", e);
    await ref.delete().catch(() => {});
    return Response.json({ erro: mensagemErro(e) }, { status: 500 });
  }
}
