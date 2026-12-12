// Geração dinâmica de dados únicos para cadastros.
// Combina VU + iteração + timestamp + aleatório para que nunca se repitam,
// mesmo com vários VUs executando em paralelo.

const FIRST_NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Felipe', 'Gabi', 'Hugo', 'Iris', 'João'];
const LAST_NAMES = ['Silva', 'Souza', 'Oliveira', 'Santos', 'Lima', 'Costa', 'Pereira', 'Almeida'];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function uniqueSuffix() {
  const rand = Math.random().toString(36).substring(2, 8);
  // __VU/__ITER não existem no setup(), por isso o fallback "s"
  const vu = typeof __VU !== 'undefined' ? __VU : 's';
  const iter = typeof __ITER !== 'undefined' ? __ITER : 's';
  return `${vu}${iter}${Date.now()}${rand}`;
}

export function generateUser() {
  const suffix = uniqueSuffix();
  return {
    name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    email: `k6.user.${suffix}@perf.test`,
    password: `Pwd@${suffix.substring(0, 10)}`,
  };
}

export function generateProduct(categoryId) {
  const suffix = uniqueSuffix();
  return {
    name: `Produto K6 ${suffix}`,
    description: `Produto gerado no teste de carga (${suffix})`,
    categoryId,
    price: Number((Math.random() * 5000 + 10).toFixed(2)),
    stock: Math.floor(Math.random() * 500) + 50,
  };
}

export function randomItem(arr) {
  return pick(arr);
}
