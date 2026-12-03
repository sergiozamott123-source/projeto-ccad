// "Lista para o Protocolo": PDF para a conferência levar ao Protocolo e
// localizar os processos físicos que aguardam confirmação. Uma seção por
// caixa física (número da ETIQUETA), na ordem em que os processos foram
// cadastrados na caixa, com uma coluna em branco para marcar à mão.
import { carregarModeloDocumento, setorCcad, tabelaComQuebra, dataHoraPorExtenso } from '@/lib/pdfCcad'
import { compararEtiquetas, numeroParaLocalizar, type CaixaNumeros } from '@/lib/caixaEtiqueta'

export interface ItemParaLocalizar {
  numeroDocumento: string
  anoProducao: number | null
  assunto: string | null
  codigoTtd: string | null
  avaliador: string | null
  criadoEm: string | null // ordem de cadastro do processo na caixa
  pendenteDeData: boolean
  caixa: (CaixaNumeros & { id?: string }) | null
}

function cortar(t: string | null | undefined, max: number): string {
  const s = (t ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max - 1) + '…' : s || '—'
}

export async function gerarListaLocalizacao(itens: ItemParaLocalizar[]): Promise<void> {
  // Agrupa por caixa (etiqueta + código do sistema, para nunca juntar duas
  // caixas diferentes que por acaso tenham a mesma etiqueta).
  const grupos = new Map<string, { caixa: ItemParaLocalizar['caixa']; itens: ItemParaLocalizar[] }>()
  for (const it of itens) {
    const chave = `${numeroParaLocalizar(it.caixa)}|${it.caixa?.numero ?? ''}`
    if (!grupos.has(chave)) grupos.set(chave, { caixa: it.caixa, itens: [] })
    grupos.get(chave)!.itens.push(it)
  }
  const ordenados = Array.from(grupos.values()).sort((a, b) => compararEtiquetas(a.caixa, b.caixa))
  for (const g of ordenados) {
    g.itens.sort((a, b) => (a.criadoEm ?? '').localeCompare(b.criadoEm ?? ''))
  }

  const { JsPDF, M } = await carregarModeloDocumento()
  const doc = M.novoDocumento(
    { sistema: 'ccad', setor: setorCcad('Conferência · Lista para o Protocolo'), tituloPdf: 'Processos a localizar no Protocolo' },
    JsPDF,
  )
  const agora = new Date()

  let y = M.titulo(doc, { chapeu: 'Conferência de avaliações', texto: 'Processos a localizar no Protocolo' })
  y = M.paragrafo(
    doc,
    `${itens.length} processo(s) aguardando conferência, em ${ordenados.length} caixa(s) física(s). ` +
      'Procure cada caixa pelo número da etiqueta. Marque a coluna "Localizado" ao encontrar o processo.',
    y - 4,
    { tamanho: 9, alinhamento: 'left' },
  )
  y = M.paragrafo(doc, `Gerado em ${dataHoraPorExtenso(agora)}.`, y - 2, { tamanho: 8, alinhamento: 'left', cor: '#4A5A6B' })

  for (let i = 0; i < ordenados.length; i++) {
    const g = ordenados[i]
    // Nova página quando falta espaço para o cabeçalho da caixa e algumas linhas.
    if (y > M.FIM_CONTEUDO - 45) {
      doc.addPage()
      y = M.INICIO_CONTEUDO
    }
    const etiqueta = g.caixa?.numero_fisico?.trim()
    const tituloCaixa = etiqueta ? `Caixa ${etiqueta}` : `Caixa ${g.caixa?.numero ?? '—'} (sem número de etiqueta)`
    const detalhes = [
      etiqueta && g.caixa?.numero ? `no sistema: ${g.caixa.numero}` : null,
      g.caixa?.setor ? `setor: ${g.caixa.setor}` : null,
      `${g.itens.length} processo(s)`,
    ]
      .filter(Boolean)
      .join(' · ')
    y = M.paragrafo(doc, tituloCaixa, y + 4, { tamanho: 12, alinhamento: 'left', cor: '#193651', estilo: 'titulo' })
    y = M.paragrafo(doc, detalhes, y - 3, { tamanho: 8.5, alinhamento: 'left', cor: '#4A5A6B' })
    y = await tabelaComQuebra(
      doc,
      ['Nº', 'Processo', 'Ano', 'Assunto', 'Código TTD', 'Avaliador', 'Localizado'],
      g.itens.map((it, k) => [
        String(k + 1),
        it.numeroDocumento + (it.pendenteDeData ? ' *' : ''),
        it.anoProducao ? String(it.anoProducao) : '—',
        cortar(it.assunto, 90),
        it.codigoTtd ?? '—',
        cortar(it.avaliador, 28),
        '',
      ]),
      y,
      { tamanhoFonte: 7.5 },
    )
    y += 2
  }

  if (itens.some(i => i.pendenteDeData)) {
    if (y > M.FIM_CONTEUDO - 10) {
      doc.addPage()
      y = M.INICIO_CONTEUDO
    }
    M.paragrafo(doc, '* Eliminação pendente de data: o avaliador não encontrou a data do último despacho. Confira no processo.', y + 2, {
      tamanho: 8,
      alinhamento: 'left',
      cor: '#A35700',
    })
  }

  M.finalizar(doc, { geradoEm: agora })
  doc.save(`processos-a-localizar-${agora.toISOString().slice(0, 10)}.pdf`)
}
