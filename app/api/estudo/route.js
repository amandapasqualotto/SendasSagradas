// POST /api/estudo { id }
// Gera com o Gemini (uma única vez) e guarda em Firestore: estudos/{id}.
//   t_GEN_1-2     -> estudo de um trecho (usado no plano e na Bíblia em ordem)
//   d12_geral     -> visão geral do Dia 12
//   d12_oracao    -> oração e reflexões do Dia 12
// Os estudos de trecho usam também os materiais de apoio importados (PDFs).
import { getAdmin, usuarioDaRequisicao } from "@/lib/firebase-admin";
import { gerar, mensagemErro, S, NUM, lista, obj } from "@/lib/gemini";
import { lerId } from "@/lib/estudos";
import { porCodigo, referencia } from "@/lib/livros";
import { buscarPorCodigo } from "@/lib/biblia.mjs";
import { buscarFontes } from "@/lib/fontes";
import plano from "@/data/plano-365-dias.json";

export const maxDuration = 300;

const PAPEL = `Você é um professor de teologia bíblica e de história do Antigo Oriente Próximo e do mundo greco-romano,
escrevendo para um aplicativo cristão de leitura bíblica em português do Brasil.
Tom acolhedor, claro, sem jargão desnecessário, adequado a cristãos de diferentes denominações.
Seja fiel ao texto e historicamente cuidadoso: não invente datas, nomes ou referências; quando algo for
tradição ou hipótese, diga isso.`;

const SCHEMAS = {
  trecho: obj({
    resumo: S,
    autoriaEData: S,
    contextoHistorico: S,
    personagens: lista(obj({ nome: S, descricao: S })),
    povosECulturas: S,
    conexoes: lista(obj({ referencia: S, explicacao: S })),
    versiculoChave: obj({ referencia: S, motivo: S }),
    glossario: lista(obj({ termo: S, significado: S })),
    originais: lista(obj({ palavra: S, original: S, sentido: S, observacao: S })),
    mensagem: S,
  }),
  geral: obj({ oQueEsperar: S, ligacaoEntreLeituras: S, mensagemPrincipal: S, temas: lista(S) }),
  oracao: obj({ aplicacoes: lista(S), perguntasReflexao: lista(S), oracao: S }),
};
// Geografia (antes e hoje + coordenadas para o mapa) vai num pedido separado e menor, feito em paralelo
const SCHEMA_GEO = obj({
  geografia: lista(obj({ lugar: S, antigamente: S, hoje: S, descricao: S, certeza: S, lat: NUM, lng: NUM })),
});

// --- Geografia: normaliza a resposta da IA e tenta de novo se vier sem "antigamente"/"hoje"/coordenadas ---
const num = (v) => { const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : v; return Number.isFinite(n) ? n : 0; };
const tirarAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
function normalizarGeo(dados) {
  const itens = Array.isArray(dados) ? dados : dados?.geografia || dados?.lugares || [];
  return itens.filter((x) => x && typeof x === "object").map((x) => {
    const c = tirarAcento(x.certeza);
    return {
      lugar: x.lugar || x.nome || "",
      antigamente: x.antigamente || x.naEpoca || x.epoca || x.epocaBiblica || "",
      hoje: x.hoje || x.atualmente || x.localAtual || "",
      descricao: x.descricao || x.papel || "",
      certeza: c.startsWith("prov") ? "provável" : c.startsWith("incert") || c.startsWith("desc") ? "incerta" : "conhecida",
      lat: num(x.lat ?? x.latitude), lng: num(x.lng ?? x.lon ?? x.longitude),
    };
  }).filter((x) => x.lugar).slice(0, 8);
}
// "completa" = a maioria dos lugares tem o comparativo e (se não for incerto) coordenadas
const completa = (g) => g.length > 0 && g.filter((x) => x.antigamente && x.hoje && (x.certeza === "incerta" || x.lat || x.lng)).length >= g.length / 2;
async function gerarGeografia(prompt, id) {
  let melhor = [];
  const inicio = Date.now();
  for (const temp of [0.2, 0.5]) {
    if (temp !== 0.2 && Date.now() - inicio > 60000) break; // sem tempo para outra tentativa
    try {
      const { dados, modelo } = await gerar(prompt, SCHEMA_GEO, temp);
      const g = normalizarGeo(dados);
      if (completa(g)) return g;
      console.warn("Geografia incompleta", id, modelo, JSON.stringify(dados).slice(0, 500));
      if (g.length > melhor.length) melhor = g;
    } catch (e) { console.error("Erro na geografia", id, e); }
  }
  return melhor;
}

async function montar(info, db) {
  if (info.tipo === "trecho") {
    const ref = referencia(info.codigo, info.c1, info.c2, info.vers);
    const versos = await buscarPorCodigo(info.codigo, info.c1, info.c2, info.vers);
    const texto = versos.map((v) => `${v.c}:${v.v} ${v.t}`).join("\n").slice(0, 30000);
    const fontes = await buscarFontes(db, info.codigo, info.c1, info.c2);
    return {
      referencia: ref,
      prompt: `${PAPEL}

Prepare o ESTUDO de ${ref}. Texto bíblico (Bíblia Livre):
${texto}
${fontes ? `
MATERIAIS DE APOIO (da biblioteca do app; podem ter erros de tradução automática e refletem a visão dos seus autores):
${fontes}

Use esses materiais como referência adicional: sintetize com suas palavras, não copie frases inteiras e,
quando trouxerem uma interpretação própria de uma tradição, apresente-a como uma das leituras possíveis.
` : ""}
Inclua: resumo do que acontece; autoria e data provável (indique quando há debate); contexto histórico, político e social;
personagens principais; povos e costumes citados; conexões com outras
partes da Bíblia (com referências); um versículo-chave; glossário dos termos difíceis; e a mensagem central do trecho.

"originais" (NAS LÍNGUAS ORIGINAIS): escolha de 2 a 5 palavras ou expressões do trecho em que o hebraico/aramaico (AT)
ou o grego (NT) acrescenta sentido, tem nuances que a tradução não alcança, foi traduzido de formas diferentes ao longo
da história ou costuma ser mal compreendido. Para cada uma: "palavra" (como aparece na tradução em português),
"original" (o termo na língua original + transliteração, ex.: "hesed (חֶסֶד)"), "sentido" (o significado literal e o
campo de sentido) e "observacao" (o que muda ou se perde na tradução e por que isso importa para entender o texto).
Seja rigoroso: use apenas termos e sentidos bem estabelecidos nos léxicos e comentários; quando houver debate entre
estudiosos, diga isso; se não tiver segurança sobre um termo, não o inclua. Se não houver nada relevante, devolva lista vazia.
`,
      promptGeo: `${PAPEL}

Texto bíblico de ${ref} (Bíblia Livre):
${texto}

"geografia": os lugares do trecho (até 8), cada um comparando a época bíblica com hoje:
"lugar" (o nome como aparece no texto), "antigamente" (o que era e a que povo, reino ou região pertencia na época),
"hoje" (onde fica atualmente: país e região, cidade ou sítio arqueológico atual), "descricao" (o papel do lugar no trecho),
"certeza" = "conhecida" (localização bem estabelecida), "provável" (identificação mais aceita, mas debatida) ou "incerta"
(desconhecida ou simbólica, como o Éden); "lat" e "lng" = coordenadas aproximadas do lugar, em graus decimais
(para "incerta", use 0 e 0). Não invente localizações: na dúvida, use "incerta".

Preencha TODOS os campos de cada lugar, separados (não junte "antigamente" e "hoje" dentro de "descricao").
Formato exato da resposta (exemplo):
{"geografia":[{"lugar":"Belém","antigamente":"Pequena aldeia da Judeia, terra natal de Davi, sob o reino de Herodes","hoje":"Belém (Bayt Lahm), Cisjordânia, Palestina","descricao":"Onde Jesus nasce e os magos o encontram","certeza":"conhecida","lat":31.705,"lng":35.200}]}`,
    };
  }
  const dia = plano.dias.find((d) => d.numero === info.dia);
  const refs = dia.capitulos.map((c) => c.referencia).join("; ");
  if (info.tipo === "geral") {
    return {
      referencia: `Dia ${info.dia}`,
      prompt: `${PAPEL}

Escreva a VISÃO GERAL do Dia ${info.dia} do plano anual de leitura, com as leituras: ${refs}.
"oQueEsperar": o que a pessoa vai encontrar hoje, em um parágrafo convidativo.
"ligacaoEntreLeituras": como as leituras do dia conversam entre si.
"mensagemPrincipal": a mensagem central do dia, em uma ou duas frases.
"temas": 3 a 5 temas do dia (palavras ou expressões curtas).`,
    };
  }
  return {
    referencia: `Dia ${info.dia}`,
    prompt: `${PAPEL}

Prepare o momento de ORAÇÃO E REFLEXÃO do Dia ${info.dia} do plano anual de leitura, com as leituras: ${refs}.
"aplicacoes": 3 a 5 aplicações práticas para a vida hoje.
"perguntasReflexao": 3 a 5 perguntas para meditar ou conversar em grupo.
"oracao": uma oração curta, em primeira pessoa, baseada nas leituras.`,
  };
}

function valido(info) {
  if (!info) return false;
  if (info.tipo === "trecho") {
    const l = porCodigo[info.codigo];
    return l && info.c1 >= 1 && info.c1 <= info.c2 && info.c2 <= l.caps && info.c2 - info.c1 <= 6;
  }
  return plano.dias.some((d) => d.numero === info.dia);
}

export async function POST(req) {
  const user = await usuarioDaRequisicao(req);
  if (!user) return Response.json({ erro: "Faça login." }, { status: 401 });

  const { id } = await req.json().catch(() => ({}));
  const info = lerId(id);
  if (!valido(info)) return Response.json({ erro: "Estudo inválido" }, { status: 400 });

  const { db, FieldValue } = getAdmin();
  const ref = db.doc(`estudos/${id}`);

  // Trava para duas pessoas não gerarem o mesmo estudo ao mesmo tempo
  let anterior = null; // estudo antigo, devolvido se a nova geração falhar
  const pode = await db.runTransaction(async (t) => {
    const s = await t.get(ref);
    if (s.exists) {
      const r = s.data();
      if (r.status === "pronto") anterior = r;
      // estudos de trecho de versões anteriores (sem línguas originais / sem mapa) podem ser gerados de novo
      if (r.status === "pronto" && (r.tipo !== "trecho" || r.versao >= 4)) return "pronto";
      const idade = Date.now() - (r.iniciadoEm?.toMillis?.() || 0);
      if (r.status === "gerando" && idade < 320000) return "gerando";
    }
    t.set(ref, { status: "gerando", iniciadoEm: FieldValue.serverTimestamp() });
    return "ok";
  });
  if (pode !== "ok") return Response.json({ status: pode });

  try {
    const { prompt, promptGeo, referencia: refTxt } = await montar(info, db);
    const [{ dados: estudo, modelo }, geo] = await Promise.all([
      gerar(prompt, SCHEMAS[info.tipo]),
      // se só a geografia falhar, o estudo sai mesmo assim (sem o mapa)
      promptGeo ? gerarGeografia(promptGeo, id) : null,
    ]);
    if (promptGeo) estudo.geografia = geo || [];
    await ref.set({
      status: "pronto", tipo: info.tipo, versao: 4, referencia: refTxt, ...estudo,
      modelo, geradoEm: FieldValue.serverTimestamp(),
    });
    return Response.json({ status: "pronto" });
  } catch (e) {
    console.error("Erro ao gerar estudo", id, e);
    await (anterior ? ref.set(anterior) : ref.delete()).catch(() => {});
    return Response.json({ erro: mensagemErro(e) }, { status: 500 });
  }
}
