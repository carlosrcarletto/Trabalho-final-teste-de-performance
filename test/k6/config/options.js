import { ENV } from './env.js';

const f = (n) => Math.max(1, Math.round(n * ENV.LOAD_FACTOR));

// ---------------------------------------------------------------------------
// MODELO FECHADO: carga baseada em quantidade de usuários virtuais (VUs).
// Rampup -> platô -> Rampdown definidos em "stages".
// ---------------------------------------------------------------------------
const closedModel = {
  executor: 'ramping-vus',
  exec: 'closedModelFlow',
  startVUs: 0,
  stages: [
    { duration: '30s', target: f(10) }, // rampup
    { duration: '1m', target: f(10) },  // carga constante
    { duration: '20s', target: 0 },     // rampdown
  ],
  gracefulRampDown: '10s',
  tags: { model: 'closed' },
};

// ---------------------------------------------------------------------------
// MODELO ABERTO: carga baseada em throughput (iterações por segundo),
// independente do tempo de resposta da API.
// ---------------------------------------------------------------------------
const openModel = {
  executor: 'ramping-arrival-rate',
  exec: 'openModelFlow',
  startRate: 1,
  timeUnit: '1s',
  preAllocatedVUs: 50,
  maxVUs: 300,
  stages: [
    { duration: '30s', target: f(20) }, // rampup do throughput
    { duration: '1m', target: f(20) },  // throughput constante
    { duration: '20s', target: 0 },     // rampdown do throughput
  ],
  tags: { model: 'open' },
};

const scenarios = {};
if (ENV.SCENARIO === 'closed' || ENV.SCENARIO === 'all') scenarios.closed_model = closedModel;
if (ENV.SCENARIO === 'open' || ENV.SCENARIO === 'all') {
  // Quando roda tudo, o modelo aberto começa depois do fechado terminar,
  // para as métricas de cada modelo não se misturarem.
  scenarios.open_model = { ...openModel, startTime: ENV.SCENARIO === 'all' ? '2m' : '0s' };
}

// ---------------------------------------------------------------------------
// THRESHOLDS: SLO da API -> latência média <= 400ms e erros <= 1%
// aplicados no geral e por endpoint (tag "name").
// ---------------------------------------------------------------------------
export const ENDPOINTS = [
  'POST /auth/register',
  'POST /auth/login',
  'GET /auth/me',
  'GET /categories',
  'POST /products',
  'GET /products',
  'GET /products/:id',
  'GET /products/:id/stock',
  'GET /search/products',
  'POST /cart/items',
  'GET /cart',
  'POST /orders',
  'GET /orders',
];

const thresholds = {
  http_req_duration: ['avg<400', 'p(95)<1000'],
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.95'],
  // métricas customizadas
  checkout_duration: ['avg<1500'],
  checkout_success_rate: ['rate>0.99'],
  catalog_browse_duration: ['avg<1200'],
};
for (const name of ENDPOINTS) {
  thresholds[`http_req_duration{name:${name}}`] = ['avg<400'];
  thresholds[`http_req_failed{name:${name}}`] = ['rate<0.01'];
}

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)'],
};
