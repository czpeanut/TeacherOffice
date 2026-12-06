import { createContext, useContext } from 'react';
import type { ChoiceStyle, DocumentStyleTheme } from '@lectern/model';

export type EditionMode = 'student' | 'teacher';

export interface EditorContextValue {
  edition: EditionMode;
  choiceStyle: ChoiceStyle;
  styleTheme: DocumentStyleTheme;
  onSendToBoard?: (nodeJson: Record<string, unknown>, label: string) => void;
  onSaveToBank?: (nodeJson: Record<string, unknown>) => void;
}

export const EditorContext = createContext<EditorContextValue>({
  edition: 'teacher',
  choiceStyle: 'alpha',
  styleTheme: 'classic-bw',
});

export function useEditorContext() {
  return useContext(EditorContext);
}
