---
type: adr
id: adr-8
status: accepted
date: 2026-12-04
---
# Peso por conta contra contas falsas

## Contexto

Com voto aberto a qualquer pessoa com e-mail, um grupo pode criar contas em massa para mudar o resultado de uma
proposição. As barreiras de entrada (Turnstile, limite de links por hora, link de uso único) encarecem o ataque, mas
não o impedem. Para a defesa ser auditável, ela precisa ser uma fórmula pública, aplicada sem olhar o conteúdo do voto.

## Decisão proposta

Cada voto entra no resultado com um peso `w` entre 0 e 1, calculado no servidor:

```latex
w_i = \mathbb{1}[c_i < a_p] \cdot \min\!\left(1, \frac{t - c_i}{T}\right) \cdot v_i
```

- `c_i`: quando a conta foi criada. `a_p`: quando a proposição entrou em votação. **Conta criada depois da abertura
  não conta** para aquela proposição, porque é o sinal mais claro de conta criada para uma votação.
- `t − c_i`: idade da conta no momento do voto. Com `T = 14 dias`, o peso cresce linearmente até 1. Criar contas
  agora para usar daqui a semanas fica caro.
- `v_i`: verificação. Google = 1, link por e-mail = 0,8, domínio de e-mail descartável (lista pública no repositório) = 0.

Em cima disso entram dois limites sobre o agregado da proposição:

1. **Teto para contas novas**: contas com menos de 30 dias somam no máximo 20% do peso total. Se passarem disso, os
   pesos delas são multiplicados por `0,2 · W_antigas ÷ (0,8 · W_novas)`.
2. **Pico anômalo**: com `μ` = média móvel de 14 dias de votos novos por dia na plataforma (+1), um dia com
   `z = (N − μ) ÷ √μ > 6` marca a proposição como "pico em análise". O site publica o resultado com e sem os votos
   daquele dia.

O resultado publicado é `Σ w·sim ÷ Σ w`, com a pós-estratificação da sociedade corrigida por cima. As pesquisas mostram
o efeito da correção sobre grupos inflados.

## Transparência e privacidade

- A fórmula e os parâmetros (`T`, os valores de `v`, o teto de 20% e o limiar de 6) ficam em `config/` e entram no
  hash do resultado.
- O peso de cada conta nunca é publicado. Só os agregados por grupo de 10 ou mais (ADR-4), com `Σ w` e o número de
  votos, para mostrar quanto a fórmula mudou.
- Não guardamos IP. O limite de criação de contas usa um hash do IP com sal diário, apagado em 24 horas, e esse
  hash nunca é ligado ao voto.

## Como ficou implementado

- Na exportação diária (`web/servidor/agregar.ts`, constantes em `CONTAS`): o peso de cada voto é somado dentro do D1, por célula, e sai como `peso` em `data/votos-cidadaos/`. O motor usa esse peso no lugar da contagem (o número de pessoas continua em `quantidade`).
- Dois desvios, para o lançamento não zerar todos os votos: a regra "conta criada depois da abertura não conta" só vale para proposições abertas depois de `LANCAMENTO` (2026-12-04), e a idade da conta tem um piso de 0,1 em vez de começar em zero.
- Domínios descartáveis são recusados já no pedido do link por e-mail (`web/servidor/descartaveis.ts`), em vez de entrarem com peso zero.
- O e-mail é normalizado antes do HMAC (`normalizarEmail` em `web/servidor/api.ts`): minúsculas, sem `+apelido` nos
  provedores que o aceitam (Gmail, Outlook/Hotmail, iCloud, Proton, Fastmail) e sem pontos no Gmail. Uma caixa vira
  uma conta só, e o login com Google cai na mesma conta do link por e-mail. Contas criadas antes com o e-mail escrito
  de outro jeito passam para a identidade nova no próximo login, sem perder votos.
- Limite de contas novas por IP: no máximo `CONTAS_POR_IP_DIA` (5) por IP em 24 horas, contado na tabela
  `contas_por_ip` com um HMAC do IP que usa o dia como sal, sem ligação com a conta; linhas com mais de 24 horas são
  apagadas. Quem já tem conta entra sempre. Acima do limite o site avisa para tentar no dia seguinte.
- O teto de 20% para contas com menos de 30 dias vale por proposição.
- Pico anômalo implementado em `web/servidor/pico.ts`, por proposição (a média de 14 dias é a da própria proposição,
  não a da plataforma, para um mutirão numa proposição não se diluir no total). Dois desvios da regra acima: o dia de
  estreia de uma proposição não conta (sem histórico, todo começo seria pico) e um dia precisa de ao menos 30 votos.
  O `/api/placar` devolve `pico` com o dia, os votos, o esperado e o placar sem aquele dia; a gaveta mostra os dois.

## Em aberto

- Se o peso deve cair para contas que só votam em lote, sempre no mesmo sentido e em poucos segundos. Esse sinal
  olha o comportamento, não o conteúdo, mas é mais difícil de explicar.
- Onde isso acontece: {{> endpoint plenario-api/entrar-google}}, {{> endpoint plenario-api/entrar-email}} (com
  {{> endpoint turnstile/siteverify}}) e {{> endpoint plenario-api/votar}}.
- Se vale exigir, para a sociedade "ponderada", que o teste de raciocínio tenha sido feito num dia diferente da
  criação da conta.
