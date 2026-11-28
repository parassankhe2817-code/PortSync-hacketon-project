import { useMemo } from "react";
import { useUiStore } from "@/store/uiStore";
import type { ToastVariant } from "@/types";

export function useToast() {
  const pushToast = useUiStore((state) => state.pushToast);

  return useMemo(() => {
    const push = (
      title: string,
      description: string | undefined,
      variant: ToastVariant,
    ) => pushToast({ title, description, variant });
    return {
      success: (title: string, description?: string) =>
        push(title, description, "success"),
      error: (title: string, description?: string) =>
        push(title, description, "error"),
      info: (title: string, description?: string) =>
        push(title, description, "info"),
      warning: (title: string, description?: string) =>
        push(title, description, "warning"),
    };
  }, [pushToast]);
}
