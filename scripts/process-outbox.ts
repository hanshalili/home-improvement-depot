import { existsSync } from "node:fs";
import { processNotificationOutbox } from "../lib/server/outbox";
import { getNotificationQueueStats } from "../lib/server/notification-state";
import { closeDatabases } from "../lib/server/db";

async function main(){
  if(existsSync(".env.local"))process.loadEnvFile(".env.local");
  if(!process.argv.includes("--deliver")){
    console.log("Delivery was not started. Run this worker with --deliver after configuring RESEND_API_KEY, NOTIFICATION_FROM, and NOTIFICATION_EMAIL.");
    const queue=getNotificationQueueStats();
    console.log(JSON.stringify({deliveryStarted:false,queue}));
    if(queue.deadLetter||queue.stalled)process.exitCode=1;
  }else{
    const result=await processNotificationOutbox();
    console.log(JSON.stringify(result));
    if(!result.configured||result.failed||result.attentionRequired)process.exitCode=1;
  }
  closeDatabases();
}
main().catch(()=>{closeDatabases();console.error("Notification processing failed. Check worker configuration.");process.exitCode=1;});
