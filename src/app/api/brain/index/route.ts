import { NextRequest, NextResponse } from "next/server";
import { GitHubApiError } from "@/lib/github";
import { getVaultHeadSha, getVaultIndex } from "@/lib/vault-service";

export async function GET(request: NextRequest) {
  const headOnly = request.nextUrl.searchParams.get("headOnly") === "1";
  try {
    if (headOnly) {
      const head = await getVaultHeadSha();
      return NextResponse.json(head);
    }
    const payload = await getVaultIndex();
    return NextResponse.json(payload);
  } catch (err) {
    if (err instanceof GitHubApiError) {
      console.error("[api/brain/index]", {
        headOnly,
        status: err.status,
        message: err.message,
      });
      return NextResponse.json(
        {
          error: err.message,
          ...(err.status === 401 ? { code: "auth_expired" } : {}),
        },
        { status: err.status }
      );
    }
    console.error("[api/brain/index]", {
      headOnly,
      status: 500,
      name: err instanceof Error ? err.name : "UnknownError",
      message: err instanceof Error ? err.message : "Unexpected error",
    });
    return NextResponse.json(
      { error: "Unable to load brain vault index." },
      { status: 500 }
    );
  }
}
