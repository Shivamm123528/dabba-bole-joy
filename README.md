# Dabba Bole Joy

A responsive Streamlit lunch-ordering app for Joy’s home kitchen in Powai. The R2 logo and North and South thali photos are bundled with the app. Customers see both menus and prices before signing in.

## Run the demo

From the project directory, use Python 3.12:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
streamlit run app.py
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Running with no Supabase settings opens the demo with a sample delivery address. Demo orders stay in the current page session. No payment or delivery takes place.

## Connect Supabase

1. Create a Supabase project. Open **SQL Editor**, paste the contents of [supabase/schema.sql](supabase/schema.sql), and run it. It creates customer profiles, orders, feedback, per-user access policies and the preorder function.
2. In **Authentication → Sign In / Providers**, enable **Email**. Customers create an account using an email and password. When email confirmation is enabled, they confirm the message and return to the app to sign in. Set the authentication **Site URL** to your deployed app and configure email delivery in your project.
3. Copy your project URL and **publishable key** from Supabase. For local development copy `.streamlit/secrets.toml.example` to `.streamlit/secrets.toml`, replace the values, then restart Streamlit. Use a publishable key or a legacy anon key. The frontend receives this key. Keep service-role keys out of this app.
4. Configure live address lookup. Enable **Routes API** in a Google Maps Platform project with billing enabled. Restrict the API key to Routes API. In Supabase **Edge Functions → Secrets**, set `GOOGLE_ROUTES_API_KEY` and `KITCHEN_ADDRESS` (Joy’s full dispatch address with PIN code). The function reads Supabase’s built-in URL, anon key and service-role key on the server.
5. In Supabase **Edge Functions**, create a function named `delivery-quote`, paste [its complete source](supabase/functions/delivery-quote/index.ts) and deploy it. Disable the gateway’s legacy JWT verification for this function if using asymmetric signing keys. The function always verifies the customer’s bearer token with Supabase Auth. With the Supabase CLI, the equivalent command from the project root is `supabase functions deploy delivery-quote --project-ref YOUR_PROJECT_REF --no-verify-jwt`. For an existing installation with working address lookup, rerun the included SQL before upgrading the frontend. This pricing update does not change the delivery-quote function.
6. Place a trial preorder. Check **Table Editor → joy_profiles** for the customer name, phone, address and delivery distance. Check **joy_orders** for each order’s schedule, extras, price breakdown and contact snapshot. Email addresses are managed by Supabase Auth under **Authentication → Users**. Customers see only their own records. Joy can review all orders in the project dashboard.

## GitHub and Streamlit Community Cloud

Extract the ZIP on your computer. Create a GitHub repository, choose **Add file → Upload files**, then upload the extracted contents. Keep `app.py`, `requirements.txt`, and `README.md` at the root next to the `frontend/`, `supabase/`, and `.streamlit/` folders. Keep the folder structure when uploading. Commit the files to the `main` branch.

1. Open [Streamlit Community Cloud](https://share.streamlit.io/) and create an app from the repository. Select branch `main`, entry file `app.py`, and Python 3.12.
2. In the app's advanced settings, paste both values from the secrets example into **Secrets**. For a demo without real customers, leave both keys out.
3. Deploy. Set the live URL in Supabase Auth. Test registration and email confirmation, then place one order and check the saved details.

## Ordering rules

| Plan | Calendar days | Per lunch | Base total | Savings vs daily orders |
| --- | ---: | ---: | ---: | ---: |
| Daily | 1 | ₹159 | ₹159 | — |
| Weekly | 7 | ₹151 | ₹1,057 | 5% off, ₹56 saved |
| Monthly | 30 | ₹143 | ₹4,290 | 10% off, ₹480 saved |

The discount is applied to the daily meal price and rounded to the nearest rupee per lunch before multiplying by the number of lunches. Extras and delivery are separate.

Customers choose a first delivery date and an available half-hour slot between noon and 2 pm, India time. Subscriptions cover consecutive calendar days, including weekends and holidays, and allow a different thali each day. Selected extras, address and time slot apply to every delivery in that order. The customer enters a delivery address and chooses **Check delivery fee**. Live checkout uses a driving route from the configured kitchen and shows the fee before confirmation. Each quote belongs to the customer and address, and expires after 30 minutes. Changing the address requires a fresh quote. Demo mode supports the bundled sample address with a ₹0 sample fee. Delivery is free up to 3 km and ₹40 per additional km, prorated to the nearest tenth of a kilometre per delivery. A daily South thali, one curd and a 4 km delivery total ₹214.

Checkout saves a preorder. Collection of payment is separate. The backend calculates the totals and saves the profile and order together. Retrying a submission with the same request ID returns the same order. The demo and hosted app use the same frontend in `frontend/`. To change prices, update the displayed catalogue in `frontend/app.js` and the matching prices in `supabase/schema.sql`; run the updated SQL before publishing the new menu.

## Contacts Plus

Customers can see Joy’s placeholder contact details and send a suggestion, comment or feedback without signing in. Live submissions are stored in **Supabase → Table Editor → joy_feedback**. No email is sent to the dummy Gmail address. In demo mode, feedback is stored only in the current browser tab’s session storage.

## Updating an existing deployment

Run the entire updated `supabase/schema.sql` in your existing Supabase project before uploading the new app files. It preserves earlier orders and their original prices and schedules. The new client uses the updated preorder function and the feedback function. Upload the extracted ZIP contents to the repository root with the same folder structure. Your existing Streamlit secrets and working address-lookup configuration can be reused.

## Setup references

- [Streamlit deployment](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/deploy)
- [Supabase email authentication](https://supabase.com/docs/guides/auth/passwords)
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security)

Bundled DM Sans and DM Serif Text licenses are under `frontend/assets/`. The logo and food photographs are illustrative assets from the Dabba Bole Joy case project.
