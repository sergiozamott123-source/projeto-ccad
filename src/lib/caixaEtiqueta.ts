// Número da caixa como a equipe o encontra no Protocolo.
//
// Cada caixa de entrada tem dois números (Fase 20):
//  * `numero_fisico` — o que está escrito na etiqueta da caixa física e no
//    controle do Protocolo (ex.: "280");
//  * `numero` — o código interno que o sistema gera (ex.: "CX009").
// Para LOCALIZAR o processo físico, o que importa é a etiqueta. O código do
// sistema continua aparecendo, menor, para rastreabilidade.

export interface CaixaNumeros {
  numero: string | null
  numero_fisico?: string | null
  setor?: string | null
}

/** Número a usar para localizar a caixa (etiqueta; se não houver, o código do sistema). */
export function numeroParaLocalizar(c: CaixaNumeros | null | undefined): string {
  return c?.numero_fisico?.trim() || c?.numero || '—'
}

/** Ordena caixas pelo número da etiqueta (numérico quando possível). */
export function compararEtiquetas(a: CaixaNumeros | null | undefined, b: CaixaNumeros | null | undefined): number {
  const na = numeroParaLocalizar(a)
  const nb = numeroParaLocalizar(b)
  return na.localeCompare(nb, 'pt-BR', { numeric: true, sensitivity: 'base' })
}
