import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type AssistantState = {
  open: boolean;
  context: string | null;
  openAssistant: (context?: string) => void;
  minimizeAssistant: () => void;
  closeAssistant: () => void;
};

const AssistantContext = createContext<AssistantState | null>(null);

export function TerraMindAssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<string | null>(null);
  const openAssistant = useCallback((nextContext?: string) => {
    if (nextContext !== undefined) setContext(nextContext);
    setOpen(true);
  }, []);
  const minimizeAssistant = useCallback(() => setOpen(false), []);
  const closeAssistant = useCallback(() => {
    setOpen(false);
    setContext(null);
  }, []);
  const value = useMemo(() => ({
    open,
    context,
    openAssistant,
    minimizeAssistant,
    closeAssistant,
  }), [open, context, openAssistant, minimizeAssistant, closeAssistant]);

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useTerraMindAssistant(): AssistantState {
  const value = useContext(AssistantContext);
  if (!value) throw new Error('TerraMind assistant must be used within its provider');
  return value;
}
