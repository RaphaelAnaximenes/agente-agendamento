# Agente de agendamento

Agente de conversa que marca, remarca e cancela horários. O modelo de linguagem só diz **o que a pessoa quer**; quem decide e executa são regras testadas.

**[Abrir e conversar](https://raphaelanaximenes.github.io/#agente)**

![Painel com a conversa, o caminho da mensagem e a agenda](docs/painel.png)

É um exemplo de estudo, com dados fictícios e um canal simulado. No painel, dá para derrubar o canal ou o modelo, repetir uma mensagem e fazer o modelo inventar um horário. O código por trás é o mesmo do terminal e dos testes.

## O que ele trata

- **Horário inventado pelo modelo:** a agenda confere tudo antes de marcar, e a resposta só cita horário que existe.
- **Mensagem repetida pelo webhook:** só a primeira conta.
- **Canal fora do ar:** a resposta fica numa fila, com novas tentativas e ordem mantida por contato.
- **Modelo fora do ar ou confuso:** a conversa passa para uma pessoa.
- **Quem pede para sair:** regra fixa, sem depender do modelo.

## Como rodar

Precisa do Node.js 24 ou mais novo. Não usa chave de API.

```bash
npm install
npm run demo
npm test

cd painel
npm install
npm run dev
```

No painel, quem interpreta é um conjunto de palavras-chave, sem custo. O adaptador para modelo de linguagem está em `src/infra`.

## Onde olhar

- [`src/aplicacao/agente.ts`](src/aplicacao/agente.ts): a conversa e as decisões.
- [`src/aplicacao/fila.ts`](src/aplicacao/fila.ts): envio com novas tentativas.
- [`painel/src/simulacao.ts`](painel/src/simulacao.ts): liga o agente ao painel e provoca as falhas.
- [`src/infra/interprete-llm.ts`](src/infra/interprete-llm.ts): modelo de linguagem, com a saída conferida.

## Limites

- Tudo fica na memória. Em produção, conversa, agenda e fila iriam para o banco, na mesma transação.
- O adaptador do modelo foi testado com respostas simuladas, não com uma API real.

Desenvolvido com apoio de IA (Claude Code).
