const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
const blob=(c,q=.96)=>new Promise((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error('Memoria insuficiente')),'image/jpeg',q))
function scaled(im,size){
 const r=Math.min(1,size/Math.max(im.width,im.height)),c=canvas(Math.round(im.width*r),Math.round(im.height*r))
 c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c
}
// Estimate the silhouette against a plain background from robust per-row edge samples.
function outline(im,t){
 const c=scaled(im,480),w=c.width,h=c.height,d=c.getContext('2d').getImageData(0,0,w,h).data
 let rows=[]
 for(let y=0;y<h;y++){
 function scan(s){
 const at=x=>(w*y+(s?x:w-1-x))*4,base=[0,0,0]
 for(let x=0;x<6;x++)for(let k=0;k<3;k++)base[k]+=d[at(x)+k]/6
 let n=0
 for(let x=4;x<w*.51;x++){
 let j=at(x),delta=Math.abs(d[j]-base[0])+Math.abs(d[j+1]-base[1])+Math.abs(d[j+2]-base[2])
 n=delta>t*3?n+1:0;if(n>=4)return x-3
 }return w/2}
 rows.push([scan(true),w-scan(false)])
 }
 const smooth=rows.map((r,i)=>[0,1].map(k=>{let a=rows.slice(Math.max(0,i-5),i+6).map(z=>z[k]).sort((a,b)=>a-b);return a[a.length>>1]}))
 let active=smooth.map(([a,b],i)=>b-a>w*.055?i:-1).filter(i=>i>=0)
 if(!t||active.length<h*.48)return null
 let top=active[0],bottom=active.at(-1),part=smooth.slice(top,bottom+1)
 for(let i=0;i<part.length;i++)if(part[i][1]-part[i][0]<w*.045)part[i]=part[i-1]||part[0]
 return {part,top,w,h}
}
// Measure the mask instead of assuming that the phone was centered.
function measureMask(d){
 let x0=320,y0=320,x1=0,y1=0
 for(let y=0;y<320;y++)for(let x=0;x<320;x++){
  if(d.data[(320*y+x)*4+3]<140)continue
  x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)
 }
 return [x0,y0,x1+1-x0,y1+1-y0].map(v=>v/320)
}
function retouch(c){
 const g=c.getContext('2d'),w=c.width,h=c.height
 // Tiled local contrast with bounded luminance gain to protect lettering and highlights.
 for(let top=1;top<h-1;top+=180){
  const rows=Math.min(180,h-1-top),p=g.getImageData(0,top-1,w,rows+2),a=p.data
  const Y=new Uint8Array(a.length/4)
  for(let j=0;j<Y.length;j++)Y[j]=(54*a[j*4]+183*a[j*4+1]+19*a[j*4+2])>>8
  for(let y=1;y<=rows;y++)for(let x=1;x<w-1;x++){
   const i=y*w+x,k=i*4
   if(a[k+3]<245||a[k-1]<245||a[k+7]<245)continue
   const lum=Y[i],micro=lum-(Y[i-1]+Y[i+1]+Y[i-w]+Y[i+w])/4
   const gain=Math.max(-6,Math.min(6,micro*.46))*Math.min(1,lum/25,(255-lum)/24)
   for(let ch=0;ch<3;ch++)a[k+ch]+=gain
  }
  g.putImageData(p,0,top-1,0,1,w,rows)
 }
}
async function compose(im,k,t,W=2304,light=100){
 const H=W*4/3,c=canvas(W,H),g=c.getContext('2d'),edge=im.masked?null:outline(im,t)
 const gradient=(x,y,r,a,b)=>{let f=g.createRadialGradient(x,y,0,x,y,r);f.addColorStop(0,a);f.addColorStop(1,b);return f}
 const [bx,by,bw,bh]=im.bounds||[0,0,1,1]
 const [z,rot,fy]=[[.84,0,.51],[2.06,-.095,.615],[1.32,.705,.48],[.86,0,.51],[1.74,.042,.235]][k]
 const s=Math.min(H*z/(im.height*bh),W*(k===1?1.65:k===2?1.24:.82)/(im.width*bw)),w=im.width*s,h=im.height*s
 const B=w*bw,L=h*bh,base=H/2+L*(1-fy),standing=k===0||k===3
 const background=gradient(W*(k===3?.65:.32),H*.47,W*.77,k===3?'#3d382e':'#473320','#070809')
 g.save();g.translate(W/2,H/2);g.rotate(rot);g.translate(-w*bx-B/2,-h*by-L*fy)
 if(edge){
  let {part,top,w:a,h:b}=edge;g.beginPath()
  part.forEach((p,i)=>g.lineTo(p[0]*w/a,(top+i)*h/b))
  for(let i=part.length-1;i>=0;i--)g.lineTo(part[i][1]*w/a,(top+i)*h/b)
  g.closePath();g.clip()
 }
 g.imageSmoothingQuality='high'
 g.filter='contrast(1.055) brightness('+light/100+')'
 g.drawImage(im,0,0,w,h);g.filter='none'
 g.globalCompositeOperation='source-atop'
 g.translate(w*bx,h*by)
 const shade=g.createLinearGradient(0,0,B,0)
 for(const [p,a] of [[0,.48],[.065,.12],[.21,.035],[.45,0],[.7,.035],[.91,.27],[1,.54]])shade.addColorStop(p,'rgba(6,5,4,'+a+')')
 g.fillStyle=shade;g.fillRect(-B,-L,3*B,L*3)
 g.fillStyle=gradient(B*.21,L*.21,B*.55,'#ffd6a323','#ffdb9400');g.fillRect(-B,-L,3*B,L*3)
 if(!im.masked&&!edge){
  let v=g.createLinearGradient(0,0,0,h)
  for(let [p,a] of [[0,1],[.11,0],[.89,0],[1,1]])v.addColorStop(p,'rgba(7,8,7,'+a+')')
  g.fillStyle=v;g.fillRect(0,0,w,h)
 }
 g.restore()
 g.globalCompositeOperation='destination-over'
 if(standing&&im.masked){
  const pool=(x,y,rx,ry,a)=>{
   g.save();g.translate(x,y);g.scale(rx,ry);g.fillStyle=gradient(0,0,1,a,'#0000');g.fillRect(-1,-1,2,2);g.restore()
  }
  pool(W*.51,base-L*.01,B*.63,H*.028,'#000000ff')
  pool(W*.60,base,B*.83,H*.051,'#000000da')
  pool(W*.39,base-L*.015,W*.57,H*.09,'#aa7a4266')
 }
 g.fillStyle=background;g.fillRect(0,0,W,H)
 g.globalCompositeOperation='source-over'
 g.fillStyle=gradient(W*.49,H*.48,W*.82,'#0000','#020304a5');g.fillRect(0,0,W,H)
 const result=await blob(c,.97);c.width=1;return result
}
async function labels(images){
 const base=new URL('.',location.href).href
 const worker=await Tesseract.createWorker('spa',1,{workerPath:base+'worker.min.js',corePath:base+'tesseract-core-lstm.wasm.js',langPath:base.slice(0,-1),workerBlobURL:false,cacheMethod:'none'})
 try{
 await worker.setParameters({tessedit_pageseg_mode:'11'})
 let lines=[]
 for(let im of images){
 let c=scaled(im,2050),clip=canvas(c.width*.8,c.height*.76),g=clip.getContext('2d')
 g.filter='grayscale(1) contrast(1.35)';g.drawImage(c,-.1*c.width,-.19*c.height)
 lines.push((await worker.recognize(clip)).data.text)
 }return lines.join('\n')
 }finally{await worker.terminate()}
}
let net
const masks=new WeakMap()
async function isolate(im,t){
 if(!t)return im
 if(!masks.has(im)){
 ort.env.wasm.numThreads=1;ort.env.wasm.simd=true
 net??=await ort.InferenceSession.create('u2netp.onnx',{executionProviders:['wasm']})
 let c=canvas(320,320),g=c.getContext('2d'),n=320*320
 g.drawImage(im,0,0,320,320)
 let data=g.getImageData(0,0,320,320).data,a=new Float32Array(3*n)
 for(let i=0;i<n;i++)for(let k=0;k<3;k++)a[k*n+i]=(data[i*4+k]/255-[.485,.456,.406][k])/[.229,.224,.225][k]
 let out=await net.run({[net.inputNames[0]]:new ort.Tensor('float32',a,[1,3,320,320])})
 masks.set(im,out[net.outputNames[0]].data)
 }
 let m=masks.get(im),c=canvas(320,320),g=c.getContext('2d'),d=g.createImageData(320,320),sum=0
 for(let i=0;i<m.length;i++){let p=Math.min(1,Math.max(0,(m[i]-t/100)*5+.5));d.data[i*4+3]=p*255;sum+=p}
 if(sum<2000||sum>98000)throw Error('Máscara insuficiente')
 g.putImageData(d,0,0)
 let cut=scaled(im,4096),ctx=cut.getContext('2d')
 ctx.globalCompositeOperation='destination-in';ctx.imageSmoothingQuality='high';ctx.drawImage(c,0,0,cut.width,cut.height)
 cut.bounds=measureMask(d);cut.masked=true;retouch(cut);return cut
}
