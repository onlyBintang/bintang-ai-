/**
 * Bintang AI Universal File Studio & Smart Action URL Builder.
 * Generates genuine downloadable files 100% in the browser (zero server overhead):
 * - Microsoft Word (.docx — ECMA-376 Office Open XML)
 * - Microsoft Excel (.xlsx — ECMA-376 Office Open XML)
 * - CSV Spreadsheet (.csv with UTF-8 BOM for Excel)
 * - Markdown (.md) & Multi-File Archive (.zip)
 * - High-Resolution PNG Image Converter (for Nano Banana & SVG Artwork)
 * - Editable Print-Ready PDF HTML Builder
 * - 1-Click Google Workspace / Maps / YouTube / Travel Action URLs
 */

// ---------------------------------------------------------------------------
// 1. Pure-JS PKZIP Builder (CRC-32 + Store Method 0) for .zip, .docx, .xlsx
// ---------------------------------------------------------------------------
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBlob(files, mimeType = "application/zip") {
  const encoder = new TextEncoder();
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes =
      file.data instanceof Uint8Array ? file.data : encoder.encode(String(file.data || ""));
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression: 0 (Store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5921, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    // Central Directory File Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5921, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const ch of centralChunks) centralSize += ch.length;

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localChunks, ...centralChunks, eocd], { type: mimeType });
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 400);
}

export function slugifyFilename(title, fallback = "bintang_ai_dokumen") {
  const clean = String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 42);
  return clean || fallback;
}

function escapeXml(str) {
  return String(str || "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function stripInlineMd(str) {
  return String(str || "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .trim();
}

// ---------------------------------------------------------------------------
// 2. Microsoft Word (.docx) Exporter
// ---------------------------------------------------------------------------
function buildDocxRunsXml(lineText, defaultColor = "1E293B", defaultSizeHalfPt = 22) {
  const parts = String(lineText || "").split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  let xml = "";
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**")) {
      const inner = escapeXml(part.slice(2, -2));
      xml += `<w:r><w:rPr><w:b/><w:color w:val="${defaultColor}"/><w:sz w:val="${defaultSizeHalfPt}"/></w:rPr><w:t xml:space="preserve">${inner}</w:t></w:r>`;
    } else if (part.startsWith("`") && part.endsWith("`")) {
      const inner = escapeXml(part.slice(1, -1));
      xml += `<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:color w:val="1D4ED8"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${inner}</w:t></w:r>`;
    } else {
      const inner = escapeXml(part.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)"));
      xml += `<w:r><w:rPr><w:color w:val="${defaultColor}"/><w:sz w:val="${defaultSizeHalfPt}"/></w:rPr><w:t xml:space="preserve">${inner}</w:t></w:r>`;
    }
  }
  return xml || `<w:r><w:t></w:t></w:r>`;
}

export function exportToDocx(title, markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const bodyParts = [];

  // Document Eyebrow & Main Title Header
  bodyParts.push(
    `<w:p><w:pPr><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="2563EB"/><w:sz w:val="18"/></w:rPr><w:t>DOKUMEN BINTANG AI</w:t></w:r></w:p>`
  );
  bodyParts.push(
    `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="6" w:color="1D4ED8"/></w:pBdr><w:spacing w:after="220"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="36"/></w:rPr><w:t>${escapeXml(
      title || "Dokumen Bintang AI"
    )}</w:t></w:r></w:p>`
  );

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Code block
    if (/^```/.test(line.trim())) {
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        bodyParts.push(
          `<w:p><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/><w:spacing w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:color w:val="0F172A"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve">${escapeXml(
            lines[i]
          )}</w:t></w:r></w:p>`
        );
        i++;
      }
      i++;
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const hm = line.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      const lvl = hm[1].length;
      const sz = lvl === 1 ? 32 : lvl === 2 ? 27 : 24;
      const col = lvl <= 2 ? "1E40AF" : "0F172A";
      bodyParts.push(
        `<w:p><w:pPr><w:spacing w:before="220" w:after="100"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${col}"/><w:sz w:val="${sz}"/></w:rPr><w:t>${escapeXml(
          stripInlineMd(hm[2])
        )}</w:t></w:r></w:p>`
      );
      i++;
      continue;
    }

    // Markdown Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => stripInlineMd(c));
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i++;
      }
      let tblXml = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="6" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="6" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr>`;
      tblXml += `<w:tr>${headers
        .map(
          (hCell) =>
            `<w:tc><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EFF6FF"/></w:tcPr><w:p><w:r><w:rPr><w:b/><w:color w:val="1E3A8A"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(
              hCell
            )}</w:t></w:r></w:p></w:tc>`
        )
        .join("")}</w:tr>`;
      for (const row of rows) {
        tblXml += `<w:tr>${headers
          .map(
            (_, idx) =>
              `<w:tc><w:p><w:r><w:rPr><w:color w:val="1E293B"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${escapeXml(
                row[idx] || ""
              )}</w:t></w:r></w:p></w:tc>`
          )
          .join("")}</w:tr>`;
      }
      tblXml += `</w:tbl><w:p/>`;
      bodyParts.push(tblXml);
      continue;
    }

    // Bullet or Numbered list item
    const bulletMatch = line.match(/^\s*([-*•]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      const marker = /^\d+\./.test(bulletMatch[1]) ? `${bulletMatch[1]} ` : "• ";
      bodyParts.push(
        `<w:p><w:pPr><w:ind w:left="360"/><w:spacing w:after="90"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="2563EB"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(
          marker
        )}</w:t></w:r>${buildDocxRunsXml(bulletMatch[2])}</w:p>`
      );
      i++;
      continue;
    }

    // Regular paragraph
    bodyParts.push(
      `<w:p><w:pPr><w:spacing w:after="130"/></w:pPr>${buildDocxRunsXml(line.replace(/^>\s?/, ""))}</w:p>`
    );
    i++;
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParts.join("\n    ")}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const blob = buildZipBlob(
    [
      { name: "[Content_Types].xml", data: contentTypesXml },
      { name: "_rels/.rels", data: relsXml },
      { name: "word/document.xml", data: documentXml },
    ],
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );

  triggerBlobDownload(blob, `${slugifyFilename(title)}.docx`);
}

// ---------------------------------------------------------------------------
// 3. Microsoft Excel (.xlsx) & CSV (.csv) Exporter
// ---------------------------------------------------------------------------
export function extractTablesFromMarkdown(markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const tables = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => stripInlineMd(c));
      const headers = parseRow(line);
      i += 2;
      const rows = [headers];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i++;
      }
      tables.push(rows);
      continue;
    }
    i++;
  }

  if (tables.length > 0) return tables[0];

  // Fallback: turn structured bullet points / lines into clean 2-column rows
  const fallbackRows = [["No", "Uraian / Konten"]];
  let rowNum = 1;
  for (const raw of lines) {
    const clean = stripInlineMd(raw.replace(/^(#{1,4}|[-*•]|\d+\.)\s+/, ""));
    if (!clean || clean.startsWith("```")) continue;
    if (clean.includes(": ")) {
      const [k, ...rest] = clean.split(": ");
      fallbackRows.push([k.trim(), rest.join(": ").trim()]);
    } else {
      fallbackRows.push([String(rowNum++), clean]);
    }
  }
  return fallbackRows;
}

function colIndexToLetter(colIdx) {
  let n = colIdx;
  let letters = "";
  while (n >= 0) {
    letters = String.fromCharCode((n % 26) + 65) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
}

export function exportToXlsx(title, markdownText) {
  const rows = extractTablesFromMarkdown(markdownText);
  let sheetDataXml = "";

  rows.forEach((cols, rIdx) => {
    const rowNumber = rIdx + 1;
    let cellsXml = "";
    cols.forEach((val, cIdx) => {
      const ref = `${colIndexToLetter(cIdx)}${rowNumber}`;
      const strVal = String(val ?? "").trim();
      const isPureNumber =
        rIdx > 0 && /^-?\d+(\.\d+)?$/.test(strVal) && strVal.length < 15;
      if (isPureNumber) {
        cellsXml += `<c r="${ref}"><v>${strVal}</v></c>`;
      } else {
        cellsXml += `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
          strVal
        )}</t></is></c>`;
      }
    });
    sheetDataXml += `<row r="${rowNumber}">${cellsXml}</row>`;
  });

  const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetDataXml}</sheetData>
</worksheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Data Bintang AI" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const blob = buildZipBlob(
    [
      { name: "[Content_Types].xml", data: contentTypesXml },
      { name: "_rels/.rels", data: relsXml },
      { name: "xl/workbook.xml", data: workbookXml },
      { name: "xl/_rels/workbook.xml.rels", data: workbookRelsXml },
      { name: "xl/worksheets/sheet1.xml", data: worksheetXml },
    ],
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );

  triggerBlobDownload(blob, `${slugifyFilename(title, "bintang_data")}.xlsx`);
}

export function exportToCsv(title, markdownText) {
  const rows = extractTablesFromMarkdown(markdownText);
  const csvBody = rows
    .map((cols) =>
      cols
        .map((c) => {
          const s = String(c ?? "");
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(",")
    )
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8" });
  triggerBlobDownload(blob, `${slugifyFilename(title, "bintang_data")}.csv`);
}

export function exportToMarkdown(title, markdownText) {
  const blob = new Blob([String(markdownText || "")], { type: "text/markdown;charset=utf-8" });
  triggerBlobDownload(blob, `${slugifyFilename(title)}.md`);
}

// ---------------------------------------------------------------------------
// 4. Multi-File Archive (.zip) Exporter
// ---------------------------------------------------------------------------
const EXT_MAP = {
  html: "html",
  htm: "html",
  css: "css",
  javascript: "js",
  js: "js",
  jsx: "jsx",
  typescript: "ts",
  ts: "ts",
  tsx: "tsx",
  python: "py",
  py: "py",
  cpp: "cpp",
  c: "c",
  java: "java",
  json: "json",
  sql: "sql",
  svg: "svg",
  xml: "xml",
  yaml: "yaml",
  yml: "yml",
  sh: "sh",
  bash: "sh",
  powershell: "ps1",
};

export function exportToZip(title, markdownText) {
  const baseSlug = slugifyFilename(title, "bintang_paket");
  const files = [{ name: `${baseSlug}.md`, data: String(markdownText || "") }];

  const codeBlockRe = /```([\w+-]*)\n([\s\S]*?)```/g;
  let match;
  let idx = 1;
  while ((match = codeBlockRe.exec(String(markdownText || ""))) !== null) {
    const lang = (match[1] || "txt").toLowerCase();
    if (lang === "bintang-actions") continue;
    const ext = EXT_MAP[lang] || "txt";
    const fname = idx === 1 && ext === "html" ? "index.html" : `file_${idx}.${ext}`;
    files.push({ name: fname, data: match[2] });
    idx++;
  }

  const blob = buildZipBlob(files, "application/zip");
  triggerBlobDownload(blob, `${baseSlug}.zip`);
}

// ---------------------------------------------------------------------------
// 5. Instant iOS/Android-Safe Image Downloader (Raster Binary + SVG Fallback)
// ---------------------------------------------------------------------------
function dataUrlToBlob(dataUrl) {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(0, commaIdx);
  const b64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+)/i);
  const mime = mimeMatch ? mimeMatch[1].toLowerCase() : "image/png";
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
}

export function downloadImageAsPng(dataUrl, baseFilename = "bintang_ai_gambar") {
  return new Promise((resolve, reject) => {
    if (!dataUrl) {
      reject(new Error("Data gambar kosong."));
      return;
    }
    const cleanBase = slugifyFilename(baseFilename.replace(/\.\w+$/, ""), "bintang_ai_gambar");

    // Fast synchronous binary Blob download for PNG, JPEG, WEBP (100% reliable on iOS Safari!)
    if (dataUrl.startsWith("data:image/") && !dataUrl.startsWith("data:image/svg")) {
      try {
        const parsed = dataUrlToBlob(dataUrl);
        if (parsed) {
          const ext = parsed.mime.includes("jpeg") || parsed.mime.includes("jpg")
            ? "jpg"
            : parsed.mime.includes("webp")
            ? "webp"
            : "png";
          triggerBlobDownload(parsed.blob, `${cleanBase}.${ext}`);
          resolve();
          return;
        }
      } catch (_) {}
    }

    // SVG data URL -> rasterize to PNG via Blob ObjectURL (no crossOrigin taint on iOS WebKit),
    // with automatic direct .svg file fallback if WebKit blocks canvas rasterization.
    let svgBlobInfo = null;
    let srcToLoad = dataUrl;
    let tempObjUrl = null;
    if (dataUrl.startsWith("data:image/svg")) {
      try {
        svgBlobInfo = dataUrlToBlob(dataUrl);
        if (svgBlobInfo) {
          tempObjUrl = URL.createObjectURL(svgBlobInfo.blob);
          srcToLoad = tempObjUrl;
        }
      } catch (_) {}
    }

    const cleanup = () => {
      if (tempObjUrl) {
        setTimeout(() => URL.revokeObjectURL(tempObjUrl), 500);
      }
    };

    const fallbackDownloadSvg = () => {
      cleanup();
      if (svgBlobInfo) {
        triggerBlobDownload(svgBlobInfo.blob, `${cleanBase}.svg`);
        resolve();
      } else {
        reject(new Error("Gambar gagal diproses. Silakan ketuk 'Buat Ulang' untuk membuat gambar baru."));
      }
    };

    const img = new Image();
    if (!srcToLoad.startsWith("data:") && !srcToLoad.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      try {
        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 1024;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob((blob) => {
          cleanup();
          if (!blob) {
            fallbackDownloadSvg();
            return;
          }
          triggerBlobDownload(blob, `${cleanBase}.png`);
          resolve();
        }, "image/png");
      } catch (_) {
        fallbackDownloadSvg();
      }
    };
    img.onerror = () => fallbackDownloadSvg();
    img.src = srcToLoad;
  });
}

// ---------------------------------------------------------------------------
// 6. Editable Print-Ready PDF HTML Converter (Matches Clean Blue PDF Style)
// ---------------------------------------------------------------------------
export function markdownToPrintableHtmlBody(markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;

  const fmtInline = (s) =>
    escapeXml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>'
      );

  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(escapeXml(lines[i]));
        i++;
      }
      i++;
      out.push(`<pre>${codeLines.join("\n")}</pre>`);
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const hm = line.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      const lvl = Math.min(hm[1].length + 1, 4);
      out.push(`<h${lvl}>${fmtInline(hm[2])}</h${lvl}>`);
      i++;
      continue;
    }
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => fmtInline(c.trim()));
      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i++;
      }
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows
          .map((r) => `<tr>${headers.map((_, idx) => `<td>${r[idx] || ""}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`
      );
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(`<li>${fmtInline(lines[i].replace(/^\s*[-*•]\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${fmtInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    out.push(`<p>${fmtInline(line.replace(/^>\s?/, ""))}</p>`);
    i++;
  }
  return out.join("\n");
}

export function printEditedDocumentToPdf(docTitle, docSubtitle, editedHtmlBody) {
  const win = window.open("", "_blank");
  if (!win) {
    window.print();
    return;
  }
  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeXml(docTitle || "Dokumen Bintang AI")}</title>
  <style>
    @page { size: A4; margin: 18mm 18mm 20mm 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Plus Jakarta Sans", "Segoe UI", Roboto, Arial, sans-serif;
      color: #1e293b;
      line-height: 1.62;
      font-size: 10.5pt;
      margin: 0;
      padding: 0;
    }
    .eyebrow {
      color: #2563eb;
      font-weight: 800;
      font-size: 8.5pt;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-bottom: 4px;
    }
    h1.doc-main-title {
      font-size: 20pt;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 6px 0;
      line-height: 1.25;
    }
    .doc-subtitle {
      color: #475569;
      font-size: 10pt;
      margin: 0 0 14px 0;
    }
    .title-rule {
      height: 2.5px;
      background: #1d4ed8;
      border: none;
      margin: 0 0 18px 0;
    }
    h2, h3, h4 {
      color: #1e40af;
      margin: 18px 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #cbd5e1;
      line-height: 1.35;
    }
    h2 { font-size: 13pt; }
    h3 { font-size: 11.2pt; border-bottom: none; margin-bottom: 4px; }
    p { margin: 0 0 10px; }
    ul, ol { margin: 0 0 12px; padding-left: 20px; }
    li { margin-bottom: 6px; }
    strong { color: #0f172a; }
    code {
      font-family: Consolas, monospace;
      background: #f1f5f9;
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 9.5pt;
    }
    pre {
      background: #0f172a;
      color: #f8fafc;
      padding: 12px;
      border-radius: 8px;
      overflow-x: auto;
      font-size: 9pt;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0 16px;
      font-size: 9.6pt;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 7px 10px;
      text-align: left;
    }
    th {
      background: #eff6ff;
      color: #1e3a8a;
      font-weight: 700;
    }
    .footer-note {
      margin-top: 22px;
      padding: 10px 14px;
      background: #f8fafc;
      border-left: 3.5px solid #2563eb;
      color: #334155;
      font-size: 9.2pt;
    }
  </style>
</head>
<body>
  <div class="eyebrow">DOKUMEN BINTANG AI</div>
  <h1 class="doc-main-title">${escapeXml(docTitle || "Dokumen Bintang AI")}</h1>
  ${docSubtitle ? `<p class="doc-subtitle">${escapeXml(docSubtitle)}</p>` : ""}
  <hr class="title-rule" />
  <div class="doc-body">${editedHtmlBody}</div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

// ---------------------------------------------------------------------------
// 7. Smart Action URL Builder (Gmail, Calendar, Maps, YouTube, Shopping, Travel)
// ---------------------------------------------------------------------------
export function buildSmartActionUrl(action) {
  if (!action || typeof action !== "object") return null;
  const type = String(action.type || "").toLowerCase();
  const q = encodeURIComponent(action.query || action.title || "");

  switch (type) {
    case "gmail": {
      const to = encodeURIComponent(action.to || "");
      const su = encodeURIComponent(action.subject || "");
      const body = encodeURIComponent(action.body || "");
      return `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${body}`;
    }
    case "calendar": {
      const text = encodeURIComponent(action.title || "Acara Bintang AI");
      const details = encodeURIComponent(action.details || "");
      const location = encodeURIComponent(action.location || "");
      const dates =
        action.start && action.end
          ? `&dates=${encodeURIComponent(`${action.start}/${action.end}`)}`
          : "";
      return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}${dates}&details=${details}&location=${location}`;
    }
    case "maps":
      return `https://www.google.com/maps/search/?api=1&query=${q}`;
    case "youtube":
      return `https://www.youtube.com/results?search_query=${q}`;
    case "ytmusic":
      return `https://music.youtube.com/search?q=${q}`;
    case "shopping":
      return `https://www.google.com/search?tbm=shop&q=${q}`;
    case "flights":
      return `https://www.google.com/travel/flights?q=${q}`;
    case "hotels":
      return `https://www.google.com/travel/hotels?q=${q}`;
    default:
      return action.url && /^https?:\/\//.test(action.url) ? action.url : null;
  }
}
