"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("game"), app = $("app"), code = $("code");
  const mobile = navigator.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const commands = [], axes = [0,0,0,0,0,0];
  let scene="loading", stage=11, screen="loading", preview=false, error="", stick, look;
  const action = value => commands.push(value);
  function panel(name) {
    screen = name;
    for (const item of document.querySelectorAll(".screen")) item.hidden = item.id !== name;
    $("panel").hidden = !name;
    $("preview").hidden = !preview && (name !== "menu" || stage < 6);
    $("preview").querySelector("span").textContent = preview ? "Back to menu" : "Preview room";
    app.classList.toggle("live", !name || name==="overlay");
    $("error").hidden = !error;
    $("error").textContent = error;
  }
  function home() {
    preview = false;
    $("split").hidden = mobile;
    $("cancel").disabled = false;
    panel("menu");
  }
  function togglePreview(on) {
    if (scene !== "menu" || stage < 6 || screen==="lobby" || preview===on) return;
    preview=on;
    action(on?"preview":"back");
    panel(on?"":"menu");
  }
  function launch(type) {
    error="";
    action(type);
    panel("");
    canvas.focus();
  }
  const room = createRoom({
    code(id) {
      code.value=id;
      $("copy").disabled=false;
      $("status").textContent="Share this code privately with your partner. Keep this tab open.";
    },
    ready(hosting) {
      $("status").textContent=hosting?"Red has joined. Ready to play!":"Connected. Waiting for Blue to start.";
      $("start").hidden=!hosting;
      $("copy").hidden=true;
      $("submit").hidden=true;
      code.readOnly=true;
    },
    play: host => launch(host?"host":"guest"),
    data(message,frame,fast) {
      if(stats)stats.arrival(frame,fast);
      // Only the final full state in a burst can be drawn. Keep one-shot
      // sounds, and never collapse input edges, local actions or round changes.
      const i=commands.length-1;
      if(frame.controller && commands[i]?.startsWith("{")){
        const prior=JSON.parse(commands[i]);
        if(prior.controller && prior.round===frame.round && prior.stage===frame.stage &&
            prior.paused===frame.paused && prior.won===frame.won){
          frame.sounds|=prior.sounds;
          commands[i]=JSON.stringify(frame);
          return;
        }
      }
      if (commands.length>100) {
        commands.length=0;
        error="The game fell behind. Try a new room.";
        room.clear();
        action("leave");
      } else action(message);
    },
    failed(message, playing) {
      error=message;
      if (playing || scene !== "menu") action("leave");
      if (scene==="menu") home();
    }
  });
  function lobby(hosting) {
    if (screen!=="menu") return;
    error="";
    panel("lobby");
    $("seat").textContent=hosting?"PLAYER 1 · BLUE":"PLAYER 2 · RED";
    $("roomTitle").textContent=hosting?"Your room code":"Enter room code";
    code.value="";
    code.readOnly=hosting;
    code.placeholder=hosting?"…":"ABCD2345";
    $("submit").hidden=hosting;
    $("submit").disabled=false;
    $("copy").hidden=!hosting;
    $("copy").disabled=true;
    $("copy").textContent="Copy code";
    $("start").hidden=true;
    $("status").textContent=hosting?"Creating a room…":"Use the eight characters on your host’s screen.";
    if (hosting) room.open(); else code.focus();
  }
  $("host").onclick=()=>lobby(true);
  $("join").onclick=()=>lobby(false);
  $("copy").onclick=async()=>{
    const value=code.value;
    try { await navigator.clipboard.writeText(value); $("copy").textContent="Copied!"; }
    catch { code.select(); $("copy").textContent="Select and copy"; }
  };
  $("connect").onsubmit=e=>{
    e.preventDefault();
    if (code.readOnly || $("submit").disabled) return;
    const id=code.value.toUpperCase().replace(/[\s-]/g,"");
    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(id)) {
      $("status").textContent="Enter eight letters or numbers. The code has no I, O, 0 or 1.";
      return;
    }
    code.value=id;
    code.readOnly=true;
    code.blur();
    $("submit").disabled=true;
    $("status").textContent="Connecting to Blue…";
    room.open(id);
  };
  $("cancel").onclick=()=>{ room.clear(); home(); };
  $("start").onclick=room.start;
  $("split").onclick=()=>launch("split");
  $("previous").onclick=()=>action("previous");
  $("next").onclick=()=>action("next");
  $("bonus").onclick=()=>{ if(stage>=6) action("switch"); };
  $("campaign").onclick=()=>{ if(stage<6) action("switch"); };
  $("preview").onclick=()=>togglePreview(!preview);
  $("pause").onclick=()=>{ action("pause");canvas.focus(); };
  $("resume").onclick=()=>action(scene==="won"?"advance":"pause");
  $("restart").onclick=()=>action("restart");
  $("leave").onclick=()=>action("leave");
  $("reload").onclick=()=>location.reload();
  const fullscreen=$("fullscreen");
  function fullscreenIcon() {
    const expanded=!!(document.fullscreenElement || document.webkitFullscreenElement);
    fullscreen.title=expanded?"Exit fullscreen":"Fullscreen";
    fullscreen.setAttribute("aria-label",fullscreen.title);
    fullscreen.querySelector("path").setAttribute("d",expanded?"M10 4v6H4M20 10h-6V4M4 14h6v6M14 20v-6h6":"M4 10V4h6M14 4h6v6M4 14v6h6M14 20h6v-6");
  }
  fullscreen.onclick=async()=>{
    try {
      if(document.fullscreenElement || document.webkitFullscreenElement)
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else {
        const enter=app.requestFullscreen || app.webkitRequestFullscreen;
        if(!enter) throw Error();
        await enter.call(app);
        if(mobile) try { await window.screen.orientation.lock("landscape"); } catch {}
      }
    } catch {
      alert("This browser limits fullscreen. Try adding Partnerz to your home screen or use the browser’s fullscreen command.");
    }
    if(scene==="play") canvas.focus();
  };
  document.addEventListener("fullscreenchange",fullscreenIcon);
  document.addEventListener("webkitfullscreenchange",fullscreenIcon);
  window.addEventListener("keydown", e=>{
    if (scene!=="menu" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (screen==="lobby") {
      if(e.code==="Escape") $("cancel").click();
      else if(e.code==="Enter" && !$("start").hidden) { e.preventDefault(); $("start").click(); }
      return;
    }
    if (e.code==="Space") {e.preventDefault();togglePreview(true);return;}
    if (e.repeat) return;
    if (e.code==="ArrowLeft" || e.code==="ArrowRight") {
      e.preventDefault();
      action(e.code==="ArrowLeft"?"previous":"next");
      return;
    }
    if(preview) return;
    if(e.code==="KeyH") lobby(true);
    if(e.code==="KeyJ") lobby(false);
    if(e.code==="KeyB") action("switch");
    if(e.code==="KeyS" && !mobile) launch("split");
  });
  window.addEventListener("keyup",e=>{if(e.code==="Space")togglePreview(false);});
  function clearInput() {
    axes.fill(0); stick=look=null;
    $("knob").style.transform="";
    $("sprint").setAttribute("aria-pressed","false");
    for (const b of document.querySelectorAll("#touch button")) b.classList.remove("down");
  }
  function report(state, level, chapter, seat) {
    scene=state; stage=level;
    app.classList.add("ready");
    const bonus=level<6, intro=level===11;
    $("number").textContent=intro?"LEVEL 0 · TUTORIAL":(bonus?"BONUS ":"LEVEL ")+(bonus?level+1:level-5)+" / "+(bonus?6:5);
    $("title").textContent=intro?"The Foundry":chapter.split(/\s{3,}/).pop().trim();
    $("campaign").setAttribute("aria-pressed",!bonus);
    $("bonus").setAttribute("aria-pressed",bonus);
    clearInput();
    $("pause").hidden=scene!=="play";
    $("touch").hidden=scene!=="play" || !mobile;
    if(scene==="menu") {
      if(!preview && screen!=="lobby") home();
      return;
    }
    preview=false;
    panel("");
    canvas.focus();
    if(mobile && (scene==="paused" || scene==="won")) {
      const won=scene==="won";
      $("headline").textContent=won?"Room cleared!":"Paused";
      $("summary").textContent=won && seat===2?"Waiting for Blue to continue.":chapter;
      $("resume").hidden=won && seat===2;
      $("resume").textContent=won?(level===10 || level===5?"New run":"Next level"):"Resume";
      $("restart").hidden=seat===2 || won;
      panel("overlay");
    }
    $("jump").textContent=level===9?"Recall":"Jump";
    $("use").textContent=level===9?"Pegs":"Use";
    $("sprint").hidden=level===9;
    $("jump").hidden=$("use").hidden=level===8;
  }
  // Optional local measurements for comparing the peer's send cadence
  // with the timing of arrivals. Device clocks need not be synchronized.
  function diagnostics(){
    const line=document.createElement("output");
    line.id="netStats";
    line.hidden=true;
    app.appendChild(line);
    let ticks=0, count=0, quick=0, last=0, stamp=0, worst=0, source=0, then=performance.now();
    setInterval(()=>{
      const now=performance.now(), seconds=(now-then)/1000;
      line.hidden=scene!=="play" || !last;
      const gap=last?Math.max(worst,now-last):0;
      line.textContent=Math.round(ticks/seconds)+" FPS · "+Math.round(count/seconds)+
        " updates/s · "+(quick?"Fast":"Reliable")+"\nMax gap · sent "+source+" ms · received "+Math.round(gap)+" ms";
      then=now;
      ticks=count=quick=worst=source=0;
    },1500);
    return {
      tick(){ticks++;},
      arrival(frame,fast){
        const t=performance.now();
        if(last)worst=Math.max(worst,t-last);
        if(stamp && frame.stamp)source=Math.max(source,frame.stamp-stamp);
        stamp=frame.stamp;
        last=t;
        count++;
        if(fast)quick++;
      },
      clear(){last=stamp=worst=source=ticks=count=quick=0;line.hidden=true;}
    };
  }
  const stats=new URLSearchParams(location.search).get("net")==="1"?diagnostics():null;
  window.partnerz = {
    mobile, show:report, send:room.send,
    poll(){const entry=commands.shift();if(!entry)stats?.tick();return entry;},
    read(i) {
      const value=axes[i];
      if(i===2) axes[i]&=12;
      if(i>=3) axes[i]=0;
      return value;
    },
    close(reason) {
      room.clear();
      stats?.clear();
      commands.length=0;
      if (reason) error=reason;
      clearInput();
    }
  };
  function pointerArea(element,start,move,end) {
    element.addEventListener("pointerdown",e=>{
      if(scene!=="play" || e.button!==0) return;
      e.preventDefault();
      if(start(e)!==false) element.setPointerCapture(e.pointerId);
    });
    element.addEventListener("pointermove",e=>{if(element.hasPointerCapture(e.pointerId)) move(e);});
    for(const event of ["pointerup","pointercancel","lostpointercapture"]) element.addEventListener(event,end);
  }
  function moveStick(e) {
    if(stick!==e.pointerId) return;
    const rect=$("stick").getBoundingClientRect(),radius=rect.width*.36;
    let x=e.clientX-rect.left-rect.width/2,y=e.clientY-rect.top-rect.height/2;
    const len=Math.hypot(x,y);
    if(len<radius*.15) x=y=0;
    const scale=Math.max(radius,len);
    axes[0]=x/scale; axes[1]=-y/scale;
    $("knob").style.transform="translate("+axes[0]*radius+"px,"+(-axes[1]*radius)+"px)";
  }
  pointerArea($("stick"),e=>{
    if(stick!=null)return false;
    stick=e.pointerId;moveStick(e);
  },moveStick,e=>{
    if(stick!==e.pointerId)return;
    stick=null; axes[0]=axes[1]=0;
    $("knob").style.transform="";
  });
  for (const [name,bits] of [["jump",1],["use",6],["sprint",8]]) {
    const button=$(name);
    let id;
    pointerArea(button,e=>{
      if(id!=null&&button.classList.contains("down"))return false;
      id=e.pointerId;
      if(bits===8) {
        axes[2]^=8;
        button.classList.toggle("down",!!(axes[2]&8));
        button.setAttribute("aria-pressed",!!(axes[2]&8));
        id=null;
      } else {
        axes[2]|=bits;
        button.classList.add("down");
      }
    },()=>{},e=>{
      if(e.pointerId!==id)return;
      id=null;
      if(bits===6) axes[2]&=~4;
      button.classList.remove("down");
    });
  }
  pointerArea(mobile?$("look"):canvas,e=>{
    if(look || stage===9 || stage===10)return false;
    look=e;
  },e=>{
    if(!look || look.pointerId!==e.pointerId)return;
    const gain=mobile?1.85:1;
    axes[3]+=(e.clientX-look.clientX)*gain;
    axes[4]+=(look.clientY-e.clientY)*gain;
    look=e;
  },e=>{if(look?.pointerId===e.pointerId)look=null;});
  canvas.addEventListener("wheel",e=>{
    if(scene==="play" && stage!==9 && stage!==10) { e.preventDefault(); axes[5]=-Math.sign(e.deltaY); }
  }, {passive:false});
  canvas.oncontextmenu=e=>e.preventDefault();
  function pauseIfActive() {
    if(scene==="play" && !commands.includes("pause")) action("pause");
  }
  function orient() {
    $("orient").hidden=!mobile || innerWidth>=innerHeight;
    if(!$("orient").hidden) pauseIfActive();
  }
  window.addEventListener("resize",orient);
  orient();
  window.addEventListener("blur",clearInput);
  document.addEventListener("visibilitychange",()=>{
    clearInput();
    if(document.hidden) pauseIfActive();
  });
  window.addEventListener("pagehide",room.clear);
  function fail(message) {
    if(scene!=="loading")return;
    $("loadtext").textContent=message;
    $("reload").hidden=false;
  }
  const script=document.createElement("script");
  const version="?v=1.1";
  script.src="Build/Web.loader.js"+version;
  script.onerror=()=>fail("The game files could not load. Please check your connection.");
  script.onload=()=>{
    const build="Build/Web.";
    createUnityInstance(canvas,{
      dataUrl:build+"data.unityweb"+version,frameworkUrl:build+"framework.js.unityweb"+version,codeUrl:build+"wasm.unityweb"+version,
      streamingAssetsUrl:"StreamingAssets",companyName:"Partnerz",productName:"Partnerz",productVersion:"1.0",
      devicePixelRatio: Math.min(devicePixelRatio,mobile?1.25:1.5),
      showBanner:(msg,type)=>{if(type==="error")fail("The game needs WebGL 2 and an up-to-date browser.");console.warn(msg);}
    }, fraction=>{
      $("loading").querySelector("progress").value=fraction;
      $("loadtext").textContent=fraction>=.9?"Preparing the room…":Math.round(fraction*100)+"% loaded";
    }).then(()=>{
      if(scene==="loading") setTimeout(()=>fail("Couldn’t open the room. Close other tabs and try again."),30000);
    }).catch(err=>{console.error(err);fail("Couldn’t start Partnerz. Try a browser with WebGL 2 enabled.");});
  };
  document.body.append(script);
})();
