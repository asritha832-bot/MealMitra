# MealMitra – Smart Food Waste Prevention, Monitoring and Management System

MealMitra helps **hostels, college canteens, and restaurants** reduce food waste by connecting daily menu planning, attendance or order tracking, demand estimation, preparation logs, waste tracking, safety verification, surplus redistribution, and delivery tracking in one web application.

---

## The Problem

Institutional kitchens and restaurants often prepare food using guesswork instead of structured records. This leads to:

- Over-preparation and daily unserved surplus
- Unmeasured plate waste and kitchen trim waste
- Missed opportunities to share eligible unserved surplus with verified NGOs within safe pickup windows
- Lack of clear data separating waste types and tracking whether redistributed food actually reached recipients

---

## Features (All 12 Modules Active)

### Roles & Security
- **Organisation Admin** — creates an organisation (`hostel`, `college_canteen`, or `restaurant`), manages settings and private kitchen staff invite codes, confirms demand plans, runs safety verification, lists surplus, and views analytics.
- **Kitchen Staff** — joins one organisation using an invite code and records menus, attendance/orders, preparation, monitoring, inventory, and waste.
- **NGO / Recipient** — signs up with status **`Pending verification`**, sets pickup capacity/food types/location/hours, and (once verified by a Platform Admin) accepts or rejects listings and confirms delivery.
- **Platform Admin** — cannot be chosen at signup (assigned only in the database). Oversees organisations and verifies/rejects NGOs.
- **Organisation separation** — enforced in PostgreSQL using Row-Level Security (RLS) and explicit `GRANT` / `REVOKE` statements, not just hidden menus.
- **Adaptive labels** — hostels and college canteens use *Attendance & Meal Registrations*; restaurants use *Orders & Sales*.

### Operational Modules
1. **Menu Management** — add, edit, delete, and filter menus by date and meal.
2. **Attendance and Orders** — record expected attendance, meals served, and events/holidays (hostels & canteens), or orders and sales (restaurants).
3. **Inventory** — track ingredients, units, minimum stock, expiry dates, Stock In / Stock Out ledger, low-stock and near-expiry alerts (blocks negative stock).
4. **Demand Prediction** — suggests meal/order counts from past saved data (same meal and weekday first, recent days weighted higher) and adjusts for expected attendance/orders and events/holidays. Shows plain-English reasons and confidence level, says when there is not enough data instead of inventing a number, and saves both the suggestion and the admin's confirmed number. Includes optional 30-day clearly labelled **Sample data** load/remove buttons for testing.
5. **Food Preparation** — log item, quantity prepared, unit, preparation time, and quantity served linked to date and meal menu (blocks negative numbers and `served > prepared`).
6. **Food Monitoring** — show prepared, served, and unserved quantities by date and meal (unit-safe), and log holding time, storage temperature, notes, and optional private photos.
7. **Waste Management** — track `unserved_surplus`, `plate_waste`, and `kitchen_waste` separately by weight (`kg`), auto-calculate unserved surplus (`prepared − served`) when units match (`kg` or `g`), allow corrections, and prevent double counting.
8. **Safety Verification** — manual admin checklist for **unserved surplus only** (never plate or kitchen waste), requiring all 6 checklist items and a future collect-by time before food can be marked **Passed**.
9. **Surplus Redistribution** — publish passed unserved surplus (cannot exceed available surplus or be listed twice), live countdown timer, verified NGOs only, atomic accept lock (two NGOs cannot accept the same food), and server-enforced expiry.
10. **Recipient Management** — NGOs edit capacity, accepted food types, location, and collection hours; Organisation Admins view verified NGOs and see listing suitability with reasons; only Platform Admins can verify.
11. **Delivery Tracking** — strict step lifecycle (`Listed → Accepted → Collected → Delivered`, plus `Rejected`, `Expired`, and `Cancelled`) with quantities, recipient, timestamps, and confirmation notes. Steps cannot be skipped.
12. **Analytics and Reports** — saved data only, unit-separated totals, redistributed food counting **only `Delivered`** batches, pickup success/failure counts, daily/weekly SVG charts, Predicted vs Actual table, date filter, sample data labels, and print view.

---

## Important Honest Notes

- **Demand Prediction method:** The current version uses a **weighted average** of similar past days (not machine learning yet). The service layer (`src/services/`) and `src/services/apiContract.ts` are kept separate so a future Python FastAPI + ML backend can be connected later.
- **Food safety disclaimer:** Safety checklists, monitoring logs, notes, and photos record **human observations only**. MealMitra **does not test food or prove that food is safe to eat**.
- **Sample data:** No sample numbers are shown as real results. When testing Demand Prediction, sample rows are explicitly tagged `is_sample = true` and labelled **Sample data**.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide Icons
- **Backend / Database / Auth / Storage:** Supabase (PostgreSQL with Row-Level Security, Auth, Private Storage bucket `mealmitra-files`)
- **Hosting:** Vercel (SPA routing configured in `vercel.json`)
- **Future planned backend:** Python FastAPI + ML (not included yet)

---

## Setup Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create a Supabase project** at https://supabase.com and copy your **Project URL** and **anon / publishable public key** (never use the secret `service_role` key in the frontend).

3. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your two values:
   ```env
   VITE_SUPABASE_URL=your-project-url
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```

4. **Run the SQL files in order** inside **Supabase Dashboard → SQL Editor → New query**:
   1. `supabase/schema.sql`
   2. `supabase/002_menus_attendance_orders.sql`
   3. `supabase/003_demand_predictions.sql`
   4. `supabase/004_food_prep_waste.sql`
   5. `supabase/005_safety_redistribution.sql`
   6. `supabase/006_delivery_tracking.sql`
   7. `supabase/007_inventory.sql`
   8. `supabase/008_food_monitoring.sql`
   9. `supabase/009_recipient_management.sql`

5. **Run the app locally:**
   ```bash
   npm run dev
   ```

6. **Assign a Platform Admin (database only):**
   Sign up normally in the app first, then run in **Supabase → SQL Editor**:
   ```sql
   UPDATE public.profiles
   SET role = 'platform_admin',
       organization_id = NULL,
       verification_status = 'not_applicable'
   WHERE LOWER(email) = LOWER('your-admin-email@example.com');
   ```

7. **Deploy to Vercel (optional):**
   Import this repository in Vercel, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Project Settings → Environment Variables**, and deploy. `vercel.json` ensures refreshing any route works cleanly. After deploying, add your live Vercel URL to **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).
