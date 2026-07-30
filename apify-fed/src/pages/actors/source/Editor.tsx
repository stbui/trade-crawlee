/**
 * 轻量级代码编辑器 — react-simple-code-editor + Prism
 *
 * 替换原有的 CodeMirror 6 裸配置，大幅减小包体积并简化维护。
 */
import Prism from 'prismjs';
import { useRef, useMemo } from 'react';
import Editor from 'react-simple-code-editor';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-json';
import 'prismjs/themes/prism.css';

export type EditorLang = 'javascript' | 'json' | 'markdown'

interface CodeEditorProps {
  value: string
  onChange: (value: string) => void
  language: EditorLang
  readOnly?: boolean
  onSave?: () => void
}

/** Prism 语法高亮函数 */
function highlightCode(code: string, lang: EditorLang): string {
  if (!code) return '';
  try {
    if (lang === 'json') return Prism.highlight(code, Prism.languages.json!, 'json');
    return Prism.highlight(code, Prism.languages.javascript!, 'javascript');
  } catch {
    return code;
  }
}

const EDITOR_PADDING = 16;
const GUTTER_WIDTH = 52;
const FONT_SIZE = '14px';
const LINE_HEIGHT = 1.6;

export default function CodeEditor({ value, onChange, language, readOnly, onSave }: CodeEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => value.split('\n'), [value]);
  const lineCount = lines.length;

  return (
    <div
      ref={editorRef}
      className="code-editor-wrapper"
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
          e.preventDefault();
          onSave?.();
        }
      }}
    >
      {/* 行号栏 */}
      <div className="code-editor-gutter" aria-hidden="true">
        {lines.map((_, i) => (
          <div key={i} className="code-editor-ln">{i + 1}</div>
        ))}
      </div>

      {/* 代码编辑区 */}
      <div className="code-editor-editor">
        <Editor
          value={value}
          onValueChange={onChange}
          highlight={code => highlightCode(code, language)}
          padding={EDITOR_PADDING}
          readOnly={readOnly}
          textareaClassName="code-editor-textarea"
          style={{
            fontFamily: "'SF Mono','IBM Plex Mono','Fira Code',monospace",
            fontSize: FONT_SIZE,
            lineHeight: LINE_HEIGHT,
            minHeight: '100%',
          }}
        />
      </div>

      <style>{`
        .code-editor-wrapper {
          flex: 1; overflow: auto; display: flex;
          position: relative; background: #fff;
        }
        .code-editor-gutter {
          flex-shrink: 0; width: ${GUTTER_WIDTH}px; overflow: hidden;
          padding: ${EDITOR_PADDING}px 0 0 0;
          text-align: right; user-select: none;
          color: #8c959f; background: #f6f8fa;
          border-right: 1px solid #e6e8ea;
          position: sticky; left: 0; z-index: 1;
          font-family: "'SF Mono','IBM Plex Mono','Fira Code',monospace";
          font-size: ${FONT_SIZE}; line-height: ${LINE_HEIGHT};
        }
        .code-editor-gutter .code-editor-ln {
          padding: 0 12px 0 0;
          min-height: calc(${FONT_SIZE} * ${LINE_HEIGHT});
        }
        .code-editor-editor {
          flex: 1; min-width: 0;
          font-family: "'SF Mono','IBM Plex Mono','Fira Code',monospace";
          font-size: ${FONT_SIZE}; line-height: ${LINE_HEIGHT};
        }
        .code-editor-editor pre {
          margin: 0 !important;
          background: transparent !important;
        }
        .code-editor-textarea {
          outline: none !important;
          caret-color: #1f2328;
        }
        /* Prism 自定义主题 — 适配编辑器白色背景 */
        .code-editor-wrapper .token.comment,
        .code-editor-wrapper .token.prolog,
        .code-editor-wrapper .token.doctype,
        .code-editor-wrapper .token.cdata { color: #6e7781; }
        .code-editor-wrapper .token.punctuation { color: #656d76; }
        .code-editor-wrapper .token.property,
        .code-editor-wrapper .token.tag,
        .code-editor-wrapper .token.boolean,
        .code-editor-wrapper .token.number,
        .code-editor-wrapper .token.constant,
        .code-editor-wrapper .token.symbol,
        .code-editor-wrapper .token.deleted { color: #cf222e; }
        .code-editor-wrapper .token.selector,
        .code-editor-wrapper .token.attr-name,
        .code-editor-wrapper .token.string,
        .code-editor-wrapper .token.char,
        .code-editor-wrapper .token.builtin,
        .code-editor-wrapper .token.inserted { color: #116329; }
        .code-editor-wrapper .token.operator,
        .code-editor-wrapper .token.entity,
        .code-editor-wrapper .token.url,
        .code-editor-wrapper .language-css .token.string,
        .code-editor-wrapper .style .token.string { color: #1a7f37; }
        .code-editor-wrapper .token.atrule,
        .code-editor-wrapper .token.attr-value,
        .code-editor-wrapper .token.keyword { color: #8250df; }
        .code-editor-wrapper .token.function,
        .code-editor-wrapper .token.class-name { color: #8250df; }
        .code-editor-wrapper .token.regex,
        .code-editor-wrapper .token.important,
        .code-editor-wrapper .token.variable { color: #bf8700; }
        .code-editor-wrapper .token.important,
        .code-editor-wrapper .token.bold { font-weight: bold; }
        .code-editor-wrapper .token.italic { font-style: italic; }
        .code-editor-wrapper .token.entity { cursor: help; }
      `}</style>
    </div>
  );
}
