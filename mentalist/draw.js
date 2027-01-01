'use strict';
/* Own drawings for the body-language library (behaviors.js names them, e.g. 'B.akimbo').
   F.* = faces, B.* = whole bodies, H.* = hands, X.* = other. All are built from a few parameters, so a new pose is one line.
   MIND.draw(name, moodColour) → SVG text. Canvas 120 × 150; light background on purpose (like a photo), also in dark mode. */
(()=>{
const SK='#edc3a3', SK2='#dda988', SKL='#b07c5f', INK='#2b3138', SUIT=['#47607a','#8c566b'], EDGE=['#6d88a3','#b07c90'], HAIR=['#8d9298','#d9a85b'];
const n = v => +(+v).toFixed(1), P2 = p => n(p[0])+' '+n(p[1]);
const ln = (pts,w,c,x='') => `<path d="M${pts.map(P2).join('L')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const cap = (pts,w,c,e) => ln(pts,w+1.8,e)+ln(pts,w,c);
const pth = (d,c,w=2,f='none') => `<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cir = (x,y,r,f,s='none',w=0) => `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const g = (t,s) => `<g transform="${t}">${s}</g>`;
const ARR = 'currentColor';
function arrow(a,b,both){ const d=Math.atan2(b[1]-a[1],b[0]-a[0]), h=(p,q)=>ln([[p[0]-6*Math.cos(q-.6),p[1]-6*Math.sin(q-.6)],p,[p[0]-6*Math.cos(q+.6),p[1]-6*Math.sin(q+.6)]],2.6,ARR);
  return ln([a,b],2.6,ARR)+h(b,d)+(both?h(a,d+Math.PI):''); }
const ticks = (x,y,k=1) => [[-1,-.5],[-1.1,.3],[1,-.5],[1.1,.3]].map(([dx,dy])=>ln([[x+dx*9*k,y+dy*9*k],[x+dx*14*k,y+dy*14*k]],2.2,ARR)).join('');
const wrap = (s,hl,col) => `<svg viewBox="0 0 120 150" aria-hidden="true" style="color:${col}"><rect width="120" height="150" fill="#eef2f4"/>`+
  (hl||[]).map(h=>cir(h[0],h[1],h[2],col).replace('/>',' opacity=".2"/>')).join('')+s+(hl||[]).map(h=>cir(h[0],h[1],h[2],'none',col,2)).join('')+`</svg>`;

/* ---------- bodies ---------- */
const STAND={hd:[60,22],sh:[[46,41],[74,41]],el:[[41,60],[79,60]],ha:[[42,78],[78,78]],hp:[[53,79],[67,79]],kn:[[52,105],[68,105]],ft:[[51,132],[69,132]],to:[[-4,3],[4,3]]};
const SIDE={hd:[60,22],sh:[[58,42],[62,42]],el:[[56,61],[64,61]],ha:[[58,78],[68,78]],hp:[[58,79],[62,79]],kn:[[57,105],[64,105]],ft:[[55,132],[63,132]],to:[[10,2],[10,2]],side:1};
const SIT={hd:[46,38],sh:[[44,58],[48,58]],el:[[44,78],[52,78]],ha:[[60,88],[66,89]],hp:[[42,96],[46,96]],kn:[[72,96],[76,97]],ft:[[72,130],[78,131]],to:[[10,2],[10,2]],side:1,chair:1};
const SITF={hd:[60,34],sh:[[46,53],[74,53]],el:[[41,72],[79,72]],ha:[[50,90],[70,90]],hp:[[53,92],[67,92]],kn:[[48,101],[72,101]],ft:[[48,132],[72,132]],to:[[-3,3],[3,3]],chairF:1};
const chair = (arm) => ln([[32,62],[33,102],[64,102]],3,'#9aa3ab')+ln([[34,102],[31,134]],3,'#9aa3ab')+ln([[62,102],[66,134]],3,'#9aa3ab')+(arm?ln([[33,80],[66,80],[66,102]],3,'#9aa3ab'):'');
const mini = (x,y,side,f) => { const c=INK, by={ang:[1.2,-1.2],sad:[-1.2,1],wide:[-1.5,-1.5]}[f];
  if(side) return cir(x+5,y-1,1.2,c)+pth(`M${x+9.6} ${y-2}l2.4 3.4l-2.6 .4`,SKL,1,SK)+(by?ln([[x+2.5,y-4.5-by[1]*.6],[x+7.5,y-4.5+by[0]]],1.3,c):'')+pth({hap:`M${x+3.5} ${y+4}q2.5 2.4 5 -.6`,sad:`M${x+4} ${y+5.5}q2 -2 4.6 -.6`,ang:`M${x+4} ${y+5}h4.4`}[f]||`M${x+4} ${y+4.8}h4`,c,1.3);
  return cir(x-3.6,y-1,f==='wide'?1.7:1.2,c)+cir(x+3.6,y-1,f==='wide'?1.7:1.2,c)+(by?ln([[x-6,y-4.5+by[1]],[x-2,y-4.5+by[0]]],1.3,c)+ln([[x+6,y-4.5+by[1]],[x+2,y-4.5+by[0]]],1.3,c):'')+
    pth({hap:`M${x-4} ${y+3.5}q4 4 8 0`,sad:`M${x-3.5} ${y+5.5}q3.5 -3 7 0`,ang:`M${x-3.5} ${y+4.6}h7`,o:`M${x-1.5} ${y+4.6}a1.6 1.8 0 1 0 3 0a1.6 1.8 0 1 0 -3 0`,wide:`M${x-2} ${y+5}h4`}[f]||`M${x-3} ${y+4.4}h6`,c,1.3); };
function man(o={}){ // joints override the base pose; f:1 = woman; face; rot = lean around the feet
  const b=o.base||STAND, j=Object.assign({},b,o), w=o.f?1:0, c=o.suit||SUIT[w], e=EDGE[w], hc=o.hair||HAIR[w], [hx,hy]=j.hd;
  const leg=i=>cap([j.hp[i],j.kn[i],j.ft[i]],9,c,e)+ln([j.ft[i],[j.ft[i][0]+j.to[i][0],j.ft[i][1]+j.to[i][1]]],7.5,INK);
  const hand=i=>{ const [x,y]=j.ha[i], fg=(j.fg||[])[i]; return cir(x,y,4.3,SK,SKL,.8)+(fg||[]).map(v=>cap([[x,y],[x+v[0],y+v[1]]],2.4,SK,SKL)).join(''); };
  const arm=i=>cap([j.sh[i],j.el[i],j.ha[i]],7.5,c,e)+(o.noHand?'':hand(i));
  const s=j.sh, h=j.hp, pad=j.side?5:0;
  const torso=pth(`M${P2([s[0][0]-pad,s[0][1]])}L${P2([s[1][0]+pad,s[1][1]])}L${P2([h[1][0]+(j.side?3:2),h[1][1]+2])}L${P2([h[0][0]-(j.side?3:2),h[0][1]+2])}Z`,c,8,c)+
    (j.side?'':pth(`M${hx-5} ${s[0][1]-4}L${(hx+60)/2} ${s[0][1]+12}L${hx+5} ${s[1][1]-4}Z`,'#fff',1,'#fff')+(w||o.notie?'':ln([[hx,s[0][1]-1],[(hx+60)/2,s[0][1]+12]],2.6,'#c0524a')));
  const neck=ln([[hx,hy+7],[(s[0][0]+s[1][0])/2,(s[0][1]+s[1][1])/2-1]],7,SK2);
  const head=(w?pth(j.side?`M${hx-9} ${hy+12}q-5 -24 9 -23q9 0 9 8l-9 0q-3 8 -2 15z`:`M${hx-11} ${hy+13}q-4 -25 11 -25q15 0 11 25z`,hc,1,hc):'')+cir(hx,hy,10,SK,SKL,.8)+
    pth(j.side?`M${hx+7} ${hy-8}q-7 -6 -14 0q-4 4 -3 9l4 -1q1 -5 4 -6z`:(w?`M${hx-10} ${hy-1}q1 -10 10 -10q9 0 10 10q-6 -2 -9 -6q-4 5 -11 6z`:`M${hx-10} ${hy-2}q0 -10 10 -10q10 0 10 10q-2 -5 -4 -5q-6 -2 -12 0q-3 1 -4 5z`),hc,1,hc)+(o.noFace?'':mini(hx,hy,j.side,o.face));
  const ch=(j.chair?chair(o.armrest):'')+(j.chairF?ln([[42,66],[42,134]],3,'#9aa3ab')+ln([[78,66],[78,134]],3,'#9aa3ab')+ln([[42,102],[78,102]],3,'#9aa3ab'):'');
  const all=ch+(j.side?arm(0)+leg(0)+leg(1)+torso:leg(0)+leg(1)+(o.ab?arm(0)+arm(1):'')+torso)+neck+(o.hb?arm(0)+arm(1)+head:head+(j.side?arm(1):(o.ab?'':arm(0)+arm(1))))+(o.x||'');
  return o.rot?g(`rotate(${o.rot} 60 132)`,all):all; }
const two=(a,b,s=.9,d=25)=>g(`translate(${60-d-60*s} ${150-146*s}) scale(${s})`,a)+g(`translate(${60+d+60*s} ${150-146*s}) scale(${-s} ${s})`,b); // the right one is mirrored
const desk='<rect x="4" y="94" width="112" height="7" rx="2" fill="#b98d62"/><rect x="10" y="101" width="100" height="44" fill="#cfa77d"/>';
const S=o=>man(Object.assign({base:SIT},o)), V=o=>man(Object.assign({base:SIDE},o)), U=o=>man(Object.assign({base:SITF},o));
const X1={el:[[43,64],[77,64]],ha:[[68,60],[52,57]]}; // crossed arms
const AK={el:[[30,60],[90,60]],ha:[[48,77],[72,77]]}, CROSS={kn:[[58,105],[62,105]],ft:[[68,132],[54,132]],to:[[3,3],[-3,3]]};
const SPREAD=[[-6,3],[-3,6],[1,6.5],[5,4]], DOWN=[[-3,8],[0,9],[3,8]];
const LEG2={kn:[[72,96],[79,88]],ft:[[72,130],[95,112]],to:[[10,2],[9,3]]};
const B={
 schild:()=>[man({hd:[60,29],sh:[[46,38],[74,38]],el:[[42,62],[78,62]],ha:[[57,82],[63,82]],face:'sad'}),[[60,34,20]]],
 schild2:()=>[man({f:1,hd:[60,29],sh:[[47,37],[73,37]],face:'sad'})+arrow([34,52],[34,34])+arrow([86,52],[86,34]),[[60,34,20]]],
 weg2:()=>[two(man({f:1,rot:-9,face:'sad',...CROSS}),man({rot:-9,face:'ang'}))+arrow([46,16],[26,16])+arrow([74,16],[94,16])],
 wegsitz:()=>[two(S({f:1,hd:[36,40],sh:[[38,59],[42,59]],el:[[48,76],[54,77]],ha:[[60,68],[56,72]],face:'sad'}),S({hd:[58,40],sh:[[53,58],[57,58]],el:[[60,78],[64,78]],ha:[[76,80],[80,80]]}),.78,25)+arrow([30,42],[12,42])],
 zu2:()=>[two(S({f:1,hd:[60,42],sh:[[54,60],[58,60]],el:[[60,80],[64,80]],ha:[[78,84],[81,85]],face:'hap'}),S({hd:[60,42],sh:[[54,60],[58,60]],el:[[60,80],[64,80]],ha:[[78,84],[81,85]],face:'hap'}),.76,26)+arrow([14,40],[32,40])+arrow([106,40],[88,40])],
 reiben:()=>[S({f:1,ha:[[60,90],[66,90]],face:'sad'})+arrow([56,82],[80,82],1),[[66,90,13]]],
 fussweg:()=>[two(man({f:1,ha:[[46,76],[78,78]]}),man({el:[[41,60],[86,54]],ha:[[42,78],[97,50]],ft:[[46,131],[69,132]],to:[[-13,2],[4,3]]}))+arrow([94,120],[114,120]),[[103,139,11]]],
 fussweg1:()=>[man({el:[[38,60],[82,60]],ha:[[50,70],[72,70]],face:'hap',to:[[13,2],[13,2]]})+arrow([88,120],[112,120]),[[66,133,18]]],
 kniegriff:()=>[S({hd:[62,42],sh:[[56,60],[60,60]],el:[[58,78],[66,80]],ha:[[70,93],[76,93]],ft:[[62,130],[72,131]]})+arrow([76,46],[92,32]),[[74,94,11]]],
 zehen:()=>[man({f:1,face:'hap',el:[[34,52],[88,60]],ha:[[48,26],[72,74]],ft:[[51,132],[72,131]],to:[[-4,3],[10,-9]],x:'<rect x="45" y="17" width="5" height="11" rx="1.5" fill="#2b3138"/>'})+arrow([95,136],[95,116]),[[77,127,13]]],
 start:()=>[V({el:[[52,60],[68,60]],ha:[[46,74],[76,74]],kn:[[52,104],[70,103]],ft:[[38,122],[72,132]],to:[[7,8],[11,2]]})+arrow([86,110],[106,110]),[[42,127,13]]],
 kreuz:()=>[man({...CROSS,ha:[[57,82],[63,82]],el:[[42,62],[78,62]],face:'hap'}),[[60,120,20]]],
 kreuz2:()=>[two(man({...CROSS,rot:5,face:'hap'}),man({f:1,...CROSS,rot:5,face:'hap'})),[[34,134,13],[86,134,13]]],
 spiegel:()=>[two(man({...CROSS,rot:6,el:[[42,62],[78,62]],ha:[[57,80],[63,80]],face:'hap'}),man({f:1,...CROSS,rot:6,el:[[42,62],[78,62]],ha:[[57,80],[63,80]],face:'hap'}))+arrow([50,14],[70,14],1)],
 mauer:()=>[two(S({f:1,face:'sad'}),S({hd:[40,39],kn:[[72,96],[84,76]],ft:[[72,130],[62,92]],to:[[10,2],[-3,8]],ha:[[70,80],[76,78]],el:[[50,78],[56,80]],face:'ang'}),.76,26),[[70,94,15]]],
 offen:()=>[two(S({f:1,face:'hap'}),S({hd:[50,39],...LEG2,ha:[[70,84],[74,84]],face:'hap'}),.76,26),[[59,119,11]]],
 kick:()=>[S({...LEG2,face:'sad'})+pth('M108 96q10 12 2 26M108 96l-1 8M108 96l8 3M110 122l-2 -8M110 122l8 -4',ARR,2.6),[[97,113,12]]],
 knoechel:()=>[S({f:1,kn:[[70,97],[74,98]],ft:[[80,130],[68,130]],to:[[8,2],[8,2]],face:'sad'}),[[77,130,14]]],
 stuhlhaken:()=>[S({f:1,kn:[[66,98],[72,98]],ft:[[52,124],[58,126]],to:[[9,-2],[9,-1]],face:'sad'})+ln([[62,102],[66,134]],3,'#9aa3ab'),[[60,124,14]]],
 fusszurueck:()=>[S({kn:[[70,97],[74,98]],ft:[[48,128],[54,130]],to:[[8,2],[8,2]],face:'sad'})+arrow([92,130],[72,130]),[[56,130,13]]],
 fussstopp:()=>[S({...LEG2,face:'wide'})+ticks(99,113,1.1),[[98,113,10]]],
 schuh:()=>[S({f:1,...LEG2,to:[[7,-1],[6,6]],face:'hap'})+ln([[101,121],[94,128]],6,'#c0524a')+pth('M108 112q5 6 1 13',ARR,2.2),[[99,119,13]]],
 fussnah:()=>[two(S({f:1,ft:[[72,130],[84,131]],face:'hap'}),S({ft:[[72,130],[84,131]],face:'hap'}),.72,30)+'<rect x="40" y="84" width="40" height="4" rx="2" fill="#b98d62"/><rect x="58.5" y="88" width="3" height="52" fill="#b98d62"/>',[[60,138,10]]],
 arme:()=>[man({...X1,face:'sad'}),[[60,60,20]]],
 armelocker:()=>[man({f:1,...X1,face:'hap'}),[[60,60,20]]],
 armefest:()=>[man({f:1,el:[[44,64],[76,64]],ha:[[75,55],[45,55]],fg:[[[2,-5],[5,-3]],[[-2,-5],[-5,-3]]],face:'ang'}),[[74,54,10],[46,54,10]]],
 umarmen:()=>[man({f:1,el:[[45,62],[75,62]],ha:[[73,43],[47,43]],face:'sad'})+arrow([86,36],[86,52],1),[[60,48,22]]],
 flaez:()=>[S({hd:[30,52],sh:[[34,70],[38,68]],hp:[[50,97],[54,97]],kn:[[78,92],[74,104]],ft:[[104,126],[92,134]],to:[[9,-5],[9,-4]],el:[[24,84],[54,78]],ha:[[22,100],[66,86]]}),[]],
 zuckhalb:()=>[man({sh:[[46,42],[74,36]],el:[[36,60],[88,56]],ha:[[28,74],[100,66]],fg:[,[[5,-2],[5,2],[3,-5]]]})+arrow([84,40],[84,24]),[[74,37,10]]],
 zuck:()=>[man({hd:[60,25],sh:[[45,36],[75,36]],el:[[32,56],[88,56]],ha:[[20,66],[100,66]],fg:[[[-5,-2],[-5,2],[-3,-5]],[[5,-2],[5,2],[3,-5]]]})+arrow([34,40],[34,24])+arrow([86,40],[86,24]),[[45,37,9],[75,37,9]]],
 ruecken:()=>[man({ab:1,el:[[37,60],[83,60]],ha:[[52,74],[68,74]],hd:[60,21]}),[[38,62,10],[82,62,10]]],
 akimbo:()=>[man({...AK,face:'ang'}),[[32,61,11],[88,61,11]]],
 akimbo2:()=>[man({f:1,...AK,fg:[[[6,-1],[6,2],[5,5]],[[-6,-1],[-6,2],[-5,5]]],face:'ang'}),[[50,78,10],[70,78,10]]],
 akimbo3:()=>[man({f:1,...AK,fg:[[[8,-1]],[[-8,-1]]]}),[[50,78,10],[70,78,10]]],
 breit:()=>[man({...AK,kn:[[44,105],[76,105]],ft:[[34,132],[86,132]],face:'ang'})+arrow([52,138],[40,138])+arrow([68,138],[80,138]),[[34,133,10],[86,133,10]]],
 kobra:()=>[U({hb:1,hd:[60,36],el:[[26,38],[94,38]],ha:[[52,32],[68,32]],face:'hap'}),[[28,39,11],[92,39,11]]],
 tisch:()=>[man({hd:[60,32],sh:[[46,50],[74,50]],el:[[34,68],[86,68]],ha:[[24,88],[96,88]],fg:[SPREAD,SPREAD.map(v=>[-v[0],v[1]])],face:'ang'})+desk+[24,96].map((x,i)=>cir(x,88,4.3,SK,SKL,.8)+SPREAD.map(v=>cap([[x,88],[x+v[0]*(i?-1:1),88+v[1]]],2.4,SK,SKL)).join('')).join(''),[[24,90,13],[96,90,13]]],
 fest:()=>[man({hd:[60,32],sh:[[46,50],[74,50]],el:[[36,70],[84,70]],ha:[[32,90],[88,90]]})+desk+[32,88].map(x=>cap([[x-6,91],[x+6,91]],5,SK,SKL)).join('')+arrow([32,66],[32,82])+arrow([88,66],[88,82]),[[32,91,11],[88,91,11]]],
 platz:()=>[man({hd:[60,32],sh:[[46,50],[74,50]],el:[[28,72],[92,72]],ha:[[14,88],[106,88]],face:'hap'})+desk+'<rect x="30" y="89" width="18" height="5" fill="#fff" stroke="#9aa3ab"/><rect x="72" y="87" width="20" height="7" fill="#fff" stroke="#9aa3ab"/>'+arrow([50,112],[18,112])+arrow([70,112],[102,112])],
 haendestill:()=>[man({hd:[60,32],sh:[[46,50],[74,50]],el:[[40,72],[80,72]],ha:[[52,90],[68,90]]})+desk+ticks(60,88,1.6),[[60,90,15]]],
 untertisch:()=>[man({f:1,hd:[60,32],sh:[[46,50],[74,50]],el:[[40,74],[80,74]],ha:[[48,100],[72,100]],face:'sad'})+desk+arrow([36,82],[36,112])+arrow([84,82],[84,112])],
 lehne:()=>[g('translate(-22 0)',U({el:[[42,72],[96,62]],ha:[[56,88],[118,62]],face:'hap',kn:[[50,101],[78,94]],ft:[[48,132],[62,116]],to:[[-3,3],[-6,3]]}))+ln([[86,66],[86,134]],3,'#9aa3ab')+ln([[114,66],[114,134]],3,'#9aa3ab')+ln([[86,66],[114,66]],3,'#9aa3ab')+ln([[86,102],[114,102]],3,'#9aa3ab')+cir(96,62,4.3,SK,SKL,.8),[[90,60,16]]],
 daumenraus:()=>[man({face:'hap',el:[[34,58],[84,62]],ha:[[28,72],[72,82]],noHand:0,fg:[[[-5,-2],[-5,2]],[[5,-8]]]}),[[73,79,11]]],
 daumentasche1:()=>[man({el:[[41,60],[84,62]],ha:[[42,78],[74,80]],fg:[,DOWN],face:'sad'}),[[74,84,12]]],
 daumentasche:()=>[man({el:[[36,62],[84,62]],ha:[[46,80],[74,80]],fg:[DOWN,DOWN],face:'sad'}),[[46,84,12],[74,84,12]]],
 rahmen:()=>[man({el:[[34,62],[86,62]],ha:[[50,79],[70,79]],fg:[[[3,8],[6,7],[8,4]],[[-3,8],[-6,7],[-8,4]]]}),[[60,82,17]]],
 schleuder:()=>[S({armrest:1,f:1,hd:[42,38],sh:[[40,58],[44,58]],el:[[44,74],[48,76]],ha:[[62,79],[67,79]],fg:[,[[2,5],[-2,5],[5,3]]],face:'wide'})+ticks(42,34,1.4),[[67,80,10]]],
 bitte:()=>[man({el:[[36,62],[84,62]],ha:[[20,62],[100,62]],fg:[[[-7,-2],[-6,1],[0,-6]],[[7,-2],[6,1],[0,-6]]],face:'sad'})+arrow([20,48],[20,34])+arrow([100,48],[100,34]),[[19,61,11],[101,61,11]]],
 zugedreht:()=>[two(V({el:[[54,60],[72,60]],ha:[[58,76],[88,62]],face:'hap'}),V({f:1,el:[[54,60],[72,60]],ha:[[58,76],[88,62]],face:'hap'}),.9,30)+arrow([46,114],[74,114],1),[[31,74,15],[89,74,15]]],
 kissen:()=>[S({f:1,face:'sad',el:[[46,78],[52,80]],ha:[[66,74],[70,80]]}).replace('</g>','')+'<rect x="52" y="58" width="18" height="32" rx="7" fill="#e7b65c" stroke="#b98a35"/>'+cap([[50,70],[56,82],[69,78]],7.5,SUIT[1],EDGE[1])+cir(70,77,4.3,SK,SKL,.8),[[61,74,19]]],
 verbeugen:()=>[V({hd:[88,52],sh:[[76,60],[80,58]],hp:[[56,82],[60,82]],el:[[70,78],[76,78]],ha:[[66,92],[72,94]]})+pth('M70 30q18 0 28 12M98 42l-2 -8M98 42l-8 0',ARR,2.6)],
 brust:()=>[man({hd:[60,20],sh:[[41,39],[79,39]],hp:[[52,79],[68,79]],el:[[30,58],[90,58]],ha:[[34,78],[86,78]],face:'ang'})+arrow([60,62],[38,62]).replace(/currentColor/g,'#fff')+arrow([60,62],[82,62]).replace(/currentColor/g,'#fff'),[[60,52,24]]],
 jacke:()=>[man({suit:'#f5f5f5',notie:1,face:'ang',el:[[38,58],[88,50]],ha:[[36,74],[102,44]],x:pth('M98 44L112 48L110 88L94 86Z',EDGE[0],2,SUIT[0])+cir(102,44,4.3,SK,SKL,.8)}),[[103,64,17]]],
 atmen:()=>[man({face:'o'})+arrow([30,54],[30,34],1)+arrow([90,54],[90,34],1),[[60,54,17]]],
 anzug:()=>[man({face:'hap',x:cir(53,56,2.6,'#e7b65c')+ln([[39,71],[45,72]],3,'#e7b65c')}),[[60,54,15],[42,74,9]]],
 pflege:()=>[man({hd:[56,28],sh:[[45,45],[73,45]],suit:'#8d8b86',notie:1,face:'sad',ha:[[44,84],[76,84]],el:[[42,65],[77,65]],x:[[-8,-8,-12,-13],[-3,-11,-5,-17],[3,-11,6,-17],[8,-8,13,-12]].map(v=>ln([[56+v[0],28+v[1]],[56+v[2],28+v[3]]],2,HAIR[0])).join('')+ln([[52,62],[58,68]],3,'#6f6d68')}),[[56,20,13]]],
 jubel:()=>[man({f:1,hd:[60,30],face:'hap',sh:[[46,48],[74,48]],el:[[34,34],[86,34]],ha:[[30,13],[90,13]],hp:[[53,84],[67,84]],to:[[-3,5],[3,5]]})+arrow([14,34],[14,14])+arrow([106,34],[106,14]),[[30,14,10],[90,14,10]]],
 haengen:()=>[man({hd:[60,28],sh:[[47,47],[73,47]],el:[[44,68],[76,68]],ha:[[47,90],[73,90]],face:'sad'})+arrow([28,56],[28,84])+arrow([92,56],[92,84])],
 eng:()=>[man({f:1,el:[[45,62],[75,62]],ha:[[55,70],[65,70]],face:'sad'})+arrow([22,62],[36,62])+arrow([98,62],[84,62]),[[60,66,16]]],
 starr:()=>[man({el:[[43,60],[77,60]],ha:[[44,80],[76,80]],face:'wide'})+ticks(40,64,1)+ticks(80,64,1)],
 erstarrt:()=>[man({f:1,el:[[37,58],[83,58]],ha:[[40,40],[80,40]],face:'wide'})+ticks(60,24,1.7)+ticks(60,88,2.4)],
 umarmung:()=>[two(V({el:[[72,50],[74,54]],ha:[[90,46],[92,54]],face:'hap'}),V({f:1,el:[[72,50],[74,54]],ha:[[90,46],[92,54]],face:'hap'}),.9,30)],
 armtipp:()=>[two(V({el:[[54,60],[82,58]],ha:[[56,76],[106,56]],face:'hap'}),V({f:1,face:'hap'}),.9,27),[[75,69,11]]],
 gestik:()=>[man({face:'hap',el:[[34,58],[86,58]],ha:[[24,40],[98,46]],fg:[[[-3,-6],[1,-7],[4,-5]],[[-3,-6],[1,-7],[4,-5]]]})+pth('M10 36q-4 6 0 12M110 42q5 6 1 13',ARR,2.6),[[24,38,12],[98,44,12]]],
 betonen:()=>[man({f:1,hd:[60,20],face:'hap',el:[[34,56],[86,56]],ha:[[28,38],[92,38]],fg:[[[-3,-6],[1,-7],[4,-5]],[[-3,-6],[1,-7],[4,-5]]],ft:[[52,126],[68,126]],to:[[-2,8],[2,8]]})+arrow([40,140],[40,122])+arrow([80,140],[80,122])+pth('M44 8l-5 -4M76 8l5 -4',ARR,2.6)],
 hueftdreh:()=>[man({el:[[46,60],[84,56]],ha:[[56,72],[98,50]],face:'hap',to:[[-13,2],[-13,2]],hd:[63,22]})+arrow([86,24],[106,24])+arrow([34,120],[14,120]),[[60,80,13],[50,133,15]]],
 gehen:()=>[V({el:[[48,58],[74,58]],ha:[[40,72],[84,66]],kn:[[50,104],[76,100]],ft:[[32,122],[84,130]],to:[[6,8],[11,-3]]})+arrow([90,90],[110,90]),[]],
 happy:()=>[U({face:'hap',ft:[[48,129],[72,127]],to:[[-4,-3],[4,-3]]})+pth('M32 120q-5 6 0 13M26 117q-7 9 0 19M88 120q5 6 0 13M94 117q7 9 0 19',ARR,2.4),[[48,130,11],[72,129,11]]],
 flucht:()=>[V({rot:-9,hd:[56,22],el:[[62,60],[68,60]],ha:[[76,52],[80,56]],to:[[-10,2],[-10,2]],face:'sad'})+arrow([40,96],[14,96]),[]],
 kampf:()=>[V({rot:7,hd:[64,22],el:[[50,58],[74,56]],ha:[[66,50],[90,44]],ft:[[44,131],[74,132]],kn:[[50,105],[72,104]],face:'ang'})+arrow([92,76],[112,76]),[[97,46,10]]],
 abstand:()=>[two(V({el:[[54,60],[74,62]],ha:[[56,76],[90,64]],face:'hap'}),V({f:1,el:[[54,60],[74,62]],ha:[[56,76],[90,64]],face:'hap'}),.88,33)+arrow([40,16],[80,16],1)]
};

/* ---------- faces ---------- */
const MOUTH={ // around 0,0
 n:()=>pth('M-9 0Q-4 -3 0 -1.6Q4 -3 9 0Q0 5 -9 0Z','#a85c52',1,'#cf8378')+pth('M-9 0Q0 1.6 9 0','#8a4a41',1),
 voll:()=>pth('M-10 0Q-5 -5.5 0 -3Q5 -5.5 10 0Q0 9 -10 0Z','#a85c52',1,'#d68a7e')+pth('M-10 0Q0 2 10 0','#8a4a41',1.1),
 schmal:()=>pth('M-10 0Q-4 -1.8 0 -1Q4 -1.8 10 0Q0 2.4 -10 0Z','#a85c52',1,'#cf8378'),
 weg:()=>pth('M-11 0H11','#8a4a41',1.8)+pth('M-6 5Q0 6.5 6 5',SKL,1),
 u:()=>pth('M-11 4Q0 -5 11 4','#8a4a41',2)+pth('M-6 6Q0 4 6 6M-14 6l-1.5 3M14 6l1.5 3',SKL,1),
 traurig:()=>pth('M-9 2Q0 -2.4 9 2','#8a4a41',1.8),
 echt:()=>pth('M-14 -4Q0 13 14 -4Q0 1 -14 -4Z','#8a4a41',1.4,'#fff')+pth('M-17 -7Q-19 -3 -16 1M17 -7Q19 -3 16 1',SKL,1.2),
 falsch:()=>pth('M-14 0Q0 3.4 14 0','#8a4a41',1.9)+pth('M-17 -2v4M17 -2v4',SKL,1.2),
 laechel:()=>pth('M-11 -1.5Q0 6.5 11 -1.5','#8a4a41',1.9),
 spitz:()=>pth('M-5 0Q-4 -4.6 0 -3Q4 -4.6 5 0Q3 5 0 4.6Q-3 5 -5 0Z','#a85c52',1.1,'#d68a7e')+pth('M-8 -3l-3 -1M-8 3l-3 1M8 -3l3 -1M8 3l3 1',SKL,1.1),
 hohn:()=>pth('M-9 1.5Q2 2 13 -3.5','#8a4a41',2)+pth('M16 -8Q20 -3.5 16 1',SKL,1.6),
 lecken:()=>MOUTH.n()+pth('M-1 -1Q-1 -7 4 -6.6Q9 -6 8 -1Z','#b0505a',1,'#e07b86'),
 zunge:()=>pth('M-12 -3Q0 10 12 -3Q0 0 -12 -3Z','#8a4a41',1.4,'#fff')+pth('M-5 2Q0 9 5 2Q0 0 -5 2Z','#b0505a',1,'#e07b86'),
 auf:()=>`<ellipse rx="8" ry="11" cy="2" fill="#7a3038" stroke="#a85c52" stroke-width="2"/><ellipse rx="5" ry="4" cy="8" fill="#e07b86"/>`,
 o:()=>`<ellipse rx="3.4" ry="3.6" fill="#7a3038" stroke="#cf8378" stroke-width="2.4"/>`,
 offen:()=>pth('M-8 -1Q0 -3 8 -1Q0 7 -8 -1Z','#8a4a41',1.4,'#7a3038'),
 ekel:()=>pth('M-10 3Q-3 1 3 -2Q8 -5 11 -1','#8a4a41',2)+pth('M8 -9Q13 -6 12 -2',SKL,1.3)};
function hand(x,y,r,o={}){ const k=o.k||1, fl=o.fl?-1:1, n4=o.n||4; // fingers point up at r=0
  return g(`translate(${x} ${y}) rotate(${r}) scale(${k*fl} ${k})`, cap([[-8,4],[-12,-4]],4.6,SK2,SKL)+`<rect x="-9" y="-4" width="18" height="17" rx="6" fill="${SK}" stroke="${SKL}" stroke-width=".9"/>`+
    [-6.6,-2.2,2.2,6.6].map((u,i)=>i<n4||o.fist?cap([[u,-2],[u+(i-1.5)*(o.sp||.4),(o.fist?-3:-15-(i===1||i===2?2.5:0))]],4,SK,SKL):cap([[u,-1],[u,-3]],4,SK,SKL)).join('')); }
const sleeve=(a,b,w)=>cap([a,b],13,SUIT[w],EDGE[w])+ln([b,[b[0]+(b[0]-a[0])*.03,b[1]+(b[1]-a[1])*.03]],12.5,'#fff');
function face(o={}){
  const w=o.f?1:0, hc=HAIR[w], br=o.b||[0,0], eo=o.e===undefined?1:o.e, dx=o.dx||0, dy=o.dy||0, sh=o.up?-7:o.dn?7:0, ey=62+sh, by=51+sh*1.1, my=(o.up?84:o.dn?91:87)+(o.my||0), pu=o.pu||2.3;
  const eye=(x,k)=>{ const op=Array.isArray(eo)?eo[k]:eo, h=4.6*op;
    if(op<=.06) return pth(`M${x-7} ${ey}Q${x} ${ey+3.4} ${x+7} ${ey}`,INK,1.9)+(o.sq?pth(`M${x-7} ${ey-3}l3 1.6M${x+7} ${ey-3}l-3 1.6M${x-7} ${ey+5}l3 -1.4M${x+7} ${ey+5}l-3 -1.4`,SKL,1.2):'');
    return `<clipPath id="_ID_${k}"><path d="M${x-7.5} ${ey}Q${x} ${ey-h*2} ${x+7.5} ${ey}Q${x} ${ey+h*1.7} ${x-7.5} ${ey}Z"/></clipPath><g clip-path="url(#_ID_${k})"><rect x="${x-8}" y="${ey-9}" width="16" height="18" fill="#fff"/>${cir(x+dx,ey+dy,4.3,'#6b8fa8')}${cir(x+dx,ey+dy,pu,INK)}</g>`+
      pth(`M${x-7.5} ${ey}Q${x} ${ey-h*2} ${x+7.5} ${ey}`,INK,1.7)+pth(`M${x-7.5} ${ey}Q${x} ${ey+h*1.7} ${x+7.5} ${ey}`,SKL,.9); };
  const brow=(x,s)=>ln([[x+s*8,by+br[1]],[x,by-1.6+(br[0]+br[1])/2],[x-s*7,by+br[0]]],3,w?'#b98a45':'#73787e');
  const y0=ey+2, nose=pth(`M${60-1} ${y0}L${57} ${y0+13}Q60 ${y0+17} 64 ${y0+13.4}`,SKL,1.5)+(o.nw?pth(`M55 ${y0}l4 2.4M65 ${y0}l-4 2.4M54.6 ${y0+4}l4 2M65.4 ${y0+4}l-4 2`,SKL,1.3):'')+(o.fl?pth(`M54 ${y0+10}q-4.6 3 -.6 6.4M66.6 ${y0+10}q4.6 3 .6 6.4`,'#8f5a41',2)+cir(57.4,y0+14.6,1.3,'#8f5a41')+cir(63.4,y0+14.6,1.3,'#8f5a41'):'');
  const head=(w?pth('M28 104Q20 26 60 25Q100 26 92 104Q84 112 78 104L42 104Q36 112 28 104Z',hc,1,hc):'')+
    cir(30,68,5.5,SK2)+cir(90,68,5.5,SK2)+pth(o.puff?'M31 58Q31 30 60 30Q89 30 89 58L91 78Q94 92 80 97Q70 105 60 105Q50 105 40 97Q26 92 29 78Z':`M31 58Q31 30 60 30Q89 30 89 58Q90 84 77 97Q68 105 60 105Q52 105 43 97Q30 84 31 58Z`,SKL,1,o.col||SK)+
    (o.blush?`<ellipse cx="42" cy="78" rx="8" ry="6" fill="#e0564f" opacity=".55"/><ellipse cx="78" cy="78" rx="8" ry="6" fill="#e0564f" opacity=".55"/>`:'')+
    (w?pth('M30 64Q28 28 60 27Q92 28 90 64Q87 50 74 37Q62 43 47 43Q35 48 30 64Z',hc,1,hc):pth('M31 56Q28 28 60 27Q92 28 89 56Q86 44 80 41Q60 34 40 41Q34 44 31 56Z',hc,1,hc))+
    (o.wr?[0,1,2].slice(0,o.wr).map(i=>pth(`M46 ${45.5-i*3.6+(w?4:0)}Q60 ${43-i*3.6+(w?4:0)} 74 ${45.5-i*3.6+(w?4:0)}`,SKL,1.2)).join(''):'')+(o.fr?pth(`M58 ${by-2}v6M62 ${by-2}v6`,SKL,1.3):'')+
    eye(47,0)+eye(73,1)+brow(47,-1)+brow(73,1)+nose+(o.crow?pth(`M36 ${ey-3}l-3 -2M36 ${ey}h-3.4M36 ${ey+3}l-3 2M84 ${ey-3}l3 -2M84 ${ey}h3.4M84 ${ey+3}l3 2`,SKL,1.3):'')+
    (o.jaw?pth('M37 86q5 4 6 10M83 86q-5 4 -6 10M39 83q-3 5 1 10M81 83q3 5 -1 10',SKL,1.6):'')+g(`translate(${60+(o.mx||0)} ${my})`,(MOUTH[o.m]||MOUTH.n)());
  const body=ln([[60,96],[60,118]],19,SK2)+pth(w?'M4 152Q8 126 46 118L60 134L74 118Q112 126 116 152Z':'M4 152Q8 124 46 116L60 138L74 116Q112 124 116 152Z',EDGE[w],1.4,SUIT[w])+(w?'':pth('M46 116L60 138L74 116L68 112L60 120L52 112Z','#cfd6dc',1,'#fff')+pth('M57 121h6l-1.5 5l3 20h-9l3 -20z','#a5423b',1,'#c0524a'));
  const t=o.t?g(`rotate(${o.t} 60 108)`,head):o.sy?g(`translate(0 ${o.sy})`,head):head;
  return body+(o.mid||'')+t+(o.x||''); }
const NO={};
const F={
 ruhig:()=>[face({m:'voll'})], stress:()=>[face({b:[4,-1],e:.75,wr:2,fr:1,m:'schmal'}),[[60,50,17]]],
 augenhand:()=>[face({b:[2,0],dn:1,m:'traurig',e:0,x:sleeve([104,150],[86,92],0)+hand(66,68,-52,{k:1.25})}),[[58,66,26]]],
 augenhand2:()=>[face({f:1,dn:1,m:'traurig',e:0,x:sleeve([18,150],[32,90],1)+hand(50,68,48,{k:1.25,fl:1})}),[[58,68,26]]],
 halsgrube:()=>[face({f:1,m:'traurig',b:[-2,2],x:sleeve([16,150],[40,136],1)+hand(56,124,40,{fl:1})}),[[60,122,17]]],
 stirnhand:()=>[face({f:1,b:[2,1],e:.8,m:'traurig',x:sleeve([114,140],[100,70],1)+hand(80,48,-66)}),[[70,44,20]]],
 nacken:()=>[face({b:[-1,1],m:'schmal',mid:sleeve([2,140],[14,112],0)+hand(28,100,40,{fl:1})}),[[28,98,15]]],
 wange:()=>[face({b:[1,0],m:'schmal',x:sleeve([112,150],[104,112],0)+hand(91,92,-22)}),[[90,82,18]]],
 backen:()=>[face({puff:1,m:'o',b:[-3,-1]})+pth('M70 92q8 1 14 -2M71 97q9 3 17 1',ARR,2.2),[[40,86,12],[80,86,12]]],
 krawatte:()=>[face({m:'schmal',x:sleeve([6,150],[36,138],0)+hand(54,127,62,{fl:1,k:.9})}),[[60,126,16]]],
 hals:()=>[face({m:'schmal',b:[2,0],x:sleeve([114,146],[88,130],0)+hand(70,118,-62)}),[[62,114,18]]],
 halsgriff:()=>[face({m:'weg',b:[3,0],e:.8,x:sleeve([112,148],[84,132],0)+hand(66,116,-70,{k:1.15,sp:1.5})}),[[62,114,20]]],
 halstipp:()=>[face({x:sleeve([110,150],[84,136],0)+hand(70,124,-42,{n:2,k:.9})}),[[60,112,14]]],
 kragen:()=>[face({b:[-1,2],m:'traurig',x:sleeve([2,130],[28,116],0)+hand(42,114,74,{fl:1,n:2})})+pth('M22 92q4 -4 0 -8M30 90q4 -4 0 -8',ARR,2.2),[[46,113,14]]],
 zeigen:()=>[face({f:1,b:[4,-2],e:.8,m:'weg',fr:1,x:sleeve([4,152],[24,128],1)+hand(36,112,20,{n:0,k:1.35})+cap([[34,104],[28,76]],8,SK,SKL)+cir(28,74,2.6,'#f7dcc8')}),[[29,80,15]]],
 zupfen:()=>[face({f:1,dx:3,dy:2,e:.6,t:10,m:'weg',x:sleeve([10,150],[62,134],1)+hand(80,126,60,{n:1,k:.9})+cir(99,120,2,'#fff')}),[[90,122,14]]],
 naegel:()=>[face({f:1,b:[-3,2],m:'offen',x:sleeve([104,150],[80,122],1)+hand(72,106,-22,{n:2,k:.95})}),[[64,89,13]]],
 kneif2:()=>[face({b:[5,1],e:.42,fr:1,wr:2,m:'schmal'}),[[47,60,13],[73,60,13]]], kneif:()=>[face({f:1,b:[4,1],e:[.3,.4],m:'weg'}),[[47,62,12],[73,62,12]]],
 kneifkurz:()=>[face({f:1,b:[5,-1],e:.5,fr:1,m:'traurig'}),[[47,60,12],[73,60,12]]],
 augentipp:()=>[face({e:[.9,0],dn:1,x:sleeve([112,150],[104,106],0)+hand(92,84,-38,{n:1,k:.95})}),[[74,70,13]]],
 zu:()=>[face({e:0,b:[-1,1]}),[[47,63,12],[73,63,12]]], zufest:()=>[face({e:0,sq:1,b:[5,2],fr:1,nw:1,m:'weg'}),[[47,62,13],[73,62,13]]],
 froh:()=>[face({f:1,m:'laechel',pu:2.8}),[[47,62,12],[73,62,12]]], brauen:()=>[face({f:1,b:[-5,-4],e:1.2,pu:3,m:'laechel'}),[[47,52,12],[73,52,12]]],
 blitz:()=>[face({f:1,b:[-9,-7],e:1.75,pu:3.2,m:'echt'})+pth('M20 46l-8 -4M22 36l-6 -7M100 46l8 -4M98 36l6 -7',ARR,2.6),[[47,60,13],[73,60,13]]],
 schief:()=>[face({f:1,dx:4,b:[2,-2],e:.7,t:-12,mx:-2,m:'weg'}),[[56,62,24]]],
 neigen:()=>[face({t:16,m:'echt',crow:1,e:.85})+pth('M34 22Q60 8 88 24M88 24l-8 0M88 24l-3 -8',ARR,2.6)],
 echt:()=>[face({m:'echt',crow:1,e:.72,b:[-1,0]}),[[40,61,11],[80,61,11]]], falsch:()=>[face({m:'falsch'}),[[60,87,19]]],
 lippenweg:()=>[face({f:1,m:'weg',b:[-1,1]}),[[60,87,15]]], lippen1:()=>[face({m:'voll'}),[[60,87,15]]], lippen2:()=>[face({m:'schmal',b:[1,0]}),[[60,87,15]]],
 lippen3:()=>[face({m:'weg',b:[2,0],e:.9}),[[60,87,15]]], lippen4:()=>[face({m:'u',b:[3,0],e:.8,fr:1,wr:1}),[[60,88,17]]],
 spitz:()=>[face({f:1,m:'spitz',b:[2,-1]}),[[60,87,14]]], hohn:()=>[face({m:'hohn',e:.7,b:[1,0],dx:2}),[[72,84,13]]],
 lecken:()=>[face({m:'lecken'}),[[60,85,14]]], zunge:()=>[face({f:1,m:'zunge',b:[-5,-3],e:1.2}),[[60,88,15]]],
 furche:()=>[face({wr:3,fr:1,b:[1,2],m:'traurig'}),[[60,44,19]]], ekel:()=>[face({f:1,nw:1,m:'ekel',e:.55,b:[3,1]}),[[60,76,18]]],
 kinnrunter:()=>[face({dn:1,sy:7,m:'traurig',b:[1,1],e:.8})+arrow([104,74],[104,102])], kinnhoch:()=>[face({up:1,sy:-7,m:'laechel',e:.8})+arrow([104,90],[104,62])],
 rot:()=>[face({f:1,blush:1,b:[-3,1],m:'falsch',dy:1.6}),[[42,78,12],[78,78,12]]], nicken:()=>[face({m:'offen'})+arrow([106,48],[106,86],1)+'<text x="10" y="18" font-family="system-ui" font-size="15" font-weight="700" fill="currentColor">„Nein“</text>'],
 kiefer:()=>[face({jaw:1,m:'weg',b:[2,-1],e:.85}),[[39,90,11],[81,90,11]]], brauentief:()=>[face({f:1,b:[5,7],e:.75,dy:2,m:'traurig'}),[[47,57,12],[73,57,12]]],
 starren:()=>[face({b:[2,-1],e:1.1,pu:1.9,m:'weg'}),[[47,62,13],[73,62,13]]], wegschauen:()=>[face({f:1,dx:-4,dy:-1.5,b:[-2,-1]})+arrow([26,44],[6,36])],
 wandern:()=>[face({dx:4,dy:-2,e:.9})+arrow([20,22],[100,22],1)], flattern:()=>[face({e:[.25,.55],b:[-2,1],m:'schmal'})+[47,73].map(x=>pth(`M${x-7} 73q7 5 14 0M${x-5} 77.5q5 4 10 0`,ARR,2)).join('')],
 rollen:()=>[face({f:1,dx:2,dy:-3,e:1.1,b:[-4,-2],m:'hohn'})+pth('M40 46Q60 30 82 46M82 46l-8 -1M82 46l-1 -8',ARR,2.6),[]], fluegel:()=>[face({fl:1,b:[3,-1],e:.9,m:'weg'}),[[60,77,14]]],
 nasehand:()=>[face({b:[-1,1],x:sleeve([108,150],[86,112],0)+hand(76,94,-34,{n:1,k:1})}),[[62,77,13]]], gaehnen:()=>[face({f:1,e:.15,b:[-3,0],m:'auf',my:2}),[[60,90,17]]],
 pfeifen:()=>[face({m:'o',b:[-3,-1]})+'<g fill="currentColor"><circle cx="86" cy="100" r="3.4"/><circle cx="101" cy="90" r="3.4"/></g>'+pth('M89 100V86M104 90V76M89 86l6 2',ARR,2.2),[[60,87,10]]],
 mundhand:()=>[face({f:1,b:[-2,1],x:sleeve([104,150],[88,112],1)+hand(70,92,-58,{k:1.05})}),[[60,88,18]]],
 schlucken:()=>[face({b:[-2,2],m:'weg',x:pth('M57 110q3 -3 6 0q0 5 -3 6q-3 -1 -3 -6Z',SKL,1.3,SK)})+arrow([78,118],[78,104],1),[[60,112,11]]],
 mittelfinger:()=>[face({b:[2,0],x:pth('M38 56h17v12h-17zM65 56h17v12h-17zM55 60h10',INK,1.8)+sleeve([6,150],[26,106],0)+hand(38,88,22,{n:0,fl:1})+cap([[42,82],[52,70]],4.4,SK,SKL)}),[[50,72,12]]]
};

/* ---------- hands ---------- */
const foreL=(w)=>cap([[6,146],[30,112]],20,SUIT[w||0],EDGE[w||0])+ln([[29,113],[33,107]],19,'#fff'), foreR=w=>g('translate(120 0) scale(-1 1)',foreL(w));
function folded(th){ // clasped hands seen from the front
  let s=foreL()+foreR()+pth('M30 104Q26 78 46 66L62 72L62 104Z',SKL,1,SK)+pth('M90 104Q94 78 74 66L58 72L58 104Z',SKL,1,SK2);
  for(let i=0;i<4;i++) s+=cap([[36+i*3.4,74+i*8.6],[61+i*.6,68+i*8.8]],7,SK,SKL)+cap([[84-i*3.4,78+i*8.6],[60-i*.6,72.5+i*8.8]],6.4,SK2,SKL);
  return s+(th==='up'?cap([[50,68],[52,42]],8,SK,SKL)+cap([[70,68],[68,42]],8,SK2,SKL):th==='x'?cap([[48,66],[68,60]],8,SK,SKL)+cap([[72,66],[54,58]],8,SK2,SKL):''); }
const bigHand=(x,y,r,k,c,fl)=>g(`translate(${x} ${y}) rotate(${r}) scale(${fl?-k:k} ${k})`,cap([[-12,8],[-24,-8]],9,c,SKL)+`<rect x="-16" y="-8" width="32" height="34" rx="11" fill="${c}" stroke="${SKL}"/>`+[[-12,-32],[-4,-38],[4,-36],[12,-28]].map(v=>cap([[v[0]*.95,-4],[v[0]*1.25,v[1]]],7.4,c,SKL)).join('')+pth('M-8 6Q2 0 12 4M-10 12Q0 10 8 18',SKL,1));
const H={
 dach:()=>{ let s=foreL()+foreR(); for(let i=3;i>=0;i--){ const a=[36+i*1.5,92+i*3.5], b=[59.2,44+i*11]; s+=cap([a,[(a[0]+b[0])/2-5,(a[1]+b[1])/2-3],b],8,SK,SKL)+cap([[120-a[0],a[1]],[125-(a[0]+b[0])/2,(a[1]+b[1])/2-3],[120-b[0],b[1]]],8,SK2,SKL); }
   return [s+cap([[36,104],[57,98]],9,SK,SKL)+cap([[84,104],[63,98]],9,SK2,SKL),[[60,50,17]]]; },
 ringen:()=>[folded('x')+ticks(60,72,2.6)], daumen:()=>[folded('up'),[[60,48,17]]], ohnedaumen:()=>[folded(),[[60,62,15]]],
 streichen:()=>[cap([[104,148],[86,118]],20,SUIT[0],EDGE[0])+cap([[4,120],[28,100]],18,SUIT[0],EDGE[0])+bigHand(72,88,14,1.05,SK2,1)+bigHand(44,90,74,.85,SK)+arrow([52,120],[84,112],1),[[66,86,20]]],
 reiben:()=>{ let s=foreL()+foreR(); for(let i=0;i<4;i++) s+=cap([[28+i*7,86+i*7.4],[64+i*6,42+i*8.6]],7.4,SK,SKL)+cap([[92-i*7,86+i*7.4],[56-i*6,42+i*8.6]],7.4,SK2,SKL); return [s+arrow([60,124],[60,146],1),[[60,74,23]]]; },
 zittern:()=>[cap([[116,140],[92,112]],20,SUIT[0],EDGE[0])+`<rect x="26" y="34" width="46" height="60" rx="2" fill="#fff" stroke="#9aa3ab" transform="rotate(-8 50 64)"/>`+pth('M36 52l26 -3.6M37 62l26 -3.6M39 72l18 -2.6','#9aa3ab',2)+[0,1,2,3].map(i=>cap([[88-i*2,98+i*5-8],[62,86+i*6]],7,SK,SKL)).join('')+cap([[86,92],[66,80]],8,SK,SKL)+pth('M18 46q-6 6 0 12q6 6 0 12q-6 6 0 12M82 40q6 6 0 12q-6 6 0 12',ARR,2.6)],
 schweiss:()=>[cap([[60,150],[60,128]],24,SUIT[0],EDGE[0])+bigHand(60,98,0,1.25,SK)+[[52,92],[68,104],[56,112],[72,84]].map(([x,y])=>pth(`M${x} ${y-7}q5 7 0 9.5q-5 -2.500 0 -9.5z`,'#3f88c5',1,'#8ec5ee')).join(''),[[61,100,22]]],
 druck:()=>[cap([[-4,98],[28,88]],22,SUIT[0],EDGE[0])+cap([[124,98],[92,88]],22,SUIT[1],EDGE[1])+cap([[36,86],[66,80]],20,SK,SKL)+[0,1,2,3].map(i=>cap([[86-i*1,74+i*6.4],[56+i*2,76+i*6.4]],6.6,SK2,SKL)).join('')+cap([[90,82],[84,82]],22,SK2,SK2)+cap([[46,76],[68,64]],8,SK,SKL)+arrow([60,46],[60,62])+arrow([60,62],[60,46]),[]],
 hand:()=>[cap([[60,150],[60,128]],24,SUIT[0],EDGE[0])+bigHand(60,98,0,1.3,SK)+[[44,60],[54,50],[65,52],[76,62]].map(([x,y])=>cir(x,y,2.6,'#c98a6b')).join(''),[]]
};
const X={
 hirn:()=>[pth('M22 84Q12 64 26 50Q34 30 58 30Q84 26 98 48Q110 62 100 80Q96 96 78 94L74 120L62 122L60 98Q50 104 40 96Q26 98 22 84Z','#8f6b7a',2,'#f0cdd4')+pth('M36 62Q44 44 62 48Q84 50 84 66Q84 78 70 80','#8f6b7a',2)+pth('M30 74q8 -4 12 4M50 36q-2 8 -10 8M76 36q2 8 10 10M92 72q-8 -2 -10 6','#c49aa6',2)+`<ellipse cx="62" cy="70" rx="15" ry="11" fill="currentColor" opacity=".85"/>`,[[62,70,20]]],
 pupillen:()=>[[[44,7.5],[104,2.6]].map(([y,p])=>[38,82].map(x=>pth(`M${x-20} ${y}Q${x} ${y-24} ${x+20} ${y}Q${x} ${y+20} ${x-20} ${y}Z`,INK,2,'#fff')+cir(x,y-1,10.5,'#6b8fa8')+cir(x,y-1,p,INK)).join('')).join('')+'<g font-family="system-ui" font-size="11" font-weight="700" fill="#2f9e62"><text x="60" y="76" text-anchor="middle">weit: gefällt mir</text></g><g font-family="system-ui" font-size="11" font-weight="700" fill="#8a5bd0"><text x="60" y="136" text-anchor="middle">eng: gefällt mir nicht</text></g>']
};
const ALL={F,B,H,X}; let uid=0;
window.MIND.draw = (name,col='#2f9e62') => { const [k,v]=String(name).split('.'), f=ALL[k]&&ALL[k][v]; if(!f) return ''; const [s,hl]=f(); return wrap(s,hl,col).replace(/_ID_/g,'e'+(++uid)+'_'); };
})();
