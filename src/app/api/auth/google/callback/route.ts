import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import { exchangeCodeForTokens, fetchGoogleUser } from "@/lib/google-oauth";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  if (error) {
    return NextResponse.redirect(`${appUrl}/?auth_error=access_denied`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${appUrl}/?auth_error=missing_params`);
  }

  // Validate CSRF state
  const cookieStore = await cookies();
  const savedState = cookieStore.get("oauth-state")?.value;
  cookieStore.delete("oauth-state");

  if (!savedState || savedState !== state) {
    return NextResponse.redirect(`${appUrl}/?auth_error=invalid_state`);
  }

  try {
    const { access_token } = await exchangeCodeForTokens(code);
    const googleUser = await fetchGoogleUser(access_token);

    if (!googleUser.email_verified) {
      return NextResponse.redirect(`${appUrl}/?auth_error=email_not_verified`);
    }

    // Find or create user
    // 1. By googleId (returning Google users)
    let user = await prisma.user.findUnique({
      where: { googleId: googleUser.sub },
    });

    if (!user) {
      // 2. By email (link existing email/password account)
      user = await prisma.user.findUnique({
        where: { email: googleUser.email },
      });

      if (user) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { googleId: googleUser.sub },
        });
      } else {
        // 3. Create new Google-only user (no password)
        user = await prisma.user.create({
          data: {
            email: googleUser.email,
            googleId: googleUser.sub,
          },
        });
      }
    }

    await createSession(user.id, user.email);

    return NextResponse.redirect(`${appUrl}/`);
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(`${appUrl}/?auth_error=server_error`);
  }
}
