# SECURITY.md — Flavora Kitchen Security Architecture & Route Inventory

## 1. Security Controls Summary
- **Authentication & Sessions:** 15-minute `HS256` access JWTs (`id`, `role`, `tokenVersion`), `bcrypt` password hashing, random 48-byte SHA-256-hashed refresh tokens with rotation & reuse detection (`httpOnly; Secure; SameSite=Strict` cookie on web; `flutter_secure_storage` + `Dio` refresh-on-401 on mobile).
- **Admin/Manager 2FA:** Mandatory TOTP 2FA (`otplib`) with AES-256-GCM encrypted secrets (`TOTP_ENCRYPTION_KEY`) and 30-second step replay protection.
- **Authorization & Scoping:** DB-backed `protect` + `requireRole` / `adminOnly` middleware; Chef orders strip customer `phone` PII; Receptionist orders scoped to today; Customer order tracking scoped by hashed `X-Session-Token` header (`>= 32` random bytes, 4h TTL, invalidated on table close).
- **Input & Transport Hardening:** `helmet` (strict CSP), `hpp`, `CORS_ORIGINS` allowlist, `100kb` JSON body limit, `zod` `.strict()` validation, `express-rate-limit`, `pino` redacted logging, append-only `AuditLog`.
- **Uploads:** `multer` memory storage (`5MB` max, `1` file), magic-byte verification (JPEG/PNG/WebP only; SVG/HTML rejected), `sharp` re-encoding (strips EXIF), random UUID filenames, fixed Cloudinary folder (`flavora_resto/uploads`).
- **Orders, Payments, Reservations, Inventory:** Server-side menu/spice/add-on/GST/coupon pricing; Razorpay HMAC-SHA256 `timingSafeEqual` verification + raw-body `/api/webhooks/payment` mounted before `express.json()`; partial unique index on `Reservation` preventing double-booking; atomic `$inc` stock decrements; scheduled unpaid order expiration.

---

## 2. Route Inventory

| Method | Path | Auth | Allowed Roles | Ownership / Scoping |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Any | Health check |
| `POST` | `/api/auth/login` | Public | Any | Rate-limited; Admin/Manager requires TOTP |
| `POST` | `/api/auth/refresh` | Public | Any | Rotates hashed refresh token |
| `POST` | `/api/auth/logout`, `/logout-all` | `protect` | Any Staff | Revokes own `tokenVersion` & refresh hash |
| `POST` | `/api/auth/change-password` | `protect` | Any Staff | Verifies current password; revokes sessions |
| `POST` | `/api/auth/2fa/setup`, `/2fa/enable` | `protect` | Admin, Manager | Own account only |
| `POST` | `/api/auth/forgot-password`, `/reset-password` | Public | Any | `crypto.randomInt` OTP, SHA-256 hashed, 5m TTL, 5 attempts |
| `GET/PUT/PATCH` | `/api/auth/me*` | `protect` | Any Staff | Own `req.user._id` |
| `GET` | `/api/auth/profile/:id` | `protect` | Self or Admin | Cross-user returns `404` |
| `GET` | `/api/menu` | Public | Any | Rate-limited public menu |
| `POST/PUT/DELETE` | `/api/menu*` | `protect` | Admin, Manager | Audit logged |
| `POST` | `/api/upload` | `protect` | Staff | `5MB` multipart, magic-byte + `sharp` |
| `GET` | `/api/orders` | `protect` or `X-Session-Token` | Staff / Active Session | Chef: no `phone`; Receptionist: today; Customer: own session |
| `POST` | `/api/orders` | Public/Staff | Any | Server-computed prices/taxes/coupons; rate-limited |
| `POST` | `/api/orders/:id/create-payment-order`, `/verify-payment` | `protect` or `X-Session-Token` | Staff / Active Session | Server total + `timingSafeEqual` |
| `POST` | `/api/webhooks/payment` | Raw HMAC | Payment Gateway | Mounted before `express.json()`, idempotent `eventId` |
| `PATCH` | `/api/orders/:id/chef-accept`, `/chef-status` | `protect` | Admin, Chef | Kitchen status only |
| `PATCH` | `/api/orders/:id/waiter-accept`, `/waiter-status` | `protect` | Admin, Waiter | Floor delivery |
| `PATCH` | `/api/orders/:id/confirm-payment`, `/complete` | `protect` | Admin, Manager, Receptionist, Waiter | Cash/settlement confirmation |
| `DELETE` | `/api/orders/all` | `protect` | Admin | Requires `confirm: "DELETE_ALL_ORDERS"` |
| `GET/POST/PUT/DELETE` | `/api/tables*` | `GET` public; writes `protect` | Admin, Manager, Receptionist, Waiter | Writes scoped by role |
| `GET` | `/api/reservations` | `protect` | Admin, Manager, Receptionist | Staff only |
| `POST` | `/api/reservations` | Public | Any | Rate-limited, `zod` `.strict()`, partial unique index |
| `GET/POST/PATCH` | `/api/receptionist/*` | `protect` | Admin, Manager, Receptionist | Floor plan, waitlist, sessions |
| `GET/POST/PUT/DELETE` | `/api/staff*` | `protect` | Admin, Manager | Only Admin can create Admin; audit logged |
| `GET/POST` | `/api/staff-attendance/*` | `protect` | Staff / Manager / Admin | Trigger auto-checkout: Admin, Manager |
| `GET/PUT/POST` | `/api/inventory*` | `protect` | Admin, Manager, Chef | Atomic decrement + audit logged |
| `POST` | `/api/coupons/validate` | Public | Any | Rate-limited; returns `{ valid, discountAmount, finalAmount }` |
| `GET/POST/PUT/DELETE` | `/api/coupons*` | `protect` | Admin, Manager | Audit logged |
| `GET` | `/api/settings`, `/api/restaurant/settings` | Public | Any | Explicit allowlist of non-secret fields |
| `PUT/PATCH` | `/api/settings`, `/api/restaurant/settings` | `protect` | Admin | Audit logged |
| `GET/PATCH` | `/api/admin/payments/summary`, `/refunds/:id` | `protect` | Admin, Manager | Refunds audit logged |
| `GET/PUT/POST` | `/api/admin/payments/gateways*` | `protect` | Admin | Payment keys Admin-only |
| `GET` | `/api/reports/*` | `protect` | Admin, Manager | Analytics & branches |
| `POST`, `GET /public` | `/api/feedback*` | Public | Any | Rate-limited + `zod` `.strict()` |
| `GET/PATCH/DELETE` | `/api/feedback*` | `protect` | Admin, Manager | Moderation |

---

## 3. Data Stored & Purpose
- **Users (`User`):** Staff identity, `bcrypt` password hash, role, branch, shift/attendance, encrypted TOTP secret, hashed refresh token & OTP.
- **Menu & Inventory (`MenuItem`, `InventoryItem`, `Coupon`):** Pricing, availability, stock levels, discount rules.
- **Orders & Sessions (`Order`, `Table`, `TableSession`, `Reservation`, `Waitlist`, `Guest`):** Order line items, server-calculated GST/totals, hashed `X-Session-Token`, table reservations, and guest dining preferences.
- **Audit & Settings (`AuditLog`, `Settings`, `Feedback`):** Append-only security/financial audit trail, public restaurant configuration, and diner reviews.

---

## 4. Environment Variables
See `backend/.env.example` and `deploy/GO_LIVE.md`.

---

## 5. Open Risks / Residual Notes
- `npm audit` may report upstream transitive advisories in `mongodb-memory-server` (dev-only) or `nodemon` (dev-only) or `@otplib/*` — review `npm audit --omit=dev` before production deploy.
- Guest `POST /api/reservations` and `POST /api/orders` currently use IP+phone rate limiting; adding phone OTP verification for guest checkout/bookings is recommended if SMS gateway (`MSG91`) is enabled.
