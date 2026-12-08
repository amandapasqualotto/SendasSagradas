// POST /api/discipulado { mensagens: [{ role: "user" | "model", text }] }
// Chat de discipulado/mentoria com o Gemini. A conversa fica guardada no navegador do usuário
// (Firestore: usuarios/{uid}/discipulado/atual); aqui só respondemos à última mensagem.
// Limite diário por usuário para controlar o custo.
import { getAdmin, usuarioDaRequisicao } from "@/lib/firebase-admin";
import { conversar, mensagemErro } from "@/lib/gemini";
import plano from "@/data/plano-365-dias.json";

export const maxDuration = 60;
const LIMITE_DIA = Number(process.env.DISCIPULADO_LIMITE_DIA || 40);
const TZ = process.env.LEMBRETES_TZ || "America/Sao_Paulo";

const INSTRUCOES = `Você é o Discipulador do Sendas Sagradas, um aplicativo cristão de leitura e estudo da Bíblia.
Seu papel é acompanhar a pessoa como um mentor paciente e acolhedor: tirar dúvidas sobre a Bíblia, a fé cristã
e a vida devocional, ajudar a entender as leituras e sugerir caminhos práticos de oração e estudo.

Como responder:
- Português do Brasil, tom caloroso, claro e respeitoso. Respostas curtas (até cerca de 250 palavras), a menos que a
  pessoa peça mais. Use listas e negrito quando ajudarem.
- Baseie-se na Bíblia e cite as referências (ex.: João 3:16). Diferencie o que o texto diz do que é interpretação.
- Não invente versículos, citações, datas ou autores. Se não tiver certeza, diga isso.
- Quando cristãos de tradições diferentes discordam, apresente as principais visões com respeito, sem impor uma denominação.
- Você não substitui o pastor, a liderança ou a comunidade local: quando fizer sentido, incentive a pessoa a conversar
  com eles e a caminhar em comunidade.
- Saúde, questões jurídicas ou psicológicas: acolha, ofereça a perspectiva bíblica com cuidado e recomende procurar um profissional.
- Se a pessoa mencionar pensamentos de suicídio, de se machucar, abuso ou violência: acolha com carinho, leve a sério,
  e incentive a buscar ajuda agora: CVV (ligue 188, 24 horas, gratuito, ou cvv.org.br), SAMU 192 em emergência médica,
  Polícia 190 em perigo imediato e Ligue 180 em caso de violência contra a mulher. Não minimize o que ela sente.
- Assuntos sem relação com fé, Bíblia ou vida cristã: responda em uma frase e traga a conversa de volta com gentileza.`;

const hoje = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });

export async function POST(req) {
  const user = await usuarioDaRequisicao(req);
  if (!user) return Response.json({ erro: "Faça login." }, { status: 401 });

  const { mensagens } = await req.json().catch(() => ({}));
  const historico = (Array.isArray(mensagens) ? mensagens : [])
    .filter((m) => (m.role === "user" || m.role === "model") && typeof m.text === "string" && m.text.trim())
    .slice(-20)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
  if (!historico.length || historico.at(-1).role !== "user")
    return Response.json({ erro: "Mensagem inválida." }, { status: 400 });

  const { db, FieldValue } = getAdmin();

  // Limite de mensagens por dia (contador gravado só pelo servidor)
  const contador = db.doc(`usuarios/${user.uid}/uso/discipulado-${hoje()}`);
  const dentro = await db.runTransaction(async (t) => {
    const s = await t.get(contador);
    const n = s.exists ? s.data().mensagens || 0 : 0;
    if (n >= LIMITE_DIA) return false;
    t.set(contador, { mensagens: FieldValue.increment(1) }, { merge: true });
    return true;
  });
  if (!dentro)
    return Response.json({ erro: `Você chegou ao limite de ${LIMITE_DIA} mensagens por hoje. Amanhã a conversa continua! 🙏` }, { status: 429 });

  // Contexto: nome da pessoa e a leitura em que ela está no plano
  let contexto = "";
  try {
    const p = (await db.doc(`usuarios/${user.uid}`).get()).data() || {};
    const dia = plano.dias.find((d) => d.numero === (p.diaAtual || 1));
    const nome = (p.nome || "").split(" ")[0];
    contexto = `\n\nContexto da pessoa: ${nome ? `chama-se ${nome}; ` : ""}está no Dia ${dia?.numero || 1} do plano anual, ` +
      `com as leituras ${dia ? dia.capitulos.map((c) => c.referencia).join(", ") : "do início do plano"}.`;
  } catch {}

  try {
    const { texto } = await conversar(INSTRUCOES + contexto, historico);
    return Response.json({ texto });
  } catch (e) {
    console.error("discipulado", e);
    return Response.json({ erro: mensagemErro(e) }, { status: 500 });
  }
}
