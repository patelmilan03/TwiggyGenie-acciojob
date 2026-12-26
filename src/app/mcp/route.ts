import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createTwiggyServer } from "@/lib/mcp/server";
import { bearerToken, userFromToken } from "@/lib/session";

export const maxDuration = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
};

const rpcError = (status: number, message: string, headers: HeadersInit = {}) =>
  Response.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }, { status, headers: { ...CORS, ...headers } });

/**
 * The MCP endpoint, over Streamable HTTP. It is stateless: each request brings
 * its own token and gets its own server, which suits serverless hosting.
 */
export async function POST(request: Request) {
  // Only the Authorization header counts here. Cookies are ignored, so other websites can't act as the user.
  const token = bearerToken(request);
  const user = token ? await userFromToken(token) : null;
  if (!user) {
    return rpcError(401, "Send a valid token as 'Authorization: Bearer <token>'. The README explains how to get one.", {
      "WWW-Authenticate": 'Bearer realm="twiggy"',
    });
  }

  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await createTwiggyServer(user).connect(transport);
  const response = await transport.handleRequest(request);
  for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value);
  return response;
}

/** Stateless servers have no stream to open and no session to delete. */
const notAllowed = () => rpcError(405, "Use POST.", { Allow: "POST, OPTIONS" });
export { notAllowed as DELETE, notAllowed as GET };

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
