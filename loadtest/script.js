// Load test: "few writes, many reads".
// One iteration of a virtual user = 1 write (create project) + 9 reads.
//
// Run:   k6 run loadtest/script.js
// Options (env):
//   BASE_URL  service address (default: the ALB from Lab 1)
//   VUS       number of users on the steady phase (default 30)
//   SMOKE=1   quick check: 1 user for 30 seconds instead of the full 10-minute profile

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://travel-planner-alb-1039128351.eu-north-1.elb.amazonaws.com').replace(/\/$/, '');
const API = `${BASE_URL}/api/v1`;
const VUS = Number(__ENV.VUS || 30);

export const options = {
  stages: __ENV.SMOKE
    ? [{ duration: '30s', target: 1 }]
    : [
        { duration: '3m', target: VUS }, // ramp-up 0 -> N
        { duration: '5m', target: VUS }, // steady load
        { duration: '2m', target: 0 },   // ramp-down N -> 0
      ],
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    http_req_failed: ['rate<0.01'], // less than 1% errors
  },
};

// Runs once before the test: create a test user and get a JWT for write requests.
export function setup() {
  const email = `loadtest-${Date.now()}@example.com`;
  const password = 'loadtest-password';

  const reg = http.post(`${API}/auth/register`, JSON.stringify({ email, password }), {
    headers: { 'Content-Type': 'application/json' },
  });
  check(reg, { 'register 201': (r) => r.status === 201 });

  const login = http.post(`${API}/auth/login`, { username: email, password });
  check(login, { 'login 200': (r) => r.status === 200 });

  return { token: login.json('access_token') };
}

function get(url, name, params = {}) {
  const res = http.get(url, { ...params, tags: { name } });
  check(res, { [`${name} 200`]: (r) => r.status === 200 });
  return res;
}

export default function (data) {
  const auth = { headers: { Authorization: `Bearer ${data.token}`, 'Content-Type': 'application/json' } };

  // 1 write: create a project
  const created = http.post(
    `${API}/projects/`,
    JSON.stringify({ name: `Trip ${__VU}-${__ITER}`, description: 'k6 load test' }),
    { ...auth, tags: { name: 'POST /projects' } },
  );
  check(created, { 'POST /projects 201': (r) => r.status === 201 });
  const newId = created.status === 201 ? created.json('id') : null;

  // 9 reads
  const list = get(`${API}/projects/?limit=20`, 'GET /projects');                       // 1
  if (newId) {
    get(`${API}/projects/${newId}`, 'GET /projects/{id}');                               // 2 just created
    get(`${API}/projects/${newId}/places/`, 'GET /projects/{id}/places');                // 3
  }
  get(`${API}/auth/me`, 'GET /auth/me', auth);                                           // 4 author data

  const ids = list.status === 200 ? list.json().map((p) => p.id) : [];
  for (let i = 0; i < 2; i++) {                                                          // 5-6 other projects
    if (ids.length) {
      const id = ids[Math.floor(Math.random() * ids.length)];
      get(`${API}/projects/${id}`, 'GET /projects/{id}');
    }
  }
  get(`${API}/projects/?limit=20&offset=20`, 'GET /projects');                           // 7 next page
  get(`${API}/projects/?limit=20`, 'GET /projects');                                     // 8 list again
  if (newId) get(`${API}/projects/${newId}`, 'GET /projects/{id}');                      // 9 created again

  sleep(1); // "think time" between iterations, like a real user
}
