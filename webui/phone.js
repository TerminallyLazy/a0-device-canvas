// The upstream viewer builds the handset geometry from the screen aspect ratio.
// Screen hit testing and camera gestures use the same coordinate space.
import {createPhoneViewer,createPhoneInteraction,phoneWheelNavigation,resolveDeviceShape} from "./vendor/phone.js";

export function mountPhone(host,source,device,send,unavailable) {
  // T3 releases its WebGL context on disposal. Each mount needs a fresh canvas.
  const canvas=document.createElement("canvas");
  canvas.tabIndex=0;
  canvas.setAttribute("aria-label","Interactive 3D device");
  host.replaceChildren(canvas);
  const profile=resolveDeviceShape({platform:device.platform,name:device.name,portraitAspect:Math.min(source.width,source.height)/Math.max(source.width,source.height)});
  const viewer=createPhoneViewer({canvas,source,profile,onUnavailable:unavailable});
  const interaction=createPhoneInteraction({screenPoint:(p,captured)=>viewer.screenPoint(p.x,p.y,captured),
    touch:(phase,p)=>send({kind:"touch",phase,...p}),orbit:viewer.orbit,zoomBy:()=>{},onInteractionActive:viewer.setInteractionActive});
  const stop=new AbortController(), opts={signal:stop.signal};
  function point(e){const b=canvas.getBoundingClientRect();return {x:(e.clientX-b.left)/b.width,y:(e.clientY-b.top)/b.height};}
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==0 || !interaction.begin(e.pointerId,point(e),e.altKey))return;
    e.preventDefault();canvas.focus();canvas.setPointerCapture(e.pointerId);
  },opts);
  canvas.addEventListener("pointermove",e=>interaction.move(e.pointerId,point(e)),opts);
  for(const name of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(name,e=>interaction.end(e.pointerId),opts);
  canvas.addEventListener("dblclick",e=>{if(e.altKey || !viewer.screenPoint(point(e).x,point(e).y))viewer.resetPose();},opts);
  let wheelEnd,lastGeometry="";
  canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    const b=canvas.getBoundingClientRect();
    const nav=phoneWheelNavigation({deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,ctrlKey:e.ctrlKey,width:b.width,height:b.height});
    if(nav){interaction.navigate(nav);clearTimeout(wheelEnd);wheelEnd=setTimeout(()=>interaction.endWheel(),200);}
  },{...opts,passive:false});
  window.addEventListener("blur",()=>interaction.end(),opts);
  const resize=()=>{const b=canvas.getBoundingClientRect();if(b.width && b.height)viewer.resize(b.width,b.height,devicePixelRatio);};
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  return {suspend:()=>interaction.end(),reset:viewer.resetPose,frame(orientation){
    const geom=[source.width,source.height,orientation].join("/");
    if(geom!==lastGeometry){lastGeometry=geom;viewer.setScreen({width:source.width,height:source.height,orientation:orientation || "portrait"},profile);}
    viewer.frameUpdated();
  },dispose(){stop.abort();clearTimeout(wheelEnd);observer.disconnect();interaction.end();viewer.dispose();canvas.remove();}};
}
