import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { FaixaDeAlerta } from '@/components/AlertaRitmoAvaliacao'
import {
  codigoTdpa,
  devolucaoAtrasada,
  rotuloCaixa,
  textoTempoDesde,
  useDevolucoesAReceber,
} from '@/lib/devolucoesCaixas'

// Alerta da Coordenação (Fase 23, pedido do Sérgio em 17/12/2026): o
// avaliador registrou que entregou a caixa ao Protocolo e, passados 3 dias,
// o Protocolo ainda não confirmou o recebimento. Mesmo formato e mesma regra
// de "dispensar por hoje" do Alerta de Ritmo de Avaliação: volta no dia
// seguinte enquanto a pendência existir.

const CHAVE = 'ccad-alerta-devolucoes-ultima-visualizacao'

function hojeString() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function AlertaDevolucoesAtrasadas() {
  const { isCoord } = useAuth()
  const { data } = useDevolucoesAReceber(isCoord)
  const atrasadas = (data ?? []).filter(d => devolucaoAtrasada(d))
  const [dispensadoHoje, setDispensadoHoje] = useState(false)

  useEffect(() => {
    try {
      setDispensadoHoje(localStorage.getItem(CHAVE) === hojeString())
    } catch {
      setDispensadoHoje(false) // sem armazenamento: mostra sempre (mais seguro)
    }
  }, [])

  if (!isCoord || dispensadoHoje || atrasadas.length === 0) return null

  return (
    <div className="mb-3">
      <FaixaDeAlerta
        tom="vermelho"
        titulo={
          atrasadas.length === 1
            ? '1 caixa devolvida pelo avaliador está há mais de 3 dias sem confirmação do Protocolo'
            : `${atrasadas.length} caixas devolvidas pelos avaliadores estão há mais de 3 dias sem confirmação do Protocolo`
        }
        linhas={atrasadas.map(d => ({
          id: d.id,
          nome: `Caixa ${rotuloCaixa(d.caixa)}`,
          texto: `entregue por ${d.avaliador?.nome ?? '—'} ${textoTempoDesde(d.entregue_em)} (${codigoTdpa(d.numero_sequencial, d.ano)})`,
        }))}
        onDispensar={() => {
          setDispensadoHoje(true)
          try {
            localStorage.setItem(CHAVE, hojeString())
          } catch {
            /* sem problema: o alerta só volta mais cedo */
          }
        }}
        link={{ to: '/fluxo-caixas', label: 'Ver no Fluxo das Caixas' }}
      />
    </div>
  )
}
