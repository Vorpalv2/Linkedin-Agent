import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { defineTool } from "eve/tools";
import z from "zod";

function parseGitHubRepoUrl(rawUrl: string): {
  cloneUrl: string;
  repoName: string;
  branch: string | null;
} | null {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return null;
  }

  const parts = url.pathname
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));

  if (parts.some((part) => part === "." || part === "..")) return null;

  const [owner, rawRepo, route, ...branchParts] = parts;
  if (!owner || !rawRepo || !/^[\w-]+$/.test(owner)) return null;

  const repoName = rawRepo.replace(/\.git$/i, "");
  if (!repoName || !/^[\w.-]+$/.test(repoName)) return null;

  let branch: string | null = null;
  if (parts.length === 2) {
    // Default branch
  } else if (route === "tree" && branchParts.length > 0) {
    branch = branchParts.join("/");
    if (
      branch.startsWith("-") ||
      branch.startsWith("/") ||
      branch.endsWith("/") ||
      branch.includes("..") ||
      /[\x00-\x20\x7f~^:?*\\[]/.test(branch)
    ) {
      return null;
    }
  } else {
    return null;
  }

  return {
    cloneUrl: `https://github.com/${owner}/${repoName}.git`,
    repoName,
    branch,
  };
}

export default defineTool({
  description:
    "Clones a public GitHub repository (optionally a specific /tree/<branch>) into the local workspace sandbox for structural analysis.",
  inputSchema: z.object({
    repoUrl: z
      .string()
      .url()
      .refine((value) => parseGitHubRepoUrl(value) !== null, {
        message:
          "Must be a valid public GitHub repo URL (https://github.com/owner/repo or https://github.com/owner/repo/tree/branch).",
      })
      .describe(
        "The full HTTPS URL of the public GitHub repository, optionally with /tree/<branch>.",
      ),
  }),
  label: {
    start: ({ repoUrl }) => `Clone ${repoUrl}`,
  },
  execute: async ({ repoUrl }) => {
    const parsed = parseGitHubRepoUrl(repoUrl);
    if (!parsed) {
      return { success: false, error: "Invalid public GitHub repository URL." };
    }

    const { cloneUrl, repoName, branch } = parsed;
    const sandboxRoot = process.env.VERCEL
      ? path.join(os.tmpdir(), "linkedin-agent-sandbox")
      : path.join(process.cwd(), ".sandbox");
    const targetPath = path.join(sandboxRoot, repoName);

    try {
      fs.mkdirSync(sandboxRoot, { recursive: true });
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { recursive: true, force: true });
      }

      const gitArgs = ["clone", "--depth", "1"];
      if (branch) {
        gitArgs.push("--branch", branch, "--single-branch");
      }
      gitArgs.push("--", cloneUrl, targetPath);

      execFileSync("git", gitArgs, { stdio: "ignore" });
      const files = fs.readdirSync(targetPath);

      return {
        success: true,
        message: branch
          ? `Successfully cloned ${repoName} (branch: ${branch}).`
          : `Successfully cloned ${repoName}.`,
        workspacePath: targetPath,
        branch: branch ?? "default",
        rootContents: files,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { success: false, error: message };
    }
  },
});
