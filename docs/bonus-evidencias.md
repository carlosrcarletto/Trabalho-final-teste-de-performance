# Bônus: endpoints com latência e erros acima do SLO

## 1. Resumo

**SLO definido para todos os endpoints:**
- latência (duração) média das requests ≤ **400 ms**;
- taxa de erros da aplicação ≤ **1%**.

Na execução do teste de carga, **4 endpoints violaram o SLO**:

| # | Endpoint | Problema | Valor medido | SLO | Desvio |
|---|---|---|---|---|---|
| 1 | `GET /products` | Latência | **média 1,40 s** (p95 2,5 s, máx 2,52 s) | ≤ 400 ms | 3,5× acima |
| 2 | `GET /search/products` | Latência | **média 1,54 s** (mediana 2 s, p95 2 s) | ≤ 400 ms | 3,85× acima |
| 3 | `POST /orders` | Erros | **88,90% de falhas** (1603 de 1803), HTTP 503 | ≤ 1% | 88× acima |
| 4 | `GET /orders` | Erros | **56,62% de falhas** (1021 de 1803), HTTP 503 | ≤ 1% | 56× acima |

Para comparação, todos os outros endpoints ficaram muito abaixo do SLO, com latência média de 0,6 ms a 27 ms e 0% de erros. Isso mostra que o problema está nesses quatro endpoints, e não na máquina nem no teste.

## 2. Dados da execução

| Item | Valor |
|---|---|
| Ferramenta | k6 v2.3.0 |
| Script | `test/k6/main.test.js` (`SCENARIO=all`) |
| Cenário 1: modelo fechado | `ramping-vus`, 0 → 10 VUs (30 s) → 10 VUs (1 min) → 0 (20 s) |
| Cenário 2: modelo aberto | `ramping-arrival-rate`, 1 → 20 iterações/s (30 s) → 20 it/s (1 min) → 0 (20 s), início em 2 min |
| Duração total | 3 min 50 s |
| Total de requests | 12.008 (média de 52 req/s) |
| Iterações | 1.803 |
| Dashboard HTML | [`test/k6/reports/dashboard.html`](../test/k6/reports/dashboard.html) |
| Resumo do console | [`docs/evidencias/k6-resumo-execucao.txt`](evidencias/k6-resumo-execucao.txt) |
| Resumo JSON | [`test/k6/reports/summary.json`](../test/k6/reports/summary.json) |

### Garantia de que os erros são da aplicação, e não do teste
- Todas as requests foram montadas de forma válida: o mesmo fluxo com 1 VU passou em **100% dos checks** (58/58, 0% de falhas).
- Cada usuário é cadastrado com **e-mail único**, então não há erro 409 de duplicidade.
- Cada VU usa o **próprio usuário e carrinho**, então não há corrida entre VUs no mesmo carrinho.
- O `setup()` **repõe o estoque** dos produtos da massa, então não há erro 409 de estoque insuficiente.
- `POST /cart/items`, executado imediatamente antes de `POST /orders`, teve **0% de erro** (1803/1803). O carrinho nunca estava vazio quando o pedido foi feito.
- Todas as falhas registradas são **HTTP 503** (`server_errors_5xx = 2624`, exatamente 1603 + 1021), com a mensagem da própria API: `"Falha temporária ao processar a solicitação"`.

## 3. Evidências por endpoint

### 3.1 `GET /products`: latência média de 1,40 s

**Request realizada** ([`test/k6/lib/catalog.js`](../test/k6/lib/catalog.js)):
```js
export function listProducts({ category, minPrice, maxPrice, page = 1, limit = 10 }) {
  const name = 'GET /products';
  const qs = `category=${encodeURIComponent(category)}&minPrice=${minPrice}&maxPrice=${maxPrice}&page=${page}&limit=${limit}`;
  const res = trackServerError(http.get(url(`/products?${qs}`), params(name)), name);
  check(res, {
    'products: status 200': (r) => r.status === 200,
    'products: retorna lista paginada': (r) => r.status === 200 && Array.isArray(r.json('items')),
  });
  return res;
}
```
Exemplo de request: `GET http://localhost:3000/products?category=Computers&minPrice=500&maxPrice=5000&page=1&limit=10`

**Métrica (saída do k6):**
```
http_req_duration
  {name:GET /products}
  ✗ 'avg<400' avg=1.4s

{ name:GET /products }.............: avg=1.4s     min=50.31ms  med=802.68ms max=2.52s   p(90)=2.5s    p(95)=2.5s
```
**Análise:** o mínimo de 50 ms mostra que, com pouca carga, o endpoint responde bem. A latência cresce **gradualmente** com o throughput: mediana de 800 ms e p90/p95 de 2,5 s. É uma degradação progressiva que acompanha o volume de requisições.

---

### 3.2 `GET /search/products`: latência média de 1,54 s

**Request realizada** ([`test/k6/lib/catalog.js`](../test/k6/lib/catalog.js)):
```js
export function searchProducts(term) {
  const name = 'GET /search/products';
  const res = trackServerError(http.get(url(`/search/products?q=${encodeURIComponent(term)}&limit=10`), params(name)), name);
  check(res, { 'search: status 200': (r) => r.status === 200 });
  return res;
}
```
Exemplo de request: `GET http://localhost:3000/search/products?q=notebook&limit=10`

**Métrica (saída do k6):**
```
http_req_duration
  {name:GET /search/products}
  ✗ 'avg<400' avg=1.54s

{ name:GET /search/products }......: avg=1.54s    min=51.11ms  med=2s       max=2.07s   p(90)=2s      p(95)=2s
```
**Análise:** a distribuição é **bimodal**: ou cerca de 50 ms, ou cerca de 2 s, sem valores intermediários. A mediana já é 2 s. É uma degradação **abrupta**: a partir de um certo throughput, o endpoint passa a levar 2 s em toda requisição.

---

### 3.3 `POST /orders`: 88,90% de erros (HTTP 503)

**Request realizada** ([`test/k6/lib/orders.js`](../test/k6/lib/orders.js)). Antes dela, o item é adicionado ao carrinho com sucesso (`POST /cart/items`, 0% de erro):
```js
export function createOrder(token) {
  const name = 'POST /orders';
  const res = trackServerError(http.post(url('/orders'), null, params(name, token)), name);
  check(res, {
    'order create: status 201': (r) => r.status === 201,
    'order create: status PENDING': (r) => r.status === 201 && r.json('status') === 'PENDING',
  });
  return res;
}
```
Exemplo de request:
```
POST http://localhost:3000/orders
Authorization: Bearer <token do usuário recém-cadastrado>
```
Resposta com erro: `HTTP 503 {"error":"Falha temporária ao processar a solicitação"}`

**Métricas (saída do k6):**
```
http_req_failed
  {name:POST /orders}
  ✗ 'rate<0.01' rate=88.90%

✗ order create: status 201
  ↳  11% — ✓ 200 / ✗ 1603

checkout_success_rate................: 11.09% 200 out of 1803     (métrica customizada)
```
**Análise:** só 11% dos pedidos foram criados. Esse é o endpoint mais crítico do e-commerce, porque 9 de cada 10 clientes não conseguem finalizar a compra. A taxa de erro sobe **abruptamente** com um throughput baixo.

---

### 3.4 `GET /orders`: 56,62% de erros (HTTP 503)

**Request realizada** ([`test/k6/lib/orders.js`](../test/k6/lib/orders.js)):
```js
export function listOrders(token) {
  const name = 'GET /orders';
  const res = trackServerError(http.get(url('/orders'), params(name, token)), name);
  check(res, { 'orders: status 200': (r) => r.status === 200 });
  return res;
}
```
Exemplo de request: `GET http://localhost:3000/orders` com `Authorization: Bearer <token>`

**Métricas (saída do k6):**
```
http_req_failed
  {name:GET /orders}
  ✗ 'rate<0.01' rate=56.62%

✗ orders: status 200
  ↳  43% — ✓ 782 / ✗ 1021
```
**Análise:** a latência é boa (média de 52 ms), mas mais da metade das consultas falha com 503. A taxa de erro cresce **gradualmente** com a carga.

## 4. Causa raiz no código da API

Os quatro endpoints chamam `applyProfile()` ([`src/utils/performance.js`](../src/utils/performance.js)), que degrada o endpoint de acordo com as **requisições por segundo** recebidas pela API:

```js
if (profile === 'gradual-latency') delay = rate <= 30 ? 50 : rate <= 60 ? 200 : rate <= 100 ? 800 : 2500; // GET /products
if (profile === 'abrupt-latency')  delay = rate <= 60 ? 50 : 2000;                                       // GET /search/products
if (profile === 'gradual-errors') { errorChance = rate <= 30 ? 0 : rate <= 60 ? .15 : rate <= 100 ? .30 : .80; } // GET /orders
if (profile === 'abrupt-errors')  { errorChance = rate <= 10 ? 0 : .90; }                                 // POST /orders
```

Os resultados do k6 batem exatamente com esse comportamento:
- `GET /products`: valores de 50 ms, cerca de 800 ms e cerca de 2,5 s, os degraus do perfil gradual;
- `GET /search/products`: só cerca de 50 ms ou cerca de 2 s, o degrau único do perfil abrupto;
- `POST /orders`: cerca de 89% de erro, próximo dos 90% configurados acima de 10 req/s;
- `GET /orders`: cerca de 57% de erro, a média entre os degraus de 15%, 30% e 80% atingidos ao longo do teste.

## 5. Como reproduzir

```bash
npm install && npm start
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=test/k6/reports/dashboard.html k6 run test/k6/main.test.js
```
Ao final, o k6 lista os thresholds violados:
```
level=error msg="thresholds on metrics '..., http_req_duration{name:GET /products}, http_req_duration{name:GET /search/products}, ..., http_req_failed{name:GET /orders}, http_req_failed{name:POST /orders}' have been crossed"
```

## 6. Prints

### 6.1 Métricas por endpoint: os 4 endpoints fora do SLO
Tabela gerada a partir do `test/k6/reports/summary.json` da execução, com os valores de cada threshold por endpoint (`http_req_duration{name:...}` e `http_req_failed{name:...}`). As linhas em vermelho são os endpoints que violam o SLO. Todos os outros ficam muito abaixo do limite.

![Métricas por endpoint](evidencias/01-metricas-por-endpoint.png)

### 6.2 Dashboard: latência e erros sobem junto com a carga
Recorte da seção **Timings** do [`dashboard.html`](../test/k6/reports/dashboard.html). O teste tem duas fases:
- **12:40:15 – 12:42:05, modelo fechado** (10 VUs, cerca de 20 req/s): latência perto de 50 ms, mas a taxa de falhas já fica em cerca de 7%. São os erros 503 de `POST /orders`, que começam acima de 10 req/s.
- **A partir de 12:42:15, modelo aberto** (até 20 iterações/s, cerca de 120 req/s): o **p95 sobe para 2 a 2,5 s** (`GET /products` e `GET /search/products`) e a **taxa de falhas chega a cerca de 28%** (`POST /orders` e `GET /orders`).

Os gráficos **Request Rate** × **Request Duration** × **Request Failed Rate** mostram que a degradação acompanha o aumento de throughput.

![Latência e erros](evidencias/03-dashboard-latencia-e-erros.png)

### 6.3 Dashboard: visão geral da execução
Seção **Overview**: taxa de requisições, p95 da duração, falhas e VUs ao longo do tempo.

![Overview](evidencias/02-dashboard-overview.png)

### 6.4 Dashboard: resumo das métricas, incluindo as customizadas
Seção **Summary**: `http_req_failed` = 21,9%, `server_errors_5xx` = 2,6 mil respostas 503 e `checkout_success_rate` = 11,1% (só 11% dos pedidos concluídos).

![Summary](evidencias/04-dashboard-summary.png)
