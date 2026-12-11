import { createContext, useContext } from 'react';
import type { ChoiceStyle, DocumentStyleTheme } from '@lectern/model';

export type EditionMode = 'student' | 'teacher';

export interface QuestionPickerOpenRequest {
  afterBlockId?: string;
  afterPos?: number;
  defaultAs?: 'exercise' | 'example';
}

export interface EditorContextValue {
  edition: EditionMode;
  choiceStyle: ChoiceStyle;
  styleTheme: DocumentStyleTheme;
  /** 考卷版面：題目以題號／作答括號／大題呈現 */
  examMode?: boolean;
  onSendToBoard?: (nodeJson: Record<string, unknown>, label: string) => void;
  onSaveToBank?: (nodeJson: Record<string, unknown>) => void;
  onOpenQuestionPicker?: (req?: QuestionPickerOpenRequest) => void;
}

export const EditorContext = createContext<EditorContextValue>({
  edition: 'teacher',
  choiceStyle: 'alpha',
  styleTheme: 'buxiban',
});

export function useEditorContext() {
  return useContext(EditorContext);
}
