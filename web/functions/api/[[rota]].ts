// Cloudflare Pages Functions: tudo em /api/* vai para a API de participação (servidor/api.ts).
import { tratar, type Ambiente } from "../../servidor/api";

export const onRequest = (ctx: { request: Request; env: Ambiente }) => tratar(ctx.request, ctx.env);
