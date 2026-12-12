import http from 'k6/http';
import { check } from 'k6';
import { url, params, trackServerError } from '../utils/http.js';

export function createOrder(token) {
  const name = 'POST /orders';
  const res = trackServerError(http.post(url('/orders'), null, params(name, token)), name);
  check(res, {
    'order create: status 201': (r) => r.status === 201,
    'order create: status PENDING': (r) => r.status === 201 && r.json('status') === 'PENDING',
  });
  return res;
}

export function listOrders(token) {
  const name = 'GET /orders';
  const res = trackServerError(http.get(url('/orders'), params(name, token)), name);
  check(res, { 'orders: status 200': (r) => r.status === 200 });
  return res;
}
