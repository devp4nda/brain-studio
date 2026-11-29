import { NextResponse } from "next/server";
import { GitHubApiError } from "@/lib/github";
import { getVaultIndex } from "@/lib/vault-service";

export async function GET() {
  try {
    const payload = await getVaultIndex();
    return NextResponse.json(payload);
  } catch (err) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Unable to load brain vault index." },
      { status: 500 }
    );
  }
}
