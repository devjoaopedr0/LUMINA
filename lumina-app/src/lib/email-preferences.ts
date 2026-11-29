/** Preferências de e-mail. As chaves são as mesmas da API (email-catalog.ts). */
export interface EmailPreferences {
  studyUpdates: boolean;
  reviewReminders: boolean;
  weeklySummary: boolean;
  reengagement: boolean;
  productNews: boolean;
  promotions: boolean;
}

interface Option {
  key: keyof EmailPreferences;
  label: string;
  description: string;
}

export const EMAIL_PREFERENCE_GROUPS: { title: string; options: Option[] }[] = [
  {
    title: "Estudos",
    options: [
      { key: "studyUpdates", label: "Diagnóstico e plano de estudos", description: "Quando o diagnóstico termina ou o plano fica pronto." },
      { key: "reviewReminders", label: "Lembretes de revisão", description: "Quando há conteúdos para revisar." },
      { key: "weeklySummary", label: "Resumo semanal", description: "Às segundas-feiras, se você estudou na semana anterior." },
      { key: "reengagement", label: "Retorno aos estudos", description: "Uma mensagem depois de uma pausa mais longa." },
    ],
  },
  {
    title: "Novidades e ofertas (só com a sua autorização)",
    options: [
      { key: "productNews", label: "Novidades da plataforma", description: "Novos recursos e melhorias." },
      { key: "promotions", label: "Ofertas e campanhas", description: "Planos, promoções e parcerias." },
    ],
  },
];
