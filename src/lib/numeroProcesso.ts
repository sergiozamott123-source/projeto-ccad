// Número do processo SEMPRE com o ano (pedido de Sérgio, 04/12/2026).
//
// Antigamente a numeração de processos da CDTIV recomeçava a cada exercício:
// o último de 1998 podia ser o 780/98 e, em 1999, a contagem voltava ao 01.
// Numa mesma caixa antiga pode haver, então, o 780/1998 e o 780/1999 — só o
// número não identifica o processo físico.
//
// No banco há dois formatos:
//  * acervo migrado da planilha antiga: o ano já vem no número ("7124/2014");
//  * caixas que entram pelas planilhas do Protocolo: só o número ("780") em
//    `numero_documento` e o ano em `ano_producao`.
// Esta função junta os dois sem duplicar o ano.

/** Já termina com um ano (ex.: "780/98", "7124/2014", "780/1998 A")? */
function jaTemAno(numero: string): boolean {
  return /\/\s*\d{2}(\d{2})?(\s*[-\s]?[A-Za-z])?\s*$/.test(numero)
}

export function numeroComAno(numero: string | null | undefined, ano: number | null | undefined): string {
  const n = (numero ?? '').trim()
  if (!n) return '—'
  // Só acrescenta o ano a números ("780", "780A"), nunca a textos como "AVULSO".
  if (!ano || jaTemAno(n) || !/^\d/.test(n)) return n
  return `${n}/${ano}`
}
