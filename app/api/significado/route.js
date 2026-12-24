// POST /api/significado { palavra, codigo, c, v, v2, texto }
// Explica uma palavra — ou uma frase selecionada — no contexto do versículo. Cada explicação fica salva em
// significados/{palavra}_{COD}_{c}_{v} (frases: f_{hash}_{COD}_{c}_{v}) e é reaproveitada por todos os usuários.
import { createHash } from "crypto";
import { getAdmin, usuarioDaRequisicao } from "@/lib/firebase-admin";
import { gerar, mensagemErro, S, obj } from "@/lib/gemini";
import { porCodigo } from "@/lib/livros";

export const maxDuration = 60;
const SCHEMA = obj({ palavra: S, significado: S, noContexto: S, original: S });

const normalizar = (p) => p.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z-]/g, "");
const PALAVRA = /^[\p{L}'-]{2,30}$/u;

export async function POST(req) {
  const user = await usuarioDaRequisicao(req);
  if (!user) return Response.json({ erro: "Faça login." }, { status: 401 });

  const { palavra: bruto, codigo, c, v, v2, texto } = await req.json().catch(() => ({}));
  const palavra = String(bruto || "").replace(/\s+/g, " ").trim();
  const livro = porCodigo[codigo];
  const frase = palavra.includes(" ");
  const ok = frase ? palavra.length >= 3 && palavra.length <= 300 && !/[<>{}]/.test(palavra) : PALAVRA.test(palavra);
  if (!livro || !ok || !(c >= 1 && c <= livro.caps) || !(v >= 1 && v <= 200))
    return Response.json({ erro: "Pedido inválido" }, { status: 400 });

  const fimV = Number(v2) > v && Number(v2) <= 200 ? Number(v2) : v;
  const referencia = `${livro.nome} ${c}:${v}${fimV > v ? `-${fimV}` : ""}`;
  const chave = frase
    ? `f_${createHash("sha1").update(normalizar(palavra.replace(/ /g, "-"))).digest("hex").slice(0, 16)}`
    : normalizar(palavra);
  const { db, FieldValue } = getAdmin();
  const ref = db.doc(`significados/${chave}_${codigo}_${c}_${v}`);
  const s = await ref.get();
  if (s.exists) return Response.json(s.data());

  const contexto = `"${String(texto || "").slice(0, 1500)}"`;
  const prompt = frase
    ? `Você é um professor de Bíblia que explica o texto de forma simples, em português do Brasil.
Explique o trecho "${palavra}", de ${referencia}. Texto dos versículos:
${contexto}

"palavra": repita o trecho.
"significado": o que o trecho quer dizer, em linguagem simples (2 a 4 frases).
"noContexto": como ele se encaixa no capítulo e no contexto histórico e bíblico, e o que ensina (3 a 5 frases).
"original": termos hebraicos/aramaicos (AT) ou gregos (NT) importantes do trecho, com transliteração e sentido literal;
deixe vazio se não tiver certeza.`
    : `Você é um professor de Bíblia que explica palavras de forma simples, em português do Brasil.
Explique a palavra "${palavra}" como aparece em ${referencia}:
${contexto}

"significado": o significado geral da palavra (1 ou 2 frases).
"noContexto": o que ela quer dizer NESTE versículo, com o contexto bíblico (2 a 4 frases).
"original": o termo hebraico/aramaico (AT) ou grego (NT) por trás da palavra, com transliteração e sentido literal;
deixe vazio se não tiver certeza.`;

  try {
    const { dados: r, modelo } = await gerar(prompt, SCHEMA, 0.3);
    const dados = { ...r, palavra, referencia, modelo, criadoEm: FieldValue.serverTimestamp() };
    await ref.set(dados);
    return Response.json({ ...r, palavra, referencia });
  } catch (e) {
    console.error("significado", e);
    return Response.json({ erro: mensagemErro(e) }, { status: 500 });
  }
}
