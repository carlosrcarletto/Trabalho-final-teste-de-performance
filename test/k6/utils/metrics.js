import { Counter, Rate, Trend } from 'k6/metrics';

// Métricas customizadas do teste
// Trend  -> distribuição de valores (tempo)
// Rate   -> percentual de "true"
// Counter-> contador acumulado

// Tempo total do fluxo de compra (adicionar no carrinho + fechar pedido)
export const checkoutDuration = new Trend('checkout_duration', true);
// Percentual de pedidos criados com sucesso
export const checkoutSuccessRate = new Rate('checkout_success_rate');
// Tempo total da navegação no catálogo (listar + buscar + detalhar produto)
export const catalogBrowseDuration = new Trend('catalog_browse_duration', true);
// Quantidade de usuários cadastrados com dados únicos
export const usersRegistered = new Counter('users_registered');
// Quantidade de produtos cadastrados com dados únicos
export const productsCreated = new Counter('products_created');
// Quantidade de respostas 5xx (erros da aplicação)
export const serverErrors = new Counter('server_errors_5xx');
