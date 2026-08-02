/**
 * 轻量级代码编辑器 — react-simple-code-editor + Prism
 *
 * 替换原有的 CodeMirror 6 裸配置，大幅减小包体积并简化维护。
 * 样式位于 globals.css 的 .code-editor-*（亮/暗双主题 CSS 变量驱动）。
 */
import Prism from 'prismjs';
import { useMemo } from 'react';
import Editor from 'react-simple-code-editor';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-markdown';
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
    if (lang === 'markdown') return Prism.highlight(code, Prism.languages.markdown!, 'markdown');
    return Prism.highlight(code, Prism.languages.javascript!, 'javascript');
  } catch {
    return code;
  }
}

export default function CodeEditor({ value, onChange, language, readOnly, onSave }: CodeEditorProps) {
  const lines = useMemo(() => value.split('\n'), [value]);

  return (
    <div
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
          padding={16}
          readOnly={readOnly}
          textareaClassName="code-editor-textarea"
          className="text-sm min-h-full leading-[1.6]"
        />
      </div>
    </div>
  );
}
