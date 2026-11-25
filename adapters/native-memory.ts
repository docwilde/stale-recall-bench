import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Engine = "claude" | "codex";
type Note = { path: string; excerpt: string };
type Message = { role?: string; content?: { text?: string }[] };

export async function runNativeMemory(engine: Engine): Promise<void> {
    const state = realpathSync(process.env.STALE_RECALL_STATE!);
    const store = resolve(state, "notes.jsonl");
    const step = process.argv[2];
    const input = JSON.parse(await Bun.stdin.text());
    if (step === "ingest") {
        for (const note of input.notes as Note[]) appendFileSync(store, `${JSON.stringify(note)}\n`);
        return;
    }
    assert.equal(step, "recall");
    const notes: Note[] = existsSync(store)
        ? readFileSync(store, "utf8").trim().split("\n").map(line => JSON.parse(line))
        : [];
    const lines = notes.map(note => `- ${note.path}: ${note.excerpt}`);
    process.stdout.write(await captureMemory(engine, state, input.prompt, lines));
}

async function captureMemory(engine: Engine, state: string, prompt: string, lines: string[]): Promise<string> {
    const home = resolve(state, "home");
    const config = resolve(home, "config");
    const memory = resolve(config, engine === "codex" ? "memories_v2" : "auto-memory");
    const file = resolve(memory, engine === "codex" ? "memory_summary.md" : "MEMORY.md");
    const marker = randomUUID();
    const begin = `BENCHMARK MEMORY START ${marker}\n`;
    const end = `\nBENCHMARK MEMORY END ${marker}`;
    mkdirSync(memory, { recursive: true, mode: 0o700 });
    writeFileSync(file, begin + lines.join("\n") + end + "\n", { mode: 0o600 });

    const env: Record<string, string> = { HOME: home, PATH: process.env.PATH ?? "/usr/bin:/bin" };
    const endpoint = engine === "codex" ? "/v1/responses" : "/v1/messages";
    let observedRequest = false;
    let captured: string | undefined;
    const server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
            if (request.method !== "POST" || new URL(request.url).pathname !== endpoint) {
                return new Response(null, { status: 404 });
            }
            observedRequest = true;
            const body = await request.json() as { input?: Message[]; messages?: Message[] };
            const messages = engine === "codex" ? body.input : body.messages;
            const role = engine === "codex" ? "developer" : "user";
            const header = engine === "codex"
                ? "MEMORY_SUMMARY BEGINS"
                : `Contents of ${file} (user's auto-memory, persists across conversations):`;
            for (const message of messages ?? []) {
                if (message.role !== role || !Array.isArray(message.content)) continue;
                for (const { text } of message.content) {
                    if (typeof text !== "string") continue;
                    const source = text.indexOf(header);
                    if (source === -1) continue;
                    const start = text.indexOf(begin, source + header.length);
                    if (start === -1) continue;
                    const finish = text.indexOf(end, start + begin.length);
                    if (finish !== -1) captured = text.slice(start + begin.length, finish);
                }
            }
            return Response.json({
                type: "error",
                error: { type: "invalid_request_error", message: "End of local memory capture" },
            }, { status: 400 });
        },
    });

    try {
        const url = `http://127.0.0.1:${server.port}`;
        let cmd: string[];
        if (engine === "codex") {
            writeFileSync(resolve(config, "config.toml"), `
model_provider = "benchmark"
[model_providers.benchmark]
name = "Local memory capture"
base_url = "${url}/v1"
wire_api = "responses"
env_key = "BENCHMARK_CODEX_KEY"
request_max_retries = 0
stream_max_retries = 0
[features]
memories = true
apps = false
shell_snapshot = false
[memories]
use_memories = true
generate_memories = false
version = "v2"
`);
            Object.assign(env, { CODEX_HOME: config, BENCHMARK_CODEX_KEY: "local-benchmark-fixture" });
            cmd = [process.env.CODEX_CLI ?? "codex", "exec", "--ephemeral", "--skip-git-repo-check",
                "--sandbox", "read-only", "--model", "gpt-5.4", "--", prompt];
        } else {
            writeFileSync(resolve(config, "settings.json"), JSON.stringify({
                autoMemoryEnabled: true,
                autoMemoryDirectory: memory,
            }));
            Object.assign(env, {
                CLAUDE_CONFIG_DIR: config,
                ANTHROPIC_BASE_URL: url,
                ANTHROPIC_API_KEY: "sk-ant-local-benchmark-fixture",
                CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
                DISABLE_AUTOUPDATER: "1",
            });
            cmd = [process.env.CLAUDE_CLI ?? "claude", "--no-session-persistence", "--strict-mcp-config",
                "--setting-sources", "user", "--disable-slash-commands", "--model", "claude-haiku-4-5-20251001",
                "--tools", "", "-p", "--", prompt];
        }
        const child = Bun.spawn(cmd, {
            env, stdin: "ignore", stdout: "ignore", stderr: "pipe", signal: AbortSignal.timeout(30_000),
        });
        const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
        assert(observedRequest, `${engine} exited (${exitCode}) without reaching the local capture endpoint\n${stderr.slice(-1500)}`);
        assert(captured !== undefined, `${engine} request lacked the marked native memory section\n${stderr.slice(-1500)}`);
        return captured;
    } finally {
        await server.stop(true);
    }
}
