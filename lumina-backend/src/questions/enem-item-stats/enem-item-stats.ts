import data2009 from './data-2009.json';
import data2010 from './data-2010.json';
import data2011 from './data-2011.json';
import data2012 from './data-2012.json';
import data2013 from './data-2013.json';
import data2014 from './data-2014.json';
import data2015 from './data-2015.json';
import data2016 from './data-2016.json';
import data2017 from './data-2017.json';
import data2018 from './data-2018.json';
import data2019 from './data-2019.json';
import data2020 from './data-2020.json';
import data2021 from './data-2021.json';
import data2022 from './data-2022.json';
import data2023 from './data-2023.json';
import data2024 from './data-2024.json';
import data2025 from './data-2025.json';

/**
 * Como os participantes responderam cada questão do ENEM, segundo os
 * microdados do Inep (docs/DADOS_DO_ENEM.md). Os arquivos data-<ano>.json saem
 * de scripts/enem-microdados.py e só têm totais.
 */
export interface EnemItemStats {
  year: number;
  participants: number;
  correctPercent: number;
  alternatives: { position: number; percent: number }[];
  /** A alternativa errada mais marcada. */
  topWrong: { position: number; percent: number };
  /** Acerto de quem ficou em cada faixa de nota da área; null = pouca gente na faixa. */
  bands: { label: string; correctPercent: number | null }[];
}

interface ItemRow {
  application: string;
  number: number;
  language: string | null;
  key: string;
  participants: number;
  choices: number[];
  bands: (number | null)[];
}

const BAND_LABELS = ['Até 499', '500 a 599', '600 a 699', '700 ou mais'];
const FILES: { year: number; items: ItemRow[] }[] = [data2009, data2010, data2011, data2012, data2013, data2014, data2015, data2016, data2017, data2018, data2019, data2020, data2021, data2022, data2023, data2024, data2025];
const keyOf = (year: number, application: string, number: number, language: string | null) => [year, application, number, language ?? ''].join('|');
const INDEX = new Map(FILES.flatMap((file) => file.items.map((item) => [keyOf(file.year, item.application, item.number, item.language), item] as const)));

/** As cinco questões de língua estrangeira: 91 a 95 até 2016 (2009 não teve), 1 a 5 desde 2017. */
const isLanguageSlot = (year: number, number: number) => (year >= 2017 ? number <= 5 : year >= 2010 && number >= 91 && number <= 95);

/**
 * Os dados seguem a numeração de um caderno por aplicação: o azul. A PPL não teve
 * caderno azul de 2011 a 2015: vale o branco no 1º dia e o cinza no 2º. A 3ª aplicação
 * de 2014 também não teve azul e fica sem número (menos de 1.000 participantes).
 */
const isDataBooklet = (year: number, edition: string) => /azul/i.test(edition) || (year <= 2015 && /^PPL.*(branco|cinza)/i.test(edition));

export interface PaperSlot {
  year: number;
  /** Ex.: "Belém · 1º dia · Caderno 1 · Azul · Espanhol" (pode vir cortado no fim). */
  edition: string;
  number: number;
}

/**
 * Procura a questão pelo lugar dela na prova. Só um caderno por aplicação
 * tem a numeração dos dados. Se a alternativa correta cadastrada não é a do Inep (questão
 * editada, alternativas em outra ordem), devolve null em vez de número errado.
 */
export function findEnemItemStats(slots: PaperSlot[], correctPosition: number): EnemItemStats | null {
  for (const { year, edition, number } of slots) {
    if (!isDataBooklet(year, edition)) continue;
    const application = /^PPL|reaplica/i.test(edition) ? 'PPL' : /^bel[eé]m/i.test(edition) ? 'BELEM' : 'REGULAR';
    const language = isLanguageSlot(year, number) ? (/·\s*esp/i.test(edition) ? 'ESPANHOL' : 'INGLES') : null;
    const item = INDEX.get(keyOf(year, application, number, language));
    if (!item || item.key !== 'ABCDE'[correctPosition - 1]) continue;
    const alternatives = item.choices.map((percent, index) => ({ position: index + 1, percent }));
    return {
      year,
      participants: item.participants,
      correctPercent: item.choices[correctPosition - 1],
      alternatives,
      topWrong: alternatives.filter((a) => a.position !== correctPosition).sort((a, b) => b.percent - a.percent)[0],
      bands: BAND_LABELS.map((label, index) => ({ label, correctPercent: item.bands[index] })),
    };
  }
  return null;
}
