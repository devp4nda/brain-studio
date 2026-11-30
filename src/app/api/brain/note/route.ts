import { NextRequest, NextResponse } from "next/server";
import { GitHubApiError } from "@/lib/github";
import { validateVaultPath } from "@/lib/vault-path";
import { getVaultNote, removeVaultNote, saveVaultNote } from "@/lib/vault-service";

function handleApiError(err: unknown, method: string) {
  if (err instanceof GitHubApiError) {
    if (err.status === 409 && err.conflict) {
      return NextResponse.json(err.conflict, { status: 409 });
    }
    console.error("[api/brain/note]", {
      method,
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
  console.error("[api/brain/note]", {
    method,
    status: 500,
    name: err instanceof Error ? err.name : "UnknownError",
    message: err instanceof Error ? err.message : "Unexpected error",
  });
  return NextResponse.json({ error: "Vault operation failed." }, { status: 500 });
}

export async function GET(request: NextRequest) {
  const rawPath = request.nextUrl.searchParams.get("path") ?? "";
  const validated = validateVaultPath(rawPath);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  try {
    const note = await getVaultNote(validated.path);
    return NextResponse.json(note);
  } catch (err) {
    return handleApiError(err, "GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      path?: string;
      content?: string;
      message?: string;
    };
    const validated = validateVaultPath(body.path ?? "");
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    if (typeof body.content !== "string" || !body.content.trim()) {
      return NextResponse.json({ error: "Note content is required." }, { status: 400 });
    }

    const message =
      typeof body.message === "string" && body.message.trim()
        ? body.message.trim()
        : `feat(${validated.domain}): create ${validated.path}`;

    const saved = await saveVaultNote({
      path: validated.path,
      content: body.content,
      message,
      isCreate: true,
    });
    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return handleApiError(err, "POST");
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      path?: string;
      content?: string;
      expectedSha?: string;
      message?: string;
    };
    const validated = validateVaultPath(body.path ?? "");
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    if (typeof body.content !== "string") {
      return NextResponse.json({ error: "Note content is required." }, { status: 400 });
    }
    if (typeof body.expectedSha !== "string" || !body.expectedSha.trim()) {
      return NextResponse.json(
        { error: "expectedSha is required for safe updates." },
        { status: 400 }
      );
    }

    const message =
      typeof body.message === "string" && body.message.trim()
        ? body.message.trim()
        : `chore(${validated.domain}): update ${validated.path}`;

    const saved = await saveVaultNote({
      path: validated.path,
      content: body.content,
      expectedSha: body.expectedSha,
      message,
      isCreate: false,
    });
    return NextResponse.json(saved);
  } catch (err) {
    return handleApiError(err, "PUT");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      path?: string;
      expectedSha?: string;
      message?: string;
    };
    const validated = validateVaultPath(body.path ?? "");
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    if (validated.domain !== "inbox") {
      return NextResponse.json(
        { error: "Only inbox/ notes can be deleted from triage." },
        { status: 403 }
      );
    }
    if (typeof body.expectedSha !== "string" || !body.expectedSha.trim()) {
      return NextResponse.json(
        { error: "expectedSha is required to delete a note." },
        { status: 400 }
      );
    }

    const message =
      typeof body.message === "string" && body.message.trim()
        ? body.message.trim()
        : `chore(inbox): remove ${validated.path}`;

    await removeVaultNote({
      path: validated.path,
      expectedSha: body.expectedSha,
      message,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, "DELETE");
  }
}
