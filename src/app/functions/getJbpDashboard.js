const hubspot = require('@hubspot/api-client');
const {
  buildJbpPeriods,
  findPeriodIndex,
  parseMonthReference,
} = require('./jbpMonthPeriod');

// Custom object type ID of the monthly closing records ("Fechamentos").
// Placeholder: replace with your own object type ID (Settings > Data Model).
const FECHAMENTO_OBJECT_TYPE = '2-0000000';

exports.main = async (context = {}) => {
  const startedAt = Date.now();
  let stage = 'init';
  try {
    return await runMain(context, () => stage, (s) => { stage = s; }, startedAt);
  } catch (err) {
    console.error(`[getJbpDashboard] FAIL stage="${stage}" elapsed=${Date.now() - startedAt}ms`);
    console.error(err && err.stack ? err.stack : err);
    return {
      error: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack).slice(0, 1500) : undefined,
      context: {
        stage,
        elapsedMs: Date.now() - startedAt,
        hs_object_id: context && context.propertiesToSend && context.propertiesToSend.hs_object_id,
        name: err && err.name,
        code: err && err.code,
        statusCode: err && err.statusCode,
      },
    };
  }
};

async function runMain(context, getStage, setStage, startedAt) {
  setStage('parse-input');
  const { hs_object_id } = context.propertiesToSend || {};
  console.log(`[getJbpDashboard] start hs_object_id=${hs_object_id}`);
  if (!hs_object_id) {
    throw new Error('hs_object_id ausente em propertiesToSend');
  }

  setStage('init-client');
  if (!process.env.PRIVATE_APP_ACCESS_TOKEN) {
    throw new Error('PRIVATE_APP_ACCESS_TOKEN não está definido no ambiente da function');
  }
  const client = new hubspot.Client({
    accessToken: process.env.PRIVATE_APP_ACCESS_TOKEN,
  });

  const metaProps = [];
  for (let m = 1; m <= 12; m++) {
    metaProps.push(
      `jbp___mes_${m}`,
      `jbp___mes_${m}___self_service_ads`,
      `jbp___mes_${m}___visibilidade`,
    );
  }
  const aggProps = [
    'dealname',
    'amount',
    'total_faturado',
    'total_faturado__subsidio',
    'total_faturado__visibilidade',
    'total_faturado__preco_fixo',
    'saldo_jbp_total',
    'valor_esperado_subsidio',
    'valor_esperado_visibilidade',
    'valor_esperado_self_service_ads',
    'mes_de_inicio',
    'mes_de_fim',
  ];

  setStage('read-jbp');
  const jbp = await client.crm.deals.basicApi.getById(
    hs_object_id,
    [...metaProps, ...aggProps],
  );
  console.log(`[getJbpDashboard] jbp lido: amount=${jbp.properties.amount} total_faturado=${jbp.properties.total_faturado}`);

  setStage('list-associations');
  const fechamentoIds = await listAssociatedIds(
    client,
    hs_object_id,
    FECHAMENTO_OBJECT_TYPE,
  );
  console.log(`[getJbpDashboard] fechamentoIds: ${fechamentoIds.length}`);

  setStage('batch-read-fechamentos');
  const fechamentos = await batchReadFechamentos(client, fechamentoIds);
  console.log(`[getJbpDashboard] fechamentos lidos: ${fechamentos.length}`);

  const p = jbp.properties;
  const periodInfo = buildJbpPeriods(p.mes_de_inicio, p.mes_de_fim);
  const periodWarnings = [];
  if (periodInfo.usedFallback) {
    periodWarnings.push('Mês de Início não preenchido. Exibindo janeiro a dezembro como fallback.');
  }
  if (periodInfo.endDateInvalid) {
    periodWarnings.push('Mês de Fim precisa ser posterior ao Mês de Início.');
  }
  if (periodInfo.exceedsAvailableSlots) {
    periodWarnings.push('O período ultrapassa os 12 campos de orçamento disponíveis.');
  }

  setStage('aggregate-mensal');
  const realizadoMensal = periodInfo.periods.map(() => ({
    subsidio: 0,
    visibilidade: 0,
    precoFixo: 0,
  }));
  let unmatchedCount = 0;
  for (const f of fechamentos) {
    const reference = parseMonthReference(f.properties);
    const periodIndex = findPeriodIndex(
      periodInfo.periods,
      reference,
      periodInfo.usedFallback || !reference?.year,
    );
    if (periodIndex >= 0) {
      realizadoMensal[periodIndex].subsidio +=
        toNumber(f.properties.consumo_subsidio);
      realizadoMensal[periodIndex].visibilidade +=
        toNumber(f.properties.consumo_visibilidade);
      realizadoMensal[periodIndex].precoFixo +=
        toNumber(f.properties.preco_fixo);
    } else {
      unmatchedCount++;
      if (unmatchedCount <= 3) {
        console.warn(
          `[getJbpDashboard] fechamento ${f.id} fora do período ou sem mês reconhecido: mes_de_referencia="${f.properties.mes_de_referencia}" data_inicio="${f.properties.data_inicio}"`,
        );
      }
    }
  }
  if (unmatchedCount > 0) {
    console.warn(`[getJbpDashboard] total de fechamentos sem mês: ${unmatchedCount}`);
  }

  const meses = periodInfo.periods.map((period, i) => {
    const m = period.slot;
    // Meta Subsídio do mês = jbp___mes_N (label "Subsídio")
    const metaSubsidio = toNumber(p[`jbp___mes_${m}`]);
    // Meta Visibilidade do mês = jbp___mes_N___visibilidade
    const metaVisibilidade = toNumber(p[`jbp___mes_${m}___visibilidade`]);
    // Meta Self-service Ads (sem realizado correspondente — não é lançado em Fechamento)
    const metaSelfServiceAds = toNumber(p[`jbp___mes_${m}___self_service_ads`]);

    // Realizado por categoria, do mes_de_referencia dos Fechamentos
    const realizadoSubsidio = realizadoMensal[i].subsidio;
    const realizadoVisibilidade =
      realizadoMensal[i].visibilidade + realizadoMensal[i].precoFixo;

    return {
      mes: period.calendarMonth,
      slot: period.slot,
      ano: period.year,
      competencia: period.monthKey,
      metaSubsidio,
      realizadoSubsidio,
      saldoSubsidio: metaSubsidio - realizadoSubsidio,
      metaVisibilidade,
      realizadoVisibilidade,
      saldoVisibilidade: metaVisibilidade - realizadoVisibilidade,
      metaSelfServiceAds,
    };
  });

  const metaSubsidioAnual = meses.reduce((s, x) => s + x.metaSubsidio, 0);
  const metaVisibilidadeAnual = meses.reduce((s, x) => s + x.metaVisibilidade, 0);
  const metaSelfServiceAdsAnual = meses.reduce((s, x) => s + x.metaSelfServiceAds, 0);
  const metaMensalTotal = metaSubsidioAnual + metaVisibilidadeAnual + metaSelfServiceAdsAnual;
  const amount = toNumber(p.amount);
  const totalFaturado = toNumber(p.total_faturado);
  // Realizado Visibilidade no card = visibilidade + preco_fixo (preço fixo desconta do budget de visibilidade)
  const faturadoSubsidio = toNumber(p.total_faturado__subsidio);
  const faturadoVisibilidade =
    toNumber(p.total_faturado__visibilidade) + toNumber(p.total_faturado__preco_fixo);
  const faturadoPrecoFixo = toNumber(p.total_faturado__preco_fixo);
  const saldoTotal = toNumber(p.saldo_jbp_total);
  const valorEsperadoSubsidio = toNumber(p.valor_esperado_subsidio);
  const valorEsperadoVisibilidade = toNumber(p.valor_esperado_visibilidade);
  const saldoSubsidio = valorEsperadoSubsidio - toNumber(p.total_faturado__subsidio);
  const saldoVisibilidade =
    valorEsperadoVisibilidade - toNumber(p.total_faturado__visibilidade) - faturadoPrecoFixo;
  const pctAtingido = amount > 0 ? (totalFaturado / amount) * 100 : 0;

  setStage('return');
  console.log(`[getJbpDashboard] OK em ${Date.now() - startedAt}ms`);
  return {
    dealName: p.dealname || '',
    fechamentosCount: fechamentos.length,
    diagnostics: {
      elapsedMs: Date.now() - startedAt,
      unmatchedFechamentosCount: unmatchedCount,
    },
    periodo: {
      inicio: p.mes_de_inicio || '',
      fim: p.mes_de_fim || '',
      anos: periodInfo.years,
      anoPadrao: periodInfo.defaultYear,
      fallback: periodInfo.usedFallback,
      avisos: periodWarnings,
    },
    kpis: {
      amount,
      totalFaturado,
      saldoTotal,
      pctAtingido,
      metaMensalTotal,
      metaSubsidioAnual,
      metaVisibilidadeAnual,
      metaSelfServiceAdsAnual,
      faturadoSubsidio,
      faturadoVisibilidade,
      faturadoPrecoFixo,
      valorEsperadoSubsidio,
      valorEsperadoVisibilidade,
      saldoSubsidio,
      saldoVisibilidade,
    },
    meses,
  };
}

async function listAssociatedIds(client, fromId, toObjectType) {
  const ids = [];
  let after;
  let pageCount = 0;
  do {
    const path = `/crm/v4/objects/deals/${fromId}/associations/${toObjectType}`;
    const res = await client.apiRequest({
      method: 'GET',
      path,
      qs: after ? { after, limit: 100 } : { limit: 100 },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '<no body>');
      throw new Error(`GET ${path} retornou ${res.status}: ${String(body).slice(0, 300)}`);
    }
    const body = await res.json();
    for (const r of body.results || []) {
      ids.push(r.toObjectId);
    }
    after = body.paging && body.paging.next && body.paging.next.after;
    pageCount++;
  } while (after);
  console.log(`[listAssociatedIds] ${ids.length} ids em ${pageCount} pagina(s)`);
  return ids;
}

async function batchReadFechamentos(client, ids) {
  if (!ids.length) return [];
  const results = [];
  const CHUNK = 100;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const res = await client.apiRequest({
      method: 'POST',
      path: `/crm/v3/objects/${FECHAMENTO_OBJECT_TYPE}/batch/read`,
      body: {
        properties: [
          'mes_de_referencia',
          'consumo_subsidio',
          'consumo_visibilidade',
          'preco_fixo',
          'data_inicio',
        ],
        inputs: chunk.map((id) => ({ id: String(id) })),
      },
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '<no body>');
      throw new Error(`POST batch/read fechamentos retornou ${res.status}: ${String(errBody).slice(0, 300)}`);
    }
    const body = await res.json();
    for (const r of body.results || []) results.push(r);
  }
  return results;
}

function toNumber(v) {
  if (v == null || v === '') return 0;
  const n = parseFloat(v);
  return isNaN(n) ? 0 : n;
}
