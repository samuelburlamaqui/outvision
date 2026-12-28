// Lê a primeira aba de um arquivo .xlsx (Excel, Google Planilhas, LibreOffice) direto no navegador,
// sem biblioteca externa: o .xlsx é um zip com XML dentro.
// Uso: const linhas = await lerPlanilha(arrayBuffer)  →  [[célula, ...], ...]
// Células de data viram Date (UTC); números, Number; o resto, texto.
(function () {
  "use strict";
  const dec = new TextDecoder();

  async function inflar(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("Este navegador não abre arquivos .xlsx. Atualize o navegador e tente de novo.");
    const fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  }

  function abrirZip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let fim = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw new Error("O arquivo não é uma planilha .xlsx.");
    const arquivos = new Map();
    let p = dv.getUint32(fim + 16, true);
    for (let k = 0, n = dv.getUint16(fim + 10, true); k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("A planilha parece danificada.");
      const lNome = dv.getUint16(p + 28, true), lExtra = dv.getUint16(p + 30, true), lComent = dv.getUint16(p + 32, true);
      arquivos.set(dec.decode(u8.subarray(p + 46, p + 46 + lNome)).toLowerCase(),
        { metodo: dv.getUint16(p + 10, true), tamanho: dv.getUint32(p + 20, true), local: dv.getUint32(p + 42, true) });
      p += 46 + lNome + lExtra + lComent;
    }
    return async (nome) => {
      const a = arquivos.get(nome.toLowerCase());
      if (!a) return null;
      const ini = a.local + 30 + dv.getUint16(a.local + 26, true) + dv.getUint16(a.local + 28, true);
      const dados = u8.subarray(ini, ini + a.tamanho);
      if (a.metodo === 0) return dec.decode(dados);
      if (a.metodo === 8) return dec.decode(await inflar(dados));
      throw new Error("A planilha usa uma compressão que não é reconhecida.");
    };
  }

  const xml = (txt) => new DOMParser().parseFromString(txt, "application/xml");
  const tags = (no, nome) => Array.from(no.getElementsByTagNameNS("*", nome));
  // texto de <t> (inclusive em trechos com formatação <r>), sem a leitura fonética <rPh>
  const textoDe = (no) => tags(no, "t").filter((t) => !t.closest || !t.closest("rPh")).map((t) => t.textContent).join("");

  function colunaDe(ref) {
    let n = 0;
    for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  // formatos de número que são datas: os de fábrica (14–22, 45–47) e os próprios com d/m/y
  function estilosDeData(doc) {
    if (!doc) return new Set();
    const proprios = new Map(tags(doc, "numFmt").map((f) => [f.getAttribute("numFmtId"), f.getAttribute("formatCode") || ""]));
    const ehData = (id) => {
      const n = Number(id);
      if ((n >= 14 && n <= 22) || (n >= 45 && n <= 47)) return true;
      const cod = (proprios.get(String(id)) || "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
      return /[dmy]/i.test(cod) && !/^[#0.,%\s]*$/.test(cod);
    };
    const xfs = tags(doc, "cellXfs")[0];
    const datas = new Set();
    if (xfs) tags(xfs, "xf").forEach((xf, i) => { if (ehData(xf.getAttribute("numFmtId"))) datas.add(i); });
    return datas;
  }

  async function lerPlanilha(buf) {
    const ler = abrirZip(buf);
    const livro = await ler("xl/workbook.xml");
    if (!livro) throw new Error("O arquivo não é uma planilha .xlsx.");
    const docLivro = xml(livro);
    const aba = tags(docLivro, "sheet")[0];
    if (!aba) throw new Error("A planilha não tem nenhuma aba.");
    const rid = aba.getAttribute("r:id") || aba.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rels = xml(await ler("xl/_rels/workbook.xml.rels") || "<r/>");
    const rel = tags(rels, "Relationship").find((r) => r.getAttribute("Id") === rid);
    let alvo = rel ? rel.getAttribute("Target") : "worksheets/sheet1.xml";
    alvo = alvo.startsWith("/") ? alvo.slice(1) : "xl/" + alvo.replace(/^\.\//, "");
    const txtAba = await ler(alvo);
    if (!txtAba) throw new Error("Não foi possível abrir a primeira aba da planilha.");
    const txtTextos = await ler("xl/sharedStrings.xml");
    const textos = txtTextos ? tags(xml(txtTextos), "si").map(textoDe) : [];
    const datas = estilosDeData(xml(await ler("xl/styles.xml") || "<s/>"));
    const pr = tags(docLivro, "workbookPr")[0];
    const base1904 = pr && /^(1|true)$/.test(pr.getAttribute("date1904") || "");
    const origem = base1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);

    const linhas = [];
    for (const row of tags(xml(txtAba), "row")) {
      const r = (Number(row.getAttribute("r")) || linhas.length + 1) - 1;
      const cel = [];
      let pos = 0;
      for (const c of tags(row, "c")) {
        const ref = c.getAttribute("r");
        const col = ref ? colunaDe(ref) : pos;
        pos = col + 1;
        const t = c.getAttribute("t"), v = tags(c, "v")[0];
        const bruto = v ? v.textContent : "";
        let val = null;
        if (t === "s") val = textos[Number(bruto)] ?? "";
        else if (t === "inlineStr") val = textoDe(tags(c, "is")[0] || c);
        else if (t === "b") val = bruto === "1";
        else if (t === "str" || t === "e") val = bruto;
        else if (t === "d") val = bruto ? new Date(bruto) : null;
        else if (bruto !== "") {
          const n = Number(bruto);
          val = datas.has(Number(c.getAttribute("s"))) && isFinite(n) ? new Date(origem + Math.round(n * 86400000)) : n;
        }
        cel[col] = val;
      }
      linhas[r] = Array.from(cel, (x) => (x === undefined ? null : x));
    }
    return Array.from(linhas, (x) => x || []);
  }

  window.lerPlanilha = lerPlanilha;
})();
