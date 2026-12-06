export interface ClipboardResult {
  ok: boolean;
  text?: string;
  message: string;
}

export async function copyToClipboard(text: string): Promise<ClipboardResult> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return { ok: true, message: 'Copied to clipboard.' };
    }
  } catch {
    // Fall back to execCommand below (common in sandboxed iframes)
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textarea);

    if (success) {
      return { ok: true, message: 'Copied to clipboard.' };
    }
  } catch {
    // Handled below
  }

  return {
    ok: false,
    message: 'Clipboard access was blocked by the browser. Select the text and press Ctrl+C / Cmd+C.',
  };
}

export async function pasteFromClipboard(): Promise<ClipboardResult> {
  if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
    return {
      ok: false,
      message:
        'Direct clipboard paste is unavailable in this browser context. Click the input box and press Ctrl+V / Cmd+V instead.',
    };
  }

  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      return {
        ok: false,
        message: 'Your clipboard appears to be empty.',
      };
    }
    return { ok: true, text, message: 'Pasted request from clipboard.' };
  } catch {
    return {
      ok: false,
      message:
        'Clipboard permission was denied. Click inside the text field and paste manually with Ctrl+V / Cmd+V.',
    };
  }
}
