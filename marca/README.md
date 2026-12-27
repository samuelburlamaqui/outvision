# Marca — radar de obras

![logo](logo-horizontal-claro.png)

Radar em volume (disco azul, aro claro, varredura vermelha com brilho) + "radar" e "DE OBRAS"
na mesma largura, com o traço vermelho antes de "DE OBRAS". Textos já em curvas.
Origem: `logo-principal-card.svg`, do designer (guia de implementação e identidade visual).

## Arquivos

| Arquivo | Uso |
|---|---|
| `logo-horizontal-claro.svg` / `.png` | Logo em fundo claro (texto azul-marinho) |
| `logo-horizontal-escuro.svg` / `.png` | Logo em fundo escuro (texto branco e creme) |
| `logo-vertical-claro.svg` / `logo-vertical-escuro.svg` | Versão vertical |
| `icone-claro.svg` / `icone-escuro.svg` | Só o radar (sombra própria para cada fundo) |
| `nome-claro.svg` / `nome-escuro.svg` | Só o nome ("radar" + traço + "DE OBRAS") |
| `icone-app.svg` / `icone-app-512.png` | Ícone de app (quadrado vermelho) |
| `favicon.svg` | Versão simplificada para 16–32 px (sem brilho nem sombra) |
| `perfil-vermelho` / `perfil-azul` (`.svg`, `.png`) | Foto de perfil (Instagram, WhatsApp) |
| `logo-principal-card.svg` | Cartão original do designer |
| `gerar_marca.py` | Monta todas as versões a partir do cartão original |

## Cores

| Nome | Hex | Uso |
|---|---|---|
| Azul padrão | `#1C2238` | Títulos, botões primários, detalhes, contadores |
| Azul profundo | `#0F1326` | Fim do degradê escuro |
| Azul médio | `#2D3659` | Início do degradê escuro |
| Azul do radar | `#3E4B7A` | Realce do ícone |
| Creme da marca | `#CCC8B9` | Texto sobre azul, base do fundo creme |
| Creme claro | `#F4F2EC` | Cabeçalho de tabela, barras, cartões de apoio |
| Vermelho de destaque | `#F5332C` | Só linhas finas, pontos e destaques pontuais |
| Vermelho do botão | `#E02A22` | Fim do degradê vermelho (ícone, botão de entrar) |
| Cinza médio | `#5F6475` sobre branco · `#4A4D5C` sobre creme | Textos secundários |
| Borda | `#E4E1D6` | Bordas de cartões e tabela |

O vermelho de destaque não serve para texto pequeno (contraste 3,9:1 sobre branco).
Para links em vermelho, use `#C21F18`.

## Tipografia

- **Urbanist** (Google Fonts, gratuita), pesos 500 e 700 — única fonte do sistema.

## Uso

- Área de respiro: pelo menos 1/4 do diâmetro do ícone ao redor da logo.
- Tamanho mínimo: logo horizontal 150 px de largura; ícone 40 px.
- Texto branco em fundo escuro; azul-marinho em fundo claro.
- Não esticar, girar, aplicar sombras extras nem trocar as cores.
