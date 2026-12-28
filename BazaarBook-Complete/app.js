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
 if(!b.items.length)return"At least one valid item is required.";
 if(b.items.some(x=>!x.name||!(x.qty>0)||x.rate<0))return"Please check item names, quantities and rates.";
 if(!b.no)return"Invoice number is required.";
 if(b.paid<0||b.discount<0)return"Discount and paid amount cannot be negative.";
 if(b.discount>b.subtotal)return"Discount cannot be greater than subtotal.";
 return"";
}
async function saveBill(){
 const b=makeBillObject(),err=validBill(b);
 if(err){toast(err);return}
 if(!state.user||!db){toast("Please login first.");return}
 const btn=$("#saveBill");if(btn)btn.disabled=true;
 try{
  const duplicate=state.data.bills.some(x=>String(x.no).toLowerCase()===b.no.toLowerCase());
  if(duplicate)throw new Error("This invoice number already exists.");
  const billRef=userCol("bills").doc();
  const batch=db.batch();
  const billData={...b,createdAt:Date.now(),createdBy:state.user.uid};
  batch.set(billRef,billData);

  for(const item of b.items){
   const product=state.data.products.find(p=>String(p.name).toLowerCase()===item.name.toLowerCase());
   if(product){
    const ref=userCol("products").doc(product.id);
    batch.update(ref,{stock:firebase.firestore.FieldValue.increment(-item.qty),updatedAt:Date.now()});
   }
  }

  if(b.customer){
   let customer=state.data.customers.find(c=>String(c.name).toLowerCase()===b.customer.toLowerCase());
   let customerRef;
   if(customer){
    customerRef=userCol("customers").doc(customer.id);
    batch.update(customerRef,{balance:firebase.firestore.FieldValue.increment(b.balance),mobile:b.mobile||customer.mobile||""});
   }else{
    customerRef=userCol("customers").doc();
    batch.set(customerRef,{name:b.customer,mobile:b.mobile||"",balance:b.balance,createdAt:Date.now()});
   }
  }

  if(b.paid>0){
   const txRef=userCol("transactions").doc();
   batch.set(txRef,{type:"income",category:"Sales",amount:b.paid,note:"Payment received for "+b.no,customer:b.customer,date:b.date,createdAt:Date.now(),billId:billRef.id});
  }

  await batch.commit();
  state.data.bills.unshift({id:billRef.id,...billData});
  await loadData();
  toast("Bill saved successfully.");
  await previewInvoice({...billData,id:billRef.id});
  state.items=[{name:"",qty:1,rate:0}];
  renderView("billing");
 }catch(e){
  console.error(e);toast(e.message||"Could not save bill.");
 }finally{if(btn)btn.disabled=false}
}

function amountInWords(amount){
 let n=Math.round((Number(amount)||0)*100)/100;
 if(n===0)return"Zero Rupees Only";
 const ones=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
 const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
 function underThousand(v){
  let s="";
  if(v>=100){s+=ones[Math.floor(v/100)]+" Hundred ";v%=100}
  if(v>=20){s+=tens[Math.floor(v/10)]+" ";v%=10}
  if(v>0)s+=ones[v]+" ";
  return s.trim();
 }
 function integerWords(v){
  if(v===0)return"";
  let parts=[];
  const units=[[10000000,"Crore"],[100000,"Lakh"],[1000,"Thousand"],[1,""]];
  for(const [size,label] of units){
   if(v>=size){
    const q=Math.floor(v/size);v%=size;
    parts.push(underThousand(q)+(label?" "+label:""));
   }
  }
  return parts.join(" ").trim();
 }
 const rupees=Math.floor(n),paise=Math.round((n-rupees)*100);
 return integerWords(rupees)+" Rupees"+(paise?" and "+integerWords(paise)+" Paise":"")+" Only";
}

function makePdfBlob(b){
 const {jsPDF}=window.jspdf||{};
 if(!jsPDF)throw new Error("PDF library is not loaded.");
 const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4"});
 const W=210,H=297,L=14,R=196,CW=R-L;
 const BLUE=[28,57,103],DARK=[35,42,54],GREY=[105,113,125],LIGHT=[242,245,249],BORDER=[205,212,222];
 const shop=state.shop||{};
 const safe=v=>String(v??"").replace(/[^\x20-\x7E]/g," ");
 const line=(x1,y1,x2,y2,color=BORDER,width=.25)=>{doc.setDrawColor(...color);doc.setLineWidth(width);doc.line(x1,y1,x2,y2)};
 const text=(v,x,y,size=9,color=DARK,style="normal",align="left")=>{
  doc.setFont("helvetica",style);doc.setFontSize(size);doc.setTextColor(...color);doc.text(safe(v),x,y,{align});
 };
 const wrap=(v,w,size=8,style="normal")=>{
  doc.setFont("helvetica",style);doc.setFontSize(size);
  return doc.splitTextToSize(safe(v||"-"),w);
 };
 const moneyPdf=v=>"Rs. "+(Number(v)||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 let pageNo=1;
 const footer=()=>{
  const y=286;
  line(L,y-5,R,y-5,BORDER,.25);
  text("Powered by BazaarBook  |  Digital Dukaan",L,y,7,GREY);
  text("Page "+pageNo,R,y,7,GREY,"normal","right");
 };
 const header=()=>{
  text(shop.name||"YOUR SHOP",L,19,16,BLUE,"bold");
  if(shop.address)text(shop.address,L,25,8,GREY);
  if(shop.phone)text("Mobile: "+shop.phone,L,30,8,GREY);
  if(shop.gstin)text("GSTIN: "+shop.gstin,L,35,8,GREY);
  text("INVOICE",R,19,17,BLUE,"bold","right");
  line(L,40,R,40,BLUE,.7);
  text("Invoice No.: "+(b.no||"-"),L,47,9,DARK,"bold");
  text("Date: "+(b.date||"-"),R,47,9,DARK,"normal","right");
  text("BILL TO",L,58,8,BLUE,"bold");
  text(b.customer||"Walk-in Customer",L,64,10,DARK,"bold");
  if(b.mobile)text("Mobile: "+b.mobile,L,69,8,GREY);
 };
 const tableHead=y=>{
  doc.setFillColor(...BLUE);doc.rect(L,y,CW,9,"F");
  text("Sr.",L+3,y+6,8,[255,255,255],"bold");
  text("Item description",L+14,y+6,8,[255,255,255],"bold");
  text("Qty",R-55,y+6,8,[255,255,255],"bold","right");
  text("Rate",R-30,y+6,8,[255,255,255],"bold","right");
  text("Amount",R-3,y+6,8,[255,255,255],"bold","right");
 };
 const newPage=()=>{
  footer();doc.addPage();pageNo++;header();
  return 79;
 };

 header();
 let y=78;
 tableHead(y);y+=9;
 const rows=b.items||[];
 rows.forEach((item,i)=>{
  const nameLines=wrap(item.name,104,8);
  const rowH=Math.max(9,nameLines.length*4+4);
  if(y+rowH>265){y=newPage();tableHead(y);y+=9}
  if(i%2===1){doc.setFillColor(248,250,252);doc.rect(L,y,CW,rowH,"F")}
  text(String(i+1),L+3,y+5.5,8);
  doc.setFont("helvetica","normal");doc.setFontSize(8);doc.setTextColor(...DARK);
  doc.text(nameLines,L+14,y+5);
  text(String(item.qty),R-55,y+5.5,8,DARK,"normal","right");
  text(moneyPdf(item.rate),R-30,y+5.5,8,DARK,"normal","right");
  text(moneyPdf(item.amount),R-3,y+5.5,8,DARK,"bold","right");
  line(L,y+rowH,R,y+rowH);
  y+=rowH;
 });
 if(y===87&&rows.length===0){text("No items",L+14,y+5,8,GREY);y+=10}
 const subtotal=Number(b.subtotal)||0,discount=Number(b.discount)||0,total=Number(b.total)||0,paid=Number(b.paid)||0,balance=Number(b.balance)||0;
 const words=amountInWords(total);
 const notes=b.notes||"";
 const terms=shop.terms||"General Terms & Conditions apply.";
 const wordsLines=wrap(words,CW-8,8,"bold");
 const notesLines=notes?wrap(notes,91,8):[];
 const termsLines=terms?wrap(terms,91,8):[];
 const leftH=12+wordsLines.length*4+7+(notesLines.length?5+notesLines.length*4:0)+7+(termsLines.length?5+termsLines.length*4:0)+24;
 const rightH=12+5*9+8;
 const boxH=Math.max(leftH,rightH)+10;
 if(y+boxH>270)y=newPage();
 const boxY=y+4;
 const boxX=L,boxW=CW;
 doc.setDrawColor(...BORDER);doc.setLineWidth(.45);doc.roundedRect(boxX,boxY,boxW,boxH,1.5,1.5,"S");

 const leftX=L+5,leftW=101;
 let ly=boxY+9;
 text("TOTAL IN WORDS",leftX,ly,7,BLUE,"bold");ly+=5;
 doc.setFont("helvetica","bold");doc.setFontSize(8);doc.setTextColor(...DARK);
 doc.text(wordsLines,leftX,ly);ly+=wordsLines.length*4+5;
 if(notesLines.length){
  text("NOTES",leftX,ly,7,BLUE,"bold");ly+=4;
  doc.setFont("helvetica","normal");doc.setFontSize(8);doc.setTextColor(...DARK);
  doc.text(notesLines,leftX,ly);ly+=notesLines.length*4+5;
 }
 if(termsLines.length){
  text("TERMS & CONDITIONS",leftX,ly,7,BLUE,"bold");ly+=4;
  doc.setFont("helvetica","normal");doc.setFontSize(8);doc.setTextColor(...DARK);
  doc.text(termsLines,leftX,ly);ly+=termsLines.length*4+5;
 }
 const signY=boxY+boxH-10;
 line(leftX,signY-5,leftX+57,signY-5,DARK,.35);
 text("Authorized Signature / Seal",leftX,signY,7,GREY);

 const sx=L+112,sw=boxW-117,sh=62,sy=boxY+7;
 doc.setFillColor(...LIGHT);doc.roundedRect(sx,sy,sw,sh,1,1,"F");
 doc.setDrawColor(...BORDER);doc.roundedRect(sx,sy,sw,sh,1,1,"S");
 text("BILL SUMMARY",sx+5,sy+8,8,BLUE,"bold");
 const summary=[
  ["Subtotal",subtotal],["Discount",discount],["Total",total],["Paid",paid],["Balance Due",balance]
 ];
 let ry=sy+17;
 summary.forEach(([label,value],i)=>{
  if(i===2){line(sx+4,ry-4,sx+sw-4,ry-4,BLUE,.5)}
  text(label,sx+5,ry,8,i===2?BLUE:DARK,i===2?"bold":"normal");
  text(moneyPdf(value),sx+sw-5,ry,8,i===2?BLUE:DARK,"bold","right");
  ry+=9;
 });
 const totalBottom=boxY+boxH;
 if(totalBottom<270)text("Thank you for your business!",R,totalBottom+8,8,GREY,"italic","right");
 footer();
 return doc.output("blob");
}

async function previewInvoice(b){
 try{
  const blob=makePdfBlob(b),url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download=(b.no||"BazaarBook-Invoice")+".pdf";
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
 }catch(e){console.error(e);toast(e.message||"Could not generate PDF")}
}
async function shareBill(){
 const b=makeBillObject(),err=validBill(b);
 if(err){toast(err);return}
 const message=[
  "*"+(state.shop.name||"Invoice")+"*",
  "Invoice: "+b.no,
  "Date: "+b.date,
  "Customer: "+(b.customer||"Walk-in"),
  "--------------------",
  ...b.items.map((x,i)=>(i+1)+". "+x.name+" x "+x.qty+" = "+money(x.amount)),
  "--------------------",
  "Subtotal: "+money(b.subtotal),
  "Discount: "+money(b.discount),
  "*Total: "+money(b.total)+"*",
  "Paid: "+money(b.paid),
  "Due: "+money(b.balance),
  "Thank you!"
 ].join("\n");
 window.open("https://wa.me/?text="+encodeURIComponent(message),"_blank");
}
/* ---------- BAZAARBOOK UPDATED INVOICE PDF ---------- */
/* Paste this entire block at the VERY END of app.js */

async function makePdfBlob(b){
 const {jsPDF}=window.jspdf||{};
 if(!jsPDF)throw new Error("PDF library did not load. Check your internet connection.");

 const doc=new jsPDF({unit:"mm",format:"a4"});
 const W=210,H=297;
 const L=14,R=196,CW=R-L;
 const BOTTOM=272;
 const shop=state.shop||{};
 let y=14,pageNo=1;

 const font=(style="normal",size=9)=>{
  doc.setFont("helvetica",style);
  doc.setFontSize(size);
 };

 const footer=()=>{
  font("normal",7);
  doc.setTextColor(110,110,110);
  doc.text("This is a computer generated receipt — Bill by BazaarBook",105,287,{align:"center"});
  doc.text(`Page ${pageNo}`,R,287,{align:"right"});
  doc.setTextColor(0,0,0);
 };

 const addPage=(continued=true)=>{
  doc.addPage();
  pageNo++;
  y=14;

  if(continued){
   font("bold",12);
   doc.text(String(shop.name||"BAZAARBOOK"),L,y+5);
   font("normal",8);
   doc.text(`Invoice ${b.no||""} — Continued`,R,y+5,{align:"right"});
   y+=10;
   doc.setDrawColor(160,165,175);
   doc.line(L,y,R,y);
   y+=6;
  }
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
   doc.addImage(canvas.toDataURL("image/png"),"PNG",L,14,27,23);
  }catch(e){}
 };

 const drawTableHeader=()=>{
  doc.setFillColor(232,237,249);
  doc.setDrawColor(150,160,175);
  doc.rect(L,y,CW,8,"FD");

  font("bold",8.5);
  doc.text("Sr.",L+2,y+5.2);
  doc.text("Item",L+14,y+5.2);
  doc.text("Qty",L+112,y+5.2,{align:"center"});
  doc.text("Rate",L+145,y+5.2,{align:"right"});
  doc.text("Amount",R-2,y+5.2,{align:"right"});
  y+=8;
 };

 const drawMainHeader=()=>{
  y=14;

  font("bold",18);
  const shopLines=doc.splitTextToSize(String(shop.name||"SHOP NAME"),105);
  doc.text(shopLines,105,21,{align:"center"});

  let sy=21+shopLines.length*7;

  font("normal",8);
  const address=doc.splitTextToSize(String(shop.address||""),105);
  if(address.length){
   doc.text(address,105,sy,{align:"center"});
   sy+=address.length*4;
  }

  doc.text(
   `GSTIN: ${shop.gstin||"—"}  |  Mobile: ${shop.phone||"—"}`,
   105,sy+1,{align:"center"}
  );

  font("bold",16);
  doc.text("INVOICE",R,21,{align:"right"});

  y=Math.max(43,sy+8);
  doc.setDrawColor(40,60,90);
  doc.line(L,y,R,y);
  y+=7;

  font("bold",9);
  doc.text(`Invoice No: ${String(b.no||"—")}`,L,y);
  font("normal",9);
  doc.text(`Date: ${String(b.date||"—")}`,R,y,{align:"right"});
  y+=8;

  doc.setFillColor(232,237,249);
  doc.rect(L,y,CW,7,"F");
  font("bold",9);
  doc.text("BILL TO",L+2,y+4.8);
  y+=11;

  font("normal",9);
  const customer=doc.splitTextToSize(
   `Customer: ${b.customer||"Walk-in"}`,105
  );
  const mobile=doc.splitTextToSize(
   `Mobile: ${b.mobile||"—"}`,65
  );

  doc.text(customer,L,y);
  doc.text(mobile,R,y,{align:"right"});
  y+=Math.max(customer.length,mobile.length)*4.5+5;

  drawTableHeader();
 };

 await drawLogo();
 drawMainHeader();

 const col={
  sr:L+2,
  item:L+14,
  qty:L+112,
  rate:L+145,
  amount:R-2
 };

 /* ---------- ITEM TABLE WITH PAGE BREAKS ---------- */

 for(let i=0;i<(b.items||[]).length;i++){
  const item=b.items[i];
  const lines=doc.splitTextToSize(String(item.name||""),94);
  const rowHeight=Math.max(8,lines.length*4.2+3);

  if(y+rowHeight>BOTTOM){
   addPage();
   drawTableHeader();
  }

  const top=y;
  font("normal",8.5);

  doc.text(String(i+1),col.sr,top+5);
  doc.text(lines,col.item,top+5);
  doc.text(String(item.qty??""),col.qty,top+5,{align:"center"});
  doc.text(money(item.rate),col.rate,top+5,{align:"right"});
  doc.text(money(item.amount),col.amount,top+5,{align:"right"});

  y+=rowHeight;
  doc.setDrawColor(215,220,228);
  doc.line(L,y,R,y);
 }

 /* ---------- OUTER CLOSING BOX + INNER SUMMARY BOX ---------- */

 y+=6;

 const leftX=L+4;
 const leftW=98;
 const dividerX=L+108;
 const summaryX=dividerX+4;
 const summaryW=R-summaryX-4;

 const notes=String(b.notes||"Thank you for your business.");
 const terms=String(shop.terms||"General Terms & Conditions apply.");

 const blocks=[
  {
   title:"Total in Words",
   lines:doc.splitTextToSize(amountInWords(b.total),leftW)
  },
  {
   title:"Notes",
   lines:doc.splitTextToSize(notes,leftW)
  },
  {
   title:"Terms & Conditions",
   lines:doc.splitTextToSize(terms,leftW)
  }
 ];

 const summaryRows=[
  ["Subtotal",money(b.subtotal)],
  ["Discount",money(b.discount)],
  ["Total",money(b.total)],
  ["Paid",money(b.paid)],
  ["Balance Due",money(b.balance)]
 ];

 const lineH=4.2;
 const blockGap=5;
 const leftContentHeight=blocks.reduce(
  (sum,block)=>sum+5+block.lines.length*lineH+blockGap,0
 );

 const summaryHeight=12+summaryRows.length*8+5;
 const signatureHeight=29;
 const contentHeight=Math.max(
  leftContentHeight+signatureHeight,
  summaryHeight+signatureHeight
 );

 const outerTop=y;
 const outerHeight=contentHeight+10;

 if(outerTop+outerHeight>BOTTOM){
  addPage();
 }

 const top=y;
 const bottom=top+outerHeight;

 /* Outer enclosing box */
 doc.setDrawColor(125,135,150);
 doc.setLineWidth(.45);
 doc.setFillColor(255,255,255);
 doc.rect(L,top,CW,outerHeight,"FD");

 /* Vertical divider */
 doc.setDrawColor(190,195,205);
 doc.line(dividerX,top+3,dividerX,bottom-3);

 /* Left information blocks */
 let ly=top+8;

 blocks.forEach(block=>{
  font("bold",8.5);
  doc.setTextColor(35,45,65);
  doc.text(block.title,leftX,ly);
  ly+=5;

  font("normal",8);
  doc.setTextColor(65,65,65);
  doc.text(block.lines,leftX,ly);
  ly+=block.lines.length*lineH+blockGap;
 });

 /* Inner BILL SUMMARY box */
 const boxTop=top+6;
 const boxHeight=summaryHeight;

 doc.setFillColor(246,248,252);
 doc.setDrawColor(155,165,180);
 doc.roundedRect(
  summaryX,boxTop,summaryW,boxHeight,1.5,1.5,"FD"
 );

 doc.setFillColor(232,237,249);
 doc.roundedRect(
  summaryX,boxTop,summaryW,10,1.5,1.5,"F"
 );

 font("bold",9);
 doc.setTextColor(30,45,75);
 doc.text("BILL SUMMARY",summaryX+4,boxTop+6.5);

 let sy=boxTop+17;

 summaryRows.forEach((row,index)=>{
  const isTotal=index===2;
  const isDue=index===4;

  if(isTotal){
   doc.setDrawColor(130,140,155);
   doc.line(summaryX+3,sy-4,summaryX+summaryW-3,sy-4);
  }

  font(isTotal||isDue?"bold":"normal",isTotal?10:8.5);
  doc.setTextColor(isDue?150:40,isDue?55:45,isDue?45:60);

  doc.text(row[0],summaryX+4,sy);
  doc.text(row[1],summaryX+summaryW-4,sy,{align:"right"});

  sy+=8;
 });

 /* Signature stays inside outer box */
 const sigY=Math.max(
  top+leftContentHeight+7,
  boxTop+boxHeight+7
 );

 if(shop.signature){
  try{
   const format=String(shop.signature).startsWith("data:image/jpeg")
    ?"JPEG":"PNG";
   doc.addImage(
    shop.signature,format,
    R-43,sigY,
    32,15
   );
  }catch(e){
   console.warn("Signature image could not be added:",e);
  }
 }

 doc.setDrawColor(80,80,80);
 doc.line(R-55,sigY+19,R,sigY+19);

 font("bold",8);
 doc.setTextColor(50,50,50);
 doc.text(
  "Authorized signature / seal",
  R-27.5,sigY+24,{align:"center"}
 );

 y=bottom+8;

 /* Add footer and page numbers to every page */
 const totalPages=doc.getNumberOfPages();

 for(let p=1;p<=totalPages;p++){
  doc.setPage(p);
  pageNo=p;
  footer();
 }

 return doc.output("blob");
}
