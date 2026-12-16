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
async function compose(im,k,t,W=2304,light=100){
 const H=W*4/3,c=canvas(W,H),g=c.getContext('2d'),edge=im.masked?null:outline(im,t)
 const gradient=(x,y,r,a,b)=>{let f=g.createRadialGradient(x,y,0,x,y,r);f.addColorStop(0,a);f.addColorStop(1,b);return f}
 g.clearRect(0,0,W,H);const bg=gradient(k===3?W*.69:W*.34,H*.54,W*.82,k===3?'#5a472f':'#46301e','#070807')
 const [z,rot,fy]=[[.88,0,.50],[2.14,-.13,.61],[1.33,.69,.50],[1.05,0,.535]][k]
 const s=Math.min(H*z/im.height,W*z*1.43/im.width),w=im.width*s,h=im.height*s
 g.save();g.translate(W/2,H/2);g.rotate(rot);g.translate(-w/2,-h*fy)
 if(edge){
 let {part,top,w:a,h:b}=edge
 g.beginPath();part.forEach((p,i)=>g.lineTo(p[0]*w/a,(i+top)*h/b))
 for(let i=part.length-1;i>=0;i--)g.lineTo(part[i][1]*w/a,(i+top)*h/b)
 g.closePath();g.shadowColor='#000';g.shadowBlur=65;g.shadowOffsetY=36;g.fillStyle='#111';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;g.clip()
 }
 g.filter='contrast(1.11) saturate(0.94) brightness('+light/100+')';g.drawImage(im,0,0,w,h);g.filter='none'
 g.globalCompositeOperation="source-atop";let f=g.createLinearGradient(0,0,w,0)
 for(let [p,a] of [[0,.99],[.12,.6],[.28,.06],[.48,0],[.67,.09],[.9,.72],[1,1]])f.addColorStop(p,'rgba(6,5,4,'+a+')')
 g.fillStyle=f;g.fillRect(0,0,w,h)
 if(!edge&&!im.masked){let v=g.createLinearGradient(0,0,0,h);for(let [p,a] of [[0,1],[.14,0],[.86,0],[1,1]])v.addColorStop(p,'rgba(7,8,7,'+a+')');g.fillStyle=v;g.fillRect(0,0,w,h)}
 g.globalCompositeOperation=im.masked?"source-atop":"screen";g.fillStyle=gradient(w*.29,h*.27,w*.52,'#ffb45535','#0000');g.fillRect(0,0,w,h);g.restore();g.globalCompositeOperation="destination-over";g.fillStyle=bg;g.fillRect(0,0,W,H);g.globalCompositeOperation="source-over"
 g.fillStyle=gradient(W*.5,H*.49,W*.83,'#0000','#030303c0');g.fillRect(0,0,W,H)
 let result=await blob(c);c.width=1;return result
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
 cut.masked=true;return cut
}
