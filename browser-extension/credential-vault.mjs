/* Extension-origin credential vault. The AES key is nonextractable and never goes
   into chrome.storage; ciphertext is bound to the exact endpoint + generation. */
const DB='studio-companion-credential-v1',STORE='keys',KEY_ID='persistent';
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const aad=(endpoint,generation)=>new TextEncoder().encode(endpoint+'\0'+generation);
function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE)};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Credential vault unavailable'));r.onblocked=()=>reject(Error('Credential vault blocked'))})}
async function transaction(mode,action){const db=await openDb();try{return await new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),r=action(t.objectStore(STORE));let value;r.onsuccess=()=>{value=r.result};r.onerror=()=>reject(Error('Credential vault access failed'));t.oncomplete=()=>resolve(value);t.onerror=t.onabort=()=>reject(Error('Credential vault transaction failed'))})}finally{db.close()}}
async function localKey(create){let key=await transaction('readonly',s=>s.get(KEY_ID));if(key||!create)return key;key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await transaction('readwrite',s=>s.put(key,KEY_ID));return key}
export async function sealCredential(credential,key){
 if(!key||key.extractable||!credential||!/^[a-f0-9]{64}$/.test(credential.key))throw Error('Invalid scoped credential');
 const iv=crypto.getRandomValues(new Uint8Array(12)),body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(credential.endpoint,credential.generation)},key,new TextEncoder().encode(credential.key));
 return {version:1,endpoint:credential.endpoint,generation:credential.generation,iv:encode(iv),ciphertext:encode(body)};
}
export async function unsealCredential(record,key){
 if(!record||record.version!==1||!key||key.extractable||typeof record.iv!=='string'||typeof record.ciphertext!=='string'||record.iv.length>32||record.ciphertext.length>256)throw Error('Invalid encrypted credential');
 const iv=decode(record.iv);if(iv.length!==12)throw Error('Invalid IV');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad(record.endpoint,record.generation)},key,decode(record.ciphertext));const value=new TextDecoder().decode(plain);if(!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid scoped credential');return {endpoint:record.endpoint,generation:record.generation,key:value}
}
export async function encryptCredential(credential){return sealCredential(credential,await localKey(true))}
export async function decryptCredential(record){return unsealCredential(record,await localKey(false))}
export async function clearCredentialKey(){try{await transaction('readwrite',s=>s.delete(KEY_ID))}catch{}}
