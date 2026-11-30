import assert from "node:assert/strict";
import { socketAddress } from "../src/lib/socket-address.ts";

const page = "https://luminaeduapp.com.br";

// Mesmo domínio, com a API em /api.
assert.deepEqual(socketAddress("/api", "/groups", page), { url: `${page}/groups`, path: "/api/socket.io" });
assert.deepEqual(socketAddress("/api/", "/classes", page), { url: `${page}/classes`, path: "/api/socket.io" });

// API em outro endereço (desenvolvimento): o caminho padrão do Socket.IO.
assert.deepEqual(socketAddress("http://localhost:3001", "/groups", "http://localhost:5174"), {
  url: "http://localhost:3001/groups",
  path: "/socket.io",
});

console.log("endereço do tempo real: ok");
