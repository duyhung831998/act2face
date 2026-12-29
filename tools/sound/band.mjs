// Plays the game's own tunes on recorded instruments (VSCO 2 CE, VCSL: CC0) and writes seamless loops.
// Needs ffmpeg, npm packages @minicut/music-samples-1 and -2 unpacked at R, game-sound-effects at A. usage: node tools/sound/band.mjs <out/>
import { execFileSync } from 'node:child_process'; import { readdirSync, writeFileSync, unlinkSync } from 'node:fs';
const R='/tmp/snd/mc/', S=44100, A='/tmp/snd/a/package/public/sounds/', OUT=process.argv[2] ?? '/tmp/snd/out/';
const PC={C:0,'C#':1,D:2,'D#':3,E:4,F:5,'F#':6,G:7,'G#':8,A:9,'A#':10,B:11};
const load=(f)=>{ const b=execFileSync('ffmpeg',['-v','error','-i',f,'-af','silenceremove=start_periods=1:start_threshold=-45dB','-ac','1','-ar',''+S,'-f','f32le','-'],{maxBuffer:1e9}); return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+(b.length&~3))); };
const f0=(x,m)=>{ // measured pitch near the expected one, in semitones off
  const o=Math.min(Math.floor(S*0.25),x.length>>2), W=6000; let best=0,bl=0; const T=S/(440*2**((m-69)/12)); for(let l=Math.floor(T*0.93);l<=T*1.07+1;l++){ let c=0,p=0,q=0; for(let i=0;i<W;i++){const a=x[o+i]||0,b=x[o+i+l]||0;c+=a*b;p+=a*a;q+=b*b} c/=Math.sqrt(p*q)+1e-9; if(c>best){best=c;bl=l} } return [best,12*Math.log2(T/bl)]; };
const set=(dir,re,key)=>readdirSync(R+dir).map(f=>[re.exec(f),f]).filter(q=>q[0]).map(([m,f])=>({m:key(m),x:load(R+dir+'/'+f)}));
const nm=(m)=>12*(+m[2]+2)+PC[m[1]];
const I={ piano:[...set('1/package/VSCO-2-CE/Keys/Upright Piano',/_(\d+)\.wav/,(m)=>21+2*+m[1]),...set('2/package/VSCO-2-CE/Keys/Upright Piano',/_(\d+)\.wav/,(m)=>21+2*+m[1])],
 tuba:set('1/package/VSCO-2-CE/Brass/Tuba/sus',/_([A-G]#?)(\d)_v2/,nm), bone:set('1/package/VSCO-2-CE/Brass/Tenor Trombone/sus',/_([A-G]#?)(\d)_v2/,nm), horn:set('1/package/VSCO-2-CE/Brass/F Horn/sus',/_([A-G]#?)(\d)_v2/,nm),
 pluck:set('2/package/VSCO-2-CE/Strings/Cello Section/spic',/_([A-G]#?)(\d)_v2_RR1/,nm), viol:set('2/package/VSCO-2-CE/Strings/Violin Section/susVib',/_([A-G]#?)(\d)_v2/,nm) };
for(const [k,l] of Object.entries(I)){ let mx=0; for(const s of l){ const [c,d]=f0(s.x,s.m); s.off=c>0.8&&Math.abs(d)<0.4?d:0; if(k==="piano")process.stdout.write(s.m+":"+c.toFixed(2)+"/"+d.toFixed(2)+" "); let e=0; const n=Math.min(s.x.length,S*0.4); for(let i=0;i<n;i++)e+=s.x[i]**2; s.g=0.12/Math.sqrt(e/n+1e-9); if(c>0.8)mx=Math.max(mx,Math.abs(d)); } l.sort((a,b)=>a.m-b.m); console.log(k,l.length,'worst detune',mx.toFixed(2),'range',l[0].m,l.at(-1).m); }
const D={ kick:load(R+'2/package/VSCO-2-CE/VSCO 1 Percussion/drums/bass/bdrum_ff_1.wav'), block:load(R+'1/package/VCSL/Idiophones/Struck Idiophones/Woodblock/wood_click_f_rr1.wav'), clave:load(R+'1/package/VCSL/Idiophones/Struck Idiophones/Claves/Claves1_Hit_v2_rr1_Mid.wav'), tamb:load(A+'freesound/tambourine-2.mp3'), tamb2:load(A+'freesound/tambourine-3.mp3'), clap:load(A+'opengameart/clap-1.mp3'), step:load(A+'impact-sounds/footstep_carpet_000.mp3') };
for(const k in D){ let p=0; for(const v of D[k])p=Math.max(p,Math.abs(v)); for(let i=0;i<D[k].length;i++)D[k][i]/=p||1; }
const PAN={piano:-0.25,tuba:0.1,bone:0.3,horn:-0.4,pluck:0,viol:0.45,kick:0,block:0.5,clave:0.4,tamb:-0.5,tamb2:-0.5,clap:0.2,step:-0.2};
function render(beats,bpm,score,out,swing=0){ // score: [instrument, midi|0, beat, length in beats, volume]
  const spb=60/bpm, N=Math.round(beats*spb*S), L=new Float32Array(N), Rr=new Float32Array(N);
  let seed=7; const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
  for(const [ins,m,b0,len,vol] of score){ const half=(b0*2)%2===1, t=Math.max(0,Math.round(((b0+(half?swing:0))*spb+(rnd()-0.5)*0.012)*S)), th=(PAN[ins]+1)*Math.PI/4, gl=Math.cos(th), gr=Math.sin(th); let x,r=1,g=vol*(0.9+rnd()*0.2),dur;
    if(D[ins]){x=D[ins];dur=x.length} else { let s=I[ins][0]; for(const q of I[ins]) if(Math.abs(q.m-m)<Math.abs(s.m-m))s=q; x=s.x; r=2**((m-s.m-s.off)/12); g*=s.g*3.2; dur=Math.min(Math.floor(len*spb*S)+S*0.12,x.length/r-2); }
    const rel=S*0.12, att=S*0.004; for(let i=0;i<dur;i++){ const p=i*r,k=Math.floor(p),f=p-k,v=(x[k]*(1-f)+(x[k+1]||0)*f)*g*Math.min(1,i/att)*(D[ins]?1:Math.min(1,(dur-i)/rel)); const j=(t+i)%N; L[j]+=v*gl; Rr[j]+=v*gr; } }
  // a small room, wrapped round so the loop has no seam
  for(const [X,ds] of [[L,[1123,1789,2503,3371]],[Rr,[1231,1693,2711,3203]]]){ const w=new Float32Array(N); for(const d of ds){ const c=new Float32Array(N); let lp=0; for(let pass=0;pass<2;pass++)for(let i=0;i<N;i++){ lp+=0.45*(c[(i-d+N)%N]-lp); c[i]=X[i]+0.62*lp; } for(let i=0;i<N;i++)w[i]+=(c[i]-X[i])*0.09; } for(let i=0;i<N;i++)X[i]+=w[i]; }
  let e=0,p=0; for(let i=0;i<N;i++){e+=L[i]**2+Rr[i]**2;p=Math.max(p,Math.abs(L[i]),Math.abs(Rr[i]))} const g=Math.min(0.13/Math.sqrt(e/N/2),1.6/p); const b=new Float32Array(N*2); for(let i=0;i<N;i++){b[i*2]=Math.tanh(L[i]*g);b[i*2+1]=Math.tanh(Rr[i]*g)}
  writeFileSync('/tmp/snd/t.f32',Buffer.from(b.buffer)); execFileSync('ffmpeg',['-v','error','-y','-f','f32le','-ar',''+S,'-ac','2','-i','/tmp/snd/t.f32','-c:a','libmp3lame','-b:a','80k','-ar','32000',`${OUT}music-${out}.mp3`]); console.log(out,(N/S).toFixed(2)+'s','rms gain',g.toFixed(2),'peak',(p*g).toFixed(2)); }
const T={};
const add=(l,ins,b,seq,step,len,vol,tr=0)=>seq.forEach((m,i)=>{ if(m) l.push([ins,m+tr,b+i*step,len,vol]); });
{ // shop: lift-music bossa, piano and horn, 8 bars twice with a second tune
  const l=[], CH=[[48,64,67,71,74],[45,64,67,72,76],[50,65,69,72,76],[43,65,69,71,77]];
  const A1=[76,0,0,74,71,0,67,0, 72,0,0,71,69,0,64,0, 77,0,0,76,74,0,69,0, 74,0,71,0,67,0,0,0], B1=[79,0,76,0,74,0,71,0, 0,72,0,76,0,0,72,0, 81,0,77,0,76,0,74,0, 71,0,0,74,0,0,72,0];
  for(let bar=0;bar<16;bar++){ const b=bar*4,c=CH[bar%4]; l.push(['pluck',c[0],b,0.8,0.8],['pluck',c[0]-5+(c[0]<45?12:0),b+1.5,0.5,0.55],['pluck',c[0]+(bar%2?7:0),b+2,0.8,0.7],['pluck',c[0],b+3.5,0.4,0.5]);
    for(const h of [0,0.75,1.5,2.5,3]) for(const n of c.slice(1)) l.push(['piano',n,b+h,0.35,0.16]);
    for(const h of bar%2?[1,2]:[0,1.5,3]) l.push(['clave',0,b+h,0,0.1]); for(let k=0;k<8;k++) l.push(['tamb2',0,b+k/2,0,k%2?0.05:0.03]);
    const seq=(bar>>2)%2? B1:A1, s=seq.slice((bar%4)*8,(bar%4)*8+8); s.forEach((m,i)=>{ if(!m)return; let n=1; while(i+n<8&&!s[i+n])n++; l.push([bar<8?'piano':'horn',m-(bar<8?0:12),b+i/2,Math.min(n/2,1.6),bar<8?0.5:0.42]); }); }
  T.shop=[64,122,l];
}
{ // lobby: a waddle for tuba and trombone
  const l=[], root=[41,41,46,41,48,48,41,48], ch={41:[60,65,69],46:[58,62,65],48:[58,64,67]};
  const M=[65,0,69,0,72,0,69,0, 74,72,70,69,65,0,0,0, 70,0,74,0,77,0,74,0, 72,0,69,0,65,0,0,0, 67,0,67,69,70,0,67,0, 64,0,67,0,72,0,0,0, 69,72,0,69,65,0,62,0, 64,65,67,64,65,0,0,0];
  for(let rep=0;rep<2;rep++) for(let bar=0;bar<8;bar++){ const b=(rep*8+bar)*4,r=root[bar],c=ch[r]; l.push(['tuba',r,b,0.6,0.75],['tuba',r-5<29?r+7:r-5,b+2,0.6,0.7]); for(const h of [1,3]) for(const n of c) l.push([rep?'piano':'pluck',n,b+h,0.25,rep?0.3:0.22]);
    l.push(['block',0,b+1,0,0.12],['block',0,b+3,0,0.12],['block',0,b+3.5,0,0.07],['kick',0,b,0,0.3]);
    M.slice(bar*8,bar*8+8).forEach((m,i,s)=>{ if(!m)return; let n=1; while(i+n<8&&!s[i+n])n++; l.push([rep?'horn':'bone',m-12,b+i/2,Math.min(n/2,0.9)*0.8,0.5]); if(rep) l.push(['piano',m+12,b+i/2,0.3,0.22]); }); }
  T.lobby=[64,112,l,0.14];
}
const polka=(bpm,wild)=>{ const l=[], root=[45,41,48,43], ch={45:[60,64,69],41:[60,65,69],48:[60,64,67],43:[59,62,67]};
  const M=[69,69,0,72,0,69,0,76, 74,0,72,0,74,72,69,0, 65,65,0,69,0,65,0,72, 71,0,67,0,71,74,76,0, 81,0,80,81,83,0,81,0, 77,0,76,77,79,0,77,0, 76,0,79,0,84,0,79,0, 83,81,79,77,74,71,68,0];
  for(let rep=0;rep<2;rep++) for(let bar=0;bar<8;bar++){ const b=(rep*8+bar)*4,r=root[bar%4],c=ch[r];
    for(let k=0;k<4;k++){ l.push(['tuba',k%2?(r+7>50?r-5:r+7)-(r>43?12:0):r-(r>43?12:0),b+k,0.4,0.75],['kick',0,b+k,0,wild?0.42:0.5]); for(const n of c) l.push(['piano',n,b+k+0.5,0.2,0.3]); l.push(['tamb',0,b+k+0.5,0,0.16]); if(k%2) l.push(['clap',0,b+k,0,wild?0.14:0.24]); if(wild) l.push(['block',0,b+k+0.25,0,0.1],['block',0,b+k+0.75,0,0.1]); }
    M.slice(bar*8,bar*8+8).forEach((m,i,s)=>{ if(!m)return; let n=1; while(i+n<8&&!s[i+n])n++; const hi=bar>=4; l.push([hi?'viol':'bone',hi?m:m-12,b+i/2,Math.min(n/2,0.9)*0.8,hi?0.42:0.6]); l.push(['piano',m+(wild||rep?12:0),b+i/2,0.25,0.3]); if(rep&&!hi) l.push(['viol',m+(m<72?12:0),b+i/2,0.4,0.3]); if(wild&&n===1&&i%2===0) l.push(['piano',m+11,b+i/2+0.25,0.12,0.2]); }); }
  return [64,bpm,l]; };
T.party=polka(138,false); T.chase=polka(176,true);
import { mkdirSync } from 'node:fs'; mkdirSync(OUT,{recursive:true});

for(const [k,[beats,bpm,l,sw]] of Object.entries(T)) render(beats,bpm,l,k,sw??0);
