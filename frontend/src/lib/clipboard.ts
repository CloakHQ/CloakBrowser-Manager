// navigator.clipboard only exists in secure contexts (HTTPS or localhost). A Manager opened
// over plain HTTP, such as on a LAN address, falls back to the copy command, which browsers
// allow shortly after a click or key press.
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);

  const onCopy = (event: ClipboardEvent) => {
    event.clipboardData?.setData("text/plain", text);
    event.preventDefault();
  };
  document.addEventListener("copy", onCopy);
  try {
    if (!document.execCommand("copy")) throw new Error("Copy was blocked by the browser");
  } finally {
    document.removeEventListener("copy", onCopy);
  }
}
