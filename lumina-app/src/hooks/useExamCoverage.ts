import { useEffect, useState } from 'react';
import { apiExamCoverage, type ExamCoverage } from '@/lib/api';

// Uma busca por carregamento da página: cadastro, painel, perfil e banco usam a mesma.
let cache: Promise<ExamCoverage[] | null> | null = null;

function load(): Promise<ExamCoverage[] | null> {
  cache ??= apiExamCoverage().catch(() => {
    cache = null; // tenta de novo na próxima tela
    return null;
  });
  return cache;
}

/** Provas com questões publicadas. `loaded` fica true mesmo se a busca falhar (coverage = null). */
export function useExamCoverage(): { coverage: ExamCoverage[] | null; loaded: boolean } {
  const [state, setState] = useState<{ coverage: ExamCoverage[] | null; loaded: boolean }>({ coverage: null, loaded: false });
  useEffect(() => {
    let active = true;
    void load().then((coverage) => {
      if (active) setState({ coverage, loaded: true });
    });
    return () => {
      active = false;
    };
  }, []);
  return state;
}
