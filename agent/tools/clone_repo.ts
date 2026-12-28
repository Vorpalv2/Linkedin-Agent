import { defineTool } from "eve/tools";
import z from "zod";

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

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
    "Clones a public GitHub repository (optionally a specific /tree/<branch>) into the Eve session sandbox for structural analysis.",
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
  execute: async ({ repoUrl }, ctx) => {
    const parsed = parseGitHubRepoUrl(repoUrl);
    if (!parsed) {
      return { success: false, error: "Invalid public GitHub repository URL." };
    }

    const { cloneUrl, repoName, branch } = parsed;
    const targetPath = `/workspace/repos/${repoName}`;

    try {
      const sandbox = await ctx.getSandbox();
      const branchArgs = branch
        ? `--branch ${shellQuote(branch)} --single-branch`
        : "";
      const command = [
        `rm -rf ${shellQuote(targetPath)}`,
        `mkdir -p /workspace/repos`,
        `git clone --depth 1 ${branchArgs} -- ${shellQuote(cloneUrl)} ${shellQuote(targetPath)}`,
      ].join(" && ");

      const cloneResult = await sandbox.run({ command });
      if (cloneResult.exitCode !== 0) {
        return {
          success: false,
          error:
            cloneResult.stderr?.trim() ||
            cloneResult.stdout?.trim() ||
            `git clone failed with exit code ${cloneResult.exitCode}`,
        };
      }

      const lsResult = await sandbox.run({
        command: `ls -A ${shellQuote(targetPath)}`,
      });
      const rootContents =
        lsResult.exitCode === 0
          ? lsResult.stdout
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean)
          : [];

      return {
        success: true,
        message: branch
          ? `Successfully cloned ${repoName} (branch: ${branch}) in sandbox.`
          : `Successfully cloned ${repoName} in sandbox.`,
        workspacePath: targetPath,
        branch: branch ?? "default",
        rootContents,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { success: false, error: message };
    }
  },
});
