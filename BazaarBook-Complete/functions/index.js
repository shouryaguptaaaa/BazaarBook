const {onRequest}=require("firebase-functions/v2/https");
const admin=require("firebase-admin");
const bcrypt=require("bcryptjs");
const crypto=require("crypto");
const cors=require("cors")({origin:true});
admin.initializeApp();
const db=admin.firestore();
const phoneUid=phone=>"phone_"+crypto.createHash("sha256").update(phone).digest("hex").slice(0,40);
exports.phonePasswordAuth=onRequest({region:"asia-south1",cors:true,invoker:"public"},(req,res)=>cors(req,res,async()=>{
  if(req.method!=="POST")return res.status(405).json({error:"Method not allowed"});
  try{
    const {mode,phone,password}=req.body||{};
    if(!["login","register"].includes(mode))return res.status(400).json({error:"Invalid action"});
    if(!/^[6-9][0-9]{9}$/.test(String(phone||"")))return res.status(400).json({error:"Enter a valid 10-digit Indian mobile number."});
    if(typeof password!=="string"||password.length<8||password.length>100)return res.status(400).json({error:"Password must be 8 to 100 characters."});
    const ref=db.collection("phoneCredentials").doc(phone);
    const snap=await ref.get();
    if(mode==="register"){
      if(snap.exists)return res.status(409).json({error:"This mobile number is already registered. Please log in."});
      const uid=phoneUid(phone),passwordHash=await bcrypt.hash(password,12);
      await ref.create({uid,passwordHash,createdAt:admin.firestore.FieldValue.serverTimestamp()});
      await db.collection("users").doc(uid).set({phone,createdAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
      const token=await admin.auth().createCustomToken(uid,{authMethod:"phone-password"});
      return res.json({token});
    }
    if(!snap.exists)return res.status(401).json({error:"Mobile number or password is incorrect."});
    const data=snap.data();
    if(!await bcrypt.compare(password,data.passwordHash))return res.status(401).json({error:"Mobile number or password is incorrect."});
    const token=await admin.auth().createCustomToken(data.uid,{authMethod:"phone-password"});
    return res.json({token});
  }catch(err){console.error("phonePasswordAuth",err);return res.status(500).json({error:"Unable to complete sign-in. Please try again."})}
}));