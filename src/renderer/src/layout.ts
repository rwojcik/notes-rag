export function widths(windowWidth: number, left: number, middle: number) {
  const available = windowWidth - 340;
  const sidebar = Math.max(230, Math.min(left, available - 220));
  return [sidebar, Math.max(220, Math.min(middle, available - sidebar))];
}
export function folderPath(label: string) {
  const [account, ...parts] = label.split(" / ");
  return parts.length
    ? { account, path: parts.join(" / ") }
    : { account: "Apple Notes", path: label };
}
