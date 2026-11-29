import { describe, expect, it, vi } from "vitest";
import { commitGitHubNote, fetchAuthenticatedUser, GitHubApiError } from "../github";

describe("commitGitHubNote conflict handling", () => {
  it("returns structured 409 conflict payload when remote SHA changed", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "sha does not match" }), {
          status: 409,
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            sha: "new_remote_sha_999",
            encoding: "base64",
            content: Buffer.from("# Remote Updated\n", "utf8").toString("base64"),
          }),
          { status: 200 }
        )
      );

    await expect(
      commitGitHubNote(
        "fake-token",
        { owner: "devp4nda", repo: "second-brain", branch: "main" },
        {
          path: "projects/ciel.md",
          content: "# Local Draft\n",
          expectedSha: "stale_sha_111",
          message: "chore: update ciel",
        },
        fetchMock
      )
    ).rejects.toMatchObject({
      status: 409,
      conflict: {
        error: "conflict",
        message: expect.any(String),
        remoteSha: "new_remote_sha_999",
        remoteContent: "# Remote Updated\n",
      },
    } satisfies Partial<GitHubApiError>);
  });

  it("maps TimeoutError DOMException to 504 GitHubApiError with cause", async () => {
    const timeoutErr = new DOMException("Timed out", "TimeoutError");
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValueOnce(timeoutErr);

    await expect(fetchAuthenticatedUser("fake-token", fetchMock)).rejects.toMatchObject({
      status: 504,
      message: "GitHub API request timed out.",
      cause: timeoutErr,
    });
  });
});
