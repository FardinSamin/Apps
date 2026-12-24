const LIMITS={entries:4000,total:150*1024*1024,ratio:200};
const fail=why=>{throw new Error(why);};
export async function readZip(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}
  if(end<0)fail('This file is damaged.');
  const count=v.getUint16(end+10,true);let at=v.getUint32(end+16,true),total=0;
  if(count>LIMITS.entries||count===0xffff)fail('This file has too many parts.');
  const files=new Map(),text=new TextDecoder();
  for(let n=0;n<count;n++){
    if(at+46>bytes.length||v.getUint32(at,true)!==0x02014b50)fail('This file is damaged.');
    const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),packed=v.getUint32(at+20,true),size=v.getUint32(at+24,true);
    const nameLength=v.getUint16(at+28,true),start=v.getUint32(at+42,true),name=text.decode(bytes.subarray(at+46,at+46+nameLength));
    at+=46+nameLength+v.getUint16(at+30,true)+v.getUint16(at+32,true);
    if(flags&1)fail('This file is locked with a password.');
    total+=size;
    if(total>LIMITS.total||packed&&size>1e6&&size/packed>LIMITS.ratio)fail('This file unpacks to more than this app will open.');
    if(files.has(name))fail('This file is damaged.');
    files.set(name,{method,packed,size,start,crc});
  }
  return {
    names:[...files.keys()],
    has:name=>files.has(name),
    async bytes(name){
      const f=files.get(name);if(!f)return null;
      if(f.start+30>bytes.length||v.getUint32(f.start,true)!==0x04034b50)fail('This file is damaged.');
      const from=f.start+30+v.getUint16(f.start+26,true)+v.getUint16(f.start+28,true),raw=bytes.subarray(from,from+f.packed);
      if(raw.length!==f.packed)fail('This file is damaged.');
      let out=raw;
      if(f.method===8){
        const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts=[];let n=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>f.size)fail('size');parts.push(value);}}catch{fail('This file is damaged.');}
        out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}
      } else if(f.method!==0)fail('This file is packed in a way this app does not know.');
      if(out.length!==f.size||crc32(out)!==f.crc)fail('This file is damaged.');
      return out;
    },
    async text(name){const b=await this.bytes(name);return b&&new TextDecoder().decode(b);},
  };
}
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function writeZip(files) {
  const encoder=new TextEncoder(),parts=[],index=[];let at=0;
  for(const [name,data] of files){
    const n=encoder.encode(name),crc=crc32(data),head=new DataView(new ArrayBuffer(30));
    head.setUint32(0,0x04034b50,true);head.setUint16(4,20,true);head.setUint16(6,0x800,true);head.setUint16(12,33,true);
    head.setUint32(14,crc,true);head.setUint32(18,data.length,true);head.setUint32(22,data.length,true);head.setUint16(26,n.length,true);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(14,33,true);
    c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,n.length,true);c.setUint32(42,at,true);
    parts.push(new Uint8Array(head.buffer),n,data);index.push(new Uint8Array(c.buffer),n);at+=30+n.length+data.length;
  }
  const size=index.reduce((x,p)=>x+p.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,at,true);
  return new Blob([...parts,...index,new Uint8Array(e.buffer)],{type:'application/zip'});
}
