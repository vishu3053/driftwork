import { toast, toastEmitter } from "../toast.store";

function fromLegacyOptions(options) {
  if (!options) return {};

  const { onClose, action, backgroundColor, style, ...rest } = options;

  return {
    ...rest,
    style: backgroundColor ? [{ backgroundColor }, style] : style,
    onDismiss: onClose,
    onAutoClose: onClose,
    action: action
      ? { label: action.label, onPress: () => action.onPress() }
      : undefined,
  };
}

function show(content, options) {
  return toastEmitter.create({
    ...fromLegacyOptions(options),
    message: content,
  });
}

const toastApi = Object.assign(toast, { show });

function useToast() {
  return toastApi;
}

export { useToast };
