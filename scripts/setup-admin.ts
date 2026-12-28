import { configureOwner } from "../lib/server/setup";

const result=configureOwner();
console.log(`Owner configured: ${result.email}. Private credentials saved to ${result.credentialsPath}. No external services were contacted.`);
