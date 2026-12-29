"use strict";
// The short code is generated locally. Trystero uses the room password
// to protect WebRTC introductions across several public MQTT brokers.
// Once paired, only the selected peer exchanges inputs and room state.
function createRoom(events) {
  const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n&31]).join("");
  let room, channel, partner, hosting, started, connected, heartbeat, deadline, lastSeen, pending;
  let motion, sent, newest, lastFast, fastAck, lastProbe, checkpoint, previousRound, paused, won;
  const clock=()=>performance.now();
  function clear() {
    const old=room;
    room=channel=partner=null;
    const stream=motion;
    motion=null;
    if(stream)stream.close();
    sent=newest=0;
    lastFast=fastAck=lastProbe=checkpoint=-Infinity;
    previousRound=paused=won=undefined;
    clearTimeout(deadline);
    clearInterval(heartbeat);
    connected=started=false;
    pending=0;
    old?.leave().catch(()=>{});
  }
  function fail(reason) {
    const playing=started;
    clear();
    events.failed(reason,playing);
  }
  function write(data,target=partner) {
    if(!room || !target)return;
    const current=room;
    if(++pending>160)return fail("Connection too slow. Try another network.");
    channel.send(data,{target}).catch(()=>{
      if(current===room)fail("Partner disconnected.");
    }).finally(()=>{if(current===room)pending--});
  }
  // The reliable channel still carries every input and control event.
  // A negotiated, unordered channel lets a fresh world snapshot pass a
  // missing older one. The two endpoints opt in without a new SDP exchange.
  function openMotion() {
    try {
      const pc=room.getPeers()[partner]?.connection;
      if(!pc)return;
      const stream=motion=pc.createDataChannel("partnerz-state",{
        id:42,negotiated:true,ordered:false,maxRetransmits:0
      });
      stream.onmessage=e=>{
        if(stream!==motion || hosting || !started)return;
        if(e.data==="probe"){lastFast=clock();return;}
        if(typeof e.data==="string" && e.data.startsWith("{"))
          message(e.data,{peerId:partner},true);
      };
      stream.onclose=stream.onerror=()=>{
        if(motion!==stream)return;
        motion=null;
        lastFast=fastAck=-Infinity;
      };
    } catch { motion=null; }
  }
  function quick(payload) {
    if(motion?.readyState!=="open")return false;
    // Never fill the SCTP send queue with replaceable states.
    if(motion.bufferedAmount>8192)return true;
    try {motion.send(payload);return true;} catch {return false;}
  }
  function send(data) {
    if(!started)return;
    const t=clock(), frame=JSON.parse(data);
    frame.stamp=Math.round(t);
    if(!hosting){
      // Confirm actual delivery, not just the local channel's readyState.
      frame.fast=t-lastFast<650;
      write(JSON.stringify(frame));
      return;
    }
    frame.seq=++sent;
    const payload=JSON.stringify(frame);
    const critical=frame.round!==previousRound || frame.paused!==paused ||
      frame.won!==won || !!frame.sounds;
    previousRound=frame.round;
    paused=frame.paused;
    won=frame.won;
    if(t-fastAck<650 && !critical && t-checkpoint<500 && quick(payload))return;
    if(t-lastProbe>350){lastProbe=t;quick("probe");}
    checkpoint=t;
    write(payload);
  }
  function message(data,{peerId},fast=false) {
    if(partner && partner!==peerId)return;
    if(typeof data!=="string" || data.length>8192)return fail("Invalid room data.");
    lastSeen=performance.now();
    if(!connected && data===(hosting?"join-4":"ready-4")) {
      partner=peerId;
      connected=true;
      clearTimeout(deadline);
      if(hosting)write("ready-4");
      openMotion();
      events.ready(hosting);
      heartbeat=setInterval(()=>{
        if(performance.now()-lastSeen>35000) fail("Partner timed out. Keep both game tabs active.");
        else write("ping");
      },3000);
    } else if(!connected || data==="ping")return;
    else if(!hosting && !started && data==="start") {
      started=true;
      events.play(false);
    } else if(started && data.startsWith("{")) {
      // Only bounded snapshots and inputs enter the Unity action queue.
      try {
        const obj=JSON.parse(data);
        if(!Number.isInteger(obj.round) ||
            (hosting ? !obj.controls?.Move : !obj.mover?.position || !obj.controller?.position ||
            !Number.isInteger(obj.stage) || obj.stage<0 || obj.stage>11 ||
            (obj.stage>=6 && obj.stage<=10 && typeof obj.trial!=="string"))) throw Error();
        if(hosting){
          if(obj.fast===true)fastAck=clock();
          else fastAck=-Infinity;
        }else if(Number.isSafeInteger(obj.seq)){
          if(fast)lastFast=clock();
          if(obj.seq<=newest)return;
          newest=obj.seq;
        }
        events.data(data,obj,fast);
      } catch {fail("Incompatible game data. Refresh both browsers.");}
    } else fail("Room versions differ. Refresh both browsers.");
  }
  function open(code="") {
    clear();
    hosting=!code;
    if(!window.RTCPeerConnection || !window.joinPartnerzRoom || !crypto.subtle)
      return fail("Please use an up-to-date browser with WebRTC and HTTPS.");
    const id=hosting?newCode():code;
    try {
      const current=room=joinPartnerzRoom({
        appId:"io.github.thedarklegend-1313.partnerz.v4",
        password:id,maxUsers:2,maxReceiveBytes:16384
      },"game-"+id);
      channel=current.makeAction("play");
      channel.onMessage((data,from)=>{if(room===current)message(data,from)});
      current.onPeerJoin(({peerId})=>{
        if(room===current && !hosting && !partner)write("join-4",peerId);
      });
      current.onPeerLeave(({peerId})=>{
        if(room===current && partner===peerId)fail("Partner left the room.");
      });
      current.onError(err=>{
        if(room!==current || connected)return;
        if(err.code==="room-full")fail("This room already has two players.");
        if(err.code==="identity-failed")fail("Couldn’t initialize online play in this browser.");
      });
      if(hosting)events.code(id);
      else deadline=setTimeout(()=>fail("Couldn’t reach the host. Check the code or try another network."),35000);
    } catch(e) {
      console.error(e);
      fail("Couldn’t open online play. Please refresh and try again.");
    }
  }
  return {
    open,clear,
    start(){
      if(!hosting || !connected || started)return;
      write("start");
      started=true;
      events.play(true);
    },
    send
  };
}
