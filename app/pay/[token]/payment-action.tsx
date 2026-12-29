"use client";
import { sendForm } from "@/lib/problem-report";
import { useState } from "react";
import styles from "./payment.module.css";

export function PaymentAction({token}:{token:string}){
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function checkout(){
    setBusy(true);setError("");
    try{
      const response=await sendForm("/api/payments/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Checkout is unavailable. Contact the showroom.");
      const destination=new URL(result.url);
      if(destination.protocol!=="https:"||destination.hostname!=="checkout.stripe.com")throw new Error("The checkout address could not be verified.");
      window.location.assign(destination.href);
    }catch(problem){setError(problem instanceof Error?problem.message:"Checkout could not be opened.");setBusy(false);}
  }
  return <><button className="button button-primary" type="button" disabled={busy} onClick={checkout}>{busy?"Preparing secure checkout…":"Continue to secure checkout →"}</button>{error&&<p className={styles.error} role="alert">{error}</p>}<p className={styles.note}>Card details are entered on Stripe’s hosted page. A return to this website does not confirm payment until the provider verifies it.</p></>;
}
