const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()
const fields={name:'Nombre de la botella',brand:'Marca',model:'Presentación',category:'Clase',nom:'NOM',producer:'Productor',volume:'Volumen',abv:'Alcohol',agave:'Agave',typePercent:'Porcentaje consignado',origin:'Origen',regionName:'Región',place:'Localidad',geoSource:'Referencia geográfica',detail:'Descripción',comments:'Comentarios',shelf:'Ubicación física',barcode:'Código de barras'}
let base=[],mine=new Map(),filter=0,limit=40,target=null,shots=[],urls=[],session,db,busy=false,dirty=false,view=0
let fullShots=[]
let publishActive=false,priorSet=false
const titles=(n,ai)=>['Retrato','Detalle','Diagonal',n===1?(ai?'Contrapicado':'Cierre'):'Reverso']
let names=titles(2,true)
const camera='<svg viewBox="0 0 24 24"><path d="M2 7h5l2-3h6l2 3h5v13H2Z"/><circle cx="12" cy="13" r="4"/></svg>'
function url(b){let u=URL.createObjectURL(b);urls.push(u);return u}
function release(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[]}
function inputs(){
 $('uploads').innerHTML=['Frente','Reverso <small style="display:block;font:13px Arial;color:var(--gold)">Opcional</small>'].map((n,i)=>'<div class="slot">'+(shots[i]?'<img alt="'+n+'" src="'+url(shots[i])+'">':'<svg class="bottle" viewBox="0 0 80 110"><path d="M32 6h16v8H32zM33 14v21Q33 39 26 42Q17 46 17 53V99Q17 105 23 105H57Q63 105 63 99V53Q63 46 54 42Q47 39 47 35V14M33 20h14M18 98h44M23 57h34v32H23Z"/>'+(i?'<path d="M28 63h24m-24 5h24m-24 5h18m-18 5h24m-24 3h24m-24 3h24"/>':'<image href="logo.svg" x="30" y="60" width="20" height="25"/>')+'</svg>')+'<strong>'+n+'</strong>'+[0,1].map(j=>'<input hidden type="file" accept="image/*" '+(j?'':'capture="environment"')+' onchange="take(this,'+i+')"><button class="'+(j?'link':'')+'" onclick="this.previousElementSibling.click()">'+(j?'Subir foto':camera+(shots[i]?'Repetir':'Tomar foto'))+'</button>').join('')+'</div>').join('')
 document.querySelectorAll('#uploads .slot').forEach((el,i)=>{
  if(!shots[i])return
  const b=document.createElement('button');b.textContent='Encuadrar';b.disabled=busy;b.onclick=()=>focusBottle(i);el.querySelector('strong').after(b)
 })
 if(shots[1]){
  const remove=document.createElement('button');remove.textContent='Quitar reverso';remove.className='link';remove.disabled=busy
  remove.onclick=()=>{shots.length=fullShots.length=1;dirty=true;inputs()}
  $('uploads').lastElementChild.append(remove)
 }
 const disabled=!shots[0]||busy
 if($('seriesHint'))$('seriesHint').textContent=shots[1]?'Con el reverso, la cuarta toma mostrará la etiqueta trasera.':'Con el frente obtienes retrato, detalle, diagonal y contrapicado.'
 $('create').disabled=disabled
 if($('artistic'))$('artistic').disabled=disabled||(embedded&&!aiEnabled)
 $('target').innerHTML=target?esc(target.id+' · '+target.name+' · '+target.category):''
}
async function take(input,i){
 let f=input.files[0];if(!f||busy)return
 try{let im=await createImageBitmap(f);if(Math.min(im.width,im.height)<100)throw Error();im.close();fullShots[i]=shots[i]=f;dirty=true;inputs();$('status').textContent=''}catch{$('status').textContent='No se pudo abrir la foto. Usa JPEG, PNG o WebP.'}
}
function go(i){view=i;document.querySelectorAll('main>section').forEach((e,j)=>e.hidden=i!==j);document.querySelectorAll('nav button').forEach((e,j)=>e.classList.toggle('active',j===(i===1?filter===1?1:2:i===2?3:0)));if(i===1)catalog();if(i===2)saved();scrollTo(0,0)}
function pending(){filter=1;$('query').value='';go(1)}
function reset(r=null){
 if(busy||dirty&&!confirm('¿Descartar los cambios sin guardar?'))return false
 dirty=false;release();target=r;fullShots=[];shots=[];session=null;$('start').hidden=false;$('work').hidden=true;$('work').innerHTML='';$('status').textContent='';$('modal').close();inputs();go(0);return true
}
function request(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function init(){
 inputs()
 try{
 let {loadPublicCollection}=await import('../archivo/coleccion-viva.js')
 let data=await loadPublicCollection()
 let regions=new Map(data.geography.regions.map(x=>[x.slug,x.name]))
 base=data.catalog.records.map(r=>({...r,regionName:regions.get(r.region)||''}))
 }catch{base=await (await fetch('archivo.json')).json();$('status').textContent='Usando el catálogo de respaldo del 16 de diciembre de 2026.'}
 let req=indexedDB.open('noir-retana',1)
 req.onupgradeneeded=()=>{for(let k of ['meta','files'])req.result.createObjectStore(k)}
 db=await request(req);for(let r of await request(db.transaction('meta').objectStore('meta').getAll()))mine.set(r.id,r)
 refresh()
 if(embedded){
 $('start').hidden=true
 parent.postMessage({type:'noir-ready',id:requested},location.origin)
 }else if(requested&&base.some(r=>r.id===requested))reset(base.find(r=>r.id===requested))
 if(view===1)catalog();if(view===2)saved()
}
const recordsList=()=>[...new Map([...base.map(r=>[r.id,r]),...mine]).values()]
function state(r){return r.done?3:!r.photos?.length?1:r.unmatchedCount&&!r.photos.some(p=>p.adminPhoto)?2:4}
function refresh(){$('badge').textContent=recordsList().filter(r=>state(r)===1).length}
const search=(r,q)=>!q||q.split(' ').every(w=>norm([r.id,r.number,r.name,r.category,r.nom,r.producer,r.place,r.brand,r.model,r.volume,r.barcode].join(' ')).includes(w))
function row(r,action='detail'){return '<div class="row"><div>'+esc(r.name)+' · '+esc(r.category)+'<small>'+esc([r.id,r.volume,r.nom?'NOM '+r.nom:'',r.place].filter(Boolean).join(' · '))+'</small></div><button onclick="'+action+'(\x27'+r.id+'\x27)">'+(action==='choose'?'Vincular':action==='detail'?['','Sin foto','Parcial','Guardada','Con foto'][state(r)]:'Abrir')+'</button></div>'}
function catalog(n=40){
 limit=n;let rows=recordsList(),q=norm($('query').value)
 $('filters').innerHTML=['Todas','Sin foto','Parciales','Guardadas','Con foto'].map((s,i)=>'<button class="'+(filter===i?'active':'')+'" onclick="filter='+i+';go(1)">'+s+' '+(i?rows.filter(r=>state(r)===i).length:rows.length)+'</button>').join('')
 let found=rows.filter(r=>(!filter||state(r)===filter)&&search(r,q))
 $('list').innerHTML=found.slice(0,n).map(r=>row(r)).join('')
 $('count').textContent=found.length+' resultados'+(filter===1?' · Sin imagen vinculada en el archivo o en este dispositivo.':'')
 $('more').hidden=found.length<=n
}
function popup(html){$('content').innerHTML=html;$('modal').showModal()}
function detail(id){
 let r=recordsList().find(x=>x.id===id);popup('<div class="tag">'+id+'</div><h3>'+esc(r.name)+'</h3><div class="tools"><button class="gold" onclick="reset(recordsList().find(r=>r.id===\x27'+id+'\x27))">Fotografiar</button><button onclick="editRecord(\x27'+id+'\x27)">Editar ficha</button>'+(r.done?'<button onclick="openSaved(\x27'+id+'\x27)">Ver sesión</button>':'')+'</div>'+Object.entries(fields).filter(([k])=>r[k]).map(([k,v])=>'<div class="row"><small>'+v+'</small><div>'+esc(r[k])+'</div></div>').join('')+(r.photoReference?'<p>Referencia fotográfica · '+esc(r.photoReference)+'</p>':'')+(r.id.startsWith('RET-')?'<a href="https://madrecita.gamasis.app/archivo/?pieza='+id+'" target="_blank" rel="noopener">Ver ficha original en Madrecita</a>':''))
}
function editRecord(id){
 let r=recordsList().find(x=>x.id===id)
 $('content').innerHTML='<div class="tag">'+id+'</div><h3>Editar ficha</h3><div class="fields">'+Object.entries(fields).map(([k,label])=>'<label>'+label+'<input id="edit'+k+'" value="'+esc(r[k])+'"></label>').join('')+'</div><button class="gold" id="update">Guardar ficha</button><p id="msg"></p>'
 $('modal').scrollTop=0
 $('update').onclick=async()=>{
 let next={...r,updated:new Date().toISOString()}
 for(let k in fields)next[k]=$('edit'+k).value.trim()
 if(!next.name){$('msg').textContent='Falta el nombre';return}
 try{
 let tx=db.transaction(['meta','files'],'readwrite')
 tx.objectStore('meta').put(next,id)
 if(r.done){let store=tx.objectStore('files'),q=store.get(id);q.onsuccess=()=>store.put({...q.result,r:next},id)}
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no})
 mine.set(id,next);if(target?.id===id){target=next;inputs()}
 if(session?.r.id===id&&!dirty){session.r={...next};form()}
 $('modal').close();catalog(limit)
 }catch{$('msg').textContent='No se pudo guardar la ficha.'}
 }
}
function read(text){
 let match=re=>text.match(re)?.[1]?.trim()||''
 return {nom:match(/N[O0]M[. :–-]*(\d{4})/i),volume:match(/(\d{1,4}(?:[.,]\d+)?\s*(?:ml|cl|litros?|l))\b/i),abv:match(/(\d{2}(?:[.,]\d+)?\s*%)\s*(?:alc|vol)/i),category:match(/\b(extra a[ñn]ejo|reposado|blanco|joven|a[ñn]ejo|cristalino|silver|gold)\b/i),agave:match(/(100\s*%)\s*(?:de\s+)?agave/i),barcode:match(/\b(\d{12,13})\b/)}
}
async function demo(){
 if(!reset())return
 let b=await(await fetch('../botella/referencia-cava.webp')).blob();shots=[b];inputs();await make(true)
}
async function make(test=false,artistic=false){
 if(busy)return;busy=true;inputs();$('status').textContent='Leyendo las etiquetas en este dispositivo…'
 try{
 if(artistic&&session&&aiDraft.has(session)&&session.originals.length===shots.length&&session.originals.every((b,i)=>b===shots[i])){
  busy=false;await generateSeries(session,$('artistic'),$('status'));return
 }
 let images=[];for(let b of shots){let im=await createImageBitmap(b);images.push(scaled(im,4096));im.close()}
 let ocr='',warning=''
 try{ocr=await labels(test?images.slice(0,1):images)}catch{warning='No se pudo iniciar el OCR. Revisa los datos manualmente.'}
 let r=target||{id:'N-'+crypto.randomUUID().slice(0,8),name:test?'Reserva Retana · Demostración':'',category:''}
 session={r:{...r},ocr,warning,test,originals:[...shots],images,t:42,light:100,width:images.every(im=>im.height>=3000)&&(!navigator.deviceMemory||navigator.deviceMemory>=6)?3072:2304}
 if(!target)for(let [k,v] of Object.entries(read(ocr)))if(v)session.r[k]=v
 if(artistic){
  busy=false
  await generateSeries(session,$('artistic'),$('status'))
  return
 }
 await render();dirty=!test;show()
 }catch(e){$('status').textContent='No se completó la sesión. Intenta con fotos JPEG de menor tamaño.';console.warn(e)}
 finally{busy=false;inputs()}
}
async function render(){
 let s=session,art=[],mode='U²-Net'
 names=titles(s.originals.length,false)
 for(let i of s.images.keys()){
 let cut
 try{cut=await isolate(s.images[i],s.t);if(!s.t)mode='Fondo original'}catch{cut=s.images[i];mode='Recorte por contraste · revisa los bordes'}
 for(let k of i?[3]:s.images.length===1?[0,1,2,3]:[0,1,2]){
 let el=$('processing')||$('status');el.textContent='Procesando '+(k+1)+' de 4 · '+names[k]
 art[k]=await compose(cut,k===3&&s.images.length===1?4:k,s.t,s.width,s.light)
 }
 if(cut!==s.images[i])cut.width=1
 }
 s.art=art;s.mode='Vista previa local · Sin OpenAI · '+mode;aiDraft.delete(s)
}
function show(){
 release();let s=session,r=s.r;names=titles(s.originals.length,s.mode?.startsWith('OpenAI'))
 $('start').hidden=true;$('work').hidden=false
 $('work').innerHTML='<div class="tag" id="folio">'+r.id+'</div><h1 id="title">'+esc(r.name||'Nueva botella')+'</h1><p>'+(s.test?'Prueba con una sola imagen de referencia. Esta prueba no se guarda. ':'')+esc(s.mode)+' · '+s.width+' × '+s.width*4/3+' px · JPEG</p><div class="grid">'+s.art.map((b,k)=>'<div><img alt="'+names[k]+'" onclick="zoom(this)" src="'+url(b)+'"><h3>'+names[k]+'</h3><button onclick="download('+k+')">Descargar</button></div>').join('')+'</div><details><summary>Ajustar luz, recorte y resolución</summary><div class="tools"><label>Recorte IA · 0 conserva el fondo<input type="range" id="cut" min="0" max="90" value="'+s.t+'"></label><label>Luminosidad<input type="range" id="light" min="60" max="145" value="'+s.light+'"></label><label><input style="width:auto" type="checkbox" id="large" '+(s.width===3072?'checked':'')+'> 3072 × 4096 px</label><button onclick="redo(this)">Volver a procesar sin OpenAI</button></div><small>Comprueba el contorno del vidrio y la nitidez al ampliar. El tamaño de salida no garantiza detalle de impresión.</small></details><div id="processing" role="status"></div><h3>Ficha de la botella</h3><div id="matching"></div><div id="comparisons"></div><details><summary>Texto de las etiquetas y originales</summary><div class="grid">'+s.originals.map(b=>'<img alt="Captura" onclick="zoom(this)" src="'+url(b)+'">').join('')+'</div><textarea readonly>'+esc(s.ocr||s.warning||'No se reconoció texto.')+'</textarea></details><div id="data" class="fields"></div><div class="tools">'+(s.test?'':'<button class="gold" onclick="save(this)">Guardar sesión</button>')+'<button onclick="pack(this)">Descargar ZIP</button><button onclick="reset()">Nueva botella</button><button onclick="pending()">Ver pendientes</button></div><p id="notice" role="status"></p>'
 if(!s.test){
 const generated=s.mode?.startsWith('OpenAI')
 if(!generated){
  $('title').insertAdjacentHTML('afterend','<p style="color:var(--gold)">Vista previa local. Si aparecen otras botellas, ajusta el encuadre antes de generar la serie.</p><div class="tools"><button id="refocus">Volver a encuadrar</button></div>')
  $('refocus').onclick=()=>{if(busy)return;target=s.r.id.startsWith('N-')?null:s.r;shots=[...s.originals];if(!fullShots.length)fullShots=[...shots];$('work').hidden=true;$('work').innerHTML='';$('start').hidden=false;$('status').textContent='';inputs();go(0)}
  if(!embedded){
   const b=document.createElement('button');b.className='gold';b.textContent='Continuar con OpenAI en Admin';b.onclick=()=>handoff(s.originals,s.r);$('refocus').before(b)
  }
 }else $('work').querySelector('details').hidden=true
 }
 if(embedded&&!s.test){
 aiPanel(s)

 document.querySelectorAll('#work > .grid > div').forEach((el,k)=>{
 let b=document.createElement('button');b.className='gold';b.textContent=publishActive?'Portada y publicar':'Portada y guardar';b.onclick=()=>cover(k);el.append(b)
 })
 $('title').insertAdjacentHTML('afterend','<p>Elige la portada para guardar las cuatro fotos en el servidor. '+(publishActive?'Se publicarán en el archivo.':'Esta botella seguirá fuera de exhibición.')+' Revisa primero la ficha y las etiquetas.</p>')
 }
 form();go(0)
}
function form(){
 let s=session,r=s.r,a=read(s.ocr)
 $('title').textContent=r.name||'Nueva botella';$('folio').textContent=r.id
 $('data').innerHTML=Object.entries(fields).map(([k,label])=>'<label>'+label+'<input id="v'+k+'" value="'+esc(r[k])+'" oninput="dirty=!session.test;session.r.'+k+'=this.value"></label>').join('')
 $('comparisons').innerHTML=(s.warning?'<p>'+esc(s.warning)+'</p>':'')+Object.entries(a).filter(([k,v])=>v&&norm(v)!==norm(r[k])).map(([k,v])=>'<div class="diff">'+fields[k]+' · Ficha '+esc(r[k]||'vacía')+' / OCR '+esc(v)+'<button onclick="applyField(\x27'+k+'\x27)">Usar lectura</button></div>').join('')
 $('matching').innerHTML=embedded||r.id.startsWith('RET-')?'<p>Vinculada a '+r.id+' · Revisa las diferencias antes de guardar.</p>':s.test?'':'<p>Busca una coincidencia para conservar el folio. Si no la vinculas, se creará una ficha local.</p><input type="search" placeholder="Buscar ficha por marca, folio o NOM" oninput="suggest(this.value)"><div class="results" id="suggest"></div>'
 if($('suggest'))suggest('')
}
function applyField(k){session.r[k]=read(session.ocr)[k];dirty=true;form()}
function suggest(q){
 let text=norm(session.ocr),a=read(session.ocr),rows=recordsList()
 if(q)rows=rows.filter(r=>search(r,norm(q)))
 else rows=rows.map(r=>[r,(a.nom&&a.nom==r.nom?6:0)+(norm(r.name).length>2&&text.includes(norm(r.name))?10:0)+(a.category&&norm(r.category)===norm(a.category)?2:0)]).filter(x=>x[1]>3).sort((a,b)=>b[1]-a[1]).map(x=>x[0])
 $('suggest').innerHTML=rows.slice(0,8).map(r=>row(r,'choose')).join('')||'<small>Sin coincidencias claras.</small>'
}
function choose(id){session.r={...recordsList().find(r=>r.id===id)};form();dirty=true}
function zoom(img){popup('<img alt="Vista ampliada" src="'+img.src+'"><button onclick="downloadURL(this.previousElementSibling.src,\x27NOIR.jpg\x27)">Descargar</button>')}
async function redo(btn){
 if(busy)return;busy=btn.disabled=true;let s=session,old={...s}
 try{
 s.t=+$('cut').value;s.light=+$('light').value;s.width=$('large').checked?3072:2304
 if(!s.images){s.images=[];for(let b of s.originals){let i=await createImageBitmap(b);s.images.push(scaled(i,4096));i.close()}}
 await render();dirty=!s.test;show()
 }catch{session=old;$('processing').textContent='No se pudo procesar. Desmarca 4K e intenta de nuevo.'}finally{busy=btn.disabled=false}
}
function downloadURL(href,name){let a=document.createElement('a');a.href=href;a.download=name;a.click()}
function download(k){downloadURL(url(session.art[k]),'NOIR-'+session.r.id+'-'+names[k]+'.jpg')}
async function persist(s){
 let r={...s.r,done:true,updated:new Date().toISOString()}
 if(!r.name?.trim())throw Error('Escribe el nombre de la botella.')
 if(mine.get(r.id)?.done&&!confirm('Ya existe una sesión de '+r.id+'. ¿Reemplazar sus fotos y datos guardados?'))return false
 let tx=db.transaction(['meta','files'],'readwrite')
 tx.objectStore('meta').put(r,r.id);let {images,...record}=s;tx.objectStore('files').put({...record,r},r.id)
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(Error('Sin espacio disponible. Descarga la sesión en ZIP.'))})
 mine.set(r.id,r);refresh();return true
}
async function save(btn){
 if(busy)return;btn.disabled=busy=true
 try{if(await persist(session)){dirty=false;$('notice').textContent='Guardada en este dispositivo · '+session.r.id;$('title').textContent=session.r.name;btn.textContent='Volver a guardar'}}catch(e){$('notice').textContent=e.message}finally{btn.disabled=busy=false}
}
const getFiles=id=>request(db.transaction('files').objectStore('files').get(id))
async function openSaved(id){if(!reset())return;session=await getFiles(id);show()}
let thumbs=[]
async function saved(){
 thumbs.forEach(u=>URL.revokeObjectURL(u));thumbs=[]
 $('saved').innerHTML=[...mine.values()].some(r=>r.done)?'':'Todavía no hay sesiones guardadas.'
 for(let r of [...mine.values()].filter(r=>r.done).sort((a,b)=>b.updated.localeCompare(a.updated))){
 let b=document.createElement('button');b.innerHTML='<img alt=""><b>'+esc(r.name)+'</b><small>'+r.id+'</small>';b.onclick=()=>openSaved(r.id);$('saved').append(b)
 let u=URL.createObjectURL((await getFiles(r.id)).art[0]);thumbs.push(u);b.firstChild.src=u
 }
}
function backup(){downloadURL(url(new Blob([JSON.stringify(recordsList(),null,2)],{type:'application/json'})),'NOIR-catalogo.json')}
async function pack(btn){
 if(busy)return;btn.disabled=true
 try{let {r,ocr,originals,art,width,t,light,mode,test}=session
 let f={'ficha.json':fflate.strToU8(JSON.stringify({r,ocr,width,t,light,mode,test,types:originals.map(x=>x.type)},null,2))}
 for(let [i,b] of [...art,...originals].entries())f[i<4?names[i]+'.jpg':'Original-'+(i-3)+'.'+(b.type.split('/')[1]||'jpg')]=new Uint8Array(await b.arrayBuffer())
 downloadURL(url(new Blob([fflate.zipSync(f,{level:0})],{type:'application/zip'})),'NOIR-'+r.id+'.zip')
 }catch{$('notice').textContent='No se pudo empaquetar. Descarga cada foto.'}finally{btn.disabled=false}
}
$('restore').onchange=async function(){
 try{
 let f=this.files[0];if(!f||f.size>160000000)throw Error()
 let z=fflate.unzipSync(new Uint8Array(await f.arrayBuffer()),{filter:e=>e.compression===0&&e.originalSize<50000000}),s=JSON.parse(fflate.strFromU8(z['ficha.json']))
 if(s.test||!/^N-[a-f0-9]{8}$/.test(s.r.id)&&!base.some(r=>r.id===s.r.id)||![2304,3072].includes(s.width)||![s.light,s.t].every(Number.isFinite))throw Error()
 let load=async(key,type)=>{if(!z[key]||!/^image\/(jpeg|png|webp|avif|heic|heif)$/.test(type))throw Error();let b=new Blob([z[key]],{type});(await createImageBitmap(b)).close();return b}
 if(!Array.isArray(s.types)||![1,2].includes(s.types.length))throw Error()
 s.art=await Promise.all(titles(s.types.length,s.mode?.startsWith('OpenAI')).map(n=>load(n+'.jpg','image/jpeg')));s.originals=await Promise.all(s.types.map((_,i)=>load('Original-'+(i+1)+'.'+s.types[i].split('/')[1],s.types[i])))
 if(await persist(s))saved()
 }catch{alert('No se pudo importar. Selecciona una sesión ZIP de NOIR con uno o dos originales.')}finally{this.value=''}
}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
const params=new URLSearchParams(location.search),requested=params.get('pieza'),embedded=parent!==window&&params.get('admin')==='1'
if(!embedded){
 const entry=document.createElement('a')
 entry.href='/admin/#sin-foto';entry.textContent='Abrir pendientes en el Admin'
 entry.style.cssText='display:block;text-align:center;color:var(--gold);font-size:14px;margin:12px auto'
 $('uploads').before(entry)
}
if(embedded){
 document.querySelectorAll('nav,footer,aside,article>.link').forEach(x=>x.hidden=true)

 $('start').style.maxWidth='650px'
 $('start').style.margin='auto'

 document.head.insertAdjacentHTML('beforeend','<style>#start:not([hidden]){display:block}#work .tools button[onclick="reset()"],#work .tools button[onclick="pending()"]{display:none}</style>')
 window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='noir-record'||e.data.id!==requested||target)return
 let r=base.find(r=>r.id===requested)||{id:requested}
 if(!/^[-A-Za-z0-9_]{1,64}$/.test(requested))return
 publishActive=e.data.active===true;priorSet=!!e.data.hasSet
 const current={...r,...e.data.values,id:requested}
 reset(current)
 importShots()
 if(mine.get(requested)?.done){
  let resume=document.createElement('button')
  resume.className='link';resume.textContent='Reabrir sesión guardada de esta botella'
  resume.onclick=async()=>{
   if(busy||dirty&&!confirm('¿Descartar las capturas actuales y reabrir la sesión?'))return
   let prior=await getFiles(requested)
   if(!prior)return
   session={...prior,r:{...prior.r,...current}}
   dirty=false;show()
  }
  $('target').after(resume)
 }
 })
}
async function cover(k){
 if(!embedded||session.test||session.r.id!==requested||busy)return
 if(!confirm((priorSet?'Se reemplazará la serie actual. ':'')+'¿'+(publishActive?'Publicar':'Guardar en privado')+' las cuatro fotos de '+requested+' con '+names[k]+' como portada y guardar los cambios del formulario?'))return
 busy=true
 try{
  if(session.art.some(f=>f.size>16*1024*1024))throw Error('Baja la resolución y vuelve a procesar.')
  if(dirty&&!mine.get(requested)?.done){try{await persist(session)}catch{if(!confirm('No hay espacio para la copia local. ¿Continuar con el envío al servidor?'))return}}
  dirty=false
  parent.postMessage({type:'noir-cover',id:requested,art:session.art,cover:k,fourth:names[3],values:Object.fromEntries(['category','nom','volume','agave'].map(k=>[k,session.r[k]]))},location.origin)
 }catch(e){
  $('processing').textContent='No se envió la portada. '+e.message
  $('processing').scrollIntoView({block:'center'})
 }finally{busy=false}
}
init().catch(()=>{$('status').textContent='No se pudo abrir el catálogo local. Habilita almacenamiento y recarga.'})

const aiDraft=new WeakMap()
$('create').textContent='Ver vista previa local sin OpenAI'
$('create').className='link'
const primary=document.createElement('button')
primary.id='artistic';primary.className='gold';primary.disabled=true;primary.style.width='100%'
primary.textContent=embedded?'Generar 4 fotos NOIR con OpenAI':'Continuar con OpenAI en Admin'
primary.onclick=()=>embedded?make(false,true):handoff(shots,target)
$('create').before(primary)
primary.insertAdjacentHTML('beforebegin','<p id="seriesHint" style="color:var(--gold);font-size:14px">Con el frente obtienes retrato, detalle, diagonal y contrapicado.</p>')
document.querySelector('#start article > p').textContent='Toma o sube una foto del frente. Si aparecen otras botellas, usa Encuadrar. El reverso es opcional.'
if(!embedded)primary.insertAdjacentHTML('afterend','<small>La sesión artística se genera desde el Admin. Las capturas se conservan en este navegador al continuar.</small>')
let aiEnabled=false
if(embedded){
 const hint=document.createElement('p')
 hint.textContent='Comprobando configuración de OpenAI…'
 $('create').after(hint)
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==parent||e.data?.id!==requested||e.data.type!=='noir-status')return
  aiEnabled=e.data.enabled===true
  hint.textContent=aiEnabled?'OpenAI configurado · Generación con costo por uso. Verifica la botella antes de confirmar.':'OpenAI sin confirmar. Puedes procesar tus fotos en este dispositivo.'
  inputs()
  if($('aiStart'))$('aiStart').disabled=!aiEnabled
 })
}
function aiTake(refs,slot){
 return new Promise((resolve,reject)=>{
  const nonce=crypto.randomUUID()
  function finish(){
   clearTimeout(timer);window.removeEventListener('message',receive)
  }
  function receive(e){
   if(e.origin!==location.origin||e.source!==parent||e.data?.type!=='noir-result'||e.data.id!==requested||e.data.nonce!==nonce)return
   finish()
   if(e.data.photo?.type==='image/jpeg')resolve(e.data.photo)
   else reject(Error(e.data.error||'No se recibió la toma.'))
  }
  const timer=setTimeout(()=>{finish();reject(Error('Tiempo agotado. Revisa el consumo antes de reintentar.'))},360000)
  window.addEventListener('message',receive)
  parent.postMessage({type:'noir-ai',nonce,id:requested,slot,refs},location.origin)
 })
}
function aiPanel(s){
 $('title').insertAdjacentHTML('afterend','<div><button class="gold" id="aiStart">Generar 4 fotos con OpenAI</button><p role="status" id="aiProgress"></p></div>')
 const button=$('aiStart'),info=$('aiProgress')
 button.disabled=!aiEnabled
 info.textContent=aiEnabled?'Revisa letras, sellos y forma de la botella antes de publicar. La IA puede modificarlos.':'OpenAI sin confirmar. La serie local sigue disponible.'
 button.onclick=()=>generateSeries(s,button,info)
}
async function generateSeries(s,button,info){
  const draft=aiDraft.get(s)||[]
  if(busy||!aiEnabled)return
  const targetNames=titles(s.originals.length,true)
  if(!confirm('¿Enviar '+(s.originals.length===1?'la foto frontal':'las dos fotos')+' de '+(s.r.name||requested)+' a OpenAI para generar '+(4-draft.length)+' fotos en alta calidad? Cuarta toma · '+targetNames[3]+'. Se cobra por uso. La publicación se confirma por separado.')){info.textContent='Generación cancelada. No se enviaron fotos.';return}
  aiDraft.set(s,draft)
  busy=button.disabled=true;inputs();info.scrollIntoView({block:'center'})
  try{
   const refs=[]
   for(const file of s.originals){
    const im=await createImageBitmap(file),small=scaled(im,1600)
    im.close();refs.push(await blob(small,.93));small.width=1
   }
   while(draft.length<4){
    const k=draft.length
    info.textContent='OpenAI · '+targetNames[k]+' · '+(k+1)+' de 4. Mantén abierto el estudio.'
    const photo=await aiTake(refs,k)
    if(session!==s)return
    const im=await createImageBitmap(photo)
    if(im.width*4!==im.height*3){im.close();throw Error('La toma llegó en otro formato.')}
    const c=canvas(s.width,s.width*4/3),g=c.getContext('2d')
    g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);im.close()
    draft.push(await blob(c,.97));c.width=1
   }
   s.art=draft;s.mode='OpenAI · original 1152 × 1536 px · ampliado';dirty=true
   aiDraft.delete(s);show()
  }catch(e){
   info.textContent=e.message+' Se conservan '+draft.length+' de 4 tomas mientras mantengas abierta esta sesión. La galería sigue sin cambios.'
   if(button.id==='aiStart')button.textContent='Reintentar desde '+targetNames[draft.length]
  }finally{busy=button.disabled=false;inputs()}
}

async function handoff(files,record){
 if(busy||!db||!files[0]||![1,2].includes(files.length))return
 const id=crypto.randomUUID()
 try{
  const tx=db.transaction('files','readwrite'),store=tx.objectStore('files')
  const cursor=store.openCursor(IDBKeyRange.bound('transfer:','transfer;'))
  cursor.onsuccess=()=>{const c=cursor.result;if(c){if(c.value.expires<Date.now())c.delete();c.continue()}}
  store.put({files,expires:Date.now()+1800000},'transfer:'+id)
  await new Promise((yes,no)=>{tx.oncomplete=yes;tx.onabort=no})
  const next=new URL('/admin/',location.origin)
  next.searchParams.set('noir',id)
  if(/^(RET-\d{4}|MR-[A-F0-9]{16})$/.test(record?.id))next.searchParams.set('pieza',record.id)
  dirty=false;location.assign(next.href)
 }catch{alert('No se pudieron conservar las fotos. Abre el Admin y cárgalas desde Usar estudio.')}
}
async function importShots(){
 const id=params.get('noir')
 if(!/^[a-f0-9-]{36}$/.test(id))return
 try{
  const draft=await request(db.transaction('files').objectStore('files').get('transfer:'+id))
  if(!draft||draft.expires<Date.now())throw Error()
  if(!confirm('¿Usar '+(draft.files.length===1?'la foto frontal':'las dos capturas')+' para '+target.name+' ('+requested+')?'))return
  setTimeout(()=>db.transaction('files','readwrite').objectStore('files').delete('transfer:'+id),Math.max(1,draft.expires-Date.now()))
  fullShots=[...draft.files];shots=[...draft.files];dirty=true;inputs()
  $('status').textContent='Revisa el encuadre antes de generar.'
 }catch{$('status').textContent='Las fotos temporales ya no están disponibles. Vuelve a cargarlas.'}
}
async function focusBottle(i){
 if(busy)return
 const original=fullShots[i]||shots[i],im=await createImageBitmap(original)
 const preview=scaled(im,1050)
 im.close()
 popup('<h3>'+(i?'Reverso':'Frente')+' · Encuadrar</h3><p>Arrastra de una esquina a la opuesta alrededor de la botella. Incluye tapón y base. Puedes repetir el trazo.</p><canvas id="framePhoto" style="display:block;max-width:100%;max-height:48dvh;margin:auto;touch-action:none;cursor:crosshair"></canvas><div class="tools"><button id="acceptCrop" class="gold" disabled>Usar encuadre</button><button id="whole">Foto completa</button></div><small id="cropNote" role="status"></small>')
 $('modal').scrollTop=0
 const c=$('framePhoto'),g=c.getContext('2d')
 c.width=preview.width;c.height=preview.height;g.drawImage(preview,0,0)
 let anchor,box
 function point(e){
  const r=c.getBoundingClientRect()
  return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]
 }
 c.onpointerdown=e=>{if(!e.isPrimary)return;anchor=point(e);c.setPointerCapture(e.pointerId);$('acceptCrop').disabled=true}
 c.onpointermove=e=>{
  if(!anchor||!e.isPrimary)return
  const [a,b]=anchor,[x,y]=point(e)
  box=[Math.min(a,x),Math.min(b,y),Math.abs(a-x),Math.abs(b-y)]
  const rect=box.map((v,j)=>v*(j%2?c.height:c.width))
  g.drawImage(preview,0,0);g.fillStyle='#000b';g.fillRect(0,0,c.width,c.height)
  if(rect[2]&&rect[3])g.drawImage(preview,...rect,...rect)
  g.strokeStyle='#f7d58c';g.lineWidth=4;g.strokeRect(...rect)
  $('acceptCrop').disabled=rect[2]<35||rect[3]<50
 }
 c.onpointerup=e=>{c.onpointermove(e);anchor=null}
 c.onpointercancel=()=>{anchor=null}
 function apply(file){shots[i]=file;dirty=true;inputs();$('modal').close();$('status').textContent='Comprueba que solo aparezca la botella de la ficha.'}
 $('whole').onclick=()=>apply(original)
 $('acceptCrop').onclick=async()=>{
  try{
   const src=await createImageBitmap(original)
   const [x,y,w,h]=box.map((v,j)=>Math.round(v*(j%2?src.height:src.width)))
   const scale=Math.min(1,4096/Math.max(w,h)),out=canvas(Math.round(w*scale),Math.round(h*scale))
   out.getContext('2d').drawImage(src,x,y,w,h,0,0,out.width,out.height);src.close()
   apply(await blob(out,.98))
  }catch{$('cropNote').textContent='No se pudo aplicar el encuadre. Intenta de nuevo.'}
 }
}
