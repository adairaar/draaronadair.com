(function(){
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hdr=document.getElementById('hdr'), nav=document.getElementById('nav');

  /* ---- starfield ---- */
  var c=document.getElementById('sky'), x=c.getContext('2d'), W,H,DPR,stars=[],shoot=null,sy=0;
  function size(){
    DPR=Math.min(window.devicePixelRatio||1,2);
    W=c.width=innerWidth*DPR; H=c.height=innerHeight*DPR;
    c.style.width=innerWidth+'px'; c.style.height=innerHeight+'px';
    var n=Math.round(innerWidth*innerHeight/2600); stars=[];
    for(var i=0;i<n;i++){ var d=Math.random();
      stars.push({x:Math.random()*W,y:Math.random()*H*1.6,r:(d*d*1.5+.25)*DPR,d:d,a:.35+Math.random()*.65,
        t:Math.random()*Math.PI*2,s:.4+Math.random()*1.6,warm:Math.random()<.18}); }
  }
  function draw(now){
    x.clearRect(0,0,W,H);
    for(var i=0;i<stars.length;i++){ var s=stars[i];
      var tw=reduce?1:(.65+.35*Math.sin(s.t+now*.001*s.s));
      var y=(s.y - sy*DPR*(.05+s.d*.18)) % (H*1.6); if(y<0) y+=H*1.6; if(y>H) continue;
      x.globalAlpha=s.a*tw; x.fillStyle=s.warm?'#f3dba6':'#dfe6ff';
      x.beginPath(); x.arc(s.x,y,s.r,0,6.283); x.fill();
      if(s.r>1.4*DPR){ x.globalAlpha=s.a*tw*.15; x.beginPath(); x.arc(s.x,y,s.r*4,0,6.283); x.fill(); } }
    if(!reduce){
      if(!shoot && Math.random()<.003){ shoot={x:Math.random()*W*.8+W*.1,y:Math.random()*H*.4,l:0}; }
      if(shoot){ shoot.l+=14*DPR; var dx=shoot.l, dy=shoot.l*.45;
        var g=x.createLinearGradient(shoot.x+dx,shoot.y+dy,shoot.x+dx-120*DPR,shoot.y+dy-54*DPR);
        g.addColorStop(0,'rgba(255,240,210,.9)'); g.addColorStop(1,'rgba(255,240,210,0)');
        x.globalAlpha=Math.max(0,1-shoot.l/(700*DPR)); x.strokeStyle=g; x.lineWidth=1.4*DPR;
        x.beginPath(); x.moveTo(shoot.x+dx,shoot.y+dy); x.lineTo(shoot.x+dx-120*DPR,shoot.y+dy-54*DPR); x.stroke();
        if(shoot.l>700*DPR) shoot=null; } }
    x.globalAlpha=1; if(!reduce) requestAnimationFrame(draw);
  }
  size(); addEventListener('resize',function(){size(); if(reduce) draw(0);});
  addEventListener('scroll',function(){sy=window.scrollY; hdr.classList.toggle('solid',sy>40); if(reduce) draw(0);},{passive:true});
  requestAnimationFrame(draw);

  /* ---- nav ---- */
  document.getElementById('menuBtn').addEventListener('click',function(){nav.classList.toggle('open')});
  nav.addEventListener('click',function(e){if(e.target.tagName==='A') nav.classList.remove('open')});

  /* ---- countdown (pre-launch only) ---- */
  if(document.getElementById('cd-d')){
    var T=Date.UTC(2026,11,17,16,0,0);
    var tick=function(){var ms=Math.max(0,T-Date.now());
      document.getElementById('cd-d').textContent=Math.floor(ms/864e5);
      document.getElementById('cd-h').textContent=Math.floor(ms/36e5)%24;
      document.getElementById('cd-m').textContent=Math.floor(ms/6e4)%60;};
    tick(); setInterval(tick,30000);
  }

  /* ---- publication filter ---- */
  var chips=document.getElementById('chips');
  if(chips) chips.addEventListener('click',function(e){
    var b=e.target.closest('.chip'); if(!b) return;
    chips.querySelectorAll('.chip').forEach(function(c){c.classList.toggle('on',c===b)});
    var f=b.dataset.f;
    document.querySelectorAll('#publist li').forEach(function(li){li.hidden=!(f==='all'||li.dataset.cat.split(' ').indexOf(f)>=0)});
  });

  /* ---- reveal + counters ---- */
  function count(el){ var to=+el.dataset.count, t0=null;
    function step(t){ if(!t0)t0=t; var p=Math.min(1,(t-t0)/1400); el.textContent=Math.round(to*(1-Math.pow(1-p,3))); if(p<1) requestAnimationFrame(step); }
    reduce? el.textContent=to : requestAnimationFrame(step); }
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){ es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in');
      var b=e.target.querySelector('[data-count]'); if(b) count(b); io.unobserve(e.target);} }); },{threshold:.12});
    document.querySelectorAll('.reveal').forEach(function(el){io.observe(el)});
  } else document.querySelectorAll('.reveal').forEach(function(el){el.classList.add('in')});
})();
