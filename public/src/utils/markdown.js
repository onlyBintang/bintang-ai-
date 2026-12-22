/**
 * Rich Markdown & Code Block Renderer for Bintang AI.
 * Safely renders headings, bold/italic, inline code, tables, blockquotes, lists,
 * clickable links, and syntax-highlighted fenced code blocks with 1-click Copy buttons.
 */

import { h, useState } from "../lib/react-htm.js";

function highlightCodeTokens(code) {
  // Escape HTML entities first
  let escaped = code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Tokenize comments, strings, keywords, numbers, and function calls in one single pass
  // so replacements never corrupt already-inserted span tags.
  const tokenRegex =
    /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(def|class|return|if|elif|else|for|while|import|from|as|try|except|finally|with|async|await|yield|lambda|const|let|var|function|export|default|new|throw|catch|switch|case|break|continue|interface|type|public|private|protected|static|void|int|float|double|string|bool|boolean|true|false|null|None|True|False|SELECT|FROM|WHERE|INSERT|UPDATE|DELETE|JOIN|CREATE|TABLE)\b|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)(?=\s*\()/g;

  return escaped.replace(tokenRegex, (match, comment, str, kw, num, fnName) => {
    if (comment) return `<span class="tok-com">${comment}</span>`;
    if (str) return `<span class="tok-str">${str}</span>`;
    if (kw) return `<span class="tok-kw">${kw}</span>`;
    if (num) return `<span class="tok-num">${num}</span>`;
    if (fnName) return `<span class="tok-fn">${fnName}</span>`;
    return match;
  });
}

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {}
  };

  return h(
    "div",
    { className: "code-block-card" },
    h(
      "div",
      { className: "code-block-header" },
      h("span", { className: "code-lang-badge" }, language || "kode"),
      h(
        "button",
        { type: "button", className: "copy-code-btn", onClick: handleCopy },
        copied ? "✓ Tersalin!" : "Salin Kode"
      )
    ),
    h("pre", {
      className: "code-block-pre",
      dangerouslySetInnerHTML: { __html: highlightCodeTokens(code) },
    })
  );
}

function parseInline(text, keyPrefix = "inl") {
  if (!text) return null;
  const parts = [];
  // Match inline code, links, bold, italic
  const inlineRe =
    /(`[^`]+`)|(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)/g;

  let lastIdx = 0;
  let match;
  let idx = 0;

  while ((match = inlineRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    if (match[1]) {
      parts.push(
        h(
          "code",
          { key: `${keyPrefix}_c_${idx++}`, className: "md-inline-code" },
          match[1].slice(1, -1)
        )
      );
    } else if (match[2]) {
      parts.push(
        h(
          "a",
          {
            key: `${keyPrefix}_a_${idx++}`,
            href: match[4],
            target: "_blank",
            rel: "noopener noreferrer",
          },
          match[3]
        )
      );
    } else if (match[5]) {
      parts.push(h("strong", { key: `${keyPrefix}_b_${idx++}` }, parseInline(match[6], `${keyPrefix}_bi_${idx}`)));
    } else if (match[7]) {
      parts.push(h("em", { key: `${keyPrefix}_i_${idx++}` }, match[8]));
    }
    lastIdx = inlineRe.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

function renderMarkdownBlocks(markdownText) {
  const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
  const elements = [];
  let i = 0;
  let keyCounter = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block ```lang
    const fenceMatch = line.match(/^```([\w+-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "text";
      const codeLines = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      elements.push(
        h(CodeBlock, {
          key: `cb_${keyCounter++}`,
          language: lang,
          code: codeLines.join("\n"),
        })
      );
      continue;
    }

    // Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      elements.push(
        h(`h${level}`, { key: `h_${keyCounter++}` }, parseInline(headingMatch[2], `hk_${keyCounter}`))
      );
      i++;
      continue;
    }

    // Horizontal Rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      elements.push(h("hr", { key: `hr_${keyCounter++}`, style: { borderColor: "var(--border-subtle)", opacity: 0.4 } }));
      i++;
      continue;
    }

    // Markdown Table
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (rowStr) =>
        rowStr
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(line);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i++;
      }
      elements.push(
        h(
          "div",
          { key: `tbl_${keyCounter++}`, className: "md-table-wrap" },
          h(
            "table",
            { className: "md-table" },
            h(
              "thead",
              null,
              h(
                "tr",
                null,
                headers.map((th, idx) => h("th", { key: idx }, parseInline(th, `th_${keyCounter}_${idx}`)))
              )
            ),
            h(
              "tbody",
              null,
              rows.map((r, rIdx) =>
                h(
                  "tr",
                  { key: rIdx },
                  r.map((td, cIdx) => h("td", { key: cIdx }, parseInline(td, `td_${keyCounter}_${rIdx}_${cIdx}`)))
                )
              )
            )
          )
        )
      );
      continue;
    }

    // Blockquote
    if (line.trim().startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      elements.push(
        h("blockquote", { key: `bq_${keyCounter++}` }, parseInline(quoteLines.join(" "), `bqk_${keyCounter}`))
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ""));
        i++;
      }
      elements.push(
        h(
          "ul",
          { key: `ul_${keyCounter++}` },
          items.map((it, idx) => h("li", { key: idx }, parseInline(it, `uli_${keyCounter}_${idx}`)))
        )
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      elements.push(
        h(
          "ol",
          { key: `ol_${keyCounter++}` },
          items.map((it, idx) => h("li", { key: idx }, parseInline(it, `oli_${keyCounter}_${idx}`)))
        )
      );
      continue;
    }

    // Regular paragraph (combine consecutive normal lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith(">")
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    elements.push(
      h("p", { key: `p_${keyCounter++}` }, parseInline(paraLines.join("\n"), `pk_${keyCounter}`))
    );
  }

  return elements;
}

export function MarkdownContent({ content }) {
  return h("div", { className: "md-content" }, renderMarkdownBlocks(content));
}

export function stripMarkdownForSpeech(markdown) {
  return String(markdown || "")
    .replace(/```[\s\S]*?```/g, " Blok kode disertakan di layar. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#*_~>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
