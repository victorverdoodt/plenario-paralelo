# API de participação

Cloudflare Pages Functions (`web/functions/api/[[rota]].ts`, que chama `web/servidor/api.ts`) com o banco D1 `plenario-paralelo-votos`
(binding `DB`). Toda rota fica sob `/api`.

- **Sessão:** cookie `__Host-sessao` (HttpOnly, Secure, SameSite=Lax, 30 dias). O banco guarda só o SHA-256 do cookie.
- **Identidade:** só um HMAC-SHA256 do e-mail verificado (`SEGREDO_HASH`). E-mail, nome e id do Google não são guardados (ADR-4).
- **POST:** só com `Content-Type: application/json` e `Origin` igual ao do próprio site. Fora disso, 403 `origem inválida`.
- **Erros:** JSON `{"erro": "<mensagem>"}` com o status HTTP. 404 `rota não encontrada` e 500 `erro interno`.
- **Anti-robô:** Turnstile no pedido de link por e-mail; e-mails temporários recusados; peso por conta e detecção de pico (ADR-8).
- **Privacidade do placar:** a divisão sim/não/abstenção só aparece com 10 votos ou mais na proposição.
