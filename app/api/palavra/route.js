// POST /api/palavra -> a Palavra do dia de hoje (a geração e a trava ficam em lib/palavra-servidor.js)
import { getAdmin, usuarioDaRequisicao } from "@/lib/firebase-admin";
import { mensagemErro } from "@/lib/gemini";
import { obterPalavraDoDia } from "@/lib/palavra-servidor";

export const maxDuration = 120;

export async function POST(req) {
  const user = await usuarioDaRequisicao(req);
  if (!user) return Response.json({ erro: "Faça login." }, { status: 401 });
  const { db, FieldValue } = getAdmin();
  try {
    const p = await obterPalavraDoDia(db, FieldValue);
    return Response.json({ status: "pronto", data: p.data });
  } catch (e) {
    console.error("palavra do dia", e);
    return Response.json({ erro: mensagemErro(e) }, { status: 500 });
  }
}
