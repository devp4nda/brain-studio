import { describe, expect, it, vi } from "vitest";
import {
  commitGitHubNote,
  fetchAuthenticatedUser,
  fetchGitHubHeadSha,
  GitHubApiError,
  refreshGitHubAccessToken,
} from "../github";

const TARGET = { owner: "devp4nda", repo: "second-brain", branch: "main" };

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

describe("fetchGitHubHeadSha diagnostics", () => {
  it("returns the head commit SHA when GitHub responds 200", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ object: { sha: "ea618bae4c4513572aec0387" } }), {
        status: 200,
      })
    );

    await expect(
      fetchGitHubHeadSha("fake-token", TARGET, fetchMock)
    ).resolves.toBe("ea618bae4c4513572aec0387");
  });

  it("surfaces actionable messages for 401, 403 rate limit, 403 forbidden, and 404", async () => {
    const fetch401 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 })
    );
    await expect(fetchGitHubHeadSha("bad-token", TARGET, fetch401)).rejects.toMatchObject({
      status: 401,
      message: expect.stringContaining("GitHub session expired or revoked (401)"),
    });

    const fetch403Rate = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      })
    );
    await expect(fetchGitHubHeadSha("token", TARGET, fetch403Rate)).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining("rate limit reached (403)"),
    });

    const fetch403Perm = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Resource not accessible by integration" }), {
        status: 403,
        headers: { "x-ratelimit-remaining": "4999" },
      })
    );
    await expect(fetchGitHubHeadSha("token", TARGET, fetch403Perm)).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining("403: Resource not accessible by integration"),
    });

    const fetch404 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Not Found" }), { status: 404 })
    );
    await expect(fetchGitHubHeadSha("token", TARGET, fetch404)).rejects.toMatchObject({
      status: 404,
      message: expect.stringContaining("404: Not Found"),
    });
  });
});

describe("refreshGitHubAccessToken", () => {
  it("returns rotated tokens and timestamps on 200", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "ghu_new_access",
          expires_in: 28800,
          refresh_token: "ghr_new_refresh",
          refresh_token_expires_in: 15811200,
        }),
        { status: 200 }
      )
    );

    const before = Date.now();
    const res = await refreshGitHubAccessToken(
      {
        refreshToken: "ghr_old_refresh",
        clientId: "cid",
        clientSecret: "csecret",
      },
      fetchMock
    );
    const after = Date.now();

    expect(res.accessToken).toBe("ghu_new_access");
    expect(res.refreshToken).toBe("ghr_new_refresh");
    expect(res.expiresAt).toBeGreaterThanOrEqual(before + 28800 * 1000);
    expect(res.expiresAt).toBeLessThanOrEqual(after + 28800 * 1000);
    expect(res.refreshExpiresAt).toBeGreaterThanOrEqual(before + 15811200 * 1000);
    expect(res.refreshExpiresAt).toBeLessThanOrEqual(after + 15811200 * 1000);
  });

  it("throws 401 GitHubApiError on OAuth error payload", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "bad_refresh_token" }), { status: 200 })
    );

    await expect(
      refreshGitHubAccessToken(
        {
          refreshToken: "ghr_expired",
          clientId: "cid",
          clientSecret: "csecret",
        },
        fetchMock
      )
    ).rejects.toMatchObject({
      status: 401,
      message: expect.stringContaining("GitHub session expired"),
    });
  });
});
