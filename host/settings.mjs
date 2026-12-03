// DeviceSettings actions ported from T3 Code's DeviceActions.ts.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
const iosSizes={small:'small',default:'large',large:'extra-extra-large','extra-large':'accessibility-large'};
const androidSizes={small:'0.85',default:'1.0',large:'1.15','extra-large':'1.3'};
const gravity={portrait:'0:9.81:0',landscape_left:'9.81:0:0',portrait_upside_down:'0:-9.81:0',landscape_right:'-9.81:0:0'};
const next={portrait:'landscape_right',landscape_left:'portrait',portrait_upside_down:'landscape_left',landscape_right:'portrait_upside_down'};
const findPreset=(map,v)=>Object.keys(map).find(k=>map[k]===v) || 'default';
export async function deviceSettings(d,body,env){
  const run=async(cmd,args)=>(await exec(cmd,args,{env,timeout:12000,maxBuffer:128*1024})).stdout.trim();
  const ui=(...args)=>run('xcrun',['simctl','ui',d.id,...args]);
  const adb=(...args)=>run('adb',['-s',d.id,...args]);
  const shell=(...args)=>adb('shell',...args);
  const ios=d.platform==='ios', kind=body.setting, value=body.value;
  if(!ios && !/^emulator-\d+$/.test(d.id))throw Error('Select a running Android emulator.');
  if(kind==='appearance' && ['dark','light'].includes(value)){
    if(ios) await ui('appearance',value); else await shell('cmd','uimode','night',value==='dark'?'yes':'no');
  }else if(kind==='textSize' && Object.hasOwn(iosSizes,value)){
    if(ios) await ui('content_size',iosSizes[value]); else await shell('settings','put','system','font_scale',androidSizes[value]);
  }else if(kind==='contrast' && ios && typeof value==='boolean'){
    await ui('increase_contrast',value?'enabled':'disabled');
  }else if(kind==='motion' && !ios && typeof value==='boolean'){
    for(const key of ['window_animation_scale','transition_animation_scale','animator_duration_scale'])
      await shell('settings','put','global',key,value?'0':'1');
  }else if(kind==='orientation' && !ios && Object.hasOwn(gravity,value)){
    const wm=await shell('wm','size'), sizes=[...wm.matchAll(/(\d+)x(\d+)/g)], size=sizes.at(-1);
    const naturalLandscape=size && Number(size[1])>Number(size[2]);
    await shell('settings','put','system','accelerometer_rotation','1');
    await shell('cmd','window','user-rotation','free');
    await adb('emu','sensor','set','acceleration',gravity[naturalLandscape?next[value]:value]);
  }else if(kind!=='detail')throw Error('Unsupported device setting.');
  if(ios){
    const [appearance,size,contrast]=await Promise.all([ui('appearance'),ui('content_size'),ui('increase_contrast').catch(()=>null)]);
    return {appearance,textSize:findPreset(iosSizes,size),contrast:contrast==='enabled'};
  }
  const [night,size,anim]=await Promise.all([shell('cmd','uimode','night'),shell('settings','get','system','font_scale'),shell('settings','get','global','animator_duration_scale')]);
  return {appearance:night.includes('yes')?'dark':'light',textSize:findPreset(androidSizes,size),motion:parseFloat(anim)===0};
}
