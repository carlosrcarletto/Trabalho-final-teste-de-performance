# Desafio de Testes de Performance com K6 – E-commerce Performance Lab API

Este repositório contém a **API de eCommerce** (código original em `src/`) e o **projeto de testes de carga com K6** em [`test/k6`](test/k6).

- Dashboard HTML de uma execução: [`test/k6/reports/dashboard.html`](test/k6/reports/dashboard.html)
- Bônus (endpoints fora do SLO): resumo na seção [Bônus: endpoints fora do SLO](#bônus-endpoints-fora-do-slo) e evidências completas em [`docs/bonus-evidencias.md`](docs/bonus-evidencias.md)

## Como executar

Pré-requisitos: **Node.js 18+** e **[k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)** instalados.

```bash
# 1) Subir a API (terminal 1)
npm install
npm start                      # http://localhost:3000

# 2) Rodar o teste de carga (terminal 2) – modelo fechado + modelo aberto (~4 min)
k6 run test/k6/main.test.js

# 3) Rodar gerando o web dashboard em HTML
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=test/k6/reports/dashboard.html k6 run test/k6/main.test.js
```

Variáveis de ambiente aceitas (todas opcionais):

| Variável | Padrão | Descrição |
|---|---|---|
| `BASE_URL` | `http://localhost:3000` | URL da API |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@ecommerce.local` / `123456` | Credenciais usadas no `setup()` |
| `SCENARIO` | `all` | `closed` (só modelo fechado), `open` (só modelo aberto) ou `all` |
| `LOAD_FACTOR` | `1` | Multiplicador de carga (VUs e throughput) |
| `THINK_TIME` | `1` | Think time máximo (segundos) entre ações |

Exemplos:

```bash
k6 run -e SCENARIO=closed test/k6/main.test.js
k6 run -e SCENARIO=open -e LOAD_FACTOR=2 test/k6/main.test.js
k6 run -e BASE_URL=http://127.0.0.1:3333 test/k6/main.test.js   # API em outra porta (PORT=3333 npm start)
```

> **Atenção:** a API possui, de propósito, endpoints que degradam sob carga. Por isso alguns **thresholds falham** na execução (o k6 termina com código de saída 99). Isso é esperado: os thresholds representam o SLO e o teste demonstra quais endpoints o violam.

## Estrutura do projeto de testes

```
test/k6/
├── main.test.js              # ponto de entrada: options, SharedArray, setup() e funções dos cenários
├── config/
│   ├── env.js                # variáveis de ambiente
│   └── options.js            # cenários (modelo fechado/aberto), stages e thresholds
├── data/
│   └── products.json         # massa de dados de teste (Data Driven Test)
├── flows/
│   ├── closedModelFlow.js    # jornada completa do cliente (modelo fechado)
│   └── openModelFlow.js      # navegação + pedido (modelo aberto)
├── lib/                      # uma função por endpoint, com checks
│   ├── auth.js
│   ├── catalog.js
│   ├── cart.js
│   └── orders.js
├── utils/
│   ├── dataGenerator.js      # geração de dados únicos
│   ├── http.js               # URL base, headers, token e tag de endpoint
│   └── metrics.js            # métricas customizadas
└── reports/                  # dashboard.html e summary.json gerados
```

## Onde cada conceito foi aplicado

### 1. Rampup e Rampdown (stages)
Arquivo [`test/k6/config/options.js`](test/k6/config/options.js). Os dois cenários usam `stages`:

```js
// modelo fechado (VUs)
stages: [
  { duration: '30s', target: f(10) }, // rampup: 0 -> 10 VUs
  { duration: '1m',  target: f(10) }, // carga constante
  { duration: '20s', target: 0 },     // rampdown: 10 -> 0 VUs
],
// modelo aberto (throughput)
stages: [
  { duration: '30s', target: f(20) }, // rampup: 1 -> 20 iterações/s
  { duration: '1m',  target: f(20) },
  { duration: '20s', target: 0 },     // rampdown
],
```

### 2. Think Time (sleep)
- [`test/k6/flows/closedModelFlow.js`](test/k6/flows/closedModelFlow.js): a função `think()` faz `sleep(Math.random() * ENV.THINK_TIME + 0.5)` entre cada etapa da jornada (cadastro → login → catálogo → carrinho → pedido). Assim, o usuário virtual simula o tempo que um usuário real leva entre as ações. O valor máximo é configurável pela variável `THINK_TIME`.
- [`test/k6/flows/openModelFlow.js`](test/k6/flows/openModelFlow.js): `sleep(0.5)` entre a navegação e o pedido.

### 3. Checks
Todas as funções de [`test/k6/lib/`](test/k6/lib) validam a resposta com `check()`: status code e conteúdo do corpo. Exemplo de [`lib/orders.js`](test/k6/lib/orders.js):

```js
check(res, {
  'order create: status 201': (r) => r.status === 201,
  'order create: status PENDING': (r) => r.status === 201 && r.json('status') === 'PENDING',
});
```

Outros exemplos: `'login: retorna token'`, `'product: id correto'`, `'cart: possui itens'`, `'create product: nome único salvo'`.

### 4. Thresholds
Arquivo [`test/k6/config/options.js`](test/k6/config/options.js). Os thresholds representam o **SLO** do desafio (latência média ≤ 400 ms e erros ≤ 1%). São aplicados no geral e **por endpoint**, usando a tag `name` que cada request recebe em [`utils/http.js`](test/k6/utils/http.js):

```js
const thresholds = {
  http_req_duration: ['avg<400', 'p(95)<1000'],
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.95'],
  checkout_duration: ['avg<1500'],          // métrica customizada
  checkout_success_rate: ['rate>0.99'],     // métrica customizada
  catalog_browse_duration: ['avg<1200'],    // métrica customizada
};
for (const name of ENDPOINTS) {
  thresholds[`http_req_duration{name:${name}}`] = ['avg<400'];
  thresholds[`http_req_failed{name:${name}}`] = ['rate<0.01'];
}
```

### 5. Geração dinâmica de dados únicos
Arquivo [`test/k6/utils/dataGenerator.js`](test/k6/utils/dataGenerator.js). `uniqueSuffix()` combina `__VU` + `__ITER` + `Date.now()` + um trecho aleatório, o que garante valores que não se repetem nem com VUs em paralelo:

```js
export function generateUser() {
  const suffix = uniqueSuffix();
  return {
    name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    email: `k6.user.${suffix}@perf.test`,      // e-mail único -> POST /auth/register não retorna 409
    password: `Pwd@${suffix.substring(0, 10)}`,
  };
}
```

Usado para cadastrar **usuários** (`POST /auth/register`), **produtos** com nome único (`generateProduct` → `POST /products`) e a **categoria** criada no `setup()`.

### 6. Reaproveitamento de dados de outra request
- [`test/k6/lib/auth.js`](test/k6/lib/auth.js): `login()` extrai o JWT da resposta (`res.json('token')`) e o devolve.
- [`test/k6/flows/closedModelFlow.js`](test/k6/flows/closedModelFlow.js): o usuário recém-cadastrado faz login com o e-mail/senha gerados, e o **token** é reaproveitado no header `Authorization: Bearer <token>` de `GET /auth/me`, `POST /cart/items`, `GET /cart`, `POST /orders` e `GET /orders`.
- [`test/k6/main.test.js`](test/k6/main.test.js): o `setup()` cria uma categoria e devolve o `id` dela (`category.json('id')`). Esse id é reaproveitado depois no cadastro de produtos (`generateProduct(data.categoryId)`), junto com o token do admin (`data.adminToken`).
- [`test/k6/flows/openModelFlow.js`](test/k6/flows/openModelFlow.js): cada VU faz login uma única vez e guarda o token em `vuToken` para as iterações seguintes.

### 7. Variáveis de ambiente
Arquivo [`test/k6/config/env.js`](test/k6/config/env.js), com `__ENV.BASE_URL`, `__ENV.ADMIN_EMAIL`, `__ENV.ADMIN_PASSWORD`, `__ENV.SCENARIO`, `__ENV.LOAD_FACTOR` e `__ENV.THINK_TIME`. Todas têm valor padrão. Exemplo de uso: `k6 run -e SCENARIO=open -e LOAD_FACTOR=2 test/k6/main.test.js`.
- `BASE_URL` é usada em [`utils/http.js`](test/k6/utils/http.js) para montar as URLs.
- `SCENARIO` e `LOAD_FACTOR` são usadas em [`config/options.js`](test/k6/config/options.js) para escolher os cenários e escalar a carga.
- `ADMIN_EMAIL` e `ADMIN_PASSWORD` são usadas no `setup()`.

### 8. Massa de dados de arquivo externo com SharedArray (Data Driven Test)
- Massa: [`test/k6/data/products.json`](test/k6/data/products.json), com categoria, termo de busca, faixa de preço, id do produto e quantidade.
- Leitura em [`test/k6/main.test.js`](test/k6/main.test.js):

```js
const products = new SharedArray('massa de produtos', () => JSON.parse(open('./data/products.json')));
```

- A cada iteração, os fluxos sorteiam um registro (`randomItem(products)`) e usam os campos dele em `GET /products?category=...&minPrice=...&maxPrice=...`, `GET /search/products?q=...`, `GET /products/:id`, `GET /products/:id/stock` e `POST /cart/items`. O `SharedArray` carrega o arquivo uma única vez e o compartilha entre os VUs, em vez de manter uma cópia por VU.

### 9. Uso da função `setup`
Arquivo [`test/k6/main.test.js`](test/k6/main.test.js). Executa uma vez antes da carga:
1. faz login do admin (credenciais vindas de variáveis de ambiente) e para o teste se a API não estiver disponível;
2. cria uma categoria única com o token do admin;
3. repõe o estoque dos produtos da massa (`PATCH /products/:id`), para que o próprio teste não gere erros 409 de estoque insuficiente;
4. retorna `{ adminToken, categoryId }`, que o k6 entrega como parâmetro `data` às funções dos cenários.

### 10. Métricas customizadas
Arquivo [`test/k6/utils/metrics.js`](test/k6/utils/metrics.js):

| Métrica | Tipo | Onde é alimentada |
|---|---|---|
| `checkout_duration` | Trend | tempo de carrinho + pedido (fluxos) |
| `catalog_browse_duration` | Trend | tempo de navegação no catálogo (fluxos) |
| `checkout_success_rate` | Rate | % de `POST /orders` com 201 (fluxos) |
| `users_registered` | Counter | cadastros com sucesso (`lib/auth.js`) |
| `products_created` | Counter | produtos criados com sucesso (`lib/catalog.js`) |
| `server_errors_5xx` | Counter | respostas 5xx por endpoint (`utils/http.js`) |

Três delas também têm thresholds próprios (item 4).

### 11. Carga com modelo fechado (quantidade de VUs)
[`test/k6/config/options.js`](test/k6/config/options.js), cenário `closed_model` com executor **`ramping-vus`**. A carga é definida pela quantidade de usuários virtuais simultâneos: cada VU só inicia uma nova iteração quando termina a anterior, então o throughput depende do tempo de resposta da API. Executa a função `closedModelFlow` (jornada completa).

### 12. Carga com modelo aberto (throughput)
[`test/k6/config/options.js`](test/k6/config/options.js), cenário `open_model` com executor **`ramping-arrival-rate`** (`timeUnit: '1s'`, até 20 iterações/s, `preAllocatedVUs: 50`, `maxVUs: 300`). A carga é definida pela taxa de chegada: o k6 inicia novas iterações no ritmo configurado, mesmo que a API fique lenta, alocando mais VUs quando precisa. Com `SCENARIO=all`, ele começa em `startTime: '2m'`, depois do modelo fechado, para as métricas não se misturarem.

### 13. Modularização
O teste é dividido em camadas (ver a estrutura acima):
- `config/`: configurações e variáveis de ambiente;
- `lib/`: uma função reutilizável por endpoint, com seus checks;
- `flows/`: jornadas de negócio que combinam as funções de `lib/`;
- `utils/`: geração de dados, helpers HTTP e métricas;
- `data/`: a massa de dados;
- `main.test.js`: apenas orquestra (importa options, `setup` e flows).

## Bônus: endpoints fora do SLO

**SLO esperado para todos os endpoints:** latência (duração) média ≤ **400 ms** e taxa de erros da aplicação ≤ **1%**.

Os thresholds por endpoint (item 4) mostraram que **4 endpoints violam o SLO** quando a API está sob carga:

| Endpoint | Problema | Valor medido | SLO |
|---|---|---|---|
| `GET /products` | Latência alta | **média 1,40 s** (p95 2,5 s) | ≤ 400 ms |
| `GET /search/products` | Latência alta | **média 1,54 s** (mediana 2 s) | ≤ 400 ms |
| `POST /orders` | Erros HTTP 503 | **88,90%** (1603 de 1803 requests) | ≤ 1% |
| `GET /orders` | Erros HTTP 503 | **56,62%** (1021 de 1803 requests) | ≤ 1% |

Trecho da saída do k6 que comprova as violações:

```
http_req_duration{name:GET /products}          ✗ 'avg<400' avg=1.4s
http_req_duration{name:GET /search/products}   ✗ 'avg<400' avg=1.54s
http_req_failed{name:POST /orders}             ✗ 'rate<0.01' rate=88.90%
http_req_failed{name:GET /orders}              ✗ 'rate<0.01' rate=56.62%
```

**Por que esses erros são da aplicação, e não do teste:**
- os outros 9 endpoints tiveram **0% de erro** e latência média abaixo de 30 ms na mesma execução;
- `POST /cart/items`, executado logo antes de `POST /orders`, teve 0% de erro, ou seja, o carrinho nunca estava vazio;
- cada usuário tem e-mail único e carrinho próprio, e o `setup()` repõe o estoque, o que elimina erros 400/409 provocados pelo teste;
- todas as falhas são **HTTP 503** com a mensagem da própria API (`"Falha temporária ao processar a solicitação"`).

**Causa raiz:** os quatro endpoints chamam `applyProfile()` em [`src/utils/performance.js`](src/utils/performance.js). Essa função aumenta a latência ou injeta erros 503 conforme o número de requisições por segundo recebidas pela API (latência gradual em `/products`, latência abrupta em `/search/products`, erros abruptos em `POST /orders` e erros graduais em `GET /orders`).

**Reprodutibilidade:** uma segunda execução, feita a partir de um clone limpo do repositório, confirmou os mesmos 4 endpoints (1,39 s, 1,54 s, 90,01% e 56,18%).

📄 **Evidências completas** (request de cada endpoint, trechos do código do teste, métricas e análise): [`docs/bonus-evidencias.md`](docs/bonus-evidencias.md)
📊 **Dashboard da execução:** [`test/k6/reports/dashboard.html`](test/k6/reports/dashboard.html)
🧾 **Saída completa do console do k6:** [`docs/evidencias/k6-resumo-execucao.txt`](docs/evidencias/k6-resumo-execucao.txt)

---

# Documentação original da API

API REST local para aulas de testes de performance com k6 e JMeter. A aplicação usa Node.js, Express e armazenamento exclusivamente em memória; não depende de banco de dados nem de serviços externos. Os dados iniciais são criados novamente a cada inicialização.

## Requisitos e instalação

- Node.js 18 ou superior e npm.

Na pasta do projeto:

```bash
npm install
npm start
```

O serviço inicia em `http://localhost:3000`. Para desenvolvimento com reinício automático: `npm run dev`.

## Usuário de demonstração e autenticação

Credenciais: `admin@ecommerce.local` / `123456`.

```bash
curl -X POST http://localhost:3000/auth/login -H "Content-Type: application/json" -d '{"email":"admin@ecommerce.local","password":"123456"}'
```

A resposta inclui `token` e `user`. Envie o token nas rotas protegidas usando `Authorization: Bearer <token>`. Também é possível criar uma conta com `POST /auth/register`.

## Endpoints

| Método | Rota | Acesso |
|---|---|---|
| GET | `/status` | Público |
| POST | `/auth/register` | Público |
| POST | `/auth/login` | Público |
| GET | `/auth/me` | JWT |
| GET, POST | `/categories` | POST exige JWT |
| GET | `/categories/:id` | Público |
| GET, POST | `/products` | POST exige JWT |
| GET, PATCH, DELETE | `/products/:id` | PATCH/DELETE exigem JWT |
| GET | `/products/:id/stock` | Público |
| GET | `/search/products` | Público |
| GET, DELETE | `/cart` | JWT |
| POST | `/cart/items` | JWT |
| PATCH, DELETE | `/cart/items/:productId` | JWT |
| GET, POST | `/orders` | JWT |
| GET | `/orders/:id` | JWT |
| PATCH | `/orders/:id/status` | JWT |
| GET, PATCH | `/users/me` | JWT |

As listas de produtos aceitam `category`, `minPrice`, `maxPrice`, `search`, `page` e `limit`. A busca aceita `q`, `category`, `minPrice`, `maxPrice`, `page` e `limit`. `GET /orders` aceita filtro `status`.

## Exemplos

```bash
curl 'http://localhost:3000/products?category=Computers&minPrice=500&maxPrice=5000&page=1&limit=10'
curl 'http://localhost:3000/search/products?q=notebook&category=Computers&minPrice=1000&maxPrice=5000'
curl http://localhost:3000/status
curl http://localhost:3000/cart -H 'Authorization: Bearer SEU_TOKEN'
curl -X POST http://localhost:3000/cart/items -H 'Authorization: Bearer SEU_TOKEN' -H 'Content-Type: application/json' -d '{"productId":10,"quantity":2}'
curl -X POST http://localhost:3000/orders -H 'Authorization: Bearer SEU_TOKEN'
```

Exemplo de resposta paginada: `{"items":[{"id":1,"name":"Notebook Pro 15 1","categoryId":1,"price":49.9,"stock":20,"createdAt":"..."}],"page":1,"limit":10,"total":100,"totalPages":10}`. Um pedido contém `id`, `userId`, `items`, `total`, `status` e `createdAt`.

## Swagger / OpenAPI

Abra [http://localhost:3000/api-docs](http://localhost:3000/api-docs). A especificação JSON fica em `/api-docs/openapi.json`. No Swagger UI, use **Authorize** e informe o JWT para explorar rotas protegidas.

## Testes automatizados

```bash
npm test
```

Os testes usam Jest e Supertest e executam localmente sem serviços externos.
