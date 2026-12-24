const TAG=new TextEncoder().encode('Scheduler backup v1');
const HEAD=TAG.length+44;
export const ROUNDS=600000;
export const LIMIT=24*1024*1024;

export function sealed(bytes){return bytes.length>HEAD&&TAG.every((x,i)=>bytes[i]===x);}
export function checkSecret(secret){
  if(typeof secret!=='string'||secret.length<12||secret.length>512)throw new Error('Use a passphrase of at least 12 characters.');
}
export async function deriveKey(secret,salt=crypto.getRandomValues(new Uint8Array(16))) {
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ROUNDS},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  return {key,salt};
}
export async function seal(json,{key,salt}) {
  const nonce=crypto.getRandomValues(new Uint8Array(12));
  const out=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:TAG,tagLength:128},key,new TextEncoder().encode(json)));
  const body=out.length-16,bytes=new Uint8Array(HEAD+body);
  bytes.set(TAG);bytes.set(salt,TAG.length);bytes.set(nonce,TAG.length+16);
  bytes.set(out.subarray(body),TAG.length+28);bytes.set(out.subarray(0,body),HEAD);
  return bytes;
}
export const saltOf=bytes=>bytes.slice(TAG.length,TAG.length+16);
export async function open(bytes,{key}) {
  const cipher=new Uint8Array(bytes.length-TAG.length-28);
  cipher.set(bytes.subarray(HEAD));cipher.set(bytes.subarray(TAG.length+28,HEAD),bytes.length-HEAD);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(TAG.length+16,TAG.length+28),additionalData:TAG,tagLength:128},key,cipher);
  return new TextDecoder('utf-8',{fatal:true}).decode(plain);
}
