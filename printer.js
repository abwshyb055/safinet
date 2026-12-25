/* printer.js — طباعة مباشرة للطابعات الحرارية
   يدعم: Xprinter XP-P201A / XP-P326B / طابعات بلوتوث محمولة 58-80mm / طابعات USB-OTG
   اللغات: ESC/POS (GS v 0 raster) + TSPL (BITMAP)
   العربية: تُطبع كصورة نقطية (Bitmap) لتعمل على جميع الطابعات */
(function(){
'use strict';

var LS_KEY='sn_printer';
var PROFILES={
  xp201a_bt:{name:'Xprinter XP-P201A (بلوتوث)', width:58, transport:'bt', lang:'tspl'},
  xp326b_bt:{name:'Xprinter XP-P326B (بلوتوث)', width:80, transport:'bt', lang:'tspl'},
  bt58:{name:'حرارية محمولة 58mm (بلوتوث)', width:58, transport:'bt', lang:'escpos'},
  bt80:{name:'حرارية محمولة 80mm (بلوتوث)', width:80, transport:'bt', lang:'escpos'},
  usb58:{name:'حرارية 58mm (USB / OTG)', width:58, transport:'usb', lang:'escpos'},
  usb80:{name:'حرارية 80mm (USB / OTG)', width:80, transport:'usb', lang:'escpos'},
  browser:{name:'طباعة عبر نافذة المتصفح', width:58, transport:'browser', lang:'browser'}
};

var oldBrowserPrint = (typeof window.printReceipt==='function') ? window.printReceipt : null;
var conn = { type:null, device:null, server:null, char:null, iface:null, ep:null };

function getP(){
  if(!window.printer) window.printer={width:58,name:'',header:'صافي نت',footer:'شكراً لتعاملكم معنا',auto:false};
  return window.printer;
}
function settings(){
  var p=getP();
  if(!p.profile) p.profile='xp201a_bt';
  var prof=PROFILES[p.profile]||PROFILES.bt58;
  if(!p.lang) p.lang=prof.lang;
  if(!p.width) p.width=prof.width||58;
  return p;
}
function sleep(ms){ return new Promise(function(r){ setTimeout(r,ms); }); }
function setStatus(msg,color){
  var el=document.getElementById('prStatus');
  if(el){ el.textContent=msg; el.style.color=color||'#33475b'; }
}

/* ===================== الاتصال ===================== */
async function connect(){
  var p=settings();
  var prof=PROFILES[p.profile]||PROFILES.bt58;
  if(prof.transport==='browser'){ alert('اخترت طباعة المتصفح — لا حاجة لاتصال مباشر.'); return; }
  try{
    if(prof.transport==='bt') await connectBT();
    else await connectUSB();
  }catch(err){
    setStatus('غير متصلة','#c62828');
    alert('تعذر الاتصال: '+(err&&err.message?err.message:err));
  }
}

async function connectBT(){
  if(!navigator.bluetooth) throw new Error('المتصفح لا يدعم البلوتوث المباشر. استخدم Chrome على أندرويد (HTTPS)');
  var known=[
    '000018f0-0000-1000-8000-00805f9b34fb',
    '00002af1-0000-1000-8000-00805f9b34fb',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ff02-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '49535343-8841-43f4-a8d4-ecbe34729bb3',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
    '0000ffe1-0000-1000-8000-00805f9b34fb',
    '0000fff0-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb',
    '0000ae01-0000-1000-8000-00805f9b34fb'
  ];
  var device=await navigator.bluetooth.requestDevice({acceptAllDevices:true, optionalServices:known});
  setStatus('جاري الاتصال بـ '+(device.name||'الطابعة')+'...');
  var server=await device.gatt.connect();
  var writeChar=null;
  var prefer=[
    ['000018f0-0000-1000-8000-00805f9b34fb','00002af1-0000-1000-8000-00805f9b34fb'],
    ['0000ff00-0000-1000-8000-00805f9b34fb','0000ff02-0000-1000-8000-00805f9b34fb'],
    ['49535343-fe7d-4ae5-8fa9-9fafd205e455','49535343-8841-43f4-a8d4-ecbe34729bb3'],
    ['e7810a71-73ae-499d-8c15-faa9aef0c3f2','bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
    ['0000ffe0-0000-1000-8000-00805f9b34fb','0000ffe1-0000-1000-8000-00805f9b34fb'],
    ['0000fff0-0000-1000-8000-00805f9b34fb','0000fff2-0000-1000-8000-00805f9b34fb']
  ];
  for(var i=0;i<prefer.length;i++){
    try{
      var s=await server.getPrimaryService(prefer[i][0]);
      var c=await s.getCharacteristic(prefer[i][1]);
      if(c.properties.write || c.properties.writeWithoutResponse){ writeChar=c; break; }
    }catch(e){}
  }
  if(!writeChar){
    var ss=await server.getPrimaryServices();
    outer: for(var j=0;j<ss.length;j++){
      var cs=await ss[j].getCharacteristics();
      for(var k=0;k<cs.length;k++){
        if(cs[k].properties.write || cs[k].properties.writeWithoutResponse){ writeChar=cs[k]; break outer; }
      }
    }
  }
  if(!writeChar) throw new Error('لم أجد خاصية كتابة في الطابعة');
  conn={type:'bt',device:device,server:server,char:writeChar};
  device.addEventListener('gattserverdisconnected',function(){
    conn={type:null};
    setStatus('انقطع الاتصال بالطابعة','#c62828');
  });
  setStatus('متصلة: '+(device.name||'طابعة بلوتوث'),'#2e7d32');
}

async function connectUSB(){
  if(!navigator.usb) throw new Error('المتصفح لا يدعم USB المباشر. استخدم Chrome مع كابل OTG');
  var device=await navigator.usb.requestDevice({filters:[{}]});
  await device.open();
  if(!device.configuration) await device.selectConfiguration(1);
  var ifaceNum=null, epOut=null, altSetting=0;
  var ifs=device.configuration.interfaces;
  outer2: for(var i=0;i<ifs.length;i++){
    var alts=ifs[i].alternates;
    for(var j=0;j<alts.length;j++){
      var al=alts[j];
      for(var k=0;k<al.endpoints.length;k++){
        var ep=al.endpoints[k];
        if(ep.direction==='out' && ep.type==='bulk'){
          ifaceNum=ifs[i].interfaceNumber; epOut=ep.endpointNumber; altSetting=al.alternateSetting; break outer2;
        }
      }
    }
  }
  if(epOut===null) throw new Error('لم أجد منفذ طباعة USB مناسب');
  try{ await device.selectAlternateInterface(ifaceNum, altSetting); }catch(e){}
  await device.claimInterface(ifaceNum);
  conn={type:'usb',device:device,iface:ifaceNum,ep:epOut};
  setStatus('متصلة عبر USB: '+(device.productName||'طابعة'),'#2e7d32');
}

async function disconnect(){
  try{
    if(conn.type==='bt' && conn.device && conn.device.gatt) conn.device.gatt.disconnect();
    if(conn.type==='usb' && conn.device){
      try{ await conn.device.releaseInterface(conn.iface); }catch(e){}
      try{ await conn.device.close(); }catch(e){}
    }
  }catch(e){}
  conn={type:null};
  setStatus('غير متصلة');
}

async function sendBytes(bytes){
  if(!conn.type) throw new Error('الطابعة غير متصلة — من ⚙️ إعدادات اضغط "اتصال الطابعة"');
  if(conn.type==='bt'){
    var c=conn.char;
    var noResp=!!c.properties.writeWithoutResponse;
    var CH=160;
    for(var i=0;i<bytes.length;i+=CH){
      var part=bytes.slice(i,i+CH);
      if(noResp) await c.writeValueWithoutResponse(part); else await c.writeValue(part);
      await sleep(15);
    }
  } else {
    var CH2=512;
    for(var i2=0;i2<bytes.length;i2+=CH2){
      await conn.device.transferOut(conn.ep, bytes.slice(i2,i2+CH2));
      await sleep(8);
    }
  }
}

/* ===================== بناء الإيصال كصورة ===================== */
function stripTags(s){
  return String(s==null?'':s).replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'');
}
function isBold(l){ return /<b>/i.test(String(l||'')); }

function wrapText(ctx,text,maxW){
  text=String(text||'');
  if(!text) return [''];
  var words=text.split(/\s+/);
  var lines=[], cur='';
  for(var i=0;i<words.length;i++){
    var w=words[i];
    var test=cur?(cur+' '+w):w;
    if(ctx.measureText(test).width<=maxW){ cur=test; }
    else{
      if(cur) lines.push(cur);
      if(ctx.measureText(w).width>maxW){
        var part='';
        var chars=Array.from(w);
        for(var j=0;j<chars.length;j++){
          if(ctx.measureText(part+chars[j]).width>maxW){ lines.push(part); part=chars[j]; }
          else part+=chars[j];
        }
        cur=part;
      } else cur=w;
    }
  }
  if(cur) lines.push(cur);
  return lines.length?lines:[''];
}

function buildRows(lines,p){
  var rows=[];
  rows.push({text:p.header||'صافي نت', size:'title'});
  rows.push({dashed:true});
  for(var i=0;i<lines.length;i++){
    var t=stripTags(lines[i]);
    if(!t){ rows.push({text:'', size:'normal'}); continue; }
    rows.push({text:t, size:isBold(lines[i])?'bold':'normal'});
  }
  rows.push({dashed:true});
  if(p.footer) rows.push({text:p.footer, size:'small'});
  rows.push({text:new Date().toLocaleString('ar'), size:'small'});
  return rows;
}

function renderCanvas(rows,dots){
  var scale=dots/384;
  var sizes={title:Math.round(30*scale), bold:Math.round(25*scale), normal:Math.round(23*scale), small:Math.round(18*scale)};
  var lhs={title:Math.round(40*scale), bold:Math.round(33*scale), normal:Math.round(31*scale), small:Math.round(25*scale)};
  var dashH=Math.round(16*scale);
  var pad=Math.round(8*scale);
  var maxW=dots-pad*2;
  function font(sz){ return 'bold '+sz+'px Cairo, Tahoma, sans-serif'; }

  var mc=document.createElement('canvas').getContext('2d');
  var layout=[]; var h=pad;
  for(var i=0;i<rows.length;i++){
    var r=rows[i];
    if(r.dashed){ layout.push({dashed:true,y:h+dashH/2}); h+=dashH; continue; }
    mc.font=font(sizes[r.size]||sizes.normal);
    var parts=wrapText(mc, r.text, maxW);
    var lh=lhs[r.size]||lhs.normal;
    for(var j=0;j<parts.length;j++){
      layout.push({text:parts[j], size:r.size, y:h+lh*0.78, lh:lh});
      h+=lh;
    }
  }
  h+=pad;
  var cv=document.createElement('canvas');
  cv.width=dots; cv.height=Math.max(20, Math.ceil(h));
  var ctx=cv.getContext('2d');
  ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,cv.width,cv.height);
  ctx.fillStyle='#000000'; ctx.textAlign='center'; ctx.textBaseline='alphabetic';
  try{ ctx.direction='rtl'; }catch(e){}
  for(var k=0;k<layout.length;k++){
    var it=layout[k];
    if(it.dashed){
      ctx.save();
      ctx.strokeStyle='#000';
      ctx.lineWidth=Math.max(2,Math.round(2*scale));
      ctx.setLineDash([Math.round(8*scale), Math.round(6*scale)]);
      ctx.beginPath(); ctx.moveTo(pad, it.y); ctx.lineTo(dots-pad, it.y); ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.font=font(sizes[it.size]||sizes.normal);
    ctx.fillText(it.text, dots/2, it.y);
  }
  return cv;
}

function toBitmap(cv){
  var w=cv.width, h=cv.height;
  var d=cv.getContext('2d').getImageData(0,0,w,h).data;
  var rowBytes=Math.ceil(w/8);
  var bits=new Uint8Array(rowBytes*h);
  for(var y=0;y<h;y++){
    for(var x=0;x<w;x++){
      var i=(y*w+x)*4;
      var a=d[i+3];
      var lum=0.3*d[i]+0.59*d[i+1]+0.11*d[i+2];
      if(a>20 && lum<150){ bits[y*rowBytes+(x>>3)] |= (0x80>>(x&7)); }
    }
  }
  return {w:w, h:h, rowBytes:rowBytes, bits:bits};
}

function escposCommands(bm){
  var arr=[];
  arr.push(0x1B,0x40);
  arr.push(0x1D,0x76,0x30,0x00, bm.rowBytes&0xFF, (bm.rowBytes>>8)&0xFF, bm.h&0xFF, (bm.h>>8)&0xFF);
  for(var i=0;i<bm.bits.length;i++) arr.push(bm.bits[i]);
  arr.push(0x1B,0x64,0x04);
  return new Uint8Array(arr);
}

function tsplCommands(bm, widthMm){
  var hMm=Math.ceil(bm.h*25.4/203)+4;
  var enc=new TextEncoder();
  var head='SIZE '+widthMm+' mm,'+hMm+' mm\r\nGAP 0 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP 0,0,'+bm.rowBytes+','+bm.h+',0,';
  var tail='\r\nPRINT 1,1\r\n';
  var hb=enc.encode(head), tb=enc.encode(tail);
  var out=new Uint8Array(hb.length+bm.bits.length+tb.length);
  out.set(hb,0); out.set(bm.bits, hb.length); out.set(tb, hb.length+bm.bits.length);
  return out;
}

async function printReceiptDirect(lines){
  var p=settings();
  var prof=PROFILES[p.profile]||PROFILES.browser;
  if(prof.transport==='browser'){
    if(oldBrowserPrint) return oldBrowserPrint(lines);
    window.print(); return;
  }
  if(!conn.type) throw new Error('الطابعة غير متصلة — اذهب لإعدادات الحساب ⚙️ ثم اضغط "اتصال الطابعة"');
  var dots=(p.width==80)?576:384;
  var rows=buildRows(lines,p);
  var cv=renderCanvas(rows,dots);
  var bm=toBitmap(cv);
  var lang=p.lang||prof.lang;
  var bytes=(lang==='tspl') ? tsplCommands(bm, p.width==80?80:58) : escposCommands(bm);
  await sendBytes(bytes);
  setStatus('تم إرسال الإيصال للطابعة ✅','#2e7d32');
}

/* ===================== ربط الدوال مع التطبيق ===================== */
window.printReceipt=function(lines){
  printReceiptDirect(lines).catch(function(err){
    var msg=(err&&err.message)?err.message:String(err);
    if(confirm('تعذّرت الطباعة المباشرة: '+msg+'\n\nهل تريد الطباعة عبر نافذة المتصفح؟')){
      if(oldBrowserPrint) oldBrowserPrint(lines); else window.print();
    }
  });
};

window.testPrint=function(){
  window.printReceipt([
    '<b>إيصال تجريبي</b>',
    'الباقة: كرت 500',
    'الكمية: 1',
    'الإجمالي: 500 ريال',
    'جوال الزبون: 770000000',
    'كود الكرت: TEST-001'
  ]);
};

/* إعدادات الطابعة (استبدال دوال index.html) */
function buildProfileSelect(){
  var sel=document.getElementById('prProfile');
  if(!sel || sel.dataset.built) return;
  sel.dataset.built='1';
  Object.keys(PROFILES).forEach(function(k){
    var o=document.createElement('option'); o.value=k; o.textContent=PROFILES[k].name; sel.appendChild(o);
  });
  sel.onchange=function(){
    var prof=PROFILES[sel.value]; if(!prof) return;
    var w=document.getElementById('prWidth'); if(w && prof.width) w.value=String(prof.width);
    var l=document.getElementById('prLang'); if(l && prof.lang && prof.lang!=='browser') l.value=prof.lang;
  };
}

window.loadPrinterUI=function(){
  var p=settings();
  buildProfileSelect();
  var sel=document.getElementById('prProfile'); if(sel) sel.value=p.profile||'xp201a_bt';
  var w=document.getElementById('prWidth'); if(w) w.value=String(p.width||58);
  var n=document.getElementById('prName'); if(n) n.value=p.name||'';
  var hd=document.getElementById('prHeader'); if(hd) hd.value=p.header||'';
  var ft=document.getElementById('prFooter'); if(ft) ft.value=p.footer||'';
  var au=document.getElementById('prAuto'); if(au) au.checked=!!p.auto;
  var l=document.getElementById('prLang'); if(l) l.value=p.lang||'escpos';
  setStatus(conn.type?('متصلة: '+(conn.type==='bt'?'بلوتوث':(conn.type==='usb'?'USB':'طابعة'))):'غير متصلة — اضغط "اتصال الطابعة"', conn.type?'#2e7d32':'#b45309');
};

window.savePrinterUI=function(){
  var p=settings();
  var sel=document.getElementById('prProfile'); if(sel) p.profile=sel.value;
  var l=document.getElementById('prLang'); if(l) p.lang=l.value;
  var prof=PROFILES[p.profile]||{};
  var w=document.getElementById('prWidth');
  p.width=Number(w&&w.value)||prof.width||58;
  var n=document.getElementById('prName'); p.name=n?n.value.trim():'';
  var hd=document.getElementById('prHeader'); p.header=hd?hd.value.trim():'';
  var ft=document.getElementById('prFooter'); p.footer=ft?ft.value.trim():'';
  var au=document.getElementById('prAuto'); p.auto=au?!!au.checked:false;
  try{ localStorage.setItem(LS_KEY, JSON.stringify(p)); }catch(e){}
};

/* إضافة حقول الطابعة الجديدة داخل نافذة الإعدادات */
function injectPrinterUI(){
  var widthSel=document.getElementById('prWidth');
  if(!widthSel) return;
  if(document.getElementById('prProfile')) return;
  var anchor=widthSel.previousElementSibling || widthSel;
  var box=document.createElement('div');
  box.innerHTML=''
    +'<label class="lbl">نوع الطابعة (طباعة مباشرة)</label>'
    +'<select id="prProfile"></select>'
    +'<label class="lbl">لغة أوامر الطابعة</label>'
    +'<select id="prLang">'
    +'<option value="escpos">ESC/POS (طابعات الفواتير العادية)</option>'
    +'<option value="tspl">TSPL (طابعات الملصقات مثل XP-P201A/P326B)</option>'
    +'</select>'
    +'<div id="prStatus" class="sub" style="margin:6px 0;font-weight:800">غير متصلة</div>'
    +'<div class="row" style="margin-bottom:6px">'
    +'<button type="button" class="btn ol" style="margin:0" onclick="SafiPrinter.connect()">🔌 اتصال الطابعة</button>'
    +'<button type="button" class="btn gr" style="margin:0" onclick="SafiPrinter.disconnect()">قطع الاتصال</button>'
    +'</div>';
  anchor.parentNode.insertBefore(box, anchor);
}

window.SafiPrinter={connect:connect, disconnect:disconnect, print:printReceiptDirect, profiles:PROFILES};

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', injectPrinterUI);
else injectPrinterUI();
if(window.openSettings){ /* openSettings يعمل loadPrinterUI المعدلة تلقائياً */ }

})();
