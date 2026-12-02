/* Jarvis: sesli asistan (Gemini Live). PC acik olmasa da calisir: Vercel + Google. */
(function(){
  const LS = {get:k=>{try{return localStorage.getItem(k)}catch(e){return null}}, set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
  const css = document.createElement('style');
  css.textContent = `
  #jbtn{width:40px;height:40px;padding:0;border-radius:13px;background:linear-gradient(135deg,#7c5cff,#c04bff);border:0;font-weight:700}
  #jov{position:fixed;inset:0;z-index:50;display:none;flex-direction:column;align-items:center;justify-content:space-between;background:rgba(5,5,10,.96);padding:calc(24px + env(safe-area-inset-top)) 20px calc(28px + env(safe-area-inset-bottom))}
  #jov.show{display:flex}
  #jtitle{font-size:20px;font-weight:700;letter-spacing:-.3px}
  #jorb{width:170px;height:170px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#d6caff,#7c5cff 45%,#3b1d99);box-shadow:0 0 60px rgba(124,92,255,.55);transition:transform .08s}
  #jorb.talk{box-shadow:0 0 90px rgba(192,75,255,.8)}
  #jst{color:#8c8ca6;font-size:15px;text-align:center;min-height:22px;padding:0 10px}
  #jov .jrow{display:flex;gap:12px}
  #jov button{padding:13px 22px;border-radius:16px}
  #jov input{max-width:320px}`;
  document.head.appendChild(css);

  const ov = document.createElement('div'); ov.id = 'jov';
  ov.innerHTML = `<div id="jtitle">Jarvis</div><div><div id="jorb"></div></div>
    <div><div id="jst"></div><div class="jrow" style="margin-top:18px;justify-content:center">
    <button id="jgo" class="pri">Konuş</button><button id="jkey" class="ghost">Anahtar</button><button id="jx">Kapat</button></div></div>`;
  document.body.appendChild(ov);
  const $ = id => document.getElementById(id), st = t => $('jst').textContent = t;

  const btn = document.createElement('button');
  btn.id = 'jbtn'; btn.title = 'Jarvis'; btn.setAttribute('aria-label','Jarvis'); btn.textContent = 'J';
  const hd = document.querySelector('header'); hd.insertBefore(btn, document.getElementById('bAdd'));
  btn.onclick = () => ov.classList.add('show');

  let ws, ctx, stream, node, playT = 0, srcs = [], live = false;

  function b64(buf){ let s=''; const u=new Uint8Array(buf); for(let i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000)); return btoa(s); }
  function unb64(s){ const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u.buffer; }

  function play(data){
    const i16 = new Int16Array(data), f = new Float32Array(i16.length);
    for (let i=0;i<i16.length;i++) f[i] = i16[i]/32768;
    const b = ctx.createBuffer(1, f.length, 24000); b.copyToChannel(f,0);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination);
    playT = Math.max(playT, ctx.currentTime + .03); s.start(playT); playT += b.duration;
    srcs.push(s); s.onended = () => { srcs = srcs.filter(x=>x!==s); if(!srcs.length) $('jorb').classList.remove('talk'); };
    $('jorb').classList.add('talk');
  }
  function stopPlay(){ srcs.forEach(s=>{try{s.stop()}catch(e){}}); srcs=[]; playT=0; $('jorb').classList.remove('talk'); }

  async function start(){
    let key = LS.get('jarvisKey');
    if (!key){ key = prompt('Jarvis anahtarı (Vercel\'deki JARVIS_SECRET):'); if(!key) return; LS.set('jarvisKey', key.trim()); key = key.trim(); }
    $('jgo').disabled = true; st('Bağlanıyor...');
    try{
      ctx = new (window.AudioContext||window.webkitAudioContext)(); await ctx.resume();
      stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      const r = await fetch('/api/jarvis-token', {method:'POST', headers:{'x-jarvis-key':key}});
      const j = await r.json();
      if (!r.ok){ if (r.status===401) LS.set('jarvisKey',''); throw new Error(j.error||r.status); }
      const url = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=' + encodeURIComponent(j.token);
      ws = new WebSocket(url); ws.binaryType = 'blob';
      ws.onopen = () => ws.send(JSON.stringify({setup:{model:'models/'+j.model.replace(/^models\//,'')}}));
      ws.onmessage = async ev => {
        let m; try{ m = JSON.parse(typeof ev.data==='string' ? ev.data : await ev.data.text()); }catch(e){ return; }
        if (m.setupComplete){ live = true; mic(); st('Dinliyorum. Konuşabilirsin.'); $('jgo').textContent='Bitir'; $('jgo').disabled=false; }
        const sc = m.serverContent; if(!sc) return;
        if (sc.interrupted) stopPlay();
        (sc.modelTurn && sc.modelTurn.parts || []).forEach(p => { if (p.inlineData && p.inlineData.data) play(unb64(p.inlineData.data)); });
      };
      ws.onerror = () => st('Bağlantı hatası.');
      ws.onclose = e => { if (live) st('Bağlantı kapandı.' + (e.reason ? ' ' + e.reason : '')); stop(true); };
    }catch(e){ st('Hata: ' + (e.message||e)); stop(true); }
  }

  async function mic(){
    const code = `class P extends AudioWorkletProcessor{process(i){const c=i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('p',P)`;
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code],{type:'application/javascript'})));
    const src = ctx.createMediaStreamSource(stream); node = new AudioWorkletNode(ctx,'p'); src.connect(node);
    const ratio = ctx.sampleRate/16000; let buf = [];
    node.port.onmessage = e => {
      if (!live || !ws || ws.readyState!==1) return;
      const x = e.data, n = Math.floor(x.length/ratio), o = new Int16Array(n);
      for (let i=0;i<n;i++){ const v = Math.max(-1,Math.min(1,x[Math.floor(i*ratio)])); o[i] = v<0 ? v*32768 : v*32767; }
      ws.send(JSON.stringify({realtimeInput:{audio:{data:b64(o.buffer),mimeType:'audio/pcm;rate=16000'}}}));
    };
  }

  function stop(keepMsg){
    live = false;
    try{ ws && ws.close(); }catch(e){} ws = null;
    try{ node && node.disconnect(); }catch(e){} node = null;
    try{ stream && stream.getTracks().forEach(t=>t.stop()); }catch(e){} stream = null;
    stopPlay(); try{ ctx && ctx.close(); }catch(e){} ctx = null;
    $('jgo').textContent = 'Konuş'; $('jgo').disabled = false;
    if (!keepMsg) st('');
  }

  $('jgo').onclick = () => live ? stop() : start();
  $('jx').onclick = () => { stop(); ov.classList.remove('show'); };
  $('jkey').onclick = () => { const k = prompt('Jarvis anahtarı:', ''); if (k !== null) LS.set('jarvisKey', k.trim()); };
})();
