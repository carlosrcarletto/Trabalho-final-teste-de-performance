import { SharedArray } from 'k6/data';
import { ENV } from './config/env.js';
import { options as testOptions } from './config/options.js';
import { login } from './lib/auth.js';
import { createCategory, updateStock } from './lib/catalog.js';
import { uniqueSuffix } from './utils/dataGenerator.js';
import { closedModelFlow as closedFlow } from './flows/closedModelFlow.js';
import { openModelFlow as openFlow } from './flows/openModelFlow.js';

export const options = testOptions;

// Data Driven Test: a massa é lida UMA vez e compartilhada entre todos os VUs
// (SharedArray economiza memória, pois não duplica o arquivo por VU).
const products = new SharedArray('massa de produtos', () => JSON.parse(open('./data/products.json')));

// setup(): executa uma única vez antes da carga. O retorno é entregue
// a todos os VUs como parâmetro "data".
export function setup() {
  console.log(`Alvo: ${ENV.BASE_URL} | cenário: ${ENV.SCENARIO} | massa: ${products.length} registros`);

  const adminToken = login(ENV.ADMIN_EMAIL, ENV.ADMIN_PASSWORD);
  if (!adminToken) throw new Error('Falha no login do admin: verifique se a API está rodando em ' + ENV.BASE_URL);

  // Categoria única criada com o token do admin -> usada no cadastro de produtos
  const category = createCategory(`Categoria K6 ${uniqueSuffix()}`, adminToken);

  // Repõe o estoque dos produtos da massa para que o teste não gere
  // erros 409 (estoque insuficiente) causados pelo próprio teste.
  for (const p of products) updateStock(p.productId, 1000000, adminToken);

  return { adminToken, categoryId: category.json('id') };
}

export function closedModelFlow(data) {
  closedFlow(data, products);
}

export function openModelFlow(data) {
  openFlow(data, products);
}

// Necessária quando o k6 é executado sem cenários (fallback)
export default function (data) {
  closedFlow(data, products);
}
