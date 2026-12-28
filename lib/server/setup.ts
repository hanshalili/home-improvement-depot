import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { upsertOwner } from "./auth";
import { getDatabase } from "./db";
import { decryptPrivateData } from "./privacy";

/** Bootstrap/rotate an owner without silently abandoning an existing inquiry encryption key. */
export function configureOwner(): {email:string;credentialsPath:string;envPath:string} {
  const envPath=resolve(process.env.SETUP_ENV_PATH || ".env.local");
  if(existsSync(envPath))process.loadEnvFile(envPath);
  const email=process.env.ADMIN_EMAIL || "owner@preview.local";
  const password=process.env.ADMIN_PASSWORD || (process.env.ADMIN_PASSWORD_BASE64 ? Buffer.from(process.env.ADMIN_PASSWORD_BASE64,"base64").toString("utf8") : randomBytes(24).toString("base64url"));
  const oldKey=process.env.DATA_ENCRYPTION_KEY;
  const localKeyPath=resolve(process.env.LOCAL_KEY_PATH || ".local/data-key");
  let encryptionKey=oldKey;
  if(!encryptionKey&&existsSync(localKeyPath))encryptionKey=readFileSync(localKeyPath).toString("hex");
  const existing=getDatabase().prepare("SELECT encrypted_payload FROM inquiries LIMIT 1").get() as {encrypted_payload:string}|undefined;
  if(!encryptionKey&&existing)throw new Error("Existing inquiries need their original encryption key. Restore DATA_ENCRYPTION_KEY or the local data-key before setup.");
  if(!encryptionKey&&process.env.NODE_ENV==="production")throw new Error("Set DATA_ENCRYPTION_KEY before production owner setup.");
  encryptionKey ||= randomBytes(32).toString("hex");
  process.env.DATA_ENCRYPTION_KEY=encryptionKey;
  try{
    if(!/^[a-fA-F0-9]{64}$/.test(encryptionKey))throw new Error("Invalid encryption key.");
    if(existing)decryptPrivateData(existing.encrypted_payload);
  }catch{
    if(oldKey===undefined)delete process.env.DATA_ENCRYPTION_KEY;else process.env.DATA_ENCRYPTION_KEY=oldKey;
    throw new Error("The configured key cannot read existing inquiries. Setup stopped without changing credentials; restore the original key before proceeding.");
  }
  if(process.env.NODE_ENV==="production"&&!process.env.APP_ORIGIN)throw new Error("Set APP_ORIGIN to the production HTTPS origin before owner setup.");
  const owner=upsertOwner(email,password);
  const credentialsPath=resolve(process.env.SETUP_CREDENTIALS_PATH || (process.env.NODE_ENV==="production" ? `${dirname(resolve(process.env.DATABASE_PATH || "storage/hidepot.db"))}/admin-credentials.txt` : ".local/admin-credentials.txt"));
  // In production secrets should remain injected at runtime. SETUP_ENV_PATH opts into a writable env export.
  if(process.env.NODE_ENV!=="production"||process.env.SETUP_ENV_PATH){
    let env=existsSync(envPath)?readFileSync(envPath,"utf8"):"";
    // Node's env parser does not safely unescape all quoted password characters.
    // Base64 preserves the exact password across reloads; the file is still a private secret.
    const values:Record<string,string>={ADMIN_EMAIL:email,ADMIN_PASSWORD:"",ADMIN_PASSWORD_BASE64:Buffer.from(password,"utf8").toString("base64"),DATA_ENCRYPTION_KEY:encryptionKey};
    if(!process.env.APP_ORIGIN)values.APP_ORIGIN="http://127.0.0.1:3000";
    if(!process.env.DATABASE_PATH)values.DATABASE_PATH="storage/hidepot.db";
    for(const [name,value]of Object.entries(values)){
      const line=`${name}=${value}`;
      const pattern=new RegExp(`^${name}=.*$`,"m");
      env=pattern.test(env)?env.replace(pattern,()=>line):`${env.trimEnd()}\n${line}\n`;
    }
    mkdirSync(dirname(envPath),{recursive:true,mode:0o700});
    writeFileSync(envPath,env.trimStart(),{mode:0o600});chmodSync(envPath,0o600);
  }
  mkdirSync(dirname(credentialsPath),{recursive:true,mode:0o700});chmodSync(dirname(credentialsPath),0o700);
  writeFileSync(credentialsPath,`Home Improvement Depot — private owner access\nSign-in: ${process.env.APP_ORIGIN || "http://127.0.0.1:3000"}/admin\nEmail: ${owner.email}\nPassword: ${password}\n\nDo not commit or share this file. Re-running setup with a new ADMIN_PASSWORD rotates the password and invalidates existing sessions. Back up the encryption key with the database.\n`,{mode:0o600});chmodSync(credentialsPath,0o600);
  return {email:owner.email,credentialsPath,envPath};
}
