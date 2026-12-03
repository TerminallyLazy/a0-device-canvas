import {createStore} from "/js/AlpineStore.js";
import {callJsonApi,fetchApi} from "/js/api.js";
import {createNamespacedClient} from "/js/websocket.js";
import {getContext} from "/index.js";
import {Screen} from "/plugins/device_canvas/webui/video.js";

import {FloatingPreview,previewPreference,rememberPreview} from "/plugins/device_canvas/webui/floating.js";

import {startPairing, stopWaiting} from "/plugins/device_canvas/webui/pairing.js";

const mini=new FloatingPreview();
let panelRevision=0;
let accessRefreshAt=0, accessPending=false;
const ws=createNamespacedClient("/ws");
ws.addHandlers(["plugins/device_canvas/ws_devices"]);
let textFrames=false;
let screen, view="", subscribed="", interval, syncBusy=false, connectPending=false, epoch=0, retryAt=0;
let pointer=null, pointerPosition=null, phone=null, phoneLoad=null;
function dropPhone(){phone?.dispose();phone=null;}
async function paintPhone(){
  if(store.floating)return;
  if(!store.phoneMode || !store.current || !screen || !store.live){dropPhone();return;}
  if(phone){phone.frame(store.orientation);return;}
  if(phoneLoad)return;
  const captured=epoch;
  phoneLoad=import("/plugins/device_canvas/webui/phone.js");
  try{
    const {mountPhone}=await phoneLoad;
    if(captured!==epoch || store.floating || !store.phoneMode || !screen)return;
    const canvas=screen.canvas.closest(".dc-stage")?.querySelector("[data-device-phone]");
    if(!canvas)return;
    const unavailable=()=>{store.phoneMode=false;dropPhone();store.error="3D requires WebGL 2. Flat view is available.";};
    phone=mountPhone(canvas,screen.canvas,store.current.device,data=>store.send(data),unavailable);
    phone.frame(store.orientation);
  } catch(e){store.phoneMode=false;store.error="3D viewer: "+e.message;}
  finally{phoneLoad=null;}
}
function chat() { return getContext() || globalThis.Alpine?.store("chats")?.selected || ""; }
async function api(action,body={}) {
  const r=await callJsonApi("/api/plugins/device_canvas/devices",{chat:chat(),action,...body});
  if(r?.error) throw Error(r.error);
  return r;
}
function decodeFrame(encoded) {
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(encoded);
  const raw=atob(encoded), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function cancelView() {
  const old=view;
  view=""; subscribed=""; pointer=null; pointerPosition=null; epoch++;
  if(old && ws.isConnected()) ws.emit("devices_unsubscribe",{view:old}).catch(()=>{});
  dropPhone();
  if(screen) {
    screen.reset();
    const canvas=screen.canvas;
    canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);
    screen=null;
  }
  store.inputReady=false; store.live=false;
}
function failed(message) {
  cancelView();
  store.error=message;
  retryAt=Date.now()+3000;
}
function currentCanvas() {
  if(mini.host)return mini.stage.querySelector("[data-device-frame]");
  return [...document.querySelectorAll("[data-device-frame]")].find(c=>c.isConnected && c.getBoundingClientRect().width>0);
}
async function subscribe() {
  const canvas=currentCanvas();
  if(store.catalogMode || !canvas || !store.current || !store.visible || document.hidden || connectPending || Date.now()<retryAt) return;
  if(view && subscribed===store.current.handle) return;
  cancelView();
  const id=crypto.randomUUID(), gen=epoch;
  connectPending=true; view=id; subscribed=store.current.handle;
  screen=new Screen(canvas,failed,(width,height)=>{
    if(view!==id)return;
    if(!store.live)store.error="";
    store.frameAspect=width/height;store.live=true;
    if(mini.host && mini.aspect!==store.displayAspect())mini.layout(store.displayAspect());
    void paintPhone();
  });
  try {
    const r=await ws.request("devices_subscribe",{chat:chat(),handle:subscribed,view:id,text_frames:textFrames},{timeoutMs:15000});
    const reply=r.results?.find(x=>x.ok);
    if(!reply || reply.data?.error) throw Error(reply?.data?.error || "Device subscription failed.");
  } catch(e) { if(epoch===gen) failed(e.message); }
  finally {connectPending=false;}
}
let signalBusy=false;
async function followAgent(){
  const owner=chat();
  if(!owner || signalBusy || document.hidden)return;
  signalBusy=true;
  try {
    const state=await api("status"), event=state.focus;
    if(chat()!==owner || !state.current)return;
    const preference=previewPreference(owner);
    if(!store.visible && preference.mode==="mini" && preference.handle===state.current.handle)
      await presentMini(owner,state);
    if(!state.allowed || !event || Date.now()/1000-event.at>75 || owner!==chat())return;
    const key="devices-focus-"+owner;
    if(sessionStorage.getItem(key)===event.id)return;
    if(preference.mode==="dismissed" && preference.handle===state.current.handle && !store.visible){
      sessionStorage.setItem(key,event.id);
      return;
    }
    const canvas=globalThis.Alpine.store("rightCanvas");
    const closed=!canvas.isDetached && (!canvas.isOpen || (!canvas.isOverlayMode && canvas.width===0));
    if(!store.floating && closed){
      if(!await presentMini(owner,state))return;
    }else if(!store.floating && !canvas.isSurfaceVisible("devices")){
      if(!await canvas.openFromRail("devices"))return;
    }
    if(owner!==chat())return;
    sessionStorage.setItem(key,event.id);
    store.catalogMode=false;
    await sync();
  }catch{/* During startup the selected chat can disappear before the first poll. */}
  finally{signalBusy=false;}
}
async function presentMini(owner,state) {
  if(owner!==chat())return false;
  if(store.chatId!==owner || store.current?.handle!==state.current.handle)cancelView();
  store.chatId=owner;
  store.current=state.current;
  store.allowed=state.allowed;
  store.catalogMode=false;
  if(!store.mountMini())return false;
  await store.show();
  return true;
}
setInterval(followAgent,1900);
async function sync() {
  if(!store.visible || document.hidden || syncBusy || store.busy) return;
  if(store.setup && !store.pairPhase && Date.now()>=accessRefreshAt)void store.refreshHostAccess();
  if(!chat()) {cancelView();store.current=null;return;}
  syncBusy=true;
  const started=chat();
  try {
    const state=await api("status");
    if(started!==chat() || !store.visible) return;
    const old=store.current;
    store.current=state.current; store.allowed=state.allowed;
    if(old?.handle!==state.current?.handle) {cancelView();store.catalogMode=false;store.menu="";if(state.current) void store.setting("detail");}
    if(store.floating && !state.current){store.dismissMini();return;}
    if(store.floating && old?.handle!==state.current?.handle)rememberPreview(started,{mode:"mini",handle:state.current.handle});
    if(state.current) { store.selected=JSON.stringify([state.current.device.platform,state.current.device.id]); await subscribe(); }
  } catch(e) { store.error=e.message; }
  finally {syncBusy=false;}
}
const model={
  visible:false,panelVisible:false,floating:false,current:null,catalogMode:false,phoneMode:false,menu:"",detail:{},captureBusy:false,frameAspect:.465,allowed:false,inputReady:false,live:false,devices:[],warnings:[],hostAgent:false,
  busy:false,error:"",selected:"",setup:false,host:"host.docker.internal",port:5094,hostKey:"",clientKey:"",
  pairPhase:"",pairIssue:"",setupCommand:"",showCommand:false,connector:null,launcherHint:"",manualPair:false,listenAddress:"127.0.0.1",enableHostAgent:true,savedHost:"",pairNotice:"",
  app:"",url:"",launching:false,orientation:"portrait",chatId:"",
  async show() {
    if(this.visible) return;
    this.visible=true; this.chatId=chat(); this.error="";
    clearInterval(interval);interval=setInterval(sync,1100);
    await this.loadSetup(); await sync();
    if(!this.setup && chat()){
      await this.refresh();
      if(this.visible && !this.current && !this.devices.length && /SSH pairing failed|paired device host is unavailable/i.test(this.error)){
        this.openSetup();
        this.pairIssue="The saved companion is offline. Start it from this page to reconnect.";
      }
    }
  },
  hide() {
    stopWaiting(this);this.restoreStage();this.visible=false;clearInterval(interval);cancelView();
  },
  watchPanel(canvas,selectedChat) {
    const anyVisible=canvas.isDetached || (canvas.isOpen && (canvas.isOverlayMode || canvas.width>0));
    const isVisible=anyVisible && canvas.isSurfaceVisible("devices");
    const revision=++panelRevision;
    queueMicrotask(()=>{if(revision===panelRevision)this.visibility(isVisible,selectedChat||chat(),anyVisible);});
  },
  visibility(isVisible,owner,anyVisible) {
    const changedChat=this.chatId!==owner;
    if(changedChat) {
      this.hide();this.current=null;this.menu="";this.catalogMode=false;this.chatId=owner;
    }
    const wasPanel=this.panelVisible;
    this.panelVisible=isVisible;
    if(isVisible){
      if(this.floating)this.restoreStage();
      if(owner && previewPreference(owner).mode)rememberPreview(owner,{mode:"panel"});
      if(!this.visible)void this.show();
      return;
    }
    if(!changedChat && wasPanel && !anyVisible && this.current && !this.catalogMode && this.mountMini())return;
    if(this.visible && !this.floating)this.hide();
    if(changedChat && owner)void followAgent();
  },
  displayAspect() {
    const a=this.frameAspect||.465;
    return this.current?.device.platform==="ios" && a<=1 && this.orientation.startsWith("landscape") ? 1/a : a;
  },
  mountMini() {
    if(this.floating)return true;
    if(!this.current || !this.chatId || this.chatId!==chat())return false;
    const stage=document.querySelector('[data-surface-id="devices"] .dc-stage');
    if(!mini.mount(stage,this.chatId,this.displayAspect()))return false;
    stopWaiting(this);this.floating=true;this.menu="";this.setup=false;this.launching=false;
    phone?.suspend();
    rememberPreview(this.chatId,{mode:"mini",handle:this.current.handle});
    return true;
  },
  restoreStage() {
    if(!mini.host)return;
    mini.restore();this.floating=false;
    if(this.phoneMode)requestAnimationFrame(paintPhone);
  },
  dismissMini(returnFocus=false) {
    rememberPreview(this.chatId,{mode:"dismissed",handle:this.current?.handle});
    this.hide();
    if(returnFocus)document.querySelector('.right-canvas-rail-button[aria-label="Devices"]')?.focus({preventScroll:true});
  },
  async openMiniInPanel(expanded=false) {
    const canvas=globalThis.Alpine.store("rightCanvas");
    if(!expanded && canvas.width===0)canvas.setWidth(canvas.defaultWidth());
    const opened=expanded ? await canvas.openModalSurface("devices") : await canvas.openFromRail("devices");
    if(opened)requestAnimationFrame(()=>document.querySelector('[data-surface-id="devices"] .dc-device-back')?.focus({preventScroll:true}));
  },
  async floatOverChat() {
    this.menu="";
    await globalThis.Alpine.store("rightCanvas").close();
  },
  miniStart(event,dir){mini.start(event,dir);},
  miniMove(event){mini.move(event);},
  miniFinish(event){mini.finish(event);},
  miniKey(event,resize){mini.key(event,resize);},
  async loadSetup() {
    try{
      const r=await api("setup");this.clientKey=r.client_key;this.savedHost=r.profile.host||"";this.connector=r.connector;this.launcherHint=r.launcher_hint||"";
      if(r.profile.host) {
        this.host=r.profile.host;this.port=r.profile.port;this.hostKey=r.profile.host_key;
        this.enableHostAgent=r.profile.agent_preference ?? true;
      }
      else {this.setup=true;if(this.visible)void startPairing(this,"detect");}
    }catch(e){this.pairIssue=e.message;this.setup=true;}
  },
  async refreshHostAccess(){
    if(accessPending)return;
    const owner=chat();
    accessPending=true;accessRefreshAt=Date.now()+3500;
    try{
      const r=await api("host_access");
      if(owner===chat() && this.setup){this.connector=r.connector;this.launcherHint=r.launcher_hint||"";}
    }catch{if(owner===chat())this.connector=null;}
    finally{accessPending=false;}
  },
  async openFromSettings(project){
    const chats=globalThis.Alpine.store("chats");
    if(!chat() && !await chats.newChat(project||undefined))return;
    await globalThis.Alpine.store("rightCanvas").openModalSurface("devices");
  },
  openSetup(){
    this.manualPair=false;this.pairIssue="";this.error="";this.pairNotice="";this.setup=true;void this.refreshHostAccess();
  },
  leaveSetup(){
    stopWaiting(this);this.setup=false;this.pairIssue="";this.manualPair=false;
  },
  changePairMode(){
    stopWaiting(this);this.pairIssue="";this.manualPair=!this.manualPair;
  },
  startPairing(mode){return startPairing(this,mode);},
  cancelPairing(){stopWaiting(this);this.pairIssue="";},
  async reconnect(){
    try{
      const {profile}=await api("setup");
      if(profile.host)await this.pair(profile);
    }catch(e){this.pairIssue=e.message;}
  },
  async pair(profile){
    if(this.busy)return;
    const target=profile || {host:this.host.trim(),port:Number(this.port),host_key:this.hostKey.trim()};
    this.busy=true;this.pairIssue="";this.error="";
    try{
      await api("connect",target);
      this.savedHost=this.host=target.host;this.port=target.port;this.hostKey=target.host_key;
      this.leaveSetup();this.pairNotice="Connected to "+target.host;
    }catch(e){this.pairIssue=e.message;}
    finally{this.busy=false;}
    if(!this.setup && chat())await this.refresh();
  },
  async refresh(){
    this.busy=true;this.error="";
    try {const r=await api("list");this.devices=r.devices;this.warnings=r.warnings;this.hostAgent=r.agent;}
    catch(e){this.error=e.message;}
    finally{this.busy=false;}
  },
  async select(){
    if(!this.selected)return;
    const [platform,id]=JSON.parse(this.selected), owner=chat();
    this.error="";this.busy=true;
    try{const r=await api("open",{platform,id});if(chat()===owner) {this.current=r;this.catalogMode=false;this.menu="";this.orientation="portrait";cancelView();retryAt=0;void this.setting("detail");}}
    catch(e){this.error=e.message;}
    finally{this.busy=false;}
    await sync();
  },
  async close(shutdown=false){
    if(!this.current || (shutdown && !confirm("Shut down "+this.current.device.name+"?")))return;
    try{await api(shutdown?"shutdown":"close",{handle:this.current.handle});this.current=null;this.selected="";cancelView();}
    catch(e){this.error=e.message;}
  },
  async grant(allow){
    try{this.allowed=(await api("grant",{allow})).allowed;}
    catch(e){this.error=e.message;}
  },
  async launch(){
    try {await api("launch",{app:this.app.trim(),url:this.url.trim(),handle:this.current.handle});this.launching=false;}
    catch(e){this.error=e.message;}
  },
  async send(data){
    if(!view || !this.inputReady || this.chatId!==chat() || this.current?.handle!==subscribed) return;
    try {
      if(data.kind==="touch" && this.current?.device.platform==="ios" && this.frameAspect<=1){
        const {x,y}=data;
        if(this.orientation==="landscape_left")Object.assign(data,{x:y,y:1-x});
        if(this.orientation==="landscape_right")Object.assign(data,{x:1-y,y:x});
        if(this.orientation==="portrait_upside_down")Object.assign(data,{x:1-x,y:1-y});
      }
      const result=await ws.request("devices_input",{...data,view});
      const reply=result.results?.find(r=>r.ok);
      if(!reply || reply.data?.error) throw Error(reply?.data?.error || "Device input failed.");
    }catch(e){this.error=e.message;}
  },
  async openRow(item){
    this.selected=JSON.stringify([item.platform,item.id]);
    await this.select();
  },
  async listView(){
    this.catalogMode=true;this.menu="";cancelView();await this.refresh();
  },
  async stopRows(items){
    if(!items.length || !confirm(items.length===1?"Shut down "+items[0].name+"?":"Shut down "+items.length+" running devices on this host?"))return;
    let errors=[];
    this.busy=true;
    for(const d of items){
      try{await api("stop_target",{platform:d.platform,id:d.id});}
      catch(e){errors.push(d.name+": "+e.message);}
    }
    this.busy=false;await this.refresh();if(errors.length)this.error=errors.join(" · ");
  },
  sorted(platform){
    return this.devices.filter(d=>d.platform===platform).sort((a,b)=>Number(b.booted)-Number(a.booted)||a.name.localeCompare(b.name));
  },
  async setting(setting,value){
    const handle=this.current?.handle;if(!handle)return;
    try{const result=await api("setting",{handle,setting,value});if(this.current?.handle!==handle)return false;this.detail=result;return true;}
    catch(e){this.error=e.message;}
  },
  async saveImage(){
    this.captureBusy=true;
    try{
      const r=await fetchApi("/api/plugins/device_canvas/devices",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat:chat(),action:"screenshot",handle:this.current.handle})});
      if(!r.ok || !r.headers.get("content-type")?.startsWith("image/"))throw Error("The device could not capture a screenshot.");
      const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
      a.href=url;a.download="device-screen."+ (blob.type==="image/png"?"png":"jpg");a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    }catch(e){this.error=e.message;}finally{this.captureBusy=false;}
  },
  toggleMenu(name){this.menu=this.menu===name?"":name;},
  changeView(is3d){this.phoneMode=is3d;requestAnimationFrame(()=>paintPhone());},
  resetPose(){phone?.reset();},
  float(){this.menu="";return globalThis.Alpine.store("rightCanvas").toggleMode();},
  flatStyle(){
    const a=this.frameAspect||.465;
    const rotations={portrait:0,landscape_left:90,landscape_right:-90,portrait_upside_down:180};
    const angle=this.current?.device.platform==="ios" && a<=1 ? rotations[this.orientation]||0 : 0;
    const turn=Math.abs(angle)===90;
    return {width:turn?'min(100cqh, '+(100*a)+'cqw)':'min(100cqw, '+(100*a)+'cqh)',transform:angle?'rotate('+angle+'deg)':'none'};
  },
  rotate(){
    const turns=["portrait","landscape_left","portrait_upside_down","landscape_right"];
    const orientation=turns[(turns.indexOf(this.orientation)+1)%turns.length];
    if(this.current.device.platform==="ios") return this.send({kind:"rotate",orientation});
    this.setting("orientation",orientation)
      .then(changed=>{if(changed)this.orientation=orientation;}).catch(e=>{this.error=e.message;});
  },
  touch(event,phase) {
    const canvas=event.currentTarget;
    if(phase==="begin"){
      if(pointer!==null)return;
      pointer=event.pointerId;canvas.focus();canvas.setPointerCapture(pointer);
    }
    if(pointer!==event.pointerId)return;
    const box=canvas.getBoundingClientRect();
    const lost=event.type==="lostpointercapture" || event.type==="pointercancel";
    const clip=n=>Math.max(0,Math.min(1,n));
    if(!lost && box.width && box.height){
      pointerPosition={x:clip((event.clientX-box.left)/box.width),y:clip((event.clientY-box.top)/box.height)};
    }
    if(pointerPosition)void this.send({kind:"touch",phase,...pointerPosition});
    if(phase==="end"){pointer=null;pointerPosition=null;}
  },
  key(event,phase){
    if(!this.current || event.metaKey || event.ctrlKey || event.altKey)return;
    if(this.current.device.platform==="android"){
      if(phase!=="down")return;
      if(event.key.length===1)void this.send({kind:"text",text:event.key});
      else if(["Backspace","Enter"].includes(event.key))void this.send({kind:"key",usage:event.key==="Enter"?66:67});
      else return;
    }else{
      let usage={Enter:40,Escape:41,Backspace:42,Tab:43,Space:44,ArrowRight:79,ArrowLeft:80,ArrowDown:81,ArrowUp:82,ShiftLeft:225,ShiftRight:229}[event.code];
      if(/^Key[A-Z]$/.test(event.code)) usage=event.code.charCodeAt(3)-61;
      if(/^Digit[0-9]$/.test(event.code))usage=event.code==="Digit0"?39:29+Number(event.code.at(-1));
      if(!usage)return;
      void this.send({kind:"key",usage,phase});
    }
    event.preventDefault();
  }
};
export const store=createStore("deviceCanvas",model);
ws.on("devices_frame",async({data})=>{
  if(!data || data.view!==view || !screen)return;
  const id=view;
  try {
    if(data.packet?._placeholder) {
      textFrames=true;
      cancelView();
      await subscribe();
      return;
    }
    const bytes=typeof data.packet==="string" ? decodeFrame(data.packet) : data.packet;
    await screen.draw(data.format,bytes);
    if(id!==view)return;
    await ws.emit("devices_ack",{view:id,seq:data.seq});
  }catch(e){if(id===view)failed(e.message);}
});
ws.on("devices_state",({data})=>{
  if(!data || data.view!==view)return;
  if(data.error) return failed(data.error);
  if(data.input!==undefined)store.inputReady=data.input;
  if(data.orientation){store.orientation=data.orientation;if(mini.host)mini.layout(store.displayAspect());}
  if(data.reset)screen?.reset();
});
ws.onDisconnect(()=>{cancelView();});
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelView();else void sync();});
