# É Traição ou Não? ♡

**O amor também é feito de limites.**

Jogo romântico para dois participantes reais. Criem uma sala privada, partilhem o convite, respondam em segredo às mesmas 30 situações e comparem as vossas opiniões no final. A aplicação não simula o parceiro nem diagnostica fidelidade.

## Começar

Requisitos: Node.js 22.13 ou posterior (Node 24 recomendado). Não são necessárias dependências npm externas.

```bash
git clone https://github.com/edvanioa47-ship-it/-trai-o-ou-n-o.git
cd -- -trai-o-ou-n-o
npm start
```

Abre **http://localhost:3000**. Para jogar em dois dispositivos na rede local, usa o endereço IP local do computador que está a executar o servidor, por exemplo `http://192.168.1.10:3000` (substitui pelo endereço real). Abre portas apenas na tua rede de confiança; não exponhas directamente um servidor HTTP à Internet.

1. Cria a sala com o teu nome ou apelido e escolhe o ritmo (sincronizado ou livre).
2. Copia o convite e abre-o no segundo dispositivo.
3. Ambos marcam-se como preparados. A contagem 3–2–1 é controlada pelo servidor.
4. Selecciona e confirma cada resposta.
5. Explora as respostas reveladas, a percentagem e as categorias. Partilha apenas o resumo, se quiseres.

Para experimentar no mesmo computador, usa duas janelas de perfis distintos (por exemplo, uma normal e outra privada). A aplicação guarda o token da sala no armazenamento local do navegador para recuperar a sessão; dois separadores do mesmo perfil são o mesmo participante.

## Funcionalidades

- Landing page romântica, responsiva, com ilustrações SVG originais, paleta de rosa pastel e bordô e suporte a movimento reduzido.
- Sala privada de dois jogadores, convite por URL imprevisível, partilha nativa (quando suportada) e WhatsApp.
- Comunicação real em tempo real via SSE (Server-Sent Events) autenticada e pedidos HTTP. Reconexão automática; o servidor preserva o progresso, pausa o jogo quando detecta uma desconexão e ajusta os prazos ao reconectar.
- Modo sincronizado padrão ou livre, sem tempo/15/30/60 segundos, ordem comum e baralhamento opcional.
- Escolhas temporárias privadas e confirmação irrevogável; o servidor tenta registar a última escolha temporária recebida antes do prazo, ou regista ausência de resposta. Em caso de interrupção de ligação, uma escolha que não chegou ao servidor não pode ser recuperada automaticamente.
- SQLite com respostas separadas do estado da sala; tokens individuais verificados no servidor, limite de dois participantes, validação, prevenção de duplicados, expiração de 48 horas.
- Revelação sincronizada, cálculo sobre respostas comparáveis, percentagem nula quando não existe comparação, empates por categoria, 30 comparações lado a lado adaptadas ao ecrã, filtros e reflexões educativas.
- Cartão PNG sem nomes nem respostas, partilha explícita do resumo, e nova sessão segura quando ambos concordam em jogar de novo.

## Arquitectura

```text
client/public/    Interface, estilos, ilustrações e cliente SSE
server/src/       API HTTP, sessões, regras do jogo e persistência
shared/           Banco das 30 perguntas, opções, categorias
tests/            Testes unitários e integração real por HTTP/SSE
```

Escolheu-se JavaScript moderno sem dependências externas, Node HTTP/SSE e SQLite nativo para simplificar a instalação e evitar a necessidade de um serviço de terceiros. As perguntas, a lógica de jogo e a interface estão separadas. O servidor é a fonte de verdade.

## Variáveis de ambiente

| Variável | Por defeito | Descrição |
| --- | --- | --- |
| PORT | 3000 | Porta HTTP do servidor |
| DB_PATH | data/game.sqlite | Caminho persistente para a base de dados SQLite |

## Testes

```bash
npm test
```

Os testes cobrem as 30 perguntas, modo sincronizado, modo livre, percentagens 100% e 0%, dados incomparáveis, empates, privacidade antes da revelação, limitação de dois jogadores, respostas duplicadas, autenticação, expiração, reconexão, consentimento em nova partida e uma partida real de 30 perguntas em duas ligações HTTP/SSE distintas.

### Validação manual antes de publicar

- Em dois telemóveis independentes, abrir o mesmo link HTTPS; testar Safari e Chrome, com e sem cronómetro.
- Verificar ligação, contagem, progresso, espera, diferenças e revelação final.
- Testar perda de Internet, voltar à mesma sala, expiração, partilha e imagem PNG.
- Verificar teclado, foco, leitor de ecrã, contraste, movimento reduzido e ausência de scroll horizontal.
- O cartão partilhável não contém respostas ou nomes; verificar que nenhuma escolha alheia chega na resposta da API antes de ambos terminarem.

## Publicar online

O GitHub guarda o código; **não hospeda o servidor Node.js**. GitHub Pages por si só não suporta este jogo multiplayer.

Usa um alojamento que execute Node.js 24 com uma única instância de servidor de longa duração e um volume persistente para SQLite. Define `PORT` conforme o serviço e `DB_PATH` dentro do volume montado. Publica através de HTTPS. O proxy deve permitir conexões SSE longas, sem buffering nem cache, e encaminhar os pedidos para a mesma instância. Não publicar ficheiros da base de dados, tokens ou variáveis de ambiente no GitHub.

Alternativamente, com Docker:

```bash
docker build -t e-traicao-ou-nao .
docker run --rm -p 3000:3000 -v couple-data:/app/data e-traicao-ou-nao
```

O código é adequado a uma primeira publicação de instância única. Antes de aumentar a escala, substituir presença em memória por um serviço partilhado, ajustar limites de pedidos e utilizar uma base de dados e coordenação de eventos apropriadas para várias instâncias. Definir políticas de retenção, backups e monitorização de disponibilidade. Evitar recolher nomes completos ou outros dados pessoais desnecessários.

## Privacidade e responsabilidade

Os convites são segredos partilháveis; partilha apenas com o parceiro. Os tokens individuais são guardados no armazenamento do navegador e os tokens de autenticação são verificados por hash na base de dados. Os dados são apagados automaticamente após 48 horas, quando o servidor está em execução. Não são publicados resultados automaticamente.

O jogo é para conversar, não para acusar, controlar ou vigiar alguém. Uma resposta diferente não significa infidelidade. O consentimento, a autonomia, a privacidade e os acordos voluntários devem ser respeitados.
