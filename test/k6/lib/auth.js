import http from 'k6/http';
import { check } from 'k6';
import { url, params, trackServerError } from '../utils/http.js';
import { usersRegistered } from '../utils/metrics.js';

export function register(user) {
  const name = 'POST /auth/register';
  const res = trackServerError(http.post(url('/auth/register'), JSON.stringify(user), params(name)), name);
  const ok = check(res, {
    'register: status 201': (r) => r.status === 201,
    'register: retorna o e-mail cadastrado': (r) => r.status === 201 && r.json('user.email') === user.email.toLowerCase(),
  });
  if (ok) usersRegistered.add(1);
  return res;
}

// Faz login e devolve o token JWT (reaproveitado nas próximas requests)
export function login(email, password) {
  const name = 'POST /auth/login';
  const res = trackServerError(http.post(url('/auth/login'), JSON.stringify({ email, password }), params(name)), name);
  check(res, {
    'login: status 200': (r) => r.status === 200,
    'login: retorna token': (r) => r.status === 200 && !!r.json('token'),
  });
  return res.status === 200 ? res.json('token') : null;
}

export function me(token) {
  const name = 'GET /auth/me';
  const res = trackServerError(http.get(url('/auth/me'), params(name, token)), name);
  check(res, { 'me: status 200': (r) => r.status === 200 });
  return res;
}
