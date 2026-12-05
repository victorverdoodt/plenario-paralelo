# Plenário Paralelo

O Plenário Paralelo simula três (ou mais) Brasis que começam idênticos e recebem os mesmos choques externos.
A única diferença entre eles é quem decide cada proposição votada no Congresso:

- **Indireta:** o resultado real da Câmara e do Senado.
- **Direta:** a maioria simples dos cidadãos que votaram na plataforma.
- **Ponderada:** a maioria dos cidadãos, com o voto pesado pelo score dos testes.
- **Direta corrigida:** a direta, reponderada para a amostra ter a composição da população do Censo.

Como tudo o mais é igual, qualquer diferença entre as sociedades vem só do método de decisão.

{{> include docs/metodologia.md}}

{{> include docs/calibracao.md}}

{{> include docs/pesquisa/ingestao.md}}

{{> include docs/arquitetura.md}}

## Decisões

{{> pages type=adr sort=id}}

## Requisitos

{{> pages type=requirement}}

## Próximas mudanças

{{> pages type=proposal status=proposed|accepted}}
