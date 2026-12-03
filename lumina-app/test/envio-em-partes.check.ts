import assert from "node:assert/strict";
import { createApiClient } from "../src/lib/api-client-core.ts";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function setup(chunkAboveBytes?: number, options: { expiredOnce?: boolean } = {}) {
  const calls: Call[] = [];
  let expired = options.expiredOnce ?? false;
  const client = createApiClient({
    baseUrl: "/api",
    getRefreshToken: () => "refresh",
    setTokens: () => undefined,
    clearTokens: () => undefined,
    chunkAboveBytes,
    fetch: async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", headers: init?.headers as Record<string, string>, body: init?.body });
      if (url === "/api/auth/refresh") return Response.json({ accessToken: "novo", refreshToken: "novo" });
      if (expired && url === "/api/materials") {
        expired = false;
        return Response.json({ message: "expirou" }, { status: 401 });
      }
      if (url === "/api/uploads") {
        const { totalBytes } = JSON.parse(String(init?.body)) as { totalBytes: number };
        return Response.json({ id: "envio-1", partBytes: 100, parts: Math.ceil(totalBytes / 100) });
      }
      if (url.includes("/parts/")) return new Response(null, { status: 204 });
      return Response.json({ id: "material" });
    },
  });
  return { calls, client };
}

const headers = { Authorization: "Bearer token" };
// Acentos ocupam 2 bytes: a divisão é por bytes, e não por caracteres.
const body = JSON.stringify({ file: "ação".repeat(60) });

// Sem a opção (servidor normal), vai inteiro.
{
  const { calls, client } = setup();
  await client.request("/materials", { method: "POST", headers, body });
  assert.deepEqual(calls.map((c) => c.url), ["/api/materials"]);
  assert.equal(calls[0].body, body);
}

// Pequeno, ou sem ser POST: vai inteiro.
{
  const { calls, client } = setup(200);
  await client.request("/materials", { method: "POST", headers, body: "{}" });
  await client.request("/essays/1", { method: "PUT", headers, body });
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => !c.headers["X-Upload-Id"]));
}

// Grande: começa o envio, manda as partes em ordem e chama a rota com o id.
{
  const { calls, client } = setup(200);
  const result = await client.request<{ id: string }>("/materials?x=1", { method: "POST", headers, body });
  const total = new TextEncoder().encode(body).length;
  const parts = calls.filter((c) => c.url.includes("/parts/"));
  assert.deepEqual(JSON.parse(String(calls[0].body)), { target: "/materials", totalBytes: total });
  assert.equal(parts.length, Math.ceil(total / 100));
  assert.ok(parts.every((c, i) => c.url.endsWith(`/parts/${i}`) && c.method === "PUT" && c.headers["Content-Type"] === "application/octet-stream" && c.headers.Authorization === "Bearer token"));
  const joined = Buffer.concat(parts.map((c) => Buffer.from(c.body as Uint8Array)));
  assert.equal(joined.toString("utf8"), body);
  const last = calls.at(-1)!;
  assert.equal(last.url, "/api/materials?x=1");
  assert.equal(last.body, "{}");
  assert.equal(last.headers["X-Upload-Id"], "envio-1");
  assert.equal(result.id, "material");
}

// Sessão renovada na última chamada: repete só ela, sem reenviar o arquivo.
{
  const { calls, client } = setup(200, { expiredOnce: true });
  await client.request("/materials", { method: "POST", headers, body });
  assert.equal(calls.filter((c) => c.url === "/api/uploads").length, 1);
  const last = calls.at(-1)!;
  assert.equal(last.headers.Authorization, "Bearer novo");
  assert.equal(last.headers["X-Upload-Id"], "envio-1");
}

console.log("envio de arquivos em partes: ok");
