#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-https://restaurant.speshway.site}"

echo "=== Verifying $BASE_URL ==="

check_status() {
  local method="$1"
  local path="$2"
  local expected="$3"
  local code
  code=$(curl -s -o /dev/null -w "%{http_code}" -X "$method" "${BASE_URL}${path}")
  if [ "$code" != "$expected" ]; then
    echo "FAIL: $method $path returned $code (expected $expected)"
    exit 1
  fi
  echo "PASS: $method $path -> $code"
}

# 1. Unauthenticated protected endpoints must return 401
check_status GET /api/staff 401
check_status GET /api/admin/payments/gateways 401
check_status GET /api/reports/analytics 401
check_status GET /api/orders 401
check_status PUT /api/settings 401

# 2. Query string sessionToken must be rejected (400)
check_status GET "/api/orders?sessionToken=abc" 400

# 3. Dotfiles must be blocked (403 or 404)
code=$(curl -s -o /dev/null -w "%{http_code}" "${BASE_URL}/.env")
if [ "$code" != "403" ] && [ "$code" != "404" ]; then
  echo "FAIL: /.env accessible ($code)"
  exit 1
fi
echo "PASS: /.env blocked -> $code"

# 4. Security headers check
headers=$(curl -sI "${BASE_URL}/api/")
echo "$headers" | grep -qi "x-content-type-options: nosniff" || { echo "FAIL: missing nosniff"; exit 1; }
echo "$headers" | grep -qi "x-powered-by" && { echo "FAIL: x-powered-by exposed"; exit 1; }
echo "PASS: Security headers verified"

# 5. HTTPS redirect check (if HTTP URL tested)
http_url="${BASE_URL/https:/http:}"
redir_code=$(curl -s -o /dev/null -w "%{http_code}" "$http_url")
echo "INFO: HTTP -> $redir_code (expect 301/308 in production)"

# 6. Rate limit check on /api/coupons/validate (expect 429 after 15 requests)
hit_429=false
for i in $(seq 1 20); do
  rc=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"code":"TEST","subtotal":100}' "${BASE_URL}/api/coupons/validate")
  if [ "$rc" = "429" ]; then
    hit_429=true
    break
  fi
done
if [ "$hit_429" = false ]; then
  echo "WARN: Rate limit 429 not triggered within 20 coupon requests"
else
  echo "PASS: Rate limit triggered 429"
fi

echo "=== Verification complete ==="
