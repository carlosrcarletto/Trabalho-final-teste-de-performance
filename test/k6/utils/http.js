import { ENV } from '../config/env.js';
import { serverErrors } from './metrics.js';

export const url = (path) => `${ENV.BASE_URL}${path}`;

// Monta os parâmetros da request: header JSON, token (quando houver) e
// a tag "name" que agrupa as métricas por endpoint.
export function params(name, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name } };
}

// Contabiliza erros 5xx da aplicação na métrica customizada (por endpoint)
export function trackServerError(res, name) {
  if (res.status >= 500) serverErrors.add(1, { name });
  return res;
}
