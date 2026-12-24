export function isMarkdownImageLinkAtEnd(text: string): boolean {
  const trimmed = text.trim();
  const match = trimmed.match(/(.*)(!\[.*?\]\(.*?\))$/s);

  if (!match) {
    return false;
  }

  const beforeImage = match[1];
  return beforeImage.trim().length === 0 || beforeImage.endsWith("\n");
}

export function shouldRenderMarkdownImageAsBlock(previousContent: string, newlinesBefore: number): boolean {
  return (
    newlinesBefore >= 1 ||
    previousContent.trim().length === 0 ||
    isMarkdownImageLinkAtEnd(previousContent)
  );
}
