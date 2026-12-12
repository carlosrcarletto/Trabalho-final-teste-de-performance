import { group, sleep } from 'k6';
import { ENV } from '../config/env.js';
import { register, login, me } from '../lib/auth.js';
import { listCategories, listProducts, searchProducts, getProduct, getStock, createProduct } from '../lib/catalog.js';
import { addItem, getCart } from '../lib/cart.js';
import { createOrder, listOrders } from '../lib/orders.js';
import { generateUser, generateProduct, randomItem } from '../utils/dataGenerator.js';
import { checkoutDuration, checkoutSuccessRate, catalogBrowseDuration } from '../utils/metrics.js';

// Think time: pausa aleatória simulando o tempo que o usuário real leva
// entre uma ação e outra.
const think = () => sleep(Math.random() * ENV.THINK_TIME + 0.5);

// Jornada completa de compra de um cliente (modelo fechado / VUs).
// data = retorno da função setup(); products = massa de dados (SharedArray)
export function closedModelFlow(data, products) {
  const testData = randomItem(products);
  let token;

  group('01 - Cadastro e login', () => {
    // Dados únicos a cada iteração (e-mail nunca se repete)
    const user = generateUser();
    register(user);
    think();
    // Token gerado no login é reaproveitado em todas as requests seguintes
    token = login(user.email, user.password);
    if (token) me(token);
  });
  if (!token) return;
  think();

  group('02 - Navegação no catálogo', () => {
    const start = Date.now();
    listCategories();
    listProducts(testData);
    searchProducts(testData.searchTerm);
    getProduct(testData.productId);
    getStock(testData.productId);
    catalogBrowseDuration.add(Date.now() - start);
  });
  think();

  group('03 - Carrinho e pedido', () => {
    const start = Date.now();
    addItem(testData.productId, testData.quantity, token);
    getCart(token);
    const order = createOrder(token);
    checkoutDuration.add(Date.now() - start);
    checkoutSuccessRate.add(order.status === 201);
    think();
    listOrders(token);
  });
  think();

  group('04 - Admin cadastra produto', () => {
    // Token do admin e categoria vieram do setup() (reaproveitamento)
    createProduct(generateProduct(data.categoryId), data.adminToken);
  });
  think();
}
