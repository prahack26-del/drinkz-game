const QUESTION_BANK = [
  { category: 'Corpo & Estilo', text: 'Qual corpo você teria por um dia?' },
  { category: 'Corpo & Estilo', text: 'Qual seria o seu look perfeito para uma festa milionária?' },
  { category: 'Corpo & Estilo', text: 'Qual corte de cabelo você nunca teria coragem de fazer?' },
  { category: 'Corpo & Estilo', text: 'Se você fosse um personagem estiloso de filme, quem seria?' },
  { category: 'Humor', text: 'Qual imagem define sua cara na segunda-feira às 7h da manhã?' },
  { category: 'Humor', text: 'Como você fica quando dizem "só mais um drink"?' },
  { category: 'Humor', text: 'Qual meme representa sua vida amorosa atual?' },
  { category: 'Humor', text: 'Qual seria a foto da sua reação ao ganhar na loteria?' },
  { category: 'Situações', text: 'Onde você gostaria de estar exatamente agora?' },
  { category: 'Situações', text: 'O que você levaria para uma ilha deserta?' },
  { category: 'Situações', text: 'Qual seria o seu carro dos sonhos?' },
  { category: 'Situações', text: 'Qual comida você comeria pelo resto da vida?' },
  { category: 'Cultura Pop', text: 'Qual celebridade você convidaria para um churrasco?' },
  { category: 'Cultura Pop', text: 'Qual vilão tem mais a sua personalidade?' },
  { category: 'Cultura Pop', text: 'Se sua vida fosse um álbum musical, qual seria a capa?' },
  { category: 'Absurdos', text: 'Qual animal de estimação exótico você teria em casa?' },
  { category: 'Absurdos', text: 'Qual seria o seu superpoder mais inútil?' },
  { category: 'Absurdos', text: 'O que tem dentro da sua geladeira às 3 da manhã?' },
  { category: 'Ousado', text: 'Qual é o seu tipo ideal em uma única foto?' },
  { category: 'Ousado', text: 'Qual lugar seria perfeito para um encontro inesquecível?' }
];

const ACHIEVEMENTS = {
  FIRST_WIN: {
    id: 'FIRST_WIN',
    name: 'Primeira Vitória',
    description: 'Venceu sua primeira partida no Drinkz Game.'
  },
  UNDEFEATED: {
    id: 'UNDEFEATED',
    name: 'Invicto na Noite',
    description: 'Venceu uma partida ganhando todas as rodadas.'
  },
  SPEED_DEMON: {
    id: 'SPEED_DEMON',
    name: 'Velocista',
    description: 'Enviou uma imagem em menos de 10 segundos.'
  },
  CROWD_FAVORITE: {
    id: 'CROWD_FAVORITE',
    name: 'Rei das Reações',
    description: 'Recebeu 5 ou mais reações acumuladas.'
  },
  VETERAN: {
    id: 'VETERAN',
    name: 'Veterano',
    description: 'Completou 5 partidas no Drinkz Game.'
  }
};

function getSuggestedQuestions(category = null, count = 3) {
  const pool = category && category !== 'Todas'
    ? QUESTION_BANK.filter((q) => q.category === category)
    : QUESTION_BANK;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

function getCategories() {
  return ['Todas', ...new Set(QUESTION_BANK.map((q) => q.category))];
}

module.exports = {
  QUESTION_BANK,
  ACHIEVEMENTS,
  getSuggestedQuestions,
  getCategories
};
