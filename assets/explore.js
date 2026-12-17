(function(){
'use strict';
var D = window.EXPLORE;                       // {presets, scatter, summary}
var RAD = Math.PI/180, DEG = 180/Math.PI;
var LAT = 31.70*RAD, SID = 15.041;            // sidereal rate, deg/h
var AU_KM = 1.495978707e8, R_E_AU = 6371/1.495978707e8, OMEGA_E = 7.2921e-5, GM_E = 398600.4;
var AZ_LO = 190, AZ_HI = 210, GUIDE_H = 2, SPAN_H = 4, MIN_RATE = 2;
var P = [0, Math.cos(LAT), Math.sin(LAT)];    // celestial pole in local E,N,U
var $ = function(id){ return document.getElementById(id); };

/* ---------- vector helpers ---------- */
function dot(a,b){ return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
function cross(a,b){ return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
function add(a,b,s){ return [a[0]+s*b[0], a[1]+s*b[1], a[2]+s*b[2]]; }
function scl(a,s){ return [a[0]*s,a[1]*s,a[2]*s]; }
function norm(a){ var n=Math.hypot(a[0],a[1],a[2]); return scl(a,1/n); }
function rot(v,k,th){ var c=Math.cos(th), s=Math.sin(th);
  return add(add(scl(v,c), cross(k,v), s), k, dot(k,v)*(1-c)); }
function fromAltAz(alt,az){ var a=alt*RAD, z=az*RAD; return [Math.cos(a)*Math.sin(z), Math.cos(a)*Math.cos(z), Math.sin(a)]; }
function toAltAz(v){ var alt=Math.asin(Math.max(-1,Math.min(1,v[2])))*DEG; var az=(Math.atan2(v[0],v[1])*DEG+360)%360; return [alt,az]; }
function sep(a,b){ return Math.acos(Math.max(-1,Math.min(1,dot(a,b))))*DEG; }

/* ---------- the two tests (same for every source) ---------- */
function evaluate(tr, thr){
  // tr: {t:[h], v:[unit vectors]}
  var n=tr.t.length, ok=true, inCorr=true, up=true, minRate=1e9, maxRate=0, azMin=999, azMax=-999;
  for(var i=0;i<n;i++){
    if(tr.t[i] > GUIDE_H+1e-9) break;
    var aa=toAltAz(tr.v[i]);
    if(aa[0] <= 0) up=false;
    azMin=Math.min(azMin,aa[1]); azMax=Math.max(azMax,aa[1]);
    if(aa[1] < AZ_LO || aa[1] > AZ_HI) inCorr=false;
    if(i>0){ var r=sep(tr.v[i-1],tr.v[i])/(tr.t[i]-tr.t[i-1]); minRate=Math.min(minRate,r); maxRate=Math.max(maxRate,r); }
  }
  var moving = minRate > MIN_RATE;
  var guided = up && inCorr && moving;
  // stillest hour inside [2, 4] h
  var best=1e9, bestUp=false, bestRoad=false;
  for(var s=0;s<n;s++){
    if(tr.t[s] < GUIDE_H-1e-9 || tr.t[s] > SPAN_H-1+1e-9) continue;
    var m=0, u=true;
    var azs=toAltAz(tr.v[s])[1], onRoad = azs>=AZ_LO && azs<=AZ_HI;
    for(var j=s;j<n && tr.t[j]<=tr.t[s]+1+1e-9;j++){ m=Math.max(m, sep(tr.v[s],tr.v[j])); if(tr.v[j][2]<=0) u=false; }
    if(m<best || (m===best && onRoad)){ best=m; bestUp=u; bestRoad=onRoad; }
  }
  var stood = best <= thr && bestUp && bestRoad;
  var gw = !up ? 'below the horizon during the walk' : !inCorr ? 'leaves the road’s direction' : !moving ? 'too slow to lead anyone' : 'stays on the road and keeps moving';
  var sw = !bestUp ? 'below the horizon' : stood ? 'holds still for an hour, over the road' : (best <= thr ? 'holds still, but not over the road to Bethlehem' : 'drifts ' + fmt(best) + '° in its stillest hour');
  return {guided:guided, stood:stood, gw:gw, sw:sw, azMin:azMin, azMax:azMax, inCorr:inCorr, up:up, minRate:minRate, maxRate:maxRate, drift:best};
}
function fmt(x){ return x>=100? Math.round(x).toString() : x>=10? x.toFixed(1) : x>=1? x.toFixed(1) : x>=0.01? x.toFixed(2) : x.toExponential(1); }

/* ---------- real stars (constellation figures + bright stars, precessed to the date) ---------- */
var MAGS=D.mags||[], SEGS=D.segs||[];
function starSet(altaz){ return altaz.map(function(a,i){ var m=MAGS[i]; return {v:fromAltAz(a[0],a[1]), m:m,
   r:Math.max(.45, 2.6-0.45*m), o:Math.max(.25, Math.min(1, 1.15-0.17*m))}; }); }
var SKY0=starSet(D.sky0||[]);
var showLines=true;

/* ---------- custom object model ---------- */
var LOGD0=Math.log10(0.02), LOGD1=Math.log10(10);   // closer encounters need full physics; see note on page
function sliderToD(x){ return Math.pow(10, LOGD0 + (LOGD1-LOGD0)*x/1000); }
function dToSlider(d){ return 1000*(Math.log10(d)-LOGD0)/(LOGD1-LOGD0); }
function customTrack(p){
  var s0 = fromAltAz(p.alt0, 200);
  var down = norm(add([0,0,-1], s0, s0[2]));            // toward the road's horizon
  var u0 = rot(down, s0, p.head*RAD);
  var vAU = p.v*3600/AU_KM;                              // AU per hour
  var t=[], v=[], d=[];
  var psi0 = Math.atan((0-p.tca)*vAU/p.dmin);
  for(var k=0;k<=240;k+=2){
    var h=k/60, psi=Math.atan((h-p.tca)*vAU/p.dmin)-psi0;
    var f = add(scl(s0,Math.cos(psi)), u0, Math.sin(psi));
    var dist = p.dmin*Math.sqrt(1+Math.pow((h-p.tca)*vAU/p.dmin,2));
    var G = scl(p.freeze ? f : rot(f, P, -SID*h*RAD), dist);   // geocentric position, local axes
    var T = add(G, [0,0,1], -R_E_AU);                           // topocentric: observer sits R_E above Earth's centre
    t.push(h); v.push(norm(T)); d.push(Math.hypot(T[0],T[1],T[2]));
  }
  return {t:t, v:v, d:d};
}
function presetTrack(pr){
  var t=[], v=[];
  for(var i=0;i<pr.alt.length;i++){ t.push(i*5/60); v.push(fromAltAz(pr.alt[i], pr.az[i])); }
  return {t:t, v:v};
}

/* ---------- dome ---------- */
var NS='http://www.w3.org/2000/svg', CX=220, CY=220, R=200;
function el(tag, at, parent){ var e=document.createElementNS(NS,tag); for(var k in at) e.setAttribute(k,at[k]); if(parent) parent.appendChild(e); return e; }
function proj(alt,az){ var r=(90-alt)/90*R; return [CX + r*Math.sin(az*RAD), CY - r*Math.cos(az*RAD)]; }  // map orientation: east on the right, as in the paper's Figure 1
var dome=$('dome'), gStars, gTrack, gFuture, objG, dayBg;
function buildDome(){
  var defs=el('defs',{},dome);
  var rg=el('radialGradient',{id:'skyg',cx:'50%',cy:'50%',r:'50%'},defs);
  el('stop',{offset:'0','stop-color':'#0d1533'},rg); el('stop',{offset:'1','stop-color':'#060914'},rg);
  var wg=el('radialGradient',{id:'wedg',cx:'50%',cy:'50%',r:'50%'},defs);
  el('stop',{offset:'0','stop-color':'#e8c37a','stop-opacity':'.08'},wg); el('stop',{offset:'1','stop-color':'#e8c37a','stop-opacity':'.38'},wg);
  el('circle',{cx:CX,cy:CY,r:R,fill:'url(#skyg)',stroke:'rgba(255,255,255,.25)'},dome);
  dayBg=el('circle',{cx:CX,cy:CY,r:R,fill:'#3d6aa8',opacity:0},dome);
  [30,60].forEach(function(a){ el('circle',{cx:CX,cy:CY,r:(90-a)/90*R,fill:'none',stroke:'rgba(255,255,255,.08)'},dome); });
  el('line',{x1:CX,y1:CY-R,x2:CX,y2:CY+R,stroke:'rgba(255,255,255,.06)'},dome);
  el('line',{x1:CX-R,y1:CY,x2:CX+R,y2:CY,stroke:'rgba(255,255,255,.06)'},dome);
  var pts=['M',CX,CY]; for(var a=AZ_LO;a<=AZ_HI;a+=2){ var q=proj(0,a); pts.push('L',q[0].toFixed(1),q[1].toFixed(1)); }
  el('path',{d:pts.join(' ')+' Z',fill:'url(#wedg)',stroke:'rgba(232,195,122,.7)'},dome);
  var lab=function(t,x,y){ var e=el('text',{x:x,y:y,fill:'#9aa4bd','font-size':12,'text-anchor':'middle','font-family':'Inter,sans-serif'},dome); e.textContent=t; };
  lab('N',CX,CY-R-6+14); lab('S',CX,CY+R-6); lab('W',CX-R+12,CY+4); lab('E',CX+R-12,CY+4);
  var rl=proj(6,200); var t=el('text',{x:rl[0]+4,y:rl[1]-6,fill:'#e8c37a','font-size':11,'text-anchor':'middle','font-family':'Inter,sans-serif'},dome); t.textContent='road';
  gStars=el('g',{},dome); gFuture=el('polyline',{fill:'none',stroke:'rgba(255,255,255,.18)','stroke-dasharray':'2 4','stroke-width':1.2},dome);
  gTrack=el('g',{},dome);
  objG=el('g',{},dome);
  el('circle',{r:12,fill:'rgba(232,195,122,.18)'},objG);
  el('path',{d:'M0 -9l2.2 6.8L9 0l-6.8 2.2L0 9l-2.2-6.8L-9 0l6.8-2.2z',fill:'#fff'},objG);
}
// background stars in the star-fixed frame (random, for a sense of the turning sky)
var bgStars=SKY0;
function mulberry(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; var t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
var starEls=[];
function drawStars(h, freeze){
  if(!starEls.length) bgStars.forEach(function(s){ starEls.push(el('circle',{r:(s.r*.85).toFixed(2),fill:'#dfe6ff',opacity:s.o.toFixed(2)},gStars)); });
  for(var i=0;i<bgStars.length;i++){
    var L= freeze? bgStars[i].v : rot(bgStars[i].v, P, -SID*h*RAD);
    if(L[2]<=0){ starEls[i].setAttribute('visibility','hidden'); continue; }
    var aa=toAltAz(L), q=proj(aa[0],aa[1]);
    starEls[i].setAttribute('visibility','visible'); starEls[i].setAttribute('cx',q[0].toFixed(1)); starEls[i].setAttribute('cy',q[1].toFixed(1));
  }
}
function drawTrack(tr, h){
  while(gTrack.firstChild) gTrack.removeChild(gTrack.firstChild);
  var fut=[], seg=null, segPhase=null;
  for(var i=0;i<tr.t.length;i++){
    var aa=toAltAz(tr.v[i]); if(aa[0]<0){ seg=null; continue; }
    var q=proj(aa[0],aa[1]); fut.push(q[0].toFixed(1)+','+q[1].toFixed(1));
    if(tr.t[i] > h+1e-9){ continue; }
    var phase = tr.t[i] <= GUIDE_H ? 'g' : 's';
    if(!seg || phase!==segPhase){ var last=seg?seg.getAttribute('points').split(' ').pop():null;
      seg=el('polyline',{fill:'none','stroke-width':2.6,'stroke-linecap':'round',stroke: phase==='g' ? '#e8c37a' : '#8fb3ff'},gTrack);
      seg.setAttribute('points', last ? last : ''); segPhase=phase; }
    seg.setAttribute('points', (seg.getAttribute('points')+' '+q[0].toFixed(1)+','+q[1].toFixed(1)).trim());
  }
  gFuture.setAttribute('points', fut.join(' '));
  // object position at h (interpolate)
  var k=0; while(k<tr.t.length-1 && tr.t[k+1] <= h) k++;
  var f = k<tr.t.length-1 ? (h-tr.t[k])/(tr.t[k+1]-tr.t[k]) : 0;
  var v = k<tr.t.length-1 ? norm(add(scl(tr.v[k],1-f), tr.v[k+1], f)) : tr.v[k];
  var aa=toAltAz(v);
  if(aa[0] < 0){ objG.setAttribute('visibility','hidden'); }
  else { var q=proj(aa[0],aa[1]); objG.setAttribute('visibility','visible'); objG.setAttribute('transform','translate('+q[0].toFixed(1)+' '+q[1].toFixed(1)+')'); }
  return {v:v, k:k, alt:aa[0], az:aa[1]};
}

/* ---------- state & UI ---------- */
var state={mode:'custom', preset:0, h:0, playing:false, thr:5};
var track=null, ev=null;
function params(){
  return {dmin:sliderToD(+$('s_d').value), v:+$('s_v').value, head:+$('s_h').value, tca:+$('s_c').value/2, alt0:+$('s_a').value, freeze:$('freeze').checked};
}
function distLabel(d){ var km=d*AU_KM; if(d<0.01) return Math.round(km).toLocaleString()+' km ('+(km/384400).toFixed(km<384400?2:1)+'× the Moon’s distance)'; return d.toFixed(d<0.1?3:2)+' AU'; }
function recompute(){
  if(state.mode==='custom'){
    var p=params(); track=customTrack(p); bgStars=SKY0;
    $('v_d').textContent=distLabel(p.dmin); $('v_v').textContent=p.v+' km/s';
    $('v_h').textContent=(p.head===0?'straight down toward the road':(p.head>0?p.head+'° toward the east':(-p.head)+'° toward the west'));
    $('v_c').textContent=(p.tca>=0?p.tca.toFixed(1)+' h after':(-p.tca).toFixed(1)+' h before')+' the walk begins';
    $('v_a').textContent=p.alt0+'°';
    dayBg.setAttribute('opacity',0);
  } else {
    var pr=D.presets[state.preset]; track=presetTrack(pr); bgStars=pr.stars?starSet(pr.stars):SKY0;
    $('presetNote').innerHTML='<b>'+pr.label+'</b>, '+pr.date+', from '+pr.start+' local time. '+pr.note;
    dayBg.setAttribute('opacity', (pr.key==='matney' || pr.sun>0) ? .28 : 0);
  }
  ev=evaluate(track, state.thr);
  setVerdict('vg', ev.guided, ev.gw); setVerdict('vs', ev.stood, ev.sw);
  render();
}
function setVerdict(id, ok, why){ var b=$(id); b.className='verdict '+(ok?'pass':'fail'); b.querySelector('span').textContent=(ok?'✓ ':'✗ ')+why; }
function render(){
  var fz = state.mode==='custom' && $('freeze').checked;
  drawStars(state.h, fz);
  var pos=drawTrack(track, state.h);
  var mm=Math.round(state.h*60); $('tlabel').textContent=Math.floor(mm/60)+':'+('0'+mm%60).slice(-2);
  $('tslider').value=mm;
  // readout
  var k=pos.k, rate=0;
  if(k<track.t.length-1) rate=sep(track.v[k],track.v[k+1])/(track.t[k+1]-track.t[k]);
  var phase = state.h<=GUIDE_H ? 'leading the walk' : 'should be standing still';
  var html='<span>'+phase+'</span><span>height '+(pos.alt<0?'below horizon':Math.round(pos.alt)+'°')+'</span><span>direction '+Math.round(pos.az)+'°</span><span>moving '+fmt(rate)+'° per hour</span>';
  if(state.mode==='custom'){
    var d=track.d[Math.min(k,track.d.length-1)], dkm=d*AU_KM, cosd=Math.sqrt(Math.max(0,1-Math.pow(dot(pos.v,P),2)));
    var need=OMEGA_E*dkm*cosd, p=params();
    html+='<span>distance '+distLabel(d)+'</span>';
    html+='<em>To stand still at this distance it would have to cross the stars at '+(need>=1000?Math.round(need).toLocaleString():fmt(need))+' km/s'+(need>1000?' — faster than anything in the solar system.':'.')+'</em>';
    if(d<0.05){ var dv=Math.abs(need-p.v), a=GM_E/(dkm*dkm); html+='<em>Changing from leading to standing takes a kick of about '+fmt(dv)+' km/s; Earth’s gravity at this distance would need roughly '+fmt(dv/a/3600)+' hours to supply it.</em>'; }
  }
  $('readout').innerHTML=html;
}
function setMode(m){
  state.mode=m; state.h=0;
  document.querySelectorAll('#modeTabs .tab').forEach(function(b){ b.classList.toggle('on', b.dataset.mode===m); });
  $('customCtl').hidden = m!=='custom'; $('presetCtl').hidden = m!=='preset';
  recompute();
}
function buildPresets(){
  var box=$('presets');
  D.presets.forEach(function(p,i){ var b=document.createElement('button'); b.className='chip'+(i===0?' on':''); b.textContent=p.label; b.onclick=function(){ state.preset=i; state.h=0;
    box.querySelectorAll('.chip').forEach(function(c,j){ c.classList.toggle('on', j===i); }); recompute(); }; box.appendChild(b); });
}
var last=null;
function loop(ts){
  if(!state.playing){ last=null; return; }
  if(last!==null){ state.h += (ts-last)/1000 * 0.4; }   // 0.4 h per second -> 10 s for 4 h
  last=ts;
  if(state.h>=SPAN_H){ state.h=SPAN_H; state.playing=false; $('play').textContent='▶ Play'; }
  render(); if(state.playing) requestAnimationFrame(loop);
}

/* ---------- candidates scorecard ---------- */
function buildScore(){
  var tb=document.querySelector('#scoreTable tbody'); tb.innerHTML='';
  D.presets.forEach(function(p,i){
    var e=evaluate(presetTrack(p), state.thr);
    var tr=document.createElement('tr');
    tr.innerHTML='<td><b>'+p.label+'</b></td><td>'+p.date+'</td><td>'+(e.inCorr&&e.up?'yes':'no ('+Math.round(e.azMin)+'°–'+Math.round(e.azMax)+'°)')+'</td><td>'+fmt(e.maxRate)+'°/h</td><td>'+fmt(e.drift)+'°</td>'+
      '<td class="'+(e.guided?'ok':'no')+'">'+(e.guided?'✓':'✗')+'</td><td class="'+(e.stood?'ok':'no')+'">'+(e.stood?'✓':'✗')+'</td>';
    tr.onclick=function(){ setMode('preset'); document.querySelectorAll('#presets .chip')[i].click(); $('sim').scrollIntoView({behavior:'smooth'}); };
    tb.appendChild(tr);
  });
}

/* ---------- scatter ---------- */
var cv=$('scatter'), cx=cv.getContext('2d'), SP=D.scatter, shown={ell:true,par:true,hyp:true};
var X0=-3, X1=2.4, Y0, Y1, ML=78, MR=20, MT=20, MB=58;
(function(){ var lo=1e9,hi=-1e9; SP.forEach(function(p){ lo=Math.min(lo,p[1]); hi=Math.max(hi,p[1]); }); Y0=Math.floor(lo); Y1=Math.ceil(hi); X0=Math.floor(Math.min.apply(null,SP.map(function(p){return p[0];}))); X1=Math.ceil(Math.max.apply(null,SP.map(function(p){return p[0];}))); })();
function etype(e){ return e<0.99?'ell': e<=1.01?'par':'hyp'; }
var ECOL={ell:'#8fb3ff',par:'#e8c37a',hyp:'#ff8f8f'};
function sx(x){ return ML+(x-X0)/(X1-X0)*(cv.width-ML-MR); }
function sy(y){ return cv.height-MB-(y-Y0)/(Y1-Y0)*(cv.height-MT-MB); }
function drawScatter(hi){
  var W=cv.width,H=cv.height; cx.clearRect(0,0,W,H);
  var k=Math.max(1, W/(cv.clientWidth||W)); var F=function(px,w){ return (w||'')+' '+Math.round(px*k)+'px Inter,sans-serif'; };
  ML=Math.round(64*k)+14; MB=Math.round(46*k)+10;
  cx.fillStyle='rgba(255,255,255,.02)'; cx.fillRect(ML,MT,W-ML-MR,H-MT-MB);
  // gold box: az dev < 5 deg, rate > 2 deg/h
  var bx0=sx(X0), bx1=sx(Math.log10(5)), by0=sy(Y1), by1=sy(Math.log10(2));
  cx.fillStyle='rgba(232,195,122,.13)'; cx.fillRect(bx0,by0,bx1-bx0,by1-by0);
  cx.strokeStyle='rgba(232,195,122,.8)'; cx.setLineDash([6,4]); cx.strokeRect(bx0,by0,bx1-bx0,by1-by0); cx.setLineDash([]);
  cx.fillStyle='#e8c37a'; cx.font=F(15,'600'); cx.fillText('Where Matthew’s Star would have to be', bx0+12, by0+20*k);
  cx.font=F(12); cx.fillStyle='rgba(232,195,122,.85)'; cx.fillText('on the road and moving', bx0+12, by0+38*k);
  // grid + labels
  cx.strokeStyle='rgba(255,255,255,.07)'; cx.fillStyle='#9aa4bd'; cx.font=F(12); cx.textAlign='center';
  for(var x=X0;x<=X1;x++){ cx.beginPath(); cx.moveTo(sx(x),MT); cx.lineTo(sx(x),H-MB); cx.stroke(); cx.fillText(lbl(x)+'°', sx(x), H-MB+16*k); }
  cx.textAlign='right';
  for(var y=Y0;y<=Y1;y++){ cx.beginPath(); cx.moveTo(ML,sy(y)); cx.lineTo(W-MR,sy(y)); cx.stroke(); cx.fillText(lbl(y), ML-8, sy(y)+4); }
  cx.textAlign='center'; cx.fillStyle='#c3cadb'; cx.font=F(13);
  cx.fillText('How far it strays from the road (degrees)', ML+(W-ML-MR)/2, H-8);
  cx.save(); cx.translate(14*k, MT+(H-MT-MB)/2); cx.rotate(-Math.PI/2); cx.fillText('Slowest motion while leading (°/h)', 0, 0); cx.restore();
  // points
  for(var i=0;i<SP.length;i++){ var p=SP[i], t=etype(p[2]); if(!shown[t]) continue;
    cx.fillStyle=ECOL[t]; cx.globalAlpha=.55; cx.beginPath(); cx.arc(sx(p[0]),sy(p[1]),2.1,0,6.283); cx.fill(); }
  cx.globalAlpha=1;
  // the single orbit that enters the box (and then fails to stop)
  SP.forEach(function(p){ if(p[3]<5 && p[4]>2){ var X=sx(p[0]),Y=sy(p[1]);
    cx.fillStyle='#ff8f8f'; cx.beginPath(); cx.arc(X,Y,3.5*k,0,6.283); cx.fill();
    cx.strokeStyle='#fff'; cx.lineWidth=1.5; cx.beginPath(); cx.arc(X,Y,9*k,0,6.283); cx.stroke(); cx.lineWidth=1;
    cx.fillStyle='#fff'; cx.font=F(12); cx.textAlign='left'; cx.fillText('the only one that gets in: it can’t then stop', X+14*k, Y+22*k); } });
  if(hi){ cx.strokeStyle='#fff'; cx.lineWidth=2; cx.beginPath(); cx.arc(sx(hi[0]),sy(hi[1]),6,0,6.283); cx.stroke(); cx.lineWidth=1; }
}
function lbl(e){ var v=Math.pow(10,e); return v>=1? v.toLocaleString() : v.toString(); }
function hover(evt){
  var r=cv.getBoundingClientRect(), mx=(evt.clientX-r.left)*cv.width/r.width, my=(evt.clientY-r.top)*cv.height/r.height;
  var best=null,bd=100;
  for(var i=0;i<SP.length;i++){ var p=SP[i]; if(!shown[etype(p[2])]) continue; var d=Math.hypot(sx(p[0])-mx, sy(p[1])-my); if(d<bd){bd=d;best=p;} }
  var tip=$('tip');
  if(best && bd<10){
    drawScatter(best);
    var t={ell:'elliptic',par:'parabolic',hyp:'hyperbolic'}[etype(best[2])];
    tip.innerHTML='<b>'+t+' orbit</b>, e = '+best[2]+'<br>strays '+fmt(best[3])+'° from the road<br>slowest while leading: '+fmt(best[4])+'°/h<br>fastest while it should stand: '+fmt(best[5])+'°/h';
    tip.hidden=false; tip.style.left=(evt.clientX-r.left+14)+'px'; tip.style.top=(evt.clientY-r.top+10)+'px';
  } else { tip.hidden=true; drawScatter(); }
}

/* ---------- words ---------- */
var WORDS=[
 {g:'προάγω', tr:'proagō', m:'go before, lead', p:'0.083',
  mt:'<b>“went before them”</b> (προῆγεν αὐτούς, 2:9). Matthew uses the verb five more times (14:22; 21:9 twice; 26:32; 28:7), always of someone going ahead of people, as in “I will go before you into Galilee” (26:32).',
  ast:'<b>0 of 11</b> uses describe a body leading anyone. In the astronomers it means preceding in position or time, “preceding in longitude.” Their usual word for a body leading or preceding is a different one, ἡγούμενος / προηγούμενος.',
  gd:'Present in <b>all 4</b> guiding-light traditions: the light goes ahead and the people follow.'},
 {g:'ἵστημι', tr:'histēmi', m:'stand, come to a stop', p:'0.008',
  mt:'<b>“stood”</b> (ἐστάθη, 2:9), a change of state: it came to a stop. Matthew uses the verb 20 more times, always of people or objects at a physical place.',
  ast:'<b>0 of 121</b> uses put a body above a house, a city or a person. Planets do “stand” (their stationary points, which Geminus says “they call στηριγμούς”), but always in a sign of the zodiac, at a degree, an aspect, a chart angle, or beside a fixed star. Matthew’s form ἐστάθη never occurs in the corpus.',
  gd:'Present in <b>2 of 4</b> traditions: the guiding light comes to rest at the destination.'},
 {g:'ἐπάνω', tr:'epanō', m:'over, upon', p:'0.024',
  mt:'<b>“over where the child was”</b> (ἐπάνω οὗ, 2:9). Matthew uses it seven more times for physical contact or immediate proximity: at 28:2 an angel sits ἐπάνω, on top of, the stone.',
  ast:'<b>0 of 40</b> uses place a body over a named place; all are geometric or zodiacal. For a body above something, astronomers write ὑπέρ, not ἐπάνω.',
  gd:'Present in <b>2 of 4</b> traditions: Lucian’s star that “sat upon the masthead” (ἐπικαθίσαι τῷ καρχησίῳ), and the pillar standing ἐπί, upon, the Tabernacle.'},
 {g:'ἔρχομαι', tr:'erchomai', m:'come, arrive', p:'0.003',
  mt:'<b>“having come”</b> (ἐλθών, 2:9). Matthew uses the verb 86 more times, always of people or agents arriving at places on the ground.',
  ast:'<b>0 of 356</b> uses have a body arriving at a place on Earth. Bodies “come” constantly, but always to another body or a point in the chart: “Mars coming upon the Sun,” “Jupiter coming into the horoskopos.”',
  gd:'Present in <b>3 of 4</b> traditions: the guide arrives, and the people with it.'}
];
function buildWords(){
  var tabs=$('wordTabs');
  WORDS.forEach(function(w,i){ var b=document.createElement('button'); b.className='tab'+(i===0?' on':''); b.innerHTML='<span class="grk">'+w.g+'</span><small>'+w.tr+' · '+w.m+'</small>';
    b.onclick=function(){ tabs.querySelectorAll('.tab').forEach(function(t,j){ t.classList.toggle('on',j===i); }); showWord(i); }; tabs.appendChild(b); });
  showWord(0);
}
function showWord(i){
  var w=WORDS[i];
  $('wordCards').innerHTML=
   '<div class="wcard"><p class="h4">In Matthew</p><p>'+w.mt+'</p></div>'+
   '<div class="wcard astro"><p class="h4">In Greek astronomy</p><p>'+w.ast+'</p><p class="pval">Chance an astronomical writer uses it Matthew’s way: p = '+w.p+'</p></div>'+
   '<div class="wcard guide"><p class="h4">In guiding-light stories</p><p>'+w.gd+'</p></div>';
}


/* ---------- 0. "What Matthew describes" ground-level animation ---------- */
var W0={mode:'matt', h:0, playing:false, last:null, SPAN:3};
var gcv=$('ground'), gx=gcv?gcv.getContext('2d'):null;
var GSTARS=SKY0;
var AZC=200, AZW=150, ALT_TOP=62;
var S_START=fromAltAz(48,200);
function mattPos(h){ // the Star as the text describes it: goes before (descends toward Bethlehem along the road), then stands still
  if(h<=2) return [48-20*h, 200]; return [8, 200]; }
function realPos(h){ return toAltAz(rot(S_START, P, -SID*h*RAD)); }
function gproj(alt,az,W,H,hz){ var k=W/AZW; var d=((az-AZC+540)%360)-180; return [W/2+d*k, hz-alt*k]; }
function drawGround(){
  if(!gx) return;
  var W=gcv.width, H=gcv.height, hz=H*0.80, h=W0.h, k=W/AZW;
  var g=gx.createLinearGradient(0,0,0,hz); g.addColorStop(0,'#050817'); g.addColorStop(1,'#101a3a');
  gx.fillStyle=g; gx.fillRect(0,0,W,H);
  // stars
  var GP=GSTARS.map(function(st){ var L=rot(st.v,P,-SID*h*RAD); if(L[2]<0.005) return null; var aa=toAltAz(L); return gproj(aa[0],aa[1],W,H,hz); });
  if(showLines){ gx.strokeStyle='rgba(143,179,255,.22)'; gx.lineWidth=1; gx.beginPath();
    for(var s2=0;s2<SEGS.length;s2++){ var a1=GP[SEGS[s2][0]], b1=GP[SEGS[s2][1]]; if(!a1||!b1||Math.abs(a1[0]-b1[0])>W/2) continue; gx.moveTo(a1[0],a1[1]); gx.lineTo(b1[0],b1[1]); } gx.stroke(); }
  for(var i=0;i<GSTARS.length;i++){ var q=GP[i]; if(!q||q[0]<-5||q[0]>W+5||q[1]<-5) continue; var st=GSTARS[i];
    gx.globalAlpha=st.o; gx.fillStyle='#dfe6ff'; gx.beginPath(); gx.arc(q[0],q[1],st.r*W/1100*1.2,0,6.283); gx.fill(); }
  gx.globalAlpha=1;
  // compass ticks
  gx.fillStyle='#9aa4bd'; gx.font=Math.round(13*W/1100)+'px Inter,sans-serif'; gx.textAlign='center';
  [[135,'SE'],[180,'S'],[225,'SW'],[270,'W']].forEach(function(t){ var q=gproj(0,t[0],W,H,hz); gx.fillText(t[1], q[0], H-10); });
  // hills
  gx.fillStyle='#070a12'; gx.beginPath(); gx.moveTo(0,hz);
  for(var x=0;x<=W;x+=W/60){ var y=hz-8-6*Math.sin(x/W*9)-4*Math.sin(x/W*23+1); gx.lineTo(x,y); }
  gx.lineTo(W,H); gx.lineTo(0,H); gx.closePath(); gx.fill();
  // Bethlehem: grows as the travelers approach
  var grow=Math.min(1,h/2), sc=(0.45+1.0*grow)*W/1100, bx=gproj(0,200,W,H,hz)[0], by=hz-6;
  for(var j=-4;j<=4;j++){ var hw=22*sc, hh=(18+(j*37%11))*sc, xx=bx+j*30*sc-hw/2;
    gx.fillStyle='#0c111f'; gx.fillRect(xx, by-hh, hw, hh);
    if(j===0){ gx.fillStyle=h>2?'rgba(255,214,140,.95)':'rgba(255,214,140,.55)'; gx.fillRect(xx+hw*.35, by-hh*.6, hw*.3, hh*.35); } }
  // road
  gx.strokeStyle='rgba(232,195,122,.35)'; gx.lineWidth=2; gx.setLineDash([6,8]); gx.beginPath(); gx.moveTo(W/2,H); gx.lineTo(bx,by+2); gx.stroke(); gx.setLineDash([]);
  // corridor guide
  var c1=gproj(0,190,W,H,hz)[0], c2=gproj(0,210,W,H,hz)[0];
  gx.fillStyle='rgba(232,195,122,.05)'; gx.fillRect(c1,0,c2-c1,hz);
  // objects
  function trail(fn,col,upto){ gx.strokeStyle=col; gx.lineWidth=2; gx.globalAlpha=.6; gx.beginPath(); var first=true;
    for(var t=0;t<=upto+1e-9;t+=0.02){ var a=fn(t); if(a[0]<0) continue; var q=gproj(a[0],a[1],W,H,hz); if(first){gx.moveTo(q[0],q[1]);first=false;} else gx.lineTo(q[0],q[1]); } gx.stroke(); gx.globalAlpha=1; }
  function starAt(fn,col){ var a=fn(h); if(a[0]<0) return; var q=gproj(a[0],a[1],W,H,hz);
    var gr=gx.createRadialGradient(q[0],q[1],0,q[0],q[1],26*W/1100); gr.addColorStop(0,col); gr.addColorStop(1,'rgba(0,0,0,0)');
    gx.fillStyle=gr; gx.beginPath(); gx.arc(q[0],q[1],26*W/1100,0,6.283); gx.fill();
    gx.fillStyle='#fff'; gx.save(); gx.translate(q[0],q[1]); gx.scale(W/1100,W/1100); gx.beginPath();
    gx.moveTo(0,-11); gx.lineTo(2.6,-2.6); gx.lineTo(11,0); gx.lineTo(2.6,2.6); gx.lineTo(0,11); gx.lineTo(-2.6,2.6); gx.lineTo(-11,0); gx.lineTo(-2.6,-2.6); gx.closePath(); gx.fill(); gx.restore(); }
  if(W0.mode!=='real'){ trail(mattPos,'#e8c37a',h); starAt(mattPos,'rgba(232,195,122,.55)'); }
  if(W0.mode!=='matt'){ trail(realPos,'#8fb3ff',h); starAt(realPos,'rgba(143,179,255,.5)'); }
  // labels
  gx.textAlign='left'; gx.font='600 '+Math.round(14*W/1100)+'px Inter,sans-serif';
  if(W0.mode!=='real'){ var a=mattPos(h), q=gproj(a[0],a[1],W,H,hz); gx.fillStyle='#e8c37a'; gx.fillText('Matthew’s Star', q[0]+20*W/1100, q[1]-12*W/1100); }
  if(W0.mode!=='matt'){ var b=realPos(h); if(b[0]>0){ var q2=gproj(b[0],b[1],W,H,hz); gx.fillStyle='#8fb3ff'; gx.fillText('a real star or planet', q2[0]+20*W/1100, q2[1]+20*W/1100); } }
  drawMini();
  var mm=Math.round(h*60); $('wlabel').textContent=Math.floor(mm/60)+':'+('0'+mm%60).slice(-2); $('wslider').value=mm;
  $('watchCap').innerHTML=caption(h);
}
function caption(h){
  if(W0.mode==='real'){
    if(h<0.4) return 'A real star or planet in the same spot, high over the road to Bethlehem…';
    if(h<2) return '…is carried west by the turning sky, about 13° an hour. It drifts off the road to the right and sinks. It does not lead anyone.';
    return 'When the travelers arrive, it is far to the west, still moving. It never stands over anything.';
  }
  if(h<0.15) return '<b>0:00</b> The Magi leave Jerusalem. “The star … went before them” (Matthew 2:9).';
  if(h<1.0) return 'It keeps to the road, moving ahead of them toward Bethlehem, <i>while every other star slides off to the right</i>. To do this it must move against the whole turning sky.';
  if(h<2.0) return 'Two hours of walking: it stays in the direction of the road the whole way.';
  if(h<2.3) return '<b>2:00</b> They arrive. It “came and stood over where the child was.”';
  return 'It now hangs fixed over one house, <i>while the sky keeps turning past it</i>. No planet, comet, or star does this.'+(W0.mode==='both'?' Compare the blue track: that is what a real object in the same place does.':'');
}
var mini=$('miniDome'), mStars=[], mM, mR, mMt, mRt;
function buildMini(){
  if(!mini) return;
  el('circle',{cx:CX,cy:CY,r:R,fill:'#070b1c',stroke:'rgba(255,255,255,.25)'},mini);
  [30,60].forEach(function(a){ el('circle',{cx:CX,cy:CY,r:(90-a)/90*R,fill:'none',stroke:'rgba(255,255,255,.08)'},mini); });
  var pts=['M',CX,CY]; for(var a=AZ_LO;a<=AZ_HI;a+=2){ var q=proj(0,a); pts.push('L',q[0].toFixed(1),q[1].toFixed(1)); }
  el('path',{d:pts.join(' ')+' Z',fill:'rgba(232,195,122,.25)',stroke:'rgba(232,195,122,.6)'},mini);
  var lab=function(t,x,y){ var e=el('text',{x:x,y:y,fill:'#9aa4bd','font-size':20,'text-anchor':'middle','font-family':'Inter,sans-serif'},mini); e.textContent=t; };
  lab('N',CX,CY-R+22); lab('S',CX,CY+R-8); lab('W',CX-R+16,CY+7); lab('E',CX+R-16,CY+7);
  var g=el('g',{},mini); for(var i=0;i<GSTARS.length;i++){ mStars.push(el('circle',{r:(GSTARS[i].r*.9).toFixed(2),fill:'#dfe6ff',opacity:GSTARS[i].o.toFixed(2)},g)); }
  mMt=el('polyline',{fill:'none',stroke:'#e8c37a','stroke-width':3},mini); mRt=el('polyline',{fill:'none',stroke:'#8fb3ff','stroke-width':3},mini);
  mM=el('circle',{r:9,fill:'#e8c37a'},mini); mR=el('circle',{r:9,fill:'#8fb3ff'},mini);
}
function drawMini(){
  if(!mini) return; var h=W0.h;
  for(var i=0;i<mStars.length;i++){ var L=rot(GSTARS[i].v,P,-SID*h*RAD); if(L[2]<=0){ mStars[i].setAttribute('visibility','hidden'); continue; }
    var aa=toAltAz(L), q=proj(aa[0],aa[1]); mStars[i].setAttribute('visibility','visible'); mStars[i].setAttribute('cx',q[0].toFixed(1)); mStars[i].setAttribute('cy',q[1].toFixed(1)); }
  function line(fn,elm,dot,show){ if(!show){ elm.setAttribute('points',''); dot.setAttribute('visibility','hidden'); return; }
    var p=[]; for(var t=0;t<=h+1e-9;t+=0.04){ var a=fn(t); if(a[0]<0) continue; var q=proj(a[0],a[1]); p.push(q[0].toFixed(1)+','+q[1].toFixed(1)); }
    elm.setAttribute('points',p.join(' ')); var a=fn(h); if(a[0]<0){ dot.setAttribute('visibility','hidden'); return; } var q=proj(a[0],a[1]); dot.setAttribute('visibility','visible'); dot.setAttribute('cx',q[0].toFixed(1)); dot.setAttribute('cy',q[1].toFixed(1)); }
  line(mattPos,mMt,mM,W0.mode!=='real'); line(realPos,mRt,mR,W0.mode!=='matt');
}
function wloop(ts){ if(!W0.playing){ W0.last=null; return; }
  if(W0.last!==null) W0.h+=(ts-W0.last)/1000*0.15;   // 0.15 h per second: 3 h in 20 s
  W0.last=ts; if(W0.h>=W0.SPAN){ W0.h=W0.SPAN; W0.playing=false; $('wplay').textContent='▶ Play'; }
  drawGround(); if(W0.playing) requestAnimationFrame(wloop); }
function initWatch(){
  if(!gcv) return; buildMini();
  document.querySelectorAll('#watchTabs .tab').forEach(function(b){ b.onclick=function(){ W0.mode=b.dataset.w;
    document.querySelectorAll('#watchTabs .tab').forEach(function(c){ c.classList.toggle('on',c===b); }); drawGround(); }; });
  $('wslider').addEventListener('input',function(){ W0.h=+this.value/60; W0.playing=false; $('wplay').textContent='▶ Play'; drawGround(); });
  $('wplay').onclick=function(){ if(W0.playing){ W0.playing=false; this.textContent='▶ Play'; return; }
    if(W0.h>=W0.SPAN-1e-6) W0.h=0; W0.playing=true; this.textContent='❚❚ Pause'; requestAnimationFrame(wloop); };
  // autoplay once when the section scrolls into view
  if('IntersectionObserver' in window){ var o=new IntersectionObserver(function(es){ if(es[0].isIntersecting){ o.disconnect(); if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) $('wplay').click(); } },{threshold:.4}); o.observe(gcv); }
  var lt=$('lineToggle'); if(lt) lt.onchange=function(){ showLines=lt.checked; drawGround(); };
  drawGround(); window.addEventListener('resize', drawGround);
}

/* ---------- wire up ---------- */
function init(){
  buildDome(); initWatch(); buildPresets(); buildWords();
  var tk=document.querySelector('.ticks'); if(tk){ var ds=[0.02,0.37,4.2]; tk.querySelectorAll('i').forEach(function(t,j){ t.style.left=(dToSlider(ds[j])/10)+'%'; }); }
  ['s_d','s_v','s_h','s_c','s_a','freeze'].forEach(function(id){ $(id).addEventListener('input', function(){ state.h = state.playing? state.h : state.h; recompute(); }); });
  document.querySelectorAll('#modeTabs .tab').forEach(function(b){ b.onclick=function(){ setMode(b.dataset.mode); }; });
  document.querySelectorAll('input[name=thr]').forEach(function(r){ r.onchange=function(){ state.thr=+r.value; recompute(); buildScore(); }; });
  $('tslider').addEventListener('input', function(){ state.h=+this.value/60; state.playing=false; $('play').textContent='▶ Play'; render(); });
  $('play').onclick=function(){ if(state.playing){ state.playing=false; this.textContent='▶ Play'; return; }
    if(state.h>=SPAN_H-1e-6) state.h=0; state.playing=true; this.textContent='❚❚ Pause'; requestAnimationFrame(loop); };
  $('nTotal').textContent=SP.length.toLocaleString()+' of the '+D.summary.total.toLocaleString();
  $('boxNote').innerHTML='Of all '+D.summary.total.toLocaleString()+' visible configurations in this survey, '+D.summary.in_box+' enters the gold box, a hyperbolic orbit that strays 2.1° and moves 2.9° an hour. It then fails the stopping test. None passes all three. (The paper adds a geocentric survey and a billion close flybys, with the same result.)';
  document.querySelectorAll('#etypes input').forEach(function(c){ c.onchange=function(){ shown[c.value]=c.checked; drawScatter(); }; });
  cv.addEventListener('mousemove', hover); cv.addEventListener('mouseleave', function(){ $('tip').hidden=true; drawScatter(); });
  drawScatter(); buildScore(); recompute();
  window.addEventListener('resize', function(){ drawScatter(); });
}
init();
})();
