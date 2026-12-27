"""Monta as versões da marca nova a partir do SVG do designer (logo-principal-card.svg).
Uso: python gerar_marca_nova.py <svg de origem> <pasta de saída>"""
import re, sys, os
src, out = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()
defs = {m.group(1): m.group(0) for m in re.finditer(r'<(?:linearGradient|radialGradient|filter) id="([^"]+)".*?</(?:linearGradient|radialGradient|filter)>', s, re.S)}
ini = s.index('<circle cx="50" cy="50" r="44"'); fim = s.index('</g>', ini)
icone = s[ini:fim]                                   # o radar, em coordenadas 0–100 (centro 50,50; raio 44)
paths = re.findall(r'<path d="[^"]+" fill="[^"]+"(?: fill-opacity="[^"]+")?/>', s)
radar = next(p for p in paths if p.startswith('<path d="M161.03'))
deobras = next(p for p in paths if p.startswith('<path d="M185 '))
prosp = next(p for p in paths if p.startswith('<path d="M46.54'))
traco = '<rect x="161" y="137.0" width="16.0" height="3.0" rx="1.5" fill="#F5332C"/>'
cor = lambda p, c: re.sub(r'fill="[^"]+"', f'fill="{c}"', p, count=1)
def d(*ids): return "<defs>" + "".join(defs[i] for i in ids) + "</defs>"
def svg(vb, corpo, w=None, h=None, rotulo="radar de obras"):
    x, y, ww, hh = vb
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {ww} {hh}" width="{w or ww}" height="{h or hh}" role="img" aria-label="{rotulo}">' + corpo + "</svg>\n")
def salva(nome, txt): open(os.path.join(out, nome), "w", encoding="utf-8").write(txt)
VB_ICONE = (-12, -8, 124, 132)                       # inclui a sombra
for fundo, sombra in (("escuro", "fSh"), ("claro", "fShL")):
    salva(f"icone-{fundo}.svg", svg(VB_ICONE, d("gDisc", "gRim", "gSw", sombra, "fGlow") + f'<g filter="url(#{sombra})">{icone}</g>'))
    cr, cd = ("#FFFFFF", "#CCC8B9") if fundo == "escuro" else ("#1C2238", "#1C2238")
    palavra = cor(radar, cr) + traco + cor(deobras, cd)
    salva(f"nome-{fundo}.svg", svg((160, 80, 130, 64), palavra))
    # horizontal: ícone à esquerda, nome à direita (mesma proporção do cartão do designer)
    horiz = (d("gDisc", "gRim", "gSw", sombra, "fGlow") + f'<g transform="translate(72,70) scale(0.92)" filter="url(#{sombra})">{icone}</g>'
             + f'<g transform="translate(26,0)">{palavra}</g>')
    salva(f"logo-horizontal-{fundo}.svg", svg((64, 64, 258, 116), horiz))
    # vertical: ícone em cima, nome embaixo, centralizados
    vert = (d("gDisc", "gRim", "gSw", sombra, "fGlow") + f'<g transform="translate(30,0)" filter="url(#{sombra})">{icone}</g>'
            + f'<g transform="translate(-145,30)">{palavra}</g>')
    salva(f"logo-vertical-{fundo}.svg", svg((4, -8, 152, 190), vert))
# cartão principal do designer, como veio
salva("logo-principal-card.svg", s)
# ícone de app: quadrado vermelho com brilho e o radar no centro
app = (d("gDisc", "gRim", "gSw", "gOr", "gGl", "fSh2", "fGlow") + '<rect width="512" height="512" rx="114" fill="url(#gOr)"/>'
       + '<rect width="512" height="256" rx="114" fill="url(#gGl)"/>'
       + f'<g transform="translate(91,91) scale(3.3)" filter="url(#fSh2)">{icone}</g>')
salva("icone-app.svg", svg((0, 0, 512, 512), app))
# foto de perfil (Instagram, WhatsApp): círculo vermelho ou azul
salva("perfil-vermelho.svg", svg((0, 0, 512, 512), d("gDisc", "gRim", "gSw", "gOr", "fSh2", "fGlow") + '<circle cx="256" cy="256" r="256" fill="url(#gOr)"/>'
      + f'<g transform="translate(114,114) scale(2.84)" filter="url(#fSh2)">{icone}</g>'))
salva("perfil-azul.svg", svg((0, 0, 512, 512), d("gDisc", "gRim", "gSw", "gNavy", "fSh2", "fGlow") + '<circle cx="256" cy="256" r="256" fill="url(#gNavy)"/>'
      + f'<g transform="translate(114,114) scale(2.84)" filter="url(#fSh2)">{icone}</g>'))
# favicon simplificado (16–32 px): sem brilhos nem sombras, que viram borrão em tamanho pequeno
fav = ('<defs><linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF5A4F"/><stop offset="1" stop-color="#E02A22"/></linearGradient></defs>'
       '<rect width="64" height="64" rx="15" fill="url(#r)"/><circle cx="32" cy="32" r="22" fill="#1C2238"/>'
       '<circle cx="32" cy="32" r="13" fill="none" stroke="#CCC8B9" stroke-opacity=".55" stroke-width="2"/>'
       '<path d="M32 32 L54 32 A22 22 0 0 0 43 12.95 Z" fill="#F5332C" fill-opacity=".75"/>'
       '<path d="M32 32 L43 12.95" stroke="#FF8A80" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="32" r="3" fill="#FF5A4F"/>')
salva("favicon.svg", svg((0, 0, 64, 64), fav))
print("ok:", sorted(os.listdir(out)))
