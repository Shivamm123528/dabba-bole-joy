"use strict";
const $ = (s) => document.querySelector(s);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n) => "₹" + Number(n).toLocaleString("en-IN");
const meals = {
  north: {
    name: "North thali",
    img: "assets/north.webp",
    desc: "Three folded chapatis, plain rice, yellow dal fry and dry aloo gobi.",
    qty: "3 chapatis · 125 g rice · 150 ml dal · 100 g sabzi",
  },
  south: {
    name: "South thali",
    img: "assets/south.webp",
    desc: "Steamed rice, vegetable sambar and beans-and-carrot poriyal.",
    qty: "250 g rice · 200 ml sambar · 100 g poriyal",
  },
};
const plans = {
  daily: { name: "Daily", days: 1, rate: 159, discount: 0 },
  weekly: { name: "Weekly", days: 7, rate: 151, discount: 5 },
  monthly: { name: "Monthly", days: 30, rate: 143, discount: 10 },
};
const extras = {
  chapati: ["Chapati", "1 piece", 8],
  rice: ["Plain rice", "100 g", 12],
  dal: ["Yellow dal fry", "100 ml", 18],
  sambar: ["Vegetable sambar", "100 ml", 15],
  aloo: ["Aloo gobi", "75 g", 20],
  poriyal: ["Beans & carrot poriyal", "75 g", 20],
  curd: ["Curd", "100 g", 15],
  salad: ["Cucumber & onion salad", "1 side", 10],
  pickle: ["Mango pickle", "5 g", 5],
  sweet: ["Gulab jamun", "1 piece", 12],
};
const slots = {
  "12:00": "12:00–12:30 pm",
  "12:30": "12:30–1:00 pm",
  "13:00": "1:00–1:30 pm",
  "13:30": "1:30–2:00 pm",
};
const options = (items, current) =>
  Object.entries(items)
    .map(
      ([k, v]) =>
        '<option value="' +
        k +
        '" ' +
        (k === current ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>",
    )
    .join("");
const todayIST = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const timeIST = () =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function planSaving(p) {
  return p.days * (plans.daily.rate - p.rate);
}
function firstDate() {
  let d = todayIST();
  if (timeIST() >= "13:30") d = addDays(d, 1);
  return d;
}
function dayLabel(d) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
  }).format(new Date(d + "T12:00:00Z"));
}
function availableSlots(date) {
  return Object.fromEntries(
    Object.entries(slots).filter(([k]) => date !== todayIST() || k > timeIST()),
  );
}
const state = {
  page: "menu",
  meal: "north",
  plan: "daily",
  start: firstDate(),
  slot: null,
  perDay: {},
  extras: {},
  contact: { name: "", phone: "", address: "" },
  quote: null,
  quoteMessage: "",
  orders: [],
  demoOrders: [],
  session: null,
  busy: false,
  authMode: "signin",
  pending: null,
  ordersMessage: "",
  feedback: { kind: "Suggestion", message: "", request: null, sending: false, status: "" },
};
state.slot = Object.keys(availableSlots(state.start))[0];
let config = { url: "", key: "" },
  initialized = false,
  viewVersion = 0;
const live = () => Boolean(config.url && config.key);
const storageKey = () => "joy-session:" + config.url;
function getSession() {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey()) || "null");
  } catch {
    return null;
  }
}
function setSession(x) {
  state.session = x;
  try {
    x
      ? sessionStorage.setItem(storageKey(), JSON.stringify(x))
      : sessionStorage.removeItem(storageKey());
  } catch {}
}
function schedule() {
  return Array.from({ length: plans[state.plan].days }, (_, index) => {
    const date = addDays(state.start, index);
    return { date, meal: state.perDay[date] || state.meal };
  });
}
function totals() {
  const p = plans[state.plan],
    base = p.days * p.rate,
    extra =
      p.days *
      Object.entries(state.extras).reduce(
        (n, [k, v]) => n + extras[k][2] * v,
        0,
      ),
    fee =
      state.quote ? p.days * state.quote.fee : null;
  return { base, extra, fee, total: fee === null ? null : base + extra + fee };
}
let pendingResize = false;
function post(type, info = {}) {
  if (window.parent !== window)
    window.parent.postMessage({ isStreamlitMessage: true, type, ...info }, "*");
}
function resize() {
  if (pendingResize) return;
  pendingResize = true;
  requestAnimationFrame(() => {
    pendingResize = false;
    post("streamlit:setFrameHeight", {
      height:
        Math.ceil(
          document.querySelector(".shell").getBoundingClientRect().height,
        ) + 8,
    });
  });
}
new ResizeObserver(resize).observe(document.querySelector(".shell"));
function go(page) {
  state.page = page;
  viewVersion++;
  render();
  if (window.parent !== window) {
    try {
      window.frameElement?.scrollIntoView({ block: "start" });
    } catch {}
  }
  window.scrollTo(0, 0);
}
function toast(t) {
  $("#notice").textContent = t;
  setTimeout(() => {
    if ($("#notice").textContent === t) $("#notice").textContent = "";
  }, 4300);
}
function selection(k) {
  const p = plans[k];
  const total = money(p.days * p.rate);
  return `<option value="${k}" ${state.plan === k ? "selected" : ""}>${p.name} · ${total} for ${p.days} ${p.days === 1 ? "day" : "days"}</option>`;
}
function menu() {
  const plan = plans[state.plan];
  return `<section class="hero"><div class="heroCopy"><img class="heroLogo" src="assets/logo.webp" alt="Dabba Bole Joy"><h1>Choose your lunch</h1><form id="addressForm" class="addressBar"><label class="field" for="address">Delivery address<input id="address" autocomplete="street-address" minlength="5" maxlength="350" required placeholder="Building, street, locality and PIN code" value="${esc(state.contact.address)}"></label><button class="primary" type="button" data-act="quote">Check delivery fee</button><small id="quoteStatus" role="status">${esc(state.quoteMessage)}</small></form></div></section><div class="svc"><span><strong>Delivery</strong> 12–2 pm</span><span><strong>Free</strong> within 3 km</span><span>₹40 per extra km</span>${live() ? "" : '<span class="mode">Demo kitchen · sample orders</span>'}</div><section id="menu"><div class="menuhead"><div><h2>On the menu</h2><p>Every box comes with cucumber, onion, lemon, mango pickle and a gulab jamun.</p></div><select aria-label="Display plan prices" id="menuPlan" class="planpick">${Object.keys(plans).map(selection).join("")}</select></div><div class="cards">${Object.entries(
    meals,
  )
    .map(
      ([k, m]) =>
        `<article class="card"><div class="photo"><img src="${m.img}" alt="${esc(m.desc)}"><span class="tag">VEG</span><span class="cost">${plan.discount ? `<s>${money(plans.daily.rate)}</s> ` : ""}${money(plan.rate)}<small> / lunch</small></span></div><div class="cardContent"><div class="titleprice"><h3>${m.name}</h3></div><p>${m.desc}</p><div class="flex"><button class="primary" data-act="choose" data-k="${k}">Choose ${m.name} →</button><button class="textBtn" data-act="portions" data-k="${k}">Portions</button></div></div></article>`,
    )
    .join(
      "",
    )}</div></section><section class="plans"><h2 class="sectiontitle">Lunch plans</h2><p>One lunch every calendar day, including weekends and holidays.</p><div class="planGrid">${Object.values(
    plans,
  )
    .map(
      (p) =>
        `<div class="planTile"><strong>${p.name}</strong>
          <span>${p.days} lunch${p.days === 1 ? "" : "es"} · ${money(p.rate * p.days)} total</span>
          <span>${p.discount ? `<s>${money(plans.daily.rate)}</s> ` : ""}${money(p.rate)} per lunch</span>
          ${p.discount ? `<b class="planSaving">${p.discount}% off · Save ${money(planSaving(p))}</b>` : ""}</div>`,
    )
    .join("")}</div></section>`;
}
function checkout() {
  let p = plans[state.plan],
    m = meals[state.meal],
    sc = schedule();
  return `<div class="pageHead"><button class="back" data-act="menu">← Back to menu</button><h1 class="pageTitle">Build your dabba</h1></div><div class="checkoutGrid"><section><div class="panel"><div class="flex"><div><p class="eyebrow">YOUR SELECTION</p><h2>${m.name}</h2></div><img class="mealThumb" src="${m.img}" alt="${m.name}"></div><div class="formgrid"><label class="field">Plan<select id="plan">${Object.keys(plans).map(selection).join("")}</select></label><label class="field">First delivery<input id="start" type="date" min="${firstDate()}" value="${state.start}"></label><label class="field wide">Delivery time (IST)<select id="slot">${options(availableSlots(state.start), state.slot)}</select></label></div>${p.days > 1 ? `<details><summary>Choose thali for all ${p.days} consecutive days (weekends and holidays included)</summary><div class="schedule">${sc.map((r) => `<label class="lineRow">${dayLabel(r.date)}<select aria-label="Thali for ${r.date}" data-day="${r.date}">${options({ north: "North thali", south: "South thali" }, r.meal)}</select></label>`).join("")}</div></details>` : ""}</div><div class="panel"><h2>Extras for your lunch</h2><p class="dim">${p.days > 1 ? "Selected extras repeat on every lunch in this plan." : "Choose as many extra portions as you need, up to 9 of each."}</p>${Object.entries(
    extras,
  )
    .map(
      ([k, [name, unit, price]]) =>
        `<div class="extra"><div><strong>${name}</strong><small>${unit} · ${money(price)}</small></div><div class="qty"><button data-act="qty" data-k="${k}" data-n="-1" aria-label="Remove one ${name}">−</button><output id="qty-${k}">${state.extras[k] || 0}</output><button data-act="qty" data-k="${k}" data-n="1" aria-label="Add one ${name}">+</button></div></div>`,
    )
    .join(
      "",
    )}</div><div class="panel" id="deliver"><h2>Delivery details</h2>${!live() ? '<p class="help">Try checkout with the sample address. Demo orders last only while this page is open.</p>' : ""}<form id="contactForm" class="formgrid"><label class="field">Customer name<input id="name" autocomplete="name" required maxlength="80" value="${esc(state.contact.name)}"></label><label class="field">Mobile number<input id="phone" type="tel" autocomplete="tel-national" pattern="[0-9]{10}" maxlength="10" required value="${esc(state.contact.phone)}"></label><label class="field wide">Delivery address<textarea id="address" autocomplete="street-address" minlength="5" maxlength="350" required>${esc(state.contact.address)}</textarea></label><div class="field wide"><button type="button" class="secondary" data-act="quote">Check delivery fee</button><small role="status" id="quoteStatus">${esc(state.quoteMessage)}</small></div></form>${live() ? '<p class="privacy">Confirming saves your contact and delivery details to your account so Joy can fulfil the order.</p>' : ""}</div></section><aside id="receipt" class="receipt"></aside></div>`;
}
function contactsPage() {
  const f = state.feedback;
  const kinds = { Suggestion: "Suggestion", Comment: "Comment", Feedback: "Feedback" };
  return `<div class="pageHead"><button class="back" data-act="menu">← Back to menu</button><h1 class="pageTitle">Contacts Plus</h1></div>
    <div class="contactsGrid"><section class="panel"><h2>Joy</h2>
      <p class="dim">Demo contact details</p>
      <dl class="contactList"><dt>Phone</dt><dd>9999999999</dd>
      <dt>Email</dt><dd>dummyjoyemail@gmail.com</dd>
      <dt>Address</dt><dd>Flat 1, Sample Building, Demo Lane, Powai, Mumbai 400076</dd></dl></section>
    <section class="panel"><h2>Share a message</h2>
      <p>${live() ? "Send Joy a suggestion, comment or feedback." : "Demo mode saves your message in this browser tab only."}</p>
      <form id="feedbackForm"><fieldset ${f.sending ? "disabled" : ""}><label class="field">Type of message
      <select name="kind">${options(kinds, f.kind)}</select></label>
      <label class="field">Your message<textarea name="message" rows="5" maxlength="2000" required>${esc(f.message)}</textarea></label>
      <button class="primary" type="submit">${f.sending ? "Saving…" : live() ? "Send to Joy" : "Save demo feedback"}</button></fieldset>
      <p id="feedbackStatus" role="status" aria-live="polite">${esc(f.status)}</p></form></section></div>`;
}

async function submitFeedback(event) {
  event.preventDefault();
  const f = state.feedback;
  if (f.sending) return;
  const form = event.target;
  const message = form.elements.message.value.trim();
  if (!message) {
    $("#feedbackStatus").textContent = "Please enter a message.";
    form.elements.message.focus();
    return;
  }
  const kind = form.elements.kind.value;
  if (f.kind !== kind || f.message.trim() !== message) f.request = null;
  f.kind = kind;
  f.message = message;
  f.request ??= crypto.randomUUID();
  f.sending = true;
  f.status = "";
  render();
  try {
    if (live()) {
      await api("/rest/v1/rpc/joy_submit_feedback", {
        method: "POST",
        token: state.session ? await token() : undefined,
        body: { p_request: f.request, p_kind: kind, p_message: message },
      });
      f.status = "Thank you. Your message has been saved for Joy.";
    } else {
      const key = "joy-demo-feedback";
      const messages = JSON.parse(sessionStorage.getItem(key) || "[]");
      messages.push({ kind, message, created_at: new Date().toISOString() });
      sessionStorage.setItem(key, JSON.stringify(messages));
      f.status = "Demo feedback saved in this tab.";
    }
    f.message = "";
    f.request = null;
  } catch (error) {
    f.status = errText(error);
  } finally {
    f.sending = false;
    if (state.page === "contacts") render();
  }
}
function receipt() {
  const p = plans[state.plan],
    t = totals();
  $("#receipt").innerHTML =
    `<p class="eyebrow" style="color:var(--gold)">YOUR ORDER</p><h2>${p.name} lunch plan</h2><small>${p.days} lunch${p.days > 1 ? "es" : ""} · First delivery ${dayLabel(state.start)}</small><div style="margin-top:16px" class="lineRow"><span>Lunches (${p.days} × ${money(p.rate)})</span><b>${money(t.base)}</b></div>${p.discount ? `<p class="orderSaving">${p.discount}% off · You save ${money(planSaving(p))} on lunches compared with daily orders.</p>` : ""}<div class="lineRow"><span>Extras for ${p.days} delivery day${p.days > 1 ? "s" : ""}</span><b>${money(t.extra)}</b></div><div class="lineRow"><span>Delivery for the plan</span><b>${t.fee === null ? "Awaiting address check" : money(t.fee)}</b></div><div class="lineRow total">Total<strong>${t.total === null ? "—" : money(t.total)}</strong></div><button class="primary" data-act="confirm" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : live() ? (state.session ? "Confirm preorder" : "Sign in to preorder") : "Place demo order"}</button><p class="dim"> ${live() ? "Preorder only. No online payment is taken." : "Demo only. No delivery or payment."}</p><div id="checkoutMsg" role="alert"></div>`;
}
let revealObserver;
function render() {
  if (!initialized) return;
  $("#signBtn").textContent = state.session ? "Account" : "Sign in";
  $("#navMenu").classList.toggle("on", ["menu", "checkout"].includes(state.page));
  $("#navContacts").classList.toggle("on", state.page === "contacts");
  $("#navOrders").classList.toggle("on", state.page === "orders");
  $("#main").innerHTML =
    state.page === "menu"
      ? menu()
      : state.page === "checkout"
        ? checkout()
        : state.page === "contacts" ? contactsPage() : ordersPage();
  if (state.page === "checkout") receipt();
  if ("IntersectionObserver" in window) {
    revealObserver?.disconnect();
    revealObserver = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          observer.unobserve(entry.target);
        }
      }
    });
    document.querySelectorAll(".card,.planTile").forEach((element) => revealObserver.observe(element));
  }
  resize();
}
function dialog(title, body) {
  $("#dialogContent").innerHTML =
    '<div class="headrow"><h2 id="dialogTitle">' +
    esc(title) +
    '</h2><button class="icon" data-act="close" aria-label="Close">×</button></div>' +
    body;
  if (!$("#modal").open) $("#modal").showModal();
}
const errText = (e) => e?.message || "Please try again.";
async function api(path, { method = "GET", body, token, prefer } = {}) {
  const headers = { apikey: config.key, "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (prefer) headers.Prefer = prefer;
  let r;
  try {
    r = await fetch(config.url + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw Error("Connection interrupted. Please try again.");
  }
  const raw = await r.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  if (!r.ok)
    throw Error(
      data?.error_description ||
        data?.msg ||
        data?.message ||
        "The request could not be completed.",
    );
  return data;
}
let refreshing = null;
async function token() {
  let s = state.session;
  if (!s) throw Error("Please sign in.");
  if (Date.now() / 1000 < s.expires_at - 45) return s.access_token;
  if (!refreshing)
    refreshing = api("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: s.refresh_token },
    })
      .then((x) => {
        setSession(x);
        return x.access_token;
      })
      .finally(() => (refreshing = null));
  return refreshing;
}
async function loadProfile() {
  const rows = await api(
    "/rest/v1/joy_profiles?select=name,phone,address&limit=1",
    { token: await token() },
  );
  if (rows?.[0] && !state.contact.address) state.contact = rows[0];
}
function auth() {
  if (state.session) {
    dialog(
      "Your account",
      `<p>${esc(state.session.user.email)}</p><p class="dim">Your delivery profile is saved when you confirm a preorder.</p><button class="primary" data-act="orders">View my orders</button><button class="textBtn" data-act="logout">Sign out</button>`,
    );
    return;
  }
  if (!live()) {
    dialog(
      "Demo kitchen",
      '<p>Browse the menu and try a sample order. Customer sign-in becomes available when the kitchen connects Supabase.</p><button class="primary" data-act="close">Continue browsing</button>',
    );
    return;
  }
  const create = state.authMode === "signup";
  dialog(
    create ? "Create your account" : "Welcome back",
    `<form id="authForm"><label class="field">Email<input id="email" type="email" autocomplete="email" required></label><label class="field">Password<input id="password" type="password" autocomplete="${create ? "new-password" : "current-password"}" ${create ? 'minlength="8"' : ""} required></label><p id="authMsg" role="alert"></p><button class="primary">${create ? "Create account" : "Sign in"}</button></form><button class="textBtn" data-act="switchAuth">${create ? "Already registered? Sign in" : "New here? Create an account"}</button>`,
  );
}
async function authenticate(e) {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  btn.disabled = true;
  try {
    const create = state.authMode === "signup";
    const data = await api(
      create ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password",
      {
        method: "POST",
        body: {
          email: $("#email").value.trim(),
          password: $("#password").value,
        },
      },
    );
    if (!data.access_token) {
      dialog(
        "Check your email",
        '<p>Confirm your account using the email, then return here to sign in.</p><button class="primary" data-act="signin">Go to sign in</button>',
      );
      return;
    }
    setSession(data);
    $("#modal").close();
    let msg = "Signed in.";
    try {
      await loadProfile();
    } catch {
      msg = "Signed in. Your delivery profile could not be loaded.";
    }
    render();
    toast(msg);
    if (state.page === "orders") await showOrders();
  } catch (e) {
    $("#authMsg").className = "error";
    $("#authMsg").textContent = errText(e);
  } finally {
    btn.disabled = false;
  }
}
async function showOrders() {
  if ($("#modal").open) $("#modal").close();
  state.ordersMessage = "";
  if (!live()) {
    state.orders = state.demoOrders;
    go("orders");
    return;
  }
  if (!state.session) {
    state.orders = [];
    go("orders");
    return;
  }
  state.orders = [];
  state.ordersMessage = "Loading your orders…";
  go("orders");
  const v = viewVersion;
  try {
    const rows = await api(
      "/rest/v1/joy_orders?select=id,plan,schedule,slot,extras,base_rupees,extras_rupees,delivery_rupees,total_rupees,created_at&order=created_at.desc",
      { token: await token() },
    );
    if (v === viewVersion) {
      state.orders = rows;
      state.ordersMessage = "";
      render();
    }
  } catch (e) {
    if (v === viewVersion) {
      state.ordersMessage = errText(e);
      render();
    }
  }
}
function ordersPage() {
  return `<div class="pageHead"><button class="back" data-act="menu">← Back to menu</button><h1 class="pageTitle">My orders</h1></div>${state.ordersMessage ? '<p class="help">' + esc(state.ordersMessage) + "</p>" : ""}${!live() && state.orders.length ? '<p class="help">Sample orders for this demo session.</p>' : ""}${
    state.orders.length
      ? state.orders
          .map(
            (o) =>
              `<article class="orderCard"><div class="flex"><h2>${esc(plans[o.plan]?.name)} plan</h2><span class="totalValue">${money(o.total_rupees)}</span></div><p>${o.schedule.length} lunch${o.schedule.length > 1 ? "es" : ""} · ${dayLabel(o.schedule[0].date)} · ${esc(slots[o.slot])}</p><details><summary>Order details</summary>${o.schedule.map((d) => '<div class="lineRow"><span>' + dayLabel(d.date) + "</span><strong>" + esc(meals[d.meal].name) + "</strong></div>").join("")}<p class="dim">Extras per lunch: ${
                Object.entries(o.extras)
                  .map(([k, n]) => esc(extras[k][0]) + " × " + n)
                  .join(", ") || "None"
              }. Delivery total: ${money(o.delivery_rupees)}.</p><small>Reference: ${esc(o.id)}</small></details></article>`,
          )
          .join("")
      : state.ordersMessage
        ? ""
        : `<div class="panel empty"><h2>${live() && !state.session ? "Sign in to see your lunches" : "Your first dabba is waiting"}</h2><p>${live() && !state.session ? "Your preorders appear here after you sign in." : "Choose a thali from the menu to start an order."}</p><button class="primary" data-act="${live() && !state.session ? "signin" : "menu"}">${live() && !state.session ? "Sign in" : "Browse the menu"}</button></div>`
  }`;
}
function requestStorageKey() {
  return "joy-request:" + config.url + ":" + (state.session?.user.id || "demo");
}
async function rememberRequest(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  let previous = state.pending;
  try {
    previous =
      JSON.parse(sessionStorage.getItem(requestStorageKey())) || previous;
  } catch {}
  if (!previous || previous.fingerprint !== fingerprint)
    previous = { fingerprint, id: crypto.randomUUID() };
  state.pending = previous;
  // A retry can reuse the identifier without storing contact details in browser storage.
  try {
    sessionStorage.setItem(requestStorageKey(), JSON.stringify(previous));
  } catch {}
  return previous.id;
}
async function checkDelivery(button) {
  const address = state.contact.address.trim();
  if (!$("#address").reportValidity()) return;
  if (live() && !state.session) {
    state.authMode = "signin";
    auth();
    return;
  }
  const userId = state.session?.user.id;
  button.disabled = true;
  state.quote = null;
  state.quoteMessage = "Checking delivery…";
  $("#quoteStatus").textContent = state.quoteMessage;
  if ($("#receipt")) receipt();
  try {
    let quote;
    if (live()) {
      quote = await api("/functions/v1/delivery-quote", {
        method: "POST", token: await token(), body: { address },
      });
    } else {
      if (address !== "Sample pickup point, Powai")
        throw Error("For the demo, use “Sample pickup point, Powai”.");
      quote = { id: "demo", fee: 0 };
    }
    if (state.contact.address.trim() !== address || state.session?.user.id !== userId) return;
    state.quote = { ...quote, address };
    state.quoteMessage = (live() ? "Delivery" : "Sample delivery") + " · " + money(quote.fee) + " per lunch.";
  } catch (error) {
    if (state.contact.address.trim() === address) state.quoteMessage = errText(error);
  } finally {
    button.disabled = false;
    if ($("#quoteStatus")) $("#quoteStatus").textContent = state.quoteMessage;
    if ($("#receipt")) receipt();
  }
}

async function confirmOrder() {
  if (state.busy) return;
  if (live() && !state.session) {
    state.authMode = "signin";
    auth();
    return;
  }
  if (!$("#contactForm").reportValidity()) return;
  if (!state.quote || state.quote.address !== state.contact.address.trim()) {
    $("#address").focus();
    toast("Check the delivery fee before confirming.");
    return;
  }
  const contact = { ...state.contact, address: state.quote.address, quote_id: state.quote.id };
  if (!contact.name.trim() || contact.address.trim().length < 5) {
    toast("Enter a name and delivery address.");
    return;
  }
  if (
    !Object.keys(availableSlots(state.start)).includes(state.slot) ||
    state.start < todayIST()
  ) {
    toast("Choose an upcoming delivery slot.");
    return;
  }
  const payload = {
    p_plan: state.plan,
    p_schedule: schedule(),
    p_slot: state.slot,
    p_extras: { ...state.extras },
    p_contact: contact,
  };
  state.busy = true;
  receipt();
  try {
    const id = await rememberRequest(payload);
    let o;
    if (live()) {
      const response = await api("/rest/v1/rpc/joy_preorder_v2", {
        method: "POST",
        token: await token(),
        body: { ...payload, p_request: id },
      });
      o = Array.isArray(response) ? response[0] : response;
      if (!o?.id) throw Error("Could not confirm the order. Please retry.");
    } else {
      const t = totals();
      o = {
        id,
        plan: state.plan,
        schedule: payload.p_schedule,
        slot: state.slot,
        extras: payload.p_extras,
        total_rupees: t.total,
        delivery_rupees: t.fee,
      };
      state.demoOrders.unshift(o);
    }
    try {
      sessionStorage.removeItem(requestStorageKey());
    } catch {}
    state.pending = null;
    state.extras = {};
    state.perDay = {};
    await showOrders();
    toast(live() ? "Preorder saved." : "Demo order created.");
  } catch (e) {
    const msg = $("#checkoutMsg");
    if (msg) msg.textContent = errText(e);
  } finally {
    state.busy = false;
    const b = $('[data-act="confirm"]');
    if (b) {
      b.disabled = false;
      b.textContent = live() ? "Confirm preorder" : "Place demo order";
    }
  }
}
function resetSlot() {
  const a = availableSlots(state.start);
  if (!a[state.slot]) state.slot = Object.keys(a)[0];
}
document.addEventListener("click", async (e) => {
  let el = e.target.closest("[data-act]"),
    a = el?.dataset.act,
    k = el?.dataset.k;
  if (!a) return;
  switch (a) {
    case "browse":
      $("#menu").scrollIntoView({ behavior: "smooth", block: "start" });
      try {
        const frame = window.frameElement;
        if (frame)
          window.parent.scrollTo({
            top:
              frame.getBoundingClientRect().top +
              window.parent.scrollY +
              $("#menu").offsetTop,
            behavior: "smooth",
          });
      } catch {}
      break;
    case "menu":
      if ($("#modal").open) $("#modal").close();
      go("menu");
      break;
    case "choose":
      state.meal = k;
      state.perDay = {};
      go("checkout");
      break;
    case "portions":
      dialog(
        meals[k].name,
        `<img style="width:100%;border-radius:9px" src="${meals[k].img}" alt="${meals[k].name}"><p>${meals[k].qty}</p><p class="dim">Cucumber, onion, ¼ lemon, 5 g pickle and one gulab jamun included.</p><button class="primary" data-act="pickFromInfo" data-k="${k}">Choose this thali · ${money(plans[state.plan].rate)}</button>`,
      );
      break;
    case "pickFromInfo":
      $("#modal").close();
      state.meal = k;
      state.perDay = {};
      go("checkout");
      break;
    case "qty": {
      let n = Math.max(
        0,
        Math.min(9, (state.extras[k] || 0) + Number(el.dataset.n)),
      );
      if (n) state.extras[k] = n;
      else delete state.extras[k];
      $("#qty-" + k).textContent = n;
      receipt();
      break;
    }
    case "quote":
      await checkDelivery(el);
      break;
    case "confirm":
      await confirmOrder();
      break;
    case "close":
      $("#modal").close();
      break;
    case "signin":
      state.authMode = "signin";
      auth();
      break;
    case "switchAuth":
      state.authMode = state.authMode === "signin" ? "signup" : "signin";
      auth();
      break;
    case "orders":
      await showOrders();
      break;
    case "logout": {
      try {
        await api("/auth/v1/logout", { method: "POST", token: await token() });
      } catch {}
      state.quote = null;
      state.quoteMessage = "";
      setSession(null);
      state.contact = { name: "", phone: "", address: "" };
      state.orders = [];
      state.pending = null;
      $("#modal").close();
      go("menu");
      break;
    }
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "addressForm") {
    e.preventDefault();
    checkDelivery(e.target.querySelector("button"));
  } else if (e.target.id === "authForm") authenticate(e);
  else if (e.target.id === "feedbackForm") submitFeedback(e);
  else if (e.target.id === "contactForm") e.preventDefault();
});
document.addEventListener("input", (e) => {
  if (e.target.form?.id === "feedbackForm" && ["kind", "message"].includes(e.target.name)) {
    state.feedback[e.target.name] = e.target.value;
    state.feedback.status = "";
    state.feedback.request = null;
    $("#feedbackStatus").textContent = "";
  }
  if (["name", "phone", "address"].includes(e.target.id)) {
    state.contact[e.target.id] = e.target.value;
    if (e.target.id === "address") {
      state.quote = null;
      state.quoteMessage = "";
      $("#quoteStatus").textContent = "";
      if ($("#receipt")) receipt();
    }
  }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (["plan", "menuPlan"].includes(t.id)) {
    state.plan = t.value;
    render();
  }
  if (t.id === "start") {
    if (!t.value || t.value < firstDate()) {
      toast("Choose an upcoming delivery date.");
      t.value = state.start;
      return;
    }
    state.start = t.value;
    state.perDay = {};
    resetSlot();
    render();
  }
  if (t.id === "slot") state.slot = t.value;
  if (t.dataset.day) state.perDay[t.dataset.day] = t.value;
});
$("#signBtn").onclick = () => {
  state.authMode = "signin";
  auth();
};
$("#navMenu").onclick = () => go("menu");
$("#navOrders").onclick = showOrders;
$("#navContacts").onclick = () => go("contacts");
$(".brand").onclick = (e) => {
  e.preventDefault();
  go("menu");
};
async function init(url = "", key = "") {
  if (initialized) return;
  initialized = true;
  config = { url, key };
  if (live()) setSession(getSession());
  else
    state.contact = {
      name: "Demo customer",
      phone: "9000000000",
      address: "Sample pickup point, Powai",
    };
  render();
  if (live() && state.session) {
    try {
      await loadProfile();
      if (state.page === "checkout") render();
    } catch {
      toast("Please check your account connection.");
    }
  }
}
window.addEventListener("message", (e) => {
  if (e.source === window.parent && e.data?.type === "streamlit:render")
    init(e.data.args.project_url, e.data.args.publishable_key);
});
if (window.parent === window || window.JOY_STANDALONE) init();
else post("streamlit:componentReady", { apiVersion: 1 });
