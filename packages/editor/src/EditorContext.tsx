import { createContext, useContext } from 'react';
import type { ChoiceStyle } from '@lectern/model';

export type EditionMode = 'student' | 'teacher';

export interface EditorContextValue {
  edition: EditionMode;
  choiceStyle: ChoiceStyle;
  onSendToBoard?: (nodeJson: Record<string, unknown>, label: string) => void;
  onSaveToBank?: (nodeJson: Record<string, unknown>) => void;
}

export const EditorContext = createContext<EditorContextValue>({
  edition: 'teacher',
  choiceStyle: 'alpha',
});

export function useEditorContext() {
  return useContext(EditorContext);
}
