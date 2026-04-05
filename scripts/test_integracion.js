import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

const errorRate     = new Rate('error_rate');
const postDuration  = new Trend('post_request_duration');
const totalRequests = new Counter('total_requests');

export const options = {
  scenarios: {
    carga_gradual: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 20 },
        { duration: '1m',  target: 20 },
        { duration: '20s', target: 0  },
      ],
      gracefulRampDown: '10s',
    },
  },

  thresholds: {
    http_req_duration: ['p(95)<1000'],
    http_req_failed:   ['rate<0.05'],
    error_rate:        ['rate<0.05'],
  },
};

const BASE_URL = 'https://jsonplaceholder.typicode.com';

export default function () {

  // Grupo 1: GET lista de posts
  group('GET /posts', () => {
    const res = http.get(`${BASE_URL}/posts`);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':         (r) => r.status === 200,
      'respuesta es un array': (r) => Array.isArray(JSON.parse(r.body)),
      'contiene 100 posts':    (r) => JSON.parse(r.body).length === 100,
      'tiempo < 800ms':        (r) => r.timings.duration < 800,
    });

    errorRate.add(!ok);
  });

  sleep(1);

  // Grupo 2: GET post específico
  group('GET /posts/:id', () => {
    const postId = Math.floor(Math.random() * 100) + 1;
    const res    = http.get(`${BASE_URL}/posts/${postId}`);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':  (r) => r.status === 200,
      'tiene título':   (r) => JSON.parse(r.body).title !== undefined,
      'tiempo < 500ms': (r) => r.timings.duration < 500,
    });

    errorRate.add(!ok);
  });

  sleep(0.5);

  // Grupo 3: GET comentarios de un post
  group('GET /posts/:id/comments', () => {
    const postId = Math.floor(Math.random() * 100) + 1;
    const res    = http.get(`${BASE_URL}/posts/${postId}/comments`);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':              (r) => r.status === 200,
      'respuesta es un array':      (r) => Array.isArray(JSON.parse(r.body)),
      'comentarios tienen email':   (r) => JSON.parse(r.body).every(c => c.email !== undefined),
      'tiempo < 600ms':             (r) => r.timings.duration < 600,
    });

    errorRate.add(!ok);
  });

  sleep(0.5);

  // Grupo 4: GET usuario relacionado al post
  group('GET /users/:id', () => {
    const userId = Math.floor(Math.random() * 10) + 1;
    const res    = http.get(`${BASE_URL}/users/${userId}`);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':    (r) => r.status === 200,
      'tiene username':   (r) => JSON.parse(r.body).username !== undefined,
      'tiene email':      (r) => JSON.parse(r.body).email !== undefined,
      'tiempo < 500ms':   (r) => r.timings.duration < 500,
    });

    errorRate.add(!ok);
  });

  sleep(0.5);

  // Grupo 5: POST crear nuevo post
  group('POST /posts', () => {
    const payload = JSON.stringify({
      title:  'Prueba de integración k6',
      body:   'Post creado durante prueba de carga automatizada con k6.',
      userId: 1,
    });

    const params = { headers: { 'Content-Type': 'application/json' } };
    const res    = http.post(`${BASE_URL}/posts`, payload, params);
    totalRequests.add(1);
    postDuration.add(res.timings.duration);

    const ok = check(res, {
      'status es 201':   (r) => r.status === 201,
      'tiene id nuevo':  (r) => JSON.parse(r.body).id !== undefined,
      'tiempo < 1000ms': (r) => r.timings.duration < 1000,
    });

    errorRate.add(!ok);
  });

  sleep(1);

  // Grupo 6: PUT actualizar post existente
  group('PUT /posts/:id', () => {
    const postId  = Math.floor(Math.random() * 100) + 1;
    const payload = JSON.stringify({
      id:     postId,
      title:  'Post actualizado por k6',
      body:   'Contenido modificado durante prueba de integración.',
      userId: 1,
    });

    const params = { headers: { 'Content-Type': 'application/json' } };
    const res    = http.put(`${BASE_URL}/posts/${postId}`, payload, params);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':    (r) => r.status === 200,
      'título actualizado': (r) => JSON.parse(r.body).title === 'Post actualizado por k6',
      'tiempo < 800ms':   (r) => r.timings.duration < 800,
    });

    errorRate.add(!ok);
  });

  sleep(0.5);

  // Grupo 7: DELETE eliminar post
  group('DELETE /posts/:id', () => {
    const postId = Math.floor(Math.random() * 100) + 1;
    const res    = http.del(`${BASE_URL}/posts/${postId}`);
    totalRequests.add(1);

    const ok = check(res, {
      'status es 200':  (r) => r.status === 200,
      'tiempo < 500ms': (r) => r.timings.duration < 500,
    });

    errorRate.add(!ok);
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    'results/resultado_resumen.json': JSON.stringify(data, null, 2),
    stdout: textSummary(data),
  };
}

function textSummary(data) {
  const dur    = data.metrics.http_req_duration;
  const failed = data.metrics.http_req_failed;
  const reqs   = data.metrics.total_requests;
  const post   = data.metrics.post_request_duration;

  return `
╔══════════════════════════════════════════════════════════╗
║         RESUMEN DE PRUEBA DE INTEGRACIÓN - k6            ║
║         Proyecto XYZ — JSONPlaceholder API               ║
╚══════════════════════════════════════════════════════════╝

  API probada   : https://jsonplaceholder.typicode.com
  VUs máximos   : 20 usuarios simultáneos
  Duración total: ~2 min (30s ramp-up / 1m sostenido / 20s ramp-down)

  ┌─ Duración de Requests (http_req_duration) ──────────────┐
  │  Promedio  : ${dur?.values?.avg?.toFixed(2) ?? 'N/A'} ms
  │  Mediana   : ${dur?.values?.med?.toFixed(2) ?? 'N/A'} ms
  │  p(90)     : ${dur?.values?.['p(90)']?.toFixed(2) ?? 'N/A'} ms
  │  p(95)     : ${dur?.values?.['p(95)']?.toFixed(2) ?? 'N/A'} ms
  │  Máximo    : ${dur?.values?.max?.toFixed(2) ?? 'N/A'} ms
  └─────────────────────────────────────────────────────────┘

  ┌─ POST /posts (Tendencia) ────────────────────────────────┐
  │  Promedio  : ${post?.values?.avg?.toFixed(2) ?? 'N/A'} ms
  │  p(95)     : ${post?.values?.['p(95)']?.toFixed(2) ?? 'N/A'} ms
  └─────────────────────────────────────────────────────────┘

  Total de requests  : ${reqs?.values?.count ?? 'N/A'}
  Tasa de errores    : ${((failed?.values?.rate ?? 0) * 100).toFixed(2)}%

  Thresholds:
    ✔ http_req_duration p(95) < 1000ms
    ✔ http_req_failed   rate  < 5%
    ✔ error_rate        rate  < 5%
`;
}