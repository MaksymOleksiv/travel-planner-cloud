# Load test (k6)

Profile "few writes, many reads": each virtual user in a loop creates one project
and then does 9 reads (project list, the new project, its places, `/auth/me`,
two random projects from the list, the next list page, the list and the new project again),
then waits 1 second.

Phases: ramp-up 0 → N users in 3 min, steady N users for 5 min, ramp-down to 0 in 2 min (10 min total).

## Install

```bash
brew install k6
```

## Before each run: restart the service

RDS rotates the database password every 7 days. A task started before the rotation
keeps the old password and fails to open new DB connections under load (5xx errors).
Start fresh tasks first (they read the current password) and wait ~2 minutes:

```bash
aws ecs update-service --cluster travel-planner --services travel-planner-api \
  --force-new-deployment --region eu-north-1
```

## Run

```bash
k6 run loadtest/script.js
```

Options (passed with `-e`):

| Variable   | Default                     | Meaning                                   |
|------------|-----------------------------|-------------------------------------------|
| `BASE_URL` | ALB address from Lab 1      | service address                           |
| `VUS`      | `30`                        | number of users on the steady phase (N)   |
| `SMOKE`    | not set                     | `1` = 1 user for 30 s, just to check it works |

Examples:

```bash
k6 run -e SMOKE=1 loadtest/script.js
k6 run -e VUS=40 loadtest/script.js
```

At the end k6 prints a summary: `http_reqs` (number of requests and req/s),
`http_req_failed` (error rate) and `http_req_duration` with p50 / p95 / p99.

After each run check that the service went back to 1 task:

```bash
aws ecs describe-services --cluster travel-planner --services travel-planner-api \
  --region eu-north-1 --query 'services[0].[desiredCount,runningCount]'
```
