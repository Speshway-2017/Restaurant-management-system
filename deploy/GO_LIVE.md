# GO_LIVE.md — Production Deployment & Operations Guide

## 1. Required Environment Variables (`backend/.env`)
```env
PORT=5000
NODE_ENV=production
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/flavora_db?retryWrites=true&w=majority
JWT_SECRET=<64+ random bytes hex/base64>
JWT_REFRESH_SECRET=<separate 64+ random bytes hex/base64>
TOTP_ENCRYPTION_KEY=<32+ random bytes hex>
CORS_ORIGINS=https://restaurant.speshway.site

CLOUDINARY_CLOUD_NAME=<cloud_name>
CLOUDINARY_API_KEY=<api_key>
CLOUDINARY_API_SECRET=<api_secret>

SMTP_HOST=<smtp.gmail.com or provider>
SMTP_PORT=587
SMTP_USER=<smtp_user>
SMTP_PASS=<smtp_app_password>
MAIL_FROM=no-reply@flavorakitchen.in

RAZORPAY_KEY_ID=<rzp_live_...>
RAZORPAY_KEY_SECRET=<secret>
PAYMENT_WEBHOOK_SECRET=<razorpay_webhook_secret>

SEED_ADMIN_NAME=Flavora Admin
SEED_ADMIN_EMAIL=admin@flavorakitchen.in
SEED_ADMIN_PASSWORD=<strong_initial_password>
```

---

## 2. Database Backup & Initial Admin Seed
1. Enable **MongoDB Atlas Continuous Backups / Daily Snapshots** on `flavora_db`.
2. Seed the first Admin (with mandatory 2FA TOTP enrollment):
   ```bash
   cd backend
   npm ci --omit=dev
   npm run seed:admin
   ```
   Scan the printed `otpauth://` URI into an Authenticator app immediately (shown once).

---

## 3. Nginx Reverse Proxy Configuration
Ensure Nginx:
- Passes raw request body untouched for `/api/webhooks/payment`
- Blocks dotfiles (`/.env`, `/.git`, etc.)
- Forwards real client IP (`X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`)

```nginx
server {
    listen 443 ssl http2;
    server_name restaurant.speshway.site;

    # Block dotfiles
    location ~ /\. {
        deny all;
        return 404;
    }

    # Raw-body passthrough for payment webhooks
    location = /api/webhooks/payment {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location / {
        root /var/www/flavora/frontend/dist;
        try_files $uri $uri/ /index.html;
    }
}
```

---

## 4. PM2 Non-Root Process Setup
Run Node under a dedicated non-root user (`flavora`):
```bash
sudo useradd -m -s /bin/bash flavora
sudo -u flavora pm2 start /var/www/flavora/backend/server.js --name flavora-api --env production
sudo -u flavora pm2 save
```

---

## 5. Cloudflare & Razorpay Webhook Setup
- **Cloudflare:** Enable **Full (Strict)** SSL/TLS, **Always Use HTTPS**, and WAF rate-limiting rules on `/api/auth/*`.
- **Razorpay Dashboard:** Register Webhook URL `https://restaurant.speshway.site/api/webhooks/payment` with `payment.captured` and `order.paid` events, and set the matching secret in `PAYMENT_WEBHOOK_SECRET`.

---

## 6. Mobile Release Build (Google Play)
```bash
cd mobile
flutter pub get
flutter analyze
flutter test
flutter build appbundle --release --obfuscate --split-debug-info=build/symbols --dart-define=RAZORPAY_KEY_ID=<rzp_live_key>
```
Upload `mobile/build/app/outputs/bundle/release/app-release.aab` to Google Play Console and archive `mobile/build/symbols/` for crash symbolication.

---

## 7. Rollback Procedure
1. Revert code / switch PM2 to the previous release tag: `pm2 reload flavora-api`.
2. Restore `frontend/dist` from the previous build artifact.
3. Restore MongoDB Atlas snapshot if schema/data rollback is required.
4. On Google Play Console, halt staged rollout or promote the previous `.aab` version code.
