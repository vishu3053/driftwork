import { useMemo } from "react";

import { useToastTheme } from "../toast.theme";

import { getTypeIcon } from "./toast-icons";

function renderContent(content) {
  return typeof content === "function" ? content() : content;
}

function useToastIcon(toast, type, icons) {
  const { accents } = useToastTheme();

  return useMemo(() => {
    if (toast.icon !== undefined) return toast.icon;

    const custom =
      type === "success" ||
      type === "error" ||
      type === "info" ||
      type === "warning" ||
      type === "loading"
        ? icons?.[type]
        : undefined;

    if (custom != null) return custom;

    return getTypeIcon(type, accents[type]);
  }, [toast.icon, type, icons, accents]);
}

export { renderContent, useToastIcon };
