// Supabase Edge Function "mcp": the Alpha Operations connector for Claude (remote MCP server, read-only, office users only).
// Deploy with --no-verify-jwt (this function checks every token itself and must answer 401 + OAuth discovery to Claude).
// See docs/CONNECTOR.md. Uses only the public anon key plus each caller's own token; never the service role key.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import { createHandler } from './handler.js';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const anonKey = Deno.env.get('MCP_ANON_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY') ?? '';
if (!supabaseUrl || !anonKey) throw new Error('mcp: SUPABASE_URL and SUPABASE_ANON_KEY must be set (Supabase sets them for every edge function).');

const handle = createHandler({
  supabaseUrl,
  anonKey,
  // the exact URL people paste into Claude; default https://<project>.supabase.co/functions/v1/mcp
  publicUrl: Deno.env.get('MCP_PUBLIC_URL') ?? supabaseUrl.replace(/\/+$/, '') + '/functions/v1/mcp',
  tz: Deno.env.get('MCP_TIME_ZONE') ?? 'America/Denver',
  createClient,
});

Deno.serve((req: Request) => handle(req) as Promise<Response>);
