// Mostra a caixa pelo número da ETIQUETA física (o que a equipe procura no
// Protocolo), com o código do sistema menor ao lado.
import { Package } from 'lucide-react'
import type { CaixaNumeros } from '@/lib/caixaEtiqueta'

export function CaixaEtiquetaBadge({ caixa }: { caixa: CaixaNumeros | null | undefined }) {
  if (!caixa) return null
  const fisico = caixa.numero_fisico?.trim()
  if (fisico) {
    return (
      <span className="inline-flex items-center gap-1.5 flex-wrap">
        <span
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900"
          title="Número escrito na etiqueta da caixa física, no Protocolo"
        >
          <Package size={12} /> Caixa {fisico}
        </span>
        {caixa.numero && <span className="text-xs text-gray-500">no sistema: {caixa.numero}</span>}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs font-semibold text-gray-700">
        <Package size={12} /> Caixa {caixa.numero ?? '—'}
      </span>
      <span className="text-xs text-gray-500">sem número de etiqueta cadastrado</span>
    </span>
  )
}
