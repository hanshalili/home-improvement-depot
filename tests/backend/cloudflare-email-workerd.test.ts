import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

test("workerd native email binding accepts a private minimal staff alert without external delivery", {timeout:30_000}, async()=>{
  const bundle=await build({stdin:{resolveDir:process.cwd(),loader:"ts",contents:`
    import { runWithNotificationEnvironment, notificationsConfigured, sendStaffAlert } from "./lib/server/notification-transport";
    export default {async fetch(request, env) {
      return runWithNotificationEnvironment({...env,NOTIFICATION_PROVIDER:"cloudflare",APP_ORIGIN:"https://fixture.invalid",NOTIFICATION_FROM:"alerts@example.test",NOTIFICATION_EMAIL:"staff@example.test"},async()=>{
        const configured=notificationsConfigured();
        await sendStaffAlert({id:"synthetic-only-id",reference:"HID-SYNTHETIC",type:"quote"});
        return Response.json({configured,accepted:true});
      });
    }};
  `},bundle:true,platform:"neutral",format:"esm",target:"es2022",write:false,external:["node:*","cloudflare:*"]});
  const runtime=new Miniflare({
    ...convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-12-17",compatibilityFlags:["nodejs_compat"],email:{send_email:[{name:"EMAIL",allowed_destination_addresses:["staff@example.test"]}]},outboundService:()=>Promise.reject(new Error("External delivery disabled.")),cf:false}),
    telemetry:{enabled:false},enableDevRegistry:false,
  });
  try{
    const response=await runtime.dispatchFetch("https://fixture.invalid/");
    assert.equal(response.status,200,await response.clone().text());
    assert.deepEqual(await response.json(),{configured:true,accepted:true});
  }finally{await runtime.dispose();}
});
