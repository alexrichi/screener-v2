import { useCallback, useEffect, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import EditorWorkerUrl from 'monaco-editor/editor/editor.worker?worker&url';
import { applyPineTheme } from '@screener/pine-editor/monaco';
import { toast } from 'sonner';
import type { ThemeMode } from '../types';
import {
  parseSkillsDocument,
  SKILLS_DOCUMENT_TEMPLATE,
  type ParsedSkillsDocument,
} from '../lib/ai/skills';
import { Button } from '../ui/primitives';
import { Modal } from '../ui/overlays';

self.MonacoEnvironment = {
  getWorker: () => new Worker(EditorWorkerUrl, { type: 'module' }),
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDocument: string;
  theme: ThemeMode;
  onApply: (document: string) => void;
}

export function SkillsEditorDialog({
  open,
  onOpenChange,
  initialDocument,
  theme,
  onApply,
}: Props) {
  const initialValue = initialDocument.trim() ? initialDocument : SKILLS_DOCUMENT_TEMPLATE;
  const [parsed, setParsed] = useState<ParsedSkillsDocument>(() =>
    parseSkillsDocument(initialValue),
  );
  // The Dialog portal mounts the editor host after this component's first
  // render, so create the editor from a callback-ref state instead of on mount.
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyRef = useRef<() => void>(() => {});
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const apply = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const value = editor.getValue();
    const next = parseSkillsDocument(value);
    setParsed(next);
    if (next.errors.length > 0) return;
    onApply(value);
    const count = next.skills.length;
    toast.success(
      count === 0
        ? 'Custom skills cleared'
        : count === 1
          ? 'Loaded 1 custom skill'
          : `Loaded ${count} custom skills`,
    );
    onOpenChange(false);
  }, [onApply, onOpenChange]);
  applyRef.current = apply;

  useEffect(() => {
    if (!host) return;
    const editor = monaco.editor.create(host, {
      value: initialValue,
      language: 'markdown',
      theme: themeRef.current === 'dark' ? 'vs-dark' : 'vs',
      fontFamily:
        "'Geist Mono Variable', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: 12,
      lineHeight: 19,
      wordWrap: 'on',
      wrappingIndent: 'same',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      renderLineHighlight: 'all',
      renderWhitespace: 'none',
      folding: false,
      lineNumbers: 'on',
      lineNumbersMinChars: 3,
      tabSize: 2,
      insertSpaces: true,
      detectIndentation: false,
      fixedOverflowWidgets: true,
      padding: { top: 8, bottom: 8 },
      scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
      ariaLabel: 'Custom skills document',
    });
    editorRef.current = editor;
    editor.focus();

    const subscription = editor.onDidChangeModelContent(() => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const current = editorRef.current;
        if (!current) return;
        setParsed(parseSkillsDocument(current.getValue()));
      }, 200);
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      applyRef.current();
    });

    return () => {
      subscription.dispose();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      editor.dispose();
      editorRef.current = null;
      applyPineTheme(themeRef.current);
    };
  }, [host]);

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'vs-dark' : 'vs');
  }, [theme]);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Custom skills"
      description="Markdown document of skill blocks for the AI assistant"
      className="w-[min(94vw,860px)]"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" disabled={parsed.errors.length > 0} onClick={apply}>
            Load skills
          </Button>
        </>
      }
    >
      <div
        ref={setHost}
        className="h-[min(52vh,400px)] w-full overflow-hidden rounded-md border border-border"
      />
      {parsed.errors.length > 0 ? (
        <div className="mt-2 max-h-24 overflow-y-auto rounded-md border border-negative/40 bg-card px-2.5 py-2 text-[11px] leading-4 text-negative">
          {parsed.errors.map((error, index) => (
            <div key={`${error.line}:${index}`}>
              Line {error.line}: {error.message}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {parsed.skills.length === 0
            ? 'No custom skills; built-ins only.'
            : `${parsed.skills.length} custom skill${parsed.skills.length === 1 ? '' : 's'}: ${parsed.skills.map((skill) => skill.id).join(', ')}`}
        </p>
      )}
      <p className="mt-2 text-[10px] leading-4 text-muted-foreground/70">
        Markdown document: one YAML frontmatter block per skill (name, description,
        optional id) plus instructions; lines containing only --- separate blocks.
        Comment lines starting with &lt;!-- are ignored. Clear the document and apply
        to remove custom skills. Ctrl/Cmd+Enter applies.
      </p>
    </Modal>
  );
}
