import React, { useEffect, useState } from 'react';
import {
  hubspot,
  Alert,
  EmptyState,
  Flex,
  LoadingSpinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tab,
  Tabs,
  Tag,
  Text,
} from '@hubspot/ui-extensions';

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const brl = (n) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n || 0);

hubspot.extend(() => <JbpMensalCard />);

function JbpMensalCard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    const start = Date.now();
    console.log('[JbpMensalCard] iniciando chamada à function-get-jbp-dashboard');
    hubspot
      .serverless('function-get-jbp-dashboard', { propertiesToSend: ['hs_object_id'] })
      .then((response) => {
        const elapsed = Date.now() - start;
        console.log(`[JbpMensalCard] resposta recebida em ${elapsed}ms`, response);
        if (response && response.error) {
          console.error('[JbpMensalCard] function retornou erro:', response.error);
          setError({
            title: 'A function retornou um erro',
            message: response.error,
            stack: response.stack,
            context: response.context,
          });
          return;
        }
        if (!response || !response.kpis || !response.meses) {
          console.error('[JbpMensalCard] resposta com formato inesperado:', response);
          setError({
            title: 'Resposta inesperada da function',
            message: 'O JSON retornado não tem os campos esperados (kpis, meses).',
            raw: JSON.stringify(response).slice(0, 500),
          });
          return;
        }
        setData(response);
      })
      .catch((e) => {
        const elapsed = Date.now() - start;
        console.error(`[JbpMensalCard] falha após ${elapsed}ms`, e);
        setError({
          title: 'Erro ao chamar a function',
          message: e?.message || String(e),
          name: e?.name,
          stack: e?.stack,
        });
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;
  if (error) {
    return (
      <Flex direction="column" gap="sm">
        <Alert title={error.title || 'Não foi possível carregar a análise'} variant="error">
          {error.message}
        </Alert>
        {error.stack && (
          <Text variant="microcopy" format={{ fontFamily: 'monospace' }}>
            stack: {String(error.stack).slice(0, 600)}
          </Text>
        )}
        {error.raw && (
          <Text variant="microcopy" format={{ fontFamily: 'monospace' }}>
            payload: {error.raw}
          </Text>
        )}
        {error.context && (
          <Text variant="microcopy" format={{ fontFamily: 'monospace' }}>
            context: {JSON.stringify(error.context).slice(0, 400)}
          </Text>
        )}
      </Flex>
    );
  }
  if (!data) return null;

  const { kpis, meses, fechamentosCount, periodo } = data;
  const yearGroups = buildYearGroups(meses, periodo);
  const periodLabel = buildPeriodLabel(meses);

  return (
    <Flex direction="column" gap="md">
      {fechamentosCount === 0 ? (
        <EmptyState
          title="Sem fechamentos associados"
          layout="vertical"
        >
          <Text>
            Este JBP ainda não tem Fechamentos associados — a tabela mensal
            mostrará apenas o orçamento. Rode o backfill de associações em{' '}
            <Text format={{ fontWeight: 'bold' }}>jbp-engenharia-reversa</Text> se
            esperava ver dados.
          </Text>
        </EmptyState>
      ) : null}

      {(periodo?.avisos || []).map((aviso) => (
        <Alert key={aviso} title="Período do orçamento" variant="warning">
          {aviso}
        </Alert>
      ))}

      {periodLabel ? (
        <Text variant="microcopy">
          <Text format={{ fontWeight: 'bold' }}>Período do orçamento:</Text>{' '}
          {periodLabel}
        </Text>
      ) : null}

      <Text variant="microcopy">
        <Text format={{ fontWeight: 'bold' }}>Subsídio:</Text> orçamento vs SUM(consumo_subsidio) ·{' '}
        <Text format={{ fontWeight: 'bold' }}>Visibilidade:</Text> orçamento vs SUM(consumo_visibilidade + preco_fixo).
        Self-service Ads tem orçamento planejado mas não é apontado em Fechamentos no HubSpot.
      </Text>

      {yearGroups.length > 1 ? (
        <Tabs variant="enclosed" defaultSelected={periodo?.anoPadrao || yearGroups[0].year}>
          {yearGroups.map((group) => (
            <Tab key={group.year} tabId={group.year} title={String(group.year)}>
              <JbpYearTable rows={group.rows} year={group.year} />
            </Tab>
          ))}
        </Tabs>
      ) : (
        <JbpYearTable rows={yearGroups[0]?.rows || meses} year={yearGroups[0]?.year} />
      )}

      {kpis.metaSelfServiceAdsAnual > 0 && (
        <Text variant="microcopy">
          <Text format={{ fontWeight: 'bold' }}>Orçamento Self-service Ads anual:</Text>{' '}
          {brl(kpis.metaSelfServiceAdsAnual)} (sem realizado correspondente — não é lançado em Fechamentos).
        </Text>
      )}
    </Flex>
  );
}

function JbpYearTable({ rows, year }) {
  const totals = rows.reduce(
    (sum, row) => ({
      metaSubsidio: sum.metaSubsidio + row.metaSubsidio,
      realizadoSubsidio: sum.realizadoSubsidio + row.realizadoSubsidio,
      saldoSubsidio: sum.saldoSubsidio + row.saldoSubsidio,
      metaVisibilidade: sum.metaVisibilidade + row.metaVisibilidade,
      realizadoVisibilidade: sum.realizadoVisibilidade + row.realizadoVisibilidade,
      saldoVisibilidade: sum.saldoVisibilidade + row.saldoVisibilidade,
    }),
    {
      metaSubsidio: 0,
      realizadoSubsidio: 0,
      saldoSubsidio: 0,
      metaVisibilidade: 0,
      realizadoVisibilidade: 0,
      saldoVisibilidade: 0,
    },
  );

  return (
    <Table bordered>
      <TableHead>
        <TableRow>
          <TableHeader>Mês</TableHeader>
          <TableHeader>Orçamento Subsídio</TableHeader>
          <TableHeader>Real. Subsídio</TableHeader>
          <TableHeader>Saldo Subsídio</TableHeader>
          <TableHeader>Orçamento Visibilidade</TableHeader>
          <TableHeader>Real. Visib. (+P.Fixo)</TableHeader>
          <TableHeader>Saldo Visibilidade</TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((row) => {
          const variantSub = row.saldoSubsidio >= 0 ? 'success' : 'error';
          const variantVis = row.saldoVisibilidade >= 0 ? 'success' : 'error';
          return (
            <TableRow key={row.competencia || `${row.ano}-${row.mes}-${row.slot}`}>
              <TableCell>
                <Flex direction="column" gap="xs">
                  <Text format={{ fontWeight: 'bold' }}>
                    {MESES[row.mes - 1]}{row.ano ? `/${row.ano}` : ''}
                  </Text>
                  {row.slot ? <Text variant="microcopy">Mês {row.slot}</Text> : null}
                </Flex>
              </TableCell>
              <TableCell>{brl(row.metaSubsidio)}</TableCell>
              <TableCell>{brl(row.realizadoSubsidio)}</TableCell>
              <TableCell>
                <Tag variant={variantSub}>{brl(row.saldoSubsidio)}</Tag>
              </TableCell>
              <TableCell>{brl(row.metaVisibilidade)}</TableCell>
              <TableCell>{brl(row.realizadoVisibilidade)}</TableCell>
              <TableCell>
                <Tag variant={variantVis}>{brl(row.saldoVisibilidade)}</Tag>
              </TableCell>
            </TableRow>
          );
        })}
        <TableRow>
          <TableCell>
            <Text format={{ fontWeight: 'bold' }}>TOTAL{year ? ` ${year}` : ''}</Text>
          </TableCell>
          <TableCell><Text format={{ fontWeight: 'bold' }}>{brl(totals.metaSubsidio)}</Text></TableCell>
          <TableCell><Text format={{ fontWeight: 'bold' }}>{brl(totals.realizadoSubsidio)}</Text></TableCell>
          <TableCell>
            <Tag variant={totals.saldoSubsidio >= 0 ? 'success' : 'error'}>
              {brl(totals.saldoSubsidio)}
            </Tag>
          </TableCell>
          <TableCell><Text format={{ fontWeight: 'bold' }}>{brl(totals.metaVisibilidade)}</Text></TableCell>
          <TableCell><Text format={{ fontWeight: 'bold' }}>{brl(totals.realizadoVisibilidade)}</Text></TableCell>
          <TableCell>
            <Tag variant={totals.saldoVisibilidade >= 0 ? 'success' : 'error'}>
              {brl(totals.saldoVisibilidade)}
            </Tag>
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function buildYearGroups(meses, periodo) {
  const years = periodo?.anos || [...new Set(meses.map((row) => row.ano).filter(Boolean))];
  if (!years.length) return [{ year: null, rows: meses }];
  return years.map((year) => ({
    year,
    rows: meses.filter((row) => row.ano === year),
  }));
}

function buildPeriodLabel(meses) {
  if (!meses.length || !meses[0].ano) return '';
  const first = meses[0];
  const last = meses[meses.length - 1];
  return `${MESES[first.mes - 1].toLowerCase()}/${first.ano} a ${MESES[last.mes - 1].toLowerCase()}/${last.ano}`;
}
