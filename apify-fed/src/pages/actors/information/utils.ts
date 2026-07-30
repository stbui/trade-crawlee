/**
 * Information 页工具函数
 */
export type Tab = 'readme' | 'changelog' | 'input' | 'output'



export interface TocItem { id: string; text: string; depth: number }

export function mdToHtml(md: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  let html = '';
  const lines = md.split('\n');
  let i = 0;
  let inCode = false;
  let codeBuf: string[] = [];
  let codeLang = '';
  let inTable = false;
  let tableHtml = '';

  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const inline = (s: string): string => {
    let r = escape(s);
    // 图片 ![alt](url)
    r = r.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />');
    // 链接 [text](url)
    r = r.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    // 加粗 **text**
    r = r.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // 斜体 *text*
    r = r.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    // 行内代码 `code`
    r = r.replace(/`([^`]+)`/g, '<code>$1</code>');
    return r;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 代码块
    if (trimmed.startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeLang = trimmed.slice(3).trim();
        codeBuf = [];
        i++;
        continue;
      } else {
        inCode = false;
        const langAttr = codeLang ? ` class="language-${escape(codeLang)}"` : '';
        html += `<pre><code${langAttr}>${escape(codeBuf.join('\n'))}</code></pre>\n`;
        i++;
        continue;
      }
    }
    if (inCode) { codeBuf.push(line); i++; continue; }

    // 表格
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      if (!inTable) {
        inTable = true;
        tableHtml = '<table><thead>';
        const cells = trimmed.split('|').filter(Boolean);
        tableHtml += `<tr>${  cells.map(c => `<th>${inline(c.trim())}</th>`).join('')  }</tr>`;
        i++;
        // 跳过分隔行
        if (i < lines.length && /^[\s|:-]+$/.test(lines[i])) i++;
        tableHtml += '</thead><tbody>';
        while (i < lines.length) {
          const l = lines[i].trim();
          if (!l.startsWith('|') || !l.endsWith('|')) break;
          const row = l.split('|').filter(Boolean);
          tableHtml += `<tr>${  row.map(c => `<td>${inline(c.trim())}</td>`).join('')  }</tr>`;
          i++;
        }
        tableHtml += '</tbody></table>';
        html += tableHtml;
        inTable = false;
        continue;
      }
    }
    if (inTable) { i++; continue; }

    // 空行
    if (!trimmed) { html += '\n'; i++; continue; }

    // 标题
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const depth = hMatch[1].length;
      const text = hMatch[2].trim();
      const id = text.toLowerCase().replace(/[^a-z0-9一-鿿]+/g, '-').replace(/(^-|-$)/g, '');
      toc.push({ id, text, depth });
      html += `<h${depth} id="${id}">${inline(text)}</h${depth}>\n`;
      i++; continue;
    }

    // 水平线
    if (/^[-*_]{3,}$/.test(trimmed)) { html += '<hr />\n'; i++; continue; }

    // 引用
    if (trimmed.startsWith('> ')) {
      let quote = '';
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quote += `${inline(lines[i].trim().slice(2))  } `;
        i++;
      }
      html += `<blockquote>${quote.trim()}</blockquote>\n`;
      continue;
    }

    // 无序列表
    if (trimmed.match(/^[-*+]\s/)) {
      html += '<ul>\n';
      while (i < lines.length) {
        const l = lines[i].trim();
        const m = l.match(/^[-*+]\s+(.+)$/);
        if (!m) break;
        html += `<li>${inline(m[1])}</li>\n`;
        i++;
      }
      html += '</ul>\n';
      continue;
    }

    // 有序列表
    if (trimmed.match(/^\d+\.\s/)) {
      html += '<ol>\n';
      while (i < lines.length) {
        const l = lines[i].trim();
        const m = l.match(/^\d+\.\s+(.+)$/);
        if (!m) break;
        html += `<li>${inline(m[1])}</li>\n`;
        i++;
      }
      html += '</ol>\n';
      continue;
    }

    // 段落（合并连续行）
    let para = '';
    while (i < lines.length) {
      const l = lines[i];
      if (!l.trim() && para) break;
      if (l.trim().startsWith('```') || l.trim().startsWith('|')) break;
      if (l.trim().match(/^#|^[-*+]\s|^\d+\.\s|^> /)) break;
      para += (para ? ' ' : '') + l.trim();
      i++;
    }
    if (para) html += `<p>${inline(para)}</p>\n`;
    else i++;
  }

  return { html, toc };
}

/* ================================================================
   主组件
   ================================================================ */

