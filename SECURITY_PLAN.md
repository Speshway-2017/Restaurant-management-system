# SECURITY_PLAN.md — Read-Only Security Audit & Remediation Plan

**Repository:** `Restaurant-management-system` (Flavora Kitchen — Express/MongoDB backend, React/Vite web, Flutter mobile, Electron desktop)
**Audit Mode:** Read-only (no code changes made during this audit)

---

## 1. STEP 1 Foundation Status (Current Repo)

| # | Requirement | Status | Current State in Repo |
| :--- | :--- | :--- | :--- |
| 1 | Folder structure | Partial | `backend/`, `frontend/`, `mobile/`, `desktop/` (JS, not TS) |
| 2 | Strict env validation | Missing | `dotenv.config()` only; fallback JWT secret `'flavora_secret_key'` exists |
| 3 | `app.js` hardening (`helmet`, CORS allowlist, `100kb` JSON, `hpp`, rate limit) | Missing | `cors({ origin: true, credentials: true })`, `express.json({ limit: '10mb' })`, no `helmet`, no `hpp`, no rate limit |
| 4 | Auth (bcrypt 12, 15m access + hashed refresh rotation, `httpOnly` cookie, `flutter_secure_storage`) | Missing / Weak | 30d JWT in `localStorage`/`sessionStorage` (web) & `SharedPreferences` (mobile); no refresh tokens; no `tokenVersion` |
| 5 | Central ownership/tenant scoping (`scopeToOwner`, `scopeToTenant`, 404 on cross-access) | Missing | Ad-hoc or missing across controllers |
| 6 | `zod` `.strict()` validation + ObjectId validation | Missing | Raw `req.body` / `req.params` passed directly to Mongoose |
| 7 | Global error handler + `pino` redaction + `AuditLog` | Missing | `errorHandler.js` leaks `err.message`; `console.log` used; no `AuditLog` |
| 8 | Jest + Supertest + `mongodb-memory-server` route-401 harness | Missing | Ad-hoc scripts in `backend/scripts/` only |
| 9 | CI (`lint`, `typecheck`, tests, `npm audit`, `gitleaks`) | Missing | No CI workflow |
| 10 | Flutter base (Dio + refresh-on-401, `flutter_secure_storage`, no cleartext, obfuscated build) | Missing | Uses `http` + `SharedPreferences`; `android:usesCleartextTraffic="true"` |

---

## 2. Complete Route Inventory

### Auth (`/api/auth` — `backend/routes/authRoutes.js`)
| Method | Path | Location | Auth | Role | Ownership / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | `authRoutes.js:19` | Public | Any | Auto-seeds default users on login |
| `POST` | `/api/auth/forgot-password` | `authRoutes.js:20` | Public | Any | Returns OTP in JSON response + logs OTP |
| `POST` | `/api/auth/reset-password` | `authRoutes.js:21` | Public | Any | No attempt limit; `Math.random()` OTP |
| `GET` | `/api/auth/me` | `authRoutes.js:24` | `protect` | Any | Own user (`req.user._id`) |
| `PUT/PATCH` | `/api/auth/me` | `authRoutes.js:25-26` | `protect` | Any | Own user; whitelisted in `authService.updateUser` |
| `GET/PUT` | `/api/auth/me/settings` | `authRoutes.js:29-30` | `protect` | Any | Own user; `PUT` spreads raw `req.body` |
| `GET/PATCH` | `/api/auth/me/notifications*` | `authRoutes.js:33-34` | `protect` | Any | Own user |
| `GET/POST` | `/api/auth/me/activities` | `authRoutes.js:37-38` | `protect` | Any | Own user |
| `GET` | `/api/auth/profile/:id` | `authRoutes.js:40` | **None** | **None** | **Unauthenticated user profile lookup by ID** |

### Menu (`/api/menu` — `backend/routes/menuRoutes.js`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/menu` | `menuRoutes.js:5` | Public | Any | Public customer menu |
| `POST` | `/api/menu` | `menuRoutes.js:6` | **None** | **None** | **Anyone can create menu items** |
| `PUT` | `/api/menu/:id` | `menuRoutes.js:7` | **None** | **None** | **Anyone can edit menu prices/items** |
| `DELETE` | `/api/menu/:id` | `menuRoutes.js:8` | **None** | **None** | **Anyone can delete menu items** |

### Upload (`/api/upload` — `backend/routes/uploadRoutes.js`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/upload` | `uploadRoutes.js:5` | **None** | **None** | **Unauthenticated upload; SSRF via URL fetch** |

### Orders (`/api/orders` — `backend/routes/orderRoutes.js`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/orders` | `orderRoutes.js:24` | `optionalAuth` | **None** | **Unauthenticated read of all orders** |
| `POST` | `/api/orders` | `orderRoutes.js:25` | `optionalAuth` | Public/Staff | Customer QR ordering (needs rate limit & session validation) |
| `POST` | `/api/orders/call-waiter` | `orderRoutes.js:26` | `optionalAuth` | Public | Needs rate limit |
| `GET` | `/api/orders/assistance` | `orderRoutes.js:27` | `optionalAuth` | **None** | **Unauthenticated read of assistance requests** |
| `PATCH` | `/api/orders/assistance/:id/status` | `orderRoutes.js:28` | `protect` | **None** | Any staff role allowed |
| `POST` | `/api/orders/:id/cancel-request` | `orderRoutes.js:29` | `protect` | **None** | Any staff role allowed |
| `PATCH` | `/api/orders/:id/claim` | `orderRoutes.js:30` | `protect` | **None** | Any staff role allowed |
| `PATCH` | `/api/orders/:id/chef-accept` | `orderRoutes.js:31` | `protect` | **None** | Missing `Chef`/`Admin` role check |
| `PATCH` | `/api/orders/:id/chef-status` | `orderRoutes.js:32` | `protect` | **None** | Missing `Chef`/`Admin` role check |
| `PATCH` | `/api/orders/:id/waiter-accept` | `orderRoutes.js:33` | `protect` | `requireWaiterRole` | Waiter only |
| `PATCH` | `/api/orders/:id/waiter-status` | `orderRoutes.js:34` | `protect` | `requireWaiterRole` | Waiter only |
| `PATCH` | `/api/orders/:id/confirm-payment` | `orderRoutes.js:35` | `protect` | **None** | Any role can mark paid |
| `PATCH` | `/api/orders/:id/complete` | `orderRoutes.js:36` | `protect` | **None** | Any role can mark paid |
| `PATCH` | `/api/orders/:id/status` | `orderRoutes.js:37` | `protect` | **None** | Any role can change order status |
| `PATCH` | `/api/orders/:id/items/status` | `orderRoutes.js:38` | `protect` | **None** | Any role can change item status |
| `DELETE` | `/api/orders/all` | `orderRoutes.js:39` | `protect` | **None** | **Any logged-in user can wipe ALL orders** |

### Tables (`/api/tables` — `backend/routes/tableRoutes.js`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/tables` | `tableRoutes.js:8` | `optionalAuth` | Public/Staff | Table list |
| `POST` | `/api/tables` | `tableRoutes.js:9` | `protect` | **None** | Missing `Admin`/`Manager` role check |
| `POST` | `/api/tables/generate-qr` | `tableRoutes.js:10` | `protect` | **None** | Missing `Admin`/`Manager` role check |
| `GET` | `/api/tables/qr-image` | `tableRoutes.js:11` | `optionalAuth` | Public | PNG QR generator (needs input length/rate limit) |
| `GET` | `/api/tables/qr/:tableNum` | `tableRoutes.js:12` | `optionalAuth` | **None** | Should be `Admin`/`Manager` |
| `PATCH` | `/api/tables/assign-waiter/:tableNum` | `tableRoutes.js:13` | `protect` | **None** | Missing role check |
| `PUT` | `/api/tables/number/:tableNum` | `tableRoutes.js:14` | `protect` | **None** | Missing role check |
| `PUT/DELETE` | `/api/tables/:id` | `tableRoutes.js:15-16` | `protect` | **None** | Missing role check |

### Staff & Attendance (`/api/staff`, `/api/staff-attendance`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/staff/check-phone` | `staffRoutes.js:8` | `optionalAuth` | **None** | **Unauthenticated phone enumeration (returns name & role)** |
| `GET/POST/PUT/DELETE` | `/api/staff/*` | `staffRoutes.js:9-12` | `optionalAuth` | **None** | **CRITICAL: Unauthenticated full CRUD on all staff accounts (including creating Admin)** |
| `POST` | `/api/staff-attendance/in`, `/check-in`, `/out`, `/check-out` | `staffAttendanceRoutes.js:13-16` | `protect` | Any | Own attendance |
| `POST` | `/api/staff-attendance/trigger-auto-checkout` | `staffAttendanceRoutes.js:17` | **None** | **None** | **Unauthenticated trigger of system-wide auto-checkout** |
| `GET` | `/api/staff-attendance/current`, `/history` | `staffAttendanceRoutes.js:18-19` | `optionalAuth` | **None** | **Unauthenticated read of staff attendance PII** |
| `GET` | `/api/staff-attendance/my-status` | `staffAttendanceRoutes.js:20` | `protect` | Any | Own status |

### Receptionist (`/api/receptionist` — `backend/routes/receptionistRoutes.js`)
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET/POST/PATCH` | All 20 routes (`/kpis`, `/floor-plan`, `/walk-ins/seat`, `/tables/*`, `/waitlist*`, `/reservations*`, `/guests*`, `/notifications/send`) | `receptionistRoutes.js:27-56` | **None** | **None** | **CRITICAL: Completely unauthenticated access to guests PII, floor plan, waitlist, reservations, and notifications** |

### Admin, Settings, Inventory, Coupons, Reports, Reservations, Feedback
| Method | Path | Location | Auth | Role | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET/PATCH/PUT/POST` | `/api/admin/payments/*` | `paymentRoutes.js:6-14` | **None** | **None** | **CRITICAL: Unauthenticated payment gateway config & refunds** |
| `GET/PUT/PATCH` | `/api/settings`, `/api/restaurant/settings` | `settingsRoutes.js:5-7` | **None** | **None** | **CRITICAL: Anyone can overwrite restaurant settings/UPI QR/blogs** |
| `GET/PUT` | `/api/inventory/*` | `inventoryRoutes.js:5-6` | **None** | **None** | **Unauthenticated inventory modification** |
| `GET/POST/PUT/DELETE` | `/api/coupons/*` | `couponRoutes.js:5-9` | **None** | **None** | **Unauthenticated coupon creation/deletion** (`/validate` should be public + rate limited) |
| `GET` | `/api/reports/analytics`, `/branches` | `reportRoutes.js:5-6` | **None** | **None** | **Unauthenticated financial & sales analytics** |
| `GET/POST` | `/api/reservations` | `reservationRoutes.js:5-6` | **None** | **None** | `GET` exposes all customer phone numbers/bookings; `POST` lacks rate limit/OTP |
| `POST/GET/PATCH/DELETE` | `/api/feedback/*` | `feedbackRoutes.js:11-15` | **None** | **None** | `GET /` (private feedback), `PATCH /:id/toggle-landing`, `DELETE /:id` have no auth |

### Socket.IO (`backend/socket.js`)
| Event | Location | Auth | Notes |
| :--- | :--- | :--- | :--- |
| `connection` | `socket.js:41` | Origin check only (allows empty origin) | **No JWT verification on handshake** |
| `join` | `socket.js:59` | **None** | **Client supplies arbitrary `role`, `userId`, `managerId` and joins any room** |

---

## 3. Vulnerabilities & Planned Fixes

### Critical
1. **Unauthenticated Admin, Staff, Payment, Settings, Receptionist, Menu, Inventory, Coupon, Report, Upload, and Order-Read Routes**
   - **Location:** `backend/routes/{staffRoutes,paymentRoutes,settingsRoutes,receptionistRoutes,menuRoutes,inventoryRoutes,couponRoutes,reportRoutes,uploadRoutes,feedbackRoutes,reservationRoutes,orderRoutes,staffAttendanceRoutes,authRoutes}.js`
   - **Exploit:** An unauthenticated attacker can call `POST /api/staff` to create an `Admin` account, read all orders/guests/reports, change UPI payment QR in `/api/settings`, modify menu prices, or wipe all orders (`DELETE /api/orders/all` with any low-privilege token).
   - **Planned Fix:** Apply `protect` and `requireRole(...)` / `adminOnly` to every non-public route; restrict `GET /api/orders` and `GET /api/reservations` to authenticated staff (or scoped session/token); remove `GET /api/auth/profile/:id` or require `protect`.

2. **Hardcoded Fallback JWT Secret & Demo Password Backdoors**
   - **Location:** `backend/middleware/authMiddleware.js:9,51`, `backend/utils/generateToken.js:4`, `backend/services/authService.js:89-163`, `backend/models/User.js:70-80`
   - **Exploit:** If `JWT_SECRET` is unset, tokens sign/verify with `'flavora_secret_key'`. `ensureDefaultUsersExist()` auto-creates known admin/staff passwords on login, and `User.matchPassword` accepts `'admin'`/`'admin123'` shortcuts.
   - **Planned Fix:** Fail fast at startup if `JWT_SECRET` (< 64 bytes) or `MONGODB_URI` is missing; remove `ensureDefaultUsersExist()` from runtime login and move seeding to an explicit CLI seed script reading env; remove shortcut password checks in `User.js`.

3. **Insecure Password Reset (OTP Returned in Response & Logged, Weak RNG, No Attempt Cap)**
   - **Location:** `backend/services/authService.js:181-225`
   - **Exploit:** `POST /api/auth/forgot-password` returns `otp` directly in the HTTP response (`otp` field) and logs it; uses `Math.random()`, stores plaintext OTP in `User.resetPasswordToken`, and allows unlimited brute-force attempts against `reset-password` (plus enumerates whether an email exists).
   - **Planned Fix:** Use `crypto.randomInt(100000, 1000000)`, store SHA-256 hash of OTP with 5-minute expiry and max 5 attempts, return generic 200 message without OTP or user enumeration, and deliver via email provider.

4. **Unauthenticated Socket.IO Room Join**
   - **Location:** `backend/socket.js:41-85`
   - **Exploit:** Any client can connect without a JWT and emit `join` with `{ role: 'admin', managerId: '...' }` to eavesdrop on all kitchen/order/staff events.
   - **Planned Fix:** Require and verify JWT in `io.use(...)` handshake middleware, attach `socket.user` from DB, and derive room membership exclusively from `socket.user`.

### High
5. **Missing Express Security Middleware (`helmet`, CORS allowlist, `hpp`, `rateLimit`, body limit)**
   - **Location:** `backend/app.js:12-20`
   - **Exploit:** `cors({ origin: true, credentials: true })` reflects arbitrary malicious origins; `express.json({ limit: '10mb' })` allows large payload DoS; no rate limiting on login/OTP/booking/order endpoints; `x-powered-by` exposed.
   - **Planned Fix:** Add `helmet()`, disable `x-powered-by`, enforce strict `CORS_ORIGINS` allowlist from env, lower `express.json({ limit: '100kb' })` (separate multipart upload limit), add `hpp`, and apply `express-rate-limit` globally and strictly on `/api/auth/*`, `/api/upload`, `/api/orders`, `/api/reservations`.

6. **No Input Validation (`zod` `.strict()`) & Mass Assignment**
   - **Location:** `backend/controllers/staffController.js:199`, `backend/controllers/authController.js:105`, `backend/controllers/settingsController.js:46`, `backend/controllers/menuController.js:15,24`, `backend/controllers/couponController.js`
   - **Exploit:** Attackers can inject unexpected fields (`role`, `empId`, `status`, `__proto__`, Mongoose operators like `$gt`/`$ne`).
   - **Planned Fix:** Add central `validate(schema)` middleware with `zod` `.strict()` for `body`, `params`, `query` and `ObjectId` checks; whitelist fields before passing to Mongoose.

7. **Unescaped `new RegExp(...)` from User Input (ReDoS)**
   - **Location:** `backend/controllers/staffAttendanceController.js:420-421`, `backend/controllers/receptionistController.js:650`, `backend/controllers/reservationController.js:82`, `backend/controllers/tableController.js:156,215,367,379`, `backend/controllers/couponController.js:47`
   - **Exploit:** Crafted regex metacharacters in search/query params can cause catastrophic backtracking (ReDoS) on the Node event loop.
   - **Planned Fix:** Escape regex metacharacters with a shared helper or use exact normalized string queries / `$regex` with escaped input and length limits.

8. **Unvalidated Uploads & SSRF Risk**
   - **Location:** `backend/controllers/uploadController.js`, `backend/utils/cloudinary.js:23`
   - **Exploit:** Anyone can upload arbitrary files or pass internal/remote URLs to Cloudinary fetch (`fileDataUrl`).
   - **Planned Fix:** Require `protect` + role check, switch to `multer` memory storage with strict size/count limits, verify magic bytes (reject SVG/HTML), re-encode images with `sharp`, and disallow remote URL fetching.

9. **Weak Session Architecture & Client Token Storage (Web & Mobile)**
   - **Location:** `backend/utils/generateToken.js:5`, `backend/middleware/authMiddleware.js:4-23`, `frontend/src/App.jsx:27-29`, `mobile/lib/core/storage/storage_service.dart:6-15`, `mobile/android/app/src/main/AndroidManifest.xml:12`
   - **Exploit:** 30-day non-revocable JWTs; `protect` does not check `Blocked`/`Suspended` or `tokenVersion`; Web stores JWT in `localStorage`/`sessionStorage` (XSS-accessible); Mobile stores JWT in unencrypted `SharedPreferences` and sets `android:usesCleartextTraffic="true"`.
   - **Planned Fix:** Short-lived 15m `HS256` access JWT + hashed rotated refresh token (`httpOnly; Secure; SameSite=Strict` cookie on web, `flutter_secure_storage` on mobile); check `status` and `tokenVersion` in `protect`; set `usesCleartextTraffic="false"` for release builds.

### Medium
10. **Error Handling, Logging & Audit Trail**
    - **Location:** `backend/middleware/errorHandler.js`, `backend/models/User.js`, across controllers
    - **Planned Fix:** Add `pino` structured logger with secret/PII redaction, return `{ success: false, message, requestId }` in production, add `select: false` on `User.password` / `resetPasswordToken`, and create an append-only `AuditLog` model for admin/sensitive actions.
11. **Missing Automated Security Test Harness & CI**
    - **Planned Fix:** Add Jest + Supertest + `mongodb-memory-server` route-401/403/404/400/429 test suite and GitHub Actions CI (`lint`, `tests`, `npm audit --audit-level=high`, `gitleaks`).

---

## 4. Confirmed Role Matrix

| Resource / Action | Admin | Manager | Receptionist | Chef / Kitchen | Waiter | Customer |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Public Menu, Settings (no secrets), Public Feedback, QR Image | Read | Read | Read | Read | Read | Read |
| Place Own Order (`POST /api/orders`), Track Own Session (`sessionToken`), Pay Own Order | Yes | Yes | Yes | No | Yes | Own Session |
| Reservations (`POST /api/reservations`), Feedback (`POST /api/feedback`) | Yes | Yes | Yes | No | No | Yes |
| View Orders (`GET /api/orders`) | All | Branch | Today's only | Incoming (no phone/PII) | Assigned/Branch | Own `sessionToken` only |
| Kitchen Status (`chef-accept`, `chef-status`) | Yes | No | No | Yes | No | No |
| Waiter Delivery (`waiter-accept`, `waiter-status`) | Yes | No | No | No | Yes | No |
| Confirm Payment (`confirm-payment`, `complete`) | Yes | Yes | Yes | No | Yes | No |
| Delete All Orders (`DELETE /api/orders/all`) | Yes + confirm | No | No | No | No | No |
| Tables & Floor Plan (`/api/receptionist/*`) | Yes | Yes | Yes | No | No | No |
| Menu & Prices Writes, Coupons, Staff, Inventory, Reports, Refunds | Yes | Yes | No | Inventory only | No | No |
| Global Settings Writes (`PUT/PATCH /api/settings`) & Payment Keys (`/api/admin/payments/gateways*`) | Yes | No | No | No | No | No |

---

## 5. Phased Execution Order (Awaiting Review)

1. **Phase 1 — Emergency Critical Patch:** Lock down all unauthenticated routes with `protect` + `requireRole`, remove fallback `'flavora_secret_key'` and demo password bypasses, remove OTP from `forgotPassword` response, add Socket.IO JWT auth, and restrict CORS.
2. **Phase 2 — STEP 1 Foundation:** `env` startup validation, `helmet`/`hpp`/`rateLimit`, `pino` logger, `zod` `.strict()` validation, refresh token rotation + `tokenVersion`, `AuditLog`, `flutter_secure_storage` + `usesCleartextTraffic="false"`, and Jest/Supertest security test suite.
3. **Phase 3 — Pre-Release:** Update `SECURITY.md`, add `deploy/VERIFY.sh`, run `npm audit` / `gitleaks` / `flutter test` / obfuscated release build.
