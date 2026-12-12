// Variáveis de ambiente (k6 -e CHAVE=valor ou export CHAVE=valor)
// Todas possuem valor padrão para o teste rodar sem configuração extra.
export const ENV = {
  BASE_URL: __ENV.BASE_URL || 'http://localhost:3000',
  ADMIN_EMAIL: __ENV.ADMIN_EMAIL || 'admin@ecommerce.local',
  ADMIN_PASSWORD: __ENV.ADMIN_PASSWORD || '123456',
  // closed | open | all  -> escolhe qual modelo de carga será executado
  SCENARIO: (__ENV.SCENARIO || 'all').toLowerCase(),
  // Fator multiplicador de carga (ex.: 0.5 = metade, 2 = dobro)
  LOAD_FACTOR: Number(__ENV.LOAD_FACTOR || 1),
  // Think time máximo (segundos) entre as ações do usuário
  THINK_TIME: Number(__ENV.THINK_TIME || 1),
};
