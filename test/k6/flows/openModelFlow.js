import { group, sleep } from 'k6';
import { register, login } from '../lib/auth.js';
import { listProducts, searchProducts, getProduct } from '../lib/catalog.js';
import { addItem } from '../lib/cart.js';
import { createOrder, listOrders } from '../lib/orders.js';
import { generateUser, randomItem } from '../utils/dataGenerator.js';
import { catalogBrowseDuration, checkoutDuration, checkoutSuccessRate } from '../utils/metrics.js';

// Token do usuário deste VU. Cada VU cadastra/autentica seu próprio cliente
// uma única vez e reaproveita o token nas iterações seguintes (assim o
// carrinho não é compartilhado entre VUs concorrentes).
let vuToken = null;

function ensureToken() {
  if (vuToken) return vuToken;
  const user = generateUser();
  register(user);
  vuToken = login(user.email, user.password);
  return vuToken;
}

// Fluxo do modelo aberto (throughput): cada iteração é uma "chegada" nova.
export function openModelFlow(data, products) {
  const testData = randomItem(products);
  const token = ensureToken();
  if (!token) return;

  group('Navegação (modelo aberto)', () => {
    const start = Date.now();
    listProducts(testData);
    searchProducts(testData.searchTerm);
    getProduct(testData.productId);
    catalogBrowseDuration.add(Date.now() - start);
  });

  sleep(0.5); // think time

  group('Pedidos (modelo aberto)', () => {
    const start = Date.now();
    addItem(testData.productId, 1, token);
    const order = createOrder(token);
    checkoutDuration.add(Date.now() - start);
    checkoutSuccessRate.add(order.status === 201);
    listOrders(token);
  });
}
