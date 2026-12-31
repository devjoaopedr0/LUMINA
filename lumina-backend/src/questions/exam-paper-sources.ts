/**
 * Links dos PDFs das provas usadas no banco de questões.
 *
 * Cada link foi aberto e comparado com o arquivo usado na importação, e as
 * respostas de cada gabarito com as do banco (31/12/2026). Os PDFs não são
 * hospedados aqui: o aluno abre no site de origem. Prova nova entra com
 * `metadataJson.gabaritoUrl`, gravado pela importação.
 */
export interface AnswerKeyLink { label: string; url: string }

/** Links gravados na importação que não abrem a prova certa → link que abre. */
const CORRECTED_PDF: Record<string, string> = {
  'https://download.inep.gov.br/educacao_basica/enem/provas/2011/PPL_ENEM_2011_03_BRANCO.pdf':
    'https://download.inep.gov.br/educacao_basica/enem/ppl/2011/PPL_ENEM_2011_03_BRANCO.pdf',
  'https://download.inep.gov.br/educacao_basica/enem/provas/2011/PPL_ENEM_2011_06_CINZA.pdf':
    'https://download.inep.gov.br/educacao_basica/enem/ppl/2011/PPL_ENEM_2011_06_CINZA.pdf',
  'https://download.inep.gov.br/educacao_basica/enem/provas/2017/2017_PV_reaplicacao_PPL_D1_CD1.pdf':
    'https://download.inep.gov.br/educacao_basica/enem/provas/2017/P2_01_azul.pdf',
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D1_CD1.pdf':
    'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D1_CD13.pdf',
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D2_CD7.pdf':
    'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D2_CD19.pdf',
};

/** Prova → gabaritos (ou respostas esperadas, nas provas discursivas). */
const ANSWER_KEYS: Record<string, AnswerKeyLink[]> = {
  // ENEM 2026
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2026_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2026_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2026_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2026_GB_impresso_D2_CD7.pdf' }],
  // ENEM 2025
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D3_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D3_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D4_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D4_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D5_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D5_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_PV_impresso_D6_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2025_GB_impresso_D6_CD7.pdf' }],
  // ENEM 2024
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_PV_impresso_D2_CD5.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_GB_impresso_D2_CD5.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_GB_reaplicacao_PPL_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2024_GB_reaplicacao_PPL_D2_CD7.pdf' }],
  // ENEM 2023
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_GB_reaplicacao_PPL_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_GB_reaplicacao_PPL_D2_CD7.pdf' }],
  // ENEM 2022
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_GB_reaplicacao_PPL_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2022_GB_reaplicacao_PPL_D2_CD7.pdf' }],
  // ENEM 2021
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_GB_reaplicacao_PPL_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2021_GB_reaplicacao_PPL_D2_CD7.pdf' }],
  // ENEM 2020
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_GB_impresso_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_GB_impresso_D2_CD7.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_GB_reaplicacao_PPL_D1_CD1.pdf' }],
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/enem/provas_e_gabaritos/2020_GB_reaplicacao_PPL_D2_CD7.pdf' }],
  // ENEM 2019
  'https://download.inep.gov.br/educacao_basica/enem/provas/2019/2019_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2019/gabarito_1_dia_caderno_1_azul_aplicacao_regular.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2019/2019_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2019/gabarito_2_dia_caderno_7_azul_aplicacao_regular.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2019/2019_PV_reaplicacao_PPL_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2019/gabaritos/gabarito_1_dia_caderno_1_azul_2_aplicacao.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2019/2019_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2019/gabaritos/gabarito_2_dia_caderno_7_azul_2_aplicacao.pdf' }],
  // ENEM 2018
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2018/GAB_ENEM_2018_DIA_1_AZUL.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2018/GAB_ENEM_2018_DIA_2_AZUL.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D1_CD13.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2018/GAB_ENEM_2018_DIA_1_P2_Azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2018/2018_PV_reaplicacao_PPL_D2_CD19.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2018/GAB_ENEM_2018_DIA_2_P2_Azul.pdf' }],
  // ENEM 2017
  'https://download.inep.gov.br/educacao_basica/enem/provas/2017/2017_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2017/cad_1_gabarito_azul_5112017.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2017/2017_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2017/cad_7_gabarito_azul_12112017.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2017/P2_01_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2017/gab_enem2017_2_dia1_Azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2017/2017_PV_reaplicacao_PPL_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2017/gabaritos/GAB_ENEM_2017_2_APL_DIA_2_Azul_cad-7.pdf' }],
  // ENEM 2016
  'https://download.inep.gov.br/educacao_basica/enem/provas/2016/2016_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2016/GAB_ENEM_2016_DIA_1_01_AZUL.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2016/2016_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2016/GAB_ENEM_2016_DIA_2_07_AZUL.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2016/2016_PV_segunda_aplicacao_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2016/GAB_ENEM_2016_DIA_1_01_AZUL_2.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2016/2016_PV_segunda_aplicacao_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2016/GAB_ENEM_2016_DIA_2_07_AZUL_2.pdf' }],
  // ENEM 2015
  'https://download.inep.gov.br/educacao_basica/enem/provas/2015/2015_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2015/CADERNO_1_AZUL_SABADO.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2015/2015_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2015/CADERNO_7_AZUL_DOMINGO.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2015/2015_PV_reaplicacao_PPL_D1_CD9.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2015/GAB_ENEM2015_2aAPLICACAO_DIA1_CADERNO_9.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2015/2015_PV_reaplicacao_PPL_D2_CD13.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2015/GAB_ENEM2015_2aAPLICACAO_DIA2_CADERNO_13.pdf' }],
  // ENEM 2014
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PV_impresso_D1_CD1.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2014/CADERNO_1_AZUL_SABADO.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PV_impresso_D2_CD7.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2014/CADERNO_7_AZUL_DOMINGO.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PV_terceira_aplicacao_D1_CD3.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_GB_terceira_aplicacao_D1_CD3.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PV_terceira_aplicacao_D2_CD6.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_GB_terceira_aplicacao_D2_CD6.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PPL_PV_D1_CD3.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PPL_GB_D1_CD3.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PPL_PV_D2_CD6.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2014/2014_PPL_GB_D2_CD6.pdf' }],
  // ENEM 2013
  'https://download.inep.gov.br/educacao_basica/enem/provas/2013/dia1_caderno1_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2013/dia1_azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2013/dia2_caderno7_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2013/dia2_azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2013/2013_PV_reaplicacao_PPL_D1_CD3.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2013/gabarito_enem_ppl_2013_dia1_branca.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2013/2013_PV_reaplicacao_PPL_D1_CD6.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2013/gabarito_enem_ppl_2013_dia2_cinza.pdf' }],
  // ENEM 2012
  'https://download.inep.gov.br/educacao_basica/enem/provas/2012/dia1_caderno1_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2012/dia1_azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2012/dia2_caderno7_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2012/dia2_azul.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2012/2012_PV_reaplicacao_PPL_D1_CD3.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2012/p2_dia1_branco_2012.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2012/2012_PV_reaplicacao_PPL_D2_CD6.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/ppl/2012/p2_dia2_cinza_2012.pdf' }],
  // ENEM 2011
  'https://download.inep.gov.br/educacao_basica/enem/provas/2011/dia1_caderno1_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2011/01_AZUL_GABARITO.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2011/dia2_caderno7_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2011/07_AZUL_GABARITO.pdf' }],
  // ENEM 2010
  'https://download.inep.gov.br/educacao_basica/enem/provas/2010/dia1_caderno1_azul.pdf': [{ label: 'Prova com as respostas marcadas', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2010/dia1_caderno1_azul_com_gab.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2010/dia2_caderno7_azul.pdf': [{ label: 'Prova com as respostas marcadas', url: 'https://download.inep.gov.br/educacao_basica/enem/provas/2010/dia2_caderno7_azul_com_gab.pdf' }],
  // ENEM 2009
  'https://download.inep.gov.br/educacao_basica/enem/provas/2009/dia1_caderno1_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2009/gabarito_dia1.pdf' }],
  'https://download.inep.gov.br/educacao_basica/enem/provas/2009/dia2_caderno7_azul.pdf': [{ label: 'Gabarito oficial', url: 'https://download.inep.gov.br/educacao_basica/enem/gabaritos/2009/gabarito_dia2.pdf' }],
  // FUVEST 2027
  'https://www.fuvest.br/wp-content/uploads/fuvest2027-fase1-prova-V1.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest2027-fase1-gabarito-retificado.pdf' }],
  // FUVEST 2026
  'https://www.fuvest.br/wp-content/uploads/fuvest2026-fase1-prova-V1.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest2026-fase1-gabarito.pdf' }],
  // FUVEST 2025
  'https://www.fuvest.br/wp-content/uploads/fuvest2025_primeira_fase_prova_V1.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest2025_gabarito_primeira_fase.pdf' }],
  // FUVEST 2024
  'https://www.fuvest.br/wp-content/uploads/fuvest2024_primeira_fase_prova_V.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest2024_gabarito_primeira_fase_retificado_2023-11-24.pdf' }],
  // FUVEST 2023
  'https://www.fuvest.br/wp-content/uploads/fuvest2023_primeira_fase_prova_V.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest2023_gabarito_primeira_fase.pdf' }],
  // FUVEST 2022
  'https://www.fuvest.br/wp-content/uploads/fuvest_2022_primeira_fase_tipo_V.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest_2022_primeira_fase_gabarito_retificado.pdf' }],
  // FUVEST 2021
  'https://www.fuvest.br/wp-content/uploads/fuvest_2021_primeira_fase.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest_2021_primeira_fase_gabarito_v2.pdf' }],
  // FUVEST 2020
  'https://www.fuvest.br/wp-content/uploads/fuvest_2020_primeira_fase_prova_V.pdf': [{ label: 'Gabarito oficial', url: 'https://www.fuvest.br/wp-content/uploads/fuvest_2020_primeira_fase_gabaritos.pdf' }],
  // IME 2025
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2025-2026/Prova1fase2025OBJETIVA.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2025-2026/Gabarito_FINAL_2025-2026OBJETIVA.pdf' }],
  // IME 2024
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2024-2025/CFG_Objetiva_24_25.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2024-2025/GabaritoFINAL20242025.pdf' }],
  // IME 2023
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2023-2024/Prova_Objetiva_1_FASE.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2023-2024/Gabarito_Prova_Objetiva_1_FASE.pdf' }],
  // IME 2022
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2022-2023/provaobjetiva2022.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2022-2023/gabaritooficialbjetiva20222023.pdf' }],
  // IME 2021
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2021-2022/CFG1fase2021.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2021-2022/GabaritoDEFINITIVO.pdf' }],
  // IME 2020
  'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2020-2021/Prova_Objetiva_1_FASE.pdf': [{ label: 'Gabarito oficial', url: 'http://www.ime.eb.mil.br/images/arquivos/admissao/cfg/provas-anteriores/2020-2021/Gabarito_Prova_Objetiva_1_FASE.pdf' }],
  // ITA 2026
  'https://vestibular.ita.br/provas/2026_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2026.pdf' }],
  // ITA 2025
  'https://vestibular.ita.br/provas/2025_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2025.pdf' }],
  // ITA 2024
  'https://vestibular.ita.br/provas/2024_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2024.pdf' }],
  // ITA 2023
  'https://vestibular.ita.br/provas/2023_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2023.pdf' }],
  // ITA 2022
  'https://vestibular.ita.br/provas/2022_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2022.pdf' }],
  // ITA 2021
  'https://vestibular.ita.br/provas/2021_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2021.pdf' }],
  // ITA 2020
  'https://vestibular.ita.br/provas/2020_fase1.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.ita.br/provas/gabarito_2020.pdf' }],
  // UECE 2027
  'https://www.christus.com.br/wp-content/uploads/2026/10/UECE2027.1-1FGAB1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/11/comunicado3222026cev.pdf' }],
  // UECE 2026
  'https://www.cev.uece.br/wp-content/uploads/2025/10/vtb20261f1g1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/10/comunicado1902025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/12/v20261filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/12/v20261fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/12/v20261geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/11/v20261f2d1matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/12/comunicado2542025cev.pdf' }],
  'https://arquivos.qconcursos.com/prova/arquivo_prova/153364/uece-cev-2026-uece-prova-de-conhecimentos-gerais-1-fase-2-semestre-de-2026-prova.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/05/comunicado1592026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779659607.818206492.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779741367.901310357.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779741414.1675514269.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779741305.1142698673.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779659954.1014380482.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779659941.462310452.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779659548.1411327706.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  'https://comentario.fariasbrito.com.br/upload/files/1779659896.132941099.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2026/06/comunicado1892026cev.pdf' }],
  // UECE 2025
  'https://www.cev.uece.br/wp-content/uploads/2024/11/20251f1gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/comunicado1532024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2biog1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-1-FILOSOFIA-E-SOCIOLOGIA-2025.1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-DIA-2-2025.1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-1-FISICA-E-QUIMICA-2025.1-Salvo-Automaticamente.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-DIA-2-2025.1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-1-GEOGRAFIA-E-HISTORIA-2025.1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/GABARITO-DIA-2-2025.1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2espg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2frag1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2ingg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2porg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2matg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2024/12/v20251f2d1gabpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/04/v20252f1.g1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2025/04/v2025v2f1gabpre.pdf' }, { label: 'Mudanças após recursos', url: 'https://www.cev.uece.br/wp-content/uploads/2025/05/comunicado81.2025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2025/05/vtb20252f2matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2025/06/comunicado1042025cev.pdf' }],
  // UECE 2024
  'https://www.cev.uece.br/wp-content/uploads/2023/11/vtb20241f1g1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/12/Comunicado-237-2023-Gabarito-Definitivo-Vest-1a-Fase-20241.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/GABARITO-1-FILOSOFIA-E-SOCIOLOGIA-2024.1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/GABARITO-1-FISICA-E-QUIMICA-2024.1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/GABARITO-1-GEOGRAFIA-E-HISTORIA-2024.1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/12/v20241f2matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/01/comunicado092024cevuece.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/04/vtb2024f1gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/05/Comunicado-49.2024-Resultado-Definitivo-dos-Recursos-Prova-1a-Fase-do-Vestibular-2024.2.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/Comunicado-74.2024-Gabarito-Fisica-e-Quimica-Vestibular-2024.2.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2024/05/vtb20242f2matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2024/06/comunicado712024cev.uece_.pdf' }],
  // UECE 2023
  'https://www.cev.uece.br/wp-content/uploads/2022/11/vtb20231f1g1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/11/vtb20231f1gabpre.pdf' }, { label: 'Mudanças após recursos', url: 'https://www.cev.uece.br/wp-content/uploads/2022/11/comunicado2002022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d2filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d2fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d2geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/12/vtb20231f2d1matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/01/comunicado032023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/04/vtb20232f1g1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/05/comunicado512023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2023/05/v20232f2matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2023/06/comunicado942023cev.pdf' }],
  // UECE 2022
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f1g1-1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado752021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2biog1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2filsocg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2fisquig1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2geohisg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2espg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2frag1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2ingg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2porg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20221f2matg1-1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/01/comunicado882021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/08/v20222f1g1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado952022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2biog1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2heohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2espg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2frag1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2ingg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2porg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/06/v20222f2matg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/06/comunicado1152022cev.pdf' }],
  // UECE 2021
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211f1g1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado312021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211biof2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/v20211f2d2filsocg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/v20211f2d2fisquig1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/v20211f2d2geohisg1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211espf2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211fraf2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211ingf2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211porf2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2021/09/v20211matf2gab1.pdf': [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/comunicado372021cev.pdf' }],
  // UECE 2020
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20201f1g1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20201f1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1biog1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2filsocg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2fisquig1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2geohisg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d2gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1lespg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1lfrag1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1lingg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1lporg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1matg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb2020.1f2d1gabofpre.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202f1g1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/gabofpre2020.2f1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202biog1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202filsocg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d2.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202fisquig1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d2.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202geohisg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d2.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202espg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202frag1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202ingg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202porg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202matg1.pdf': [{ label: 'Gabarito preliminar', url: 'https://www.cev.uece.br/wp-content/uploads/2022/02/vtb20202gabofpref2d1.pdf' }],
  // UERJ 2027
  'https://www.vestibular.uerj.br/anexos/271/ExamedeQualificacao_2027.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/271/Gabarito_VESTIBULAR_Anulada.pdf' }],
  'https://www.vestibular.uerj.br/anexos/272/prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/272/Gabarito_272_09-09-2026.pdf' }],
  // UERJ 2026
  'https://www.vestibular.uerj.br/anexos/262/Prova_2_EQ.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/262/Gabarito_VESTIBULAR.pdf' }],
  // UERJ 2025
  'https://www.vestibular.uerj.br/anexos/251/01_Exame_Qualificacao.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/251/Gabarito_VESTIBULAR.pdf' }],
  'https://www.vestibular.uerj.br/anexos/252/252_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/252/252_gabarito_retificado.pdf' }],
  // UERJ 2024
  'https://www.vestibular.uerj.br/anexos/241/prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/241/Gabarito_VESTIBULAR_ANULADA.pdf' }],
  'https://www.vestibular.uerj.br/anexos/242/2o_EQ_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/242/2o_EQ_gabarito_retificado.pdf' }],
  // UERJ 2023
  'https://www.vestibular.uerj.br/anexos/233/prova_vetibular_2023.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/233/gabarito_vestibular_2023_retificado.pdf' }],
  // UERJ 2022
  'https://www.vestibular.uerj.br/anexos/223/prova_2022.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/anexos/223/gabarito_2022.pdf' }],
  // UERJ 2021
  'https://www.vestibular.uerj.br/anexos/Exame_Unico_Objetiva.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibular.uerj.br/wp-content/uploads/2021/07/Gabarito-Geral_Divulgacao.pdf' }],
  // UERJ 2020
  'http://www.vestibular.uerj.br/wp-content/uploads/2019/06/1_Exame_Qualificacao.pdf': [{ label: 'Gabarito oficial', url: 'http://www.vestibular.uerj.br/wp-content/uploads/2019/06/Gabarito.pdf' }],
  'http://www.vestibular.uerj.br/wp-content/uploads/2019/09/2EQ_2020-p.pdf': [{ label: 'Gabarito oficial', url: 'http://www.vestibular.uerj.br/wp-content/uploads/2019/09/Gabarito_2EQ_2020.pdf' }],
  // UNESP 2027
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2027/1fase/UNESP2027_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2027/1fase/UNESP2027_1fase_gabarito.pdf' }],
  // UNESP 2026
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2026/1fase/UNESP2026_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2026/1fase/UNESP2026_1fase_gabarito.pdf' }],
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2026_2/1fase/UNESP2026_2_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2026_2/1fase/UNESP2026_2_1fase_gabarito.pdf' }],
  // UNESP 2025
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2025/1fase/UNESP2025_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2025/1fase/UNESP2025_1fase_gabarito.pdf' }],
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2025_2/1fase/UNESP2025_2_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2025_2/1fase/UNESP2025_2_1fase_gabarito.pdf' }],
  // UNESP 2024
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2024/1fase/UNESP2024_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2024/1fase/UNESP2024_1fase_gabarito.pdf' }],
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2024_2/1fase/UNESP2024_2_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2024_2/1fase/UNESP2024_2_1fase_gabarito.pdf' }],
  // UNESP 2023
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2023/1fase/UNESP2023_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2023/1fase/UNESP2023_1fase_gabarito.pdf' }],
  // UNESP 2022
  'https://vestibulares.estrategia.com/portal/wp-content/uploads/2021/11/caderno-de-questoes-unesp-2022-biologicas.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.unesp.br/Home/documentos/provafase1_biologicas_gabarito.pdf' }],
  'https://vestibular.unesp.br/Home/documentos/provafase1_exatashumanas.pdf': [{ label: 'Gabarito oficial', url: 'https://vestibular.unesp.br/Home/documentos/provafase1_exatashumanas_gabarito.pdf' }],
  // UNESP 2021
  'https://www.vestibulandoweb.com.br/wp-content/uploads/2021/02/provas-biologicas-unesp-2021-1a-fase.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibulandoweb.com.br/wp-content/uploads/2021/02/gabarito-biologicas-unesp-2021-1a-fase.pdf' }],
  'https://www.vestibulandoweb.com.br/wp-content/uploads/2021/02/prova-humanas-exatas-unesp-2021-1a-fase.pdf': [{ label: 'Gabarito oficial', url: 'https://www.vestibulandoweb.com.br/wp-content/uploads/2021/02/gabarito-humanas-exatas-unesp-2021-1a-fase.pdf' }],
  // UNESP 2020
  'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2020/1fase/UNESP2020_1fase_prova.pdf': [{ label: 'Gabarito oficial', url: 'https://www.curso-objetivo.br/vestibular/resolucao-comentada/unesp/2020/1fase/UNESP2020_1fase_gabarito.pdf' }],
  // UNICAMP 2027
  'https://www.comvest.unicamp.br/vest2027/F1/F1_2027_Q_Y.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2026/10/gabarito_2027_QY.pdf' }],
  'https://www.comvest.unicamp.br/vest2027/F2/provas/2027F2redporingcn.pdf': [{ label: 'Respostas esperadas', url: 'https://www.comvest.unicamp.br/vest2027/F2/resp_esperadas/Respostas_Esperadas_Dia1.pdf' }],
  'https://www.comvest.unicamp.br/vest2027/F2/provas/2027F2CB.pdf': [{ label: 'Respostas esperadas', url: 'https://www.comvest.unicamp.br/vest2027/F2/resp_esperadas/Respostas_Esperadas_Dia2_CBS.pdf' }],
  'https://www.comvest.unicamp.br/vest2027/F2/provas/2027F2CE.pdf': [{ label: 'Respostas esperadas', url: 'https://www.comvest.unicamp.br/vest2027/F2/resp_esperadas/Respostas_Esperadas_Dia2_CET.pdf' }],
  'https://www.comvest.unicamp.br/vest2027/F2/provas/2027F2CH.pdf': [{ label: 'Respostas esperadas', url: 'https://www.comvest.unicamp.br/vest2027/F2/resp_esperadas/Respostas_Esperadas_Dia2_CHA.pdf' }],
  // UNICAMP 2026
  'https://www.comvest.unicamp.br/vest2026/F1/f12026Q_X.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2025/10/Q_X-gabarito.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_1o-dia_todos.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_1o-dia_todos.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CB_S.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CB_S.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CE_T.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CE_T.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CH_A.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2026/06/F2_2o-dia_CH_A.pdf' }],
  // UNICAMP 2025
  'https://www.comvest.unicamp.br/vest2025/F1/f12025Q_Z.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/10/QZ_gabarito_2025_FINAL_site.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_1o-dia_todos.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_1o-dia_todos.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CB_S.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CB_S.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CE_T.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CE_T.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CH_A.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2025/06/F2_2o-dia_CH_A.pdf' }],
  // UNICAMP 2024
  'https://www.comvest.unicamp.br/vest2024/F1/f12024Q_Y.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2023/10/Q_Y.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_1o-dia_todos.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_1o-dia_todos.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CB_S.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CB_S.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CE_T.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CE_T.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CH_A.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_2o-dia_CH_A.pdf' }],
  // UNICAMP 2023
  'https://www.comvest.unicamp.br/vest2023/F1/f12023Q_Z.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2022/11/Gabarito_F1_VEST2023_V2.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2023/06/F2_1o-dia-comum-a-todos.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2023/06/F2_1o-dia-comum-a-todos.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CB_2023.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CB_2023.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CE_2023.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CE_2023.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CH_2023.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2024/06/F2_CH_2023.pdf' }],
  // UNICAMP 2022
  'https://www.comvest.unicamp.br/vest2022/F1/f12022Q_X.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/11/gabarito_2022_DIVULGA.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA1_PORT_ING.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA1_PORT_ING.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CB_S.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CB_S.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CE_T.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CE_T.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CH_A.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2022/09/CQ_F2_2022_DIA-2_CH_A.pdf' }],
  // UNICAMP 2021
  'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Bio-Saude-BIO-QUI_2021.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Bio-Saude-BIO-QUI_2021.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Ex-Tecn-FIS-QUI.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Ex-Tecn-FIS-QUI.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Humanas-Artes-HIS-GEO_2021.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Cien-Humanas-Artes-HIS-GEO_2021.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Inter-Cien-Humanas-Natureza-Matematica.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Inter-Cien-Humanas-Natureza-Matematica.pdf' }],
  'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Literaturas-Ling-Portuguesa-INGLES.pdf': [{ label: 'Prova comentada, com as respostas esperadas', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/09/F2-Comentada-Literaturas-Ling-Portuguesa-INGLES.pdf' }],
  'https://www.comvest.unicamp.br/vest2021/F1/f12021E_G.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/01/DIA1_gabarito_2021.pdf' }],
  'https://www.comvest.unicamp.br/vest2021/F1/f12021Q_Z.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2021/01/DIA2_gabarito_2020.pdf' }],
  // UNICAMP 2020
  'https://www.comvest.unicamp.br/vest2020/F1/f12020Q_X.pdf': [{ label: 'Gabarito oficial', url: 'https://www.comvest.unicamp.br/wp-content/uploads/2019/11/gabarito2020.pdf' }],
};

/** Link que abre a prova, corrigido quando o gravado na importação não serve. */
export function examPaperPdfUrl(pdfUrl: string | null): string | null {
  return pdfUrl ? (CORRECTED_PDF[pdfUrl] ?? pdfUrl) : null;
}

/** Gabaritos da prova; sem link conferido, vale o que a importação gravou. */
export function examPaperAnswerKeys(pdfUrl: string | null, importedUrl?: unknown): AnswerKeyLink[] {
  const known = pdfUrl ? ANSWER_KEYS[examPaperPdfUrl(pdfUrl)!] : undefined;
  if (known) return known;
  return typeof importedUrl === 'string' && importedUrl.startsWith('https://') ? [{ label: 'Gabarito oficial', url: importedUrl }] : [];
}
