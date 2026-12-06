export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
}

let pendingConfirmResolver: ((value: boolean) => void) | null = null;

export function useConfirmDialogState() {
  return useState<ConfirmDialogState>('app-confirm-dialog', () => ({
    isOpen: false,
    title: '확인',
    message: '',
    confirmLabel: '확인',
    cancelLabel: '취소',
    destructive: false
  }));
}

export function resolveConfirmDialog(result: boolean) {
  const state = useConfirmDialogState();
  state.value.isOpen = false;
  if (pendingConfirmResolver) {
    const resolver = pendingConfirmResolver;
    pendingConfirmResolver = null;
    resolver(result);
  }
}

export function useAppFeedback() {
  const toast = useToast();
  const confirmState = useConfirmDialogState();

  const notifySuccess = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'success',
      icon: 'i-lucide-check-circle-2'
    });
  };

  const notifyError = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'error',
      icon: 'i-lucide-alert-circle'
    });
  };

  const notifyWarning = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'warning',
      icon: 'i-lucide-alert-triangle'
    });
  };

  const notifyInfo = (title: string, description?: string) => {
    toast.add({
      title,
      description,
      color: 'info',
      icon: 'i-lucide-info'
    });
  };

  const confirmAction = (input: string | ConfirmDialogOptions): Promise<boolean> => {
    if (pendingConfirmResolver) {
      pendingConfirmResolver(false);
      pendingConfirmResolver = null;
    }

    const opts: ConfirmDialogOptions = typeof input === 'string' ? { message: input } : input;
    confirmState.value = {
      isOpen: true,
      title: opts.title || (opts.destructive ? '삭제 / 해제 확인' : '확인'),
      message: opts.message,
      confirmLabel: opts.confirmLabel || (opts.destructive ? '삭제' : '확인'),
      cancelLabel: opts.cancelLabel || '취소',
      destructive: Boolean(opts.destructive)
    };

    return new Promise<boolean>((resolve) => {
      pendingConfirmResolver = resolve;
    });
  };

  return {
    notifySuccess,
    notifyError,
    notifyWarning,
    notifyInfo,
    confirmAction
  };
}
