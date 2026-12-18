/* Процедурные модели машин: гладкий кузов «лофтом» по сечениям + детали, посаженные на поверхность лучами.
   Подключается как обычный скрипт после three.js; экспортирует window.CARS. */
(function(){
const THREE=window.THREE;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,TAU=Math.PI*2;
const PAINT=0,GLASS=1,BLACK=2,CHROME=3,UNDER=4;

function pchip(K){const n=K.length,X=K.map(k=>k[0]),Y=K.map(k=>k[1]),h=[],d=[],m=[];
  for(let i=0;i<n-1;i++){h[i]=X[i+1]-X[i];d[i]=(Y[i+1]-Y[i])/h[i]}
  m[0]=d[0];m[n-1]=d[n-2];for(let i=1;i<n-1;i++){if(d[i-1]*d[i]<=0)m[i]=0;else{const a=2*h[i]+h[i-1],b=h[i]+2*h[i-1];m[i]=(a+b)/(a/d[i-1]+b/d[i])}}
  return x=>{if(x<=X[0])return Y[0];if(x>=X[n-1])return Y[n-1];let i=0;while(x>X[i+1])i++;const t=(x-X[i])/h[i],t2=t*t,t3=t2*t;
    return(2*t3-3*t2+1)*Y[i]+(t3-2*t2+t)*h[i]*m[i]+(-2*t3+3*t2)*Y[i+1]+(t3-t2)*h[i]*m[i+1]}}
const cr=(a,b,c,d,t)=>.5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);

function makeFn(c){const fb=pchip(c.b),fs=pchip(c.s),ft=pchip(c.t),fw=pchip(c.wr);
  return z=>{const u=z/(c.L/2),p=u>0?c.pF:c.pR;const w=c.W*Math.pow(Math.max(0,1-Math.pow(Math.min(1,Math.abs(u)),p)),1/p);
    let b=fb(z);for(const A of c.arches){const dz=z-A.z;if(Math.abs(dz)<A.r)b=Math.max(b,A.y+Math.sqrt(A.r*A.r-dz*dz))}
    return{b,s:fs(z),t:ft(z),w,wr:fw(z)}}}
function section(q,nS){const{b,s,t,w}=q;const k=Math.min(1,w/.5);const a=clamp((t-s-.03)/.2,0,1);const wr=Math.min(q.wr,w-.13*k);
  const P=[[0,b],[w*.84,b],[w-.035*k,b+.055*k],[w,b+.3*(s-b)],[w,b+.68*(s-b)],[w-.03*k,s-.05*k],[w-.075*k,s]];
  const hood=[[w*.72,s+(t-s)*.55],[w*.42,s+(t-s)*.9],[w*.18,t-.002]],cab=[[w-.125*k,s+.035],[wr+.03,t-.085],[Math.max(0,wr-.085),t-.014]];
  for(let i=0;i<3;i++)P.push([lerp(hood[i][0],cab[i][0],a),lerp(hood[i][1],cab[i][1],a)]);P.push([0,t]);
  const n=P.length-1,o=[];for(let j=0;j<nS;j++){const u=j*n/(nS-1),i=Math.min(n-1,Math.floor(u)),f=u-i;const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(n,i+2)];
    o.push([Math.max(0,cr(p0[0],p1[0],p2[0],p3[0],f)),cr(p0[1],p1[1],p2[1],p3[1],f)])}return o}
function loft(c,nZ,nS,cls){const fn=makeFn(c);const R=[];
  for(let i=0;i<nZ;i++){const u=i/(nZ-1);const z=-c.L/2+c.L*(.35*u+.65*(.5-.5*Math.cos(Math.PI*u)));const q=fn(z);R.push({z,q,p:section(q,nS)})}
  const pos=new Float32Array(2*nZ*nS*3);let o=0;for(const sd of[1,-1])for(const r of R)for(const v of r.p){pos[o++]=v[0]*sd;pos[o++]=v[1];pos[o++]=r.z}
  const L=[[],[],[],[],[]],off=nZ*nS;
  for(let i=0;i<nZ-1;i++)for(let j=0;j<nS-1;j++){const A=R[i].p,B=R[i+1].p;const cx=(A[j][0]+A[j+1][0]+B[j][0]+B[j+1][0])/4,cy=(A[j][1]+A[j+1][1]+B[j][1]+B[j+1][1])/4,cz=(R[i].z+R[i+1].z)/2;
    const k=cls(cx,cy,cz,fn(cz),(j+.5)*10/(nS-1));
    for(const sd of[0,1]){const a=sd*off+i*nS+j,b=a+nS,cc=b+1,d=a+1;if(sd===0)L[k].push(a,d,b,d,cc,b);else L[k].push(a,b,d,d,b,cc)}}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  let n=0;L.forEach(l=>n+=l.length);const idx=new Uint32Array(n);let s=0;L.forEach((l,m)=>{idx.set(l,s);g.addGroup(s,l.length,m);s+=l.length});
  g.setIndex(new THREE.BufferAttribute(idx,1));g.computeVertexNormals();
  const N=g.attributes.normal;for(let i=0;i<N.count;i++){if(Math.abs(pos[i*3])<1e-4){const x=0,y=N.getY(i),z=N.getZ(i),l=Math.hypot(y,z)||1;N.setXYZ(i,x,y/l,z/l)}}
  return{geo:g,fn}}

/* --- поверхность для «посадки» деталей лучами вдоль осей --- */
function surf(g){const p=g.attributes.position.array,nm=g.attributes.normal.array,ix=g.index.array;const T=[];
  for(let i=0;i<ix.length;i+=3){const a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3;T.push([p[a],p[a+1],p[a+2],p[b],p[b+1],p[b+2],p[c],p[c+1],p[c+2],nm[a],nm[a+1],nm[a+2],nm[b],nm[b+1],nm[b+2],nm[c],nm[c+1],nm[c+2]])}return T}
// ax: ось луча (0=x,1=y,2=z), sg: +1 — берём максимальную координату (вид спереди/сверху/справа)
const AX=[[2,1],[0,2],[0,1]];
function hitter(T,ax,sg,r1,r2){const[c1,c2]=AX[ax];const C=T.filter(t=>{const mn1=Math.min(t[c1],t[3+c1],t[6+c1]),mx1=Math.max(t[c1],t[3+c1],t[6+c1]),mn2=Math.min(t[c2],t[3+c2],t[6+c2]),mx2=Math.max(t[c2],t[3+c2],t[6+c2]);return mx1>=r1[0]&&mn1<=r1[1]&&mx2>=r2[0]&&mn2<=r2[1]});
  return(u,v)=>{let best=null,bv=-1e9;for(const t of C){const ax1=t[c1],ay1=t[c2],bx=t[3+c1],by=t[3+c2],cx=t[6+c1],cy=t[6+c2];const d=(by-cy)*(ax1-cx)+(cx-bx)*(ay1-cy);if(Math.abs(d)<1e-12)continue;
      const l1=((by-cy)*(u-cx)+(cx-bx)*(v-cy))/d,l2=((cy-ay1)*(u-cx)+(ax1-cx)*(v-cy))/d,l3=1-l1-l2;if(l1<-1e-6||l2<-1e-6||l3<-1e-6)continue;
      const w=(l1*t[ax]+l2*t[3+ax]+l3*t[6+ax])*sg;if(w>bv){bv=w;best=[l1,l2,l3,t]}}
    if(!best)return null;const[l1,l2,l3,t]=best;const P=new THREE.Vector3(l1*t[0]+l2*t[3]+l3*t[6],l1*t[1]+l2*t[4]+l3*t[7],l1*t[2]+l2*t[5]+l3*t[8]);
    const N=new THREE.Vector3(l1*t[9]+l2*t[12]+l3*t[15],l1*t[10]+l2*t[13]+l3*t[16],l1*t[11]+l2*t[14]+l3*t[17]).normalize();return{P,N}}}
function patch(T,ax,sg,r1,r2,n1,n2,off,mask,flipU){const H=hitter(T,ax,sg,r1,r2);const[c1,c2]=AX[ax];const V=[];
  for(let j=0;j<=n2;j++)for(let i=0;i<=n1;i++){const u=lerp(r1[0],r1[1],i/n1),v=lerp(r2[0],r2[1],j/n2);const h=H(u,v);V.push(h?h.P.addScaledVector(h.N,off):null)}
  const pos=[],uv=[],dir=new THREE.Vector3();dir.setComponent(ax,sg);const e1=new THREE.Vector3(),e2=new THREE.Vector3(),cn=new THREE.Vector3();
  const put=(a,b,c,ua,ub,uc)=>{e1.subVectors(b,a);e2.subVectors(c,a);cn.crossVectors(e1,e2);if(cn.dot(dir)<0){[b,c]=[c,b];[ub,uc]=[uc,ub]}pos.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);uv.push(...ua,...ub,...uc)};
  for(let j=0;j<n2;j++)for(let i=0;i<n1;i++){const s=(i+.5)/n1,t=(j+.5)/n2;if(!mask(lerp(r1[0],r1[1],s),lerp(r2[0],r2[1],t),s,t))continue;
    const a=V[j*(n1+1)+i],b=V[j*(n1+1)+i+1],c=V[(j+1)*(n1+1)+i+1],d=V[(j+1)*(n1+1)+i];if(!a||!b||!c||!d)continue;
    const U=(ii,jj)=>[flipU?1-ii/n1:ii/n1,jj/n2];put(a,b,c,U(i,j),U(i+1,j),U(i+1,j+1));put(a,c,d,U(i,j),U(i+1,j+1),U(i,j+1))}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();return g}
function at(T,ax,sg,u,v){return hitter(T,ax,sg,[u-.05,u+.05],[v-.05,v+.05])(u,v)}
const ell=(x,y,cx,cy,rx,ry)=>((x-cx)/rx)**2+((y-cy)/ry)**2;

/* --- материалы --- */
function mats(color,env){
  const M={};
  M.paint=new THREE.MeshPhysicalMaterial({color,metalness:.55,roughness:.34,clearcoat:1,clearcoatRoughness:.03,envMapIntensity:1});
  M.glass=new THREE.MeshPhysicalMaterial({color:0x04070b,metalness:.2,roughness:.02,transparent:true,opacity:.74,clearcoat:1,envMapIntensity:1.6,depthWrite:false});
  M.black=new THREE.MeshStandardMaterial({color:0x0b0b0d,roughness:.55,metalness:.2});
  M.chrome=new THREE.MeshStandardMaterial({color:0xf2f4f8,roughness:.07,metalness:1,envMapIntensity:1.4});
  M.under=new THREE.MeshStandardMaterial({color:0x08080a,roughness:.9});
  M.dchrome=new THREE.MeshStandardMaterial({color:0x707680,roughness:.18,metalness:1});
  M.lens=new THREE.MeshPhysicalMaterial({color:0xffffff,metalness:0,roughness:0,transparent:true,opacity:.18,clearcoat:1,envMapIntensity:2,depthWrite:false});
  M.rubber=new THREE.MeshStandardMaterial({color:0x161618,roughness:.88});
  M.rim=new THREE.MeshStandardMaterial({color:0xc9cdd3,roughness:.22,metalness:.95});
  M.disc=new THREE.MeshStandardMaterial({color:0x5a5c60,roughness:.45,metalness:.9});
  M.head=new THREE.MeshBasicMaterial({color:new THREE.Color(5,5,4.6),toneMapped:false});
  M.fog=new THREE.MeshBasicMaterial({color:new THREE.Color(2.2,2.1,1.8),toneMapped:false});
  M.amber=new THREE.MeshBasicMaterial({color:new THREE.Color(1.6,.7,.1),toneMapped:false});
  M.leather=new THREE.MeshStandardMaterial({color:0x9a8a70,roughness:.7});
  M.dash=new THREE.MeshStandardMaterial({color:0x1a1814,roughness:.8});
  M.list=[M.paint,M.glass,M.black,M.chrome,M.under];
  return M}
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.anisotropy=8;return t}
function kgFlag(x,X,Y,W,H){x.fillStyle='#e8112d';x.fillRect(X,Y,W,H);x.fillStyle='#ffef00';x.beginPath();x.arc(X+W/2,Y+H/2,H*.32,0,TAU);x.fill();x.strokeStyle='#e8112d';x.lineWidth=H*.05;x.beginPath();x.arc(X+W/2,Y+H/2,H*.18,0,TAU);x.stroke()}
const plateKG2=(a,b)=>canvasTex(300,170,(x,w,h)=>{x.fillStyle='#f6f6f2';x.fillRect(0,0,w,h);x.strokeStyle='#111';x.lineWidth=7;x.strokeRect(5,5,w-10,h-10);x.fillStyle='#111';x.textAlign='center';x.textBaseline='middle';
  x.font='bold 78px "Arial Narrow",Arial,sans-serif';x.fillText(a,w/2,50);kgFlag(x,22,98,64,42);x.font='bold 70px "Arial Narrow",Arial,sans-serif';x.fillText(b,w/2+40,122)});
const plateKG1=t=>canvasTex(520,112,(x,w,h)=>{x.fillStyle='#f6f6f2';x.fillRect(0,0,w,h);x.strokeStyle='#111';x.lineWidth=6;x.strokeRect(4,4,w-8,h-8);kgFlag(x,16,26,70,46);x.fillStyle='#111';x.font='bold 13px Arial';x.fillText('KG',38,94);
  x.font='bold 80px "Arial Narrow",Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(t,w/2+40,60)});
const tailTex=canvasTex(256,64,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ff3a28');g.addColorStop(.6,'#c40c08');g.addColorStop(1,'#7a0604');x.fillStyle=g;x.fillRect(0,0,w,h);
  x.fillStyle='rgba(255,170,40,.85)';x.fillRect(w*.55,h*.08,w*.42,h*.28);x.fillStyle='rgba(255,255,255,.75)';x.fillRect(w*.02,h*.62,w*.22,h*.28);x.fillStyle='rgba(0,0,0,.22)';for(let i=0;i<h;i+=8)x.fillRect(0,i,w,2)});
const sprTail=canvasTex(64,128,(x,w,h)=>{const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ff9a10');g.addColorStop(.25,'#ff9a10');g.addColorStop(.26,'#ff2a1a');g.addColorStop(.6,'#c00c08');g.addColorStop(.61,'#ffffff');g.addColorStop(.8,'#ffffff');g.addColorStop(.81,'#b00a06');g.addColorStop(1,'#b00a06');x.fillStyle=g;x.fillRect(0,0,w,h)});
const rexTex=canvasTex(1024,256,(x,w,h)=>{x.clearRect(0,0,w,h);x.font='italic 900 190px Impact,"Arial Black",sans-serif';x.textAlign='center';x.textBaseline='middle';const g=x.createLinearGradient(0,0,w,0);g.addColorStop(0,'#ff1e56');g.addColorStop(1,'#ffa020');
  x.save();x.translate(w/2,h/2);x.transform(1,0,-.18,1,0,0);x.lineWidth=14;x.strokeStyle='#0a0a0a';x.strokeText('REX',0,8);x.fillStyle=g;x.fillText('REX',0,8);x.restore();x.fillStyle=g;x.fillRect(60,h-34,w-120,10)});
const plateMat=t=>new THREE.MeshStandardMaterial({map:t,roughness:.35,metalness:.1,polygonOffset:true,polygonOffsetFactor:-2});

function wheel(M,R,W,spokes){const g=new THREE.Group();const r=R,w=W/2;
  const tp=[[r*.66,-w],[r*.77,-w*1.03],[r*.9,-w*.97],[r*.97,-w*.82],[r,-w*.45],[r*1.005,0],[r,w*.45],[r*.97,w*.82],[r*.9,w*.97],[r*.77,w*1.03],[r*.66,w]].map(p=>new THREE.Vector2(p[0],p[1]));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(tp,36).rotateZ(-Math.PI/2),M.rubber));
  const rb=[[r*.64,w*.93],[r*.66,w*.9],[r*.64,-w*.9],[r*.6,-w*.8]].map(p=>new THREE.Vector2(p[0],p[1]));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(rb,32).rotateZ(-Math.PI/2),M.dchrome));
  const face=[[r*.05,w*.98],[r*.16,w*1.0],[r*.22,w*.96],[r*.56,w*.82],[r*.64,w*.96],[r*.66,w*.92]].map(p=>new THREE.Vector2(p[0],p[1]));
  const dish=new THREE.Mesh(new THREE.LatheGeometry(face,32).rotateZ(-Math.PI/2),M.rim);g.add(dish);
  const sp=new THREE.BoxGeometry(w*.35,r*.42,r*.075);sp.translate(w*.86,r*.4,0);
  for(let i=0;i<spokes;i++)for(const d of[-.11,.11]){const m=new THREE.Mesh(sp,M.rim);m.rotation.x=i/spokes*TAU+d;g.add(m)}
  const disc=new THREE.Mesh(new THREE.CylinderGeometry(r*.5,r*.5,w*.25,28).rotateZ(Math.PI/2),M.disc);disc.position.x=w*.2;g.add(disc);
  const cal=new THREE.Mesh(new THREE.BoxGeometry(w*.35,r*.22,r*.36),M.black);cal.position.set(w*.32,r*.32,-r*.25);cal.userData.static=1;g.add(cal);
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(r*.1,r*.1,w*.1,20).rotateZ(Math.PI/2),M.chrome);cap.position.x=w*1.0;g.add(cap);
  return g}
function star(M,r){const g=new THREE.Group();g.add(new THREE.Mesh(new THREE.TorusGeometry(r,r*.11,8,28),M.chrome));
  for(let i=0;i<3;i++){const s=new THREE.Mesh(new THREE.ConeGeometry(r*.13,r,4),M.chrome);s.position.set(Math.sin(i*TAU/3)*r*.5,Math.cos(i*TAU/3)*r*.5,0);s.rotation.z=-i*TAU/3;g.add(s)}return g}
function orient(o,P,N){o.position.copy(P);o.lookAt(P.clone().add(N))}

/* ================= W211 ================= */
function buildW211(color){
  const M=mats(color);const root=new THREE.Group(),body=new THREE.Group();root.add(body);
  const C={L:4.82,W:.905,pF:5.6,pR:5.5,
    b:[[-2.41,.45],[-2.33,.31],[-2.1,.25],[-1.8,.22],[1.9,.21],[2.2,.25],[2.36,.3],[2.41,.37]],
    s:[[-2.41,.82],[-2.34,.93],[-2.15,.985],[-1.5,1.0],[-.4,.985],[.6,.965],[1.0,.945],[1.6,.9],[2.1,.845],[2.3,.8],[2.41,.73]],
    t:[[-2.41,.84],[-2.34,.975],[-2.1,1.03],[-1.7,1.045],[-1.45,1.065],[-1.15,1.25],[-.85,1.39],[-.45,1.452],[0,1.452],[.25,1.40],[.6,1.2],[.98,.99],[1.3,.965],[1.8,.92],[2.15,.87],[2.3,.83],[2.41,.76]],
    wr:[[-1.6,.52],[-1.1,.63],[-.5,.70],[0,.70],[.5,.64],[1.0,.5]],
    arches:[{z:1.49,r:.39,y:.33},{z:-1.36,r:.39,y:.33}]};
  const cls=(x,y,z,q,u)=>{if(u<1.2)return UNDER;const a=(q.t-q.s-.03)/.2;if(u<6.95||a<.3)return PAINT;
    if(u<8){const dy=y-q.s,zf=.80-dy*.95,zr=-1.2+dy*.85;if(z<zf&&z>zr){if(dy<.075)return CHROME;if(Math.abs(z+.2)<.045)return BLACK;if(y>q.t-.1)return CHROME;return GLASS}
      if(z>=zf&&z<1.0)return BLACK;return PAINT}
    if(u<9)return PAINT;if(z>.16&&z<.99)return GLASS;if(z<-.82&&z>-1.46)return GLASS;return PAINT};
  const{geo}=loft(C,120,41,cls);const shell=new THREE.Mesh(geo,M.list);shell.castShadow=true;body.add(shell);
  const T=surf(geo);const add=(g,m,cast)=>{const o=new THREE.Mesh(g,m);if(cast)o.castShadow=true;body.add(o);return o};
  const headGlow=[],tailMats=[],revs=[];
  for(const s of[1,-1]){const X=x=>x*s,rx=s>0?[.24,.84]:[-.84,-.24];
    const E=[[.625,.705,.14,.1],[.40,.69,.09,.08]];const inE=(x,y,k)=>E.some(e=>ell(Math.abs(x),y,e[0],e[1],e[2]*k,e[3]*k)<1);
    add(patch(T,2,1,rx,[.56,.83],72,34,.003,(x,y)=>inE(x,y,1.13),false),M.dchrome);
    add(patch(T,2,1,rx,[.56,.83],72,34,.007,(x,y)=>inE(x,y,1.0)&&!inE(x,y,.38),false),M.chrome);
    const hg=add(patch(T,2,1,rx,[.56,.83],72,34,.012,(x,y)=>inE(x,y,.36),false),M.head);headGlow.push(hg);
    add(patch(T,2,1,rx,[.56,.83],72,34,.022,(x,y)=>inE(x,y,1.06),false),M.lens);
    add(patch(T,2,1,s>0?[.16,.92]:[-.92,-.16],[.5,.58],50,8,.006,(x,y)=>{const c=.548-(.9-Math.abs(x))*.035;return Math.abs(y-c)<.0105&&Math.abs(x)>.2},false),M.chrome);
    add(patch(T,2,1,s>0?[.56,.76]:[-.76,-.56],[.33,.45],20,12,.004,(x,y)=>ell(Math.abs(x),y,.66,.39,.075,.048)<1,false),M.dchrome);
    add(patch(T,2,1,s>0?[.56,.76]:[-.76,-.56],[.33,.45],20,12,.009,(x,y)=>ell(Math.abs(x),y,.66,.39,.055,.034)<1,false),M.fog);
    // задние фонари + переход на бок
    const tl=new THREE.MeshBasicMaterial({map:tailTex,toneMapped:false,color:new THREE.Color(1.3,1.3,1.3)});tailMats.push(tl);
    add(patch(T,2,-1,s>0?[.36,.92]:[-.92,-.36],[.74,.98],36,14,.006,(x,y)=>{const ax=Math.abs(x);return y<.965-(ax-.36)*.04&&y>.775+(.92-ax)*.03},s>0),tl);
    add(patch(T,0,s,[-2.42,-2.2],[.74,.98],16,12,.006,(z,y)=>z<-2.3&&y<.955&&y>.8,s>0),tl);
    const rv=add(patch(T,2,-1,s>0?[.15,.36]:[-.36,-.15],[.79,.86],12,5,.006,()=>true,s>0),new THREE.MeshBasicMaterial({color:0x221010}));revs.push(rv);
    // зеркало
    const mh=at(T,0,s,.78,1.0);if(mh){const m=new THREE.Group();const hs=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),M.paint);hs.scale.set(.06,.075,.13);hs.position.set(s*.13,.02,-.02);hs.castShadow=true;m.add(hs);
      const gl=new THREE.Mesh(new THREE.CircleGeometry(1,20),M.chrome);gl.scale.set(.065,.05,1);gl.position.set(s*.13,.02,-.11);gl.rotation.y=Math.PI;m.add(gl);
      const am=new THREE.Mesh(new THREE.BoxGeometry(.13,.035,.06),M.black);am.position.set(s*.06,-.01,.02);m.add(am);
      const ts=new THREE.Mesh(new THREE.BoxGeometry(.012,.012,.12),M.amber);ts.position.set(s*.19,-.015,-.0);m.add(ts);
      m.position.copy(mh.P);body.add(m)}
    // ручки дверей
    for(const z of[.30,-.62]){const h=at(T,0,s,z,.865);if(h){const d=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),M.chrome);d.scale.set(.016,.016,.075);d.position.copy(h.P).addScaledVector(h.N,.01);body.add(d)}}
    // выхлоп
    for(const dx of[.48,.62]){const e=new THREE.Mesh(new THREE.CylinderGeometry(.04,.042,.18,16,1,true).rotateX(Math.PI/2),M.chrome);e.material.side=THREE.DoubleSide;e.position.set(s*dx,.27,-2.27);body.add(e)}
  }
  // решётка радиатора
  const gw=y=>lerp(.29,.245,clamp((y-.555)/.22,0,1));const inG=(x,y,k)=>y>.555+k&&y<.775-k&&Math.abs(x)<gw(y)-k;
  add(patch(T,2,1,[-.31,.31],[.54,.79],48,30,.004,(x,y)=>inG(x,y,0),false),M.black);
  add(patch(T,2,1,[-.31,.31],[.54,.79],48,30,.014,(x,y)=>inG(x,y,0)&&!inG(x,y,.022),false),M.chrome);
  add(patch(T,2,1,[-.31,.31],[.54,.79],48,48,.010,(x,y)=>inG(x,y,.02)&&(((y-.577)/.198*6)%1)<.42,false),M.chrome);
  add(patch(T,2,1,[-.31,.31],[.54,.79],48,30,.012,(x,y)=>inG(x,y,.02)&&Math.abs(x)<.007,false),M.chrome);
  add(patch(T,2,1,[-.6,.6],[.3,.48],60,18,.003,(x,y)=>y>.31&&y<.465&&Math.abs(x)<.56-(.465-y)*.4&&!(Math.abs(x)<.16&&y>.38),false),M.black);
  add(patch(T,2,1,[-.15,.15],[.375,.545],24,16,.012,()=>true,false),plateMat(plateKG2('0800','BAX')));
  add(patch(T,2,-1,[-.26,.26],[.655,.77],24,10,.008,()=>true,true),plateMat(plateKG1('0800 BAX')));
  add(patch(T,2,-1,[-.32,.32],[.785,.815],30,3,.008,()=>true,true),M.chrome);
  add(patch(T,2,-1,[-.7,.7],[.43,.5],40,4,.004,()=>true,true),M.black);
  // звезда на капоте
  const hs=at(T,1,1,0,2.1);if(hs){const g=new THREE.Group();const b=new THREE.Mesh(new THREE.CylinderGeometry(.018,.024,.025,16),M.chrome);g.add(b);const st=star(M,.034);st.position.y=.05;g.add(st);g.position.copy(hs.P);body.add(g)}
  const rs=at(T,2,-1,0,.9);if(rs){const st=star(M,.04);st.rotation.y=Math.PI;st.scale.z=.3;orient(st,rs.P.addScaledVector(rs.N,.006),rs.N);body.add(st)}
  // салон и Ибрагим
  const box=(w,h,d,m,x,y,z,rx=0)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.x=rx;body.add(o);return o};
  box(1.5,.18,.5,M.dash,0,.92,.62,-.2);
  for(const x of[.36,-.36]){box(.48,.12,.5,M.leather,x,.6,-.3);box(.46,.62,.12,M.leather,x,.9,-.56,.18);box(.22,.15,.08,M.leather,x,1.27,-.62,.15)}
  box(1.36,.14,.5,M.leather,0,.6,-1.0);box(1.3,.45,.12,M.leather,0,.85,-1.22,.2);
  const sw=new THREE.Group();sw.position.set(.36,1.02,.3);sw.rotation.x=-.45;body.add(sw);
  sw.add(new THREE.Mesh(new THREE.TorusGeometry(.18,.02,8,28),M.dash));const swc=new THREE.Mesh(new THREE.CylinderGeometry(.05,.05,.05,14).rotateX(Math.PI/2),M.dash);sw.add(swc);
  const skin=new THREE.MeshStandardMaterial({color:0xc08a64,roughness:.6}),hair=new THREE.MeshStandardMaterial({color:0x14110f,roughness:.85}),jak=new THREE.MeshStandardMaterial({color:0x1b1e26,roughness:.8});
  const dr=new THREE.Group();dr.position.set(.36,0,-.3);body.add(dr);
  const hd=new THREE.Mesh(new THREE.SphereGeometry(.1,20,16),skin);hd.scale.set(.92,1.08,1);hd.position.set(0,1.24,.02);dr.add(hd);
  const hr=new THREE.Mesh(new THREE.SphereGeometry(.104,20,12,0,TAU,0,Math.PI*.55),hair);hr.position.set(0,1.26,0);hr.rotation.x=-.25;dr.add(hr);
  const br=new THREE.Mesh(new THREE.SphereGeometry(.096,16,10,0,TAU,Math.PI*.55,Math.PI*.4),hair);br.position.set(0,1.23,.025);dr.add(br);
  const nk=new THREE.Mesh(new THREE.CylinderGeometry(.045,.05,.08,10),skin);nk.position.set(0,1.13,0);dr.add(nk);
  const ts=new THREE.Mesh(new THREE.CylinderGeometry(.16,.2,.42,12),jak);ts.position.set(0,.93,-.03);ts.rotation.x=-.12;dr.add(ts);
  const arms=[];for(const sx of[-1,1]){const a=new THREE.Mesh(new THREE.CylinderGeometry(.04,.045,.42,8),jak);a.position.set(sx*.15,1.0,.15);a.rotation.x=-1.1;a.rotation.z=sx*.25;dr.add(a);arms.push(a)}
  // колёса
  const wheels=[];for(const[x,z,f]of[[.785,1.49,1],[-.785,1.49,1],[.785,-1.36,0],[-.785,-1.36,0]]){const w=wheel(M,.332,.245,5);if(x<0)w.scale.x=-1;w.position.set(x,.332,z);w.userData.front=f;w.traverse(o=>{if(o.isMesh)o.castShadow=true});root.add(w);wheels.push(w)}
  return{root,body,wheels,M,headGlow,tailMats,revs,sw,shell,lights:{hz:2.42,hy:.7,tz:-2.42,ww:.785,rwz:-1.36,ex:[[.48,.27,-2.42],[-.48,.27,-2.42],[.62,.27,-2.42],[-.62,.27,-2.42]]},R:.332}}

/* ================= SPRINTER ================= */
function buildSprinter(color){
  const M=mats(color);M.paint.metalness=.15;M.paint.roughness=.3;const root=new THREE.Group(),body=new THREE.Group();root.add(body);
  const C={L:5.91,W:.995,pF:3.2,pR:10,
    b:[[-2.955,.6],[-2.88,.47],[-2.6,.43],[2.55,.42],[2.85,.47],[2.955,.58]],
    s:[[-2.955,1.25],[-2.5,1.28],[1.5,1.28],[1.9,1.25],[2.3,1.17],[2.7,1.06],[2.955,.95]],
    t:[[-2.955,2.33],[-2.9,2.43],[-2.5,2.45],[1.0,2.45],[1.22,2.40],[1.5,2.0],[1.85,1.58],[2.2,1.32],[2.55,1.19],[2.8,1.1],[2.955,.98]],
    wr:[[-3,.80],[3,.80]],arches:[{z:1.98,r:.44,y:.36},{z:-1.68,r:.44,y:.36}]};
  const cls=(x,y,z,q,u)=>{if(u<1.2)return UNDER;if(z>2.58&&y<.82)return BLACK;if(z<-2.84&&y<.74)return BLACK;if(u>=2&&u<3.6&&y<.7&&y>.46)return BLACK;
    if(u>=8&&u<8.6&&z>1.24&&z<2.22)return BLACK;if(u>=8.6&&z>1.24&&z<2.22)return GLASS;
    if(u>=6.95&&u<8){const zf=1.97-(y-1.3)*.35;if(z>.85&&z<zf&&y>q.s+.05&&y<2.16)return GLASS;if(z>=zf&&z<2.25&&y>q.s)return BLACK}
    return PAINT};
  const{geo}=loft(C,110,41,cls);const shell=new THREE.Mesh(geo,M.list);shell.castShadow=true;body.add(shell);
  const T=surf(geo);const add=(g,m)=>{const o=new THREE.Mesh(g,m);body.add(o);return o};const headGlow=[],tailMats=[],revs=[];
  for(const s of[1,-1]){const rx=s>0?[.44,.99]:[-.99,-.44];
    const inH=(x,y,k)=>{const ax=Math.abs(x);return ax>.46+k&&ax<.97-k&&y>.99+(ax-.46)*.07+k&&y<1.25-(ax-.46)*.03-k};
    add(patch(T,2,1,rx,[.96,1.28],44,26,.004,(x,y)=>inH(x,y,0),false),M.dchrome);
    add(patch(T,2,1,rx,[.96,1.28],44,26,.008,(x,y)=>inH(x,y,.012),false),M.chrome);
    headGlow.push(add(patch(T,2,1,rx,[.96,1.28],44,26,.013,(x,y)=>ell(Math.abs(x),y,.62,1.12,.07,.065)<1||ell(Math.abs(x),y,.79,1.13,.06,.06)<1,false),M.head));
    add(patch(T,2,1,rx,[.96,1.28],44,26,.024,(x,y)=>inH(x,y,-.004),false),M.lens);
    const tl=new THREE.MeshBasicMaterial({map:sprTail,toneMapped:false,color:new THREE.Color(1.3,1.3,1.3)});tailMats.push(tl);
    add(patch(T,2,-1,s>0?[.80,1.0]:[-1.0,-.80],[.6,1.36],10,30,.008,(x,y)=>Math.abs(x)>.83,s>0),tl);
    revs.push(add(patch(T,2,-1,s>0?[.6,.75]:[-.75,-.6],[.52,.6],8,4,.006,()=>true,s>0),new THREE.MeshBasicMaterial({color:0x221010})));
    add(patch(T,0,s,[-2.6,.6],[1.32,1.98],70,20,.006,()=>true,s>0),new THREE.MeshStandardMaterial({map:rexTex,transparent:true,roughness:.3,metalness:.2,polygonOffset:true,polygonOffsetFactor:-2}));
    const mh=at(T,0,s,2.0,1.5);if(mh){const m=new THREE.Group();const hs=new THREE.Mesh(new THREE.BoxGeometry(.07,.32,.16),M.black);hs.position.set(s*.2,.05,0);m.add(hs);
      const gl=new THREE.Mesh(new THREE.PlaneGeometry(.13,.28),M.chrome);gl.position.set(s*.2,.05,-.081);gl.rotation.y=Math.PI;m.add(gl);
      const am=new THREE.Mesh(new THREE.BoxGeometry(.18,.03,.03),M.black);am.position.set(s*.09,-.06,0);m.add(am);m.position.copy(mh.P);body.add(m)}
    const dh=at(T,0,s,1.15,1.18);if(dh){const d=new THREE.Mesh(new THREE.BoxGeometry(.02,.03,.13),M.black);d.position.copy(dh.P);body.add(d)}
  }
  const inG=(x,y,k)=>y>.79+k&&y<1.13-k&&Math.abs(x)<.44-(y-.79)*.12-k;
  add(patch(T,2,1,[-.46,.46],[.77,1.15],50,32,.004,(x,y)=>inG(x,y,0),false),M.black);
  add(patch(T,2,1,[-.46,.46],[.77,1.15],50,32,.014,(x,y)=>inG(x,y,0)&&!inG(x,y,.025),false),M.chrome);
  for(const yc of[.87,.96,1.05])add(patch(T,2,1,[-.46,.46],[yc-.02,yc+.02],50,3,.012,(x,y)=>inG(x,y,.02),false),M.chrome);
  add(patch(T,2,1,[-.26,.26],[.52,.63],26,8,.012,()=>true,false),plateMat(plateKG1('2011 REX')));
  add(patch(T,2,-1,[-.26,.26],[.66,.77],26,8,.01,()=>true,true),plateMat(plateKG1('2011 REX')));
  add(patch(T,2,-1,[-.008,.008],[.75,2.3],2,30,.006,()=>true,true),M.black);
  const gs=at(T,2,1,0,.96);if(gs){const st=star(M,.09);orient(st,gs.P.addScaledVector(gs.N,.03),gs.N);body.add(st)}
  const box=(w,h,d,m,x,y,z,rx=0)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.rotation.x=rx;body.add(o);return o};
  box(1.8,.25,.4,M.dash,0,1.35,1.9,-.3);for(const x of[.5,-.5])box(.5,.7,.5,M.dash,x,1.1,1.25);
  const sw=new THREE.Group();sw.position.set(.5,1.55,1.68);sw.rotation.x=-.9;body.add(sw);sw.add(new THREE.Mesh(new THREE.TorusGeometry(.2,.022,8,28),M.dash));
  const wheels=[];for(const[x,z,f]of[[.86,1.98,1],[-.86,1.98,1],[.86,-1.68,0],[-.86,-1.68,0]]){const w=wheel(M,.36,.235,6);if(x<0)w.scale.x=-1;w.position.set(x,.36,z);w.userData.front=f;w.traverse(o=>{if(o.isMesh)o.castShadow=true});root.add(w);wheels.push(w)}
  return{root,body,wheels,M,headGlow,tailMats,revs,sw,shell,lights:{hz:3.0,hy:1.1,tz:-2.98,ww:.86,rwz:-1.68,ex:[[.62,.36,-2.9]]},R:.36}}

/* ================= NPC седан (такси) ================= */
let npcGeo=null;
function npcSedan(color,taxi){
  if(!npcGeo){const C={L:4.55,W:.88,pF:3.6,pR:4.5,b:[[-2.27,.42],[-2.15,.3],[-1.9,.24],[1.9,.23],[2.15,.3],[2.27,.4]],
      s:[[-2.27,.8],[-2.15,.93],[-1.6,.98],[.6,.95],[1.1,.92],[2.0,.84],[2.27,.72]],t:[[-2.27,.84],[-2.15,.98],[-1.5,1.03],[-1.1,1.2],[-.7,1.42],[.1,1.44],[.4,1.36],[.95,1.0],[1.4,.95],[2.27,.75]],
      wr:[[-2,.6],[0,.68],[1,.55]],arches:[{z:1.38,r:.37,y:.31},{z:-1.32,r:.37,y:.31}]};
    const cls=(x,y,z,q,u)=>{if(u<1.5)return UNDER;const a=(q.t-q.s-.03)/.2;if(u<7||a<.3)return PAINT;if(u<8){const dy=y-q.s;return z<.72-dy*.9&&z>-1.12+dy*.6&&y<q.t-.07?GLASS:BLACK}if(u<9)return PAINT;return(z>.4&&z<.97)||(z<-.75&&z>-1.2)?GLASS:PAINT};
    npcGeo=loft(C,40,21,cls).geo;
    const L=[];const bx=(w,h,d,x,y,z)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);L.push(g)};
    npcGeo.lights={front:[[.58,.7,2.2],[-.58,.7,2.2]],rear:[[.62,.86,-2.22],[-.62,.86,-2.22]]}}
  const M=window.CARS._npcM||(window.CARS._npcM={glass:new THREE.MeshStandardMaterial({color:0x0a0e14,roughness:.08,metalness:.6}),black:new THREE.MeshStandardMaterial({color:0x0c0c0e,roughness:.6}),under:new THREE.MeshStandardMaterial({color:0x070708,roughness:.9}),
    head:new THREE.MeshBasicMaterial({color:new THREE.Color(4,4,3.6),toneMapped:false}),tail:new THREE.MeshBasicMaterial({color:new THREE.Color(1.8,.06,.05),toneMapped:false}),tire:new THREE.MeshStandardMaterial({color:0x141416,roughness:.9}),rim:new THREE.MeshStandardMaterial({color:0x9a9ea4,metalness:.8,roughness:.3}),
    sign:new THREE.MeshBasicMaterial({color:new THREE.Color(2.4,2,.5),toneMapped:false}),geos:null});
  if(!M.geos){const hl=new THREE.SphereGeometry(1,12,8);const mk=(pts,sx,sy,sz)=>{const gs=pts.map(p=>{const g=hl.clone();g.scale(sx,sy,sz);g.translate(...p);return g});return merge(gs)};
    M.geos={head:mk(npcGeo.lights.front,.15,.06,.05),tail:mk(npcGeo.lights.rear,.17,.06,.04),
      tire:merge([[.79,1.38],[-.79,1.38],[.79,-1.32],[-.79,-1.32]].map(([x,z])=>{const g=new THREE.CylinderGeometry(.31,.31,.21,18).rotateZ(Math.PI/2);g.translate(x,.31,z);return g})),
      rim:merge([[.9,1.38],[-.9,1.38],[.9,-1.32],[-.9,-1.32]].map(([x,z])=>{const g=new THREE.CylinderGeometry(.2,.2,.02,16).rotateZ(Math.PI/2);g.translate(x,.31,z);return g})),
      sign:(()=>{const g=new THREE.BoxGeometry(.55,.16,.22);g.translate(0,1.52,-.2);return g})()}}
  const paint=new THREE.MeshPhysicalMaterial({color,metalness:.3,roughness:.35,clearcoat:.8,clearcoatRoughness:.08});
  const g=new THREE.Group();g.add(new THREE.Mesh(npcGeo,[paint,M.glass,M.black,M.glass,M.under]),new THREE.Mesh(M.geos.head,M.head),new THREE.Mesh(M.geos.tail,M.tail),new THREE.Mesh(M.geos.tire,M.tire),new THREE.Mesh(M.geos.rim,M.rim));
  if(taxi)g.add(new THREE.Mesh(M.geos.sign,M.sign));return g}
function merge(gs){let n=0;const nn=gs.map(g=>g.index?g.toNonIndexed():g);nn.forEach(g=>n+=g.attributes.position.count);const P=new Float32Array(n*3),N=new Float32Array(n*3);let o=0;
  for(const g of nn){P.set(g.attributes.position.array,o*3);N.set(g.attributes.normal.array,o*3);o+=g.attributes.position.count}const r=new THREE.BufferGeometry();r.setAttribute('position',new THREE.BufferAttribute(P,3));r.setAttribute('normal',new THREE.BufferAttribute(N,3));return r}

window.CARS={buildW211,buildSprinter,npcSedan};
})();
