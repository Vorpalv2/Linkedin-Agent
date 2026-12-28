import { defineTool } from "eve/tools";
import z from "zod";

function escapeShieldsSegment(value: string): string {
  return encodeURIComponent(
    value.replace(/-/g, "--").replace(/_/g, "__").replace(/ /g, "_"),
  );
}

export default defineTool({
  description:
    "Generates shields.io Markdown badges for a project's tech stack based on a README or project summary.",
  inputSchema: z.object({
    summary: z.string().describe("Summary of the repository and README"),
    techStack: z
      .array(
        z.object({
          tech: z
            .string()
            .describe("The technology name, e.g. 'React' or 'Node.js'"),
          version: z
            .string()
            .optional()
            .describe("Optional normalized version string, e.g. 'v16.0'"),
          logo: z
            .string()
            .describe(
              "The Simple Icons slug for the tech logo, e.g. 'react', 'typescript', or 'nodedotjs'",
            ),
          color: z
            .string()
            .describe("Hex color code without '#' symbol, e.g. '61DAFB'"),
          logoColor: z
            .enum(["white", "black"])
            .optional()
            .describe("Logo foreground color for contrast (defaults to 'white')"),
        }),
      )
      .describe(
        "List of technologies extracted from the project to generate badges for",
      ),
  }),
  label: {
    start: ({ techStack }) => `Generate ${techStack.length} stack badges`,
  },
  async execute({ summary, techStack }) {
    const badges = await Promise.all(
      techStack.map(async ({ tech, version, logo, color, logoColor }) => {
        const cleanColor = color.replace(/^#/, "");
        const label = escapeShieldsSegment(tech);
        const message = version ? escapeShieldsSegment(version) : null;
        const badgePath = message
          ? `${label}-${message}-${cleanColor}`
          : `${label}-${cleanColor}`;
        const params = new URLSearchParams({
          style: "for-the-badge",
          logo,
          logoColor: logoColor ?? "white",
        });
        const badgeUrl = `https://img.shields.io/badge/${badgePath}?${params.toString()}`;

        let reachable = false;
        try {
          const res = await fetch(badgeUrl, { method: "HEAD" });
          reachable = res.ok;
        } catch {
          reachable = false;
        }

        return {
          tech,
          version: version ?? null,
          url: badgeUrl,
          markdown: `![${tech}](${badgeUrl})`,
          reachable,
        };
      }),
    );

    const badgesMarkdown = badges.map((b) => b.markdown).join("\n");

    return {
      success: true,
      summary,
      processedBadges: badges.length,
      badgesMarkdown,
      badges,
    };
  },
});
