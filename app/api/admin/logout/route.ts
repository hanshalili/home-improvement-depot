import { runtimeConfiguration } from "@/lib/server/runtime-config";
import { NextResponse } from "next/server";
import { deleteSession, SESSION_COOKIE, tokenFromRequest } from "@/lib/server/auth";
import { assertSameOrigin } from "@/lib/server/security";
import { errorResponse } from "@/lib/server/errors";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    deleteSession(tokenFromRequest(request));
    const response = NextResponse.json({message:"Signed out."},{headers:{"Cache-Control":"no-store"}});
    response.cookies.set(SESSION_COOKIE,"",{httpOnly:true,secure: runtimeConfiguration().secure,sameSite:"strict",path:"/",maxAge:0});
    return response;
  } catch (error) { return errorResponse(error); }
}
