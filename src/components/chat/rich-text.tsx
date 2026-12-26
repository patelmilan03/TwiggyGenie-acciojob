/** Renders the little formatting Genie uses: paragraphs and **bold**. Everything else stays plain text. */
export function RichText({ text }: { text: string }) {
  return text
    .split(/\n{2,}/)
    .filter((block) => block.trim())
    .map((block, i) => (
      <p key={i} className="text-lg whitespace-pre-wrap [&+p]:mt-2">
        {block.split(/\*\*(.+?)\*\*/g).map((piece, j) => (j % 2 ? <strong key={j}>{piece}</strong> : piece))}
      </p>
    ));
}
