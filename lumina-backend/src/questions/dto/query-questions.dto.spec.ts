import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { QueryQuestionsDto } from './query-questions.dto';

describe('filtros de várias opções do banco', () => {
  it('lê "a,b" e listas repetidas, sem vazios nem repetidos', () => {
    const dto = plainToInstance(QueryQuestionsDto, { exams: 'ENEM, FUVEST,,ENEM', years: '2024,2027', difficulties: ['FACIL', 'MEDIA'] });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.exams).toEqual(['ENEM', 'FUVEST']);
    expect(dto.years).toEqual([2024, 2027]);
    expect(dto.difficulties).toEqual(['FACIL', 'MEDIA']);
  });

  it('recusa valor fora da lista', () => {
    const dto = plainToInstance(QueryQuestionsDto, { difficulties: 'FACIL,FACILIMA', subjectIds: 'nao-e-uuid' });
    const fields = validateSync(dto).map((e) => e.property);
    expect(fields).toEqual(expect.arrayContaining(['difficulties', 'subjectIds']));
  });
});
