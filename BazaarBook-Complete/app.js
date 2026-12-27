
/* BazaarBook application. Firebase config is supplied in firebase-config.js. */

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

const money = n => "₹" + (Number(n) || 0).toLocaleString("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const dateText = () => new Date().toLocaleDateString("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric"
});

const state = {
  user: null,
  view: "overview",
  mode: "login",
  method: "email",
  data: {
    customers: [],
    products: [],
    bills: [],
    transactions: [],
    expenses: []
  },
  shop: {
    name: "",
    phone: "",
    gstin: "",
    address: "",
    terms: "General Terms & Conditions apply.",
    signature: ""
  },
  items: [{ name: "", qty: 1, rate: 0 }],
  busy: false
};

let auth = null;
let db = null;
let phoneEndpoint = window.BAZAARBOOK_PHONE_AUTH_URL || "";

const firebaseReady = () =>
  window.BAZAARBOOK_FIREBASE_CONFIG &&
  window.BAZAARBOOK_FIREBASE_CONFIG.apiKey &&
  !String(window.BAZAARBOOK_FIREBASE_CONFIG.apiKey).startsWith("PASTE_");

function toast(message) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = message;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2600);
}

function page(id) {
  ["landingPage", "authPage", "appPage"].forEach(x => {
    const el = $("#" + x);
    if (el) el.classList.toggle("hidden", x !== id);
  });
  window.scrollTo(0, 0);
}

function initFirebase() {
  if (!firebaseReady()) return false;

  try {
    firebase.initializeApp(window.BAZAARBOOK_FIREBASE_CONFIG);
    auth = firebase.auth();
    db = firebase.firestore();

    auth.onAuthStateChanged(async user => {
      if (user) {
        state.user = user;
        try {
          await loadData();
          enterApp();
        } catch (e) {
          console.error(e);
          toast("Could not load shop data: " + e.message);
        }
      } else if (state.user) {
        state.user = null;
        page("landingPage");
      }
    });

    return true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

function openAuth(mode) {
  state.mode = mode;
  state.method = "email";
  renderAuth();
  page("authPage");
}

function renderAuth() {
  $$(".auth-tabs button").forEach(b =>
    b.classList.toggle("active", b.dataset.authTab === state.mode)
  );

  $$(".method").forEach(b =>
    b.classList.toggle("active", b.dataset.method === state.method)
  );

  $("#authTitle").innerHTML = state.mode === "login"
    ? "<h1>Welcome back</h1><p>Login to manage your dukaan.</p>"
    : "<h1>Create your account</h1><p>Start organizing your shop with BazaarBook.</p>";

  $("#identityLabel").textContent =
    state.method === "email" ? "Email address" : "Mobile number";

  $("#identityInput").type =
    state.method === "email" ? "email" : "tel";

  $("#identityInput").placeholder =
    state.method === "email" ? "you@example.com" : "+91 98765 43210";

  $("#identityInput").autocomplete = "username";

  $("#passwordInput").autocomplete =
    state.mode === "login" ? "current-password" : "new-password";

  $("#authHint").textContent = state.method === "phone"
    ? "Use your 10-digit mobile number and a password (minimum 8 characters)."
    : "Use your registered email and password.";

  $("#authSubmit").textContent =
    state.mode === "login" ? "Login" : "Create account";

  $("#authMessage").textContent = "";
}

function needFirebase() {
  if (!firebaseReady() || !auth || !db) {
    $("#authMessage").textContent =
      "Firebase is not configured yet. Add your Firebase web config in firebase-config.js and enable Authentication + Firestore.";
    return false;
  }
  return true;
}

function normalPhone(value) {
  let number = String(value).replace(/\D/g, "");
  if (number.startsWith("91") && number.length === 12) {
    number = number.slice(2);
  }
  return number;
}

async function phoneAuth(mode, phone, password) {
  if (!phoneEndpoint || phoneEndpoint.startsWith("PASTE_")) {
    throw new Error(
      "Phone + password backend is not configured. Deploy functions/ and set BAZAARBOOK_PHONE_AUTH_URL in firebase-config.js."
    );
  }

  const response = await fetch(phoneEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, phone, password })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Mobile sign-in failed");
  }

  return auth.signInWithCustomToken(result.token);
}

async function submitAuth(event) {
  event.preventDefault();

  if (!needFirebase()) return;

  const identity = $("#identityInput").value.trim();
  const password = $("#passwordInput").value;

  if (password.length < 8) {
    $("#authMessage").textContent =
      "Password must be at least 8 characters.";
    return;
  }

  $("#authSubmit").disabled = true;
  $("#authMessage").textContent = "Please wait…";

  try {
    if (state.method === "email") {
      if (state.mode === "register") {
        const credential = await auth.createUserWithEmailAndPassword(
          identity,
          password
        );

        await credential.user.updateProfile({
          displayName: identity.split("@")[0]
        });
      } else {
        await auth.signInWithEmailAndPassword(identity, password);
      }
    } else {
      const phone = normalPhone(identity);

      if (!/^[6-9]\d{9}$/.test(phone)) {
        throw new Error("Enter a valid 10-digit Indian mobile number.");
      }

      await phoneAuth(state.mode, phone, password);
    }
  } catch (error) {
    $("#authMessage").textContent = friendlyError(error);
  } finally {
    $("#authSubmit").disabled = false;
  }
}

function friendlyError(error) {
  const message = error?.message || "Something went wrong.";

  if (error.code === "auth/email-already-in-use") {
    return "This email is already registered. Please log in.";
  }

  if (error.code === "auth/weak-password") {
    return "Choose a stronger password.";
  }

  if (
    error.code === "auth/invalid-credential" ||
    error.code === "auth/wrong-password"
  ) {
    return "Email/mobile or password is incorrect.";
  }

  if (error.code === "auth/popup-closed-by-user") {
    return "Google sign-in was closed.";
  }

  return message;
}

async function googleLogin() {
  if (!needFirebase()) return;

  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    await auth.signInWithPopup(provider);
  } catch (error) {
    $("#authMessage").textContent = friendlyError(error);
  }
}

function userCol(name) {
  return db.collection("users")
    .doc(state.user.uid)
    .collection(name);
}

async function loadData() {
  if (!db || !state.user) return;

  const names = [
    "customers",
    "products",
    "bills",
    "transactions",
    "expenses"
  ];

  const snapshots = await Promise.all(
    names.map(name => userCol(name).get())
  );

  names.forEach((name, index) => {
    state.data[name] = snapshots[index].docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
  });

  const shopDoc = await db.collection("users")
    .doc(state.user.uid)
    .get();

  state.shop = {
    ...state.shop,
    ...(shopDoc.exists ? shopDoc.data().shop || {} : {})
  };
}

async function saveShop() {
  await db.collection("users")
    .doc(state.user.uid)
    .set({
      shop: state.shop,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
}

function enterApp() {
  if (!state.user) return;

  $("#profileName").textContent =
    state.user.displayName ||
    state.user.email ||
    "Shop owner";

  $("#sideShopName").textContent =
    state.shop.name || "My Shop";

  $("#todayLabel").textContent = dateText();

  page("appPage");
  renderView("overview");
}

function totalDue() {
  return state.data.customers.reduce(
    (sum, customer) => sum + (+customer.balance || 0),
    0
  );
}

function renderView(view) {
  state.view = view;

  $$("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === view);
  });

  const titles = {
    overview: "Overview",
    billing: "Create bill",
    customers: "Customers",
    inventory: "Inventory",
    khata: "Bahi khata",
    finance: "Income & expenses",
    reports: "Reports",
    settings: "Shop settings"
  };

  $("#topTitle").textContent = titles[view] || "Overview";

  const renderers = {
    overview: overviewHTML,
    billing: billingHTML,
    customers: customersHTML,
    inventory: inventoryHTML,
    khata: khataHTML,
    finance: financeHTML,
    reports: reportsHTML,
    settings: settingsHTML
  };

  (renderers[view] || overviewHTML)();
  bindView();
}

function overviewHTML() {
  const sales = state.data.bills.reduce(
    (sum, bill) => sum + (+bill.total || 0), 0
  );

  const paid = state.data.bills.reduce(
    (sum, bill) => sum + (+bill.paid || 0), 0
  );

  $("#workspace").innerHTML = `
    <div class="welcome-row">
      <div>
        <h3>Good day, ${esc((state.user.displayName || state.user.email || "Shop owner").split("@")[0])}</h3>
        <p>Here's what's happening with your shop.</p>
      </div>
      <button class="btn btn-primary" data-go="billing">＋ Create bill</button>
    </div>

    <div class="stat-grid">
      ${stat("Total sales", money(sales), "▤")}
      ${stat("Udhar to collect", money(totalDue()), "₹")}
      ${stat("Customers", state.data.customers.length, "♙")}
      ${stat("Bills created", state.data.bills.length, "▦")}
    </div>

    <div class="panel" style="margin-top:16px">
      <div class="panel-head"><h3>Quick actions</h3></div>
      <div class="quick-actions">
        <button class="quick-action" data-go="billing"><span>＋</span><b>Create a bill</b></button>
        <button class="quick-action" data-go="customers"><span>♙</span><b>Add customer</b></button>
        <button class="quick-action" data-go="khata"><span>₹</span><b>Check udhar</b></button>
        <button class="quick-action" data-go="settings"><span>⚙</span><b>Shop settings</b></button>
      </div>
    </div>

    <div class="content-grid">
      <div class="panel">
        <div class="panel-head"><h3>Recent bills</h3></div>
        ${billTable(state.data.bills.slice()
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 5))}
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Business snapshot</h3></div>
        <p class="muted-note">Collected: <b>${money(paid)}</b></p>
        <p class="muted-note">Outstanding: <b>${money(totalDue())}</b></p>
        <p class="muted-note">Inventory items: <b>${state.data.products.length}</b></p>
      </div>
    </div>
  `;
}

function stat(label, value, icon) {
  return `
    <div class="stat-card">
      <div class="stat-top">${label}<span class="stat-icon">${icon}</span></div>
      <strong>${value}</strong>
      <small>All-time account summary</small>
    </div>
  `;
}

function billTable(arr) {
  if (!arr.length) {
    return `
      <div class="empty-state">
        <b>No bills yet</b>
        Your invoices will appear here after you create one.
      </div>
    `;
  }

  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Bill no.</th>
            <th>Customer</th>
            <th>Date</th>
            <th>Total</th>
            <th>Due</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${arr.map(bill => `
            <tr>
              <td>${esc(bill.no)}</td>
              <td>${esc(bill.customer || "Walk-in")}</td>
              <td>${esc(bill.date || "")}</td>
              <td>${money(bill.total)}</td>
              <td>${money(bill.balance)}</td>
              <td><button data-invoice="${bill.id}">PDF</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function billingHTML() {
  const customerOptions = state.data.customers.map(customer =>
    `<option value="${esc(customer.name)}">`
  ).join("");

  const prodOptions = state.data.products.map(product =>
    `<option value="${esc(product.name)}">${esc(product.name)}</option>`
  ).join("");

  $("#workspace").innerHTML = `
    <datalist id="productOptions">${prodOptions}</datalist>

    <div class="page-title">
      <div>
        <h3>Create invoice</h3>
        <p>Add products from inventory or type item names manually.</p>
      </div>
      <button class="btn btn-outline" id="clearBill">Clear</button>
    </div>

    <div class="bill-layout">
      <div class="bill-items">
        <div class="panel">
          <div class="panel-head">
            <h3>Customer details</h3>
            <span class="muted-note">Optional for walk-in</span>
          </div>

          <div class="field-grid">
            <div class="field">
              <label>Customer name</label>
              <input id="billCustomer" list="customerOptions" placeholder="Customer name">
              <datalist id="customerOptions">${customerOptions}</datalist>
            </div>

            <div class="field">
              <label>Mobile number</label>
              <input id="billMobile" type="tel" placeholder="Mobile number">
            </div>

            <div class="field">
              <label>Invoice number</label>
              <input id="billNumber" value="INV-${String(state.data.bills.length + 1).padStart(4, "0")}">
            </div>

            <div class="field">
              <label>Bill date</label>
              <input id="billDate" type="date" value="${new Date().toISOString().slice(0, 10)}">
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="bill-toolbar">
            <h4>Items in this bill</h4>
            <button class="add-item" id="addItem">＋ Add item manually</button>
          </div>

          <div class="item-row head">
            <span>ITEM NAME</span>
            <span>QTY</span>
            <span>RATE ₹</span>
            <span>AMOUNT</span>
            <span></span>
          </div>

          <div id="itemRows">
            ${state.items.map(itemRow).join("")}
          </div>

          <div class="field-grid" style="margin-top:15px">
            <div class="field">
              <label>Discount ₹</label>
              <input id="billDiscount" type="number" min="0" value="0">
            </div>

            <div class="field">
              <label>Payment received ₹</label>
              <input id="billPaid" type="number" min="0" value="0">
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="field">
            <label>Notes</label>
            <textarea id="billNotes" placeholder="Thank you for your business."></textarea>
          </div>
        </div>
      </div>

      <aside class="panel bill-summary">
        <div class="panel-head"><h3>Bill summary</h3></div>

        <div class="summary-line"><span>Subtotal</span><b id="subtotalValue">₹0.00</b></div>
        <div class="summary-line"><span>Discount</span><b id="discountValue">₹0.00</b></div>
        <div class="summary-line total"><span>Total</span><b id="totalValue">₹0.00</b></div>
        <div class="summary-line"><span>Paid</span><b id="paidValue">₹0.00</b></div>
        <div class="summary-line balance"><span>Balance due</span><b id="balanceValue">₹0.00</b></div>

        <div class="action-row">
          <button class="btn btn-primary" id="saveBill">Save bill</button>
          <button class="btn btn-outline" id="previewBill">PDF</button>
        </div>

        <button class="btn btn-outline full" id="shareBill" style="margin-top:9px">
          Share on WhatsApp
        </button>

        <p class="muted-note">
          PDF includes shop details, BazaarBook branding and signature/stamp when uploaded.
        </p>
      </aside>
    </div>
  `;
}

function itemRow(item, index) {
  return `
    <div class="item-row" data-index="${index}">
      <input class="item-name" list="productOptions" placeholder="Item name" value="${esc(item.name)}">
      <input class="item-qty" type="number" min=".01" step="any" value="${item.qty || 1}">
      <input class="item-rate" type="number" min="0" step=".01" placeholder="0.00" value="${item.rate || ""}">
      <span class="amount-cell">${money((+item.qty || 0) * (+item.rate || 0))}</span>
      <button class="remove-item" title="Remove">×</button>
    </div>
  `;
}

function totals() {
  const subtotal = state.items.reduce(
    (sum, item) => sum + (+item.qty || 0) * (+item.rate || 0),
    0
  );

  const discount = Math.max(0, +$("#billDiscount")?.value || 0);
  const total = Math.max(0, subtotal - discount);
  const paid = Math.max(0, +$("#billPaid")?.value || 0);

  return {
    subtotal,
    discount,
    total,
    paid,
    balance: total - Math.min(total, paid)
  };
}

function calcBill() {
  const t = totals();

  [
    "subtotalValue",
    "discountValue",
    "totalValue",
    "paidValue",
    "balanceValue"
  ].forEach((id, index) => {
    const el = $("#" + id);
    if (el) {
      el.textContent = money([
        t.subtotal,
        t.discount,
        t.total,
        Math.min(t.paid, t.total),
        t.balance
      ][index]);
    }
  });

  $$("#itemRows .item-row[data-index]").forEach(row => {
    const index = +row.dataset.index;

    if (state.items[index]) {
      row.querySelector(".amount-cell").textContent = money(
        (+state.items[index].qty || 0) *
        (+state.items[index].rate || 0)
      );
    }
  });
}

function bindBilling() {
  if (!$("#addItem")) return;

  $("#addItem").onclick = () => {
    state.items.push({ name: "", qty: 1, rate: 0 });

    $("#itemRows").insertAdjacentHTML(
      "beforeend",
      itemRow(state.items.at(-1), state.items.length - 1)
    );

    bindItemRows();
    calcBill();
  };

  bindItemRows();

  ["billDiscount", "billPaid"].forEach(id => {
    $("#" + id).oninput = calcBill;
  });

  $("#clearBill").onclick = () => {
    state.items = [{ name: "", qty: 1, rate: 0 }];
    renderView("billing");
  };

  $("#saveBill").onclick = saveBill;
  $("#previewBill").onclick = () => previewInvoice(makeBillObject());
  $("#shareBill").onclick = shareBill;

  calcBill();
}

function bindItemRows() {
  $$("#itemRows .item-row").forEach(row => {
    const index = +row.dataset.index;

    row.querySelector(".item-name").oninput = event => {
      state.items[index].name = event.target.value;

      const product = state.data.products.find(
        p => p.name.toLowerCase() === event.target.value.toLowerCase()
      );

      if (product && !state.items[index].rate) {
        state.items[index].rate = +product.price || 0;
        row.querySelector(".item-rate").value = product.price || 0;
        calcBill();
      }
    };

    row.querySelector(".item-qty").oninput = event => {
      state.items[index].qty = +event.target.value;
      calcBill();
    };

    row.querySelector(".item-rate").oninput = event => {
      state.items[index].rate = +event.target.value;
      calcBill();
    };

    row.querySelector(".remove-item").onclick = () => {
      state.items.splice(index, 1);

      if (!state.items.length) {
        state.items.push({ name: "", qty: 1, rate: 0 });
      }

      renderView("billing");
    };
  });
}

function makeBillObject() {
  const t = totals();

  const items = state.items
    .filter(item => item.name.trim() && +item.qty > 0)
    .map(item => ({
      name: item.name.trim(),
      qty: +item.qty,
      rate: +item.rate,
      amount: +item.qty * +item.rate
    }));

  return {
    no: $("#billNumber").value.trim(),
    date: $("#billDate").value,
    customer: $("#billCustomer").value.trim(),
    mobile: $("#billMobile").value.trim(),
    items,
    ...t,
    notes: $("#billNotes").value.trim()
  };
}

function validBill(bill) {
  if (!bill.items.length) {
    toast("Add at least one item with a name and quantity.");
    return false;
  }

  if (!bill.no) {
    toast("Enter invoice number.");
    return false;
  }

  if (bill.discount > bill.subtotal) {
    toast("Discount cannot be greater than subtotal.");
    return false;
  }

  if (bill.paid > bill.total) {
    toast("Payment cannot exceed bill total.");
    return false;
  }

  if (bill.items.some(item =>
    !Number.isFinite(item.qty) ||
    !Number.isFinite(item.rate) ||
    item.qty <= 0 ||
    item.rate < 0
  )) {
    toast("Please check item quantity and rate.");
    return false;
  }

  return true;
}

async function saveBill() {
  const bill = makeBillObject();

  if (!validBill(bill)) return;

  const old = state.data.bills.find(item => item.no === bill.no);

  if (old) {
    toast("This invoice number already exists.");
    return;
  }

  try {
    bill.createdAt = Date.now();
    bill.userId = state.user.uid;

    const ref = await userCol("bills").add(bill);
    bill.id = ref.id;

    state.data.bills.push(bill);

    if (bill.customer) {
      let customer = state.data.customers.find(
        item => item.name.toLowerCase() === bill.customer.toLowerCase()
      );

      if (!customer) {
        const newCustomer = {
          name: bill.customer,
          phone: bill.mobile,
          balance: bill.balance,
          createdAt: Date.now()
        };

        const customerRef = await userCol("customers").add(newCustomer);

        state.data.customers.push({
          id: customerRef.id,
          ...newCustomer
        });
      } else {
        customer.balance = (+customer.balance || 0) + bill.balance;

        await userCol("customers")
          .doc(customer.id)
          .update({ balance: customer.balance });
      }
    }

    if (bill.paid > 0) {
      await userCol("transactions").add({
        type: "income",
        amount: bill.paid,
        note: `Payment for ${bill.no}`,
        customer: bill.customer,
        date: bill.date,
        createdAt: Date.now()
      });
    }

    toast("Bill saved to your account.");
    await previewInvoice(bill);

    state.items = [{ name: "", qty: 1, rate: 0 }];

    await loadData();
    renderView("billing");
  } catch (error) {
    toast("Could not save bill: " + error.message);
  }
}

/* Invoice HTML template */
function invoiceHTML(bill) {
  const shop = state.shop;

  return `
    <div class="invoice">
      <div class="invoice-head">
        <img src="assets/bazaarbook-logo.png">

        <div class="invoice-shop">
          <h1>${esc(shop.name || "SHOP NAME")}</h1>
          <p>${esc(shop.address || "")}</p>
          <p>GSTIN: ${esc(shop.gstin || "—")} | Mobile: ${esc(shop.phone || "—")}</p>
        </div>

        <div class="invoice-title">Invoice</div>
      </div>

      <div class="invoice-meta">
        Invoice No: ${esc(bill.no)}<br>
        Date: ${esc(bill.date || "")}
      </div>

      <div class="invoice-customer band">
        <b>Bill To</b><br>
        Customer: ${esc(bill.customer || "Walk-in")}<br>
        Mobile: ${esc(bill.mobile || "—")}
      </div>

      <table>
        <thead>
          <tr>
            <th>Sr.</th>
            <th>Item</th>
            <th>Qty</th>
            <th>Rate</th>
            <th>Amount</th>
          </tr>
        </thead>

        <tbody>
          ${bill.items.map((item, index) => `
            <tr>
              <td>${index + 1}</td>
              <td>${esc(item.name)}</td>
              <td>${item.qty}</td>
              <td>${money(item.rate)}</td>
              <td>${money(item.amount)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>

      <div class="invoice-bottom">
        <div class="invoice-notes">
          <b>Notes</b>
          <p>${esc(bill.notes || "Thank you for your business.")}</p>
          <b>Terms & Conditions</b>
          <p>${esc(shop.terms || "General Terms & Conditions apply.")}</p>
        </div>

        <div class="invoice-sign">
          <div>
            <b>Subtotal:</b> ${money(bill.subtotal)}<br>
            <b>Discount:</b> ${money(bill.discount)}<br>
            <b>Total:</b> ${money(bill.total)}<br>
            <b>Paid:</b> ${money(bill.paid)}<br>
            <b>Balance:</b> ${money(bill.balance)}
          </div>

          ${shop.signature
            ? `<img src="${shop.signature}" alt="Signature">`
            : ""}

          <span>Authorized signature / seal</span>
        </div>
      </div>

      <div class="invoice-powered">
        This is a computer generated receipt — Bill by BazaarBook
      </div>
    </div>
  `;
}

/* FIXED A4 PDF GENERATION */
async function makePdfBlob(bill) {
  const { jsPDF } = window.jspdf || {};

  if (!jsPDF) {
    throw new Error("PDF library did not load. Check your internet connection.");
  }

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4"
  });

  const PAGE_W = 210;
  const PAGE_H = 297;
  const LEFT = 14;
  const RIGHT = 196;
  const WIDTH = RIGHT - LEFT;
  const CENTER = PAGE_W / 2;

  const pdfMoney = value =>
    "Rs. " + (Number(value) || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const safeText = value =>
    String(value ?? "")
      .replace(/[₹]/g, "Rs. ")
      .replace(/[—–]/g, "-");

  let y = 14;

  function addPage() {
    doc.addPage();
    y = 16;
  }

  function ensureSpace(height) {
    if (y + height > 265) {
      addPage();
      return true;
    }
    return false;
  }

  // LOGO
  try {
    const img = new Image();
    img.src = "assets/bazaarbook-logo.png";

    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;

    canvas.getContext("2d").drawImage(img, 0, 0);

    doc.addImage(
      canvas.toDataURL("image/png"),
      "PNG",
      LEFT,
      y,
      25,
      23
    );
  } catch (error) {
    console.warn("BazaarBook logo could not be loaded.", error);
  }

  // SHOP HEADER
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);

  doc.text(
    safeText(state.shop.name || "SHOP NAME"),
    CENTER,
    y + 8,
    { align: "center", maxWidth: 105 }
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  const addressLines = doc.splitTextToSize(
    safeText(state.shop.address || ""),
    100
  );

  if (addressLines.length) {
    doc.text(addressLines.slice(0, 2), CENTER, y + 14, {
      align: "center"
    });
  }

  doc.text(
    safeText(
      `GSTIN: ${state.shop.gstin || "-"} | Mobile: ${state.shop.phone || "-"}`
    ),
    CENTER,
    y + 23,
    { align: "center", maxWidth: 115 }
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);

  doc.text("INVOICE", RIGHT, y + 8, { align: "right" });

  y += 33;

  doc.setDrawColor(130, 130, 130);
  doc.line(LEFT, y, RIGHT, y);
  y += 8;

  // INVOICE DETAILS
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);

  doc.text(
    safeText(`Invoice No: ${bill.no || "-"}`),
    LEFT,
    y
  );

  doc.text(
    safeText(`Date: ${bill.date || "-"}`),
    RIGHT,
    y,
    { align: "right" }
  );

  y += 9;

  // CUSTOMER DETAILS
  doc.setFillColor(232, 237, 249);
  doc.rect(LEFT, y, WIDTH, 8, "F");

  doc.setFont("helvetica", "bold");
  doc.text("BILL TO", LEFT + 2, y + 5.5);

  y += 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  doc.text(
    safeText(`Customer: ${bill.customer || "Walk-in"}`),
    LEFT,
    y,
    { maxWidth: 100 }
  );

  doc.text(
    safeText(`Mobile: ${bill.mobile || "-"}`),
    RIGHT,
    y,
    { align: "right" }
  );

  y += 9;

  // TABLE COLUMN POSITIONS
  const col = {
    sr: LEFT + 2,
    item: LEFT + 13,
    qty: LEFT + 126,
    rate: LEFT + 158,
    amount: RIGHT - 2
  };

  function drawTableHeader() {
    doc.setFillColor(232, 237, 249);
    doc.rect(LEFT, y, WIDTH, 8, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);

    doc.text("Sr.", col.sr, y + 5.5);
    doc.text("Item", col.item, y + 5.5);
    doc.text("Qty", col.qty, y + 5.5, { align: "right" });
    doc.text("Rate", col.rate, y + 5.5, { align: "right" });
    doc.text("Amount", col.amount, y + 5.5, { align: "right" });

    y += 8;
    doc.setFont("helvetica", "normal");
  }

  drawTableHeader();

  // ITEMS
  doc.setFontSize(9);

  const items = Array.isArray(bill.items) ? bill.items : [];

  items.forEach((item, index) => {
    const itemLines = doc.splitTextToSize(
      safeText(item.name || ""),
      95
    );

    const rowHeight = Math.max(8, itemLines.length * 4.5 + 3);

    if (y + rowHeight > 245) {
      addPage();
      drawTableHeader();
    }

    doc.text(String(index + 1), col.sr, y + 5);

    doc.text(itemLines, col.item, y + 5);

    doc.text(
      safeText(item.qty),
      col.qty,
      y + 5,
      { align: "right" }
    );

    doc.text(
      pdfMoney(item.rate),
      col.rate,
      y + 5,
      { align: "right" }
    );

    doc.text(
      pdfMoney(item.amount),
      col.amount,
      y + 5,
      { align: "right" }
    );

    y += rowHeight;

    doc.setDrawColor(210, 210, 210);
    doc.line(LEFT, y, RIGHT, y);
  });

  // BILL SUMMARY
  y += 8;
  ensureSpace(48);

  const summaryX = RIGHT - 78;
  const valueX = RIGHT;

  function summaryRow(label, value, bold = false, size = 10) {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);

    doc.text(label, summaryX, y);

    doc.text(
      pdfMoney(value),
      valueX,
      y,
      { align: "right" }
    );

    y += 7;
  }

  summaryRow("Subtotal", bill.subtotal);
  summaryRow("Discount", bill.discount);

  doc.setDrawColor(130, 130, 130);
  doc.line(summaryX, y - 3, RIGHT, y - 3);

  summaryRow("TOTAL", bill.total, true, 13);
  summaryRow("Paid", bill.paid, true, 10);
  summaryRow("Balance Due", bill.balance, true, 10);

  y += 5;

  // NOTES AND TERMS
  const notes = safeText(
    bill.notes || "Thank you for your business."
  );

  const terms = safeText(
    state.shop.terms || "General Terms & Conditions apply."
  );

  const noteLines = doc.splitTextToSize(
    `Notes: ${notes}`,
    WIDTH
  );

  const termLines = doc.splitTextToSize(
    `Terms: ${terms}`,
    WIDTH
  );

  ensureSpace(20 + (noteLines.length + termLines.length) * 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);

  doc.text(noteLines, LEFT, y);
  y += noteLines.length * 5 + 5;

  doc.text(termLines, LEFT, y);
  y += termLines.length * 5 + 10;

  // SIGNATURE
  if (state.shop.signature) {
    ensureSpace(32);

    try {
      const format = state.shop.signature.startsWith("data:image/jpeg")
        ? "JPEG"
        : "PNG";

      doc.addImage(
        state.shop.signature,
        format,
        RIGHT - 45,
        y,
        32,
        17
      );
    } catch (error) {
      console.warn("Signature image could not be added.", error);
    }

    y += 21;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);

  doc.text(
    "Authorized signature / seal",
    RIGHT - 29,
    y,
    { align: "center" }
  );

  // FOOTER ON EVERY PAGE
  const pageCount = doc.internal.getNumberOfPages();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 90);

    doc.text(
      "This is a computer generated receipt - Bill by BazaarBook",
      CENTER,
      286,
      { align: "center" }
    );
  }

  return doc.output("blob");
}

async function previewInvoice(bill) {
  if (!bill || !validBill(bill)) return;

  try {
    const blob = await makePdfBlob(bill);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `${bill.no || "BazaarBook-invoice"}.pdf`;

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => URL.revokeObjectURL(url), 5000);

    toast("Invoice PDF downloaded.");
  } catch (error) {
    toast(error.message);
  }
}

async function shareBill() {
  const bill = makeBillObject();

  if (!validBill(bill)) return;

  const message =
    `${state.shop.name || "Shop"} bill ${bill.no}: Total ${money(bill.total)}, paid ${money(bill.paid)}, balance ${money(bill.balance)}. Bill by BazaarBook.`;

  try {
    const blob = await makePdfBlob(bill);

    const file = new File(
      [blob],
      `${bill.no || "BazaarBook-invoice"}.pdf`,
      { type: "application/pdf" }
    );

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: "BazaarBook invoice",
        text: message
      });
    } else {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = file.name;
      anchor.click();

      setTimeout(() => URL.revokeObjectURL(url), 5000);

      window.open(
        "https://wa.me/?text=" + encodeURIComponent(message),
        "_blank"
      );

      toast("PDF downloaded. Attach it in WhatsApp.");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      toast(error.message || "Sharing was not available.");
    }
  }
}

function customersHTML() {
  const customers = state.data.customers;

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Customers</h3>
        <p>Manage customer details and outstanding balances.</p>
      </div>
    </div>

    <div class="panel">
      <form id="customerForm" class="field-grid">
        <div class="field">
          <label>Customer name</label>
          <input name="name" required placeholder="Full name">
        </div>

        <div class="field">
          <label>Mobile number</label>
          <input name="phone" type="tel" placeholder="Mobile number">
        </div>

        <div class="field">
          <label>Opening balance ₹</label>
          <input name="balance" type="number" min="0" value="0">
        </div>

        <div class="field">
          <label>Address</label>
          <input name="address" placeholder="Optional address">
        </div>

        <div class="field full-field">
          <button class="btn btn-primary" type="submit">＋ Add customer</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h3>Customer list</h3>
        <b>${customers.length} customers</b>
      </div>

      ${customers.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Mobile</th><th>Balance due</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${customers.map(customer => `
                <tr>
                  <td>${esc(customer.name)}</td>
                  <td>${esc(customer.phone || "—")}</td>
                  <td>${money(customer.balance)}</td>
                  <td><button data-payment="${customer.id}">Record payment</button></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">No customers added yet.</div>'}
    </div>
  `;
}

function inventoryHTML() {
  const products = state.data.products;

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Inventory</h3>
        <p>Add products and use them while creating bills.</p>
      </div>
    </div>

    <div class="panel">
      <form id="productForm" class="field-grid">
        <div class="field">
          <label>Product name</label>
          <input name="name" required placeholder="Product name">
        </div>

        <div class="field">
          <label>SKU / code</label>
          <input name="sku" placeholder="Optional">
        </div>

        <div class="field">
          <label>Selling price ₹</label>
          <input name="price" type="number" min="0" step=".01" required>
        </div>

        <div class="field">
          <label>Stock quantity</label>
          <input name="stock" type="number" min="0" step="any" value="0">
        </div>

        <div class="field full-field">
          <button class="btn btn-primary">＋ Add product</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h3>Products</h3>
        <b>${products.length} items</b>
      </div>

      ${products.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Product</th><th>SKU</th><th>Price</th><th>Stock</th></tr>
            </thead>
            <tbody>
              ${products.map(product => `
                <tr>
                  <td>${esc(product.name)}</td>
                  <td>${esc(product.sku || "—")}</td>
                  <td>${money(product.price)}</td>
                  <td>${product.stock ?? 0}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">No products yet. You can still add items manually in a bill.</div>'}
    </div>
  `;
}

function khataHTML() {
  const customers = state.data.customers;

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Bahi khata</h3>
        <p>Customer-wise udhar and payment records.</p>
      </div>
    </div>

    <div class="stat-grid">
      ${stat("Total outstanding", money(totalDue()), "₹")}
      ${stat("Customers", customers.length, "♙")}
      ${stat("Payments recorded", state.data.transactions.length, "✓")}
      ${stat("Bills", state.data.bills.length, "▤")}
    </div>

    <div class="panel" style="margin-top:16px">
      <div class="panel-head"><h3>Customer balances</h3></div>

      ${customers.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Customer</th><th>Phone</th><th>Udhar balance</th><th></th></tr>
            </thead>
            <tbody>
              ${customers.map(customer => `
                <tr>
                  <td>${esc(customer.name)}</td>
                  <td>${esc(customer.phone || "—")}</td>
                  <td>${money(customer.balance)}</td>
                  <td><button data-payment="${customer.id}">Add payment</button></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">Add customers to start maintaining khata.</div>'}
    </div>
  `;
}

function financeHTML() {
  const income = state.data.transactions
    .filter(item => item.type === "income")
    .reduce((sum, item) => sum + (+item.amount || 0), 0);

  const expense = state.data.expenses.reduce(
    (sum, item) => sum + (+item.amount || 0), 0
  );

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Income & expenses</h3>
        <p>Record cash movement in your shop.</p>
      </div>
    </div>

    <div class="stat-grid">
      ${stat("Recorded income", money(income), "↗")}
      ${stat("Expenses", money(expense), "−")}
      ${stat("Net movement", money(income - expense), "₹")}
      ${stat("Outstanding udhar", money(totalDue()), "▤")}
    </div>

    <div class="panel" style="margin-top:16px">
      <form id="expenseForm" class="field-grid">
        <div class="field">
          <label>Expense title</label>
          <input name="title" required placeholder="e.g. Electricity bill">
        </div>

        <div class="field">
          <label>Amount ₹</label>
          <input name="amount" type="number" min=".01" step=".01" required>
        </div>

        <div class="field">
          <label>Date</label>
          <input name="date" type="date" value="${new Date().toISOString().slice(0, 10)}">
        </div>

        <div class="field">
          <label>Category</label>
          <select name="category">
            <option>General</option>
            <option>Rent</option>
            <option>Utilities</option>
            <option>Stock purchase</option>
            <option>Transport</option>
            <option>Other</option>
          </select>
        </div>

        <div class="field full-field">
          <button class="btn btn-primary">＋ Add expense</button>
        </div>
      </form>
    </div>

    <div class="panel">
      <div class="panel-head"><h3>Recent expenses</h3></div>

      ${state.data.expenses.length ? `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Date</th><th>Expense</th><th>Category</th><th>Amount</th></tr>
            </thead>
            <tbody>
              ${state.data.expenses.slice().reverse().map(item => `
                <tr>
                  <td>${esc(item.date)}</td>
                  <td>${esc(item.title)}</td>
                  <td>${esc(item.category)}</td>
                  <td>${money(item.amount)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : '<div class="empty-state">No expenses recorded.</div>'}
    </div>
  `;
}

function reportsHTML() {
  const sales = state.data.bills.reduce(
    (sum, bill) => sum + (+bill.total || 0), 0
  );

  const received = state.data.bills.reduce(
    (sum, bill) => sum + (+bill.paid || 0), 0
  );

  const expense = state.data.expenses.reduce(
    (sum, item) => sum + (+item.amount || 0), 0
  );

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Reports</h3>
        <p>Business totals from your saved records.</p>
      </div>
      <button class="btn btn-outline" id="exportCsv">Export bills CSV</button>
    </div>

    <div class="stat-grid">
      ${stat("Total billed", money(sales), "▤")}
      ${stat("Payments received", money(received), "✓")}
      ${stat("Balance due", money(totalDue()), "₹")}
      ${stat("Expenses", money(expense), "−")}
    </div>

    <div class="panel" style="margin-top:16px">
      <h3>Financial summary</h3>
      <p class="muted-note">
        Billed sales less recorded expenses: <b>${money(sales - expense)}</b>
      </p>
      <p class="muted-note">
        These are bookkeeping totals, not audited accounts or tax filings.
      </p>
    </div>
  `;
}

function settingsHTML() {
  const shop = state.shop;

  $("#workspace").innerHTML = `
    <div class="page-title">
      <div>
        <h3>Shop settings</h3>
        <p>These details appear on your BazaarBook invoices.</p>
      </div>
    </div>

    <div class="settings-grid">
      <div class="panel">
        <form id="shopForm">
          <div class="field">
            <label>Shop name</label>
            <input name="name" required value="${esc(shop.name)}" placeholder="Your shop name">
          </div>

          <div class="field">
            <label>Mobile number</label>
            <input name="phone" value="${esc(shop.phone)}" placeholder="Shop mobile">
          </div>

          <div class="field">
            <label>GSTIN</label>
            <input name="gstin" value="${esc(shop.gstin)}" placeholder="Optional GSTIN">
          </div>

          <div class="field">
            <label>Shop address</label>
            <textarea name="address" placeholder="Full shop address">${esc(shop.address)}</textarea>
          </div>

          <div class="field">
            <label>Invoice terms</label>
            <textarea name="terms">${esc(shop.terms)}</textarea>
          </div>

          <button class="btn btn-primary">Save shop details</button>
        </form>
      </div>

      <div class="panel">
        <h3>Signature / shop stamp</h3>
        <p class="muted-note">
          Upload a signature or stamp image. It will appear in the authorized-signature area on invoices.
        </p>

        <div class="field">
          <label>Choose image</label>
          <input id="signatureFile" type="file" accept="image/png,image/jpeg">
        </div>

        ${shop.signature
          ? `<img src="${shop.signature}" style="max-width:150px;max-height:90px;object-fit:contain" alt="Current signature">`
          : ""}

        <div class="inline-actions">
          <button class="btn btn-outline" id="saveSignature">Save signature</button>
          <button class="danger-btn" id="removeSignature">Remove</button>
        </div>

        <hr style="border:0;border-top:1px solid var(--line);margin:22px 0">

        <h3>Account</h3>
        <p class="muted-note">${esc(state.user.email || state.user.phoneNumber || "Signed in")}</p>
        <button class="danger-btn" id="logoutSettings">Log out</button>
      </div>
    </div>
  `;
}

async function addDoc(collectionName, object) {
  const ref = await userCol(collectionName).add({
    ...object,
    createdAt: Date.now()
  });

  state.data[collectionName].push({
    id: ref.id,
    ...object
  });

  toast("Saved successfully.");
  renderView(state.view);
}

function bindView() {
  if (state.view === "billing") {
    bindBilling();
  }

  if (state.view === "customers") {
    $("#customerForm").onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(event.target);

      const object = {
        name: form.get("name").trim(),
        phone: form.get("phone").trim(),
        balance: +form.get("balance") || 0,
        address: form.get("address").trim()
      };

      await addDoc("customers", object);
    };
  }

  if (state.view === "inventory") {
    $("#productForm").onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(event.target);

      const object = {
        name: form.get("name").trim(),
        sku: form.get("sku").trim(),
        price: +form.get("price"),
        stock: +form.get("stock") || 0
      };

      await addDoc("products", object);
    };
  }

  if (state.view === "finance") {
    $("#expenseForm").onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(event.target);

      const object = {
        title: form.get("title").trim(),
        amount: +form.get("amount"),
        date: form.get("date"),
        category: form.get("category")
      };

      await addDoc("expenses", object);
    };
  }

  if (state.view === "settings") {
    $("#shopForm").onsubmit = async event => {
      event.preventDefault();

      const form = new FormData(event.target);

      state.shop = {
        ...state.shop,
        name: form.get("name").trim(),
        phone: form.get("phone").trim(),
        gstin: form.get("gstin").trim(),
        address: form.get("address").trim(),
        terms: form.get("terms").trim()
      };

      await saveShop();

      $("#sideShopName").textContent = state.shop.name;
      toast("Shop details saved.");
    };

    $("#saveSignature").onclick = async () => {
      const file = $("#signatureFile").files[0];

      if (!file) {
        toast("Choose an image first.");
        return;
      }

      if (file.size > 700000) {
        toast("Please use an image under 700 KB.");
        return;
      }

      const reader = new FileReader();

      reader.onload = async () => {
        try {
          state.shop.signature = reader.result;
          await saveShop();
          renderView("settings");
          toast("Signature saved.");
        } catch (error) {
          toast("Could not save signature: " + error.message);
        }
      };

      reader.readAsDataURL(file);
    };

    $("#removeSignature").onclick = async () => {
      state.shop.signature = "";
      await saveShop();
      renderView("settings");
    };

    $("#logoutSettings").onclick = logout;
  }

  if (state.view === "reports") {
    $("#exportCsv").onclick = exportCsv;
  }

  $$("[data-payment]").forEach(button => {
    button.onclick = () => recordPayment(button.dataset.payment);
  });

  $$("[data-invoice]").forEach(button => {
    button.onclick = () => {
      const bill = state.data.bills.find(
        item => item.id === button.dataset.invoice
      );

      if (bill) previewInvoice(bill);
    };
  });
}

async function recordPayment(id) {
  const customer = state.data.customers.find(item => item.id === id);

  if (!customer) return;

  const raw = prompt(
    `Payment received from ${customer.name}. Outstanding: ${money(customer.balance)}\nEnter amount:`
  );

  if (raw === null) return;

  const amount = +raw;

  if (!(amount > 0) || amount > (+customer.balance || 0)) {
    toast("Enter a valid amount not greater than outstanding balance.");
    return;
  }

  try {
    customer.balance -= amount;

    await userCol("customers")
      .doc(id)
      .update({ balance: customer.balance });

    const transaction = {
      type: "income",
      amount,
      customer: customer.name,
      note: "Khata payment",
      date: new Date().toISOString().slice(0, 10),
      createdAt: Date.now()
    };

    const ref = await userCol("transactions").add(transaction);

    state.data.transactions.push({
      id: ref.id,
      ...transaction
    });

    toast("Payment recorded.");
    renderView(state.view);
  } catch (error) {
    toast(error.message);
  }
}

function exportCsv() {
  const rows = [
    ["Invoice", "Date", "Customer", "Mobile", "Total", "Paid", "Balance"],
    ...state.data.bills.map(bill => [
      bill.no,
      bill.date,
      bill.customer,
      bill.mobile,
      bill.total,
      bill.paid,
      bill.balance
    ])
  ];

  const csv = rows.map(row =>
    row.map(value =>
      '"' + String(value ?? "").replace(/"/g, '""') + '"'
    ).join(",")
  ).join("\n");

  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8"
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = "bazaarbook-bills.csv";
  anchor.click();

  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function logout() {
  if (auth) {
    await auth.signOut();
  }

  state.user = null;

  state.data = {
    customers: [],
    products: [],
    bills: [],
    transactions: [],
    expenses: []
  };

  page("landingPage");
}

/* GLOBAL EVENT LISTENERS */

document.addEventListener("click", event => {
  const authButton = event.target.closest("[data-open-auth]");

  if (authButton) {
    openAuth(authButton.dataset.openAuth);
  }

  const goButton = event.target.closest("[data-go]");

  if (goButton) {
    renderView(goButton.dataset.go);
  }

  const viewButton = event.target.closest("[data-view]");

  if (viewButton) {
    renderView(viewButton.dataset.view);
  }
});

$("#backHome").onclick = () => page("landingPage");
$("#authForm").onsubmit = submitAuth;
$("#googleLogin").onclick = googleLogin;
$("#logoutBtn").onclick = logout;

$("#appMenuBtn").onclick = () => {
  $("#sidebar").classList.toggle("open");
};

$("#mobileMenuBtn").onclick = () => {
  document.querySelector("#solutions").scrollIntoView({
    behavior: "smooth"
  });
};

$$(".auth-tabs button").forEach(button => {
  button.onclick = () => {
    state.mode = button.dataset.authTab;
    renderAuth();
  };
});

$$(".method").forEach(button => {
  button.onclick = () => {
    state.method = button.dataset.method;
    renderAuth();
  };
});

$("#year").textContent = new Date().getFullYear();

renderAuth();
initFirebase();
