# Flavora Kitchen — Restaurant Management System (Project Guide)

**Flavora Kitchen** is an end-to-end Restaurant Management System (RMS) that connects **dine-in customers**, **receptionists**, **waiters**, **chefs**, **managers**, and **admins** in real time.

---

## 1. System Components

| Component | Folder | Technology | Who Uses It |
| :--- | :--- | :--- | :--- |
| **Backend API & Real-Time Server** | `backend/` | Node.js, Express, Mongoose, Socket.IO, JWT | Powers all apps, database, and live updates |
| **Web Application** | `frontend/` | React 18, Vite, Socket.IO Client, Lucide Icons | Public customers (menu, offers, bookings) & all staff dashboards |
| **Waiter Mobile App** | `mobile/` | Flutter (Dart), Provider, Socket.IO, Firebase Messaging | Waiters on the floor (orders, tables, alerts, billing) |
| **Receptionist Desktop App** | `desktop/` | Electron (wraps the web receptionist dashboard) | Front-desk host / receptionist |

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    Customer["Customer (QR / Web)"] --> Web["Web App (React + Vite :5173)"]
    Waiter["Waiter (Flutter Mobile)"] --> API["Backend API + Socket.IO (Express :5000)"]
    Receptionist["Receptionist (Electron Desktop)"] --> Web
    Web --> API
    API --> DB[("MongoDB Atlas (flavora_db)")]
    API --> Cloud["Cloudinary CDN (Images & Docs)"]
    Waiter -. "Push Notifications" .-> FCM["Firebase Cloud Messaging"]
```

- **Database:** All structured data (users, menu items, orders, tables, sessions, reservations, waitlist, coupons, inventory, attendance, feedback, settings) is stored in **MongoDB Atlas** (`flavora_db`).
- **Media Storage:** Uploaded images and documents (brand logo, gallery photos, blog images, menu photos, staff avatars, staff ID documents) are uploaded to **Cloudinary** (`CLOUDINARY_CLOUD_NAME=ddgjubbbx`), and their HTTPS URLs are saved in MongoDB.
- **Real-Time Sync:** **Socket.IO** pushes instant updates for new orders, kitchen status changes, table status changes, waiter call alerts, and reservations across Web, Mobile, and Desktop.

---

## 3. Roles & Responsibilities

| Role | Access & Main Responsibilities |
| :--- | :--- |
| **Customer (Dine-In / Public)** | Browse public website (Home, Menu, Offers, Gallery, Blogs, Contact), book a table, or scan a table QR code (`?table=T-01`) to order food, track live order status, call a waiter, view running bill, and submit feedback. |
| **Receptionist / Host** | Manage live floor plan, seat walk-in or reserved guests, manage waitlist queue, assign/merge tables, and mark tables as available after cleaning. |
| **Waiter** | Accept incoming table orders, track dish preparation from the kitchen, deliver ready dishes to tables, respond to customer assistance alerts, confirm payment settlement, and track shift attendance. |
| **Chef / Kitchen (KDS)** | View incoming orders on the Kitchen Display System, update dish/order status (`Placed` -> `Preparing`/`Cooking` -> `Ready`), and toggle menu item availability. |
| **Manager / Resto Manager** | Oversee floor operations, approve order/item cancellations, manage staff shifts & attendance, monitor tables, and view branch reports. |
| **Admin** | Full control: manage menu & combos, coupons, inventory, staff accounts & RBAC, payment settings, branding/gallery/blogs/timings, and system-wide analytics. |

---

## 4. Core Working Flows

### A. Dine-In Customer & Order Lifecycle

```mermaid
sequenceDiagram
    participant C as Customer (QR Menu)
    participant R as Receptionist
    participant K as Chef (KDS)
    participant W as Waiter (Web / Mobile)
    participant DB as MongoDB + Socket.IO

    R->>DB: Check-in guest / Activate Table Session (Table Occupied)
    C->>DB: Scan Table QR (?table=T-01) & Place Order
    DB-->>W: Socket event: New Order Placed
    DB-->>K: Socket event: New Kitchen Ticket
    K->>DB: Update status: Preparing -> Ready
    DB-->>W: Socket event: Dish Ready to Serve
    W->>DB: Deliver dish to table (Status: Served)
    C->>DB: Request Bill / Pay (UPI, Card, or Cash)
    W->>DB: Confirm Payment Received
    DB->>DB: Table marked Cleaning -> Receptionist marks Available
```

### B. Table Status Lifecycle

```mermaid
flowchart LR
    A["Available"] --> B["Reserved / Occupied (Active Session)"]
    B --> C["Billing (Awaiting Payment)"]
    C --> D["Cleaning (After Payment Confirmed)"]
    D --> A
```

### C. Staff Attendance & Shift Flow

1. Staff member signs in (JWT authentication with `bcryptjs` password verification).
2. Waiters/Chefs/Receptionists check in for their shift (`POST /api/staff-attendance/check-in`), recording check-in time and status (`Online` / `On Shift`).
3. Managers/Admins can monitor live attendance in the Attendance dashboard.
4. A scheduled job (`services/autoCheckoutService.js`) automatically checks out active operational staff at **Midnight IST** if they forgot to check out.

### D. Mobile Waiter App Flow (`mobile/`)

1. **Splash Screen** (`SplashScreen`): Displays the Flavora Kitchen logo for ~2.2 seconds and automatically transitions.
2. **Onboarding** (`OnboardingScreen`): Shown when the user is not logged in; introduces key waiter workflows with **Skip** or **Get Started**.
3. **Authentication** (`LoginScreen`): Staff can sign in with email & password (with **Forgot Password** OTP flow) or tap **Continue as Guest** for read-only preview mode.
4. **Main Navigation** (`MainNavigationScreen`):
   - **Dashboard**: Shift status, live KPIs, and active order carousel.
   - **Tables**: Live floor status (`Available`, `Occupied`, `Billing`, `Cleaning`) and table order details.
   - **Orders**: Pending orders, active orders, item-level status, and payment confirmation.
   - **Alerts**: Real-time customer call / assistance notifications.
   - **Profile & Settings**: Staff shift check-in/out, avatar upload, ringtone preferences, and API connectivity check.

---

## 5. Backend API Modules (`backend/app.js`)

| Base Route | Purpose |
| :--- | :--- |
| `/api/auth` | Login, current user (`getMe`), profile update, forgot/reset password |
| `/api/menu` | List, create, update, delete menu items (auto-seeds 14 default dishes if empty) |
| `/api/upload` | Upload images/documents directly to Cloudinary |
| `/api/orders` | Place orders, update item/order status, cancellation requests, billing & payment |
| `/api/tables` | Table CRUD, QR codes, status updates (auto-seeds `T-01` to `T-12` if empty) |
| `/api/reservations` | Public & receptionist table bookings |
| `/api/receptionist` | Floor plan, table sessions, waitlist queue, table merge/move |
| `/api/staff` | Staff CRUD, employee IDs (`empId`), phone uniqueness checks |
| `/api/staff-attendance` | Staff check-in, check-out, attendance logs & reports |
| `/api/inventory` | Kitchen stock & ingredient tracking |
| `/api/coupons` | Discount codes & validation |
| `/api/settings` | Restaurant name, logo, operating hours, gallery, blogs, announcements |
| `/api/admin/payments` | Payment gateway configuration |
| `/api/reports` | Multi-branch sales & operational analytics |
| `/api/feedback` | Customer ratings & reviews |

---

## 6. Default Seeded Data & Accounts

When connected to a fresh database, the backend automatically seeds:
- **12 Tables:** `T-01` through `T-12` across Main Dining, Window Section, Family Lounge, and Patio Outdoor.
- **14 Menu Items:** Starters, Main Course, Biryani, Breads, Desserts, and Beverages.
- **1 Settings Document:** Default restaurant branding and operating hours.
- **6 Staff Accounts** (seeded by `authService.ensureDefaultUsersExist()`):
  - **Admin:** `admin@flavorakitchen.in`
  - **Managers:** `manager1@rms.com`, `manager2@rms.com`
  - **Waiter:** `waiter1@rms.com`
  - **Chef:** `chef1@rms.com`
  - **Receptionist:** `receptionist1@rms.com`

---

## 7. Running the Project Locally

### Backend (`backend/`)
Requires `backend/.env` with `MONGODB_URI`, `JWT_SECRET`, and `CLOUDINARY_*` keys.
```powershell
cd backend
npm install
npm run dev
```
Runs on `http://localhost:5000`.

### Frontend Web App (`frontend/`)
```powershell
cd frontend
npm install
npm run dev
```
Runs on `http://localhost:5173`.

### Mobile Waiter App (`mobile/`)
```powershell
cd mobile
flutter pub get
flutter run
```

### Receptionist Desktop App (`desktop/`)
```powershell
cd desktop
npm install
npm start
```
