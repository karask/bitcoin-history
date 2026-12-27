const repository = "https://github.com/karask/bitcoin-history";

/** Opens a prefilled public issue. Pass the record a reader is looking at, when there is one. */
export function correctionUrl(record?: { title: string; url: string }) {
  const params = new URLSearchParams({
    title: record ? `Correction: ${record.title}` : "Correction: ",
    body: `${record ? `Record: ${record.url}\n\n` : ""}What is wrong or missing?\n\n\nA source that shows it (link):\n`,
  });
  return `${repository}/issues/new?${params}`;
}
