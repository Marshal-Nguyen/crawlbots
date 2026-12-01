export function apiErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const value = error as Record<string, unknown>;
    if (typeof value.message === 'string') {
      return value.requestId ? `${value.message} (Mã yêu cầu: ${value.requestId})` : value.message;
    }
    const messages: string[] = [];
    const visit = (item: unknown, path: string) => {
      if (Array.isArray(item)) item.forEach((v) => { if (typeof v === 'string') messages.push(`${path}: ${v}`); });
      else if (item && typeof item === 'object') Object.entries(item).forEach(([key, v]) => visit(v, key === '_errors' ? path : [path, key].filter(Boolean).join('.')));
    };
    visit(value, '');
    if (messages.length) return messages.join('; ');
  }
  return 'Không thể thực hiện yêu cầu. Vui lòng thử lại.';
}
