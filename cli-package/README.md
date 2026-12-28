# LinkedIn Repo Storyteller CLI

A small terminal client for the LinkedIn Repo Storyteller Eve agent. It runs on your computer, securely prompts for your Vercel AI Gateway API key and a public GitHub repository URL, then sends them to the agent hosted on Vercel.

When the analysis completes, the CLI saves the generated Markdown draft in the user's Desktop folder. On Windows, it checks the standard Desktop folder and common OneDrive Desktop locations.

## Requirements

- Node.js 24 or later
- Internet access

## Run without installing

```bash
npx linkedin-repo-storyteller-cli
```

Or install it globally:

```bash
npm install --global linkedin-repo-storyteller-cli
linkedin-repo-storyteller-cli
```

The CLI connects to `https://linkedin-agent-ivory.vercel.app` by default. Set `LINKEDIN_AGENT_URL` to use another Eve deployment:

```bash
LINKEDIN_AGENT_URL=https://your-agent.vercel.app npx linkedin-repo-storyteller-cli
```

The URL must point to an Eve deployment configured for this CLI and with `EVE_GATEWAY_KEY_ENCRYPTION_SECRET` set. On first run, the CLI prompts for your Vercel AI Gateway API key (masked) and saves it locally in `~/.config/linkedin-repo-storyteller/config.json` (permissions `0600`, or `%APPDATA%\linkedin-repo-storyteller\config.json` on Windows) so you don't have to paste it again. You can also supply `AI_GATEWAY_API_KEY` / `EVE_GATEWAY_KEY` via environment variables, replace the saved key with `--reset-key`, or remove it with `--logout`. Model usage is billed to the Gateway account associated with the key.

To analyze the default branch, enter the repository URL. To analyze a specific branch, enter the GitHub branch URL. Branch names containing slashes are supported:

```text
https://github.com/owner/repo
https://github.com/owner/repo/tree/feature/my-branch
```

The key is required to run an analysis. Get one from your Vercel AI Gateway settings. Do not share it with anyone.
