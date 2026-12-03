// SEMU header and Annex B NAL detection adapted from T3 Code's stream.ts.
// Copyright 2026 T3 Tools Inc. See LICENSE-T3.
export function packetInfo(raw) {
  let bytes = new Uint8Array(raw), key = false;
  if (bytes.length > 16) {
    const meta = new DataView(bytes.buffer, bytes.byteOffset, 16);
    if (meta.getUint32(0) === 0x53454d55 && bytes[4] === 1) {
      key = !!(bytes[5] & 1);
      bytes = bytes.subarray(16);
    }
  }
  let codec;
  for (let i=0; i+4<bytes.length; i++) {
    if (bytes[i] || bytes[i+1] || bytes[i+2]!==1) continue;
    const nal=bytes[i+3]&31;
    if (nal===5) key=true;
    if (nal===7 && i+6<bytes.length) {
      codec="avc1."+Array.from(bytes.subarray(i+4,i+7),v=>v.toString(16).padStart(2,"0")).join("");
    }
  }
  return {bytes,key,codec};
}

export class Screen {
  constructor(canvas, failure, painted) {
    this.canvas=canvas;
    this.failure=failure;
    this.painted=painted;
    this.epoch=0;
  }
  paint(image,width,height) {
    if (this.canvas.width!==width || this.canvas.height!==height) {
      this.canvas.width=width;
      this.canvas.height=height;
    }
    this.canvas.getContext("2d").drawImage(image,0,0,width,height);
    this.painted(width,height);
  }
  async draw(format,raw) {
    if (format==="jpeg") {
      const generation=this.epoch;
      const image=await createImageBitmap(new Blob([raw],{type:"image/jpeg"}));
      if (generation===this.epoch) this.paint(image,image.width,image.height);
      image.close();
      return;
    }
    if (!globalThis.VideoDecoder) throw Error("Android video needs WebCodecs. Use localhost or HTTPS in a compatible browser.");
    const {bytes,key,codec}=packetInfo(raw);
    if (!this.decoder || (codec && codec!==this.codec)) {
      if (!key || !codec) return;
      this.reset();
      this.codec=codec;
      const generation=this.epoch;
      this.decoder=new VideoDecoder({output: frame=>{
        if(generation===this.epoch)this.paint(frame,frame.displayWidth,frame.displayHeight);
        frame.close();
      },error:e=>{if(generation===this.epoch)this.failure(e.message);}});
      this.decoder.configure({codec,optimizeForLatency:true});
    }
    this.decoder.decode(new EncodedVideoChunk({type:key?"key":"delta",timestamp:performance.now()*1000,data:bytes}));
    if(this.decoder.decodeQueueSize>4) await this.decoder.flush();
  }
  reset() {
    this.epoch++;
    if(this.decoder && this.decoder.state!=="closed") this.decoder.close();
    this.decoder=null;
    this.codec=null;
  }
}
