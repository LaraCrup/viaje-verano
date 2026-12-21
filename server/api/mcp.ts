/**
 * MCP de los viajes: JSON-RPC a mano (initialize, tools/list, tools/call, ping), sin SDK.
 * Mismo patrón que Registro. Las tools están en server/utils/mcpTools.ts.
 */
import type { McpCtx } from '../utils/mcpTools'

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

type RpcMessage = { id?: string | number | null; method?: string; params?: any }

const rpcResult = (id: RpcMessage['id'], result: unknown) => ({ jsonrpc: '2.0', id, result })
const rpcError = (id: RpcMessage['id'], code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })

async function handleMessage(message: RpcMessage, ctx: McpCtx) {
  const { id, method, params } = message
  if (id === undefined || id === null) return null

  if (method === 'initialize') {
    const requested = params?.protocolVersion
    return rpcResult(id, {
      protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'viajes', version: '1.0.0' },
      instructions: `${MCP_INSTRUCTIONS}\nCuenta: ${ctx.email}. Hoy (UTC): ${new Date().toISOString().slice(0, 10)}.`,
    })
  }

  if (method === 'ping') return rpcResult(id, {})

  if (method === 'tools/list') {
    return rpcResult(id, {
      tools: MCP_TOOLS.map(t => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: { readOnlyHint: !t.write, destructiveHint: t.destructive },
      })),
    })
  }

  if (method === 'tools/call') {
    const tool = MCP_TOOLS.find(t => t.name === params?.name)
    if (!tool) return rpcError(id, -32602, `Herramienta desconocida: ${params?.name}`)
    try {
      const data = await tool.run(ctx, params?.arguments ?? {})
      return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(data) }] })
    } catch (err) {
      return rpcResult(id, { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }], isError: true })
    }
  }

  return rpcError(id, -32601, `Método no soportado: ${method}`)
}

export default defineEventHandler(async event => {
  if (event.method !== 'POST') {
    setResponseHeader(event, 'Allow', 'POST')
    throw createError({ statusCode: 405, statusMessage: 'Solo POST' })
  }

  const ctx = await requireMcpUser(event)
  const body = await readBody(event)

  if (Array.isArray(body)) {
    const responses = (await Promise.all(body.map(m => handleMessage(m, ctx)))).filter(Boolean)
    if (!responses.length) return sendNoContent(event, 202)
    return responses
  }

  const response = await handleMessage(body ?? {}, ctx)
  if (!response) return sendNoContent(event, 202)
  return response
})
