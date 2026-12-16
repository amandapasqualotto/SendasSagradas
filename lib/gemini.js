// Chamada ao Gemini com resposta em JSON estruturado (somente no servidor).
// Se o modelo estiver sobrecarregado (503/429/500), tenta de novo e depois usa um modelo reserva.
import { GoogleGenAI, Type } from "@google/genai";

export const MODELO = process.env.GEMINI_MODEL || "gemini-2.5-flash";
// Reserva: GEMINI_MODEL_RESERVA (opcional) e o apelido "gemini-flash-latest", que aponta para o Flash mais recente
const MODELOS = [...new Set([MODELO, process.env.GEMINI_MODEL_RESERVA, "gemini-flash-latest"].filter(Boolean))];

export const S = { type: Type.STRING };
export const N = { type: Type.INTEGER };
export const NUM = { type: Type.NUMBER };
export const lista = (items) => ({ type: Type.ARRAY, items });
export const obj = (properties) => ({ type: Type.OBJECT, properties, required: Object.keys(properties) });

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const temporario = (e) => [429, 500, 503].includes(e?.status);

// Tenta cada modelo (principal e reservas) e repete em erros temporários
async function comTentativas(pedir) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  let ultimoErro;
  for (const modelo of MODELOS) {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      try {
        return { resp: await pedir(ai, modelo), modelo };
      } catch (e) {
        ultimoErro = e;
        if (e?.status === 404) break; // modelo não existe para esta chave: vai para o reserva
        if (!temporario(e)) throw e; // chave inválida etc.: não adianta insistir
        console.warn(`Gemini ${modelo} ocupado (tentativa ${tentativa}): ${e.status}`);
        if (tentativa < 2) await espera(3000);
      }
    }
  }
  throw ultimoErro;
}

// Resposta em JSON estruturado. Devolve { dados, modelo } — "modelo" é o que realmente respondeu
export async function gerar(prompt, schema, temperature = 0.4) {
  const { resp: dados, modelo } = await comTentativas(async (ai, model) => {
    const r = await ai.models.generateContent({
      model, contents: prompt,
      config: { responseMimeType: "application/json", responseSchema: schema, temperature },
    });
    try { return JSON.parse(r.text); } catch (e) {
      // resposta cortada ou malformada: conta como erro temporário e tenta de novo
      throw Object.assign(new Error(`JSON inválido do Gemini: ${e.message}`), { status: 500 });
    }
  });
  return { dados, modelo };
}

// Conversa em texto livre (chat do Discipulado). historico = [{ role: "user" | "model", text }]
export async function conversar(instrucoes, historico, temperature = 0.7) {
  const { resp, modelo } = await comTentativas((ai, model) => ai.models.generateContent({
    model,
    contents: historico.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    config: { systemInstruction: instrucoes, temperature },
  }));
  return { texto: resp.text, modelo };
}

export async function gerarJSON(prompt, schema, temperature) {
  return (await gerar(prompt, schema, temperature)).dados;
}

// Mensagem amigável para mostrar ao usuário
export const mensagemErro = (e) =>
  temporario(e)
    ? "A IA está muito ocupada neste momento. Espere um minutinho e tente de novo."
    : "Não foi possível gerar agora. Tente de novo.";
