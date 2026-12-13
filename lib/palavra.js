// Palavra do dia: temas que se revezam (um por dia) e a data no fuso do app
export const TEMAS = [
  "Esperança", "Fé", "Gratidão", "Perdão", "Paz em meio à ansiedade", "Amor ao próximo", "Família",
  "Trabalho e propósito", "Descanso em Deus", "Coragem", "Humildade", "Paciência", "Sabedoria", "Oração",
  "Generosidade", "Alegria", "Consolo na dor", "Identidade em Cristo", "Graça", "Fidelidade de Deus",
  "Obediência", "Esperar no tempo de Deus", "Amizade", "Servir", "Santidade", "Força na fraqueza",
  "Recomeço", "Confiança no futuro", "A Palavra de Deus", "Louvor e adoração", "Unidade", "Mansidão",
  "Domínio próprio", "Contentamento", "Justiça", "Compaixão", "Reconciliação", "Vigilância", "Missão",
  "Vida eterna", "Criação", "Provisão", "Cura", "Proteção", "Escolhas e decisões", "Arrependimento",
  "Salvação", "Espírito Santo", "Comunidade e igreja", "Fruto do Espírito", "Tentação e vitória",
  "Propósito de vida", "Cuidado com o coração", "Língua e palavras",
];

// Fuso fixo (o mesmo no servidor e no navegador), para todos virarem o dia juntos
export const FUSO = "America/Sao_Paulo";
export const dataHoje = () => new Date().toLocaleDateString("en-CA", { timeZone: FUSO }); // AAAA-MM-DD

// Tema do dia: o dia do ano escolhe o tema, então dias seguidos nunca repetem
export function temaDoDia(data) {
  const [a, m, d] = data.split("-").map(Number);
  const diaDoAno = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(a, 0, 1)) / 864e5);
  return TEMAS[(diaDoAno + a) % TEMAS.length];
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export function dataPorExtenso(data) {
  const [a, m, d] = data.split("-").map(Number);
  return `${SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${d} de ${MESES[m - 1]} de ${a}`;
}
