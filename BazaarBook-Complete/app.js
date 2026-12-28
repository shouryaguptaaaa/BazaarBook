
/* BazaarBook application. Firebase config is supplied in firebase-config.js. */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const money=n=>"₹"+(Number(n)||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateText=()=>new Date().toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
const state={user:null,view:"overview",mode:"login",method:"email",data:{customers:[],products:[],bills:[],transactions:[],expenses:[],suppliers:[],purchases:[],quotations:[],returns:[],branches:[],staff:[],cashbook:[]},shop:{name:"",phone:"",gstin:"",address:"",terms:"General Terms & Conditions apply.",signature:""},items:[{name:"",qty:1,rate:0}],busy:false};
let auth=null,db=null,phoneEndpoint=window.BAZAARBOOK_PHONE_AUTH_URL||"";
const firebaseReady=()=>window.BAZAARBOOK_FIREBASE_CONFIG&&window.BAZAARBOOK_FIREBASE_CONFIG.apiKey&&!String(window.BAZAARBOOK_FIREBASE_CONFIG.apiKey).startsWith("PASTE_");

function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function page(id){["landingPage","authPage","appPage"].forEach(x=>$("#"+x).classList.toggle("hidden",x!==id));window.scrollTo(0,0)}
function initFirebase(){
 if(!firebaseReady())return false;
 try{
  if(!firebase.apps.length)firebase.initializeApp(window.BAZAARBOOK_FIREBASE_CONFIG);
  auth=firebase.auth();db=firebase.firestore();
  auth.onAuthStateChanged(async u=>{
   if(u){state.user=u;try{await loadData();enterApp()}catch(e){console.error(e);toast("Could not load shop data: "+e.message)}}
   else if(state.user){state.user=null;page("landingPage")}
  });
  return true;
 }catch(e){console.error(e);return false}
}
function openAuth(m){state.mode=m;state.method="email";renderAuth();page("authPage")}
function renderAuth(){
 $$(".auth-tabs button").forEach(b=>b.classList.toggle("active",b.dataset.authTab===state.mode));
 $$(".method").forEach(b=>b.classList.toggle("active",b.dataset.method===state.method));
 $("#authTitle").innerHTML=state.mode==="login"?"<h1>Welcome back</h1><p>Login to manage your dukaan.</p>":"<h1>Create your account</h1><p>Start organizing your shop with BazaarBook.</p>";
 $("#identityLabel").textContent=state.method==="email"?"Email address":"Mobile number";
 $("#identityInput").type=state.method==="email"?"email":"tel";
 $("#identityInput").placeholder=state.method==="email"?"you@example.com":"+91 98765 43210";
 $("#identityInput").autocomplete="username";
 $("#passwordInput").autocomplete=state.mode==="login"?"current-password":"new-password";
 $("#authHint").textContent=state.method==="phone"?"Use your 10-digit mobile number and a password (minimum 8 characters).":"Use your registered email and password.";
 $("#authSubmit").textContent=state.mode==="login"?"Login":"Create account";
 $("#authMessage").textContent="";
}
function needFirebase(){
 if(!firebaseReady()||!auth||!db){
  $("#authMessage").textContent="Firebase is not configured yet. Add your Firebase web config in firebase-config.js and enable Authentication + Firestore.";
  return false;
 }
 return true;
}
function normalPhone(v){let n=String(v).replace(/\D/g,"");if(n.startsWith("91")&&n.length===12)n=n.slice(2);return n}
async function phoneAuth(mode,phone,password){
 if(!phoneEndpoint||phoneEndpoint.startsWith("PASTE_"))throw new Error("Phone + password backend is not configured. Deploy functions/ and set BAZAARBOOK_PHONE_AUTH_URL in firebase-config.js.");
 const r=await fetch(phoneEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,phone,password})});
 const j=await r.json();if(!r.ok)throw new Error(j.error||"Mobile sign-in failed");
 return auth.signInWithCustomToken(j.token);
}
async function submitAuth(e){
 e.preventDefault();if(!needFirebase())return;
 const identity=$("#identityInput").value.trim(),pass=$("#passwordInput").value;
 if(pass.length<8){$("#authMessage").textContent="Password must be at least 8 characters.";return}
 $("#authSubmit").disabled=true;$("#authMessage").textContent="Please wait…";
 try{
  if(state.method==="email"){
   if(state.mode==="register"){
    const cred=await auth.createUserWithEmailAndPassword(identity,pass);
    await cred.user.updateProfile({displayName:identity.split("@")[0]});
   }else await auth.signInWithEmailAndPassword(identity,pass);
  }else{
   const phone=normalPhone(identity);
   if(!/^[6-9]\d{9}$/.test(phone))throw new Error("Enter a valid 10-digit Indian mobile number.");
   await phoneAuth(state.mode,phone,pass);
  }
 }catch(err){$("#authMessage").textContent=friendlyError(err)}
 finally{$("#authSubmit").disabled=false}
}
function friendlyError(e){
 const m=e?.message||"Something went wrong.";
 if(e.code==="auth/email-already-in-use")return"This email is already registered. Please log in.";
 if(e.code==="auth/weak-password")return"Choose a stronger password.";
 if(e.code==="auth/invalid-credential"||e.code==="auth/wrong-password")return"Email/mobile or password is incorrect.";
 if(e.code==="auth/popup-closed-by-user")return"Google sign-in was closed.";
 return m;
}
async function googleLogin(){
 if(!needFirebase())return;
 try{const provider=new firebase.auth.GoogleAuthProvider();await auth.signInWithPopup(provider)}
 catch(e){$("#authMessage").textContent=friendlyError(e)}
}
function userCol(name){return db.collection("users").doc(state.user.uid).collection(name)}
async function loadData(){
 if(!db||!state.user)return;
 const names=["customers","products","bills","transactions","expenses","suppliers","purchases","quotations","returns","branches","staff","cashbook"];
 const snaps=await Promise.all(names.map(n=>userCol(n).get()));
 names.forEach((n,i)=>state.data[n]=snaps[i].docs.map(d=>({id:d.id,...d.data()})));
 const s=await db.collection("users").doc(state.user.uid).get();
 state.shop={...state.shop,...(s.exists?s.data().shop||{}:{})};
}
async function saveShop(){
 await db.collection("users").doc(state.user.uid).set({shop:state.shop,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
}
function enterApp(){
 if(!state.user)return;
 $("#profileName").textContent=state.user.displayName||state.user.email||"Shop owner";
 $("#sideShopName").textContent=state.shop.name||"My Shop";
 $("#todayLabel").textContent=dateText();page("appPage");renderView("overview");
}
function totalDue(){return state.data.customers.reduce((s,c)=>s+(+c.balance||0),0)}
function renderView(v){
 state.view=v;
 $$("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===v));
 const titles={overview:"Overview",billing:"Create bill",customers:"Customers",inventory:"Inventory",khata:"Bahi khata",finance:"Income & expenses",reports:"Reports",settings:"Shop settings",suppliers:"Suppliers",purchases:"Purchases",quotations:"Quotations",returns:"Sales returns",cashbook:"Cash & bank book",branches:"Branches & staff"};
 $("#topTitle").textContent=titles[v]||"Overview";
 const w=$("#workspace");
 ({overview:overviewHTML,billing:billingHTML,customers:customersHTML,inventory:inventoryHTML,khata:khataHTML,finance:financeHTML,reports:reportsHTML,settings:settingsHTML,suppliers:suppliersHTML,purchases:purchasesHTML,quotations:quotationsHTML,returns:returnsHTML,cashbook:cashbookHTML,branches:branchesHTML}[v]||overviewHTML)();
 bindView();
}
function overviewHTML(){
 const sales=state.data.bills.reduce((s,b)=>s+(+b.total||0),0),paid=state.data.bills.reduce((s,b)=>s+(+b.paid||0),0);
 $("#workspace").innerHTML=`<div class="welcome-row"><div><h3>Good day, ${esc((state.user.displayName||state.user.email||"Shop owner").split("@")[0])}</h3><p>Here's what's happening with your shop.</p></div><button class="btn btn-primary" data-go="billing">＋ Create bill</button></div><div class="stat-grid">${stat("Total sales",money(sales),"▤")}${stat("Udhar to collect",money(totalDue()),"₹")}${stat("Customers",state.data.customers.length,"♙")}${stat("Bills created",state.data.bills.length,"▦")}</div><div class="panel" style="margin-top:16px"><div class="panel-head"><h3>Quick actions</h3></div><div class="quick-actions"><button class="quick-action" data-go="billing"><span>＋</span><b>Create a bill</b></button><button class="quick-action" data-go="customers"><span>♙</span><b>Add customer</b></button><button class="quick-action" data-go="khata"><span>₹</span><b>Check udhar</b></button><button class="quick-action" data-go="settings"><span>⚙</span><b>Shop settings</b></button></div></div><div class="content-grid"><div class="panel"><div class="panel-head"><h3>Recent bills</h3></div>${billTable(state.data.bills.slice().sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,5))}</div><div class="panel"><div class="panel-head"><h3>Business snapshot</h3></div><p class="muted-note">Collected: <b>${money(paid)}</b></p><p class="muted-note">Outstanding: <b>${money(totalDue())}</b></p><p class="muted-note">Inventory items: <b>${state.data.products.length}</b></p></div></div>`;
}
function stat(label,value,icon){return `<div class="stat-card"><div class="stat-top">${label}<span class="stat-icon">${icon}</span></div><strong>${value}</strong><small>All-time account summary</small></div>`}
function billTable(arr){
 if(!arr.length)return'<div class="empty-state"><b>No bills yet</b>Your invoices will appear here after you create one.</div>';
 return `<div class="table-wrap"><table><thead><tr><th>Bill no.</th><th>Customer</th><th>Date</th><th>Total</th><th>Due</th><th></th></tr></thead><tbody>${arr.map(b=>`<tr><td>${esc(b.no)}</td><td>${esc(b.customer||"Walk-in")}</td><td>${esc(b.date||"")}</td><td>${money(b.total)}</td><td>${money(b.balance)}</td><td><button data-invoice="${b.id}">PDF</button></td></tr>`).join("")}</tbody></table></div>`;
}
function billingHTML(){
 const prodOptions=state.data.products.map(p=>`<option value="${esc(p.name)}">${esc(p.name)}</option>`).join("");
 $("#workspace").innerHTML=`<div class="page-title"><div><h3>Create invoice</h3><p>Add products from inventory or type item names manually.</p></div><button class="btn btn-outline" id="clearBill">Clear</button></div><div class="bill-layout"><div class="bill-items"><div class="panel"><div class="panel-head"><h3>Customer details</h3><span class="muted-note">Optional for walk-in</span></div><div class="field-grid"><div class="field"><label>Customer name</label><input id="billCustomer" list="customerOptions" placeholder="Customer name"><datalist id="customerOptions">${state.data.customers.map(c=>`<option value="${esc(c.name)}">`).join("")}</datalist></div><div class="field"><label>Mobile number</label><input id="billMobile" type="tel" placeholder="Mobile number"></div><div class="field"><label>Invoice number</label><input id="billNumber" value="INV-${String(state.data.bills.length+1).padStart(4,"0")}"></div><div class="field"><label>Bill date</label><input id="billDate" type="date" value="${new Date().toISOString().slice(0,10)}"></div></div></div><div class="panel"><div class="bill-toolbar"><h4>Items in this bill</h4><button class="add-item" id="addItem">＋ Add item manually</button></div><div class="item-row head"><span>ITEM NAME</span><span>QTY</span><span>RATE ₹</span><span>AMOUNT</span><span></span></div><div id="itemRows">${state.items.map(itemRow).join("")}</div><div class="field-grid" style="margin-top:15px"><div class="field"><label>Discount ₹</label><input id="billDiscount" type="number" min="0" value="0"></div><div class="field"><label>Payment received ₹</label><input id="billPaid" type="number" min="0" value="0"></div></div></div><div class="panel"><div class="field"><label>Notes</label><textarea id="billNotes" placeholder="Thank you for your business."></textarea></div></div></div><aside class="panel bill-summary"><div class="panel-head"><h3>Bill summary</h3></div><div class="summary-line"><span>Subtotal</span><b id="subtotalValue">₹0.00</b></div><div class="summary-line"><span>Discount</span><b id="discountValue">₹0.00</b></div><div class="summary-line total"><span>Total</span><b id="totalValue">₹0.00</b></div><div class="summary-line"><span>Paid</span><b id="paidValue">₹0.00</b></div><div class="summary-line balance"><span>Balance due</span><b id="balanceValue">₹0.00</b></div><div class="action-row"><button class="btn btn-primary" id="saveBill">Save bill</button><button class="btn btn-outline" id="previewBill">PDF</button></div><button class="btn btn-outline full" id="shareBill" style="margin-top:9px">Share on WhatsApp</button><p class="muted-note">PDF includes shop details, BazaarBook branding and signature/stamp when uploaded.</p></aside></div>`;
}
function itemRow(x,i){
 return `<div class="item-row" data-index="${i}"><input class="item-name" list="productOptions" placeholder="Item name" value="${esc(x.name)}"><input class="item-qty" type="number" min=".01" step="any" value="${x.qty||1}"><input class="item-rate" type="number" min="0" step=".01" placeholder="0.00" value="${x.rate||""}"><span class="amount-cell">${money((+x.qty||0)*(+x.rate||0))}</span><button class="remove-item" title="Remove">×</button></div>`;
}
function totals(){
 const subtotal=state.items.reduce((s,x)=>s+(+x.qty||0)*(+x.rate||0),0),discount=Math.max(0,+$("#billDiscount")?.value||0),total=Math.max(0,subtotal-discount),paid=Math.min(total,Math.max(0,+$("#billPaid")?.value||0));
 return{subtotal,discount,total,paid,balance:total-paid};
}
function calcBill(){
 const t=totals();
 ["subtotalValue","discountValue","totalValue","paidValue","balanceValue"].forEach((id,i)=>$("#"+id).textContent=money([t.subtotal,t.discount,t.total,t.paid,t.balance][i]));
 $$(".item-row[data-index]").forEach(r=>{const i=+r.dataset.index;if(state.items[i])r.querySelector(".amount-cell").textContent=money((+state.items[i].qty||0)*(+state.items[i].rate||0))});
}
function bindBilling(){
 if(!$("#addItem"))return;
 $("#addItem").onclick=()=>{
  state.items.push({name:"",qty:1,rate:0});
  $("#itemRows").insertAdjacentHTML("beforeend",itemRow(state.items.at(-1),state.items.length-1));
  bindItemRows();calcBill();
 };
 bindItemRows();
 ["billDiscount","billPaid"].forEach(id=>$("#"+id).oninput=calcBill);
 $("#clearBill").onclick=()=>{state.items=[{name:"",qty:1,rate:0}];renderView("billing")};
 $("#saveBill").onclick=saveBill;
 $("#previewBill").onclick=()=>previewInvoice(makeBillObject());
 $("#shareBill").onclick=shareBill;calcBill();
}
function bindItemRows(){
 $$("#itemRows .item-row").forEach(r=>{
  const i=+r.dataset.index;
  r.querySelector(".item-name").oninput=e=>{
   state.items[i].name=e.target.value;
   const p=state.data.products.find(x=>x.name.toLowerCase()===e.target.value.toLowerCase());
   if(p&&(!state.items[i].rate||state.items[i].rate===0)){
    state.items[i].rate=+p.price||0;r.querySelector(".item-rate").value=p.price||0;calcBill();
   }
  };
  r.querySelector(".item-qty").oninput=e=>{state.items[i].qty=+e.target.value;calcBill()};
  r.querySelector(".item-rate").oninput=e=>{state.items[i].rate=+e.target.value;calcBill()};
  r.querySelector(".remove-item").onclick=()=>{
   state.items.splice(i,1);if(!state.items.length)state.items.push({name:"",qty:1,rate:0});renderView("billing");
  };
 });
}
function makeBillObject(){
 const t=totals(),items=state.items.filter(x=>x.name.trim()&&+x.qty>0).map(x=>({name:x.name.trim(),qty:+x.qty,rate:+x.rate,amount:+x.qty*+x.rate}));
 return{no:$("#billNumber").value.trim(),date:$("#billDate").value,customer:$("#billCustomer").value.trim(),mobile:$("#billMobile").value.trim(),items,...t,notes:$("#billNotes").value.trim()};
}
function validBill(b){
 if(!b.items.length){toast("Add at least one item with a name and quantity.");return false}
 if(!b.no){toast("Enter invoice number.");return false}
 if(b.paid>b.total){toast("Payment cannot exceed bill total.");return false}
 return true;
}
async function saveBill(){
 const b=makeBillObject();if(!validBill(b))return;
 if(state.data.bills.some(x=>x.no===b.no)){toast("This invoice number already exists.");return}
 const matched=b.items.map(it=>({it,p:state.data.products.find(p=>p.name.toLowerCase()===it.name.toLowerCase())})).filter(x=>x.p);
 const deductions=new Map();for(const x of matched)deductions.set(x.p.id,(deductions.get(x.p.id)||0)+x.it.qty);
 for(const [id,qty] of deductions){const p=state.data.products.find(x=>x.id===id);if((+p.stock||0)<qty){toast(`Insufficient stock for ${p.name}. Available: ${p.stock||0}`);return}}
 try{
  const batch=db.batch(),billRef=userCol("bills").doc();
  b.createdAt=Date.now();b.userId=state.user.uid;batch.set(billRef,b);
  for(const [id,qty] of deductions){const p=state.data.products.find(x=>x.id===id);batch.update(userCol("products").doc(id),{stock:(+p.stock||0)-qty})}
  let customer=state.data.customers.find(x=>x.name.toLowerCase()===b.customer.toLowerCase());
  if(b.customer){
   if(!customer){const cr={name:b.customer,phone:b.mobile,balance:b.balance,createdAt:Date.now()};const crRef=userCol("customers").doc();batch.set(crRef,cr);customer={id:crRef.id,...cr}}
   else{customer.balance=(+customer.balance||0)+b.balance;batch.update(userCol("customers").doc(customer.id),{balance:customer.balance})}
  }
  let transactionRecord=null;
  if(b.paid>0){const txRef=userCol("transactions").doc();transactionRecord={id:txRef.id,type:"income",amount:b.paid,note:`Payment for ${b.no}`,customer:b.customer,date:b.date,createdAt:Date.now()};batch.set(txRef,transactionRecord)}
  await batch.commit();
  for(const [id,qty] of deductions){const p=state.data.products.find(x=>x.id===id);p.stock=(+p.stock||0)-qty}
  if(b.customer&&!state.data.customers.some(x=>x.name.toLowerCase()===b.customer.toLowerCase()))state.data.customers.push(customer);
  if(transactionRecord)state.data.transactions.push(transactionRecord);
  b.id=billRef.id;state.data.bills.push(b);
  toast("Bill saved; matching inventory stock updated.");previewInvoice(b);
  state.items=[{name:"",qty:1,rate:0}];await loadData();renderView("billing");
 }catch(e){toast("Could not save bill: "+e.message)}
}
function invoiceHTML(b){
 const shop=state.shop;
 return `<div class="invoice"><div class="invoice-head"><img src="assets/bazaarbook-logo.png"><div class="invoice-shop"><h1>${esc(shop.name||"SHOP NAME")}</h1><p>${esc(shop.address||"")}</p><p>GSTIN: ${esc(shop.gstin||"—")} | Mobile: ${esc(shop.phone||"—")}</p></div><div class="invoice-title">Invoice</div></div><div class="invoice-meta">Invoice No: ${esc(b.no)}<br>Date: ${esc(b.date||"")}</div><div class="invoice-customer band"><b>Bill To</b><br>Customer: ${esc(b.customer||"Walk-in")}<br>Mobile: ${esc(b.mobile||"—")}</div><table><thead><tr><th>Sr.</th><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${b.items.map((x,i)=>`<tr><td>${i+1}</td><td>${esc(x.name)}</td><td>${x.qty}</td><td>${money(x.rate)}</td><td>${money(x.amount)}</td></tr>`).join("")}<tr class="band"><td></td><td><b>Total</b></td><td></td><td></td><td><b>${money(b.total)}</b></td></tr></tbody></table><div class="invoice-bottom"><div class="invoice-notes"><div><b>Total in words</b><p>${money(b.total)}</p><b>Notes</b><p>${esc(b.notes||"Thank you for your business.")}</p><b>Terms & Conditions</b><p>${esc(shop.terms||"General Terms & Conditions apply.")}</p></div></div><div class="invoice-sign"><div><b>Subtotal:</b> ${money(b.subtotal)}<br><b>Discount:</b> ${money(b.discount)}<br><b>Total:</b> ${money(b.total)}<br><b>Paid:</b> ${money(b.paid)}<br><b>Balance:</b> ${money(b.balance)}</div>${shop.signature?`<img src="${shop.signature}" alt="Signature">`:""}<span>Authorized signature / seal</span></div></div><div class="invoice-powered">*This is a computer generated receipt — Bill by BazaarBook</div></div>`;
}
/* ---------- PROFESSIONAL MULTI-PAGE INVOICE PDF ---------- */

function amountInWords(amount){
 const ones=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
 const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
 function underThousand(n){
  let out="";
  if(n>=100){out+=ones[Math.floor(n/100)]+" Hundred";n%=100;if(n)out+=" ";}
  if(n>=20){out+=tens[Math.floor(n/10)];if(n%10)out+=" "+ones[n%10]}
  else if(n>0)out+=ones[n];
  return out;
 }
 function integerWords(n){
  if(n===0)return "Zero";
  const parts=[];
  const crore=Math.floor(n/10000000);n%=10000000;
  const lakh=Math.floor(n/100000);n%=100000;
  const thousand=Math.floor(n/1000);n%=1000;
  if(crore)parts.push(underThousand(crore)+" Crore");
  if(lakh)parts.push(underThousand(lakh)+" Lakh");
  if(thousand)parts.push(underThousand(thousand)+" Thousand");
  if(n)parts.push(underThousand(n));
  return parts.join(" ");
 }
 const value=Math.max(0,Number(amount)||0);
 const rupees=Math.floor(value+0.000001);
 const paise=Math.round((value-rupees)*100);
 let result=integerWords(rupees)+" Rupees";
 if(paise)result+=" and "+integerWords(paise)+" Paise";
 return result+" Only";
}

async function makePdfBlob(b){
 const {jsPDF}=window.jspdf||{};
 if(!jsPDF)throw new Error("PDF library did not load. Check your internet connection.");

 const doc=new jsPDF({unit:"mm",format:"a4"});
 const PAGE_W=210,PAGE_H=297;
 const LEFT=14,RIGHT=196,WIDTH=182;
 const BOTTOM=270;
 let y=14,pageNo=1;
 const shop=state.shop||{};

 const font=(style="normal",size=9)=>{
  doc.setFont("helvetica",style);doc.setFontSize(size);
 };

 const addFooter=()=>{
  font("normal",7);
  doc.setTextColor(110,110,110);
  doc.text("This is a computer generated receipt — Bill by BazaarBook",105,287,{align:"center"});
  doc.text(`Page ${pageNo}`,RIGHT,287,{align:"right"});
  doc.setTextColor(0,0,0);
 };

 const drawLogo=async()=>{
  try{
   const img=new Image();
   img.src="assets/bazaarbook-logo.png";
   await new Promise((resolve,reject)=>{
    img.onload=resolve;
    img.onerror=reject;
   });
   const canvas=document.createElement("canvas");
   canvas.width=img.naturalWidth;
   canvas.height=img.naturalHeight;
   canvas.getContext("2d").drawImage(img,0,0);
   doc.addImage(canvas.toDataURL("image/png"),"PNG",LEFT,14,27,23);
  }catch(e){}
 };

 function drawTableHeader(){
  doc.setFillColor(232,237,249);
  doc.setDrawColor(150,160,175);
  doc.rect(LEFT,y,WIDTH,8,"F");
  font("bold",8.5);
  doc.text("Sr.",LEFT+2,y+5.2);
  doc.text("Item",LEFT+14,y+5.2);
  doc.text("Qty",LEFT+112,y+5.2,{align:"center"});
  doc.text("Rate",LEFT+145,y+5.2,{align:"right"});
  doc.text("Amount",RIGHT-2,y+5.2,{align:"right"});
  y+=8;
 }

 function drawInvoiceMeta(){
  font("bold",9);
  doc.text(`Invoice No: ${String(b.no||"—")}`,LEFT,y);
  font("normal",9);
  doc.text(`Date: ${String(b.date||"—")}`,RIGHT,y,{align:"right"});
  y+=8;

  doc.setFillColor(232,237,249);
  doc.rect(LEFT,y,WIDTH,7,"F");
  font("bold",9);
  doc.text("BILL TO",LEFT+2,y+4.8);
  y+=11;

  font("normal",9);
  const customer=doc.splitTextToSize(`Customer: ${b.customer||"Walk-in"}`,105);
  const mobile=doc.splitTextToSize(`Mobile: ${b.mobile||"—"}`,65);
  doc.text(customer,LEFT,y);
  doc.text(mobile,RIGHT,y,{align:"right"});
  y+=Math.max(customer.length,mobile.length)*4.5+5;
  drawTableHeader();
 }

 function drawMainHeader(){
  y=14;
  doc.setDrawColor(40,60,90);
  doc.setLineWidth(.4);

  font("bold",18);
  const shopLines=doc.splitTextToSize(String(shop.name||"SHOP NAME"),105);
  doc.text(shopLines,105,21,{align:"center"});

  let sy=21+shopLines.length*7;
  font("normal",8);
  const addressLines=doc.splitTextToSize(String(shop.address||""),105);
  if(addressLines.length){
   doc.text(addressLines,105,sy,{align:"center"});
   sy+=addressLines.length*4;
  }

  doc.text(`GSTIN: ${shop.gstin||"—"}  |  Mobile: ${shop.phone||"—"}`,105,sy+1,{align:"center"});

  font("bold",16);
  doc.text("INVOICE",RIGHT,21,{align:"right"});

  y=Math.max(43,sy+8);
  doc.line(LEFT,y,RIGHT,y);
  y+=7;
  drawInvoiceMeta();
 }

 function addPage(){
  addFooter();
  doc.addPage();
  pageNo++;
  y=14;

  font("bold",12);
  doc.text(String(shop.name||"BAZAARBOOK"),LEFT,y+5);
  font("normal",8);
  doc.text(`Invoice ${b.no||""} — Continued`,RIGHT,y+5,{align:"right"});
  y+=9;
  doc.setDrawColor(150,160,175);
  doc.line(LEFT,y,RIGHT,y);
  y+=5;
  drawTableHeader();
 }

 await drawLogo();
 drawMainHeader();

 const col={
  sr:LEFT+2,
  item:LEFT+14,
  qty:LEFT+112,
  rate:LEFT+145,
  amount:RIGHT-2
 };
 const itemWidth=94;

 for(let i=0;i<(b.items||[]).length;i++){
  const item=b.items[i];
  const lines=doc.splitTextToSize(String(item.name||""),itemWidth);
  const rowHeight=Math.max(8,lines.length*4.2+3);

  if(y+rowHeight>BOTTOM)addPage();

  const top=y;
  font("normal",8.5);
  doc.text(String(i+1),col.sr,top+5);
  doc.text(lines,col.item,top+5);
  doc.text(String(item.qty??""),col.qty,top+5,{align:"center"});
  doc.text(money(item.rate),col.rate,top+5,{align:"right"});
  doc.text(money(item.amount),col.amount,top+5,{align:"right"});

  y+=rowHeight;
  doc.setDrawColor(215,220,228);
  doc.line(LEFT,y,RIGHT,y);
 }

 /* Closing section */
 y+=5;
 const notes=String(b.notes||"Thank you for your business.");
 const terms=String(shop.terms||"General Terms & Conditions apply.");
 const leftWidth=104;
 const notesLines=doc.splitTextToSize(notes,leftWidth);
 const termsLines=doc.splitTextToSize(terms,leftWidth);
 const wordsLines=doc.splitTextToSize(amountInWords(b.total),leftWidth);

 const leftBlocks=[
  {title:"Total in words",lines:wordsLines},
  {title:"Notes",lines:notesLines},
  {title:"Terms & Conditions",lines:termsLines}
 ];

 const summaryRows=[
  ["Subtotal",money(b.subtotal)],
  ["Discount",money(b.discount)],
  ["Total",money(b.total)],
  ["Paid",money(b.paid)],
  ["Balance due",money(b.balance)]
 ];

 let blockHeight=5;
 leftBlocks.forEach(block=>blockHeight+=5+block.lines.length*4.1+3);
 const summaryHeight=summaryRows.length*7+5;
 const closingHeight=Math.max(blockHeight,summaryHeight)+8;

 if(y+closingHeight+27>BOTTOM)addPage();

 const closingTop=y;
 const dividerX=LEFT+109;
 doc.setDrawColor(180,185,195);
 doc.line(dividerX,closingTop,dividerX,Math.min(BOTTOM,closingTop+closingHeight));

 let ly=closingTop+3;
 for(const block of leftBlocks){
  font("bold",8.5);
  doc.text(block.title,LEFT+1,ly);
  ly+=5;
  font("normal",8);
  doc.text(block.lines,LEFT+1,ly);
  ly+=block.lines.length*4.1+4;
 }

 let ry=closingTop+5;
 summaryRows.forEach((row,index)=>{
  if(index===2){
   doc.setDrawColor(80,95,120);
   doc.line(dividerX+4,ry-4,RIGHT,ry-4);
   font("bold",11);
  }else{
   font(index===4?"bold":"normal",9);
  }
  doc.text(row[0],dividerX+5,ry);
  doc.text(row[1],RIGHT-1,ry,{align:"right"});
  ry+=7;
 });

 y=Math.max(ly,ry,closingTop+closingHeight)+8;

 /* Authorized signature */
 if(y+28>BOTTOM)addPage();

 if(shop.signature){
  try{
   const format=String(shop.signature).startsWith("data:image/jpeg")?"JPEG":"PNG";
   doc.addImage(shop.signature,format,RIGHT-43,y,32,16);
  }catch(e){
   console.warn("Signature image could not be added:",e);
  }
 }

 doc.setDrawColor(80,80,80);
 doc.line(RIGHT-55,y+19,RIGHT,y+19);
 font("bold",8);
 doc.text("Authorized signature / seal",RIGHT-27.5,y+24,{align:"center"});

 /* Footer and page numbering */
 const totalPages=doc.getNumberOfPages();
 for(let p=1;p<=totalPages;p++){
  doc.setPage(p);
  addFooter();
 }

 return doc.output("blob");
}

async function previewInvoice(b){
 if(!b)return;
 try{
  const blob=await makePdfBlob(b);
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=`${b.no||"BazaarBook-invoice"}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
  toast("Invoice PDF downloaded.");
 }catch(e){
  console.error(e);
  toast(e.message||"Could not create invoice PDF.");
 }
}

async function shareBill(){
 const b=makeBillObject();
 if(!validBill(b))return;

 const message=`${state.shop.name||"Shop"} bill ${b.no}: Total ${money(b.total)}, paid ${money(b.paid)}, balance ${money(b.balance)}. Bill by BazaarBook.`;

 try{
  const blob=await makePdfBlob(b);
  const file=new File([blob],`${b.no||"BazaarBook-invoice"}.pdf`,{type:"application/pdf"});

  if(navigator.canShare&&navigator.canShare({files:[file]})){
   await navigator.share({files:[file],title:"BazaarBook invoice",text:message});
  }else{
   const url=URL.createObjectURL(blob);
   const a=document.createElement("a");
   a.href=url;
   a.download=file.name;
   document.body.appendChild(a);
   a.click();
   a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),5000);
   window.open("https://wa.me/?text="+encodeURIComponent(message),"_blank");
   toast("PDF downloaded. Attach it in WhatsApp.");
  }
 }catch(e){
  if(e.name!=="AbortError")toast(e.message||"Sharing was not available.");
 }
}

/* ---------- CUSTOMERS ---------- */

function customersHTML(){
 const a=state.data.customers;
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Customers</h3><p>Manage customer details and outstanding balances.</p></div></div>
 <div class="panel">
 <form id="customerForm" class="field-grid">
 <div class="field"><label>Customer name</label><input name="name" required placeholder="Full name"></div>
 <div class="field"><label>Mobile number</label><input name="phone" type="tel" placeholder="Mobile number"></div>
 <div class="field"><label>Opening balance ₹</label><input name="balance" type="number" min="0" value="0"></div>
 <div class="field"><label>Address</label><input name="address" placeholder="Optional address"></div>
 <div class="field full-field"><button class="btn btn-primary" type="submit">＋ Add customer</button></div>
 </form></div>
 <div class="panel"><div class="panel-head"><h3>Customer list</h3><b>${a.length} customers</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Name</th><th>Mobile</th><th>Balance due</th><th>Action</th></tr></thead><tbody>
 ${a.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone||"—")}</td><td>${money(c.balance)}</td><td><button data-payment="${c.id}">Record payment</button></td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No customers added yet.</div>'}</div>`;
}

function inventoryHTML(){
 const a=state.data.products;
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Inventory</h3><p>Add products and use them while creating bills.</p></div></div>
 <div class="panel"><form id="productForm" class="field-grid">
 <div class="field"><label>Product name</label><input name="name" required placeholder="Product name"></div>
 <div class="field"><label>SKU / code</label><input name="sku" placeholder="Optional"></div>
 <div class="field"><label>Selling price ₹</label><input name="price" type="number" min="0" step=".01" required></div>
 <div class="field"><label>Stock quantity</label><input name="stock" type="number" min="0" step="any" value="0"></div>
 <div class="field"><label>Purchase rate ₹</label><input name="cost" type="number" min="0" step=".01" value="0"></div>
 <div class="field"><label>Category</label><input name="category" placeholder="e.g. Grocery"></div>
 <div class="field"><label>Low stock alert at</label><input name="lowStock" type="number" min="0" step="any" value="5"></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add product</button></div>
 </form></div>
 <div class="panel"><div class="panel-head"><h3>Products</h3><b>${a.length} items</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Cost</th><th>Price</th><th>Stock status</th></tr></thead><tbody>
 ${a.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.sku||"—")}</td><td>${esc(x.category||"—")}</td><td>${money(x.cost||0)}</td><td>${money(x.price)}</td><td>${x.stock??0} ${Number(x.stock||0)<=Number(x.lowStock??5)?'<span class="status">Low stock</span>':'<span class="status paid">In stock</span>'}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No products yet.</div>'}</div>`;
}

function khataHTML(){
 const a=state.data.customers;
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Bahi khata</h3><p>Customer-wise udhar and payment records.</p></div></div>
 <div class="stat-grid">${stat("Total outstanding",money(totalDue()),"₹")}${stat("Customers",a.length,"♙")}${stat("Payments recorded",state.data.transactions.length,"✓")}${stat("Bills",state.data.bills.length,"▤")}</div>
 <div class="panel" style="margin-top:16px"><div class="panel-head"><h3>Customer balances</h3></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>Udhar balance</th><th></th></tr></thead><tbody>
 ${a.map(c=>`<tr><td>${esc(c.name)}</td><td>${esc(c.phone||"—")}</td><td>${money(c.balance)}</td><td><button data-payment="${c.id}">Add payment</button></td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">Add customers to start maintaining khata.</div>'}</div>`;
}

function financeHTML(){
 const income=state.data.transactions.filter(x=>x.type==="income").reduce((s,x)=>s+(+x.amount||0),0);
 const expense=state.data.expenses.reduce((s,x)=>s+(+x.amount||0),0);
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Income & expenses</h3><p>Record cash movement in your shop.</p></div></div>
 <div class="stat-grid">${stat("Recorded income",money(income),"↗")}${stat("Expenses",money(expense),"−")}${stat("Net movement",money(income-expense),"₹")}${stat("Outstanding udhar",money(totalDue()),"▤")}</div>
 <div class="panel" style="margin-top:16px"><form id="expenseForm" class="field-grid">
 <div class="field"><label>Expense title</label><input name="title" required placeholder="e.g. Electricity bill"></div>
 <div class="field"><label>Amount ₹</label><input name="amount" type="number" min=".01" step=".01" required></div>
 <div class="field"><label>Date</label><input name="date" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
 <div class="field"><label>Category</label><select name="category"><option>General</option><option>Rent</option><option>Utilities</option><option>Stock purchase</option><option>Transport</option><option>Other</option></select></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add expense</button></div>
 </form></div>
 <div class="panel"><div class="panel-head"><h3>Recent expenses</h3></div>
 ${state.data.expenses.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Expense</th><th>Category</th><th>Amount</th></tr></thead><tbody>
 ${state.data.expenses.slice().reverse().map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.title)}</td><td>${esc(x.category)}</td><td>${money(x.amount)}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No expenses recorded.</div>'}</div>`;
}

function reportsHTML(){
 const sales=state.data.bills.reduce((s,b)=>s+(+b.total||0),0);
 const received=state.data.bills.reduce((s,b)=>s+(+b.paid||0),0);
 const expense=state.data.expenses.reduce((s,x)=>s+(+x.amount||0),0);
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Reports</h3><p>Business totals from your saved records.</p></div><button class="btn btn-outline" id="exportCsv">Export bills CSV</button></div>
 <div class="stat-grid">${stat("Total billed",money(sales),"▤")}${stat("Payments received",money(received),"✓")}${stat("Balance due",money(totalDue()),"₹")}${stat("Expenses",money(expense),"−")}</div>
 <div class="panel" style="margin-top:16px"><h3>Financial summary</h3><p class="muted-note">Billed sales less recorded expenses: <b>${money(sales-expense)}</b></p><p class="muted-note">These are bookkeeping totals, not audited accounts or tax filings.</p></div>`;
}

function settingsHTML(){
 const s=state.shop;
 $("#workspace").innerHTML=`
 <div class="page-title"><div><h3>Shop settings</h3><p>These details appear on your BazaarBook invoices.</p></div></div>
 <div class="settings-grid">
 <div class="panel"><form id="shopForm">
 <div class="field"><label>Shop name</label><input name="name" required value="${esc(s.name)}"></div>
 <div class="field"><label>Mobile number</label><input name="phone" value="${esc(s.phone)}"></div>
 <div class="field"><label>GSTIN</label><input name="gstin" value="${esc(s.gstin)}"></div>
 <div class="field"><label>Shop address</label><textarea name="address">${esc(s.address)}</textarea></div>
 <div class="field"><label>Invoice terms</label><textarea name="terms">${esc(s.terms)}</textarea></div>
 <button class="btn btn-primary">Save shop details</button>
 </form></div>
 <div class="panel"><h3>Signature / shop stamp</h3><p class="muted-note">Upload a signature or stamp image.</p>
 <div class="field"><label>Choose image</label><input id="signatureFile" type="file" accept="image/png,image/jpeg"></div>
 ${s.signature?`<img src="${s.signature}" style="max-width:150px;max-height:90px;object-fit:contain" alt="Current signature">`:""}
 <div class="inline-actions"><button class="btn btn-outline" id="saveSignature">Save signature</button><button class="danger-btn" id="removeSignature">Remove</button></div>
 <hr style="border:0;border-top:1px solid var(--line);margin:22px 0">
 <h3>Account</h3><p class="muted-note">${esc(state.user.email||state.user.phoneNumber||"Signed in")}</p><button class="danger-btn" id="logoutSettings">Log out</button>
 </div></div>`;
}

/* ---------- SHARED FORM BINDINGS ---------- */

async function addDoc(col,obj){
 const r=await userCol(col).add({...obj,createdAt:Date.now()});
 state.data[col].push({id:r.id,...obj});
 toast("Saved successfully.");
 renderView(state.view);
}

function bindView(){
 if(state.view==="billing")bindBilling();

 if(state.view==="customers"){
  $("#customerForm").onsubmit=async e=>{
   e.preventDefault();const f=new FormData(e.target);
   const obj={name:f.get("name").trim(),phone:f.get("phone").trim(),balance:+f.get("balance")||0,address:f.get("address").trim()};
   try{await addDoc("customers",obj)}catch(err){toast("Save failed: "+err.message)}
  };
 }

 if(state.view==="inventory"){
  $("#productForm").onsubmit=async e=>{
   e.preventDefault();const f=new FormData(e.target);
   const obj={name:f.get("name").trim(),sku:f.get("sku").trim(),price:+f.get("price"),cost:+f.get("cost")||0,category:String(f.get("category")||"").trim(),lowStock:+f.get("lowStock")||5,stock:+f.get("stock")||0};
   try{await addDoc("products",obj)}catch(err){toast("Save failed: "+err.message)}
  };
 }

 if(state.view==="finance"){
  $("#expenseForm").onsubmit=async e=>{
   e.preventDefault();const f=new FormData(e.target);
   const obj={title:f.get("title").trim(),amount:+f.get("amount"),date:f.get("date"),category:f.get("category")};
   try{await addDoc("expenses",obj)}catch(err){toast("Save failed: "+err.message)}
  };
 }

 if(state.view==="settings"){
  $("#shopForm").onsubmit=async e=>{
   e.preventDefault();const f=new FormData(e.target);
   state.shop={...state.shop,name:f.get("name").trim(),phone:f.get("phone").trim(),gstin:f.get("gstin").trim(),address:f.get("address").trim(),terms:f.get("terms").trim()};
   try{await saveShop();$("#sideShopName").textContent=state.shop.name;toast("Shop details saved.")}
   catch(err){toast("Could not save settings: "+err.message)}
  };

  $("#saveSignature").onclick=async()=>{
   const file=$("#signatureFile").files[0];
   if(!file){toast("Choose an image first.");return}
   if(file.size>700000){toast("Please use an image under 700 KB.");return}
   const reader=new FileReader();
   reader.onload=async()=>{
    state.shop.signature=reader.result;
    try{await saveShop();renderView("settings");toast("Signature saved.")}
    catch(e){toast(e.message)}
   };
   reader.readAsDataURL(file);
  };

  $("#removeSignature").onclick=async()=>{
   state.shop.signature="";
   await saveShop();
   renderView("settings");
  };
  $("#logoutSettings").onclick=logout;
 }

 if(state.view==="reports")$("#exportCsv").onclick=exportCsv;

 $$("[data-payment]").forEach(b=>b.onclick=()=>recordPayment(b.dataset.payment));
 $$("[data-invoice]").forEach(b=>b.onclick=()=>{
  const x=state.data.bills.find(x=>x.id===b.dataset.invoice);
  if(x)previewInvoice(x);
 });
}

async function recordPayment(id){
 const c=state.data.customers.find(x=>x.id===id);
 if(!c)return;

 const raw=prompt(`Payment received from ${c.name}. Outstanding: ${money(c.balance)}\nEnter amount:`);
 if(raw===null)return;
 const amount=+raw;
 if(!(amount>0)||amount>(+c.balance||0)){
  toast("Enter a valid amount not greater than outstanding balance.");
  return;
 }

 try{
  const newBalance=(+c.balance||0)-amount;
  const tx={type:"income",amount,customer:c.name,note:"Khata payment",date:new Date().toISOString().slice(0,10),createdAt:Date.now()};
  const batch=db.batch(),txRef=userCol("transactions").doc();
  batch.update(userCol("customers").doc(id),{balance:newBalance});
  batch.set(txRef,tx);
  await batch.commit();
  c.balance=newBalance;
  state.data.transactions.push({id:txRef.id,...tx});
  toast("Payment recorded.");
  renderView(state.view);
 }catch(e){toast(e.message)}
}

function exportCsv(){
 const rows=[
  ["Invoice","Date","Customer","Mobile","Total","Paid","Balance"],
  ...state.data.bills.map(b=>[b.no,b.date,b.customer,b.mobile,b.total,b.paid,b.balance])
 ];
 const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");
 a.href=url;a.download="bazaarbook-bills.csv";a.click();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
}

async function logout(){
 if(auth)await auth.signOut();
 state.user=null;
 state.data={customers:[],products:[],bills:[],transactions:[],expenses:[],suppliers:[],purchases:[],quotations:[],returns:[],branches:[],staff:[],cashbook:[]};
 page("landingPage");
}

/* ---------- BAZAARBOOK PRO MODULES ---------- */

function modulePanel(title,desc,form,table){
 return `<div class="page-title"><div><h3>${title}</h3><p>${desc}</p></div></div>${form}<div class="panel" style="margin-top:14px">${table}</div>`;
}

function suppliersHTML(){
 const a=state.data.suppliers;
 $("#workspace").innerHTML=modulePanel("Suppliers","Maintain vendor contacts and payable balances.",`
 <div class="panel"><form id="supplierForm" class="field-grid">
 <div class="field"><label>Supplier name</label><input name="name" required></div>
 <div class="field"><label>Mobile</label><input name="phone"></div>
 <div class="field"><label>GSTIN</label><input name="gstin"></div>
 <div class="field"><label>Opening payable ₹</label><input name="balance" type="number" min="0" step=".01" value="0"></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add supplier</button></div>
 </form></div>`,
 `<div class="panel-head"><h3>Supplier directory</h3><b>${a.length} suppliers</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Supplier</th><th>Mobile</th><th>GSTIN</th><th>Payable</th></tr></thead><tbody>
 ${a.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.phone||"—")}</td><td>${esc(x.gstin||"—")}</td><td>${money(x.balance||0)}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No suppliers added yet.</div>'}`);
}

function purchasesHTML(){
 const a=state.data.purchases;
 $("#workspace").innerHTML=modulePanel("Purchase entry","Record supplier purchases and update inventory quantities.",`
 <div class="panel"><form id="purchaseForm" class="field-grid">
 <div class="field"><label>Supplier</label><select name="supplier" required><option value="">Choose supplier</option>${state.data.suppliers.map(x=>`<option>${esc(x.name)}</option>`).join("")}</select></div>
 <div class="field"><label>Invoice / reference</label><input name="reference" required></div>
 <div class="field"><label>Product</label><select name="product" required><option value="">Choose product</option>${state.data.products.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")}</select></div>
 <div class="field"><label>Quantity</label><input name="qty" type="number" min=".001" step="any" required></div>
 <div class="field"><label>Purchase rate ₹</label><input name="rate" type="number" min="0" step=".01" required></div>
 <div class="field"><label>Date</label><input name="date" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Save purchase</button></div>
 </form></div>`,
 `<div class="panel-head"><h3>Purchase register</h3><b>${a.length} entries</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Supplier</th><th>Reference</th><th>Product</th><th>Qty</th><th>Amount</th></tr></thead><tbody>
 ${a.slice().reverse().map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.supplier)}</td><td>${esc(x.reference)}</td><td>${esc(x.productName)}</td><td>${x.qty}</td><td>${money(x.amount)}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No purchase entries yet.</div>'}`);
}

function quotationsHTML(){
 const a=state.data.quotations;
 $("#workspace").innerHTML=modulePanel("Quotations","Save estimates before converting them into invoices.",`
 <div class="panel"><form id="quotationForm" class="field-grid">
 <div class="field"><label>Quotation number</label><input name="no" required value="QT-${String(a.length+1).padStart(4,"0")}"></div>
 <div class="field"><label>Customer</label><input name="customer" required></div>
 <div class="field"><label>Mobile</label><input name="phone"></div>
 <div class="field"><label>Amount ₹</label><input name="amount" type="number" min=".01" step=".01" required></div>
 <div class="field"><label>Valid until</label><input name="validUntil" type="date"></div>
 <div class="field full-field"><label>Notes</label><textarea name="notes"></textarea></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Save quotation</button></div>
 </form></div>`,
 `<div class="panel-head"><h3>Quotation register</h3><b>${a.length} quotations</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Number</th><th>Customer</th><th>Amount</th><th>Valid until</th><th>Status</th></tr></thead><tbody>
 ${a.slice().reverse().map(x=>`<tr><td>${esc(x.no)}</td><td>${esc(x.customer)}</td><td>${money(x.amount)}</td><td>${esc(x.validUntil||"—")}</td><td>${esc(x.status||"Draft")}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No quotations saved.</div>'}`);
}

function returnsHTML(){
 const a=state.data.returns;
 $("#workspace").innerHTML=modulePanel("Sales returns","Register returned goods for tracking and stock reconciliation.",`
 <div class="panel"><form id="returnForm" class="field-grid">
 <div class="field"><label>Original invoice number</label><input name="invoice" required></div>
 <div class="field"><label>Customer</label><input name="customer"></div>
 <div class="field"><label>Product name</label><input name="product" required></div>
 <div class="field"><label>Quantity returned</label><input name="qty" type="number" min=".001" step="any" required></div>
 <div class="field"><label>Refund / credit ₹</label><input name="amount" type="number" min="0" step=".01" required></div>
 <div class="field"><label>Reason</label><input name="reason"></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Record return</button></div>
 </form></div>`,
 `<div class="panel-head"><h3>Return register</h3><b>${a.length} returns</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Product</th><th>Qty</th><th>Credit</th><th>Reason</th></tr></thead><tbody>
 ${a.slice().reverse().map(x=>`<tr><td>${esc(x.invoice)}</td><td>${esc(x.customer||"—")}</td><td>${esc(x.product)}</td><td>${x.qty}</td><td>${money(x.amount)}</td><td>${esc(x.reason||"—")}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No returns recorded.</div>'}`);
}

function cashbookHTML(){
 const a=state.data.cashbook;
 const sum=x=>x.reduce((n,t)=>n+(t.direction==="In"?+t.amount:-(+t.amount)),0);
 $("#workspace").innerHTML=modulePanel("Cash & bank book","Track cash and bank movements. This is a manual register, separate from bank feeds.",`
 <div class="stat-grid">${stat("Cash balance",money(sum(a.filter(x=>x.account==="Cash"))),"₹")}${stat("Bank balance",money(sum(a.filter(x=>x.account==="Bank"))),"▣")}</div>
 <div class="panel" style="margin-top:14px"><form id="cashbookForm" class="field-grid">
 <div class="field"><label>Account</label><select name="account"><option>Cash</option><option>Bank</option></select></div>
 <div class="field"><label>Direction</label><select name="direction"><option>In</option><option>Out</option></select></div>
 <div class="field"><label>Amount ₹</label><input name="amount" type="number" min=".01" step=".01" required></div>
 <div class="field"><label>Date</label><input name="date" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
 <div class="field full-field"><label>Description</label><input name="note" required></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add entry</button></div>
 </form></div>`,
 `<div class="panel-head"><h3>Account register</h3><b>${a.length} entries</b></div>
 ${a.length?`<div class="table-wrap"><table><thead><tr><th>Date</th><th>Account</th><th>Direction</th><th>Description</th><th>Amount</th></tr></thead><tbody>
 ${a.slice().reverse().map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.account)}</td><td>${esc(x.direction)}</td><td>${esc(x.note)}</td><td>${money(x.amount)}</td></tr>`).join("")}
 </tbody></table></div>`:'<div class="empty-state">No cash or bank entries.</div>'}`);
}

function branchesHTML(){
 const a=state.data.branches,st=state.data.staff;
 $("#workspace").innerHTML=modulePanel("Branches & staff","Keep branch and staff directory records. Multi-branch data separation and permission enforcement require a dedicated branch-aware backend rollout.",`
 <div class="settings-grid">
 <div class="panel"><form id="branchForm" class="field-grid">
 <div class="field full-field"><label>Branch name</label><input name="name" required></div>
 <div class="field full-field"><label>Address</label><input name="address"></div>
 <div class="field full-field"><label>Phone</label><input name="phone"></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add branch</button></div>
 </form></div>
 <div class="panel"><form id="staffForm" class="field-grid">
 <div class="field full-field"><label>Staff name</label><input name="name" required></div>
 <div class="field full-field"><label>Mobile / email</label><input name="contact"></div>
 <div class="field full-field"><label>Role (record only)</label><select name="role"><option>Cashier</option><option>Manager</option><option>Inventory staff</option></select></div>
 <div class="field full-field"><button class="btn btn-primary">＋ Add staff record</button></div>
 </form></div></div>`,
 `<div class="panel-head"><h3>Branches (${a.length}) · Staff (${st.length})</h3></div>
 <div class="table-wrap"><table><thead><tr><th>Type</th><th>Name</th><th>Contact / address</th><th>Role</th></tr></thead><tbody>
 ${a.map(x=>`<tr><td>Branch</td><td>${esc(x.name)}</td><td>${esc(x.address||x.phone||"—")}</td><td>—</td></tr>`).join("")}
 ${st.map(x=>`<tr><td>Staff</td><td>${esc(x.name)}</td><td>${esc(x.contact||"—")}</td><td>${esc(x.role)}</td></tr>`).join("")}
 </tbody></table></div>`);
}

/* ---------- PRO MODULE FORM BINDINGS ---------- */

const _bindViewOriginal=bindView;
bindView=function(){
 _bindViewOriginal();

 const bindForm=(id,col,mapper)=>{
  const f=$("#"+id);
  if(f)f.onsubmit=async e=>{
   e.preventDefault();const d=new FormData(f);
   try{await addDoc(col,mapper(d))}
   catch(err){toast("Save failed: "+err.message)}
  };
 };

 bindForm("supplierForm","suppliers",d=>({
  name:String(d.get("name")).trim(),
  phone:String(d.get("phone")||"").trim(),
  gstin:String(d.get("gstin")||"").trim(),
  balance:+d.get("balance")||0
 }));

 bindForm("quotationForm","quotations",d=>({
  no:String(d.get("no")).trim(),
  customer:String(d.get("customer")).trim(),
  phone:String(d.get("phone")||"").trim(),
  amount:+d.get("amount"),
  validUntil:String(d.get("validUntil")||""),
  notes:String(d.get("notes")||""),
  status:"Draft"
 }));

 bindForm("branchForm","branches",d=>({
  name:String(d.get("name")).trim(),
  address:String(d.get("address")||"").trim(),
  phone:String(d.get("phone")||"").trim()
 }));

 bindForm("staffForm","staff",d=>({
  name:String(d.get("name")).trim(),
  contact:String(d.get("contact")||"").trim(),
  role:String(d.get("role"))
 }));

 bindForm("cashbookForm","cashbook",d=>({
  account:String(d.get("account")),
  direction:String(d.get("direction")),
  amount:+d.get("amount"),
  date:String(d.get("date")),
  note:String(d.get("note")).trim()
 }));

 const pf=$("#purchaseForm");
 if(pf)pf.onsubmit=async e=>{
  e.preventDefault();const d=new FormData(pf);
  const p=state.data.products.find(x=>x.id===d.get("product"));
  if(!p){toast("Choose a valid product.");return}
  const qty=+d.get("qty"),rate=+d.get("rate");
  if(!(qty>0)||rate<0){toast("Enter valid quantity and rate.");return}
  try{
   const obj={
    supplier:String(d.get("supplier")),
    reference:String(d.get("reference")),
    product:p.id,
    productName:p.name,
    qty,rate,amount:qty*rate,
    date:String(d.get("date"))
   };
   const batch=db.batch();
   const pr=userCol("products").doc(p.id);
   const pur=userCol("purchases").doc();
   batch.update(pr,{stock:(+p.stock||0)+qty});
   batch.set(pur,{...obj,createdAt:Date.now()});
   await batch.commit();
   p.stock=(+p.stock||0)+qty;
   state.data.purchases.push({id:pur.id,...obj});
   toast("Purchase saved and stock updated.");
   renderView("purchases");
  }catch(err){toast("Purchase save failed: "+err.message)}
 };

 const rf=$("#returnForm");
 if(rf)rf.onsubmit=async e=>{
  e.preventDefault();const d=new FormData(rf);
  const qty=+d.get("qty");
  const obj={
   invoice:String(d.get("invoice")),
   customer:String(d.get("customer")||""),
   product:String(d.get("product")),
   qty,
   amount:+d.get("amount"),
   reason:String(d.get("reason")||"")
  };
  if(!(qty>0)){toast("Enter valid return quantity.");return}
  try{
   const product=state.data.products.find(x=>x.name.toLowerCase()===obj.product.toLowerCase());
   const batch=db.batch(),rr=userCol("returns").doc();
   batch.set(rr,{...obj,createdAt:Date.now()});
   if(product)batch.update(userCol("products").doc(product.id),{stock:(+product.stock||0)+qty});
   await batch.commit();
   if(product)product.stock=(+product.stock||0)+qty;
   state.data.returns.push({id:rr.id,...obj});
   toast("Return recorded.");
   renderView("returns");
  }catch(err){toast("Return save failed: "+err.message)}
 };
};

/* ---------- GLOBAL EVENTS & STARTUP ---------- */

document.addEventListener("click",e=>{
 const a=e.target.closest("[data-open-auth]");
 if(a)openAuth(a.dataset.openAuth);

 const g=e.target.closest("[data-go]");
 if(g)renderView(g.dataset.go);

 const v=e.target.closest("[data-view]");
 if(v)renderView(v.dataset.view);
});

$("#backHome").onclick=()=>page("landingPage");
$("#authForm").onsubmit=submitAuth;
$("#googleLogin").onclick=googleLogin;
$("#logoutBtn").onclick=logout;
$("#appMenuBtn").onclick=()=>$("#sidebar").classList.toggle("open");
$("#mobileMenuBtn").onclick=()=>document.querySelector("#solutions").scrollIntoView({behavior:"smooth"});

$$(".auth-tabs button").forEach(b=>b.onclick=()=>{
 state.mode=b.dataset.authTab;
 renderAuth();
});

$$(".method").forEach(b=>b.onclick=()=>{
 state.method=b.dataset.method;
 renderAuth();
});

$("#year").textContent=new Date().getFullYear();
renderAuth();
initFirebase();
