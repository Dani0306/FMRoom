/**
 * Text with what a search matched marked (O5): the selected tint and a heavier weight, so it
 * never rests on color alone. A `<mark>`, which screen readers can announce as such.
 */
export function Highlight({ parts }: { parts: { text: string; match: boolean }[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-control bg-surface-selected font-semibold text-text">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </>
  )
}
